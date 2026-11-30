import { reactive, computed } from 'vue';
import { api, getToken, setToken } from './api.js';

const THEME_KEY = 'navhub_theme';

/* ===== 我的收藏(纯浏览器本地,localStorage,与后端无关) ===== */
const FAV_KEY = 'navhub_favs';
function loadFavs() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch { return []; }
}

export const store = reactive({
  // 主题
  theme: localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  // 登录态
  token: getToken(),
  username: '',
  // 数据
  categories: [],
  sites: [],
  topSites: [],
  ads: [],               // 已上线的广告(按位置过滤渲染)
  favIds: loadFavs(),    // 我的收藏(站点 id,浏览器本地,新收藏在前)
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
    // 广告是辅助内容,拉取失败不阻塞主数据展示
    api.ads().then((ads) => (store.ads = ads)).catch(() => {});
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
  return store.sites.filter((s) => (s.category?._id || s.category) === categoryId);
}

// History 路由跳转(pushState 后派发 popstate,让 App 的路由状态同步)
export function navigate(path) {
  history.pushState({}, '', path);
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
  if (i >= 0) store.favIds.splice(i, 1);
  else store.favIds.unshift(id);
  persistFavs();
  return i < 0;
}
