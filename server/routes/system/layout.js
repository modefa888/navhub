import { Router } from 'express';
import Layout from '../../models/system/Layout.js';
import { requireAuth } from '../../middleware/auth.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();

// 读取首页区块顺序(公开缓存)
router.get('/', async (req, res) => {
  const key = String(req.query.key || 'home');
  const cacheKey = `layout:${key}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);
  const doc = await Layout.findOne({ key }).lean();
  const out = { key, sections: doc?.sections || [], hiddenSections: doc?.hiddenSections || [] };
  cacheSet(cacheKey, out);
  res.json(out);
});

// 保存首页区块顺序(管理员)
router.put('/', requireAuth, async (req, res) => {
  const key = String(req.body?.key || 'home');
  const sections = Array.isArray(req.body?.sections)
    ? req.body.sections.map((s) => String(s)).filter(Boolean).slice(0, 200)
    : [];
  const hiddenSections = Array.isArray(req.body?.hiddenSections)
    ? [...new Set(req.body.hiddenSections.map((s) => String(s).trim().slice(0, 60)).filter(Boolean))].slice(0, 200)
    : [];
  const doc = await Layout.findOneAndUpdate({ key }, { sections, hiddenSections }, { upsert: true, new: true });
  cacheClear('layout:');
  // 详情页统一顺序变更时,对应列表缓存里的 sectionOrder 也要失效
  if (key === 'site-detail') cacheClear('sites:');
  if (key === 'app-detail') cacheClear('apps:');
  if (key === 'media-detail') cacheClear('media:');
  if (key === 'article-detail') cacheClear('articles:');
  if (key === 'book-detail') cacheClear('books:');
  res.json({ key: doc.key, sections: doc.sections, hiddenSections: doc.hiddenSections });
});

export default router;
