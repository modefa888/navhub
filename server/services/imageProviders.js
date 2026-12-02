import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Blob } from 'node:buffer';
import { fetch as undiciFetch, FormData, EnvHttpProxyAgent, ProxyAgent } from 'undici';
import { uploadsDir } from '../config/paths.js';

// 图床服务适配层:统一把 Buffer 上传出去,返回可直接访问的直链。
// 第三方请求复用 media.js 的代理策略:有代理环境变量时走 EnvHttpProxyAgent。
const PROXY_CONFIGURED = !!(
  process.env.HTTPS_PROXY || process.env.https_proxy ||
  process.env.HTTP_PROXY || process.env.http_proxy
);
const envDispatcher = PROXY_CONFIGURED ? new EnvHttpProxyAgent() : undefined;
// 显式配置的代理地址 -> 复用的 dispatcher,避免每次上传重新建连接池
const proxyAgents = new Map();

// 传入自定义代理则用 ProxyAgent,否则沿用系统环境变量代理
export function getDispatcher(proxy = '') {
  const url = String(proxy || '').trim();
  if (!url) return envDispatcher;
  if (!proxyAgents.has(url)) proxyAgents.set(url, new ProxyAgent(url));
  return proxyAgents.get(url);
}

const UA = 'Mozilla/5.0 (compatible; NavHub-ImageBed/1.0)';
// freeimage.host 提供公开演示 key,也可通过环境变量换成自己的 key
const FREEIMAGE_KEY = process.env.FREEIMAGE_API_KEY || '6d207e02198a847aa98d0a2a901485a5';

// 服务端 express.json 上限 8mb,base64 会膨胀约 1/3,故单图按 6MB 控制
export const MAX_IMAGE_SIZE = 6 * 1024 * 1024;

const PROVIDERS = [
  {
    id: 'freeimage', label: 'FreeImage · 永久', name: 'FreeImage',
    desc: 'freeimage.host 免费永久直链，免注册、不限容量（本站受 6MB 限制）',
    permanent: true,
  },
  {
    id: 'tmpfiles', label: 'TmpFiles · 临时', name: 'TmpFiles',
    desc: '免注册，上传后 1 小时自动删除，适合临时分享截图',
    permanent: false,
  },
  {
    id: 'catbox', label: 'Catbox · 永久', name: 'Catbox',

    desc: '免注册、不压缩画质，单文件最高 200MB（本站受 6MB 限制）',
    permanent: true,
  },
  {
    id: 'litterbox', label: 'Litterbox · 临时', name: 'Litterbox',
    desc: '免注册，1 小时 / 1 天 / 3 天后自动删除，适合临时分享',
    permanent: false,
  },
  {
    id: 'local', label: '本地服务器', name: '本地',
    desc: '保存到 NavHub 自身的 /uploads 目录，不依赖外网',
    permanent: true,
  },
  {
    id: 'imgbb', label: 'ImgBB', name: 'ImgBB',
    desc: '免费 32MB，需要在服务端配置 IMGBB_API_KEY 后可用',
    permanent: true,
  },
];

export function listProviders() {
  return PROVIDERS.map((p) => ({
    ...p,
    available: p.id !== 'imgbb' || !!process.env.IMGBB_API_KEY,
  }));
}

function postForm(url, form, dispatcher, timeout = 30000) {
  return undiciFetch(url, {
    method: 'POST',
    body: form,
    headers: { 'User-Agent': UA, Accept: '*/*' },
    signal: AbortSignal.timeout(timeout),
    ...(dispatcher ? { dispatcher } : {}),
  });
}

function assertDirectUrl(text) {
  const url = String(text || '').trim();
  if (!/^https?:\/\/\S+$/i.test(url)) {
    throw new Error(`图床返回异常：${url.slice(0, 120) || '空响应'}`);
  }
  return url;
}

async function uploadFreeimage(buffer, ext, mime, dispatcher) {
  const form = new FormData();
  form.append('key', FREEIMAGE_KEY);
  form.append('source', new Blob([buffer], { type: mime }), `image.${ext}`);
  const resp = await postForm('https://freeimage.host/api/1/upload', form, dispatcher);
  let data = null;
  try { data = await resp.json(); } catch { /* 忽略解析失败,下面统一报错 */ }
  if (!resp.ok || data?.status_code !== 200 || !data?.image?.url) {
    throw new Error(`FreeImage 上传失败(${resp.status})：${data?.error?.message || data?.status_txt || '返回格式异常'}`);
  }
  return { url: data.image.url, permanent: !data.image.expiration };
}

