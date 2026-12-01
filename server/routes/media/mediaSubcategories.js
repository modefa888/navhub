import { Router } from 'express';
import MediaSubcategory from '../../models/media/MediaSubcategory.js';
import MediaCategory from '../../models/media/MediaCategory.js';
import Media from '../../models/media/Media.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表:?categoryId= 只看某个影视一级分类下的
router.get('/', async (req, res) => {
  const catId = String(req.query.categoryId || '');
  const key = `mediasubcats:${catId || 'all'}`;
  const cached = cacheGet(key);
  if (cached) return res.json(cached);
  const list = await MediaSubcategory.find(catId ? { category: catId } : {})
    .sort({ order: 1, createdAt: 1 }).lean();
  cacheSet(key, list);
  res.json(list);
});

// 新建二级分类
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const { category } = req.body || {};
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  if (!category) return res.status(400).json({ message: '请选择所属影视分类' });
  if (await MediaSubcategory.findOne({ category, name })) {
    return res.status(400).json({ message: '该分类下已存在同名二级分类' });
  }
  const max = (await MediaSubcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
  const sub = await MediaSubcategory.create({ name, category, order: max + 1 });
  cacheClear('mediasubcats:');
  res.status(201).json(sub);
});

// 二级分类排序(注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => MediaSubcategory.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('mediasubcats:');
  res.json({ message: '排序已保存' });
});

// 重命名(同步更新 Media 上的二级分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  const sub = await MediaSubcategory.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const oldName = sub.name;
  if (oldName !== name) {
    if (await MediaSubcategory.findOne({ category: sub.category, name, _id: { $ne: sub._id } })) {
      return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    }
    sub.name = name;
    await sub.save();
    const parent = await MediaCategory.findById(sub.category).select('name');
    if (parent) {
      await Media.updateMany(
        { category: parent.name, subcategory: oldName },
        { $set: { subcategory: name } }
      );
    }
    cacheClear('media:');
  }
  cacheClear('mediasubcats:');
  res.json(sub);
});

// 删除:该二级分类下影视的二级分类清空
router.delete('/:id', requireAuth, async (req, res) => {
  const sub = await MediaSubcategory.findByIdAndDelete(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const parent = await MediaCategory.findById(sub.category).select('name');
  if (parent) {
    await Media.updateMany(
      { category: parent.name, subcategory: sub.name },
      { $set: { subcategory: '' } }
    );
  }
  cacheClear('mediasubcats:');
  cacheClear('media:');
  auditHint(res, { label: sub.name });
  res.json({ message: '已删除' });
});

export default router;
