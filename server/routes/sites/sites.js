import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Site from '../../models/sites/Site.js';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { fetchSiteMeta } from '../../utils/meta.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, GLOBAL_CACHE_PREFIX } from '../../utils/cacheKeys.js';
import { trackWap } from '../../utils/wapTrack.js';
import { createSectionUtils } from '../../utils/sectionOrder.js';
import { createVisitToken } from '../../utils/visitToken.js';

const router = Router();

// 截图上传目录(server/uploads,由 index.js 挂载为 /uploads 静态目录)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.join(__dirname, '../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// 标签清洗:去重去空,单个 ≤20 字,最多 8 个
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

// 详情页模块顺序与隐藏过滤由公共工具统一实现（append 补齐，保持网站原有行为）
const {
  layoutKey: SITE_SECTION_LAYOUT_KEY,
  cleanOrder: cleanSectionOrder,
  cleanHidden: cleanHiddenSections,
  withGlobal: withSiteSections,
} = createSectionUtils('site', { mode: 'append' });

// 网站列表(公开,缓存):支持关键词搜索与分类过滤,关键词同时匹配标签
router.get('/', async (req, res) => {
  const { q, categoryId } = req.query;
  const cacheKey = `sites:list:${categoryId || ''}:${(q || '').trim()}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);
  const filter = {};
  if (categoryId) filter.category = categoryId;
  if (q?.trim()) {
    const kw = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(kw, 'i');
    filter.$or = [{ name: re }, { description: re }, { url: re }, { tags: re }];
  }
  const [docs, layoutDoc] = await Promise.all([
    Site.find(filter).sort({ order: 1, createdAt: 1 }).populate('category', 'name icon').lean(),
    Layout.findOne({ key: SITE_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = cleanSectionOrder(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const sites = docs.map((doc) => withSiteSections(doc, globalOrder, globalHidden));
  cacheSet(cacheKey, sites);
  res.json(sites);
});

// 抓取网站元信息(管理员添加网站时用)
router.get('/fetch-meta', requireAuth, async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).json({ message: '请提供 url 参数' });
  res.json(await fetchSiteMeta(url));
});

// 签发一次性加密跳转地址(公开):前端点击后拿到 /go/<token>,由该地址经后端 302 到目标站。
// 点击计数与埋点在这里完成(与旧的 /:id/click 保持一致),/go 只负责校验和跳转。
router.get('/:id/visit-link', async (req, res) => {
  const found = await Site.findById(req.params.id).select('enabled');
  if (!found) return res.status(404).json({ message: '网站不存在' });
  if (found.enabled === false) return res.status(410).json({ message: '网站已停用' });

  const site = await Site.findByIdAndUpdate(
    req.params.id,
    { $inc: { clicks: 1 }, $set: { lastClickedAt: new Date() } },
    { new: true }
  );
  trackWap({ kind: 'site', targetId: site._id, targetName: site.name, action: 'click', ua: req.headers['user-agent'], req });
  res.json({
    url: `/go/${createVisitToken(site._id)}`,
    clicks: site.clicks,
    likes: site.likes,
    lastClickedAt: site.lastClickedAt,
  });
});

// 记录一次详情页浏览(公开)
router.post('/:id/view', async (req, res) => {
  const site = await Site.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!site) return res.status(404).json({ message: '网站不存在' });
  trackWap({ kind: 'site', targetId: site._id, targetName: site.name, action: 'view', ua: req.headers['user-agent'], req });
  res.json({ views: site.views });
});

// 热度最高的网站(公开,缓存):热度 = 浏览×1 + 跳转访问×2 + 点赞×5
router.get('/top', async (req, res) => {  const limit = Math.min(parseInt(req.query.limit) || 12, 30);
  const cacheKey = `sites:top:${limit}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);
  const sites = await Site.aggregate([
    { $match: { enabled: { $ne: false } } }, // 停用的站点不进入热门推荐
    { $addFields: {
      heat: {
        $add: [
          { $ifNull: ['$views', 0] },
          { $multiply: [{ $ifNull: ['$clicks', 0] }, 2] },
          { $multiply: [{ $ifNull: ['$likes', 0] }, 5] },
        ],
      },
    } },
    { $match: { heat: { $gt: 0 } } },
    { $sort: { heat: -1, clicks: -1 } },
    { $limit: limit },
  ]);
  cacheSet(cacheKey, sites);
  res.json(sites);
});

