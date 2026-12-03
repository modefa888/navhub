import { Router } from 'express';
import NetdiskSettings from '../../models/system/NetdiskSettings.js';
import { requireAuth } from '../../middleware/auth.js';

const router = Router();
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// 公开读取:只返回开关/提示/是否配置过密码,绝不回传密码本身
export async function getNetdiskSettings() {
  let doc = await NetdiskSettings.findOne({ key: 'default' }).lean();
  if (!doc) {
    await NetdiskSettings.updateOne({ key: 'default' }, { $setOnInsert: { key: 'default' } }, { upsert: true });
    doc = await NetdiskSettings.findOne({ key: 'default' }).lean();
  }
  const configured = Boolean(doc.password);
  return {
    enabled: configured && doc.enabled !== false,
    configured,
    hint: clip(doc.hint, 120),
  };
}

// 管理读取:带 hasPassword,但仍不回传密码明文
export async function getAdminNetdiskSettings() {
  const publicInfo = await getNetdiskSettings();
  const doc = await NetdiskSettings.findOne({ key: 'default' }).lean();
  return { ...publicInfo, hasPassword: Boolean(doc?.password), rawEnabled: doc?.enabled !== false };
}

router.get('/', async (_req, res) => {
  // hasPassword / rawEnabled 只是状态位,不含密码明文,后台据此回填表单
  res.json(await getAdminNetdiskSettings());
});

router.put('/', requireAuth, async (req, res) => {
  const b = req.body || {};
  const current = await NetdiskSettings.findOne({ key: 'default' }).lean();
  const nextPassword = typeof b.password === 'string' && b.password.trim()
    ? clip(b.password, 80)
    : (b.clearPassword === true ? '' : (current?.password || ''));
  const enabled = b.enabled === true || b.enabled === 'true';
  if (enabled && !nextPassword) {
    return res.status(400).json({ message: '请先设置网盘密码,再开启密码保护' });
  }
  await NetdiskSettings.updateOne(
    { key: 'default' },
    {
      $set: {
        key: 'default',
        enabled,
        password: nextPassword,
        hint: clip(b.hint, 120),
      },
    },
    { upsert: true }
  );
  res.json(await getAdminNetdiskSettings());
});

export default router;
