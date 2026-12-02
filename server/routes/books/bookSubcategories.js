import { Router } from 'express';
import BookSubcategory from '../../models/books/BookSubcategory.js';
import BookCategory from '../../models/books/BookCategory.js';
import Book from '../../models/books/Book.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表:?categoryId= 只看某个图书一级分类下的
router.get('/', async (req, res) => {
  const catId = String(req.query.categoryId || '');
  const key = `booksubcats:${catId || 'all'}`;
  const cached = cacheGet(key);
  if (cached) return res.json(cached);
  const list = await BookSubcategory.find(catId ? { category: catId } : {})
    .sort({ order: 1, createdAt: 1 }).lean();
  cacheSet(key, list);
  res.json(list);
});

// 新建二级分类
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const { category } = req.body || {};
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  if (!category) return res.status(400).json({ message: '请选择所属图书分类' });
  if (await BookSubcategory.findOne({ category, name })) {
    return res.status(400).json({ message: '该分类下已存在同名二级分类' });
  }
  const max = (await BookSubcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
  const sub = await BookSubcategory.create({ name, category, order: max + 1 });
  cacheClear('booksubcats:');
  res.status(201).json(sub);
});

// 二级分类排序(注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => BookSubcategory.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('booksubcats:');
  res.json({ message: '排序已保存' });
});

// 重命名(同步更新 Book 上的二级分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  const sub = await BookSubcategory.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const oldName = sub.name;
  if (oldName !== name) {
    if (await BookSubcategory.findOne({ category: sub.category, name, _id: { $ne: sub._id } })) {
      return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    }
    sub.name = name;
    await sub.save();
    const parent = await BookCategory.findById(sub.category).select('name');
    if (parent) {
      await Book.updateMany(
        { category: parent.name, subcategory: oldName },
        { $set: { subcategory: name } }
      );
    }
    cacheClear('books:');
  }
  cacheClear('booksubcats:');
  res.json(sub);
});

// 删除:该二级分类下图书的二级分类清空
router.delete('/:id', requireAuth, async (req, res) => {
  const sub = await BookSubcategory.findByIdAndDelete(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const parent = await BookCategory.findById(sub.category).select('name');
  if (parent) {
    await Book.updateMany(
      { category: parent.name, subcategory: sub.name },
      { $set: { subcategory: '' } }
    );
  }
  cacheClear('booksubcats:');
  cacheClear('books:');
  auditHint(res, { label: sub.name });
  res.json({ message: '已删除' });
});

export default router;
