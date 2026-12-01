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
  const out = { key, sections: doc?.sections || [] };
  cacheSet(cacheKey, out);
  res.json(out);
});

// 保存首页区块顺序(管理员)
router.put('/', requireAuth, async (req, res) => {
  const key = String(req.body?.key || 'home');
  const sections = Array.isArray(req.body?.sections)
    ? req.body.sections.map((s) => String(s)).filter(Boolean).slice(0, 200)
    : [];
  const doc = await Layout.findOneAndUpdate({ key }, { sections }, { upsert: true, new: true });
  cacheClear('layout:');
  res.json({ key: doc.key, sections: doc.sections });
});

export default router;
