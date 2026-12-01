import { Router } from 'express';
import Subcategory from '../../models/sites/Subcategory.js';
import Site from '../../models/sites/Site.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表(缓存):?categoryId= 只看某个一级分类下的
router.get('/', async (req, res) => {
  const catId = String(req.query.categoryId || '');
  const key = `subcats:${catId || 'all'}`;
  const cached = cacheGet(key);
  if (cached) return res.json(cached);
  const filter = catId ? { category: catId } : {};
  const list = await Subcategory.find(filter).sort({ order: 1, createdAt: 1 }).lean();
  cacheSet(key, list);
  res.json(list);
});

// 新建二级分类
router.post('/', requireAuth, async (req, res) => {
  const { name, category } = req.body || {};
  const n = cleanName(name);
  if (!n) return res.status(400).json({ message: '二级分类名称不能为空' });
  if (!category) return res.status(400).json({ message: '请选择所属一级分类' });
  const exists = await Subcategory.findOne({ category, name: n });
  if (exists) return res.status(400).json({ message: '该分类下已存在同名二级分类' });
  const max = (await Subcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
  const sub = await Subcategory.create({ name: n, category, order: max + 1 });
  cacheClear('subcats:');
  res.status(201).json(sub);
});

// 重命名(同步更新该分类下站点的 subcategory 文本)
router.put('/:id', requireAuth, async (req, res) => {
  const n = cleanName(req.body?.name);
  if (!n) return res.status(400).json({ message: '二级分类名称不能为空' });
  const sub = await Subcategory.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const oldName = sub.name;
  if (oldName !== n) {
    const dup = await Subcategory.findOne({ category: sub.category, name: n, _id: { $ne: sub._id } });
    if (dup) return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    sub.name = n;
    await sub.save();
    await Site.updateMany(
      { category: sub.category, subcategory: oldName },
      { $set: { subcategory: n } }
    );
    cacheClear('sites:');
  }
  cacheClear('subcats:');
  res.json(sub);
});

// 删除(该分类下站点的 subcategory 一并清空)
router.delete('/:id', requireAuth, async (req, res) => {
  const sub = await Subcategory.findByIdAndDelete(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  await Site.updateMany(
    { category: sub.category, subcategory: sub.name },
    { $set: { subcategory: '' } }
  );
  cacheClear('subcats:');
  cacheClear('sites:');
  auditHint(res, { label: sub.name, detail: '该二级分类下的网站已改为未分组' });
  res.json({ message: '已删除' });
});

export default router;
