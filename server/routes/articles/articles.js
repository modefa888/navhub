import { Router } from 'express';
import mongoose from 'mongoose';
import Article from '../../models/articles/Article.js';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { trackWap } from '../../utils/wapTrack.js';

const router = Router();

const cleanText = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v) => String(v ?? '').trim().slice(0, 10000);

// 链接清洗:允许 http(s) / magnet / ed2k / thunder,拒绝 javascript: 等危险协议
function cleanLinkUrl(raw) {
  const v = String(raw ?? '').trim().slice(0, 500);
  if (!v) return '';
  if (/^javascript:/i.test(v)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    return /^(https?|magnet|ed2k|thunder):/i.test(v) ? v : '';
  }
  return `https://${v}`;
}

function cleanLinks(list, defaultLabel = '参考链接') {
  if (!Array.isArray(list)) return [];
  return list
    .map((it) => {
      if (typeof it === 'string') return { label: defaultLabel, url: cleanLinkUrl(it) };
      const url = cleanLinkUrl(it?.url);
      return { label: cleanText(it?.label, 30) || defaultLabel, url };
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

const ARTICLE_SECTIONS = ['hero', 'toc', 'details', 'player', 'links', 'stats', 'actions', 'related', 'comments'];
// 详情页模块顺序:过滤未知值/去重,缺失模块按默认相对位置插入
function cleanSectionOrder(list) {
  if (!Array.isArray(list)) return undefined;
  const seen = new Set();
  const out = [];
  list.forEach((item) => {
    const key = String(item ?? '').trim();
    if (ARTICLE_SECTIONS.includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  });
  ARTICLE_SECTIONS.forEach((key, idx) => {
    if (seen.has(key)) return;
    let at = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      const found = out.indexOf(ARTICLE_SECTIONS[i]);
      if (found >= 0) { at = found + 1; break; }
    }
    out.splice(at < 0 ? Math.min(idx, out.length) : at, 0, key);
    seen.add(key);
  });
  return out;
}

// 全站统一顺序存于 Layout(key=article-detail)
const ARTICLE_SECTION_LAYOUT_KEY = 'article-detail';
function normalizeArticleSections(value) {
  const out = cleanSectionOrder(value);
  return Array.isArray(out) ? out : cleanSectionOrder(ARTICLE_SECTIONS);
}
function cleanHiddenSections(value) {
  const valid = new Set(ARTICLE_SECTIONS);
  const out = [];
  (Array.isArray(value) ? value : []).forEach((key) => {
    const k = String(key || '').trim().slice(0, 40);
    if (valid.has(k) && !out.includes(k)) out.push(k);
  });
  return out;
}
function withArticleSections(doc, globalOrder, globalHidden) {
  const custom = normalizeArticleSections(doc.sectionOrder);
  const customHidden = cleanHiddenSections(doc.hiddenSections);
  const useGlobal = doc.useGlobalSections !== false;
  return {
    ...doc,
    useGlobalSections: useGlobal,
    customSectionOrder: custom,
    customHiddenSections: customHidden,
    hiddenSections: useGlobal ? globalHidden : customHidden,
    sectionOrder: useGlobal ? globalOrder : custom,
  };
}

// 从请求体组装可写字段;partial=true 时只带显式提交的字段(用于更新)
function fieldsOf(body, partial = false) {
  const b = body || {};
  const all = {
    ...(b.name?.trim() && { name: cleanText(b.name, 120) }),
    ...(b.category !== undefined && { category: cleanText(b.category, 30) }),
    ...(b.subcategory !== undefined && { subcategory: cleanText(b.subcategory, 30) }),
    ...(b.cover !== undefined && { cover: String(b.cover || '').trim().slice(0, 500) }),
    ...(b.author !== undefined && { author: cleanText(b.author, 60) }),
    ...(b.source !== undefined && { source: cleanText(b.source, 120) }),
    ...(b.publishDate !== undefined && { publishDate: cleanText(b.publishDate, 30) }),
    ...(b.description !== undefined && { description: String(b.description || '').trim().slice(0, 500) }),
    ...(b.details !== undefined && { details: cleanLong(b.details) }),
    ...(b.playLinks !== undefined && { playLinks: cleanLinks(b.playLinks, '在线播放') }),
    ...(b.usePlayer !== undefined && { usePlayer: b.usePlayer === true }),
    ...(b.links !== undefined && { links: cleanLinks(b.links, '参考链接') }),
    ...(b.tags !== undefined && { tags: cleanTags(b.tags) }),
    ...(b.sectionOrder !== undefined && { sectionOrder: cleanSectionOrder(b.sectionOrder) }),
    ...(b.hiddenSections !== undefined && { hiddenSections: cleanHiddenSections(b.hiddenSections) }),
    ...(b.useGlobalSections !== undefined && { useGlobalSections: b.useGlobalSections !== false }),
    ...(b.enabled !== undefined && { enabled: b.enabled !== false }),
  };
  if (!partial) {
    all.enabled = b.enabled !== false;
  }
  return all;
}

// 公开列表(缓存):仅已上线项,按后台排序号排列
router.get('/', async (_req, res) => {
  const cached = cacheGet('articles:public');
  if (cached) return res.json(cached);
  const [docs, layoutDoc] = await Promise.all([
    Article.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: ARTICLE_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = normalizeArticleSections(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const list = docs.map((doc) => withArticleSections(doc, globalOrder, globalHidden));
  cacheSet('articles:public', list);
  res.json(list);
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const [docs, layoutDoc] = await Promise.all([
    Article.find().sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: ARTICLE_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = normalizeArticleSections(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const list = docs.map((doc) => withArticleSections(doc, globalOrder, globalHidden));
  res.json(list);
});

// 新建文章
router.post('/', requireAuth, async (req, res) => {
  const data = fieldsOf(req.body);
  if (!data.name) return res.status(400).json({ message: '文章标题不能为空' });
  const max = (await Article.findOne().sort({ order: -1 }))?.order ?? -1;
  const doc = await Article.create({ ...data, order: max + 1 });
  cacheClear('articles:');
  res.status(201).json(doc);
});

// 批量排序(必须注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => Article.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('articles:');
  res.json({ message: '排序已保存' });
});

// 更新(仅覆盖提交字段)
router.put('/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '文章不存在' });
  const data = fieldsOf(req.body, true);
  const doc = await Article.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  cacheClear('articles:');
  res.json(doc);
});

// 删除
router.delete('/:id', requireAuth, async (req, res) => {
  const doc = await Article.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  cacheClear('articles:');
  auditHint(res, { label: doc.name, detail: doc.category || '' });
  res.json({ message: '已删除' });
});

function track(kind, action, doc, req) {
  trackWap({ kind, targetId: doc._id, targetName: doc.name, action, ua: req.headers['user-agent'], req });
}

// 公开:记录一次浏览
router.post('/:id/view', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '文章不存在' });
  const doc = await Article.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  track('article', 'view', doc, req);
  res.json({ views: doc.views });
});

// 公开:记录一次链接点击
router.post('/:id/click', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '文章不存在' });
  const doc = await Article.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  track('article', 'click', doc, req);
  res.json({ clicks: doc.clicks });
});

// 公开:点赞 / 取消点赞(前端按浏览器本地去重)
router.post('/:id/like', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '文章不存在' });
  const doc = await Article.findByIdAndUpdate(req.params.id, { $inc: { likes: 1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  track('article', 'like', doc, req);
  res.json({ likes: doc.likes });
});

router.delete('/:id/like', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: '文章不存在' });
  const doc = await Article.findByIdAndUpdate(req.params.id, { $inc: { likes: -1 } }, { new: true });
  if (!doc) return res.status(404).json({ message: '文章不存在' });
  if (doc.likes < 0) {
    doc.likes = 0;
    await doc.save();
  }
  res.json({ likes: doc.likes });
});

export default router;
