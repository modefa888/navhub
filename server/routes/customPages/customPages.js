import { Router } from 'express';
import mongoose from 'mongoose';
import CustomPage from '../../models/customPages/CustomPage.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { GLOBAL_CACHE_PREFIX } from '../../utils/cacheKeys.js';
import { cleanCustomPageBlocks, cleanPageText } from '../../utils/customPageBlocks.js';
import { stripNetdiskBlockList, stripNetdiskBlocks } from '../../utils/netdiskAccess.js';

const router = Router();
const CACHE_PREFIX = GLOBAL_CACHE_PREFIX.customPages;
const PUBLIC_LIST_KEY = `${CACHE_PREFIX}public`;

function cleanSlug(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function fieldsOf(body, partial = false) {
  const b = body || {};
  const all = {};
  if (!partial || b.title !== undefined) all.title = cleanPageText(b.title, 120);
  const slug = cleanSlug(b.slug);
  if (!partial || slug) all.slug = slug;
  if (!partial || b.description !== undefined) all.description = cleanPageText(b.description, 500);
  if (!partial || b.blocks !== undefined) all.blocks = cleanCustomPageBlocks(b.blocks);
  if (!partial || b.enabled !== undefined) all.enabled = b.enabled !== false;
  return all;
}

async function slugTaken(slug, excludeId = '') {
  if (!slug) return false;
  const found = await CustomPage.findOne({
    slug,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).select('_id').lean();
  return Boolean(found);
}

// 公开列表（只返回已上线页面）
router.get('/', async (_req, res) => {
  const cached = cacheGet(PUBLIC_LIST_KEY);
  if (cached) return res.json(cached);
  const list = stripNetdiskBlockList(await CustomPage.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean());
  cacheSet(PUBLIC_LIST_KEY, list);
  res.json(list);
});

// 管理列表（含停用项），必须注册在 /:id 之前
router.get('/all', requireAuth, async (_req, res) => {
  const list = await CustomPage.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json(list);
});

// 按 slug 访问，必须注册在 /:id 之前
router.get('/by-slug/:slug', async (req, res) => {
  const slug = cleanSlug(req.params.slug);
  if (!slug) return res.status(404).json({ message: '页面不存在' });
  const doc = await CustomPage.findOne({ slug, enabled: true }).lean();
  if (!doc) return res.status(404).json({ message: '页面不存在或已下线' });
  await CustomPage.updateOne({ _id: doc._id }, { $inc: { views: 1 } });
  res.json({ ...stripNetdiskBlocks(doc), views: (doc.views || 0) + 1 });
});

// 新建页面
router.post('/', requireAuth, async (req, res) => {
  const data = fieldsOf(req.body);
  if (!data.title) return res.status(400).json({ message: '页面标题不能为空' });
  if (!data.slug) return res.status(400).json({ message: '页面路径不能为空或只能用英文字母、数字、-、_' });
  if (await slugTaken(data.slug)) return res.status(409).json({ message: '该页面路径已存在' });
  const max = (await CustomPage.findOne().sort({ order: -1 }))?.order ?? -1;
  const doc = await CustomPage.create({ ...data, order: max + 1 });
  cacheClear(CACHE_PREFIX);
  res.status(201).json(doc);
});

// 批量排序（必须注册在 PUT /:id 之前）
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => CustomPage.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear(CACHE_PREFIX);
  res.json({ message: '排序已保存' });
});

// 更新（仅覆盖提交字段）
router.put('/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '页面不存在' });
  const data = fieldsOf(req.body, true);
  if (data.slug !== undefined && !data.slug) {
    return res.status(400).json({ message: '页面路径不能为空或只能用英文字母、数字、-、_' });
  }
  if (data.slug && await slugTaken(data.slug, req.params.id)) {
    return res.status(409).json({ message: '该页面路径已存在' });
  }
  const doc = await CustomPage.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!doc) return res.status(404).json({ message: '页面不存在' });
  cacheClear(CACHE_PREFIX);
  res.json(doc);
});

// 删除
router.delete('/:id', requireAuth, async (req, res) => {
  const doc = await CustomPage.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ message: '页面不存在' });
  cacheClear(CACHE_PREFIX);
  auditHint(res, { label: doc.title, detail: doc.slug });
  res.json({ message: '已删除' });
});

export default router;
