// 分类详情页路由:五类共用同一套 /category/<type>/<一级分类>[?sub=<二级分类>]
export const CATEGORY_TYPES = ['site', 'app', 'media', 'article', 'book'];
// 路由类型白名单由 CATEGORY_TYPES 生成,新增模块时此处无需再改
const CATEGORY_ROUTE_RE = new RegExp(`^/category/(${CATEGORY_TYPES.join('|')})/([^/?]+)(?:\\?([^]*))?$`);

export function categoryPath(type, name, sub = '') {
  const base = `/category/${type}/${encodeURIComponent(String(name || '').trim())}`;
  return sub ? `${base}?sub=${encodeURIComponent(String(sub).trim())}` : base;
}

export function parseCategoryRoute(route) {
  const m = String(route || '').match(CATEGORY_ROUTE_RE);
  if (!m) return null;
  try {
    const name = decodeURIComponent(m[2]);
    const sub = new URLSearchParams(m[3] || '').get('sub') || '';
    if (!name) return null;
    return { type: m[1], name, sub };
  } catch {
    return null;
  }
}
