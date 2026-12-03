// 网盘访问保护:公开接口不返回网盘地址,只返回数量;
// 前端拿到数量后展示锁,用户凭后台密码调用解锁接口再取真实链接。

const netdiskItems = (list) => (Array.isArray(list) ? list.filter((it) => it && typeof it === 'object' && it.url) : []);

// 内容文档(app / media / book / photo):删除 netdiskLinks,保留数量供前台显示锁定模块
export function stripNetdisk(doc) {
  if (!doc) return doc;
  const out = { ...doc };
  const count = netdiskItems(out.netdiskLinks).length;
  delete out.netdiskLinks;
  out.netdiskCount = count;
  return out;
}

export function stripNetdiskList(docs) {
  return Array.isArray(docs) ? docs.map(stripNetdisk) : docs;
}

// 自定义页面:只处理 netdisk 区块,其它区块原样保留
export function stripNetdiskBlocks(page) {
  if (!page) return page;
  if (!Array.isArray(page.blocks)) return { ...page, netdiskCount: 0 };
  let count = 0;
  const blocks = page.blocks.map((block) => {
    if (block?.type !== 'netdisk') return block;
    const items = netdiskItems(block.data?.items);
    count += items.length;
    return { ...block, data: { ...(block.data || {}), items: [], netdiskCount: items.length } };
  });
  return { ...page, blocks, netdiskCount: count };
}

export function stripNetdiskBlockList(pages) {
  return Array.isArray(pages) ? pages.map(stripNetdiskBlocks) : pages;
}

// 解锁时从文档/页面里取真正要返回的链接,顺手做一层协议白名单清洗
const SAFE_PROTOCOL = /^(https?|magnet|ed2k|thunder):/i;
function cleanUrl(raw) {
  const v = String(raw ?? '').trim().slice(0, 500);
  if (!v) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return SAFE_PROTOCOL.test(v) ? v : '';
  return `https://${v}`;
}
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function linksFromDoc(doc) {
  return netdiskItems(doc?.netdiskLinks).map((it) => ({
    label: clip(it.label, 30) || '网盘下载',
    url: cleanUrl(it.url),
    code: clip(it.code, 20),
  })).filter((it) => it.url);
}

export function linksFromPage(page) {
  const out = [];
  for (const block of page?.blocks || []) {
    if (block?.type !== 'netdisk') continue;
    for (const it of netdiskItems(block.data?.items)) {
      const url = cleanUrl(it.url);
      if (url) out.push({ label: clip(it.label, 30) || '网盘下载', url, code: clip(it.code, 20) });
    }
  }
  return out;
}
