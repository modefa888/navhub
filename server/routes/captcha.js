import { Router } from 'express';
import { randomBytes } from 'node:crypto';

const router = Router();
const CAPTCHA_TTL = 5 * 60 * 1000;
const MAX_ENTRIES = 500;
const store = new Map(); // captchaId -> { code, expiresAt }
const verified = new Map(); // token -> expiresAt (校验通过后一次性发布凭证)

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rnd = (n) => Math.floor(Math.random() * n);
const randColor = () => `hsl(${rnd(360)}, ${55 + rnd(35)}%, ${35 + rnd(15)}%)`;

function cleanup() {
  const now = Date.now();
  for (const [id, item] of store) {
    if (item.expiresAt <= now) store.delete(id);
  }
  for (const [token, expiresAt] of verified) {
    if (expiresAt <= now) verified.delete(token);
  }
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
}

// 生成带干扰线和噪点的 SVG 验证码图片(无需额外依赖)
function renderSvg(code) {
  const chars = [...code].map((ch, i) => {
    const x = 18 + i * 27;
    const y = 28 + rnd(5);
    const rot = -18 + rnd(36);
    const color = randColor();
    return `<text x="${x}" y="${y}" fill="${color}" font-family="Arial,sans-serif" font-size="23" font-weight="bold" font-style="italic" transform="rotate(${rot} ${x} ${y})">${ch}</text>`;
  }).join('');
  const lines = Array.from({ length: 4 }, () =>
    `<line x1="${rnd(120)}" y1="${rnd(40)}" x2="${rnd(120)}" y2="${rnd(40)}" stroke="${randColor()}" stroke-width="1" opacity="0.45" />`
  ).join('');
  const dots = Array.from({ length: 22 }, () =>
    `<circle cx="${rnd(120)}" cy="${rnd(40)}" r="${1 + rnd(2)}" fill="${randColor()}" opacity="0.4" />`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#eef2ff"/><stop offset="1" stop-color="#fdf2f8"/></linearGradient></defs><rect width="120" height="40" rx="8" fill="url(#bg)"/>${lines}${dots}${chars}</svg>`;
}

router.get('/', (_req, res) => {
  cleanup();
  const id = randomBytes(8).toString('hex');
  const code = Array.from({ length: 4 }, () => CHARS[rnd(CHARS.length)]).join('');
  store.set(id, { code, expiresAt: Date.now() + CAPTCHA_TTL });
  const image = `data:image/svg+xml;base64,${Buffer.from(renderSvg(code)).toString('base64')}`;
  res.json({ id, image, expiresIn: CAPTCHA_TTL / 1000 });
});

// 前端先校验:答案正确则换发一次性发布凭证,错误时验证码作废
router.post('/verify', (req, res) => {
  const { id, code } = req.body || {};
  cleanup();
  const key = String(id || '');
  const item = store.get(key);
  store.delete(key);
  if (!item || !code || item.code.toLowerCase() !== String(code).trim().toLowerCase()) {
    return res.status(400).json({ message: '验证码错误,请重新输入' });
  }
  const token = randomBytes(12).toString('hex');
  verified.set(token, Date.now() + CAPTCHA_TTL);
  res.json({ token });
});

// 发布评论时消费凭证(一次性,防止重复使用)
export function consumeCaptchaToken(token) {
  cleanup();
  const key = String(token || '');
  if (!verified.has(key)) return false;
  verified.delete(key);
  return true;
}

export default router;
