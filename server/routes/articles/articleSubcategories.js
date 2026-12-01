import { Router } from 'express';
import ArticleSubcategory from '../../models/articles/ArticleSubcategory.js';
import ArticleCategory from '../../models/articles/ArticleCategory.js';
import Article from '../../models/articles/Article.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表:?categoryId= 只看某个文章一级分类下的
router.get('/', async (req, res) => {
  const catId = String(req.query.categoryId || '');
  const key = `articlesubcats:${catId || 'all'}`;
  const cached = cacheGet(key);
  if (cached) return res.json(cached);
  const list = await ArticleSubcategory.find(catId ? { category: catId } : {})
    .sort({ order: 1, createdAt: 1 }).lean();
  cacheSet(key, list);
  res.json(list);
});

// 新建二级分类
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const { category } = req.body || {};
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  if (!category) return res.status(400).json({ message: '请选择所属文章分类' });
  if (await ArticleSubcategory.findOne({ category, name })) {
    return res.status(400).json({ message: '该分类下已存在同名二级分类' });
  }
  const max = (await ArticleSubcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
  const sub = await ArticleSubcategory.create({ name, category, order: max + 1 });
  cacheClear('articlesubcats:');
  res.status(201).json(sub);
});

// 二级分类排序(注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => ArticleSubcategory.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('articlesubcats:');
  res.json({ message: '排序已保存' });
});

// 重命名(同步更新 Article 上的二级分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
  const sub = await ArticleSubcategory.findById(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const oldName = sub.name;
  if (oldName !== name) {
    if (await ArticleSubcategory.findOne({ category: sub.category, name, _id: { $ne: sub._id } })) {
      return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    }
    sub.name = name;
    await sub.save();
    const parent = await ArticleCategory.findById(sub.category).select('name');
    if (parent) {
      await Article.updateMany(
        { category: parent.name, subcategory: oldName },
        { $set: { subcategory: name } }
      );
    }
    cacheClear('articles:');
  }
  cacheClear('articlesubcats:');
  res.json(sub);
});

// 删除:该二级分类下文章的二级分类清空
router.delete('/:id', requireAuth, async (req, res) => {
  const sub = await ArticleSubcategory.findByIdAndDelete(req.params.id);
  if (!sub) return res.status(404).json({ message: '二级分类不存在' });
  const parent = await ArticleCategory.findById(sub.category).select('name');
  if (parent) {
    await Article.updateMany(
      { category: parent.name, subcategory: sub.name },
      { $set: { subcategory: '' } }
    );
  }
  cacheClear('articlesubcats:');
  cacheClear('articles:');
  auditHint(res, { label: sub.name });
  res.json({ message: '已删除' });
});

export default router;
