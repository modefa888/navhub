import { Router } from 'express';
import Ad from '../../models/ads/Ad.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

// 公开广告列表(缓存):仅返回已上线的,按排序号排列
router.get('/', async (_req, res) => {
  const cached = cacheGet('ads:public');
  if (cached) return res.json(cached);
  const ads = await Ad.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean();
  cacheSet('ads:public', ads);
  res.json(ads);
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const ads = await Ad.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json(ads);
});

// 新建广告
router.post('/', requireAuth, async (req, res) => {
  const { name, type, position, afterCategory, appCategory, title, description, imageUrl, linkUrl, html, enabled, closable, heat, imageOnly } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ message: '广告名称不能为空' });
  const max = (await Ad.findOne().sort({ order: -1 }))?.order ?? -1;
  const ad = await Ad.create({
    name: name.trim(),
    type: type || 'image',
    position: position || 'banner',
    afterCategory: afterCategory || null,
    appCategory: String(appCategory || '').trim().slice(0, 30),
    title: title || '',
    description: description || '',
    imageUrl: imageUrl || '',
    linkUrl: linkUrl || '',
    html: html || '',
    enabled: enabled !== false,
    closable: closable === true,
    heat: Number(heat) || 0,
    imageOnly: imageOnly === true,
    order: max + 1,
  });
  cacheClear('ads:');
  res.status(201).json(ad);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => Ad.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('ads:');
  res.json({ message: '排序已保存' });
});

// 更新广告(仅覆盖提交的字段)
router.put('/:id', requireAuth, async (req, res) => {
  const { name, type, position, afterCategory, appCategory, title, description, imageUrl, linkUrl, html, enabled, closable, heat, imageOnly } = req.body || {};
  const ad = await Ad.findByIdAndUpdate(
    req.params.id,
    {
      ...(name?.trim() && { name: name.trim() }),
      ...(type && { type }),
      ...(position && { position }),
      ...(afterCategory !== undefined && { afterCategory: afterCategory || null }),
      ...(appCategory !== undefined && { appCategory: String(appCategory || '').trim().slice(0, 30) }),
      ...(title !== undefined && { title }),
      ...(description !== undefined && { description }),
      ...(imageUrl !== undefined && { imageUrl }),
      ...(linkUrl !== undefined && { linkUrl }),
      ...(html !== undefined && { html }),
      ...(enabled !== undefined && { enabled }),
      ...(closable !== undefined && { closable }),
      ...(heat !== undefined && { heat: Number(heat) || 0 }),
      ...(imageOnly !== undefined && { imageOnly }),
    },
    { new: true, runValidators: true }
  );
  if (!ad) return res.status(404).json({ message: '广告不存在' });
  cacheClear('ads:');
  res.json(ad);
});

// 删除广告
router.delete('/:id', requireAuth, async (req, res) => {
  const ad = await Ad.findByIdAndDelete(req.params.id);
  if (!ad) return res.status(404).json({ message: '广告不存在' });
  cacheClear('ads:');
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
