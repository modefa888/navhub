import { Router } from 'express';
import AppSubcategory from '../../models/apps/AppSubcategory.js';
import AppCategory from '../../models/apps/AppCategory.js';
import App from '../../models/apps/App.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表(缓存):?categoryId= 只看某个 APP 一级分类下的
router.get('/', async (req, res) => {
  const catId = String(req.query.categoryId || '');
  const key = `appsubcats:${catId || 'all'}`;
  const cached = cacheGet(key);
  if (cached) return res.json(cached);
  const filter = catId ? { category: catId } : {};
  const list = await AppSubcategory.find(filter).sort({ order: 1, createdAt: 1 }).lean();
  cacheSet(key, list);
  res.json(list);
});

// 新建二级分类
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const { category } = req.body || {};
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  if (!category) return res.status(400).json({ message: '请选择所属 APP 分类' });
  const exists = await AppSubcategory.findOne({ category, name });
  if (exists) return res.status(400).json({ message: '该分类下已存在同名二级分类' });
  const max = (await AppSubcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
  const sub = await AppSubcategory.create({ name, category, order: max + 1 });
  cacheClear('appsubcats:');
  res.status(201).json(sub);
});

// 重命名(同步更新 APP 上的二级分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  const sub = await AppSubcategory.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const oldName = sub.name;
  if (oldName !== name) {
    const dup = await AppSubcategory.findOne({ category: sub.category, name, _id: { $ne: sub._id } });
    if (dup) return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    sub.name = name;
    await sub.save();
    const parent = await AppCategory.findById(sub.category).select('name');
    if (parent) {
      await App.updateMany(
        { category: parent.name, subcategory: oldName },
        { $set: { subcategory: name } }
      );
    }
    cacheClear('apps:');
  }
  cacheClear('appsubcats:');
  res.json(sub);
});

// 删除(该分类下 APP 的二级分类一并清空)
router.delete('/:id', requireAuth, async (req, res) => {
  const sub = await AppSubcategory.findByIdAndDelete(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const parent = await AppCategory.findById(sub.category).select('name');
  if (parent) {
    await App.updateMany(
      { category: parent.name, subcategory: sub.name },
      { $set: { subcategory: '' } }
    );
  }
  cacheClear('appsubcats:');
  cacheClear('apps:');
  auditHint(res, { label: sub.name });
  res.json({ message: '已删除' });
});

export default router;
