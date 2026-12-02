import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { GLOBAL_CACHE_PREFIX } from '../../utils/cacheKeys.js';

// 分类路由工厂:A5(一级分类路由)与 A6(二级分类路由)的同构实现收敛于此。
// 注意:网站(site)的一级分类字段结构不同(icon/image、列表带 siteCount 聚合、
// 删除为级联删除),保留在 routes/sites/categories.js,不纳入一级工厂。
// 二级分类五模块结构一致,全部由 createSubcategoryRoutes 生成。

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

/**
 * 生成一级分类路由
 * @param {object} cfg 配置
 * @param {object} cfg.Category 一级分类模型
 * @param {object} cfg.Subcategory 二级分类模型
 * @param {object} cfg.Item 内容模型(网站 / APP / 影视 / 文章 / 图书)
 * @param {object} cfg.msg 四类提示文案(emptyName / notFound / duplicate / auditDetail)
 * @param {string} cfg.emoji 默认 emoji
 * @param {string} cfg.catCache 一级分类缓存前缀(如 'appcats:')
 * @param {string} cfg.subCache 二级分类缓存前缀(如 'appsubcats:')
 * @param {string} cfg.itemCache 内容缓存前缀(如 'apps:')
 * @param {string[]} [cfg.extraCreateCaches] 新建时额外清理的缓存前缀
 * @param {string} [cfg.layoutPrefix] 删除时从首页布局中移除的 section key 前缀(仅 APP)
 * @param {object} [cfg.Layout] 布局模型(仅 APP 需要)
 */
export function createCategoryRoutes(cfg) {
  const {
    Category, Subcategory, Item, msg, emoji,
    catCache, subCache, itemCache,
    extraCreateCaches = [], layoutPrefix, Layout,
  } = cfg;
  const router = Router();

  // 公开列表(缓存)
  router.get('/', async (_req, res) => {
    const key = `${catCache}public`;
    const cached = cacheGet(key);
    if (cached) return res.json(cached);
    const list = await Category.find().sort({ order: 1, createdAt: 1 }).lean();
    cacheSet(key, list);
    res.json(list);
  });

  // 新建
  router.post('/', requireAuth, async (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ message: msg.emptyName });
    if (await Category.findOne({ name })) return res.status(400).json({ message: msg.duplicate });
    const max = (await Category.findOne().sort({ order: -1 }))?.order ?? -1;
    const cat = await Category.create({
      name,
      emoji: String(req.body?.emoji || '').trim().slice(0, 8) || emoji,
      icon: String(req.body?.icon || '').trim().slice(0, 500),
      description: String(req.body?.description || '').trim().slice(0, 100),
      order: max + 1,
    });
    cacheClear(catCache);
    for (const key of extraCreateCaches) cacheClear(key);
    res.status(201).json(cat);
  });

  // 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
  router.put('/reorder', requireAuth, async (req, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
    await Promise.all(items.map((it) => Category.findByIdAndUpdate(it._id, { order: it.order })));
    cacheClear(catCache);
    res.json({ message: '排序已保存' });
  });

  // 编辑(改名时同步内容上的分类文本)
  router.put('/:id', requireAuth, async (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ message: msg.emptyName });
    const cat = await Category.findById(req.params.id);
    if (!cat) return res.status(404).json({ message: msg.notFound });
    const oldName = cat.name;
    if (oldName !== name && await Category.findOne({ name, _id: { $ne: cat._id } })) {
      return res.status(400).json({ message: msg.duplicate });
    }
    if (req.body?.emoji !== undefined) cat.emoji = String(req.body.emoji || '').trim().slice(0, 8) || emoji;
    if (req.body?.icon !== undefined) cat.icon = String(req.body.icon || '').trim().slice(0, 500);
    if (req.body?.description !== undefined) cat.description = String(req.body.description || '').trim().slice(0, 100);
    if (oldName !== name) {
      cat.name = name;
      await cat.save();
      await Item.updateMany({ category: oldName }, { $set: { category: name } });
      cacheClear(itemCache);
    } else {
      await cat.save();
    }
    cacheClear(catCache);
    res.json(cat);
  });

  // 删除:该分类下的内容置为未分类,二级分类一并删除
  router.delete('/:id', requireAuth, async (req, res) => {
    const cat = await Category.findByIdAndDelete(req.params.id);
    if (!cat) return res.status(404).json({ message: msg.notFound });
    await Item.updateMany({ category: cat.name }, { $set: { category: '', subcategory: '' } });
    await Subcategory.deleteMany({ category: cat._id });
    if (layoutPrefix && Layout) {
      // 顺手清掉首页区块顺序里残留的分类 key,避免后台出现无主空壳区块
      await Layout.updateMany({}, { $pull: { sections: `${layoutPrefix}${cat.name}` } }).catch(() => {});
      cacheClear(GLOBAL_CACHE_PREFIX.layout);
    }
    cacheClear(catCache);
    cacheClear(subCache);
    cacheClear(itemCache);
    auditHint(res, { label: cat.name, detail: msg.auditDetail });
    res.json({ message: '已删除' });
  });

  return router;
}

