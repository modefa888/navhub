import { api } from '../api.js';

const LOADING_PAGE = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>正在跳转 - NavHub</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f8fb;color:#4b5563;
font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.spinner{width:26px;height:26px;margin:0 auto 14px;border:3px solid #e5e7eb;border-top-color:#6366f1;
border-radius:50%;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
</style></head><body><div><div class="spinner"></div>正在跳转，请稍候…</div></body></html>`;

// 访问网站:不再直接打开 site.url。
// 先同步开一个空白标签(异步请求后再 window.open 会被浏览器拦截),
// 再向后端换取一次性加密地址 /go/<token>,由后端校验后返回 302 到真实网址。
// 返回 null 表示新标签被拦截;接口失败会抛错,调用方按需提示。
export async function visitSite(site) {
  if (!site?._id || String(site._id).startsWith('local:')) return null;
  const tab = window.open('about:blank', '_blank');
  if (!tab) return null;
  try {
    tab.document.write(LOADING_PAGE);
    tab.document.close();
    const result = await api.visitLink(site._id);
    if (!result?.url) throw new Error('未获取到跳转地址');
    tab.opener = null; // 目标站不能通过 window.opener 反向操作本站
    tab.location.replace(result.url);
    return result;
  } catch (e) {
    try { tab.close(); } catch { /* 跨域后无法关闭,忽略 */ }
    throw e;
  }
}
