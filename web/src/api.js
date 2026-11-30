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

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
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
  createCategory: (body) => request('/api/categories', { method: 'POST', body }),
  updateCategory: (id, body) => request(`/api/categories/${id}`, { method: 'PUT', body }),
  deleteCategory: (id) => request(`/api/categories/${id}`, { method: 'DELETE' }),
  reorderCategories: (items) => request('/api/categories/reorder', { method: 'PUT', body: { items } }),

  sites: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    return request(`/api/sites?${qs}`);
  },
  topSites: (limit = 12) => request(`/api/sites/top?limit=${limit}`),
  createSite: (body) => request('/api/sites', { method: 'POST', body }),
  updateSite: (id, body) => request(`/api/sites/${id}`, { method: 'PUT', body }),
  deleteSite: (id) => request(`/api/sites/${id}`, { method: 'DELETE' }),
  reorderSites: (items) => request('/api/sites/reorder', { method: 'PUT', body: { items } }),
  click: (id) => request(`/api/sites/${id}/click`, { method: 'POST' }),
  view: (id) => request(`/api/sites/${id}/view`, { method: 'POST' }),
  like: (id) => request(`/api/sites/${id}/like`, { method: 'POST' }),
  unlike: (id) => request(`/api/sites/${id}/like`, { method: 'DELETE' }),
  pingSite: (id, refresh = false) => request(`/api/sites/${id}/ping${refresh ? '?refresh=1' : ''}`), // 服务端延迟检测(管理员专用,从服务器网络测量)
  uploadScreenshot: (dataUrl) => request('/api/sites/upload-screenshot', { method: 'POST', body: { data: dataUrl } }),
  fetchMeta: (url) => request(`/api/sites/fetch-meta?url=${encodeURIComponent(url)}`),

  ads: (all = false) => request(all ? '/api/ads/all' : '/api/ads'),
  createAd: (body) => request('/api/ads', { method: 'POST', body }),
  updateAd: (id, body) => request(`/api/ads/${id}`, { method: 'PUT', body }),
  deleteAd: (id) => request(`/api/ads/${id}`, { method: 'DELETE' }),
  reorderAds: (items) => request('/api/ads/reorder', { method: 'PUT', body: { items } }),
  adClick: (id) => request(`/api/ads/${id}/click`, { method: 'POST' }),

  importBookmarks: (html) => request('/api/import/bookmarks', { method: 'POST', body: { html } }),
};
