// 详情页模块排序的单一实现。
// 原实现在 5 个详情页、3 个后台组件中各复制一份，补齐策略分两种：
//   append   —— site / media / article / book 详情页、MediaAdmin
//   inPlace  —— app 详情页、AdminPanel(site/app)、ContentAdmin(article/book)
// 这里保留两种模式，调用方按历史行为显式选择，保证输出逐项一致。

const keysOf = (options) => (
  Array.isArray(options) ? options.map((s) => (typeof s === 'string' ? s : s?.key)) : []
);

// 各详情页的有效模块 key（与后端 server/utils/sectionOrder.js 保持一致）
// 图文(book)的 netdisk 放在 player 之后、links 之前，与后台/详情页展示顺序一致。
export const DETAIL_SECTIONS = {
  site: ['hero', 'details', 'shot', 'stats', 'actions', 'related', 'comments'],
  app: ['hero', 'details', 'netdisk', 'shots', 'stats', 'actions', 'related', 'comments'],
  media: ['hero', 'player', 'share', 'play', 'netdisk', 'details', 'shots', 'stats', 'actions', 'related', 'comments'],
  article: ['hero', 'toc', 'details', 'player', 'links', 'stats', 'actions', 'related', 'comments'],
  book: ['hero', 'toc', 'details', 'player', 'netdisk', 'links', 'stats', 'actions', 'related', 'comments'],
  photo: ['hero', 'gallery', 'details', 'netdisk', 'links', 'stats', 'actions', 'related', 'comments'],
};

/**
 * 过滤非法/重复 key，并补齐缺失模块。
 * @param {*} order 原始顺序（非数组按空数组处理）
 * @param {Array<string|{key:string}>} options 有效 key 列表（或其对象形式）
 * @param {'append'|'inPlace'} mode 缺失模块的补齐方式
 */
export function normalizeSections(order, options, mode = 'append') {
  const keys = keysOf(options);
  const valid = new Set(keys);
  const out = [];
  (Array.isArray(order) ? order : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  keys.forEach((key, idx) => {
    if (out.includes(key)) return;
    if (mode === 'append') {
      out.push(key);
      return;
    }
    // inPlace：插到默认顺序中前一个已存在模块的后面，避免新模块跑到评论区之后
    let at = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      const found = out.indexOf(keys[i]);
      if (found >= 0) { at = found + 1; break; }
    }
    out.splice(at < 0 ? Math.min(idx, out.length) : at, 0, key);
  });
  return out;
}

// 隐藏模块：去重并只保留已知 key（前端不做 trim/slice，与后端路由版本不同）
export function normalizeHiddenSections(value, options) {
  const valid = new Set(keysOf(options));
  const out = [];
  (Array.isArray(value) ? value : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  return out;
}

export function sameSectionOrder(a, b) {
  return Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((key, i) => key === b[i]);
}

export function sameHiddenSections(a, b, options) {
  return sameSectionOrder(
    [...normalizeHiddenSections(a, options)].sort(),
    [...normalizeHiddenSections(b, options)].sort()
  );
}
