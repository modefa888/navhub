import { Router } from 'express';
import MediaCategory from '../../models/media/MediaCategory.js';
import MediaSubcategory from '../../models/media/MediaSubcategory.js';
import Media from '../../models/media/Media.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表(缓存)
router.get('/', async (_req, res) => {
  const cached = cacheGet('mediacats:public');
  if (cached) return res.json(cached);
  const list = await MediaCategory.find().sort({ order: 1, createdAt: 1 }).lean();
  cacheSet('mediacats:public', list);
  res.json(list);
});

// 新建一级分类
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '影视分类名称不能为空' });
  if (await MediaCategory.findOne({ name })) return res.status(400).json({ message: '已存在同名影视分类' });
  const max = (await MediaCategory.findOne().sort({ order: -1 }))?.order ?? -1;
  const cat = await MediaCategory.create({
    name,
    emoji: String(req.body?.emoji || '').trim().slice(0, 8) || '🎬',
    icon: String(req.body?.icon || '').trim().slice(0, 500),
    description: String(req.body?.description || '').trim().slice(0, 100),
    order: max + 1,
  });
  cacheClear('mediacats:');
  res.status(201).json(cat);
});

// 批量排序(必须注册在 PUT /:id 之前)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => MediaCategory.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('mediacats:');
  res.json({ message: '排序已保存' });
});

// 编辑(改名时同步 Media 上的分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) return res.status(400).json({ message: '影视分类名称不能为空' });
  const cat = await MediaCategory.findById(req.params.id);
  if (!cat) return res.status(404).json({ message: '影视分类不存在' });
  const oldName = cat.name;
  if (oldName !== name && await MediaCategory.findOne({ name, _id: { $ne: cat._id } })) {
    return res.status(400).json({ message: '已存在同名影视分类' });
  }
  if (req.body?.emoji !== undefined) cat.emoji = String(req.body.emoji || '').trim().slice(0, 8) || '🎬';
  if (req.body?.icon !== undefined) cat.icon = String(req.body.icon || '').trim().slice(0, 500);
  if (req.body?.description !== undefined) cat.description = String(req.body.description || '').trim().slice(0, 100);
  if (oldName !== name) {
    cat.name = name;
    await cat.save();
    await Media.updateMany({ category: oldName }, { $set: { category: name } });
    cacheClear('media:');
  } else {
    await cat.save();
  }
  cacheClear('mediacats:');
  res.json(cat);
});

// 删除:该分类下的影视置为未分类,二级分类一并删除
router.delete('/:id', requireAuth, async (req, res) => {
  const cat = await MediaCategory.findByIdAndDelete(req.params.id);
  if (!cat) return res.status(404).json({ message: '影视分类不存在' });
  await Media.updateMany({ category: cat.name }, { $set: { category: '', subcategory: '' } });
  await MediaSubcategory.deleteMany({ category: cat._id });
  cacheClear('mediacats:');
  cacheClear('mediasubcats:');
  cacheClear('media:');
  auditHint(res, { label: cat.name, detail: '该分类下的影视已改为未分类' });
  res.json({ message: '已删除' });
});

export default router;