async function uploadTmpfiles(buffer, ext, mime, dispatcher) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), `image.${ext}`);
  const resp = await postForm('https://tmpfiles.org/api/v1/upload', form, dispatcher);
  let data = null;
  try { data = await resp.json(); } catch { /* 忽略解析失败,下面统一报错 */ }
  if (!resp.ok || data?.status !== 'success' || !data?.data?.url) {
    throw new Error(`TmpFiles 上传失败(${resp.status})：${data?.error || '返回格式异常'}`);
  }
  // API 只返回页面地址;真实图片直链是页面里的 /dl/<token>/<id>/<文件名>,需抓取提取
  const pageUrl = String(data.data.url);
  let url = pageUrl.replace('https://tmpfiles.org/', 'https://tmpfiles.org/dl/');
  try {
    const pageResp = await undiciFetch(pageUrl, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(15000),
      ...(dispatcher ? { dispatcher } : {}),
    });
    if (pageResp.ok) {
      const html = await pageResp.text();
      const m = html.match(/https:\/\/tmpfiles\.org\/dl\/[^\s"'<>]+/);
      if (m) url = m[0].replace(/&amp;/g, '&');
    }
  } catch { /* 提取失败时回退到不带 token 的地址 */ }
  return { url, permanent: false, expiresAt: new Date(Date.now() + 3600 * 1000).toISOString() };
}

async function uploadCatbox(buffer, ext, mime, dispatcher) {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', new Blob([buffer], { type: mime }), `image.${ext}`);
  const resp = await postForm('https://catbox.moe/user/api.php', form, dispatcher);
  const text = await resp.text();
  if (!resp.ok) throw new Error(`Catbox 上传失败(${resp.status})：${text.slice(0, 120)}`);
  return { url: assertDirectUrl(text), permanent: true };
}

async function uploadLitterbox(buffer, ext, mime, expiry, dispatcher) {
  const time = ['1h', '1d', '3d'].includes(expiry) ? expiry : '1d';
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('time', time);
  form.append('fileToUpload', new Blob([buffer], { type: mime }), `image.${ext}`);
  const resp = await postForm('https://litterbox.catbox.moe/resources/internals/api.php', form, dispatcher);
  const text = await resp.text();
  if (!resp.ok) throw new Error(`Litterbox 上传失败(${resp.status})：${text.slice(0, 120)}`);
  const hours = { '1h': 1, '1d': 24, '3d': 72 }[time];
  return {
    url: assertDirectUrl(text),
    permanent: false,
    expiresAt: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
  };
}

async function uploadImgbb(buffer, dispatcher, apiKey = '') {
  const key = String(apiKey || '').trim() || process.env.IMGBB_API_KEY;
  if (!key) throw new Error('未配置 ImgBB API Key，请在图床设置中填写');
  const form = new FormData();
  form.append('image', buffer.toString('base64'));
  const resp = await postForm(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(key)}`, form, dispatcher);
  let data = null;
  try { data = await resp.json(); } catch { /* 忽略解析失败,下面统一报错 */ }
  if (!resp.ok || !data?.data?.url) {
    throw new Error(`ImgBB 上传失败(${resp.status})：${data?.error?.message || '返回格式异常'}`);
  }
  return { url: data.data.url, permanent: true };
}

function uploadLocal(buffer, ext) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const file = `image-${Date.now()}-${randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(uploadsDir, file), buffer);
  return { url: `/uploads/${file}`, permanent: true };
}

export async function uploadToProvider(provider, { buffer, ext, mime, expiry, proxy = '', apiKey = '' }) {
  const dispatcher = getDispatcher(proxy);
  switch (provider) {
    case 'freeimage': return uploadFreeimage(buffer, ext, mime, dispatcher);
    case 'tmpfiles': return uploadTmpfiles(buffer, ext, mime, dispatcher);
    case 'catbox': return uploadCatbox(buffer, ext, mime, dispatcher);
    case 'litterbox': return uploadLitterbox(buffer, ext, mime, expiry, dispatcher);
    case 'imgbb': return uploadImgbb(buffer, dispatcher, apiKey);
    case 'local': return uploadLocal(buffer, ext);
    default: throw new Error(`不支持的图床：${provider}`);
  }
}

// 删除本地记录时顺带清理文件;只处理本站生成的 image-* 文件,避免误删
export function removeLocalFile(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/image-')) return;
  const name = path.basename(url);
  if (!/^image-\d+-[a-f0-9]+\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)) return;
  const file = path.join(uploadsDir, name);
  if (fs.existsSync(file)) {
    try { fs.unlinkSync(file); } catch { /* 删除失败不影响记录删除 */ }
  }
}
