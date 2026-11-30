<script setup>
import { ref, reactive, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { store, showToast, loadData, logout, navigate } from '../store.js';
import SelectMenu from './SelectMenu.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import AdZone from './AdZone.vue';
import AdCard from './AdCard.vue';
import SiteCard from './SiteCard.vue';
import TagInput from './TagInput.vue';
import { api } from '../api.js';
import { tagColor } from '../tagcolor.js';
import { oplog, pushLog, markUndone, clearLog } from '../oplog.js';

const emit = defineEmits(['close']);
// page=true:作为独立页面渲染(设置页);false:右侧抽屉(未再使用,保留兼容)
const props = defineProps({ page: { type: Boolean, default: false } });
const tab = ref('sites');
const filterCat = ref('');

function onBackdrop() {
  if (!props.page) emit('close');
}

// 网站列表按分类分组(叠加全局搜索关键词过滤)
const kw = computed(() => store.keyword.trim().toLowerCase());
function matchKw(s) {
  if (!kw.value) return true;
  return (
    s.name.toLowerCase().includes(kw.value) ||
    (s.description || '').toLowerCase().includes(kw.value) ||
    s.url.toLowerCase().includes(kw.value) ||
    (s.tags || []).some((t) => t.toLowerCase().includes(kw.value))
  );
}
const groupedSites = computed(() =>
  store.categories
    .filter((c) => !filterCat.value || c._id === filterCat.value)
    .map((c) => ({
      catId: c._id,
      cat: c,
      sites: store.sites.filter((s) => (s.category?._id || s.category) === c._id && matchKw(s)),
    }))
    .filter((g) => (kw.value ? g.sites.length > 0 : g.sites.length || filterCat.value))
);

// 管理列表的小图标:加载成功显示图标,失败/加载中显示首字符
const iconState = reactive({});
function iconOf(s) {
  if (s.icon) return s.icon;
  try { return new URL(s.url).origin + '/favicon.ico'; } catch { return ''; }
}

// 自定义下拉的选项
const confirmRef = ref(null);
const catOptions = computed(() =>
  store.categories.map((c) => ({ value: c._id, label: `${c.icon} ${c.name}` }))
);
const filterOptions = computed(() => [{ value: '', label: '📋 全部分类' }, ...catOptions.value]);

/* ===== 拖拽排序(指针事件实现,不依赖浏览器原生 HTML5 拖放) ===== */
function catIdOf(s) {
  return String(s.category?._id || s.category);
}

const draggingId = ref(''); // 正在拖拽的行 id(高亮用)
let dragCtx = null;         // { kind, id, startX, startY, moved }

// 行上按下指针:记录起点,移动超过 4px 才算拖拽,按钮/链接上的按下不触发
function onRowPointerDown(e, kind, item) {
  if (e.button !== 0) return;
  if (dragCtx) resetDrag(); // 兜底:上次松手发生在窗口外、没收到 pointerup
  if (e.target?.closest?.('button, a, input, select, textarea, [contenteditable="true"]')) return;
  // 触屏只允许从 ⋮⋮ 手柄拖,避免和页面滚动打架
  if (e.pointerType !== 'mouse' && !e.target?.closest?.('.drag-handle')) return;
  dragCtx = { kind, id: item._id, startX: e.clientX, startY: e.clientY, moved: false };
  window.addEventListener('pointermove', onRowPointerMove);
  window.addEventListener('pointerup', onRowPointerUp, true);
  window.addEventListener('pointercancel', onRowPointerUp, true);
}
function detachDragListeners() {
  window.removeEventListener('pointermove', onRowPointerMove);
  window.removeEventListener('pointerup', onRowPointerUp, true);
  window.removeEventListener('pointercancel', onRowPointerUp, true);
}
function resetDrag() {
  dragCtx = null;
  detachDragListeners();
  draggingId.value = '';
  document.body.style.cursor = '';
}

function onRowPointerMove(e) {
  const ctx = dragCtx;
  if (!ctx) return;
  if (!ctx.moved) {
    if (Math.abs(e.clientX - ctx.startX) < 4 && Math.abs(e.clientY - ctx.startY) < 4) return;
    ctx.moved = true;
    draggingId.value = ctx.id;
    document.body.style.cursor = 'grabbing';
  }
  // 命中指针下方的行 → 就地交换位置,松手后统一保存
  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-drag-id]');
  if (!row || row.dataset.dragKind !== ctx.kind) return;
  const overId = row.dataset.dragId;
  if (overId && overId !== ctx.id) moveRow(ctx.kind, ctx.id, overId);
}

async function onRowPointerUp() {
  const ctx = dragCtx;
  resetDrag();
  if (ctx?.moved) await saveOrder(ctx);
}

// 把 id 移到 overId 的位置(只改本地状态,不做网络请求)
function moveRow(kind, id, overId) {
  if (kind === 'cat') {
    const list = [...store.categories];
    const from = list.findIndex((x) => x._id === id);
    const to = list.findIndex((x) => x._id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    store.categories = list;
    return;
  }
  if (kind === 'site') {
    const dragged = store.sites.find((x) => x._id === id);
    const target = store.sites.find((x) => x._id === overId);
    if (!dragged || !target) return;
    const catId = catIdOf(target);
    if (catIdOf(dragged) !== catId) return; // 跨分类排序不支持:请用「编辑」改所属分类
    const group = store.sites.filter((x) => catIdOf(x) === catId);
    const from = group.findIndex((x) => x._id === id);
    const to = group.findIndex((x) => x._id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = group.splice(from, 1);
    group.splice(to, 0, moved);
    group.forEach((x, i) => (x.order = i));
    store.sites = [...store.sites.filter((x) => catIdOf(x) !== catId), ...group];
    return;
  }
  if (kind === 'ad') {
    // 只在当前分组内调整顺序,另一分组保持原相对顺序,再写回完整列表
    const group = [...filteredAds.value];
    const from = group.findIndex((x) => x._id === id);
    const to = group.findIndex((x) => x._id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = group.splice(from, 1);
    group.splice(to, 0, moved);
    const ids = new Set(group.map((x) => x._id));
    let i = 0;
    const list = adminAds.value.map((x) => (ids.has(x._id) ? group[i++] : x));
    list.forEach((x, idx) => (x.order = idx));
    adminAds.value = list;
  }
}

// 松手后按类型持久化顺序
async function saveOrder(ctx) {
  try {
    if (ctx.kind === 'cat') {
      await api.reorderCategories(store.categories.map((c, i) => ({ _id: c._id, order: i })));
      showToast('分类顺序已保存');
      return;
    }
    if (ctx.kind === 'site') {
      const dragged = store.sites.find((s) => s._id === ctx.id);
      if (!dragged) return;
      const catId = catIdOf(dragged);
      const group = store.sites.filter((s) => catIdOf(s) === catId);
      await api.reorderSites(group.map((s, i) => ({ _id: s._id, order: i })));
      showToast('顺序已保存');
      return;
    }
    if (ctx.kind === 'ad') {
      await api.reorderAds(adminAds.value.map((a, i) => ({ _id: a._id, order: i })));
      showToast('顺序已保存');
      await refreshStoreAds();
    }
  } catch (err) {
    showToast(err.message);
  }
}

/* ===== 网站 CRUD ===== */
const siteForm = reactive({ _id: '', name: '', url: '', description: '', icon: '', tags: '', screenshot: '', needVerify: false, categoryId: '' });
const siteFormCat = ref('');
const fetching = ref(false);

// 标签输入串 → 数组(逗号/顿号/空格分隔,单个 ≤20 字,最多 8 个)
function tagsToArray(str) {
  return String(str || '')
    .split(/[,,、;；\s]+/)
    .map((t) => t.trim().slice(0, 20))
    .filter(Boolean)
    .slice(0, 8);
}

// 一键生成截图地址(WordPress mShots 免费服务,首次请求触发抓取)
function autoShot() {
  if (!siteForm.url.trim()) return showToast('请先填写网址');
  try {
    const raw = siteForm.url.trim();
    const href = new URL(/^(https?:\/\/)/i.test(raw) ? raw : `https://${raw}`).href;
    siteForm.screenshot = 'https://s.wordpress.com/mshots/v1/' + encodeURIComponent(href) + '?w=1280';
    showToast('已生成截图地址,保存后详情页生效');
  } catch {
    showToast('网址格式不正确');
  }
}

// 粘贴剪贴板截图并上传:适合有访问验证的网站 —— 自己浏览器里通过验证后截图,粘贴即得真实截图
const pastingShot = ref(false);
async function pasteShot() {
  if (pastingShot.value) return;
  pastingShot.value = true;
  try {
    const items = await navigator.clipboard.read();
    let uploaded = false;
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (!type) continue;
      const blob = await item.getType(type);
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('读取图片失败'));
        fr.readAsDataURL(blob);
      });
      const r = await api.uploadScreenshot(dataUrl);
      siteForm.screenshot = r.url;
      uploaded = true;
      showToast('截图已上传,保存后详情页生效');
      break;
    }
    if (!uploaded) showToast('剪贴板中没有图片');
  } catch (e) {
    showToast(e.message || '读取剪贴板失败,请使用系统截图工具后重试');
  } finally {
    pastingShot.value = false;
  }
}

