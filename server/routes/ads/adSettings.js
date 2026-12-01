import { Router } from 'express';
import AdSettings from '../../models/ads/AdSettings.js';
import { requireAuth } from '../../middleware/auth.js';
import { cacheGet, cacheSet, cacheClear } from '../../utils/cache.js';

const router = Router();
const CACHE_KEY = 'adsettings:public';

// 读取广告全局设置(公开,带缓存)
export async function getAdSettings() {
  let doc = cacheGet(CACHE_KEY);
  if (!doc) {
    doc = await AdSettings.findOne({ key: 'default' }).lean();
    if (!doc) {
      await AdSettings.updateOne({ key: 'default' }, { $setOnInsert: { key: 'default', cardShared: false } }, { upsert: true });
      doc = await AdSettings.findOne({ key: 'default' }).lean();
    }
    cacheSet(CACHE_KEY, doc);
  }
  return { cardShared: doc.cardShared === true };
}

router.get('/', async (_req, res) => {
  res.json(await getAdSettings());
});

// 管理员修改全局设置
router.put('/', requireAuth, async (req, res) => {
  await AdSettings.updateOne(
    { key: 'default' },
    { $set: { cardShared: req.body?.cardShared === true } },
    { upsert: true, runValidators: true }
  );
  cacheClear(CACHE_KEY);
  res.json(await getAdSettings());
});

export default router;
