import { Router } from 'express';
import App from '../../models/apps/App.js';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';
import { CACHE_PREFIX } from '../../utils/cacheKeys.js';
import { trackWap } from '../../utils/wapTrack.js';
import { createSectionUtils } from '../../utils/sectionOrder.js';
import { stripNetdisk } from '../../utils/netdiskAccess.js';

const router = Router();

// 标签清洗:去重去空,单个 ≤20 字,最多 8 个
function cleanTags(tags) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const out = [];
  for (const t of tags) {
    const v = String(t).trim().slice(0, 20);
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
    if (out.length >= 8) break;
  }
  return out;
}

// 截图地址清洗:仅保留字符串,最多 12 张
function cleanShots(list) {
  if (!Array.isArray(list)) return [];
  return list.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12);
}

// 分类名清洗:去空白,最长 30 字(空字符串表示未分类)
function cleanCategory(v) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);
}

// 网盘链接:允许 http(s)/magnet 等安全协议,拒绝 javascript:;带提取码
function cleanNetdiskUrl(raw) {
  const v = String(raw ?? '').trim().slice(0, 500);
  if (!v || /^javascript:/i.test(v)) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    return /^(https?|magnet|ed2k|thunder):/i.test(v) ? v : '';
  }
  return `https://${v}`;
}
function cleanNetdiskLinks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((it) => {
      const url = cleanNetdiskUrl(typeof it === 'string' ? it : it?.url);
      return {
        label: String(typeof it === 'string' ? '' : it?.label || '').replace(/\s+/g, ' ').trim().slice(0, 30) || '网盘下载',
        url,
        code: String(typeof it === 'string' ? '' : it?.code || '').trim().slice(0, 20),
      };
    })
    .filter((it) => it.url)
    .slice(0, 8);
}

// 详情页模块顺序与隐藏过滤由公共工具统一实现（inPlace 补齐，新增模块按默认相对位置插入）
const {
  layoutKey: APP_SECTION_LAYOUT_KEY,
  cleanOrder: cleanSectionOrder,
  cleanHidden: cleanHiddenSections,
  withGlobal: withAppSections,
} = createSectionUtils('app', { mode: 'inPlace' });

// 公开列表(缓存):仅返回已上线的,按排序号排列
router.get('/', async (_req, res) => {
  const cached = cacheGet(`${CACHE_PREFIX.app}public`);
  if (cached) return res.json(cached);
  const [docs, layoutDoc] = await Promise.all([
    App.find({ enabled: true }).sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: APP_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = cleanSectionOrder(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const apps = docs.map((doc) => stripNetdisk(withAppSections(doc, globalOrder, globalHidden)));
  cacheSet(`${CACHE_PREFIX.app}public`, apps);
  res.json(apps);
});

// 管理列表(含停用项)
router.get('/all', requireAuth, async (_req, res) => {
  const [docs, layoutDoc] = await Promise.all([
    App.find().sort({ order: 1, createdAt: 1 }).lean(),
    Layout.findOne({ key: APP_SECTION_LAYOUT_KEY }).lean(),
  ]);
  const globalOrder = cleanSectionOrder(layoutDoc?.sections);
  const globalHidden = cleanHiddenSections(layoutDoc?.hiddenSections);
  const apps = docs.map((doc) => withAppSections(doc, globalOrder, globalHidden));
  res.json(apps);
});

// 新建 APP
router.post('/', requireAuth, async (req, res) => {
  const { name, category, subcategory, icon, description, details, platform, downloadUrl, netdiskLinks, version, size, tags, screenshots, orientation, sectionOrder, hiddenSections, useGlobalSections, enabled } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ message: 'APP 名称不能为空' });
  const max = (await App.findOne().sort({ order: -1 }))?.order ?? -1;
  const app = await App.create({
    name: name.trim(),
    category: cleanCategory(category),
    subcategory: cleanCategory(subcategory),
    icon: icon || '',
    description: description || '',
    details: details || '',
    platform: ['android', 'ios', 'both'].includes(platform) ? platform : 'android',
    downloadUrl: downloadUrl || '',
    netdiskLinks: cleanNetdiskLinks(netdiskLinks),
    version: version || '',
    size: size || '',
    tags: cleanTags(tags),
    screenshots: cleanShots(screenshots),
    orientation: orientation === 'landscape' ? 'landscape' : 'portrait',
    sectionOrder: cleanSectionOrder(sectionOrder),
    hiddenSections: cleanHiddenSections(hiddenSections),
    useGlobalSections: useGlobalSections !== false,
    enabled: enabled !== false,
    order: max + 1,
  });
  cacheClear(CACHE_PREFIX.app);
  res.status(201).json(app);
});

// 批量排序(必须注册在 PUT /:id 之前,否则 "reorder" 会被当作 :id)
router.put('/reorder', requireAuth, async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items)) return res.status(400).json({ message: '参数错误' });
  await Promise.all(items.map((it) => App.findByIdAndUpdate(it._id, { order: it.order })));
  cacheClear(CACHE_PREFIX.app);
  res.json({ message: '排序已保存' });
});