/* ===== 右侧实时预览(首页卡片 + 详情页) ===== */
// 打字防抖 300ms;打开弹窗时 syncSitePreview() 立即同步
const sitePreview = ref(null);
let sitePreviewTimer;
let sitePreviewSeq = 0;
const pvShotOk = ref(true);
function mShotsUrl(raw) {
  try {
    const href = new URL(/^(https?:\/\/)/i.test(raw) ? raw : `https://${raw}`).href;
    return 'https://s.wordpress.com/mshots/v1/' + encodeURIComponent(href) + '?w=1280';
  } catch {
    return '';
  }
}
function syncSitePreview() {
  clearTimeout(sitePreviewTimer);
  const url = siteForm.url.trim();
  pvShotOk.value = true;
  const base = siteForm._id ? store.sites.find((s) => s._id === siteForm._id) : null;
  sitePreview.value = {
    _id: siteForm._id || 'pv-' + ++sitePreviewSeq,
    name: siteForm.name,
    url: url || 'https://example.com',
    description: siteForm.description,
    icon: siteForm.icon,
    tags: tagsToArray(siteForm.tags),
    screenshot: siteForm.screenshot.trim() || (siteForm.needVerify || !url ? '' : mShotsUrl(url)),
    needVerify: siteForm.needVerify,
    category: siteFormCat.value,
    views: base?.views || 0,
    clicks: base?.clicks || 0,
    likes: base?.likes || 0,
    createdAt: base?.createdAt || null,
  };
}
watch(
  () => [siteForm.name, siteForm.url, siteForm.description, siteForm.icon, siteForm.tags, siteForm.screenshot, siteForm.needVerify, siteFormCat.value].join('\u0000'),
  () => {
    clearTimeout(sitePreviewTimer);
    sitePreviewTimer = setTimeout(syncSitePreview, 300);
  }
);
const pvCat = computed(() => store.categories.find((c) => c._id === siteFormCat.value));
const pvHost = computed(() => {
  try { return new URL(sitePreview.value?.url || '').hostname; } catch { return ''; }
});
const pvIconSrc = computed(() => sitePreview.value?.icon || (pvHost.value ? `https://${pvHost.value}/favicon.ico` : ''));
const pvIconOk = ref(null);
watch(pvIconSrc, () => (pvIconOk.value = null));

// 图标 URL 实时预览:留空时预览站点 favicon 兜底
const previewOk = ref(null);
const previewSrc = computed(() => {
  if (siteForm.icon.trim()) return siteForm.icon.trim();
  try { return new URL(siteForm.url).origin + '/favicon.ico'; } catch { return ''; }
});
watch([() => siteForm.icon, () => siteForm.url], () => (previewOk.value = null));

function openAddSite(catId) {
  Object.assign(siteForm, { _id: '', name: '', url: '', description: '', icon: '', tags: '', screenshot: '', needVerify: false });
  siteFormCat.value = catId || store.categories[0]?._id || '';
  syncSitePreview();
  siteModalOpen.value = true;
}
function openEditSite(site) {
  Object.assign(siteForm, {
    _id: site._id,
    name: site.name,
    url: site.url,
    description: site.description,
    icon: site.icon,
    tags: (site.tags || []).join(', '),
    screenshot: site.screenshot || '',
    needVerify: site.needVerify === true,
  });
  siteFormCat.value = site.category?._id || site.category;
  syncSitePreview();
  siteModalOpen.value = true;
}
const siteModalOpen = ref(false);

// 探测图片地址能否真正加载(用于校验自动获取到的图标,避免写入 404 地址)
function probeImage(src, timeout = 3500) {
  return new Promise((resolve) => {
    if (!src) return resolve(false);
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => done(false), timeout);
    function done(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = img.onerror = null;
      img.src = '';
      resolve(ok);
    }
    img.referrerPolicy = 'no-referrer'; // 绕过防盗链
    img.onload = () => done(img.naturalWidth > 0);
    img.onerror = () => done(false);
    img.src = src;
  });
}

// 接口给的图标可能是 404 或防盗链:逐个探测,挑一个真能显示的;都失败则留空(卡片显示首字母)
async function pickUsableIcon(rawIcon, pageUrl) {
  if (rawIcon && (await probeImage(rawIcon))) return rawIcon;
  let origin = '';
  let host = '';
  try {
    const u = new URL(/^https?:\/\//i.test(pageUrl || '') ? pageUrl : `https://${pageUrl || ''}`);
    origin = u.origin;
    host = u.hostname.replace(/^www\./, '');
  } catch { /* 网址非法时忽略 */ }
  const candidates = [
    origin && `${origin}/favicon.ico`,
    host && `https://favicon.im/${host}?larger=true`,
    host && `https://api.iowen.cn/favicon/${host}.png`,
    host && `https://icons.duckduckgo.com/ip3/${host}.ico`,
  ].filter((u) => u && u !== rawIcon);
  const uniq = [...new Set(candidates)];
  const hits = await Promise.all(uniq.map(async (u) => ((await probeImage(u)) ? u : '')));
  return hits.find(Boolean) || '';
}

async function fetchMeta() {
  if (!siteForm.url.trim()) return showToast('请先填写网址');
  fetching.value = true;
  try {
    const meta = await api.fetchMeta(siteForm.url);
    if (meta.title) siteForm.name = meta.title;
    if (meta.description) siteForm.description = meta.description;
    if (meta.challenge) {
      siteForm.needVerify = true; // 防护页:自动标记,提示手动填写
      siteForm.icon = '';
      showToast('该站点有访问验证,已标记「需自行查看」;名称与图标请手动填写');
      return;
    }
    // 图标做可用性校验,无效时换用更可靠的来源
    const icon = await pickUsableIcon(meta.icon, meta.url || siteForm.url);
    siteForm.icon = icon;
    if (meta.warning) {
      showToast(meta.warning);
    } else if (!icon) {
      showToast('名称与描述已获取;图标地址打不开,已留空(卡片显示首字母),可手动填写');
    } else if (meta.icon && icon !== meta.icon) {
      showToast('已自动获取网站信息;原图标地址无效,已换成可用的图标');
    } else {
      showToast('已自动获取网站信息');
    }
  } catch (e) {
    showToast(e.message);
  } finally {
    fetching.value = false;
  }
}

// 把 API 响应的站点补上分类对象,保持 store 结构一致
function withCategory(site) {
  const catObj = store.categories.find((c) => c._id === String(site.category));
  return { ...site, category: catObj || site.category };
}
function bumpSiteCount(catId, delta) {
  const c = store.categories.find((x) => x._id === String(catId));
  if (c) c.siteCount = Math.max(0, (c.siteCount || 0) + delta);
}

async function saveSite() {
  try {
    const payload = { ...siteForm, tags: tagsToArray(siteForm.tags), categoryId: siteFormCat.value };
    if (siteForm._id) {
      const updated = await api.updateSite(siteForm._id, payload);
      const i = store.sites.findIndex((s) => s._id === updated._id);
      if (i !== -1) {
        const oldCatId = String(store.sites[i].category?._id || store.sites[i].category);
        const newCatId = String(updated.category);
        store.sites[i] = withCategory(updated);
        if (oldCatId !== newCatId) {
          bumpSiteCount(oldCatId, -1);
          bumpSiteCount(newCatId, 1);
        }
      }
      // 热门区同步
      const t = store.topSites.find((x) => x._id === updated._id);
      if (t) Object.assign(t, withCategory(updated));
    } else {
      const created = await api.createSite(payload);
      store.sites.push(withCategory(created));
      bumpSiteCount(siteFormCat.value, 1);
      pushLog({ kind: 'site', label: created.name || siteForm.name, detail: created.url || siteForm.url, ids: [created._id] });
    }
    siteModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.message);
  }
}