// 上传截图(管理员):body { data: dataURL },用于有访问验证的网站 ——
// 在自己的浏览器里通过验证后截图,粘贴上传即可得到真实截图
router.post('/upload-screenshot', requireAuth, async (req, res) => {
  const data = String(req.body?.data || '');
  const m = data.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/s);
  if (!m) return res.status(400).json({ message: '仅支持 png/jpeg/webp 图片的 dataURL' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0) return res.status(400).json({ message: '图片内容为空' });
  if (buf.length > 4 * 1024 * 1024) return res.status(400).json({ message: '图片超过 4MB 限制' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const file = `shot-${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, file), buf);
  res.json({ url: `/uploads/${file}` });
});

// 网站延迟检测(管理员专用):从服务器所在网络向目标站发请求计毫秒,缓存 5 分钟
// 访客看到的延迟由前端浏览器直接实测,不走本接口
// ?refresh=1 跳过缓存强制重测
router.get('/:id/ping', requireAuth, async (req, res) => {
  const site = await Site.findById(req.params.id).select('url');
  if (!site) return res.status(404).json({ message: '网站不存在' });
  const key = `site:ping:${site._id}`;
  if (req.query.refresh !== '1') {
    const cached = cacheGet(key);
    if (cached) return res.json(cached);
  }
  let target = site.url.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;

  const measure = async (method) => {
    const started = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      await fetch(target, { method, redirect: 'follow', signal: ctl.signal });
      return { ok: true, ms: Date.now() - started };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let result = await measure('HEAD');
  if (!result) result = await measure('GET'); // 少数站点对 HEAD 异常,退回 GET
  if (!result) result = { ok: false, ms: null };

  cacheSet(key, result, 5 * 60 * 1000);
  res.json(result);
});

// 记录一次点击(公开),同时更新最近访问时间
router.post('/:id/click', async (req, res) => {
  const site = await Site.findByIdAndUpdate(
    req.params.id,
    { $inc: { clicks: 1 }, $set: { lastClickedAt: new Date() } },
    { new: true }
  );
  if (!site) return res.status(404).json({ message: '网站不存在' });
  trackWap({ kind: 'site', targetId: site._id, targetName: site.name, action: 'click', ua: req.headers['user-agent'], req });
  res.json({ clicks: site.clicks, likes: site.likes });
});

// 点赞(公开,匿名;前端用 localStorage 去重)
router.post('/:id/like', async (req, res) => {
  const site = await Site.findByIdAndUpdate(req.params.id, { $inc: { likes: 1 } }, { new: true });
  if (!site) return res.status(404).json({ message: '网站不存在' });
  trackWap({ kind: 'site', targetId: site._id, targetName: site.name, action: 'like', ua: req.headers['user-agent'], req });
  res.json({ likes: site.likes });
});

// 取消点赞(公开,likes 不低于 0)
router.delete('/:id/like', async (req, res) => {
  const site = await Site.findOneAndUpdate(
    { _id: req.params.id, likes: { $gt: 0 } },
    { $inc: { likes: -1 } },
    { new: true }
  );
  if (!site) {
    const s = await Site.findById(req.params.id).select('likes');
    if (!s) return res.status(404).json({ message: '网站不存在' });
    return res.json({ likes: s.likes });
  }
  res.json({ likes: site.likes });
});

// 新建网站
router.post('/', requireAuth, async (req, res) => {
  const { name, url, description, details, icon, tags, screenshot, needVerify, enabled, categoryId, subcategory, sectionOrder, hiddenSections, useGlobalSections } = req.body || {};
  if (!name?.trim() || !url?.trim() || !categoryId) {
    return res.status(400).json({ message: '名称、链接和分类为必填项' });
  }
  const normalizedUrl = /^(https?:\/\/)/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
  const max = (await Site.findOne({ category: categoryId }).sort({ order: -1 }))?.order ?? -1;
  const site = await Site.create({
    name: name.trim(),
    url: normalizedUrl,
    description: description?.trim() || '',
    details: details || '',
    icon: icon?.trim() || '',
    tags: cleanTags(tags),
    screenshot: screenshot?.trim() || '',
    needVerify: needVerify === true,
    enabled: enabled !== false,
    category: categoryId,
    subcategory: String(subcategory || '').replace(/\s+/g, ' ').trim().slice(0, 30),
    sectionOrder: cleanSectionOrder(sectionOrder),
    hiddenSections: cleanHiddenSections(hiddenSections),
    useGlobalSections: useGlobalSections !== false,
    order: max + 1,
  });
  cacheClear(CACHE_PREFIX.site);
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  res.status(201).json(site);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => Site.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear(CACHE_PREFIX.site);
  res.json({ message: '排序已保存' });
});

// 更新网站
router.put('/:id', requireAuth, async (req, res) => {
  const { name, url, description, details, icon, tags, screenshot, needVerify, enabled, categoryId, subcategory, sectionOrder, hiddenSections, useGlobalSections } = req.body || {};
  const site = await Site.findByIdAndUpdate(
    req.params.id,
    {
      ...(name?.trim() && { name: name.trim() }),
      ...(url?.trim() && { url: url.trim() }),
      ...(description !== undefined && { description }),
      ...(details !== undefined && { details }),
      ...(icon !== undefined && { icon }),
      ...(tags !== undefined && { tags: cleanTags(tags) }),
      ...(screenshot !== undefined && { screenshot: String(screenshot).trim().slice(0, 500) }),
      ...(needVerify !== undefined && { needVerify: needVerify === true }),
      ...(enabled !== undefined && { enabled: enabled === true }),
      ...(categoryId && { category: categoryId }),
      ...(subcategory !== undefined && {
        subcategory: String(subcategory || '').replace(/\s+/g, ' ').trim().slice(0, 30),
      }),
      ...(sectionOrder !== undefined && { sectionOrder: cleanSectionOrder(sectionOrder) }),
      ...(hiddenSections !== undefined && { hiddenSections: cleanHiddenSections(hiddenSections) }),
      ...(useGlobalSections !== undefined && { useGlobalSections: useGlobalSections !== false }),
    },
    { new: true, runValidators: true }
  );
  if (!site) return res.status(404).json({ message: '网站不存在' });
  cacheClear(CACHE_PREFIX.site);
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  cacheClear(GLOBAL_CACHE_PREFIX.sitePing);
  res.json(site);
});

// 删除网站
router.delete('/:id', requireAuth, async (req, res) => {
  const site = await Site.findByIdAndDelete(req.params.id);
  if (!site) return res.status(404).json({ message: '网站不存在' });
  cacheClear(CACHE_PREFIX.site);
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  cacheClear(GLOBAL_CACHE_PREFIX.sitePing);
  auditHint(res, { label: site.name, detail: site.url });
  res.json({ message: '已删除' });
});

export default router;
