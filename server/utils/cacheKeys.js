// 缓存前缀单点定义（后端）。
// 所有后台写操作按前缀精准失效；新增内容模块时只需在本文件三张表里各加一行，
// 内容路由 / 分类路由 / 布局 / 导入脚本引用同一份，不再各自硬编码。

// 内容缓存前缀
export const CACHE_PREFIX = Object.freeze({
  site: 'sites:',
  app: 'apps:',
  media: 'media:',
  article: 'articles:',
  book: 'books:',
  photo: 'photos:',
});

// 一级分类缓存前缀
export const CATEGORY_CACHE_PREFIX = Object.freeze({
  site: 'categories:',
  app: 'appcats:',
  media: 'mediacats:',
  article: 'articlecats:',
  book: 'bookcats:',
  photo: 'photocats:',
});

// 二级分类缓存前缀
export const SUBCATEGORY_CACHE_PREFIX = Object.freeze({
  site: 'subcats:',
  app: 'appsubcats:',
  media: 'mediasubcats:',
  article: 'articlesubcats:',
  book: 'booksubcats:',
  photo: 'photosubcats:',
});

// 详情页全站布局 key -> 对应内容缓存前缀（布局顺序变更时失效列表缓存）
export const LAYOUT_CACHE_PREFIX = Object.freeze({
  'site-detail': CACHE_PREFIX.site,
  'app-detail': CACHE_PREFIX.app,
  'media-detail': CACHE_PREFIX.media,
  'article-detail': CACHE_PREFIX.article,
  'book-detail': CACHE_PREFIX.book,
  'photo-detail': CACHE_PREFIX.photo,
});

// 全局单例前缀（非五模块，但同样集中定义避免多处重复）
export const GLOBAL_CACHE_PREFIX = Object.freeze({
  ads: 'ads:',
  layout: 'layout:',
  sitePing: 'site:ping:',
  customPages: 'custompages:',
});
