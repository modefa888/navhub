// 分类详情页路由:各内容模块共用同一套 /category/<type>/<一级分类>[?sub=<二级分类>]
export const CATEGORY_TYPES = ['site', 'app', 'media', 'article', 'book', 'photo'];
// 路由类型白名单由 CATEGORY_TYPES 生成,新增模块时此处无需再改
const CATEGORY_ROUTE_RE = new RegExp(`^/category/(${CATEGORY_TYPES.join('|')})/([^/?]+)(?:\\?([^]*))?$`);

// 无效分类名:空 / 非字符串对象被字符串化后的 [object Xxx] / undefined / null / NaN
function isValidCategoryName(name) {
  if (typeof name !== 'string') return false;
  const s = name.trim();
  if (!s || /^\[object\s/i.test(s)) return false;
  if (/^(undefined|null|NaN)$/i.test(s)) return false;
  return true;
}

export function categoryPath(type, name, sub = '') {
  // 源头防御:误把事件对象等非字符串传进来时,不生成脏 URL,退回首页
  if (!isValidCategoryName(name)) return '/';
  const base = `/category/${type}/${encodeURIComponent(name.trim())}`;
  return isValidCategoryName(sub) ? `${base}?sub=${encodeURIComponent(sub.trim())}` : base;
}

export function parseCategoryRoute(route) {
  const m = String(route || '').match(CATEGORY_ROUTE_RE);
  if (!m) return null;
  try {
    const name = decodeURIComponent(m[2]);
    const sub = new URLSearchParams(m[3] || '').get('sub') || '';
    // 脏 URL(如分类名是 [object PointerEvent])按无效路由处理,交由 App 回首页
    if (!isValidCategoryName(name)) return null;
    return { type: m[1], name, sub };
  } catch {
    return null;
  }
}
