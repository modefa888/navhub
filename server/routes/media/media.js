import { Router } from 'express';
import mongoose from 'mongoose';
import { fetch as undiciFetch, EnvHttpProxyAgent } from 'undici';
import Media from '../../models/media/Media.js';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { trackWap } from '../../utils/wapTrack.js';
import { parseVodSourceUrl, normalizeVodItem } from '../../utils/vodParser.js';

const router = Router();

// 服务器侧抓取第三方接口:有代理环境变量时走代理,否则直连
const outboundDispatcher = (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy)
  ? new EnvHttpProxyAgent()
  : undefined;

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

function cleanLinks(list, defaultLabel = '在线播放') {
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

// 网盘链接:在普通链接基础上额外保留提取码(最多 20 字符)
function cleanNetdiskLinks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((it) => {
      if (typeof it === 'string') return { label: '网盘下载', url: cleanLinkUrl(it), code: '' };
      const url = cleanLinkUrl(it?.url);
      return {
        label: cleanText(it?.label, 30) || '网盘下载',
        url,
        code: cleanText(it?.code, 20),
      };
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

const MEDIA_SECTIONS = ['hero', 'player', 'share', 'play', 'netdisk', 'details', 'shots', 'stats', 'actions', 'related', 'comments'];
// 详情页模块顺序:过滤未知值/去重,并补齐未提交的模块,避免前端漏渲染
function cleanSectionOrder(list) {
  if (!Array.isArray(list)) return undefined;
  const seen = new Set();
  const out = [];
  list.forEach((item) => {
    const key = String(item ?? '').trim();
    if (MEDIA_SECTIONS.includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  });
  MEDIA_SECTIONS.forEach((key) => { if (!seen.has(key)) out.push(key); });
  return out;
}

// 全站统一顺序存于 Layout(key=media-detail)
const MEDIA_SECTION_LAYOUT_KEY = 'media-detail';
function normalizeMediaSections(value) {
  const out = cleanSectionOrder(value);
  return Array.isArray(out) ? out : cleanSectionOrder(MEDIA_SECTIONS);
}
function cleanHiddenSections(value) {
  const valid = new Set(MEDIA_SECTIONS);
  const out = [];
  (Array.isArray(value) ? value : []).forEach((key) => {
    const k = String(key || '').trim().slice(0, 40);
    if (valid.has(k) && !out.includes(k)) out.push(k);
  });
  return out;
}
function withMediaSections(doc, globalOrder, globalHidden) {
  const custom = normalizeMediaSections(doc.sectionOrder);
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
    ...(b.links !== undefined && { links: cleanLinks(b.links, '分享链接') }),
    ...(b.playLinks !== undefined && { playLinks: cleanLinks(b.playLinks, '在线播放') }),
    ...(b.netdiskLinks !== undefined && { netdiskLinks: cleanNetdiskLinks(b.netdiskLinks) }),
    ...(b.tags !== undefined && { tags: cleanTags(b.tags) }),
    ...(b.screenshots !== undefined && { screenshots: cleanShots(b.screenshots) }),
    ...(b.sectionOrder !== undefined && { sectionOrder: cleanSectionOrder(b.sectionOrder) }),
    ...(b.hiddenSections !== undefined && { hiddenSections: cleanHiddenSections(b.hiddenSections) }),
    ...(b.useGlobalSections !== undefined && { useGlobalSections: b.useGlobalSections !== false }),
    ...(b.usePlayer !== undefined && { usePlayer: b.usePlayer === true }),
    ...(b.enabled !== undefined && { enabled: b.enabled !== false }),
  };
  if (!partial) {
    all.usePlayer = b.usePlayer === true;
    all.enabled = b.enabled !== false;
  }
  return all;
}

// 公开列表(缓存):仅已上线项,按后台排序号排列
router.get('/', async (_req, res) => {
  const cached = cacheGet('media:public');
  if (cached) return res.json(cached);
  const [docs, layoutDoc] = await Promise.all([
    Media.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: MEDIA_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = normalizeMediaSections(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const list = docs.map((doc) => withMediaSections(doc, globalOrder, globalHidden));
  cacheSet('media:public', list);
  res.json(list);
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const [docs, layoutDoc] = await Promise.all([
    Media.find().sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: MEDIA_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = normalizeMediaSections(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const list = docs.map((doc) => withMediaSections(doc, globalOrder, globalHidden));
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

// 一键解析视频详情接口:只做受白名单限制的代理,返回可填入表单的字段
// 注册在 /:id 系列之前,避免被当成 id 处理
router.post('/parse', requireAuth, async (req, res) => {
  let url;
  try {
    url = parseVodSourceUrl(req.body?.url);
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  try {
    const resp = await undiciFetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
      ...(outboundDispatcher ? { dispatcher: outboundDispatcher } : {}),
    });
    if (!resp.ok) return res.status(502).json({ message: `视频接口请求失败(${resp.status})` });
    const data = await resp.json();
    if (Number(data?.code) !== 1 || !Array.isArray(data.list) || !data.list.length) {
      return res.status(404).json({ message: data?.msg || '未查询到视频信息' });
    }
    res.json({ fields: normalizeVodItem(data.list[0]) });
  } catch (e) {
    res.status(502).json({ message: `解析失败:${e.message}` });
  }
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
