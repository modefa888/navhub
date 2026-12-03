import { reactive, computed } from 'vue';
import { api, getToken, setToken } from './api.js';

const THEME_KEY = 'navhub_theme';

// 匿名访客标识:评论区用于关联本机点赞/身份,不采集个人信息
const VISITOR_KEY = 'navhub_visitor_id';
export function getVisitorId() {
  let id = localStorage.getItem(VISITOR_KEY);
  if (!id) {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(VISITOR_KEY, id);
  }
  return id;
}

/* ===== 我的收藏(纯浏览器本地,localStorage,与后端无关) ===== */
const FAV_KEY = 'navhub_favs';
const CUSTOM_FAV_KEY = 'navhub_custom_favs';
function loadFavs() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch { return []; }
}
// 用户直接粘贴网址添加的收藏(站内不存在也能收藏,数据全在本地)
function loadCustomFavs() {
  try {
    const list = JSON.parse(localStorage.getItem(CUSTOM_FAV_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export const store = reactive({
  // 主题
  theme: localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  // 登录态
  token: getToken(),
  username: '',
  // 数据
  categories: [],
  subcats: [],           // 二级分类(自定义,挂在某一级分类下)
  appCategories: [],     // APP 分类(自定义,与网站分类独立)
  appSubcats: [],        // APP 二级分类(挂在 APP 一级分类下)
  mediaCategories: [],   // 影视分类(与网站 / APP 分类独立)
  mediaSubcats: [],      // 影视二级分类
  medias: [],            // 影视分享(已上线)
  mediasLoading: true,   // 影视列表加载中(详情页直达时避免先渲染首页)
  articleCategories: [], // 文章一级分类
  articleSubcats: [],    // 文章二级分类
  articles: [],          // 文章(已上线)
  articlesLoading: true, // 文章列表加载中
  bookCategories: [],    // 图书一级分类
  bookSubcats: [],       // 图书二级分类
  books: [],             // 图书(已上线)
  booksLoading: true,    // 图书列表加载中
  photoCategories: [],   // 写真一级分类
  photoSubcats: [],      // 写真二级分类
  photos: [],            // 写真(已上线)
  photosLoading: true,   // 写真列表加载中
  sites: [],
  topSites: [],
  ads: [],               // 已上线的广告(按位置过滤渲染)
  apps: [],              // APP 推荐(已上线)
  appsLoading: true,     // APP 列表是否加载中(详情页直达时避免先渲染首页)
  layout: { key: 'home', sections: [] }, // 首页区块顺序(网站分类 + APP 推荐混排)
  favIds: loadFavs(),    // 我的收藏(站点 id 或 local: 自定义收藏 id,浏览器本地,新收藏在前)
  customFavs: loadCustomFavs(), // 直接粘贴网址添加的本地收藏(站内可能没有)
  loading: true,
  error: '',
  // 界面状态
  keyword: '',           // 搜索关键词(过滤本地数据)
  activeCategoryId: '',  // 当前高亮分类
  adminOpen: false,      // 管理面板
  toast: '',

  get isAdmin() {
    return Boolean(this.token);
  },
  // 前台展示用:已上线的网站(enabled !== false)。后台列表仍读 store.sites 全量,
  // 这样停用站仍可在管理面板看到并重新上线。
  get visibleSites() {
    return this.sites.filter((s) => s.enabled !== false);
  },
});

export function applyTheme() {
  document.documentElement.dataset.theme = store.theme;
  localStorage.setItem(THEME_KEY, store.theme);
}
export function toggleTheme() {
  store.theme = store.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
}

let toastTimer;
export function showToast(msg) {
  store.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (store.toast = ''), 2600);
}

// 把原生网络错误转成友好中文提示
function friendlyError(e) {
  const msg = String(e?.message || e);
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return '网络连接异常,请确认服务是否正在运行(或稍后自动重试)';
  }
  if (/timeout|aborted/i.test(msg)) {
    return '请求超时,网络波动中(将自动重试)';
  }
  return msg;
}

// 广告定时刷新:每分钟重拉一次公开广告(后端按投放时间段实时过滤),
// 使定时上线/过期下线无需手动刷新页面即可生效;只启动一个定时器。
let adRefreshTimer = null;
function startAdAutoRefresh() {
  if (adRefreshTimer) return;
  adRefreshTimer = setInterval(() => {
    api.ads().then((ads) => (store.ads = ads)).catch(() => {});
  }, 60 * 1000);
}

export async function loadData(silent = false) {
  // silent:后台静默刷新,不触发 loading 闪烁、失败不弹全局错误(用于管理操作后)
  if (!silent) {
    store.loading = true;
    store.error = '';
  }
  try {
    const [categories, sites, topSites] = await Promise.all([
      api.categories(),
      api.sites(),
      api.topSites(12),
    ]);
    store.categories = categories;
    store.sites = sites;
    store.topSites = topSites;
    // 广告 / APP 推荐是辅助内容,拉取失败不阻塞主数据展示
    api.ads().then((ads) => (store.ads = ads)).catch(() => {});
    // 定时刷新广告:公开接口按时间段实时过滤,让到点上线/过期下线在已打开的页面上也能生效
    startAdAutoRefresh();
    api.apps().then((apps) => (store.apps = apps)).catch(() => {}).finally(() => {
      store.appsLoading = false;
    });
    api.layout().then((l) => (store.layout = l)).catch(() => {});
    api.subcategories().then((list) => (store.subcats = list)).catch(() => {});
    api.appCategories().then((list) => (store.appCategories = list)).catch(() => {});
    api.appSubcategories().then((list) => (store.appSubcats = list)).catch(() => {});
    api.medias().then((list) => (store.medias = list)).catch(() => {}).finally(() => {
      store.mediasLoading = false;
    });
    api.mediaCategories().then((list) => (store.mediaCategories = list)).catch(() => {});
    api.mediaSubcategories().then((list) => (store.mediaSubcats = list)).catch(() => {});
    api.articles().then((list) => (store.articles = list)).catch(() => {}).finally(() => {
      store.articlesLoading = false;
    });
    api.articleCategories().then((list) => (store.articleCategories = list)).catch(() => {});
    api.articleSubcategories().then((list) => (store.articleSubcats = list)).catch(() => {});
    api.books().then((list) => (store.books = list)).catch(() => {}).finally(() => {
      store.booksLoading = false;
    });
    api.bookCategories().then((list) => (store.bookCategories = list)).catch(() => {});
    api.bookSubcategories().then((list) => (store.bookSubcats = list)).catch(() => {});
    api.photos().then((list) => (store.photos = list)).catch(() => {}).finally(() => {
      store.photosLoading = false;
    });
    api.photoCategories().then((list) => (store.photoCategories = list)).catch(() => {});
    api.photoSubcategories().then((list) => (store.photoSubcats = list)).catch(() => {});
  } catch (e) {
    if (!silent) store.error = friendlyError(e);
  } finally {
    if (!silent) store.loading = false;
  }
}

export async function login(username, password) {
  const { token } = await api.login(username, password);
  setToken(token);
  store.token = token;
  store.username = username;
}

export async function logout() {
  setToken('');
  store.token = '';
  store.username = '';
  showToast('已退出登录');
}

export function sitesOf(categoryId) {
  return store.visibleSites.filter((s) => (s.category?._id || s.category) === categoryId);
}

// History 路由跳转(pushState 后派发 popstate,让 App 的路由状态同步)
// state 带 navhub 标记:用于区分「站内跳转进入」与「直接打开/刷新该 URL」
export function navigate(path) {
  history.pushState({ navhub: true }, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

// 返回上一页:站内跳转进来的页面退回历史记录;直接打开/刷新的页面无站内上一页,回退到 fallback
export function goBack(fallback = '/') {
  if (history.state?.navhub && history.length > 1) {
    history.back();
  } else {
    navigate(fallback);
  }
}

// 无效路由兜底:替换当前历史项(而非新增),避免脏 URL 留在后退记录里
export function replaceRoute(path = '/') {
  history.replaceState({ navhub: true }, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

// 热度 = 浏览×1 + 跳转访问×2 + 点赞×5(与后端 /top 排序口径一致)
export function heatOf(site) {
  return (site.views || 0) + (site.clicks || 0) * 2 + (site.likes || 0) * 5;
}

// 点赞状态本地去重(匿名点赞,同一浏览器只计一次)
const LIKED_KEY = 'navhub_liked';
function likedList() {
  try { return JSON.parse(localStorage.getItem(LIKED_KEY) || '[]'); } catch { return []; }
}
export function isLiked(id) {
  return likedList().includes(id);
}
export function toggleLikeLocal(id) {
  const list = likedList();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  localStorage.setItem(LIKED_KEY, JSON.stringify(list));
  return i < 0; // 返回新的点赞状态:true=已赞
}

// 评论点赞状态本地去重(与站点点赞分开存储)
const LIKED_COMMENT_KEY = 'navhub_liked_comments';
function likedCommentList() {
  try { return JSON.parse(localStorage.getItem(LIKED_COMMENT_KEY) || '[]'); } catch { return []; }
}
export function isCommentLiked(id) {
  return likedCommentList().includes(id);
}
export function toggleCommentLikedLocal(id) {
  const list = likedCommentList();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  localStorage.setItem(LIKED_COMMENT_KEY, JSON.stringify(list));
  return i < 0;
}

export function isFav(id) {
  return store.favIds.includes(id);
}
// 把当前收藏顺序写入 localStorage(收藏区拖拽排序后调用)
export function persistFavs() {
  localStorage.setItem(FAV_KEY, JSON.stringify(store.favIds));
}
// 新收藏插到最前;返回最新收藏状态
export function toggleFav(id) {
  const i = store.favIds.indexOf(id);
  if (i >= 0) {
    store.favIds.splice(i, 1);
    // 取消的是自定义收藏时,一并清掉本地数据
    if (String(id).startsWith('local:')) {
      store.customFavs = store.customFavs.filter((f) => f._id !== id);
      persistCustomFavs();
    }
  } else {
    store.favIds.unshift(id);
  }
  persistFavs();
  return i < 0;
}

/* ===== 自定义收藏:直接粘贴网址即可收藏(不依赖后端) ===== */
export function persistCustomFavs() {
  try {
    localStorage.setItem(CUSTOM_FAV_KEY, JSON.stringify(store.customFavs));
  } catch { /* 隐私模式忽略 */ }
}

// 补全协议并校验域名;非法返回空串
export function normalizeSiteUrl(raw) {
  let v = String(raw || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (!u.hostname || !u.hostname.includes('.')) return '';
    return u.href;
  } catch {
    return '';
  }
}
// 看起来像网址(用于弹窗里提示「直接收藏」)
export function isUrlLike(raw) {
  const v = String(raw || '').trim();
  if (!v || /\s/.test(v)) return false;
  return Boolean(normalizeSiteUrl(v)) && (v.includes('.') || /^https?:\/\//i.test(v));
}

// 直接收藏一个网址:同名 url 复用已有条目,返回收藏项
export function addCustomFav(rawUrl, rawName = '') {
  const url = normalizeSiteUrl(rawUrl);
  if (!url) return null;
  const host = new URL(url).hostname.replace(/^www\./i, '');
  const exists = store.customFavs.find((f) => f.url === url);
  const id = exists?._id || `local:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const item = {
    _id: id,
    name: (rawName || '').trim() || host,
    url,
    host,
    description: '本地收藏 · 仅本机可见',
    tags: ['本地收藏'],
    _local: true,
  };
  if (exists) Object.assign(exists, item);
  else store.customFavs.unshift(item);
  if (!store.favIds.includes(id)) store.favIds.unshift(id);
  persistCustomFavs();
  persistFavs();
  return item;
}

// 收藏 id → 站点数据(站内站点或自定义收藏)
export function findFavSite(id) {
  return store.sites.find((s) => s._id === id) || store.customFavs.find((f) => f._id === id) || null;
}

/* ===== 首页区块顺序:网站分类 + APP 一级分类 + 影视分类,按后台分类列表的混排顺序展示 ===== */
export const homeSections = computed(() => {
  const order = Array.isArray(store.layout?.sections) ? store.layout.sections : [];
  const catByKey = new Map(store.categories.map((c) => [`cat:${c._id}`, c]));
  const appMeta = new Map(store.appCategories.map((c) => [c.name, c]));
  const mediaMeta = new Map(store.mediaCategories.map((c) => [c.name, c]));
  const articleMeta = new Map(store.articleCategories.map((c) => [c.name, c]));
  const bookMeta = new Map(store.bookCategories.map((c) => [c.name, c]));
  const photoMeta = new Map(store.photoCategories.map((c) => [c.name, c]));

  // APP 一级分类:分类目录里的顺序 + APP 实际用到的分类(目录外的按出现顺序补在后面)
  const appNames = [];
  const addAppName = (n) => {
    const name = String(n || '').trim();
    if (name && !appNames.includes(name)) appNames.push(name);
  };
  store.appCategories.forEach((c) => addAppName(c.name));
  store.apps.forEach((a) => addAppName(a.category));
  // 真正的 APP 分类只可能是「分类目录里的」或「APP 正在用的」,其余都是历史残留
  const knownAppNames = new Set(appNames);

  // 影视一级分类:目录 + 实际使用的分类
  const mediaNames = [];
  const addMediaName = (n) => {
    const name = String(n || '').trim();
    if (name && !mediaNames.includes(name)) mediaNames.push(name);
  };
  store.mediaCategories.forEach((c) => addMediaName(c.name));
  store.medias.forEach((m) => addMediaName(m.category));
  const knownMediaNames = new Set(mediaNames);

  // 文章一级分类:目录 + 实际使用的分类
  const articleNames = [];
  const addArticleName = (n) => {
    const name = String(n || '').trim();
    if (name && !articleNames.includes(name)) articleNames.push(name);
  };
  store.articleCategories.forEach((c) => addArticleName(c.name));
  store.articles.forEach((a) => addArticleName(a.category));
  const knownArticleNames = new Set(articleNames);

  // 图书一级分类:目录 + 实际使用的分类
  const bookNames = [];
  const addBookName = (n) => {
    const name = String(n || '').trim();
    if (name && !bookNames.includes(name)) bookNames.push(name);
  };
  store.bookCategories.forEach((c) => addBookName(c.name));
  store.books.forEach((b) => addBookName(b.category));
  const knownBookNames = new Set(bookNames);

  // 写真一级分类:目录 + 实际使用的分类
  const photoNames = [];
  const addPhotoName = (n) => {
    const name = String(n || '').trim();
    if (name && !photoNames.includes(name)) photoNames.push(name);
  };
  store.photoCategories.forEach((c) => addPhotoName(c.name));
  store.photos.forEach((p) => addPhotoName(p.category));
  const knownPhotoNames = new Set(photoNames);

  const out = [];
  const used = new Set();
  const pushCat = (cat) => {
    const key = `cat:${cat._id}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'cat', key, cat });
  };
  const pushApp = (name) => {
    const key = `appcat:${name}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'appcat', key, name, meta: appMeta.get(name) || { name } });
  };
  const pushAllApps = () => appNames.forEach(pushApp);
  const pushMedia = (name) => {
    const key = `mediacat:${name}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'mediacat', key, name, meta: mediaMeta.get(name) || { name } });
  };
  const pushAllMedia = () => mediaNames.forEach(pushMedia);
  const pushArticle = (name) => {
    const key = `articlecat:${name}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'articlecat', key, name, meta: articleMeta.get(name) || { name } });
  };
  const pushAllArticles = () => articleNames.forEach(pushArticle);
  const pushBook = (name) => {
    const key = `bookcat:${name}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'bookcat', key, name, meta: bookMeta.get(name) || { name } });
  };
  const pushAllBooks = () => bookNames.forEach(pushBook);
  const pushPhoto = (name) => {
    const key = `photocat:${name}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({ type: 'photocat', key, name, meta: photoMeta.get(name) || { name } });
  };
  const pushAllPhotos = () => photoNames.forEach(pushPhoto);

  order.forEach((k) => {
    if (k === 'app') return pushAllApps();          // 兼容旧配置:一个 'app' 代表全部 APP 区块
    if (k === 'media') return pushAllMedia();       // 兼容:一个 'media' 代表全部影视区块
    if (k === 'article') return pushAllArticles();  // 兼容:一个 'article' 代表全部文章区块
    if (k === 'book') return pushAllBooks();        // 兼容:一个 'book' 代表全部图书区块
    if (k === 'photo') return pushAllPhotos();      // 兼容:一个 'photo' 代表全部写真区块
    if (k.startsWith('appcat:')) {
      // 分类改名/删除后,顺序里可能残留 appcat:旧名,跳过这些空壳区块
      const name = k.slice(7);
      if (knownAppNames.has(name)) pushApp(name);
      return;
    }
    if (k.startsWith('mediacat:')) {
      const name = k.slice(9);
      if (knownMediaNames.has(name)) pushMedia(name);
      return;
    }
    if (k.startsWith('articlecat:')) {
      const name = k.slice(11);
      if (knownArticleNames.has(name)) pushArticle(name);
      return;
    }
    if (k.startsWith('bookcat:')) {
      const name = k.slice(8);
      if (knownBookNames.has(name)) pushBook(name);
      return;
    }
    if (k.startsWith('photocat:')) {
      const name = k.slice(9);
      if (knownPhotoNames.has(name)) pushPhoto(name);
      return;
    }
    const cat = catByKey.get(k);
    if (cat) pushCat(cat);
  });

  // 没配置过顺序的:网站分类按 order 追加,再补上 APP / 影视 / 文章 / 图书 / 写真分类
  store.categories.forEach(pushCat);
  appNames.forEach(pushApp);
  mediaNames.forEach(pushMedia);
  articleNames.forEach(pushArticle);
  bookNames.forEach(pushBook);
  photoNames.forEach(pushPhoto);
  return out;
});
