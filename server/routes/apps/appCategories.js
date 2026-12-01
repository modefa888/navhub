import { Router } from 'express';
import AppCategory from '../../models/apps/AppCategory.js';
import AppSubcategory from '../../models/apps/AppSubcategory.js';
import App from '../../models/apps/App.js';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);

// 公开列表(缓存)
router.get('/', async (_req, res) => {
  const cached = cacheGet('appcats:public');
  if (cached) return res.json(cached);
  const list = await AppCategory.find().sort({ order: 1, createdAt: 1 }).lean();
  cacheSet('appcats:public', list);
  res.json(list);
});

// 新建
router.post('/', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const icon = String(req.body?.icon || '').trim().slice(0, 500);
  const emoji = String(req.body?.emoji || '').trim().slice(0, 8) || '📱';
  const description = String(req.body?.description || '').trim().slice(0, 100);
  if (!name) return res.status(400).json({ message: 'APP 分类名称不能为空' });
  const exists = await AppCategory.findOne({ name });
  if (exists) return res.status(400).json({ message: '已存在同名 APP 分类' });
  const max = (await AppCategory.findOne().sort({ order: -1 }))?.order ?? -1;
  const cat = await AppCategory.create({ name, icon, emoji, description, order: max + 1 });
  cacheClear('appcats:');
  cacheClear('apps:');
  res.status(201).json(cat);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => AppCategory.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear('appcats:');
  res.json({ message: '排序已保存' });
});

// 重命名(同步更新 APP 上的分类文本)
router.put('/:id', requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  const icon = req.body?.icon === undefined ? undefined : String(req.body.icon || '').trim().slice(0, 500);
  const emoji = req.body?.emoji === undefined ? undefined : String(req.body.emoji || '').trim().slice(0, 8);
  const description = req.body?.description === undefined
    ? undefined
    : String(req.body.description || '').trim().slice(0, 100);
  if (!name) return res.status(400).json({ message: 'APP 分类名称不能为空' });
  const cat = await AppCategory.findById(req.params.id);
  if (!cat) return res.status(404).json({ message: 'APP 分类不存在' });
  if (icon !== undefined) cat.icon = icon;
  if (emoji !== undefined) cat.emoji = emoji || '📱';
  if (description !== undefined) cat.description = description;
  const oldName = cat.name;
  if (oldName !== name) {
    const dup = await AppCategory.findOne({ name, _id: { $ne: cat._id } });
    if (dup) return res.status(400).json({ message: '已存在同名 APP 分类' });
    cat.name = name;
    await cat.save();
    await App.updateMany({ category: oldName }, { $set: { category: name } });
    cacheClear('apps:');
  } else if (icon !== undefined) {
    // 只改了图标
    await cat.save();
  }
  cacheClear('appcats:');
  res.json(cat);
});

// 删除(该分类下的 APP 置为未分类)
router.delete('/:id', requireAuth, async (req, res) => {
  const cat = await AppCategory.findByIdAndDelete(req.params.id);
  if (!cat) return res.status(404).json({ message: 'APP 分类不存在' });
  await App.updateMany({ category: cat.name }, { $set: { category: '', subcategory: '' } });
  await AppSubcategory.deleteMany({ category: cat._id });
  // 顺手清掉首页区块顺序里残留的这个分类 key,避免后台出现无主空壳区块
  await Layout.updateMany({}, { $pull: { sections: `appcat:${cat.name}` } }).catch(() => {});
  cacheClear('layout:');
  cacheClear('appcats:');
  cacheClear('appsubcats:');
  cacheClear('apps:');
  auditHint(res, { label: cat.name, detail: '该分类下的 APP 已改为未分类' });
  res.json({ message: '已删除' });
});

export default router;
