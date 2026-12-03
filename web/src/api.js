// API 封装:自动携带登录令牌,统一错误提示
const TOKEN_KEY = 'navhub_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}
export function setToken(token) {
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, silent = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  // silent:回撤等批量删除不再生成新的操作日志,避免刷屏
  if (silent) headers['X-Audit-Skip'] = '1';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await resp.json();
  } catch {
    /* 空响应 */
  }
  if (!resp.ok) {
    throw new ApiError(data?.message || `请求失败(${resp.status})`, resp.status);
  }
  return data;
}

export const api = {
  login: (username, password) => request('/api/auth/login', { method: 'POST', body: { username, password } }),
  me: () => request('/api/auth/me'),
  changePassword: (oldPassword, newPassword) =>
    request('/api/auth/password', { method: 'PUT', body: { oldPassword, newPassword } }),

  categories: () => request('/api/categories'),
  // 二级分类(挂在一级分类下)
  subcategories: (categoryId = '') =>
    request(`/api/subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createSubcategory: (body) => request('/api/subcategories', { method: 'POST', body }),
  updateSubcategory: (id, body) => request(`/api/subcategories/${id}`, { method: 'PUT', body }),
  deleteSubcategory: (id, silent = false) => request(`/api/subcategories/${id}`, { method: 'DELETE', silent }),
  createCategory: (body) => request('/api/categories', { method: 'POST', body }),
  updateCategory: (id, body) => request(`/api/categories/${id}`, { method: 'PUT', body }),
  deleteCategory: (id, silent = false) => request(`/api/categories/${id}`, { method: 'DELETE', silent }),
  reorderCategories: (items) => request('/api/categories/reorder', { method: 'PUT', body: { items } }),

  sites: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    return request(`/api/sites?${qs}`);
  },
  topSites: (limit = 12) => request(`/api/sites/top?limit=${limit}`),
  createSite: (body) => request('/api/sites', { method: 'POST', body }),
  updateSite: (id, body) => request(`/api/sites/${id}`, { method: 'PUT', body }),
  deleteSite: (id, silent = false) => request(`/api/sites/${id}`, { method: 'DELETE', silent }),
  reorderSites: (items) => request('/api/sites/reorder', { method: 'PUT', body: { items } }),
  click: (id) => request(`/api/sites/${id}/click`, { method: 'POST' }),
  // 签发一次性加密跳转地址,新标签访问后由后端返回 302 到真实网址
  visitLink: (id) => request(`/api/sites/${id}/visit-link`),
  view: (id) => request(`/api/sites/${id}/view`, { method: 'POST' }),
  like: (id) => request(`/api/sites/${id}/like`, { method: 'POST' }),
  unlike: (id) => request(`/api/sites/${id}/like`, { method: 'DELETE' }),
  pingSite: (id, refresh = false) => request(`/api/sites/${id}/ping${refresh ? '?refresh=1' : ''}`), // 服务端延迟检测(管理员专用,从服务器网络测量)
  uploadScreenshot: (dataUrl) => request('/api/sites/upload-screenshot', { method: 'POST', body: { data: dataUrl } }),
  fetchMeta: (url) => request(`/api/sites/fetch-meta?url=${encodeURIComponent(url)}`),

  // 图床:免费直链上传与历史管理
  imagebedProviders: () => request('/api/imagebed/providers'),
  imagebedList: () => request('/api/imagebed/list'),
  imagebedUpload: (dataUrl, provider, name = '', expiry = '1d') =>
    request('/api/imagebed/upload', { method: 'POST', body: { data: dataUrl, provider, name, expiry } }),
  imagebedDelete: (id) => request(`/api/imagebed/${id}`, { method: 'DELETE' }),
  imagebedTest: (provider, proxy, apiKey = '') =>
    request('/api/imagebed/test', { method: 'POST', body: { provider, proxy, apiKey } }),
  saveImagebedConfigs: (items) => request('/api/imagebed/configs', { method: 'PUT', body: { items } }),

  ads: (all = false) => request(all ? '/api/ads/all' : '/api/ads'),
  createAd: (body) => request('/api/ads', { method: 'POST', body }),
  updateAd: (id, body) => request(`/api/ads/${id}`, { method: 'PUT', body }),
  deleteAd: (id, silent = false) => request(`/api/ads/${id}`, { method: 'DELETE', silent }),
  reorderAds: (items) => request('/api/ads/reorder', { method: 'PUT', body: { items } }),
  adClick: (id) => request(`/api/ads/${id}/click`, { method: 'POST' }),

  // APP 分类(与网站分类独立)
  appCategories: () => request('/api/app-categories'),
  createAppCategory: (body) => request('/api/app-categories', { method: 'POST', body }),
  updateAppCategory: (id, body) => request(`/api/app-categories/${id}`, { method: 'PUT', body }),
  deleteAppCategory: (id, silent = false) => request(`/api/app-categories/${id}`, { method: 'DELETE', silent }),
  reorderAppCategories: (items) => request('/api/app-categories/reorder', { method: 'PUT', body: { items } }),
  // APP 二级分类
  appSubcategories: (categoryId = '') =>
    request(`/api/app-subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createAppSubcategory: (body) => request('/api/app-subcategories', { method: 'POST', body }),
  updateAppSubcategory: (id, body) => request(`/api/app-subcategories/${id}`, { method: 'PUT', body }),
  deleteAppSubcategory: (id, silent = false) => request(`/api/app-subcategories/${id}`, { method: 'DELETE', silent }),

  // APP 推荐
  apps: (all = false) => request(all ? '/api/apps/all' : '/api/apps'),
  createApp: (body) => request('/api/apps', { method: 'POST', body }),
  updateApp: (id, body) => request(`/api/apps/${id}`, { method: 'PUT', body }),
  deleteApp: (id, silent = false) => request(`/api/apps/${id}`, { method: 'DELETE', silent }),
  reorderApps: (items) => request('/api/apps/reorder', { method: 'PUT', body: { items } }),
  appClick: (id) => request(`/api/apps/${id}/click`, { method: 'POST' }),
  appView: (id) => request(`/api/apps/${id}/view`, { method: 'POST' }),
  appLike: (id) => request(`/api/apps/${id}/like`, { method: 'POST' }),
  appUnlike: (id) => request(`/api/apps/${id}/like`, { method: 'DELETE' }),

  // 影视分享分类(与网站 / APP 分类独立)
  mediaCategories: () => request('/api/media-categories'),
  createMediaCategory: (body) => request('/api/media-categories', { method: 'POST', body }),
  updateMediaCategory: (id, body) => request(`/api/media-categories/${id}`, { method: 'PUT', body }),
  deleteMediaCategory: (id, silent = false) => request(`/api/media-categories/${id}`, { method: 'DELETE', silent }),
  reorderMediaCategories: (items) => request('/api/media-categories/reorder', { method: 'PUT', body: { items } }),
  // 影视二级分类
  mediaSubcategories: (categoryId = '') =>
    request(`/api/media-subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createMediaSubcategory: (body) => request('/api/media-subcategories', { method: 'POST', body }),
  updateMediaSubcategory: (id, body) => request(`/api/media-subcategories/${id}`, { method: 'PUT', body }),
  deleteMediaSubcategory: (id, silent = false) => request(`/api/media-subcategories/${id}`, { method: 'DELETE', silent }),
  reorderMediaSubcategories: (items) => request('/api/media-subcategories/reorder', { method: 'PUT', body: { items } }),

  // 影视分享
  medias: (all = false) => request(all ? '/api/media/all' : '/api/media'),
  createMedia: (body) => request('/api/media', { method: 'POST', body }),
  updateMedia: (id, body) => request(`/api/media/${id}`, { method: 'PUT', body }),
  deleteMedia: (id, silent = false) => request(`/api/media/${id}`, { method: 'DELETE', silent }),
  reorderMedias: (items) => request('/api/media/reorder', { method: 'PUT', body: { items } }),
  // 从视频 CMS 详情接口一键解析并预填表单(后端做白名单代理)
  parseVod: (url) => request('/api/media/parse', { method: 'POST', body: { url } }),
  mediaClick: (id) => request(`/api/media/${id}/click`, { method: 'POST' }),
  mediaView: (id) => request(`/api/media/${id}/view`, { method: 'POST' }),
  mediaLike: (id) => request(`/api/media/${id}/like`, { method: 'POST' }),
  mediaUnlike: (id) => request(`/api/media/${id}/like`, { method: 'DELETE' }),

  // 文章分类(与网站 / APP / 影视分类独立)
  articleCategories: () => request('/api/article-categories'),
  createArticleCategory: (body) => request('/api/article-categories', { method: 'POST', body }),
  updateArticleCategory: (id, body) => request(`/api/article-categories/${id}`, { method: 'PUT', body }),
  deleteArticleCategory: (id, silent = false) => request(`/api/article-categories/${id}`, { method: 'DELETE', silent }),
  reorderArticleCategories: (items) => request('/api/article-categories/reorder', { method: 'PUT', body: { items } }),
  // 文章二级分类
  articleSubcategories: (categoryId = '') =>
    request(`/api/article-subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createArticleSubcategory: (body) => request('/api/article-subcategories', { method: 'POST', body }),
  updateArticleSubcategory: (id, body) => request(`/api/article-subcategories/${id}`, { method: 'PUT', body }),
  deleteArticleSubcategory: (id, silent = false) => request(`/api/article-subcategories/${id}`, { method: 'DELETE', silent }),
  reorderArticleSubcategories: (items) => request('/api/article-subcategories/reorder', { method: 'PUT', body: { items } }),

  // 文章
  articles: (all = false) => request(all ? '/api/articles/all' : '/api/articles'),
  createArticle: (body) => request('/api/articles', { method: 'POST', body }),
  updateArticle: (id, body) => request(`/api/articles/${id}`, { method: 'PUT', body }),
  deleteArticle: (id, silent = false) => request(`/api/articles/${id}`, { method: 'DELETE', silent }),
  reorderArticles: (items) => request('/api/articles/reorder', { method: 'PUT', body: { items } }),
  articleClick: (id) => request(`/api/articles/${id}/click`, { method: 'POST' }),
  articleView: (id) => request(`/api/articles/${id}/view`, { method: 'POST' }),
  articleLike: (id) => request(`/api/articles/${id}/like`, { method: 'POST' }),
  articleUnlike: (id) => request(`/api/articles/${id}/like`, { method: 'DELETE' }),

  // 图书分类(与网站 / APP / 影视 / 文章分类独立)
  bookCategories: () => request('/api/book-categories'),
  createBookCategory: (body) => request('/api/book-categories', { method: 'POST', body }),
  updateBookCategory: (id, body) => request(`/api/book-categories/${id}`, { method: 'PUT', body }),
  deleteBookCategory: (id, silent = false) => request(`/api/book-categories/${id}`, { method: 'DELETE', silent }),
  reorderBookCategories: (items) => request('/api/book-categories/reorder', { method: 'PUT', body: { items } }),
  // 图书二级分类
  bookSubcategories: (categoryId = '') =>
    request(`/api/book-subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createBookSubcategory: (body) => request('/api/book-subcategories', { method: 'POST', body }),
  updateBookSubcategory: (id, body) => request(`/api/book-subcategories/${id}`, { method: 'PUT', body }),
  deleteBookSubcategory: (id, silent = false) => request(`/api/book-subcategories/${id}`, { method: 'DELETE', silent }),
  reorderBookSubcategories: (items) => request('/api/book-subcategories/reorder', { method: 'PUT', body: { items } }),

  // 图书
  books: (all = false) => request(all ? '/api/books/all' : '/api/books'),
  createBook: (body) => request('/api/books', { method: 'POST', body }),
  updateBook: (id, body) => request(`/api/books/${id}`, { method: 'PUT', body }),
  deleteBook: (id, silent = false) => request(`/api/books/${id}`, { method: 'DELETE', silent }),
  reorderBooks: (items) => request('/api/books/reorder', { method: 'PUT', body: { items } }),
  bookClick: (id) => request(`/api/books/${id}/click`, { method: 'POST' }),
  bookView: (id) => request(`/api/books/${id}/view`, { method: 'POST' }),
  bookLike: (id) => request(`/api/books/${id}/like`, { method: 'POST' }),
  bookUnlike: (id) => request(`/api/books/${id}/like`, { method: 'DELETE' }),

  // 写真分类(与图书 / 文章分类独立)
  photoCategories: () => request('/api/photo-categories'),
  createPhotoCategory: (body) => request('/api/photo-categories', { method: 'POST', body }),
  updatePhotoCategory: (id, body) => request(`/api/photo-categories/${id}`, { method: 'PUT', body }),
  deletePhotoCategory: (id, silent = false) => request(`/api/photo-categories/${id}`, { method: 'DELETE', silent }),
  reorderPhotoCategories: (items) => request('/api/photo-categories/reorder', { method: 'PUT', body: { items } }),
  // 写真二级分类
  photoSubcategories: (categoryId = '') =>
    request(`/api/photo-subcategories${categoryId ? `?categoryId=${categoryId}` : ''}`),
  createPhotoSubcategory: (body) => request('/api/photo-subcategories', { method: 'POST', body }),
  updatePhotoSubcategory: (id, body) => request(`/api/photo-subcategories/${id}`, { method: 'PUT', body }),
  deletePhotoSubcategory: (id, silent = false) => request(`/api/photo-subcategories/${id}`, { method: 'DELETE', silent }),
  reorderPhotoSubcategories: (items) => request('/api/photo-subcategories/reorder', { method: 'PUT', body: { items } }),

  // 写真
  photos: (all = false) => request(all ? '/api/photos/all' : '/api/photos'),
  createPhoto: (body) => request('/api/photos', { method: 'POST', body }),
  updatePhoto: (id, body) => request(`/api/photos/${id}`, { method: 'PUT', body }),
  deletePhoto: (id, silent = false) => request(`/api/photos/${id}`, { method: 'DELETE', silent }),
  reorderPhotos: (items) => request('/api/photos/reorder', { method: 'PUT', body: { items } }),
  photoClick: (id) => request(`/api/photos/${id}/click`, { method: 'POST' }),
  photoView: (id) => request(`/api/photos/${id}/view`, { method: 'POST' }),
  photoLike: (id) => request(`/api/photos/${id}/like`, { method: 'POST' }),
  photoUnlike: (id) => request(`/api/photos/${id}/like`, { method: 'DELETE' }),

  // 自定义页面（拖拽区块拼装，按 slug 访问）
  customPages: (all = false) => request(all ? '/api/custom-pages/all' : '/api/custom-pages'),
  customPageBySlug: (slug) => request(`/api/custom-pages/by-slug/${encodeURIComponent(slug)}`),
  createCustomPage: (body) => request('/api/custom-pages', { method: 'POST', body }),
  updateCustomPage: (id, body) => request(`/api/custom-pages/${id}`, { method: 'PUT', body }),
  deleteCustomPage: (id, silent = false) => request(`/api/custom-pages/${id}`, { method: 'DELETE', silent }),
  reorderCustomPages: (items) => request('/api/custom-pages/reorder', { method: 'PUT', body: { items } }),

  // 公共评论区(网站、APP、影视、文章与图书详情页共用)
  captcha: () => request('/api/captcha'),
  verifyCaptcha: (id, code) => request('/api/captcha/verify', { method: 'POST', body: { id, code } }),
  comments: (targetType, targetId) =>
    request(`/api/comments?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`),
  allComments: () => request('/api/comments/all'),
  commentSettings: () => request('/api/comment-settings'),
  saveCommentSettings: (body) => request('/api/comment-settings', { method: 'PUT', body }),
  createComment: (body) => request('/api/comments', { method: 'POST', body }),
  likeComment: (id, delta = 1) => request(`/api/comments/${id}/like`, { method: 'POST', body: { delta } }),
  deleteComment: (id) => request(`/api/comments/${id}`, { method: 'DELETE' }),
  setCommentStatus: (id, status) => request(`/api/comments/${id}/status`, { method: 'PATCH', body: { status } }),

  // 网盘密码:按条目独立配置,公开数据只有数量,验证本条目密码后才从后端取真实链接
  netdiskAccess: ({ type, id }) =>
    request(`/api/netdisk/access?${new URLSearchParams({ type: type || '', id: id || '' })}`),
  adminNetdiskAccess: ({ type, id }) =>
    request(`/api/netdisk/access/admin?${new URLSearchParams({ type: type || '', id: id || '' })}`),
  saveNetdiskAccess: (body) => request('/api/netdisk/access', { method: 'PUT', body, silent: true }),
  unlockNetdisk: (body) => request('/api/netdisk/unlock', { method: 'POST', body }),

  // 数据备份(JSON):网站 / APP / 广告 的导出与导入
  importJson: (kind, items, mode, categories) =>
    request('/api/import/json', { method: 'POST', body: { kind, items, mode, categories } }),

  // 首页区块顺序(网站分类 + APP 推荐统一排序)
  layout: (key = 'home') => request(`/api/layout?key=${encodeURIComponent(key)}`),
  saveLayout: (body) => request('/api/layout', { method: 'PUT', body }),

  importBookmarks: (html, name = '') => request('/api/import/bookmarks', { method: 'POST', body: { html, name } }),

  // 管理员操作记录(服务端审计日志)
  oplogs: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    );
    return request(`/api/oplogs?${qs}`);
  },
  oplogsDaily: (days = 7) => request(`/api/oplogs/daily?days=${days}`),
  clearOplogs: () => request('/api/oplogs', { method: 'DELETE' }),
  markOplogReverted: (id) => request(`/api/oplogs/${id}/revert`, { method: 'PATCH' }),
  // WAP(移动端)数据统计
  wapStats: () => request('/api/wap-stats'),
  clearWapStats: () => request('/api/wap-stats', { method: 'DELETE' }),
  // 单个网站/APP 的访问地区分布
  wapTargetStats: (id) => request(`/api/wap-stats/target/${id}`),
  // 首页访问埋点
  homeVisit: () => request('/api/wap-stats/visit', { method: 'POST' }),
};
