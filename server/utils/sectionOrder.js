// 详情页模块排序与隐藏过滤的单一实现。
// 原实现在 5 个内容模型 + 5 条内容路由中各复制一份，且存在两种历史行为差异：
//   1) 补齐策略：append（site/media）与 inPlace（app/article/book）
//   2) 非数组输入：site/app 返回完整默认顺序；media/article/book 返回 undefined
// 二者都通过 createSectionUtils 的参数保留，替换后路由内部调用方式不变。

// 各模块详情页的有效模块 key（前端 web/src/utils/sectionOrder.js 有对应副本）
// 图文(book)的 netdisk 放在 player 之后、links 之前，与后台/详情页展示顺序一致。
export const DETAIL_SECTIONS = {
  site: ['hero', 'details', 'shot', 'stats', 'actions', 'related', 'comments'],
  app: ['hero', 'details', 'netdisk', 'shots', 'stats', 'actions', 'related', 'comments'],
  media: ['hero', 'player', 'share', 'play', 'netdisk', 'details', 'shots', 'stats', 'actions', 'related', 'comments'],
  article: ['hero', 'toc', 'details', 'player', 'links', 'stats', 'actions', 'related', 'comments'],
  book: ['hero', 'toc', 'details', 'player', 'netdisk', 'links', 'stats', 'actions', 'related', 'comments'],
  photo: ['hero', 'gallery', 'details', 'netdisk', 'links', 'stats', 'actions', 'related', 'comments'],
};

// 模型默认值与有效 key 略有差异：APP 的历史默认顺序不含后来新增的 netdisk。
// 路由写入时 cleanOrder 仍会补齐，因此这里照原样保留，避免改变新建 APP 的落库值。
export const MODEL_DEFAULT_SECTION_ORDER = {
  ...DETAIL_SECTIONS,
  app: ['hero', 'details', 'shots', 'stats', 'actions', 'related', 'comments'],
};

const keysOf = (options) => (
  Array.isArray(options) ? options.map((s) => (typeof s === 'string' ? s : s?.key)) : []
);

function fill(value, sections, mode, trim) {
  const valid = new Set(sections);
  const out = [];
  (Array.isArray(value) ? value : []).forEach((item) => {
    // media/article/book 会先 String().trim()；site/app 直接拿原值比较
    const key = trim ? String(item ?? '').trim() : item;
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  sections.forEach((key, idx) => {
    if (out.includes(key)) return;
    if (mode === 'append') {
      out.push(key);
      return;
    }
    let at = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      const found = out.indexOf(sections[i]);
      if (found >= 0) { at = found + 1; break; }
    }
    out.splice(at < 0 ? Math.min(idx, out.length) : at, 0, key);
  });
  return out;
}

// 严格清洗：非数组返回 undefined（media/article/book 路由的历史行为）
function cleanSectionOrder(value, sections, mode, trim) {
  if (!Array.isArray(value)) return undefined;
  return fill(value, sections, mode, trim);
}

// 宽松清洗：非数组按默认顺序补齐（site/app 路由的历史行为）
function normalizeSectionOrder(value, sections, mode, trim) {
  return fill(value, sections, mode, trim);
}

// 隐藏模块：只接受已知 key、去空白并按 40 字符截断（后端路由版本）
function cleanHiddenSections(value, sections) {
  const valid = new Set(sections);
  const out = [];
  (Array.isArray(value) ? value : []).forEach((key) => {
    const k = String(key || '').trim().slice(0, 40);
    if (valid.has(k) && !out.includes(k)) out.push(k);
  });
  return out;
}

function withGlobalSections(doc, globalOrder, globalHidden, sections, mode, trim) {
  const custom = fill(doc.sectionOrder, sections, mode, trim);
  const customHidden = cleanHiddenSections(doc.hiddenSections, sections);
  const useGlobal = doc.useGlobalSections !== false;
  return {
    ...doc,
    useGlobalSections: useGlobal,
    customSectionOrder: custom,
    customHiddenSections: customHidden,
    hiddenSections: useGlobal ? globalHidden : customHidden,
    sectionOrder: useGlobal ? globalOrder : custom,
  };
}

/**
 * 为某个内容模块生成一套 section 工具。
 * @param {'site'|'app'|'media'|'article'|'book'} kind
 * @param {{mode?:'append'|'inPlace', strictClean?:boolean}} opts
 */
export function createSectionUtils(kind, opts = {}) {
  const { mode = 'append', strictClean = false } = opts;
  const sections = DETAIL_SECTIONS[kind];
  // 原实现中「非数组返回 undefined」与「对输入项 trim」恰好总是同时出现，
  // 因此用一个 strictClean 开关同时保留这两种行为。
  const trim = strictClean;
  return {
    sections,
    layoutKey: `${kind}-detail`,
    cleanOrder: (value) => (
      strictClean ? cleanSectionOrder(value, sections, mode, trim) : normalizeSectionOrder(value, sections, mode, trim)
    ),
    normalizeOrder: (value) => normalizeSectionOrder(value, sections, mode, trim),
    cleanHidden: (value) => cleanHiddenSections(value, sections),
    withGlobal: (doc, globalOrder, globalHidden) => (
      withGlobalSections(doc, globalOrder, globalHidden, sections, mode, trim)
    ),
  };
}