// 更新 APP(仅覆盖提交的字段)
router.put('/:id', requireAuth, async (req, res) => {
  const { name, category, subcategory, icon, description, details, platform, downloadUrl, netdiskLinks, version, size, tags, screenshots, orientation, sectionOrder, hiddenSections, useGlobalSections, enabled } = req.body || {};
  const app = await App.findByIdAndUpdate(
    req.params.id,
    {
      ...(name?.trim() && { name: name.trim() }),
      ...(category !== undefined && { category: cleanCategory(category) }),
      ...(subcategory !== undefined && { subcategory: cleanCategory(subcategory) }),
      ...(icon !== undefined && { icon }),
      ...(description !== undefined && { description }),
      ...(details !== undefined && { details }),
      ...(platform !== undefined && ['android', 'ios', 'both'].includes(platform) && { platform }),
      ...(downloadUrl !== undefined && { downloadUrl }),
      ...(netdiskLinks !== undefined && { netdiskLinks: cleanNetdiskLinks(netdiskLinks) }),
      ...(version !== undefined && { version }),
      ...(size !== undefined && { size }),
      ...(tags !== undefined && { tags: cleanTags(tags) }),
      ...(screenshots !== undefined && { screenshots: cleanShots(screenshots) }),
      ...(orientation !== undefined && { orientation: orientation === 'landscape' ? 'landscape' : 'portrait' }),
      ...(sectionOrder !== undefined && { sectionOrder: cleanSectionOrder(sectionOrder) }),
      ...(hiddenSections !== undefined && { hiddenSections: cleanHiddenSections(hiddenSections) }),
      ...(useGlobalSections !== undefined && { useGlobalSections: useGlobalSections !== false }),
      ...(enabled !== undefined && { enabled }),
    },
    { new: true, runValidators: true }
  );
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  cacheClear(CACHE_PREFIX.app);
  res.json(app);
});

// 删除 APP
router.delete('/:id', requireAuth, async (req, res) => {
  const app = await App.findByIdAndDelete(req.params.id);
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  cacheClear(CACHE_PREFIX.app);
  auditHint(res, { label: app.name, detail: app.category || '' });
  res.json({ message: '已删除' });
});

// 记录一次下载点击(公开)
router.post('/:id/click', async (req, res) => {
  const app = await App.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } }, { new: true });
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  trackWap({ kind: 'app', targetId: app._id, targetName: app.name, action: 'click', ua: req.headers['user-agent'], req });
  res.json({ clicks: app.clicks });
});

// 记录一次详情浏览(公开)
router.post('/:id/view', async (req, res) => {
  const app = await App.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true });
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  trackWap({ kind: 'app', targetId: app._id, targetName: app.name, action: 'view', ua: req.headers['user-agent'], req });
  res.json({ views: app.views });
});

// 点赞 / 取消点赞(公开,前端按浏览器本地去重)
router.post('/:id/like', async (req, res) => {
  const app = await App.findByIdAndUpdate(req.params.id, { $inc: { likes: 1 } }, { new: true });
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  trackWap({ kind: 'app', targetId: app._id, targetName: app.name, action: 'like', ua: req.headers['user-agent'], req });
  res.json({ likes: app.likes });
});

router.delete('/:id/like', async (req, res) => {
  const app = await App.findByIdAndUpdate(req.params.id, { $inc: { likes: -1 } }, { new: true });
  if (!app) return res.status(404).json({ message: 'APP 不存在' });
  if (app.likes < 0) {
    app.likes = 0;
    await app.save();
  }
  res.json({ likes: app.likes });
});

export default router;
