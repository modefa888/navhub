import { Router } from 'express';
import Ad from '../../models/ads/Ad.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { CATEGORY_TYPES } from '../../utils/categoryTypes.js';
import { GLOBAL_CACHE_PREFIX } from '../../utils/cacheKeys.js';

const router = Router();

// 清洗定时上下线时间:空值/非法日期统一为 null
function normalizeTime(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
// 某条广告此刻是否处于投放时间段内(过期自动下线不依赖缓存刷新)
function inTimeWindow(ad, now) {
  if (ad.startAt && new Date(ad.startAt).getTime() > now) return false;
  if (ad.endAt && new Date(ad.endAt).getTime() <= now) return false;
  return true;
}

// 公开广告列表(缓存基础数据 + 实时时间过滤):仅返回已上线且在投放时间段内的
router.get('/', async (_req, res) => {
  let ads = cacheGet(`${GLOBAL_CACHE_PREFIX.ads}public`);
  if (!ads) {
    ads = await Ad.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean();
    cacheSet(`${GLOBAL_CACHE_PREFIX.ads}public`, ads);
  }
  const now = Date.now();
  res.json(ads.filter((ad) => inTimeWindow(ad, now)));
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const ads = await Ad.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json(ads);
});

// 新建广告
router.post('/', requireAuth, async (req, res) => {
  const { name, type, position, afterCategory, appCategory, scope, title, icon, description, imageUrl, linkUrl, html, enabled, closable, heat, rating, width, height, cardStyle, imageOnly, startAt, endAt } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ message: '广告名称不能为空' });
  const startTime = normalizeTime(startAt);
  const endTime = normalizeTime(endAt);
  if (startTime && endTime && endTime <= startTime) return res.status(400).json({ message: '下线时间必须晚于上线时间' });
  const max = (await Ad.findOne().sort({ order: -1 }))?.order ?? -1;
  const ad = await Ad.create({
    name: name.trim(),
    type: type || 'image',
    position: position || 'banner',
    afterCategory: afterCategory || null,
    appCategory: String(appCategory || '').trim().slice(0, 30),
    scope: scope === 'category' ? 'category' : scope === 'shared' ? 'shared' : 'home',
    title: title || '',
    icon: String(icon || '📢').trim().slice(0, 8) || '📢',
    description: description || '',
    imageUrl: imageUrl || '',
    linkUrl: linkUrl || '',
    html: html || '',
    enabled: enabled !== false,
    startAt: startTime,
    endAt: endTime,
    closable: closable === true,
    heat: Number(heat) || 0,
    rating: Number(rating) || 0,
    width: Math.max(0, Math.min(2000, Number(width) || 0)),
    height: Math.max(0, Math.min(2000, Number(height) || 0)),
    cardStyle: CATEGORY_TYPES.includes(cardStyle) ? cardStyle : 'auto',
    imageOnly: imageOnly === true,
    order: max + 1,
  });
  cacheClear(GLOBAL_CACHE_PREFIX.ads);
  res.status(201).json(ad);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => Ad.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear(GLOBAL_CACHE_PREFIX.ads);
  res.json({ message: '排序已保存' });
});

// 更新广告(仅覆盖提交的字段)
router.put('/:id', requireAuth, async (req, res) => {
  const { name, type, position, afterCategory, appCategory, scope, title, icon, description, imageUrl, linkUrl, html, enabled, closable, heat, rating, width, height, cardStyle, imageOnly, startAt, endAt } = req.body || {};
  // 校验时间段:有明确提交时按提交值算,否则沿用库中现有值
  if (startAt !== undefined || endAt !== undefined) {
    const current = startAt !== undefined && endAt !== undefined ? null : await Ad.findById(req.params.id).lean();
    const startTime = startAt !== undefined ? normalizeTime(startAt) : (current?.startAt ? new Date(current.startAt) : null);
    const endTime = endAt !== undefined ? normalizeTime(endAt) : (current?.endAt ? new Date(current.endAt) : null);
    if (startTime && endTime && endTime <= startTime) return res.status(400).json({ message: '下线时间必须晚于上线时间' });
  }
  const ad = await Ad.findByIdAndUpdate(
    req.params.id,
    {
      ...(name?.trim() && { name: name.trim() }),
      ...(type && { type }),
      ...(position && { position }),
      ...(afterCategory !== undefined && { afterCategory: afterCategory || null }),
      ...(appCategory !== undefined && { appCategory: String(appCategory || '').trim().slice(0, 30) }),
      ...(scope !== undefined && { scope: scope === 'category' ? 'category' : scope === 'shared' ? 'shared' : 'home' }),
      ...(title !== undefined && { title }),
      ...(icon !== undefined && { icon: String(icon || '📢').trim().slice(0, 8) || '📢' }),
      ...(description !== undefined && { description }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(linkUrl !== undefined && { linkUrl }),
      ...(html !== undefined && { html }),
      ...(enabled !== undefined && { enabled }),
      ...(startAt !== undefined && { startAt: normalizeTime(startAt) }),
      ...(endAt !== undefined && { endAt: normalizeTime(endAt) }),
      ...(closable !== undefined && { closable }),
      ...(heat !== undefined && { heat: Number(heat) || 0 }),
      ...(rating !== undefined && { rating: Number(rating) || 0 }),
      ...(width !== undefined && { width: Math.max(0, Math.min(2000, Number(width) || 0)) }),
      ...(height !== undefined && { height: Math.max(0, Math.min(2000, Number(height) || 0)) }),
      ...(cardStyle !== undefined && { cardStyle: CATEGORY_TYPES.includes(cardStyle) ? cardStyle : 'auto' }),
      ...(imageOnly !== undefined && { imageOnly }),
    },
    { new: true, runValidators: true }
  );
  if (!ad) return res.status(404).json({ message: '广告不存在' });
  cacheClear(GLOBAL_CACHE_PREFIX.ads);
  res.json(ad);
});

// 删除广告
router.delete('/:id', requireAuth, async (req, res) => {
  const ad = await Ad.findByIdAndDelete(req.params.id);
  if (!ad) return res.status(404).json({ message: '广告不存在' });
  cacheClear(GLOBAL_CACHE_PREFIX.ads);
  auditHint(res, { label: ad.name, detail: ad.title || ad.position });
  res.json({ message: '已删除' });
});

// 记录一次广告点击(公开)
router.post('/:id/click', async (req, res) => {
  const ad = await Ad.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }, { new: true });
  if (!ad) return res.status(404).json({ message: '广告不存在' });
  res.json({ clicks: ad.clicks });
});

export default router;
