import { Router } from 'express';
import Category from '../../models/sites/Category.js';
import Subcategory from '../../models/sites/Subcategory.js';
import Site from '../../models/sites/Site.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

const router = Router();

// 分类列表(公开,缓存):附带各分类网站数量
router.get('/', async (_req, res) => {
  const cached = cacheGet(`${CATEGORY_CACHE_PREFIX.site}list`);
  if (cached) return res.json(cached);
  const [categories, counts] = await Promise.all([
    Category.find().sort({ order: 1, createdAt: 1 }).lean(),
    Site.aggregate([
      { $match: { enabled: { $ne: false } } }, // 分类计数不含停用站
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ]);
  const countMap = Object.fromEntries(counts.map((c) => [String(c._id), c.count]));
  const result = categories.map((c) => ({ ...c, siteCount: countMap[String(c._id)] || 0 }));
  cacheSet(`${CATEGORY_CACHE_PREFIX.site}list`, result);
  res.json(result);
});

// 新建分类
router.post('/', requireAuth, async (req, res) => {
  const { name, icon, image, description } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ message: '分类名称不能为空' });
  const max = (await Category.findOne().sort({ order: -1 }))?.order ?? -1;
  const category = await Category.create({
    name: name.trim(),
    icon: icon || '📁',
    image: String(image || '').trim(),
    description: description || '',
    order: max + 1,
  });
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  res.status(201).json(category);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(
    items.map((it) => Category.findByIdAndUpdate(it._id, { order: it.order }))
  );
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  res.json({ message: '排序已保存' });
});

// 更新分类
router.put('/:id', requireAuth, async (req, res) => {
  const { name, icon, image, description } = req.body || {};
  const category = await Category.findByIdAndUpdate(
    req.params.id,
    {
      ...(name?.trim() && { name: name.trim() }),
      ...(icon && { icon }),
      ...(image !== undefined && { image: String(image || '').trim() }),
      ...(description !== undefined && { description }),
    },
    { new: true, runValidators: true }
  );
  if (!category) return res.status(404).json({ message: '分类不存在' });
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  res.json(category);
});

// 删除分类(级联删除其下网站)
router.delete('/:id', requireAuth, async (req, res) => {
  const category = await Category.findByIdAndDelete(req.params.id);
  if (!category) return res.status(404).json({ message: '分类不存在' });
  await Site.deleteMany({ category: req.params.id });
  await Subcategory.deleteMany({ category: req.params.id });
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  cacheClear(CACHE_PREFIX.site);
  cacheClear(SUBCATEGORY_CACHE_PREFIX.site);
  auditHint(res, { label: category.name, detail: '连同其下网站与二级分类一起删除' });
  res.json({ message: '已删除分类及其下网站、二级分类' });
});

export default router;
