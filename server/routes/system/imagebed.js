import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import Image from '../../models/system/Image.js';
import ImageBedConfig from '../../models/system/ImageBedConfig.js';
import { listProviders, uploadToProvider, removeLocalFile, MAX_IMAGE_SIZE } from '../../services/imageProviders.js';

const router = Router();
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif);base64,(.+)$/s;
// 1x1 透明 PNG,仅用于连通性测试
const TEST_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64'
);

async function configsByProvider() {
  const configs = await ImageBedConfig.find().lean();
  return new Map(configs.map((c) => [c.provider, c]));
}

// 可用图床列表:合并每个图床的代理配置与最近测试结果
router.get('/providers', requireAuth, async (_req, res) => {
  const configs = await configsByProvider();
  const items = listProviders().map((p) => {
    const cfg = configs.get(p.id);
    const baseAvailable = p.id !== 'imgbb' || !!process.env.IMGBB_API_KEY || !!cfg?.apiKey;
    return {
      ...p,
      proxy: cfg?.proxy || '',
      hasApiKey: p.id === 'imgbb' ? (!!cfg?.apiKey || !!process.env.IMGBB_API_KEY) : undefined,
      testedAt: cfg?.testedAt || null,
      lastError: cfg?.lastError || '',
      // 本地图床不受网络测试影响;其余测试失败后置灰
      available: p.id === 'local' ? true : (cfg?.available === false ? false : baseAvailable),
    };
  });
  res.json({ items });
});

// 读取全部图床配置
router.get('/configs', requireAuth, async (_req, res) => {
  const items = (await ImageBedConfig.find().lean()).map((c) => ({
    ...c,
    // 密钥只回传是否设置,避免明文暴露在接口里
    apiKey: c.apiKey ? '******' : '',
  }));
  res.json({ items });
});

// 保存代理地址(不改动测试结果)
router.put('/configs', requireAuth, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  const saved = [];
  for (const item of items) {
    const provider = String(item?.provider || '').slice(0, 40);
    if (!provider || !listProviders().some((p) => p.id === provider)) continue;
    const proxy = String(item?.proxy || '').trim().slice(0, 300);
    const rawKey = String(item?.apiKey || '').trim().slice(0, 300);
    const $set = { proxy };
    // 传空字符串表示不改动;传 '******' 表示保留原密钥
    if (rawKey && rawKey !== '******') $set.apiKey = rawKey;
    const doc = await ImageBedConfig.findOneAndUpdate(
      { provider },
      { $set },
      { upsert: true, new: true }
    ).lean();
    saved.push(doc);
  }
  res.json({ items: saved });
});

// 测试单个图床:用 1x1 图片真实上传一次,成功/失败都写入配置
router.post('/test', requireAuth, async (req, res) => {
  const provider = String(req.body?.provider || '').slice(0, 40);
  const proxy = String(req.body?.proxy || '').trim().slice(0, 300);
  const rawKey = String(req.body?.apiKey || '').trim().slice(0, 300);
  if (!listProviders().some((p) => p.id === provider)) {
    return res.status(400).json({ message: '不支持的图床' });
  }
  const existing = await ImageBedConfig.findOne({ provider }).lean();
  // '******' 表示沿用已保存的密钥,空字符串表示不改动
  const apiKey = rawKey && rawKey !== '******' ? rawKey : (existing?.apiKey || '');
  const $set = { proxy, available: true, testedAt: new Date(), lastError: '' };
  if (apiKey) $set.apiKey = apiKey;
  try {
    const result = await uploadToProvider(provider, {
      buffer: TEST_PNG, ext: 'png', mime: 'image/png', expiry: '1h', proxy, apiKey,
    });
    if (provider === 'local') removeLocalFile(result.url);
    await ImageBedConfig.findOneAndUpdate({ provider }, { $set }, { upsert: true, new: true });
    res.json({ ok: true, url: result.url, message: '上传成功，图床可用' });
  } catch (e) {
    await ImageBedConfig.findOneAndUpdate(
      { provider },
      { $set: { ...$set, available: false, lastError: String(e.message || '测试失败').slice(0, 300) } },
      { upsert: true, new: true }
    );
    res.json({ ok: false, message: e.message || '测试失败' });
  }
});

// 上传历史
router.get('/list', requireAuth, async (req, res) => {
  const limit = Math.max(1, Math.min(parseInt(req.query.limit, 10) || 60, 200));
  const items = await Image.find().sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ items });
});

// 上传图片:沿用项目现有的 dataURL + JSON 模式,无需引入 multer
router.post('/upload', requireAuth, async (req, res) => {
  const { data, provider = 'freeimage', name = '', expiry = '1d' } = req.body || {};
  const m = String(data || '').match(DATA_URL_RE);
  if (!m) return res.status(400).json({ message: '仅支持 png/jpeg/webp/gif/bmp/avif 图片的 dataURL' });
  const buffer = Buffer.from(m[2], 'base64');
  if (!buffer.length) return res.status(400).json({ message: '图片内容为空' });
  if (buffer.length > MAX_IMAGE_SIZE) {
    return res.status(400).json({ message: '图片超过 6MB 限制（服务端 JSON 请求上限）' });
  }
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const mime = `image/${ext}`;
  const configs = await configsByProvider();
  try {
    const cfg = configs.get(provider);
    const result = await uploadToProvider(provider, {
      buffer, ext, mime, expiry, proxy: cfg?.proxy || '', apiKey: cfg?.apiKey || '',
    });
    const item = await Image.create({
      name: String(name || '').slice(0, 200) || `image-${Date.now()}.${ext}`,
      url: result.url,
      provider,
      size: buffer.length,
      mime,
      expiresAt: result.expiresAt || null,
    });
    res.json({ item });
  } catch (e) {
    res.status(502).json({ message: e.message || '图床上传失败' });
  }
});

// 删除历史记录(远端图床的图片不会被删除,本地图床会一并清理文件)
router.delete('/:id', requireAuth, async (req, res) => {
  const item = await Image.findByIdAndDelete(req.params.id);
  if (!item) return res.status(404).json({ message: '记录不存在' });
  if (item.provider === 'local') removeLocalFile(item.url);
  res.json({ ok: true });
});

export default router;
