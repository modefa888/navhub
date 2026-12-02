import { Router } from 'express';
import CommentSettings from '../../models/comments/CommentSettings.js';
import { requireAuth } from '../../middleware/auth.js';

const router = Router();

const clampInt = (v, min, max, fallback = 0) => {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

export async function getCommentSettings() {
  let doc = await CommentSettings.findOne({ key: 'default' }).lean();
  if (!doc) {
    await CommentSettings.updateOne({ key: 'default' }, { $setOnInsert: { key: 'default' } }, { upsert: true });
    doc = await CommentSettings.findOne({ key: 'default' }).lean();
  }
  return {
    enabled: doc.enabled !== false,
    hideModule: doc.hideModule === true,
    interval: clampInt(doc.interval, 0, 3600),
    keywords: Array.isArray(doc.keywords) ? doc.keywords : [],
    requireEmail: doc.requireEmail === true,
    maxLength: clampInt(doc.maxLength, 20, 2000, 200),
    moderation: doc.moderation === true,
    blockLinks: doc.blockLinks !== false,
    ipLimit: clampInt(doc.ipLimit, 0, 100),
  };
}

// 发布频率限制(内存记录,重启后重置)
const lastPostAt = new Map();
export function canPost(visitorId, interval) {
  if (!interval) return true;
  const last = lastPostAt.get(String(visitorId)) || 0;
  return Date.now() - last >= interval * 1000;
}
export function markPosted(visitorId) {
  lastPostAt.set(String(visitorId), Date.now());
  if (lastPostAt.size > 5000) {
    const oldest = lastPostAt.keys().next().value;
    lastPostAt.delete(oldest);
  }
}

// 单 IP 每小时条数限制(内存滑动窗口)
const ipHits = new Map();
function recentHits(ip) {
  const now = Date.now();
  const list = (ipHits.get(ip) || []).filter((t) => now - t < 3600 * 1000);
  ipHits.set(ip, list);
  return list;
}
export function canPostByIp(ip, limit) {
  if (!limit || !ip) return true;
  return recentHits(ip).length < limit;
}
export function markPostedByIp(ip) {
  if (!ip) return;
  const list = recentHits(ip);
  list.push(Date.now());
  if (ipHits.size > 5000) {
    const oldest = ipHits.keys().next().value;
    ipHits.delete(oldest);
  }
}

// 公开读取:评论区据此决定是否展示输入框、字数上限等
router.get('/', async (_req, res) => {
  res.json(await getCommentSettings());
});

// 管理员修改设置
router.put('/', requireAuth, async (req, res) => {
  const b = req.body || {};
  await CommentSettings.updateOne(
    { key: 'default' },
    {
      $set: {
        key: 'default',
        enabled: b.enabled !== false,
        hideModule: b.hideModule === true,
        interval: clampInt(b.interval, 0, 3600),
        keywords: Array.isArray(b.keywords)
          ? [...new Set(b.keywords.map((k) => String(k).trim().slice(0, 30)).filter(Boolean))].slice(0, 300)
          : [],
        requireEmail: b.requireEmail === true,
        maxLength: clampInt(b.maxLength, 20, 2000, 200),
        moderation: b.moderation === true,
        blockLinks: b.blockLinks !== false,
        ipLimit: clampInt(b.ipLimit, 0, 100),
      },
    },
    { upsert: true }
  );
  res.json(await getCommentSettings());
});

export default router;