/**
 * 生成二级分类路由(五模块结构一致)
 * @param {object} cfg 配置
 * @param {object} cfg.Subcategory 二级分类模型
 * @param {object} [cfg.Category] 一级分类模型(内容以分类名存 category 时需要)
 * @param {object} cfg.Item 内容模型
 * @param {string} cfg.prefix 二级分类缓存前缀(如 'appsubcats:')
 * @param {string} cfg.parentLabel 所属一级分类的显示名(如 'APP 分类')
 * @param {string} cfg.itemCache 内容缓存前缀
 * @param {boolean} [cfg.hasReorder] 是否注册 PUT /reorder(网站与 APP 无此接口)
 * @param {boolean} [cfg.matchByParentId] 内容以父分类 ObjectId 存 category(仅网站)
 * @param {string} [cfg.auditDetail] 删除时的审计说明(仅网站有)
 */
export function createSubcategoryRoutes(cfg) {
  const {
    Subcategory, Category, Item,
    prefix, parentLabel, itemCache,
    hasReorder = false, matchByParentId = false, auditDetail,
  } = cfg;
  const router = Router();

  // 公开列表:?categoryId= 只看某个一级分类下的
  router.get('/', async (req, res) => {
    const catId = String(req.query.categoryId || '');
    const key = `${prefix}${catId || 'all'}`;
    const cached = cacheGet(key);
    if (cached) return res.json(cached);
    const list = await Subcategory.find(catId ? { category: catId } : {})
      .sort({ order: 1, createdAt: 1 }).lean();
    cacheSet(key, list);
    res.json(list);
  });

  // 新建二级分类
  router.post('/', requireAuth, async (req, res) => {
    const name = cleanName(req.body?.name);
    const { category } = req.body || {};
    if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
    if (!category) return res.status(400).json({ message: `请选择所属${parentLabel}` });
    if (await Subcategory.findOne({ category, name })) {
      return res.status(400).json({ message: '该分类下已存在同名二级分类' });
    }
    const max = (await Subcategory.findOne({ category }).sort({ order: -1 }))?.order ?? -1;
    const sub = await Subcategory.create({ name, category, order: max + 1 });
    cacheClear(prefix);
    res.status(201).json(sub);
  });

  // 二级分类排序(必须注册在 PUT /:id 之前)
  if (hasReorder) {
    router.put('/reorder', requireAuth, async (req, res) => {
      const items = req.body?.items;
      if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
      await Promise.all(items.map((it) => Subcategory.findByIdAndUpdate(it._id, { order: it.order })));
      cacheClear(prefix);
      res.json({ message: '排序已保存' });
    });
  }

  // 重命名(同步更新内容上的二级分类文本)
  router.put('/:id', requireAuth, async (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) return res.status(400).json({ message: '二级分类名称不能为空' });
    const sub = await Subcategory.findById(req.params.id);
    if (!sub) return res.status(404).json({ message: '二级分类不存在' });
    const oldName = sub.name;
    if (oldName !== name) {
      if (await Subcategory.findOne({ category: sub.category, name, _id: { $ne: sub._id } })) {
        return res.status(400).json({ message: '该分类下已存在同名二级分类' });
      }
      sub.name = name;
      await sub.save();
      if (matchByParentId) {
        await Item.updateMany(
          { category: sub.category, subcategory: oldName },
          { $set: { subcategory: name } }
        );
      } else {
        const parent = await Category.findById(sub.category).select('name');
        if (parent) {
          await Item.updateMany(
            { category: parent.name, subcategory: oldName },
            { $set: { subcategory: name } }
          );
        }
      }
      cacheClear(itemCache);
    }
    cacheClear(prefix);
    res.json(sub);
  });

  // 删除:该二级分类下内容的二级分类清空
  router.delete('/:id', requireAuth, async (req, res) => {
    const sub = await Subcategory.findByIdAndDelete(req.params.id);
    if (!sub) return res.status(404).json({ message: '二级分类不存在' });
    if (matchByParentId) {
      await Item.updateMany(
        { category: sub.category, subcategory: sub.name },
        { $set: { subcategory: '' } }
      );
    } else {
      const parent = await Category.findById(sub.category).select('name');
      if (parent) {
        await Item.updateMany(
          { category: parent.name, subcategory: sub.name },
          { $set: { subcategory: '' } }
        );
      }
    }
    cacheClear(prefix);
    cacheClear(itemCache);
    const hint = { label: sub.name };
    if (auditDetail) hint.detail = auditDetail;
    auditHint(res, hint);
    res.json({ message: '已删除' });
  });

  return router;
}