async function removeSite(site) {
  if (!(await confirmRef.value.confirm({
    title: '删除网站',
    message: `确定删除「${site.name}」(${site.url})?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteSite(site._id);
    store.sites = store.sites.filter((s) => s._id !== site._id);
    store.topSites = store.topSites.filter((t) => t._id !== site._id);
    bumpSiteCount(site.category?._id || site.category, -1);
    showToast('已删除');
  } catch (e) {
    showToast(e.message);
  }
}

/* ===== 分类 CRUD ===== */
const catModalOpen = ref(false);
const catForm = reactive({ _id: '', name: '', icon: '📁', description: '' });

function openAddCat() {
  Object.assign(catForm, { _id: '', name: '', icon: '📁', description: '' });
  catModalOpen.value = true;
}
function openEditCat(cat) {
  Object.assign(catForm, { _id: cat._id, name: cat.name, icon: cat.icon, description: cat.description });
  catModalOpen.value = true;
}
async function saveCat() {
  try {
    if (catForm._id) {
      const updated = await api.updateCategory(catForm._id, catForm);
      const c = store.categories.find((x) => x._id === updated._id);
      if (c) Object.assign(c, updated);
    } else {
      const created = await api.createCategory(catForm);
      store.categories.push({ ...created, siteCount: 0 });
      store.categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      pushLog({ kind: 'cat', label: created.name, detail: `${created.icon || '📂'} 新建分类`, catIds: [created._id] });
    }
    catModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.message);
  }
}
async function removeCat(cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除分类',
    message: `删除分类「${cat.name}」将同时删除其下 ${cat.siteCount} 个网站,该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteCategory(cat._id);
    store.categories = store.categories.filter((c) => c._id !== cat._id);
    store.sites = store.sites.filter((s) => (s.category?._id || s.category) !== cat._id);
    if (filterCat.value === cat._id) filterCat.value = '';
    showToast('已删除');
  } catch (e) {
    showToast(e.message);
  }
}

/* ===== 广告管理 ===== */
const adminAds = ref([]);
const adsLoaded = ref(false);
// 广告按页面分组:主页(banner/inline/sidebar/footer)与详情页(detail/detailL/detailR)
const adGroup = ref('home');
const DETAIL_POS = new Set(['detail', 'detailL', 'detailR']);
const isDetailPos = (pos) => DETAIL_POS.has(pos);
const filteredAds = computed(() => adminAds.value.filter((a) => isDetailPos(a.position) === (adGroup.value === 'detail')));
const homeAdCount = computed(() => adminAds.value.filter((a) => !isDetailPos(a.position)).length);
const detailAdCount = computed(() => adminAds.value.filter((a) => isDetailPos(a.position)).length);
async function loadAds() {
  try {
    adminAds.value = await api.ads(true);
  } catch (e) {
    showToast(e.message);
  }
}
watch(tab, (t) => {
  if (t === 'ads' && !adsLoaded.value) {
    adsLoaded.value = true;
    loadAds();
  }
});

// 同步首页公开广告数据(store.ads 只含已上线项)
async function refreshStoreAds() {
  try {
    store.ads = await api.ads();
  } catch { /* 静默 */ }
}

const POS_LABEL = { banner: '首页横幅', inline: '分类之间', sidebar: '侧栏', footer: '页脚上方', detail: '详情页', detailL: '详情页左侧', detailR: '详情页右侧' };
const TYPE_LABEL = { image: '图片', text: '文字卡片', html: '代码', card: '模拟卡片' };
// inline 广告在列表里显示它挂在哪个分类之后;模拟卡片则显示混入哪个分类网格
function posLabel(a) {
  if (a.position !== 'inline') return POS_LABEL[a.position];
  const c = store.categories.find((x) => x._id === (a.afterCategory || ''));
  const name = c ? c.name : '首个分类';
  return a.type === 'card' ? `模拟卡片 · ${name}网格内` : `分类之间 · ${name}后`;
}
const posOptions = [
  { value: 'banner', label: '⭐ 首页横幅(搜索框下方)' },
  { value: 'inline', label: '📋 分类区块之间' },
  { value: 'sidebar', label: '🖥️ 侧边栏' },
  { value: 'footer', label: '⬇️ 页脚上方' },
  { value: 'detail', label: '📄 详情页(同分类推荐上方)' },
  { value: 'detailL', label: '⬅️ 详情页左侧(宽屏显示)' },
  { value: 'detailR', label: '➡️ 详情页右侧(宽屏显示)' },
];
const typeOptions = [
  { value: 'image', label: '图片 Banner' },
  { value: 'text', label: '文字/链接卡片' },
  { value: 'card', label: '模拟卡片(混入网站网格)' },
  { value: 'html', label: '自定义 HTML/JS' },
];

// 拖拽过程中被卸载(切 tab / 关闭面板)时清理监听,避免指针状态残留
onBeforeUnmount(() => resetDrag());

const adModalOpen = ref(false);
const adForm = reactive({
  _id: '', name: '', type: 'image', position: 'banner', afterCategory: '',
  title: '', description: '', imageUrl: '', linkUrl: '', html: '', enabled: true, closable: false, heat: 0, imageOnly: false,
});
// inline 广告:未指定分类时默认插到第一个分类之后
function normalizeInlineCat() {
  if (adForm.position === 'inline' && !adForm.afterCategory) {
    adForm.afterCategory = store.categories[0]?._id || '';
  }
}
watch(() => adForm.position, () => normalizeInlineCat());
// 模拟卡片必须挂到某个分类网格中,切换类型时自动落到「分类区块之间」
watch(() => adForm.type, (t) => {
  if (t === 'card' && adForm.position !== 'inline') adForm.position = 'inline';
});
// 图片 URL 实时预览
const adImgOk = ref(null);
watch(() => adForm.imageUrl, () => (adImgOk.value = null));

/* ===== 右侧实时效果图 ===== */
// 打字防抖快照:停止输入 350ms 后才刷新预览,避免 HTML 广告每敲一个字符就重新执行脚本;
// _id 序号递增,使图片加载失败状态随新内容自动重置。
// 打开弹窗加载广告时走 syncPreview() 同步刷新,防止预览短暂显示上一条广告的数据。
const previewSeq = ref(0);
const previewAd = ref(null);
let previewTimer;
function syncPreview() {
  clearTimeout(previewTimer);
  previewAd.value = { ...adForm, _id: 'preview-' + ++previewSeq.value, clicks: 0, enabled: true };
}
watch(
  () => [adForm.type, adForm.position, adForm.title, adForm.description, adForm.imageUrl, adForm.linkUrl, adForm.html, adForm.closable, adForm.heat, adForm.afterCategory, adForm.imageOnly].join('\u0000'),
  () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(syncPreview, 350);
  }
);
// 必填内容未填时显示占位提示
const previewEmpty = computed(() => {
  if (adForm.type === 'image') return !adForm.imageUrl.trim();
  if (adForm.type === 'card') return adForm.imageOnly ? !adForm.imageUrl.trim() : !adForm.title.trim();
  if (adForm.type === 'text') return !adForm.title.trim();
  return !adForm.html.trim();
});

/* 预览按首页真实宽度渲染,再整体缩放适配面板列宽:屏幕越宽越接近真实大小 */
const stageWrap = ref(null);
const previewScale = ref(1);
const previewRealW = computed(() => (adForm.position === 'sidebar' ? 190 : adForm.type === 'card' ? 260 : 1024)); // 首页各槽位真实宽度
function fitPreview() {
  const el = stageWrap.value;
  if (!el) return;
  const avail = el.clientWidth - 24; // 扣除舞台内边距
  previewScale.value = Math.min(1, Math.max(0.2, avail / previewRealW.value));
}
let stageRO = null;
watch(adModalOpen, async (open) => {
  if (!open) {
    stageRO?.disconnect();
    stageRO = null;
    return;
  }
  await nextTick();
  fitPreview();
  stageRO = new ResizeObserver(fitPreview);
  if (stageWrap.value) stageRO.observe(stageWrap.value);
});
watch(() => adForm.position, () => nextTick(fitPreview));
onBeforeUnmount(() => stageRO?.disconnect());

function openAddAd() {
  Object.assign(adForm, {
    _id: '', name: '', type: 'image', position: adGroup.value === 'detail' ? 'detail' : 'banner', afterCategory: '',
    title: '', description: '', imageUrl: '', linkUrl: '', html: '', enabled: true, closable: false, heat: 0, imageOnly: false,
  });
  normalizeInlineCat();
  syncPreview();
  adModalOpen.value = true;
}
function openEditAd(ad) {
  Object.assign(adForm, {
    _id: ad._id, name: ad.name, type: ad.type, position: ad.position,
    afterCategory: ad.afterCategory || '',
    title: ad.title || '', description: ad.description || '',
    imageUrl: ad.imageUrl || '', linkUrl: ad.linkUrl || '', html: ad.html || '',
    enabled: ad.enabled !== false, closable: ad.closable === true, heat: ad.heat || 0, imageOnly: ad.imageOnly === true,
  });
  normalizeInlineCat();
  syncPreview();
  adModalOpen.value = true;
}

function adValidate() {
  if (!adForm.name.trim()) return '请填写广告名称';
  if (adForm.type === 'image' && !adForm.imageUrl.trim()) return '图片 Banner 需要填写图片 URL';
  if (adForm.type === 'text' && !adForm.title.trim()) return '文字卡片需要填写标题';
  if (adForm.type === 'card' && adForm.imageOnly && !adForm.imageUrl.trim()) return '纯图片卡片需要填写图片 URL';
  if (adForm.type === 'card' && !adForm.imageOnly && !adForm.title.trim()) return '模拟卡片需要填写卡片名称';
  if (adForm.type === 'html' && !adForm.html.trim()) return '请填写广告代码';
  return '';
}

async function saveAd() {
  const err = adValidate();
  if (err) return showToast(err);
  try {
    if (adForm._id) {
      const updated = await api.updateAd(adForm._id, adForm);
      const i = adminAds.value.findIndex((a) => a._id === updated._id);
      if (i !== -1) adminAds.value[i] = updated;
    } else {
      const created = await api.createAd(adForm);
      adminAds.value.push(created);
      pushLog({
        kind: 'ad',
        label: created.name,
        detail: `${POS_LABEL[created.position] || ''} · ${TYPE_LABEL[created.type] || ''}`,
        ids: [created._id],
      });
    }
    adModalOpen.value = false;
    adGroup.value = isDetailPos(adForm.position) ? 'detail' : 'home';
    showToast('已保存');
    await refreshStoreAds();
  } catch (e) {
    showToast(e.message);
  }
}

// 上线/停用切换
async function toggleAd(ad) {
  try {
    const updated = await api.updateAd(ad._id, { enabled: !ad.enabled });
    const i = adminAds.value.findIndex((a) => a._id === ad._id);
    if (i !== -1) adminAds.value[i] = updated;
    await refreshStoreAds();
  } catch (e) {
    showToast(e.message);
  }
}

async function removeAd(ad) {
  if (!(await confirmRef.value.confirm({
    title: '删除广告',
    message: `确定删除广告「${ad.name}」?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteAd(ad._id);
    adminAds.value = adminAds.value.filter((a) => a._id !== ad._id);
    showToast('已删除');
    await refreshStoreAds();
  } catch (e) {
    showToast(e.message);
  }
}

/* ===== 书签导入:先在本地解析预览,二次确认后才写入数据库 ===== */
const importing = ref(false);
const importResult = ref('');
const importHtml = ref('');        // 已选文件的原文,确认时才提交
const importFileName = ref('');
const importPreview = ref(null);   // { groups, totalSites, totalNew, totalDup }
const IMPORT_MAX_CATEGORIES = 60;  // 与后端保持一致
const IMPORT_MAX_PER_CATEGORY = 120;

// 本地解析 Netscape 书签 HTML:每个链接取最近一级 <H3> 文件夹作为分类名
function parseBookmarksHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const groups = new Map();
  doc.querySelectorAll('a[href]').forEach((a) => {
    const url = (a.getAttribute('href') || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    const name = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return;
    let folder = '导入书签';
    // 取最近一级 <DL> 之前的 <H3> 作为分类名(浏览器解析时 H3 可能在 <DT> 内)
    let node = a.closest('dl')?.previousElementSibling;
    let h3 = null;
    while (node && !h3) {
      h3 = node.tagName === 'H3' ? node : node.querySelector?.('h3');
      if (!h3) node = node.previousElementSibling;
    }
    if (h3) folder = (h3.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) || '导入书签';
    if (!groups.has(folder)) {
      if (groups.size >= IMPORT_MAX_CATEGORIES) return;
      groups.set(folder, []);
    }
    const list = groups.get(folder);
    if (list.length >= IMPORT_MAX_PER_CATEGORY) return;
    if (!list.some((s) => s.url === url)) list.push({ name, url: url.slice(0, 500) });
  });
  return [...groups.entries()].map(([name, sites]) => ({ name, sites }));
}

// 生成预览:标注每个分类是新建还是已存在、每条书签是否重复
function buildImportPreview(html) {
  const groups = parseBookmarksHtml(html);
  if (!groups.length) return null;
  const existUrls = new Set(store.sites.map((s) => s.url));
  const existCats = new Set(store.categories.map((c) => c.name));
  const seen = new Set();
  let totalSites = 0;
  let totalNew = 0;
  let totalDup = 0;
  const out = groups.map(({ name, sites }) => {
    const items = sites.map((s) => {
      const dup = existUrls.has(s.url) || seen.has(s.url);
      seen.add(s.url);
      return { ...s, dup, checked: true };
    });
    const newCount = items.filter((s) => !s.dup).length;
    const dupCount = items.length - newCount;
    totalSites += items.length;
    totalNew += newCount;
    totalDup += dupCount;
    return { name, isNew: !existCats.has(name), sites: items, newCount, dupCount, checked: true };
  });
  return { groups: out, totalSites, totalNew, totalDup };
}

/* ===== 勾选:只导入选中的分类/网站 ===== */
const selectedGroups = computed(() => {
  if (!importPreview.value) return [];
  return importPreview.value.groups
    .map((g) => ({ name: g.name, sites: g.sites.filter((s) => s.checked) }))
    .filter((g) => g.sites.length);
});
const selectedCount = computed(() =>
  selectedGroups.value.reduce((n, g) => n + g.sites.length, 0)
);
function toggleGroup(g) {
  g.sites.forEach((s) => (s.checked = g.checked));
}
function syncGroup(g) {
  g.checked = g.sites.every((s) => s.checked);
}
function selectAllGroups(flag) {
  if (!importPreview.value) return;
  importPreview.value.groups.forEach((g) => {
    g.checked = flag;
    g.sites.forEach((s) => (s.checked = flag));
  });
}

/* ===== 重复条目:勾选后可单独删除库里已存在的那条 ===== */
const deletingDupUrl = ref('');

// 删除后只重算「重复」标记,保留用户的勾选状态
function recomputeDupFlags() {
  if (!importPreview.value) return;
  const existUrls = new Set(store.sites.map((x) => x.url));
  const seen = new Set();
  let totalNew = 0;
  let totalDup = 0;
  importPreview.value.groups.forEach((g) => {
    g.sites.forEach((s) => {
      s.dup = existUrls.has(s.url) || seen.has(s.url);
      seen.add(s.url);
    });
    g.newCount = g.sites.filter((s) => !s.dup).length;
    g.dupCount = g.sites.length - g.newCount;
    totalNew += g.newCount;
    totalDup += g.dupCount;
  });
  importPreview.value.totalNew = totalNew;
  importPreview.value.totalDup = totalDup;
}

async function deleteDupSite(g, s) {
  if (deletingDupUrl.value || clearingCat.value || importing.value) return;
  const target = store.sites.find((x) => x.url === s.url);
  if (!target) return showToast('数据库里没有这条记录');
  const ok = await confirmRef.value.confirm({
    title: '删除重复网站',
    message: `将删除数据库里已存在的「${target.name}」(${target.url}),删除后即可用导入的这条替换。确定吗?`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  deletingDupUrl.value = s.url;
  try {
    await api.deleteSite(target._id);
    await loadData(true);
    recomputeDupFlags();
    showToast('已删除库中旧记录,可以导入这条了');
  } catch (e) {
    showToast(e.message);
  } finally {
    deletingDupUrl.value = '';
  }
}

// 按勾选结果重新拼一份 Netscape 书签 HTML,交给后端按原规则解析入库
function buildBookmarksHtml(groups) {
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let out = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n'
    + '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n'
    + '<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n';
  for (const g of groups) {
    out += `  <DT><H3>${esc(g.name)}</H3>\n  <DL><p>\n`;
    for (const s of g.sites) out += `    <DT><A HREF="${esc(s.url)}">${esc(s.name)}</A>\n`;
    out += '  </DL><p>\n';
  }
  return out + '</DL><p>\n';
}

function onPickFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const html = String(reader.result || '');
    importResult.value = '';
    importFileName.value = file.name;
    importHtml.value = html;
    const preview = buildImportPreview(html);
    importPreview.value = preview;
    if (!preview) {
      showToast('没有解析到可导入的书签(需为浏览器导出的 HTML)');
      return;
    }
    showToast(`已解析 ${preview.groups.length} 个分类 / ${preview.totalSites} 条书签,确认后才会保存`);
  };
  reader.onerror = () => showToast('文件读取失败');
  reader.readAsText(file);
}

// 二次确认后才真正写库;只提交勾选中的分类/网站
async function confirmImport() {
  if (!importHtml.value || importing.value || clearingCat.value) return;
  const allChecked = !!importPreview.value && selectedCount.value === importPreview.value.totalSites;
  if (!allChecked && !selectedCount.value) return showToast('请先勾选要导入的分类或网站');
  // 全选时直接提交原文;否则按勾选结果重新生成书签 HTML
  const payloadHtml = allChecked ? importHtml.value : buildBookmarksHtml(selectedGroups.value);
  importing.value = true;
  try {
    const fileName = importFileName.value || '书签导入';
    const beforeSites = new Set(store.sites.map((s) => s._id));
    const beforeCats = new Set(store.categories.map((c) => c._id));
    const r = await api.importBookmarks(payloadHtml);
    importResult.value = r.message;
    importPreview.value = null;
    importHtml.value = '';
    importFileName.value = '';
    showToast('导入完成');
    await loadData(true); // 静默刷新,不闪 loading
    // 对比出本次新增的站点/分类,写进添加记录,方便整批回撤
    pushLog({
      kind: 'import',
      label: fileName,
      detail: r.message || `新增 ${r.addedCategories || 0} 个分类 / ${r.addedSites || 0} 个网站`,
      ids: store.sites.filter((s) => !beforeSites.has(s._id)).map((s) => s._id),
      catIds: store.categories.filter((c) => !beforeCats.has(c._id)).map((c) => c._id),
    });
  } catch (err) {
    showToast(err.message);
  } finally {
    importing.value = false;
  }
}

function cancelImport() {
  importPreview.value = null;
  importHtml.value = '';
  importFileName.value = '';
}

/* 导入预览:分类已存在时,可一键清空该分类(标签)下已有的网站,方便重新导入 */
const clearingCat = ref('');
// 删除进度(逐条删除站点时实时更新,便于在按钮上显示 x/y)
const clearProgress = reactive({ done: 0, total: 0 });
const clearPct = computed(() =>
  clearProgress.total ? Math.round((clearProgress.done / clearProgress.total) * 100) : 0
);

// 点击分类行展开/收起该分类下的书签明细
const expandedCats = ref([]);
function isExpanded(name) {
  return expandedCats.value.includes(name);
}
function toggleExpand(name) {
  const i = expandedCats.value.indexOf(name);
  if (i >= 0) expandedCats.value.splice(i, 1);
  else expandedCats.value.push(name);
}

function catOfName(name) {
  return store.categories.find((c) => c.name === name);
}
function catSiteCount(name) {
  const cat = catOfName(name);
  if (!cat) return 0;
  return store.sites.filter((s) => (s.category?._id || s.category) === cat._id).length;
}

// 预览里「数据库已存在的分类」下的现有网站
const dupCatSites = computed(() => {
  if (!importPreview.value) return [];
  const names = new Set(importPreview.value.groups.filter((g) => !g.isNew).map((g) => g.name));
  if (!names.size) return [];
  const catIds = new Set(
    store.categories.filter((c) => names.has(c.name)).map((c) => c._id)
  );
  return store.sites.filter((s) => catIds.has(String(s.category?._id || s.category)));
});

/**
 * 批量删除网站;删完后若相关分类已经空了,自动把这个空分类一起删掉
 * (分类名与导入的文件夹同名时,导入会重新创建它)
 */
async function removeSiteList(list, catIds = []) {
  clearProgress.total = list.length;
  clearProgress.done = 0;
  let failed = 0;
  for (const s of list) {
    try {
      await api.deleteSite(s._id);
    } catch {
      failed++;
    }
    clearProgress.done++;
  }
  await loadData(true);
  let removedCats = 0;
  for (const id of catIds) {
    const stillHas = store.sites.some((s) => String(s.category?._id || s.category) === String(id));
    if (stillHas) continue;
    try {
      await api.deleteCategory(id);
      removedCats++;
    } catch {
      /* 已被别处删除或删除失败,忽略 */
    }
  }
  if (removedCats) await loadData(true);
  if (importHtml.value) importPreview.value = buildImportPreview(importHtml.value);
  return { failed, removedCats };
}

// 单个分类:清空该标签下的网站;清空后分类为空则自动删除该空分类
async function clearCategorySites(g) {
  if (clearingCat.value) return;
  const cat = catOfName(g.name);
  if (!cat) return showToast('数据库里没有该分类');
  const list = store.sites.filter((s) => (s.category?._id || s.category) === cat._id);
  if (!list.length) return showToast('该分类下没有网站');
  const ok = await confirmRef.value.confirm({
    title: '清空该分类的网站',
    message: `将删除分类「${cat.name}」下已有的 ${list.length} 个网站;清空后该分类为空,会自动删除这个空分类,随后即可把新书签重新导入。确定吗?`,
    confirmText: '删除',
    danger: true,
  });
  if (!ok) return;
  clearingCat.value = g.name;
  try {
    const { failed, removedCats } = await removeSiteList(list, [cat._id]);
    const tail = removedCats ? ',并删除空分类' : '';
    showToast(failed ? `已删除 ${list.length - failed} 个,${failed} 个失败${tail}` : `已清空「${cat.name}」下 ${list.length} 个网站${tail}`);
  } finally {
    clearingCat.value = '';
  }
}

// 批量:清空所有「已存在分类」下的网站,空掉的分类一并删除
async function clearAllDupCatSites() {
  if (clearingCat.value) return;
  const list = dupCatSites.value;
  if (!list.length) return;
  const catIds = [...new Set(list.map((s) => String(s.category?._id || s.category)))];
  const ok = await confirmRef.value.confirm({
    title: '一键清空重复分类的网站',
    message: `将删除数据库中这些已存在分类下的 ${list.length} 个网站;清空后为空的分类会自动删除,随后即可重新导入。确定吗?`,
    confirmText: '全部删除',
    danger: true,
  });
  if (!ok) return;
  clearingCat.value = '__all__';
  try {
    const { failed, removedCats } = await removeSiteList(list, catIds);
    const tail = removedCats ? `,并删除 ${removedCats} 个空分类` : '';
    showToast(failed ? `已删除 ${list.length - failed} 个,${failed} 个失败${tail}` : `已清空 ${list.length} 个网站${tail}`);
  } finally {
    clearingCat.value = '';
  }
}

/* ===== 添加记录与回撤 ===== */
const undoingId = ref('');
const LOG_ICON = { site: '🌐', cat: '📂', ad: '📢', import: '📥' };
const LOG_KIND = { site: '网站', cat: '分类', ad: '广告', import: '书签导入' };

function fmtTs(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function undoLog(rec) {
  if (rec.undone || undoingId.value) return;
  const what = rec.kind === 'import'
    ? `本次导入新增的 ${rec.ids.length} 个网站${rec.catIds.length ? `、${rec.catIds.length} 个分类` : ''}`
    : `「${rec.label}」`;
  const ok = await confirmRef.value.confirm({
    title: '回撤本次添加',
    message: `将删除${what},确定回撤吗?`,
    confirmText: '回撤',
    danger: true,
  });
  if (!ok) return;
  undoingId.value = rec.id;
  let failed = 0;
  const run = async (fn) => {
    try { await fn(); } catch { failed++; }
  };
  try {
    if (rec.kind === 'site') {
      for (const id of rec.ids) await run(() => api.deleteSite(id));
    } else if (rec.kind === 'ad') {
      for (const id of rec.ids) await run(() => api.deleteAd(id));
    } else if (rec.kind === 'cat') {
      for (const id of rec.catIds) await run(() => api.deleteCategory(id));
    } else if (rec.kind === 'import') {
      for (const id of rec.ids) await run(() => api.deleteSite(id));
      // 回撤后分类里若已有别人手动加的网站,就保留该分类,避免误删
      for (const id of rec.catIds) {
        const hasOther = store.sites.some(
          (s) => (s.category?._id || s.category) === id && !rec.ids.includes(s._id)
        );
        if (!hasOther) await run(() => api.deleteCategory(id));
      }
    }
    markUndone(rec.id);
    showToast(failed ? `已回撤(${failed} 项可能已被手动删除)` : '已回撤');
    await loadData(true);
  } finally {
    undoingId.value = '';
  }
}

async function onClearLog() {
  if (!(await confirmRef.value.confirm({
    title: '清空记录',
    message: '清空后这些添加记录将无法再回撤,确定清空吗?',
    confirmText: '清空',
    danger: true,
  }))) return;
  clearLog();
  showToast('记录已清空');
}

/* ===== 账号 ===== */
const pwd = reactive({ oldPassword: '', newPassword: '', confirm: '' });
async function changePassword() {
  if (pwd.newPassword !== pwd.confirm) return showToast('两次输入的新密码不一致');
  try {
    await api.changePassword(pwd.oldPassword, pwd.newPassword);
    showToast('密码修改成功');
    pwd.oldPassword = pwd.newPassword = pwd.confirm = '';
  } catch (e) {
    showToast(e.message);
  }
}
async function doLogout() {
  await logout();
  props.page ? navigate('/') : emit('close');
}

defineExpose({ openAddSite });
</script>

<template>
  <div :class="page ? 'page-wrap' : 'overlay'" @click.self="onBackdrop">
    <div class="drawer" :class="{ page }">
      <div class="head">
        <h3>管理面板</h3>
        <button class="btn icon" title="返回首页" @click="emit('close')">✕</button>
      </div>

      <div class="tabs">
        <button v-for="t in [['sites','网站'],['cats','分类'],['ads','广告'],['import','导入'],['log','记录'],['account','账号']]" :key="t[0]"
          class="tab" :class="{ active: tab === t[0] }" @click="tab = t[0]">{{ t[1] }}</button>
      </div>

      <!-- 网站 -->
      <div v-if="tab === 'sites'" class="pane">
        <div class="pane-head bar-head">
          <SelectMenu v-model="filterCat" class="slim" :options="filterOptions" placeholder="全部分类" />
          <span class="hint bar-hint" title="同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新">
            同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新
          </span>
          <button class="btn primary bar-add" @click="openAddSite()">＋ 添加网站</button>
        </div>
        <div class="pane-body">
          <template v-for="group in groupedSites" :key="group.catId">
            <div class="group-title">
              <span>{{ group.cat.icon }} {{ group.cat.name }}</span>
              <span class="gc">{{ group.sites.length }}</span>
            </div>
            <div class="list">
              <div v-for="s in group.sites" :key="s._id" class="item site-item"
                data-drag-kind="site" :data-drag-id="s._id"
                :class="{ dragging: draggingId === s._id }"
                @pointerdown="onRowPointerDown($event, 'site', s)"
              >
                <span class="drag-handle" title="拖拽排序(同分类内)">⋮⋮</span>
                <span class="mini-thumb">
                  <img v-if="iconOf(s)" :src="iconOf(s)" alt="" loading="lazy" draggable="false"
                    @load="iconState[s._id] = true" @error="iconState[s._id] = false" />
                  <span class="fb" v-if="iconState[s._id] !== true">{{ (s.name || '?').charAt(0).toUpperCase() }}</span>
                </span>
                <div class="meta">
                  <b>{{ s.name }}</b>
                  <span class="url">{{ s.url.replace(/^https?:\/\//, '') }}</span>
                </div>
                <div class="ops">
                  <button class="btn small" @click="openEditSite(s)">编辑</button>
                  <button class="btn small danger" @click="removeSite(s)">删除</button>
                </div>
              </div>
              <div v-if="!group.sites.length" class="empty">该分类下暂无网站</div>
            </div>
          </template>
          <div v-if="!store.categories.length" class="empty">还没有分类,先到「分类」标签创建</div>
          <div v-else-if="!groupedSites.length" class="empty">
            {{ store.keyword.trim() ? `没有匹配「${store.keyword.trim()}」的网站` : '暂无网站' }}
          </div>
        </div>
      </div>

      <!-- 分类 -->
      <div v-if="tab === 'cats'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint" title="拖拽 ⋮⋮ 可调整分类顺序,首页侧栏同步更新">
            拖拽 ⋮⋮ 可调整分类顺序,首页侧栏同步更新
          </span>
          <button class="btn primary bar-add" @click="openAddCat()">＋ 添加分类</button>
        </div>
        <div class="pane-body">
          <div class="list">
            <div v-for="c in store.categories" :key="c._id" class="item cat-item"
              data-drag-kind="cat" :data-drag-id="c._id"
              :class="{ dragging: draggingId === c._id }"
              @pointerdown="onRowPointerDown($event, 'cat', c)"
            >
              <span class="drag-handle" title="拖拽排序">⋮⋮</span>
              <span class="cat-badge">{{ c.icon }}</span>
              <div class="meta">
                <b>{{ c.name }}</b>
                <span class="url">{{ c.description || '—' }}</span>
              </div>
              <span class="cnt-badge">{{ c.siteCount }} 个网站</span>
              <div class="ops">
                <button class="btn small" @click="openEditCat(c)">编辑</button>
                <button class="btn small danger" @click="removeCat(c)">删除</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 广告 -->
      <div v-if="tab === 'ads'" class="pane">
        <div class="pane-head ad-head">
          <div class="sub-tabs">
            <button class="sub-tab" :class="{ active: adGroup === 'home' }" @click="adGroup = 'home'">
              主页 <span class="cnt">{{ homeAdCount }}</span>
            </button>
            <button class="sub-tab" :class="{ active: adGroup === 'detail' }" @click="adGroup = 'detail'">
              详情页 <span class="cnt">{{ detailAdCount }}</span>
            </button>
          </div>
          <span class="hint ad-head-hint" title="拖拽 ⋮⋮ 调整顺序;「分类之间」的广告显示在所选分类区块之后">
            拖拽 ⋮⋮ 调整顺序;「分类之间」的广告显示在所选分类区块之后
          </span>
          <button class="btn primary ad-head-add" @click="openAddAd()">＋ 添加广告</button>
        </div>
        <div class="pane-body">
          <div class="list">
            <div v-for="a in filteredAds" :key="a._id" class="item ad-row"
              data-drag-kind="ad" :data-drag-id="a._id"
              :class="{ dragging: draggingId === a._id }"
              @pointerdown="onRowPointerDown($event, 'ad', a)"
            >
              <span class="drag-handle" title="拖拽排序">⋮⋮</span>
              <div class="meta">
                <b>{{ a.name }}</b>
                <span class="url">{{ posLabel(a) }} · {{ TYPE_LABEL[a.type] }} · {{ a.clicks || 0 }} 次点击</span>
              </div>
              <button class="btn small" :class="{ 'toggle-on': a.enabled, 'toggle-off': !a.enabled }" @click="toggleAd(a)">
                {{ a.enabled ? '已上线' : '已停用' }}
              </button>
              <div class="ops">
                <button class="btn small" @click="openEditAd(a)">编辑</button>
                <button class="btn small danger" @click="removeAd(a)">删除</button>
              </div>
            </div>
            <div v-if="!filteredAds.length" class="empty">当前分组暂无广告,点击上方按钮创建</div>
          </div>
        </div>
      </div>

      <!-- 导入 -->
      <div v-if="tab === 'import'" class="pane">
        <div class="pane-head bar-head imp-head">
          <span class="hint bar-hint" :title="importPreview
            ? `${importFileName} · ${importPreview.groups.length} 个分类 · ${importPreview.totalSites} 条书签 · 可导入 ${importPreview.totalNew} 条${importPreview.totalDup ? ` · 重复跳过 ${importPreview.totalDup} 条` : ''}`
            : '从浏览器导出书签(书签管理器 → 导出书签 → HTML 文件)。选择文件后先解析出预览,确认无误再点击导入才会写入数据库;已存在的链接会自动跳过。'">
            <template v-if="importPreview">
              <b class="imp-file">{{ importFileName }}</b>
              · {{ importPreview.groups.length }} 个分类 · {{ importPreview.totalSites }} 条书签
              · <em class="imp-new">可导入 {{ importPreview.totalNew }} 条</em>
              · 已选 {{ selectedCount }} 条<template v-if="importPreview.totalDup"> · <em class="imp-dup">重复跳过 {{ importPreview.totalDup }} 条</em></template>
            </template>
            <template v-else>从浏览器导出书签(书签管理器 → 导出书签 → HTML 文件)。选择文件后先解析出预览,确认无误再点击导入才会写入数据库;已存在的链接会自动跳过。</template>
          </span>
          <label class="btn primary filebtn bar-add" :class="{ disabled: importing || !!clearingCat }">
            {{ importing ? '导入中…' : (importPreview ? '重新选择文件' : '选择书签 HTML 文件') }}
            <input type="file" accept=".html,.htm" hidden :disabled="importing" @change="onPickFile" />
          </label>
        </div>
        <div class="pane-body">
          <p v-if="importResult" class="ok">{{ importResult }}</p>

          <!-- 解析预览:确认前不会写库 -->
          <template v-if="importPreview">
            <div class="list">
              <template v-for="g in importPreview.groups" :key="g.name">
                <div class="item imp-row"
                  :class="{ busy: !!clearingCat, active: clearingCat === g.name, open: isExpanded(g.name) }"
                  title="点击展开查看该分类下的书签明细"
                  @click="toggleExpand(g.name)"
                >
                  <input
                    type="checkbox" class="imp-check" v-model="g.checked"
                    :indeterminate="g.sites.some((s) => s.checked) && !g.sites.every((s) => s.checked)"
                    :disabled="!!clearingCat" title="勾选/取消该分类"
                    @change="toggleGroup(g)" @click.stop
                  />
                  <span class="imp-caret">{{ isExpanded(g.name) ? '▾' : '▸' }}</span>
                  <span class="imp-ico">📂</span>
                  <div class="meta">
                    <b>{{ g.name }}</b>
                    <span class="url">
                      <em class="imp-new">{{ g.newCount }} 条可导入</em>
                      <em v-if="g.dupCount" class="imp-dup"> · {{ g.dupCount }} 条重复</em>
                    </span>
                  </div>
                  <span v-if="g.isNew" class="cnt-badge">新分类</span>
                  <template v-else>
                    <span class="cnt-badge">已有 {{ catSiteCount(g.name) }} 个</span>
                    <button
                      v-if="catSiteCount(g.name)"
                      class="btn small danger"
                      :disabled="!!clearingCat"
                      title="删除该分类下已有的网站;清空后为空则该空分类一并删除,方便重新导入"
                      @click.stop="clearCategorySites(g)"
                    >{{ clearingCat === g.name ? `删除中 ${clearProgress.done}/${clearProgress.total}` : '清空已有' }}</button>
                  </template>
                </div>
                <!-- 展开:该分类下的书签明细 -->
                <div v-if="isExpanded(g.name)" class="imp-sites">
                  <div v-for="(s, i) in g.sites" :key="s.url + i" class="imp-site" :class="{ dup: s.dup }">
                    <input
                      type="checkbox" class="imp-check" v-model="s.checked"
                      :disabled="!!clearingCat" @change="syncGroup(g)" @click.stop
                    />
                    <span class="imp-site-name">{{ s.name }}</span>
                    <span class="imp-site-url">{{ s.url }}</span>
                    <span v-if="s.dup" class="imp-dup">重复</span>
                    <button
                      v-if="s.dup && s.checked"
                      class="btn small danger imp-del"
                      :disabled="!!deletingDupUrl || !!clearingCat || importing"
                      title="删除数据库中已存在的这条网站,随后可导入本条"
                      @click.stop="deleteDupSite(g, s)"
                    >{{ deletingDupUrl === s.url ? '删除中…' : '删除' }}</button>
                  </div>
                </div>
              </template>
            </div>
            <div class="row imp-actions">
              <div v-if="clearingCat" class="imp-prog" :title="`删除中 ${clearProgress.done}/${clearProgress.total}`">
                <i :style="{ width: clearPct + '%' }" />
              </div>
              <button class="btn" :disabled="!!clearingCat" @click="selectAllGroups(true)">全选</button>
              <button class="btn" :disabled="!!clearingCat" @click="selectAllGroups(false)">全不选</button>
              <button class="btn primary" :disabled="importing || !!clearingCat || !selectedCount" @click="confirmImport">
                {{ importing ? '导入中…' : `确认导入 ${selectedCount} 条` }}
              </button>
              <button class="btn" :disabled="importing || !!clearingCat" @click="cancelImport">取消</button>
              <button
                v-if="dupCatSites.length"
                class="btn danger"
                :disabled="!!clearingCat"
                title="删除这些「已存在分类」下的全部网站;清空后为空的分类会自动删除,随后可重新导入"
                @click="clearAllDupCatSites"
              >{{ clearingCat === '__all__'
                ? `删除中 ${clearProgress.done}/${clearProgress.total}`
                : `一键清空重复分类网站(${dupCatSites.length})` }}</button>
            </div>
          </template>
        </div>
      </div>

      <!-- 记录 -->
      <div v-if="tab === 'log'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint" title="记录管理面板里的每次新增操作,可一键回撤(删除当次新增的数据)">
            记录每次新增(网站 / 分类 / 广告 / 书签导入),可一键回撤
          </span>
          <button class="btn bar-add" :disabled="!oplog.length" @click="onClearLog">清空记录</button>
        </div>
        <div class="pane-body">
          <div v-if="!oplog.length" class="empty">还没有添加记录</div>
          <div v-else class="list">
            <div v-for="r in oplog" :key="r.id" class="item log-row" :class="{ undone: r.undone }">
              <span class="log-ico">{{ LOG_ICON[r.kind] || '•' }}</span>
              <div class="meta">
                <b>{{ r.label }}</b>
                <span class="url">{{ LOG_KIND[r.kind] }} · {{ r.detail }} · {{ fmtTs(r.ts) }}</span>
              </div>
              <span v-if="r.undone" class="cnt-badge">已回撤</span>
              <button v-else class="btn small danger" :disabled="!!undoingId" @click="undoLog(r)">
                {{ undoingId === r.id ? '回撤中…' : '回撤' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 账号 -->
      <div v-if="tab === 'account'" class="pane">
        <div class="pane-head">
          <p class="tip">当前登录:{{ store.username }}</p>
        </div>
        <div class="pane-body">
          <div class="field"><label>旧密码</label><input v-model="pwd.oldPassword" type="password" class="input" autocomplete="current-password" name="navhub-old-pwd" /></div>
          <div class="field"><label>新密码(至少 6 位)</label><input v-model="pwd.newPassword" type="password" class="input" autocomplete="new-password" name="navhub-new-pwd" /></div>
          <div class="field"><label>确认新密码</label><input v-model="pwd.confirm" type="password" class="input" autocomplete="new-password" name="navhub-confirm-pwd" /></div>
          <div class="row">
            <button class="btn primary" @click="changePassword">修改密码</button>
            <button class="btn danger" @click="doLogout">退出登录</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 网站表单模态(左侧表单 + 右侧实时预览) -->
  <div v-if="siteModalOpen" class="overlay" @click.self="siteModalOpen = false">
    <div class="modal site-modal">
      <div class="site-form">
        <h3>{{ siteForm._id ? '编辑网站' : '添加网站' }}</h3>
        <div class="field">
          <label>网址</label>
          <div class="row">
            <input v-model="siteForm.url" class="input" placeholder="example.com" autocomplete="off" name="navhub-site-url" @keydown.enter="fetchMeta" />
            <button class="btn" :disabled="fetching" @click="fetchMeta">{{ fetching ? '获取中…' : '自动获取' }}</button>
          </div>
        </div>
        <div class="field"><label>名称</label><input v-model="siteForm.name" class="input" placeholder="网站名称" autocomplete="off" name="navhub-site-name" /></div>
        <div class="field"><label>描述</label><input v-model="siteForm.description" class="input" placeholder="一句话介绍(可选)" autocomplete="off" name="navhub-site-desc" /></div>
        <div class="field">
          <label>图标 URL(留空自动用站点 favicon)</label>
          <div class="row icon-row">
            <span class="icon-preview" :title="previewSrc || '未设置'">
              <img v-if="previewSrc" :key="previewSrc" :src="previewSrc" alt="" referrerpolicy="no-referrer"
                @load="previewOk = true" @error="previewOk = false" />
              <span v-if="!previewSrc || previewOk === false" class="ph">{{ previewSrc ? '🚫' : '🌐' }}</span>
            </span>
            <input v-model="siteForm.icon" class="input" placeholder="留空则自动使用站点 favicon" />
          </div>
        </div>
        <div class="field">
          <label>标签(回车添加,最多 8 个,参与搜索)</label>
          <TagInput v-model="siteForm.tags" placeholder="输入标签后回车,如: 问答" />
        </div>
        <div class="field">
          <label>网站截图 URL(留空则详情页自动生成;有验证的网站可自己截图后点「粘贴截图」)</label>
          <div class="row">
            <input v-model="siteForm.screenshot" class="input" placeholder="https://…/screenshot.png" />
            <button class="btn" :disabled="pastingShot" @click="pasteShot">{{ pastingShot ? '上传中…' : '粘贴截图' }}</button>
            <button class="btn" @click="autoShot">自动获取</button>
          </div>
        </div>
        <label class="nv-check">
          <input type="checkbox" v-model="siteForm.needVerify" />
          该站点有访问验证(详情页显示「需自行查看」,跳过延迟检测与自动截图)
        </label>
        <div class="field">
          <label>分类</label>
          <SelectMenu v-model="siteFormCat" :options="catOptions" placeholder="选择分类" />
        </div>
        <div class="actions">
          <button class="btn" @click="siteModalOpen = false">取消</button>
          <button class="btn primary" :disabled="!siteForm.name || !siteForm.url" @click="saveSite">保存</button>
        </div>
      </div>

      <div class="site-preview" v-if="sitePreview">
        <div class="pv-label">实时预览</div>
        <div class="pv-stage">
          <div class="pv-cap">首页卡片</div>
          <div class="pv-card-box">
            <SiteCard :site="sitePreview" />
          </div>
          <div class="pv-cap">详情页</div>
          <div class="pv-hero">
            <span class="pv-thumb">
              <img v-if="pvIconSrc" :src="pvIconSrc" alt="" referrerpolicy="no-referrer" @load="pvIconOk = true" @error="pvIconOk = false" />
              <span v-if="!pvIconSrc || pvIconOk === false" class="pv-fb">{{ (sitePreview.name || '?').charAt(0).toUpperCase() }}</span>
            </span>
            <div class="pv-info">
              <b>{{ sitePreview.name || '网站名称' }}</b>
              <i>{{ sitePreview.description || '暂无简介' }}</i>
              <div class="pv-meta">
                <span v-if="pvCat" class="pv-chip accent">{{ pvCat.icon }} {{ pvCat.name }}</span>
                <span
                  v-for="t in sitePreview.tags" :key="t" class="pv-chip"
                  :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
                >{{ t }}</span>
                <span class="pv-chip">🔗 {{ pvHost }}</span>
              </div>
            </div>
          </div>
          <div v-if="sitePreview.needVerify && !sitePreview.screenshot" class="pv-shot pv-noshot" style="text-align: center; padding: 14px 10px;">
            🔒 该站点有访问验证<br />详情页显示「需自行查看」引导卡片
          </div>
          <div v-else-if="sitePreview.screenshot && pvShotOk" class="pv-shot">
            <img :src="sitePreview.screenshot" alt="网站截图" @error="pvShotOk = false" />
          </div>
          <div v-else-if="!sitePreview.screenshot && !pvShotOk" class="pv-noshot">截图服务暂不可用,已隐藏</div>
        </div>
      </div>
    </div>
  </div>

  <!-- 分类表单模态 -->
  <div v-if="catModalOpen" class="overlay" @click.self="catModalOpen = false">
    <div class="modal">
      <h3>{{ catForm._id ? '编辑分类' : '添加分类' }}</h3>
      <div class="field">
        <label>图标(emoji)</label>
        <input v-model="catForm.icon" class="input" maxlength="8" placeholder="📁" />
      </div>
      <div class="field"><label>名称</label><input v-model="catForm.name" class="input" placeholder="分类名称" /></div>
      <div class="field"><label>描述(可选)</label><input v-model="catForm.description" class="input" /></div>
      <div class="actions">
        <button class="btn" @click="catModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!catForm.name" @click="saveCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 广告表单模态(左侧表单 + 右侧实时效果图) -->
  <div v-if="adModalOpen" class="overlay" @click.self="adModalOpen = false">
    <div class="modal ad-modal">
      <div class="ad-form">
        <h3>{{ adForm._id ? '编辑广告' : '添加广告' }}</h3>
        <div class="field"><label>名称(仅备注,不对外显示)</label><input v-model="adForm.name" class="input" placeholder="如:首页横幅-推广A" /></div>
        <div class="field"><label>显示位置</label><SelectMenu v-model="adForm.position" :options="posOptions" /></div>
        <div class="field" v-if="adForm.position === 'inline'">
          <label>{{ adForm.type === 'card' ? '插入到哪个分类的卡片网格中' : '插入在哪个分类之后' }}</label>
          <SelectMenu v-model="adForm.afterCategory" :options="catOptions" placeholder="选择分类" />
        </div>
        <div class="field"><label>内容类型</label><SelectMenu v-model="adForm.type" :options="typeOptions" /></div>

        <template v-if="adForm.type === 'image'">
          <div class="field">
            <label>图片 URL</label>
            <div class="row icon-row">
              <span class="icon-preview wide" :title="adForm.imageUrl || '未设置'">
                <img v-if="adForm.imageUrl" :key="adForm.imageUrl" :src="adForm.imageUrl" alt=""
                  @load="adImgOk = true" @error="adImgOk = false" />
                <span v-if="!adForm.imageUrl || adImgOk === false" class="ph">{{ adForm.imageUrl ? '🚫' : '🖼️' }}</span>
              </span>
              <input v-model="adForm.imageUrl" class="input" placeholder="https://…/banner.png" />
            </div>
          </div>
          <div class="field"><label>跳转链接(可选)</label><input v-model="adForm.linkUrl" class="input" placeholder="https://example.com" /></div>
        </template>

        <template v-else-if="adForm.type === 'text'">
          <div class="field"><label>标题</label><input v-model="adForm.title" class="input" maxlength="40" placeholder="广告标题" /></div>
          <div class="field"><label>描述(可选)</label><input v-model="adForm.description" class="input" maxlength="100" placeholder="一句话描述" /></div>
          <div class="field"><label>跳转链接(可选)</label><input v-model="adForm.linkUrl" class="input" placeholder="https://example.com" /></div>
        </template>

        <template v-else-if="adForm.type === 'card'">
          <label class="ad-enabled">
            <input type="checkbox" v-model="adForm.imageOnly" />
            纯图片显示(图片铺满卡片,不显示名称/描述/热度)
          </label>
          <div class="field">
            <label>{{ adForm.imageOnly ? '图片 URL' : '图标 URL(可选,留空显示名称首字)' }}</label>
            <div class="row icon-row">
              <span class="icon-preview wide" :title="adForm.imageUrl || '未设置'">
                <img v-if="adForm.imageUrl" :key="adForm.imageUrl" :src="adForm.imageUrl" alt=""
                  @load="adImgOk = true" @error="adImgOk = false" />
                <span v-if="!adForm.imageUrl || adImgOk === false" class="ph">{{ adForm.imageUrl ? '🚫' : '🖼️' }}</span>
              </span>
              <input v-model="adForm.imageUrl" class="input" :placeholder="adForm.imageOnly ? 'https://…/banner.png' : 'https://…/icon.png'" />
            </div>
          </div>
          <template v-if="!adForm.imageOnly">
            <div class="field"><label>卡片名称</label><input v-model="adForm.title" class="input" maxlength="40" placeholder="如:云监控" /></div>
            <div class="field"><label>描述(可选)</label><input v-model="adForm.description" class="input" maxlength="100" placeholder="一句话描述" /></div>
            <div class="field"><label>模拟热度(可选,显示为 🔥 数值)</label><input v-model.number="adForm.heat" type="number" min="0" class="input" placeholder="0" /></div>
          </template>
          <div class="field"><label>跳转链接(可选)</label><input v-model="adForm.linkUrl" class="input" placeholder="https://example.com" /></div>
        </template>

        <template v-else>
          <div class="field">
            <label>广告代码(可粘贴 AdSense 等联盟代码,原样渲染并执行脚本)</label>
            <textarea v-model="adForm.html" class="input code" rows="6" placeholder="<div>…</div>"></textarea>
          </div>
        </template>

        <label class="ad-enabled">
          <input type="checkbox" v-model="adForm.enabled" />
          上线显示(取消勾选则暂时下线)
        </label>
        <label class="ad-enabled">
          <input type="checkbox" v-model="adForm.closable" />
          显示关闭按钮(用户可在广告右上角关闭)
        </label>

        <div class="actions">
          <button class="btn" @click="adModalOpen = false">取消</button>
          <button class="btn primary" :disabled="!adForm.name" @click="saveAd">保存</button>
        </div>
      </div>

      <div class="ad-preview">
        <div class="ad-preview-head">
          实时预览
          <span class="ad-preview-pos">{{ POS_LABEL[adForm.position] }}</span>
        </div>
        <div class="ad-preview-stage" :class="adForm.position" ref="stageWrap">
          <div
            v-if="!previewEmpty && previewAd"
            class="ad-preview-canvas"
            :style="{ width: previewRealW + 'px', zoom: previewScale }"
          >
            <AdZone v-if="adForm.type !== 'card'" :override="[previewAd]" :position="adForm.position" />
            <div v-else class="ad-card-grid">
              <AdCard :ad="previewAd" override />
            </div>
          </div>
          <div v-else class="ad-preview-empty">填写广告内容后,<br />这里会实时显示首页效果</div>
        </div>
      </div>
    </div>
  </div>

  <!-- 自定义二次确认弹窗 -->
  <ConfirmDialog ref="confirmRef" />
</template>

<style scoped>
/* 页面模式:设置页中的全宽面板(替代右侧抽屉) */
.page-wrap { width: 100%; flex: 1; min-height: 0; display: flex; }
.drawer.page {
  position: relative; top: auto; right: auto; bottom: auto;
  width: 100%; max-width: 900px; height: auto; min-height: 0;
  flex: 1; display: flex; flex-direction: column;
  margin: 16px auto 18px; overflow: hidden; /* 面板高度固定在一屏内,内容区自己滚动 */
  border: 1px solid var(--border); border-radius: 18px;
  box-shadow: var(--shadow); animation: none;
  z-index: auto; /* 重置抽屉的 z-index:95,否则会压住 z-90 的编辑弹窗 */
}
/* 面板头部与标签页不滚动 */
.drawer.page .head,
.drawer.page .tabs { flex: none; }
/* 各标签内容区:工具栏固定,只有下方列表滚动 */
.drawer.page .pane {
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  overflow: hidden;
}
.drawer.page .pane-head { flex: none; }
.drawer.page .pane-body {
  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden;
  padding-right: 4px; scrollbar-gutter: stable;
}
/* 工具条:筛选/提示/添加按钮一行显示,添加入口固定在右侧 */
.bar-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.bar-head .slim { flex: none; width: 220px; }
.bar-hint {
  flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bar-add { flex: none; margin-left: auto; }
/* 广告页工具栏:子标签 / 提示 / 添加按钮 一行显示,按钮靠最右 */
.ad-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.ad-head .sub-tabs { flex: none; margin: 0; }
.ad-head-hint {
  flex: 1; min-width: 0; text-align: right;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ad-head-add { flex: none; }
@media (max-width: 760px) {
  .ad-head-hint, .bar-hint { display: none; }
  .bar-head .slim { width: 150px; }
}

/* 分组标题 */
.group-title {
  display: flex; align-items: center; gap: 8px;
  font-size: 14px; font-weight: 700; color: var(--text);
  margin: 16px 0 8px; padding-bottom: 6px;
  border-bottom: 1px dashed var(--border);
}
.group-title:first-of-type { margin-top: 4px; }
.gc {
  font-size: 11.5px; font-weight: 500; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 8px; padding: 1px 8px;
}

.head { display: flex; justify-content: space-between; align-items: center; }
h3 { margin: 0; }
.tabs { display: flex; gap: 6px; margin: 14px 0 18px; }
.tab {
  flex: 1; padding: 8px 0; border: 1px solid var(--border); border-radius: 10px;
  background: transparent; color: var(--text-soft); font-size: 14px; font-weight: 500;
  cursor: pointer; transition: color 0.2s, background 0.2s, border-color 0.2s;
}
.tab.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
/* 广告列表的主页/详情页子标签 */
.sub-tabs { display: flex; gap: 8px; margin: 0 0 14px; }
.sub-tab {
  padding: 6px 14px; border: 1px solid var(--border); border-radius: 9px;
  background: transparent; color: var(--text-soft); font-size: 13px; cursor: pointer;
  transition: color 0.2s, background 0.2s, border-color 0.2s;
}
.sub-tab.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.sub-tab .cnt { opacity: 0.7; font-size: 12px; margin-left: 3px; }
.row { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
.row .slim { flex: 1; }
.icon-row .input { flex: 1; min-width: 0; }
.icon-preview {
  position: relative; flex: none;
  width: 40px; height: 40px; border-radius: 10px;
  background: var(--accent-soft); overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.icon-preview img { width: 24px; height: 24px; object-fit: contain; }
.icon-preview .ph { font-size: 16px; opacity: 0.6; }
.list { display: flex; flex-direction: column; gap: 6px; }
.item {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; border: 1px solid var(--border); border-radius: 12px;
  transition: border-color 0.15s, background 0.15s;
  user-select: none;
}
.item:hover { border-color: var(--accent-soft); }
.item.dragging { opacity: 0.45; border-color: var(--accent); }

/* 拖拽把手与徽章 */
.drag-handle {
  flex: none; cursor: grab; color: var(--text-soft);
  font-size: 15px; letter-spacing: -2px; user-select: none;
  padding: 0 1px; touch-action: none;
}
.drag-handle:active { cursor: grabbing; }
.cat-badge {
  flex: none; width: 34px; height: 34px; border-radius: 10px;
  background: var(--accent-soft); font-size: 18px;
  display: flex; align-items: center; justify-content: center;
}
.cnt-badge {
  flex: none; font-size: 12px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 999px; padding: 4px 10px;
}
.hint { font-size: 12.5px; color: var(--text-soft); }
.meta b { flex: none; }
.meta .url { flex: 1; min-width: 0; }

.mini-thumb {
  position: relative; flex: none;
  width: 30px; height: 30px; border-radius: 8px;
  background: var(--accent-soft); overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.mini-thumb img { width: 18px; height: 18px; object-fit: contain; }
.fb { font-size: 12px; font-weight: 700; color: var(--accent); }
.meta {
  flex: 1; min-width: 0;
  display: flex; align-items: baseline; gap: 8px;
}
.meta b { font-size: 14px; flex: none; }
.url {
  font-size: 12px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ops { display: flex; gap: 6px; flex: none; }
.tip { font-size: 13px; color: var(--text-soft); line-height: 1.7; }
.ok { color: var(--ok); font-size: 13px; }
.filebtn { display: inline-flex; cursor: pointer; }
.filebtn.disabled { opacity: 0.6; pointer-events: none; }

/* 添加记录 */
.log-ico { flex: none; font-size: 15px; }
.log-row.undone { opacity: 0.55; }
.log-row .meta b {
  flex: 0 1 auto; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* 书签导入:头部单行 + 底部常驻操作条 */
.imp-head .bar-hint { line-height: 1.6; }
.imp-file { color: var(--text); font-weight: 600; }
.imp-new { color: var(--ok); font-style: normal; }
.imp-dup { color: var(--text-soft); font-style: normal; }
.imp-row .imp-ico { flex: none; font-size: 15px; }
/* 分类行:可点击展开明细 */
.imp-row { cursor: pointer; }
.imp-check {
  flex: none; width: 14px; height: 14px; margin: 0;
  accent-color: var(--accent); cursor: pointer;
}
.imp-caret { flex: none; width: 12px; font-size: 11px; color: var(--text-soft); }
.imp-row.open { border-color: var(--accent-soft); }
/* 展开后的书签明细 */
.imp-sites {
  margin: -4px 0 8px 22px; padding-left: 12px;
  border-left: 1px dashed var(--border);
}
.imp-site {
  display: flex; align-items: baseline; gap: 8px;
  padding: 3px 0; font-size: 12.5px; color: var(--text-soft);
}
.imp-site-name {
  flex: none; max-width: 42%; color: var(--text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.imp-site-url {
  flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.imp-site.dup .imp-site-name { color: var(--text-soft); }
.imp-site .imp-dup { flex: none; }
.imp-del {
  flex: none; padding: 2px 8px; font-size: 11.5px; border-radius: 7px;
}
/* 删除进行中:列表整体置灰且不可点击,当前处理的行高亮显示进度 */
.imp-row.busy { opacity: 0.45; pointer-events: none; }
.imp-row.busy.active { opacity: 1; border-color: var(--danger); }
/* 删除进度条(贴在底部操作条上方) */
.imp-prog {
  flex: 0 0 100%; height: 4px; margin-bottom: 2px;
  border-radius: 999px; background: var(--bg-soft); overflow: hidden;
}
.imp-prog i {
  display: block; height: 100%; background: var(--danger);
  transition: width 0.15s linear;
}
.imp-actions {
  position: sticky; bottom: 0; z-index: 1; flex-wrap: wrap;
  margin: 12px 0 0; padding: 10px 0 2px;
  background: var(--panel-solid);
}

/* 广告管理 */
.ad-row .toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.ad-row .toggle-off { color: var(--text-soft); }
.icon-preview.wide { width: 56px; }
.icon-preview.wide img { width: 100%; height: 100%; object-fit: cover; }

/* 网站表单:左侧表单 + 右侧实时预览(首页卡片 + 详情页) */
.site-modal {
  display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 20px;
  width: 100%; max-width: min(1000px, 94vw); align-items: start;
}
.site-form { min-width: 0; }
.site-preview { display: flex; flex-direction: column; gap: 10px; }
.pv-label { font-size: 13px; font-weight: 700; color: var(--text-soft); }
.pv-stage {
  border: 1px dashed var(--border); border-radius: 14px;
  background: var(--bg-soft); padding: 12px;
  display: flex; flex-direction: column; gap: 10px;
}
.pv-cap { font-size: 11.5px; color: var(--text-soft); }
.pv-card-box { display: flex; justify-content: center; }
.pv-card-box :deep(.card) { pointer-events: none; width: 100%; cursor: default; }
.pv-hero {
  display: flex; gap: 10px; align-items: center;
  padding: 10px; border-radius: 12px;
  background: var(--card); border: 1px solid var(--border);
}
.pv-thumb {
  position: relative; flex: none;
  width: 40px; height: 40px; border-radius: 10px;
  background: var(--accent-soft); overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.pv-thumb img { width: 24px; height: 24px; object-fit: contain; }
.pv-fb {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; color: var(--accent);
}
.pv-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.pv-info b { font-size: 13.5px; }
.pv-info i {
  font-style: normal; font-size: 11.5px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pv-meta { display: flex; flex-wrap: wrap; gap: 5px; }
.pv-chip {
  font-size: 10.5px; padding: 2px 7px; border-radius: 7px;
  background: var(--bg-soft); color: var(--text-soft); white-space: nowrap;
}
.pv-chip.accent { background: var(--accent-soft); color: var(--accent); }
.pv-shot { border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
.pv-shot img { width: 100%; display: block; aspect-ratio: 16 / 9; object-fit: cover; object-position: top; }
.pv-noshot { font-size: 11.5px; color: var(--text-soft); }
@media (max-width: 900px) {
  .site-modal { grid-template-columns: 1fr; }
}
textarea.input.code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px; line-height: 1.6; resize: vertical; white-space: pre;
}
.ad-enabled {
  display: flex; align-items: center; gap: 8px;
  font-size: 13px; color: var(--text); margin: 2px 0 8px; cursor: pointer;
}
/* 模拟卡片预览:单列还原真实网格中的一张卡片宽度 */
.ad-card-grid { display: grid; grid-template-columns: 1fr; }
.nv-check {
  display: flex; align-items: center; gap: 8px;
  font-size: 13px; color: var(--text); margin: 0 0 8px; cursor: pointer;
}

/* 广告表单:左侧表单 + 右侧实时效果图(按首页真实宽度渲染后缩放适配) */
.ad-modal {
  display: grid; grid-template-columns: minmax(360px, 460px) minmax(0, 1fr); gap: 22px;
  width: 100%; max-width: min(1560px, 94vw); align-items: start;
}
.ad-form { min-width: 0; }
.ad-preview { display: flex; flex-direction: column; gap: 10px; }
.ad-preview-head {
  display: flex; align-items: center; gap: 8px;
  font-size: 13px; font-weight: 700; color: var(--text-soft);
}
.ad-preview-pos {
  font-size: 11.5px; font-weight: 500; color: var(--accent);
  background: var(--accent-soft); border-radius: 999px; padding: 2px 9px;
}
.ad-preview-stage {
  display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
  min-height: 120px; padding: 12px;
  border: 1px dashed var(--border); border-radius: 14px;
  background: var(--bg-soft);
  overflow-x: auto;
}
.ad-preview-canvas { flex: none; }
/* 抵消 AdZone 在首页使用的区块间距 */
.ad-preview-canvas :deep(.ad-zone) { margin: 0; }
/* 侧栏位(190px 真实宽度)居中显示 */
.ad-preview-stage.sidebar { align-items: center; }
.ad-preview-empty {
  font-size: 12.5px; color: var(--text-soft); text-align: center; line-height: 1.9;
  padding: 24px 8px; align-self: center;
}
@media (max-width: 900px) {
  .ad-modal { grid-template-columns: 1fr; }
}
</style>
