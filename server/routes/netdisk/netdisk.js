import { Router } from 'express';
import mongoose from 'mongoose';
import { createHash, timingSafeEqual } from 'node:crypto';
import { requireAuth } from '../../middleware/auth.js';
import NetdiskAccess from '../../models/system/NetdiskAccess.js';
import {
  NETDISK_MODELS,
  adminNetdiskAccess,
  getNetdiskAccess,
  publicNetdiskAccess,
  targetExists,
  validNetdiskTarget,
} from '../../utils/netdiskTarget.js';
import { linksFromDoc, linksFromPage } from '../../utils/netdiskAccess.js';

const router = Router();

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// 密码用定长哈希做恒定时间比较,避免按字符猜解
function passwordMatches(input, expected) {
  const a = createHash('sha256').update(String(input ?? '')).digest();
  const b = createHash('sha256').update(String(expected ?? '')).digest();
  return timingSafeEqual(a, b);
}

// 失败次数限制(内存记录,重启后重置),与评论设置的限流口径一致
const failures = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 5;
function failKey(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const b = req.body || {};
  return `${ip}:${b.type || ''}:${b.id || ''}`;
}
function tooManyFailures(key) {
  const now = Date.now();
  const hits = (failures.get(key) || []).filter((t) => now - t < WINDOW_MS);
  failures.set(key, hits);
  if (failures.size > 5000) {
    const oldest = failures.keys().next().value;
    failures.delete(oldest);
  }
  return hits.length >= MAX_FAILURES;
}
function markFailure(key) {
  failures.set(key, [...(failures.get(key) || []), Date.now()]);
}
function clearFailures(key) {
  failures.delete(key);
}

// 公开:读取某个条目自己的加密状态(无密码字段)
router.get('/access', async (req, res) => {
  const type = String(req.query.type || '');
  const id = String(req.query.id || '');
  res.json(publicNetdiskAccess(await getNetdiskAccess(type, id)));
});

// 管理:回填表单用的状态位,同样不返回明文
router.get('/access/admin', requireAuth, async (req, res) => {
  const type = String(req.query.type || '');
  const id = String(req.query.id || '');
  if (!validNetdiskTarget(type, id)) return res.status(400).json({ message: '参数错误' });
  res.json(adminNetdiskAccess(await getNetdiskAccess(type, id)));
});

// 管理:按条目保存独立密码/开关/提示
router.put('/access', requireAuth, async (req, res) => {
  const b = req.body || {};
  const type = String(b.type || '');
  const id = String(b.id || '');
  if (!validNetdiskTarget(type, id)) return res.status(400).json({ message: '参数错误' });
  if (!await targetExists(type, id)) return res.status(404).json({ message: '目标内容不存在' });

  const current = await getNetdiskAccess(type, id);
  const nextPassword = typeof b.password === 'string' && b.password.trim()
    ? clip(b.password, 80)
    : (b.clearPassword === true ? '' : (current?.password || ''));
  const enabled = b.enabled === true || b.enabled === 'true';
  if (enabled && !nextPassword) {
    return res.status(400).json({ message: '请先设置本条目的网盘密码,再开启密码保护' });
  }

  await NetdiskAccess.updateOne(
    { key: `${type}:${id}` },
    {
      $set: {
        key: `${type}:${id}`,
        type,
        targetId: id,
        enabled,
        password: nextPassword,
        hint: clip(b.hint, 120),
      },
    },
    { upsert: true }
  );
  res.json(adminNetdiskAccess(await getNetdiskAccess(type, id)));
});

// 公开:校验本条目密码后按目标返回网盘链接。公开数据不带网盘地址,必须有这一步才能拿到。
router.post('/unlock', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const b = req.body || {};
  const type = String(b.type || '');
  const id = String(b.id || '');
  const key = failKey(req);
  if (!validNetdiskTarget(type, id)) return res.status(400).json({ message: '参数错误' });

  const access = await getNetdiskAccess(type, id);
  const settings = publicNetdiskAccess(access);
  if (settings.enabled) {
    if (tooManyFailures(key)) {
      return res.status(429).json({ message: '尝试次数过多,请 10 分钟后再试' });
    }
    if (!passwordMatches(b.password, access.password)) {
      markFailure(key);
      return res.status(401).json({ message: '密码不正确,请重新输入' });
    }
    clearFailures(key);
  }

  let links = [];
  if (type === 'page') {
    const page = await NETDISK_MODELS.page.findOne({ _id: id, enabled: true }).select('blocks').lean();
    if (!page) return res.status(404).json({ message: '页面不存在或已下线' });
    links = linksFromPage(page);
  } else {
    const doc = await NETDISK_MODELS[type].findOne({ _id: id, enabled: true }).select('netdiskLinks').lean();
    if (!doc) return res.status(404).json({ message: '内容不存在或已下线' });
    links = linksFromDoc(doc);
  }
  res.json({ links, hint: settings.hint });
});

export default router;
