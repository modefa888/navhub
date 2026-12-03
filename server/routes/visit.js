// 网站访问中转:/go/<加密令牌> → 校验后 302 到真实网址。
// 必须挂在 app.js 的 SPA 回退之前,否则会被前端 index.html 吞掉。
import { Router } from 'express';
import Site from '../models/sites/Site.js';
import { readVisitToken } from '../utils/visitToken.js';

const router = Router();

function fail(res, status, message) {
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  res.status(status).type('html').send(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>跳转失败 - NavHub</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f8fb;color:#1f2937;font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.box{background:#fff;padding:32px 40px;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.06);text-align:center;max-width:420px}
h1{font-size:18px;margin:0 0 10px}a{color:#4f46e5;text-decoration:none}</style></head>
<body><div class="box"><h1>无法跳转</h1><p>${message}</p><p><a href="/">返回 NavHub 首页</a></p></div></body></html>`);
}

router.get('/go/:token', async (req, res) => {
  const payload = readVisitToken(req.params.token);
  if (!payload) return fail(res, 400, '加密链接无效或已过期，请返回 NavHub 重新点击访问。');

  // 令牌在有效期内可重复打开(不限制一次性),仅加密+防篡改,过期后需重新签发
  const site = await Site.findById(payload.sid).select('url enabled').lean();
  if (!site || site.enabled === false) return fail(res, 404, '网站不存在或已下线。');

  let target = String(site.url || '').trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;

  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  return res.redirect(302, target);
});

export default router;
