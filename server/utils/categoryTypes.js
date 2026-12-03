// 内容模块的统一枚举（后端单点）。
// 新增内容模块时，只需在此处追加一次，评论 / 广告卡片 / 埋点模型与广告路由自动生效。
// 前端对应定义在 web/src/utils/categoryRoute.js，两处需保持同步。
export const CATEGORY_TYPES = Object.freeze(['site', 'app', 'media', 'article', 'book', 'photo']);

// 评论区可用的目标类型：五类内容 + 自定义页面（自定义页面不走分类路由，故不加入 CATEGORY_TYPES）。
export const COMMENT_TARGET_TYPES = Object.freeze([...CATEGORY_TYPES, 'customPage']);
