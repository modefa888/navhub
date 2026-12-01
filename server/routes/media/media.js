import { Router } from 'express';
import mongoose from 'mongoose';
import Media from '../../models/media/Media.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { trackWap } from '../../utils/wapTrack.js';

const router = Router();

const cleanText = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v) => String(v ?? '').trim().slice(0, 10000);

// 分享链接:允许 http(s) / magnet / ed2k / thunder,拒绝 javascript: 等危险协议
function cleanLinkUrl(raw) {
  const v = String(raw ?? '').trim().slice(0, 500);
  if (!v) return '';
  if (/^javascript:/i.test(v)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    return /^(https?|magnet|ed2k|thunder):/i.test(v) ? v : '';
  }
  return `https://${v}`;
}

function cleanLinks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((it) => {
      if (typeof it === 'string') return { label: '在线播放', url: cleanLinkUrl(it) };
      const url = cleanLinkUrl(it?.url);
      return { label: cleanText(it?.label, 30) || '在线播放', url };
    })
    .filter((it) => it.url)
    .slice(0, 8);
}

function cleanTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  for (const t of tags) {
    const v = String(t).trim().slice(0, 20);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
    if (out.length >= 8) break;
  }
  return out;
}

function cleanShots(list) {
  if (!Array.isArray(list)) return [];
  return list.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 12);
}

// 从请求体组装可写字段;partial=true 时只带显式提交的字段(用于更新)
function fieldsOf(body, partial = false) {
  const b = body || {};
  const all = {
    ...(b.name?.trim() && { name: cleanText(b.name, 80) }),
    ...(b.category !== undefined && { category: cleanText(b.category, 30) }),
    ...(b.subcategory !== undefined && { subcategory: cleanText(b.subcategory, 30) }),
    ...(b.poster !== undefined && { poster: String(b.poster || '').trim().slice(0, 500) }),
    ...(b.backdrop !== undefined && { backdrop: String(b.backdrop || '').trim().slice(0, 500) }),
    ...(b.description !== undefined && { description: String(b.description || '').trim().slice(0, 500) }),
    ...(b.details !== undefined && { details: cleanLong(b.details) }),
    ...(b.year !== undefined && { year: cleanText(b.year, 20) }),
    ...(b.region !== undefined && { region: cleanText(b.region, 30) }),
    ...(b.type !== undefined && { type: cleanText(b.type, 20) || '电影' }),
    ...(b.director !== undefined && { director: cleanText(b.director, 120) }),
    ...(b.cast !== undefined && { cast: cleanText(b.cast, 300) }),
    ...(b.rating !== undefined && { rating: cleanText(b.rating, 10) }),
    ...(b.duration !== undefined && { duration: cleanText(b.duration, 30) }),
    ...(b.status !== undefined && { status: cleanText(b.status, 20) }),
    ...(b.links !== undefined && { links: cleanLinks(b.links) }),
    ...(b.tags !== undefined && { tags: cleanTags(b.tags) }),
    ...(b.screenshots !== undefined && { screenshots: cleanShots(b.screenshots) }),
    ...(b.enabled !== undefined && { enabled: b.enabled !== false }),
  };
  if (!partial) {
    delete all.enabled;
    all.enabled = b.enabled !== false;
  }
  return all;
}

// 公开列表(缓存):仅已上线项,按后台排序号排列
router.get('/', async (_req, res) => {
  const cached = cacheGet('media:public');
  if (cached) return res.json(cached);
  const list = await Media.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean();
  cacheSet('media:public', list);
  res.json(list);
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const list = await Media.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json(list);
});

// 新建影视分享
router.post('/', requireAuth, async (req, res) => {
  const data = fieldsOf(req.body);
  if (!data.name) return res.status(400).json({ message: '影视名称不能为空' });
  const max = (await Media.findOne().sort({ order: -1 }))?.order ?? -1;
  const doc = await Media.create({ ...data, order: max + 1 });
  cacheClear('media:');
  res.status(201).json(doc);
});

// 批量排序(必须注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => Media.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('media:');
  res.json({ message: '排序已保存' });
});

// 更新(仅覆盖提交字段)
router.put('/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '影视分享不存在' });
  const data = fieldsOf(req.body, true);
  const doc = await Media.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  cacheClear('media:');
  res.json(doc);
});

// 删除
router.delete('/:id', requireAuth, async (req, res) => {
  const doc = await Media.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  cacheClear('media:');
  auditHint(res, { label: doc.name, detail: doc.category || '' });
  res.json({ message: '已删除' });
});

function track(kind, action, doc, req) {
  trackWap({ kind, targetId: doc._id, targetName: doc.name, action, ua: req.headers['user-agent'], req });
}

// 公开:记录一次浏览
router.post('/:id/view', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '影视分享不存在' });
  const doc = await Media.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  track('media', 'view', doc, req);
  res.json({ views: doc.views });
});

// 公开:记录一次播放/资源点击
router.post('/:id/click', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '影视分享不存在' });
  const doc = await Media.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  track('media', 'click', doc, req);
  res.json({ clicks: doc.clicks });
});

// 公开:点赞 / 取消点赞(前端按浏览器本地去重)
router.post('/:id/like', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '影视分享不存在' });
  const doc = await Media.findByIdAndUpdate(req.params.id, { $inc: { likes: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  track('media', 'like', doc, req);
  res.json({ likes: doc.likes });
});

router.delete('/:id/like', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '影视分享不存在' });
  const doc = await Media.findByIdAndUpdate(req.params.id, { $inc: { likes: -1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '影视分享不存在' });
  if (doc.likes < 0) {
    doc.likes = 0;
    await doc.save();
  }
  res.json({ likes: doc.likes });
});

export default router;
