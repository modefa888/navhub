<script setup>
import { ref, reactive, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import { store, homeSections, showToast, loadData, logout, navigate } from '../store.js';
import SelectMenu from './SelectMenu.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import AdZone from './AdZone.vue';
import AdCard from './AdCard.vue';
import SiteCard from './SiteCard.vue';
import AppCard from './AppCard.vue';
import TagInput from './TagInput.vue';
import { marked } from 'marked';
import { api } from '../api.js';
import { tagColor } from '../tagcolor.js';
import { oplog, pushLog, markUndone, clearLog } from '../oplog.js';

const emit = defineEmits(['close']);
// page=true:作为独立页面渲染(设置页);false:右侧抽屉(未再使用,保留兼容)
const props = defineProps({ page: { type: Boolean, default: false } });
const tab = ref('sites');
const filterCat = ref('');

// 评论管理
const comments = ref([]);
const commentsLoading = ref(false);
function commentTime(v) {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { hour12: false });
}
async function loadComments() {
  commentsLoading.value = true;
  try {
    comments.value = await api.allComments();
  } catch (e) {
    showToast(e.message || '评论加载失败');
  } finally {
    commentsLoading.value = false;
  }
}
watch(tab, (v) => { if (v === 'comments') loadComments(); });
async function deleteComment(c) {
  if (!(await confirmRef.value.confirm({
    title: '删除评论',
    message: `确定删除「${c.author}」在「${c.targetName}」的评论吗?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteComment(c._id);
    showToast('已删除');
    await loadComments();
  } catch (e) {
    showToast(e.message || '删除失败');
  }
}

const settingsOpen = ref(false);
const settingsSaving = ref(false);
const cmSettings = reactive({
  enabled: true,
  interval: 0,
  keywordsText: '',
  requireEmail: false,
  maxLength: 200,
  moderation: false,
  blockLinks: true,
  ipLimit: 0,
});
async function openCommentSettings() {
  try {
    const s = await api.commentSettings();
    cmSettings.enabled = s.enabled !== false;
    cmSettings.interval = s.interval || 0;
    cmSettings.keywordsText = (s.keywords || []).join(', ');
    cmSettings.requireEmail = s.requireEmail === true;
    cmSettings.maxLength = s.maxLength || 200;
    cmSettings.moderation = s.moderation === true;
    cmSettings.blockLinks = s.blockLinks !== false;
    cmSettings.ipLimit = s.ipLimit || 0;
    settingsOpen.value = true;
  } catch (e) {
    showToast(e.message || '设置加载失败');
  }
}
// 屏蔽词:拆分 / 去重 / 计数,并支持从 txt 词库一键导入
const KW_LIMIT = 300;
function parseKeywords(text) {
  return [...new Set(
    String(text || '')
      .split(/[,，;；\s]+/)
      .map((k) => k.trim())
      .filter(Boolean)
  )];
}
const keywordsCount = computed(() => parseKeywords(cmSettings.keywordsText).length);
const importingKeywords = ref(false);
// 词库文件预览(站内弹窗查看,不再跳浏览器打开原始 txt)
const kwFileOpen = ref(false);
const kwFileLoading = ref(false);
const kwFileText = ref('');
const kwFileWords = computed(() =>
  kwFileText.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
);
const kwFileLines = computed(() => kwFileText.value.split(/\r?\n/).length);
async function openKeywordFile() {
  kwFileOpen.value = true;
  if (kwFileText.value) return;
  kwFileLoading.value = true;
  try {
    const res = await fetch('/sensitive-words.txt', { cache: 'no-store' });
    if (!res.ok) throw new Error('词库文件不存在(web/public/sensitive-words.txt)');
    kwFileText.value = await res.text();
  } catch (e) {
    showToast(e.message || '读取词库失败');
    kwFileOpen.value = false;
  } finally {
    kwFileLoading.value = false;
  }
}
async function reloadKeywordFile() {
  kwFileText.value = '';
  await openKeywordFile();
}
async function copyKeywordFile() {
  try {
    await navigator.clipboard.writeText(kwFileText.value);
    showToast('已复制词库全文');
  } catch {
    showToast('复制失败,请手动选择文本');
  }
}
async function importKeywordLib() {
  if (importingKeywords.value) return;
  importingKeywords.value = true;
  try {
    const res = await fetch('/sensitive-words.txt', { cache: 'no-store' });
    if (!res.ok) throw new Error('词库文件不存在(web/public/sensitive-words.txt)');
    const text = await res.text();
    const lib = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (!lib.length) throw new Error('词库文件里没有有效词语');
    const merged = [...new Set([...parseKeywords(cmSettings.keywordsText), ...lib])];
    const kept = merged.slice(0, KW_LIMIT);
    cmSettings.keywordsText = kept.join(', ');
    showToast(
      merged.length > KW_LIMIT
        ? `词库共 ${lib.length} 个词,已按上限保留 ${KW_LIMIT} 个`
        : `已导入 ${lib.length} 个词,当前共 ${kept.length} 个`
    );
  } catch (e) {
    showToast(e.message || '导入失败');
  } finally {
    importingKeywords.value = false;
  }
}

async function saveCommentSettings() {
  settingsSaving.value = true;
  try {
    const keywords = String(cmSettings.keywordsText || '')
      .split(/[,，;；\s]+/)
      .map((k) => k.trim().slice(0, 30))
      .filter(Boolean);
    const saved = await api.saveCommentSettings({
      enabled: cmSettings.enabled,
      interval: cmSettings.interval,
      keywords,
      requireEmail: cmSettings.requireEmail,
      maxLength: cmSettings.maxLength,
      moderation: cmSettings.moderation,
      blockLinks: cmSettings.blockLinks,
      ipLimit: cmSettings.ipLimit,
    });
    cmSettings.maxLength = saved.maxLength;
    cmSettings.ipLimit = saved.ipLimit;
    settingsOpen.value = false;
    showToast('评论设置已保存');
  } catch (e) {
    showToast(e.message || '保存失败');
  } finally {
    settingsSaving.value = false;
  }
}

// 评论审核:待审核筛选 + 一键通过
const cmOnlyPending = ref(false);
const cmPendingCount = computed(() => comments.value.filter((c) => c.status === 'pending').length);
const cmVisible = computed(() =>
  cmOnlyPending.value ? comments.value.filter((c) => c.status === 'pending') : comments.value
);
async function approveComment(c) {
  try {
    const updated = await api.setCommentStatus(c._id, 'approved');
    Object.assign(c, updated);
    showToast('已通过审核');
  } catch (e) {
    showToast(e.message || '操作失败');
  }
}
async function rejectComment(c) {
  await deleteComment(c);
}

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
    .filter((c) => !filterCatId.value || c._id === filterCatId.value)
    .map((c) => ({
      catId: c._id,
      cat: c,
      sites: store.sites.filter(
        (s) =>
          (s.category?._id || s.category) === c._id &&
          (!filterSub.value || s.subcategory === filterSub.value) &&
          matchKw(s)
      ),
    }))
    .filter((g) => (kw.value ? g.sites.length > 0 : g.sites.length || (filterCatId.value && !filterSub.value)))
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
// 某分类下实际的二级分类(目录 + 站点已用的合并)
function subsOfCategory(catId) {
  const id = String(catId);
  const fromTable = store.subcats.filter((x) => String(x.category) === id).map((x) => x.name);
  const fromSites = store.sites
    .filter((s) => (s.category?._id || s.category) === id)
    .map((s) => s.subcategory)
    .filter(Boolean);
  return [...new Set([...fromTable, ...fromSites])];
}

// 筛选下拉:一级分类 + 其下的二级分类(缩进成两级列表)
const filterOptions = computed(() => {
  const out = [{ value: '', label: '📋 全部分类' }];
  store.categories.forEach((c) => {
    out.push({ value: c._id, label: `${c.icon} ${c.name}`, shortLabel: `${c.icon} ${c.name}` });
    subsOfCategory(c._id).forEach((n) => {
      out.push({
        value: `sub:${c._id}|${n}`,
        label: n,
        shortLabel: `${c.name} / ${n}`,
        sub: true,
      });
    });
  });
  return out;
});

// 筛选值解析:sub:<一级分类id>|<二级分类名> 或 纯一级分类 id
const filterCatId = computed(() => {
  const v = String(filterCat.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|')[0] : v;
});
const filterSub = computed(() => {
  const v = String(filterCat.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|').slice(1).join('|') : '';
});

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
    return;
  }
  if (kind === 'app') {
    const list = [...adminApps.value];
    const from = list.findIndex((x) => x._id === id);
    const to = list.findIndex((x) => x._id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    list.forEach((x, i) => (x.order = i));
    adminApps.value = list;
    return;
  }
  if (kind === 'appcat') {
    const list = [...store.appCategories];
    const from = list.findIndex((x) => x._id === id);
    const to = list.findIndex((x) => x._id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    list.forEach((x, i) => (x.order = i));
    store.appCategories = list;
    return;
  }
  if (kind === 'layout') {
    const list = [...homeSections.value.map((s) => s.key)];
    const from = list.indexOf(id);
    const to = list.indexOf(overId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    store.layout = { ...store.layout, sections: list };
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
      return;
    }
    if (ctx.kind === 'app') {
      await api.reorderApps(adminApps.value.map((a, i) => ({ _id: a._id, order: i })));
      showToast('顺序已保存');
      await refreshStoreApps();
      return;
    }
    if (ctx.kind === 'appcat') {
      await api.reorderAppCategories(store.appCategories.map((c, i) => ({ _id: c._id, order: i })));
      showToast('分类顺序已保存');
      return;
    }
    if (ctx.kind === 'layout') {
      await api.saveLayout({ key: 'home', sections: store.layout.sections });
      // 同步两类分类各自的 order,让侧栏分类顺序 / APP 区块内顺序与首页保持一致
      const catIds = homeSections.value.filter((x) => x.type === 'cat').map((x) => x.cat._id);
      const appCatIds = homeSections.value
        .filter((x) => x.type === 'appcat')
        .map((x) => x.meta?._id)
        .filter(Boolean);
      const catById = new Map(store.categories.map((c) => [c._id, c]));
      store.categories = catIds.map((id) => catById.get(id)).filter(Boolean);
      const appById = new Map(store.appCategories.map((c) => [c._id, c]));
      store.appCategories = appCatIds.map((id) => appById.get(id)).filter(Boolean);
      await Promise.all([
        api.reorderCategories(catIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {}),
        appCatIds.length
          ? api.reorderAppCategories(appCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
      ]);
      showToast('首页区块顺序已保存');
    }
  } catch (err) {
    showToast(err.message);
  }
}

/* ===== 网站 CRUD ===== */
const siteForm = reactive({ _id: '', name: '', url: '', description: '', details: '', icon: '', tags: '', screenshot: '', needVerify: false, categoryId: '', subcategory: '' });
const siteFormCat = ref('');
const fetching = ref(false);
// 当前一级分类下已有的二级分类(目录 + 站点实际用到的,合并后可直接点选)
const subOptionsOfCat = computed(() => {
  const catId = String(siteFormCat.value);
  const fromTable = store.subcats.filter((x) => String(x.category) === catId).map((x) => x.name);
  const fromSites = store.sites
    .filter((s) => catIdOf(s) === catId)
    .map((s) => s.subcategory)
    .filter(Boolean);
  return [...new Set([...fromTable, ...fromSites])].map((c) => ({ value: c, label: c }));
});
// 表单下拉:二级分类(带「不设置」选项,与 APP 编辑一致)
const siteSubSelectOptions = computed(() => [
  { value: '', label: '（不设置二级分类）' },
  ...subOptionsOfCat.value,
]);
// 切换一级分类后,不属于新分类的二级分类自动清空
watch(siteFormCat, () => {
  if (siteForm.subcategory && !subOptionsOfCat.value.some((o) => o.value === siteForm.subcategory)) {
    siteForm.subcategory = '';
  }
});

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
    subcategory: siteForm.subcategory,
    views: base?.views || 0,
    clicks: base?.clicks || 0,
    likes: base?.likes || 0,
    createdAt: base?.createdAt || null,
  };
}
watch(
  () => [siteForm.name, siteForm.url, siteForm.description, siteForm.icon, siteForm.tags, siteForm.screenshot, siteForm.needVerify, siteForm.subcategory, siteFormCat.value].join('\u0000'),
  () => {
    clearTimeout(sitePreviewTimer);
    sitePreviewTimer = setTimeout(syncSitePreview, 300);
  }
);
const pvCat = computed(() => store.categories.find((c) => c._id === siteFormCat.value));
// 详情介绍实时渲染(不走防抖,输入即预览)
const sitePreviewDetails = computed(() =>
  String(siteForm.details || '').trim() ? marked.parse(siteForm.details) : ''
);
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
  Object.assign(siteForm, { _id: '', name: '', url: '', description: '', details: '', icon: '', tags: '', screenshot: '', needVerify: false, subcategory: '' });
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
    details: site.details || '',
    icon: site.icon,
    tags: (site.tags || []).join(', '),
    screenshot: site.screenshot || '',
    needVerify: site.needVerify === true,
    subcategory: site.subcategory || '',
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
    // 二级分类不存在时自动登记到目录,方便下次直接选
    const subName = String(siteForm.subcategory || '').trim();
    const catId = String(siteFormCat.value);
    if (subName && !store.subcats.some((x) => String(x.category) === catId && x.name === subName)) {
      api.createSubcategory({ name: subName, category: catId })
        .then((created) => store.subcats.push(created))
        .catch(() => {});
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

/* ===== 分类 CRUD(新建时可选「网站分类 / APP 分类」) ===== */
const catModalOpen = ref(false);
const catForm = reactive({ _id: '', name: '', icon: '📁', description: '', iconUrl: '' });
// 新增分类的类型:site = 网站分类,app = APP 分类(编辑时固定为 site)
const catFormType = ref('site');
const catFormTypeOptions = [
  { value: 'site', label: '🏷 网站分类' },
  { value: 'app', label: '📱 APP 分类' },
];
const catIconUploading = ref(false);

function openAddCat(type = 'site') {
  catFormType.value = type;
  Object.assign(catForm, { _id: '', name: '', icon: type === 'app' ? '📱' : '📁', description: '', iconUrl: '' });
  catModalOpen.value = true;
}
function openEditCat(cat) {
  catFormType.value = 'site';
  Object.assign(catForm, {
    _id: cat._id, name: cat.name, icon: cat.icon, description: cat.description,
    iconUrl: cat.image || '',
  });
  catModalOpen.value = true;
}

// 分类图标:支持填图片 URL 或上传本地图片(网站 / APP 分类通用)
async function onPickCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  catIconUploading.value = true;
  try {
    const dataUrl = await fileToDataUrl(file);
    const r = await api.uploadScreenshot(dataUrl);
    catForm.iconUrl = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    catIconUploading.value = false;
  }
}

async function saveCat() {
  const name = catForm.name.trim();
  if (!name) return showToast('请填写分类名称');
  try {
    if (catForm._id) {
      const updated = await api.updateCategory(catForm._id, {
        name,
        icon: catForm.icon.trim() || '📁',
        description: catForm.description.trim(),
      });
      const c = store.categories.find((x) => x._id === updated._id);
      if (c) Object.assign(c, updated);
    } else if (catFormType.value === 'app') {
      const created = await api.createAppCategory({
        name,
        emoji: catForm.icon.trim() || '📱',
        icon: catForm.iconUrl.trim(),
        description: catForm.description.trim(),
      });
      store.appCategories.push(created);
    } else {
      const created = await api.createCategory({
        name,
        icon: catForm.icon.trim() || '📁',
        image: catForm.iconUrl.trim(),
        description: catForm.description.trim(),
      });
      store.categories.push({ ...created, siteCount: 0 });
      store.categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      pushLog({ kind: 'cat', label: created.name, detail: `${created.icon || '📂'} 新建分类`, catIds: [created._id] });
    }
    catModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '接口未生效,请重启 Node 服务后再试' : e.message);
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
    if (filterCatId.value === cat._id) filterCat.value = '';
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
  if (t === 'apps' && !appsLoaded.value) {
    appsLoaded.value = true;
    loadApps();
  }
  if (t === 'cats') {
    syncSubcats();
    syncAppSubcats();
  }
});

// 数据就绪后静默补齐 APP 分类目录(管理员),不必等切到分类页
watch(
  () => `${store.isAdmin}|${store.apps.length}|${store.categories.length}`,
  () => syncAppSubcats()
);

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
// 广告位:先选页面(首页 / 详情页),再选该页面下的具体位置
const AD_PAGE_OPTIONS = [
  { value: 'home', label: '🏠 首页' },
  { value: 'detail', label: '📄 详情页' },
];
const HOME_POS_OPTIONS = [
  { value: 'banner', label: '⭐ 顶部横幅(搜索框下方)' },
  { value: 'inline', label: '📋 分类区块之间' },
  { value: 'sidebar', label: '🖥️ 侧边栏' },
  { value: 'footer', label: '⬇️ 页脚上方' },
];
const DETAIL_POS_OPTIONS = [
  { value: 'detail', label: '📄 通栏(同分类推荐上方)' },
  { value: 'detailL', label: '⬅️ 左侧(宽屏显示)' },
  { value: 'detailR', label: '➡️ 右侧(宽屏显示)' },
];
// 页面切换:保留仍在当前页的广告位,否则落到该页第一个位置
const adPage = computed({
  get: () => (isDetailPos(adForm.position) ? 'detail' : 'home'),
  set: (v) => {
    const list = v === 'detail' ? DETAIL_POS_OPTIONS : HOME_POS_OPTIONS;
    if (!list.some((o) => o.value === adForm.position)) adForm.position = list[0].value;
  },
});
const adPosOptions = computed(() => (adPage.value === 'detail' ? DETAIL_POS_OPTIONS : HOME_POS_OPTIONS));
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

/* ===== 二级分类管理(挂在每个一级分类下) ===== */
const subModalOpen = ref(false);
const subForm = reactive({ _id: '', name: '', categoryId: '' });

function subsOf(catId) {
  return store.subcats.filter((s) => String(s.category) === String(catId));
}

// 站点上已经在用、但目录里还没有的二级分类,静默补建到目录(只需一次)
let subSynced = false;
function syncSubcats() {
  if (subSynced || !store.isAdmin) return;
  const exists = new Set(store.subcats.map((s) => `${String(s.category)}|${s.name}`));
  const missing = new Map();
  store.sites.forEach((s) => {
    const name = String(s.subcategory || '').trim();
    if (!name) return;
    const key = `${catIdOf(s)}|${name}`;
    if (exists.has(key) || missing.has(key)) return;
    missing.set(key, { name, category: catIdOf(s) });
  });
  if (!missing.size) {
    subSynced = true;
    return;
  }
  subSynced = true;
  [...missing.values()].forEach((m) => {
    api.createSubcategory(m)
      .then((created) => store.subcats.push(created))
      .catch(() => { /* 已存在或接口未就绪,忽略 */ });
  });
}
function openAddSub(cat) {
  Object.assign(subForm, { _id: '', name: '', categoryId: cat._id });
  subModalOpen.value = true;
}
function openEditSub(sub) {
  Object.assign(subForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category) });
  subModalOpen.value = true;
}
async function saveSub() {
  const name = subForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (subForm._id) {
      const old = store.subcats.find((x) => x._id === subForm._id);
      const updated = await api.updateSubcategory(subForm._id, { name });
      const i = store.subcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.subcats[i] = updated;
      // 站点上的二级分类文本同步改名
      if (old && old.name !== updated.name) {
        store.sites.forEach((s) => {
          if (catIdOf(s) === String(old.category) && s.subcategory === old.name) s.subcategory = updated.name;
        });
      }
    } else {
      const created = await api.createSubcategory({ name, category: subForm.categoryId });
      store.subcats.push(created);
    }
    subModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeSub(sub) {
  if (!(await confirmRef.value.confirm({
    title: '删除二级分类',
    message: `删除「${sub.name}」后,该分类下网站的二级分类会被清空(网站本身保留)。确定吗?`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteSubcategory(sub._id);
    store.subcats = store.subcats.filter((x) => x._id !== sub._id);
    store.sites.forEach((s) => {
      if (catIdOf(s) === String(sub.category) && s.subcategory === sub.name) s.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== APP 推荐 CRUD ===== */
const adminApps = ref([]);
const appsLoaded = ref(false);
const appModalOpen = ref(false);
const appUploading = ref(false);
const appForm = reactive({
  _id: '', name: '', category: '', subcategory: '', icon: '', description: '', details: '', platform: 'android',
  downloadUrl: '', version: '', size: '', tags: '', screenshots: [], orientation: 'portrait', enabled: true,
});
// 当前 APP 分类下可选的二级分类(目录 + 已用合并)
const appSubOptionsOfCat = computed(() => appSubNamesOf(appForm.category));
// 表单下拉选项:一级分类 / 二级分类 / 截图方向
const appCatSelectOptions = computed(() =>
  appCatOptions.value.map((n) => ({ value: n, label: n }))
);
const appSubSelectOptions = computed(() => [
  { value: '', label: '（不设置二级分类）' },
  ...appSubOptionsOfCat.value.map((n) => ({ value: n, label: n })),
]);
const ORIENTATION_OPTIONS = [
  { value: 'portrait', label: '📱 竖屏截图' },
  { value: 'landscape', label: '🖥️ 横屏截图' },
];
// 切换一级分类后,原来的二级分类若不属于新分类则清空
watch(
  () => appForm.category,
  () => {
    if (appForm.subcategory && !appSubOptionsOfCat.value.includes(appForm.subcategory)) {
      appForm.subcategory = '';
    }
  }
);
// APP 分类(自由文本):列表里聚合出已有分类,支持筛选
const appCatFilter = ref('');
// APP 分类:目录 + 列表里实际用到的,合并(供筛选与表单提示)
const appCatOptions = computed(() => {
  const set = new Set(store.appCategories.map((c) => c.name));
  adminApps.value.forEach((a) => {
    if (a.category) set.add(a.category);
  });
  return [...set];
});
// 两级筛选:一级分类 / sub:<一级>|<二级>
const appFilterCat = computed(() => {
  const v = String(appCatFilter.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|')[0] : v;
});
const appFilterSub = computed(() => {
  const v = String(appCatFilter.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|').slice(1).join('|') : '';
});
const appFilterOptions = computed(() => {
  const out = [{ value: '', label: '📱 全部分类' }];
  appCatOptions.value.forEach((name) => {
    out.push({ value: name, label: name });
    appSubNamesOf(name).forEach((s) => {
      out.push({ value: `sub:${name}|${s}`, label: s, shortLabel: `${name} / ${s}`, sub: true });
    });
  });
  return out;
});
const filteredApps = computed(() =>
  adminApps.value.filter((a) => {
    if (appFilterCat.value && a.category !== appFilterCat.value) return false;
    if (appFilterSub.value && (a.subcategory || '') !== appFilterSub.value) return false;
    return true;
  })
);
const PLATFORM_OPTIONS = [
  { value: 'android', label: '🤖 Android' },
  { value: 'ios', label: '🍎 iOS' },
  { value: 'both', label: '📱 Android / iOS' },
];
const PLATFORM_LABEL = { android: 'Android', ios: 'iOS', both: '通用' };

// 右侧实时预览:与首页卡片 / 详情页同源,边填边看
const appPreview = computed(() => ({
  _id: appForm._id || 'pv-app',
  name: appForm.name || 'APP 名称',
  category: appForm.category,
  subcategory: appForm.subcategory,
  icon: String(appForm.icon || '').trim(),
  description: appForm.description,
  platform: appForm.platform,
  version: String(appForm.version || '').replace(/^v/i, ''),
  size: appForm.size,
  tags: tagsToArray(appForm.tags),
  screenshots: appForm.screenshots.filter(Boolean),
  orientation: appForm.orientation,
}));
const appPreviewPlatform = computed(() => PLATFORM_LABEL[appForm.platform] || 'Android');
const appPreviewDetails = computed(() =>
  String(appForm.details || '').trim() ? marked.parse(appForm.details) : ''
);

/* ===== 悬浮 Markdown 编辑器(大字号、左编辑右预览) ===== */
// 编辑对象:app = APP 详情介绍,site = 网站详情介绍
const mdTarget = ref('app');
const mdModalOpen = ref(false);
const mdDraft = ref('');
const mdTextarea = ref(null);
const mdDraftHtml = computed(() =>
  String(mdDraft.value || '').trim() ? marked.parse(mdDraft.value) : ''
);
const MD_SNIPPETS = [
  { label: 'H2', title: '二级标题', before: '\n## ', after: '\n', placeholder: '标题' },
  { label: 'H3', title: '三级标题', before: '\n### ', after: '\n', placeholder: '小标题' },
  { label: 'B', title: '粗体', before: '**', after: '**', placeholder: '粗体文字' },
  { label: 'I', title: '斜体', before: '*', after: '*', placeholder: '斜体文字' },
  { label: '• 列表', title: '无序列表', before: '\n- ', after: '\n', placeholder: '列表项' },
  { label: '❝ 引用', title: '引用块', before: '\n> ', after: '\n', placeholder: '引用内容' },
  { label: '</> 代码', title: '行内代码', before: '`', after: '`', placeholder: 'code' },
  { label: '🔗 链接', title: '超链接', before: '[', after: '](https://example.com)', placeholder: '链接文字' },
  { label: '🖼 图片', title: '插入图片', before: '![', after: '](https://example.com/a.png)', placeholder: '图片描述' },
];
function openMdEditor(target = 'app') {
  mdTarget.value = target === 'site' ? 'site' : 'app';
  mdDraft.value = (mdTarget.value === 'site' ? siteForm.details : appForm.details) || '';
  mdModalOpen.value = true;
  nextTick(() => mdTextarea.value?.focus());
}
function applyMdEditor() {
  if (mdTarget.value === 'site') siteForm.details = mdDraft.value;
  else appForm.details = mdDraft.value;
  mdModalOpen.value = false;
  showToast('已写入详情介绍,记得点「保存」');
}
// Esc 关闭悬浮编辑器,Ctrl/⌘ + Enter 应用
function onMdKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    mdModalOpen.value = false;
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    applyMdEditor();
  }
}
watch(mdModalOpen, (open) => {
  if (open) window.addEventListener('keydown', onMdKeydown);
  else window.removeEventListener('keydown', onMdKeydown);
});
// APP 弹窗关掉时,悬浮编辑器一并关闭
watch(appModalOpen, (open) => {
  if (!open) mdModalOpen.value = false;
});
onBeforeUnmount(() => window.removeEventListener('keydown', onMdKeydown));
// 按光标位置插入 Markdown 片段,替换选中文本
function insertMd(before, after = '', placeholder = '文本') {
  const el = mdTextarea.value;
  const start = el?.selectionStart ?? mdDraft.value.length;
  const end = el?.selectionEnd ?? start;
  const picked = mdDraft.value.slice(start, end) || placeholder;
  mdDraft.value = mdDraft.value.slice(0, start) + before + picked + after + mdDraft.value.slice(end);
  nextTick(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(start + before.length, start + before.length + picked.length);
  });
}

const appsErr = ref('');
async function loadApps() {
  try {
    adminApps.value = await api.apps(true);
    appsErr.value = '';
  } catch (e) {
    appsErr.value = e.message;
    showToast(e.message);
  }
}
async function refreshStoreApps() {
  try {
    store.apps = await api.apps();
  } catch { /* 静默 */ }
}

function openAddApp() {
  Object.assign(appForm, {
    _id: '', name: '',
    category: appFilterCat.value || store.appCategories[0]?.name || 'APP 推荐',
    subcategory: appFilterSub.value || '',
    icon: '', description: '', details: '', platform: 'android',
    downloadUrl: '', version: '', size: '', tags: '', screenshots: [], orientation: 'portrait', enabled: true,
  });
  appModalOpen.value = true;
}
function openEditApp(a) {
  Object.assign(appForm, {
    _id: a._id,
    name: a.name,
    category: a.category || '',
    icon: a.icon || '',
    description: a.description || '',
    details: a.details || '',
    platform: a.platform || 'android',
    downloadUrl: a.downloadUrl || '',
    version: a.version || '',
    size: a.size || '',
    tags: (a.tags || []).join(', '),
    screenshots: [...(a.screenshots || [])],
    orientation: a.orientation === 'landscape' ? 'landscape' : 'portrait',
    enabled: a.enabled !== false,
  });
  appModalOpen.value = true;
}

async function saveApp() {
  if (!appForm.name.trim()) return showToast('请填写 APP 名称');
  try {
    const payload = {
      name: appForm.name,
      category: appForm.category,
      subcategory: appForm.subcategory,
      icon: appForm.icon,
      description: appForm.description,
      platform: appForm.platform,
      downloadUrl: appForm.downloadUrl,
      version: appForm.version,
      size: appForm.size,
      tags: tagsToArray(appForm.tags),
      screenshots: [...appForm.screenshots],
      orientation: appForm.orientation,
      enabled: appForm.enabled,
    };
    if (appForm._id) {
      const updated = await api.updateApp(appForm._id, payload);
      const i = adminApps.value.findIndex((a) => a._id === updated._id);
      if (i !== -1) adminApps.value[i] = updated;
    } else {
      const created = await api.createApp(payload);
      adminApps.value.push(created);
      pushLog({ kind: 'app', label: created.name, detail: `APP · ${PLATFORM_LABEL[created.platform] || 'Android'}`, ids: [created._id] });
    }
    // 自定义的 APP 分类 / 二级分类自动登记到目录,方便分类页管理与下次选择
    const catName = String(appForm.category || '').trim();
    const subName = String(appForm.subcategory || '').trim();
    const knownCat = store.appCategories.find((c) => c.name === catName);
    if (catName && !knownCat) {
      api.createAppCategory({ name: catName })
        .then((created) => {
          store.appCategories.push(created);
          if (subName) {
            api.createAppSubcategory({ name: subName, category: created._id })
              .then((s) => store.appSubcats.push(s))
              .catch(() => {});
          }
        })
        .catch(() => {});
    } else if (knownCat && subName) {
      const has = store.appSubcats.some(
        (s) => String(s.category) === String(knownCat._id) && s.name === subName
      );
      if (!has) {
        api.createAppSubcategory({ name: subName, category: knownCat._id })
          .then((s) => store.appSubcats.push(s))
          .catch(() => {});
      }
    }
    appModalOpen.value = false;
    showToast('已保存');
    await refreshStoreApps();
  } catch (e) {
    showToast(e.message);
  }
}

async function removeApp(a) {
  if (!(await confirmRef.value.confirm({
    title: '删除 APP',
    message: `确定删除「${a.name}」?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteApp(a._id);
    adminApps.value = adminApps.value.filter((x) => x._id !== a._id);
    showToast('已删除');
    await refreshStoreApps();
  } catch (e) {
    showToast(e.message);
  }
}

async function toggleAppEnabled(a) {
  try {
    const updated = await api.updateApp(a._id, { enabled: !a.enabled });
    const i = adminApps.value.findIndex((x) => x._id === a._id);
    if (i !== -1) adminApps.value[i] = updated;
    await refreshStoreApps();
  } catch (e) {
    showToast(e.message);
  }
}

/* 运行截图:多选上传(逐张转 dataURL 后调用上传接口,返回服务器地址) */
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}
async function onPickAppShots(e) {
  const files = [...(e.target.files || [])];
  e.target.value = '';
  if (!files.length) return;
  appUploading.value = true;
  let ok = 0;
  try {
    for (const f of files) {
      if (!/^image\//i.test(f.type)) { showToast(`「${f.name}」不是图片,已跳过`); continue; }
      if (f.size > 4 * 1024 * 1024) { showToast(`「${f.name}」超过 4MB,已跳过`); continue; }
      const dataUrl = await fileToDataUrl(f);
      const r = await api.uploadScreenshot(dataUrl);
      appForm.screenshots.push(r.url);
      ok++;
    }
    if (ok) showToast(`已上传 ${ok} 张截图`);
  } catch (err) {
    showToast(err.message);
  } finally {
    appUploading.value = false;
  }
}
function removeShot(i) {
  appForm.screenshots.splice(i, 1);
}
function moveShot(i, step) {
  const j = i + step;
  const arr = appForm.screenshots;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

/* ===== APP 分类管理(与网站分类独立) ===== */
const appCatModalOpen = ref(false);
const appCatIconUploading = ref(false);
const appCatForm = reactive({ _id: '', name: '', emoji: '📱', description: '', icon: '' });

// 目录 + APP 实际用到的分类,合并展示(目录项带 _id,可重命名/删除)
const appCatList = computed(() => {
  const map = new Map();
  store.appCategories.forEach((c) => map.set(c.name, { ...c }));
  store.apps.forEach((a) => {
    const n = String(a.category || '').trim();
    if (n && !map.has(n)) map.set(n, { _id: '', name: n });
  });
  return [...map.values()];
});
function appCountOf(name) {
  return store.apps.filter((a) => a.category === name).length;
}

function openAddAppCat() {
  Object.assign(appCatForm, { _id: '', name: '', emoji: '📱', description: '', icon: '' });
  appCatModalOpen.value = true;
}
function openEditAppCat(c) {
  Object.assign(appCatForm, {
    _id: c._id,
    name: c.name,
    emoji: c.emoji || '📱',
    description: c.description || '',
    icon: c.icon || '',
  });
  appCatModalOpen.value = true;
}
// 分类图标:支持直接填图片 URL,也可上传本地图片
async function onPickAppCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  appCatIconUploading.value = true;
  try {
    const dataUrl = await fileToDataUrl(file);
    const r = await api.uploadScreenshot(dataUrl);
    appCatForm.icon = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    appCatIconUploading.value = false;
  }
}

async function saveAppCat() {
  const name = appCatForm.name.trim();
  if (!name) return showToast('请填写 APP 分类名称');
  try {
    if (appCatForm._id) {
      const old = store.appCategories.find((x) => x._id === appCatForm._id);
      const updated = await api.updateAppCategory(appCatForm._id, {
        name,
        emoji: appCatForm.emoji.trim() || '📱',
        description: appCatForm.description.trim(),
        icon: appCatForm.icon.trim(),
      });
      const i = store.appCategories.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.appCategories[i] = updated;
      if (old && old.name !== updated.name) {
        store.apps.forEach((a) => {
          if (a.category === old.name) a.category = updated.name;
        });
      }
    } else {
      const created = await api.createAppCategory({
        name,
        emoji: appCatForm.emoji.trim() || '📱',
        description: appCatForm.description.trim(),
        icon: appCatForm.icon.trim(),
      });
      store.appCategories.push(created);
    }
    appCatModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? 'APP 分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeAppCat(c) {
  if (!c._id) return showToast('该分类还没登记到目录,先点「重命名」保存一次即可管理');
  if (!(await confirmRef.value.confirm({
    title: '删除 APP 分类',
    message: `删除「${c.name}」后,该分类下的 ${appCountOf(c.name)} 个 APP 会变为未分类(APP 本身保留)。确定吗?`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteAppCategory(c._id);
    store.appCategories = store.appCategories.filter((x) => x._id !== c._id);
    store.apps.forEach((a) => {
      if (a.category === c.name) a.category = '';
    });
    adminApps.value.forEach((a) => {
      if (a.category === c.name) a.category = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? 'APP 分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== APP 二级分类管理 ===== */
const appSubModalOpen = ref(false);
const appSubForm = reactive({ _id: '', name: '', categoryId: '', categoryName: '' });

function appCatOfName(name) {
  return store.appCategories.find((c) => c.name === name);
}
// 某个 APP 一级分类下实际的二级分类(目录 + APP 已用的合并)
function appSubNamesOf(catName) {
  if (!catName) return [];
  const cat = appCatOfName(catName);
  const fromTable = cat
    ? store.appSubcats.filter((s) => String(s.category) === String(cat._id)).map((s) => s.name)
    : [];
  const fromApps = store.apps.filter((a) => a.category === catName).map((a) => a.subcategory).filter(Boolean);
  return [...new Set([...fromTable, ...fromApps])];
}
// 分类列表里展示:目录项(可管理) + APP 上已用但未登记的兜底项(_id 为空)
function appSubPills(cat) {
  const list = cat._id
    ? store.appSubcats.filter((s) => String(s.category) === String(cat._id))
    : [];
  const names = new Set(list.map((s) => s.name));
  store.apps
    .filter((a) => a.category === cat.name)
    .forEach((a) => {
      const n = String(a.subcategory || '').trim();
      if (!n || names.has(n)) return;
      names.add(n);
      list.push({ _id: '', name: n, category: cat._id || '', virtual: true });
    });
  return list;
}

// 打开分类页时补齐目录:先用 APP 实际数据登记一级分类,再登记二级分类
let appSubSynced = false;
async function syncAppSubcats() {
  if (!store.isAdmin || !store.apps.length) return;
  if (appSubSynced) return;
  appSubSynced = true;
  // 1) 一级分类:APP 上用到但目录里没有的
  const catNames = [...new Set(store.apps.map((a) => a.category).filter(Boolean))];
  for (const name of catNames) {
    if (store.appCategories.some((c) => c.name === name)) continue;
    try {
      const created = await api.createAppCategory({ name });
      store.appCategories.push(created);
    } catch {
      /* 已存在或接口未就绪 */
    }
  }
  // 2) 二级分类:逐个一级分类补齐
  for (const cat of store.appCategories) {
    const existing = new Set(
      store.appSubcats.filter((s) => String(s.category) === String(cat._id)).map((s) => s.name)
    );
    const used = [
      ...new Set(
        store.apps.filter((a) => a.category === cat.name).map((a) => a.subcategory).filter(Boolean)
      ),
    ];
    for (const n of used) {
      if (existing.has(n)) continue;
      try {
        const created = await api.createAppSubcategory({ name: n, category: cat._id });
        store.appSubcats.push(created);
      } catch {
        /* 已存在或接口未就绪(需重启服务) */
      }
    }
  }
}

function openAddAppSub(cat) {
  if (!cat._id) return showToast('请先登记该 APP 分类(点「登记/改名」)后再添加二级分类');
  Object.assign(appSubForm, { _id: '', name: '', categoryId: String(cat._id), categoryName: cat.name });
  appSubModalOpen.value = true;
}
function openEditAppSub(sub, cat) {
  if (!sub._id) {
    return showToast('该二级分类还没登记到目录,请重启 Node 服务后会自动登记');
  }
  Object.assign(appSubForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category), categoryName: cat.name });
  appSubModalOpen.value = true;
}
async function saveAppSub() {
  const name = appSubForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (appSubForm._id) {
      const old = store.appSubcats.find((x) => x._id === appSubForm._id);
      const updated = await api.updateAppSubcategory(appSubForm._id, { name });
      const i = store.appSubcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.appSubcats[i] = updated;
      if (old && old.name !== updated.name) {
        store.apps.forEach((a) => {
          if (a.category === appSubForm.categoryName && a.subcategory === old.name) a.subcategory = updated.name;
        });
        adminApps.value.forEach((a) => {
          if (a.category === appSubForm.categoryName && a.subcategory === old.name) a.subcategory = updated.name;
        });
      }
    } else {
      const created = await api.createAppSubcategory({ name, category: appSubForm.categoryId });
      store.appSubcats.push(created);
    }
    appSubModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? 'APP 二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeAppSub(sub, cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除 APP 二级分类',
    message: `删除「${sub.name}」后,该分类下 APP 的二级分类会被清空(APP 本身保留)。确定吗?`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteAppSubcategory(sub._id);
    store.appSubcats = store.appSubcats.filter((x) => x._id !== sub._id);
    store.apps.forEach((a) => {
      if (a.category === cat.name && a.subcategory === sub.name) a.subcategory = '';
    });
    adminApps.value.forEach((a) => {
      if (a.category === cat.name && a.subcategory === sub.name) a.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? 'APP 二级分类接口未生效,请重启 Node 服务后再试' : e.message);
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
const LOG_ICON = { site: '🌐', cat: '📂', ad: '📢', app: '📱', import: '📥' };
const LOG_KIND = { site: '网站', cat: '分类', ad: '广告', app: 'APP', import: '书签导入' };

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
    } else if (rec.kind === 'app') {
      for (const id of rec.ids) await run(() => api.deleteApp(id));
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
        <button v-for="t in [['sites','网站'],['cats','分类'],['ads','广告'],['apps','APP'],['comments','评论'],['import','导入'],['log','记录'],['account','账号']]" :key="t[0]"
          class="tab" :class="{ active: tab === t[0] }" @click="tab = t[0]">{{ t[1] }}</button>
      </div>

      <!-- 网站 -->
      <div v-if="tab === 'sites'" class="pane">
        <div class="pane-head bar-head">
          <SelectMenu v-model="filterCat" class="slim" :options="filterOptions" placeholder="全部分类" />
          <span class="hint bar-hint" title="同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新">
            同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新
          </span>
          <button class="btn primary bar-add" @click="openAddSite(filterCatId)">＋ 添加网站</button>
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
                  <span v-if="s.subcategory" class="sub-badge">{{ s.subcategory }}</span>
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

      <!-- 分类:网站分类 + APP 分类 同页展示 -->
      <div v-if="tab === 'cats'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint" title="网站分类与 APP 分类混排在一起,拖拽 ⋮⋮ 决定首页各区块的先后顺序;每行下方可维护二级分类">
            网站分类 + APP 分类混排,拖拽 ⋮⋮ 决定首页区块顺序
          </span>
          <button class="btn primary bar-add" @click="openAddCat()">＋ 添加分类</button>
        </div>
        <div class="pane-body">
          <div class="list">
            <template v-for="s in homeSections" :key="s.key">
              <div class="item" :class="[s.type === 'cat' ? 'cat-item' : 'app-cat-item', { dragging: draggingId === s.key }]"
                data-drag-kind="layout" :data-drag-id="s.key"
                @pointerdown="onRowPointerDown($event, 'layout', { _id: s.key })"
              >
                <span class="drag-handle" title="拖拽调整首页区块顺序">⋮⋮</span>
                <span class="cat-badge">
                  <template v-if="s.type === 'cat'">
                    <img v-if="s.cat.image" :src="s.cat.image" alt="" referrerpolicy="no-referrer" />
                    <template v-else>{{ s.cat.icon }}</template>
                  </template>
                  <template v-else>
                    <img v-if="s.meta.icon" :src="s.meta.icon" alt="" referrerpolicy="no-referrer" />
                    <template v-else>{{ s.meta.emoji || '📱' }}</template>
                  </template>
                </span>
                <div class="meta">
                  <b>{{ s.type === 'cat' ? s.cat.name : s.name }}</b>
                  <span class="url">
                    <template v-if="s.type === 'cat'">{{ s.cat.description || '—' }}</template>
                    <template v-else>
                      {{ appCountOf(s.name) }} 个 APP<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                  </span>
                </div>
                <span class="cnt-badge">{{ s.type === 'cat' ? `${s.cat.siteCount || 0} 个网站` : 'APP 分类' }}</span>
                <div class="ops">
                  <button class="btn small" @click="s.type === 'cat' ? openEditCat(s.cat) : openEditAppCat(s.meta)">
                    {{ s.type === 'cat' ? '编辑' : (s.meta._id ? '编辑' : '登记/改名') }}
                  </button>
                  <button v-if="s.type === 'cat' || s.meta._id" class="btn small danger"
                    @click="s.type === 'cat' ? removeCat(s.cat) : removeAppCat(s.meta)">删除</button>
                </div>
              </div>

              <!-- 该分类下的二级分类:点击改名,× 删除,＋ 新增 -->
              <div class="sub-line">
                <span class="sub-line-label">二级分类</span>
                <template v-if="s.type === 'cat'">
                  <button
                    v-for="sub in subsOf(s.cat._id)" :key="sub._id" class="sub-pill"
                    :title="`点击重命名「${sub.name}」`" @click="openEditSub(sub)"
                  >
                    {{ sub.name }}<i class="x" title="删除该二级分类" @click.stop="removeSub(sub)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddSub(s.cat)">＋ 添加二级分类</button>
                </template>
                <template v-else>
                  <button
                    v-for="sub in appSubPills(s.meta)" :key="sub.name" class="sub-pill"
                    :class="{ virtual: sub.virtual }"
                    :title="sub.virtual ? '尚未登记到目录(重启服务后自动登记)' : `点击重命名「${sub.name}」`"
                    @click="openEditAppSub(sub, s.meta)"
                  >
                    {{ sub.name }}<i v-if="!sub.virtual" class="x" title="删除该二级分类" @click.stop="removeAppSub(sub, s.meta)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddAppSub(s.meta)">＋ 添加二级分类</button>
                </template>
              </div>
            </template>
            <div v-if="!homeSections.length" class="empty">还没有分类,点右上角「＋ 添加分类」创建</div>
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

      <!-- APP 推荐 -->
      <div v-if="tab === 'apps'" class="pane">
        <div class="pane-head bar-head">
          <SelectMenu v-model="appCatFilter" class="slim" :options="appFilterOptions" placeholder="全部分类" />
          <span class="hint bar-hint" title="APP 分类可自定义(在表单里直接输入新分类名即可);支持上传多张运行截图">
            APP 分类可自定义;支持多张运行截图,详情页可横向滚动查看
          </span>
          <button class="btn primary bar-add" @click="openAddApp()">＋ 添加 APP</button>
        </div>
        <div class="pane-body">
          <div class="list">
            <div v-for="a in filteredApps" :key="a._id" class="item app-row"
              data-drag-kind="app" :data-drag-id="a._id"
              :class="{ dragging: draggingId === a._id }"
              @pointerdown="onRowPointerDown($event, 'app', a)"
            >
              <span class="drag-handle" title="拖拽排序">⋮⋮</span>
              <span class="mini-thumb">
                <img v-if="a.icon" :src="a.icon" alt="" referrerpolicy="no-referrer" />
                <span v-else class="fb">{{ (a.name || '?').charAt(0).toUpperCase() }}</span>
              </span>
              <div class="meta">
                <b>{{ a.name }}</b>
                <span class="url">
                  <em :class="a.subcategory || a.category ? 'app-cat' : 'app-cat none'">{{ a.subcategory || a.category || '未分类' }}</em>
                  · {{ PLATFORM_LABEL[a.platform] || 'Android' }}<template v-if="a.version"> · v{{ a.version }}</template>
                  · {{ (a.screenshots || []).length }} 张截图 · {{ a.clicks || 0 }} 次下载
                </span>
              </div>
              <button class="btn small" :class="{ 'toggle-on': a.enabled, 'toggle-off': !a.enabled }" @click="toggleAppEnabled(a)">
                {{ a.enabled ? '已上线' : '已停用' }}
              </button>
              <div class="ops">
                <button class="btn small" @click="openEditApp(a)">编辑</button>
                <button class="btn small danger" @click="removeApp(a)">删除</button>
              </div>
            </div>
            <div v-if="appsErr" class="empty">
              无法加载 APP 数据:{{ appsErr }}<br />
              <span class="hint">如果是刚更新代码,请重启 Node 服务后再试</span>
            </div>
            <div v-else-if="!filteredApps.length" class="empty">
              {{ adminApps.length ? '该分类下还没有 APP' : '还没有推荐 APP,点击右上角按钮添加' }}
            </div>
          </div>
        </div>
      </div>

      <!-- 评论管理 -->
      <div v-if="tab === 'comments'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint">管理全站评论(含回复),可审核、删除不当内容</span>
          <button
            class="btn" :class="{ primary: cmOnlyPending }"
            :disabled="!cmPendingCount"
            @click="cmOnlyPending = !cmOnlyPending"
          >待审核 {{ cmPendingCount }}</button>
          <button class="btn" @click="openCommentSettings">⚙ 设置</button>
          <button class="btn bar-add" @click="loadComments">↻ 刷新</button>
        </div>
        <div class="pane-body">
          <div v-if="commentsLoading" class="cm-loading">评论加载中…</div>
          <div v-else-if="!comments.length" class="empty">暂无评论</div>
          <div v-else-if="!cmVisible.length" class="empty">没有待审核的评论</div>
          <div v-else class="cm-list">
            <div v-for="c in cmVisible" :key="c._id" class="cm-row" :class="{ 'cm-pending': c.status === 'pending' }">
              <div class="cm-main">
                <div class="cm-meta">
                  <span class="cm-target">{{ c.targetType === 'site' ? '网站' : 'APP' }} · {{ c.targetName }}</span>
                  <span class="cm-author">{{ c.author }}</span>
                  <span v-if="c.replyTo" class="cm-reply">回复 @{{ c.replyTo }}</span>
                  <span v-if="c.isAdmin" class="cm-admin">管理员</span>
                  <span v-if="c.status === 'pending'" class="cm-pending-badge">待审核</span>
                  <span v-if="c.email" class="cm-email" :title="c.email">✉ {{ c.email }}</span>
                  <span v-if="c.ip" class="cm-ip" :title="c.ip">IP {{ c.ip }}</span>
                  <span class="cm-time">{{ commentTime(c.createdAt) }}</span>
                </div>
                <p class="cm-content">{{ c.content }}</p>
              </div>
              <div class="cm-ops">
                <button v-if="c.status === 'pending'" class="btn small primary" @click="approveComment(c)">通过</button>
                <button v-if="c.status === 'pending'" class="btn small" @click="rejectComment(c)">驳回</button>
                <button v-else class="btn danger small" @click="deleteComment(c)">删除</button>
              </div>
            </div>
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

  <!-- 网站表单模态(左侧表单 + 右侧实时预览;点遮罩不关闭) -->
  <div v-if="siteModalOpen" class="overlay">
    <div class="modal site-modal">
      <div class="site-form">
        <h3>{{ siteForm._id ? '编辑网站' : '添加网站' }}</h3>

        <div class="row">
          <div class="field" style="flex: 1; min-width: 0">
            <label>分类</label>
            <SelectMenu v-model="siteFormCat" :options="catOptions" placeholder="选择分类" />
          </div>
          <div class="field" style="flex: 1; min-width: 0">
            <label>二级分类</label>
            <SelectMenu
              v-model="siteForm.subcategory" :options="siteSubSelectOptions"
              :placeholder="siteFormCat ? '选择二级分类' : '请先选择分类'"
            />
          </div>
        </div>
        <p class="hint" style="margin: -6px 0 2px">
          分类 / 二级分类都在「分类」标签里统一增删改;想新增请到那里操作
        </p>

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
          <div class="label-row">
            <label>详情介绍(Markdown,可选)</label>
            <button type="button" class="btn small md-open-btn" @click="openMdEditor('site')">✎ 编辑器</button>
          </div>
          <textarea
            v-model="siteForm.details" class="input" rows="6" maxlength="10000"
            placeholder="支持 Markdown:## 标题、- 列表、> 引用、**粗体**、[链接](https://example.com)"
            @dblclick="openMdEditor('site')"
          />
          <p class="hint" style="margin: 6px 0 0">
            详情页「网站详情」区块会渲染这块内容;双击输入框也可打开编辑器
          </p>
        </div>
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
                <span v-if="pvCat" class="pv-chip accent">
                  <img v-if="pvCat.image" :src="pvCat.image" alt="" class="pv-chip-ic" referrerpolicy="no-referrer" />
                  <template v-else>{{ pvCat.icon }}</template>
                  {{ pvCat.name }}
                </span>
                <span
                  v-for="t in sitePreview.tags" :key="t" class="pv-chip"
                  :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
                >{{ t }}</span>
                <span v-if="sitePreview.subcategory" class="pv-chip">{{ sitePreview.subcategory }}</span>
                <span class="pv-chip">🔗 {{ pvHost }}</span>
              </div>
            </div>
          </div>

          <template v-if="sitePreviewDetails">
            <div class="pv-cap">网站详情(Markdown)</div>
            <div class="pv-md md-doc" v-html="sitePreviewDetails"></div>
          </template>
          <div v-else class="pv-noshot">填写「详情介绍」后,这里会实时渲染 Markdown</div>

          <div v-if="sitePreview.needVerify && !sitePreview.screenshot" class="pv-shot pv-noshot" style="text-align: center; padding: 14px 10px;">
            🔒 该站点有访问验证<br />详情页显示「需自行查看」引导卡片
          </div>
          <div v-else-if="sitePreview.screenshot && pvShotOk" class="pv-shot">
            <img :src="sitePreview.screenshot" alt="网站截图" @error="pvShotOk = false" />
          </div>
          <div v-else-if="!sitePreview.screenshot && !pvShotOk" class="pv-noshot">截图服务暂不可用,已隐藏</div>
          <div v-else-if="!sitePreview.screenshot" class="pv-noshot">留空时详情页会自动生成站点截图</div>
        </div>
      </div>
    </div>
  </div>

  <!-- 分类表单模态(点遮罩不关闭) -->
  <div v-if="catModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ catForm._id ? '编辑分类' : '添加分类' }}</h3>

      <!-- 新增时选择类型:网站分类 / APP 分类 -->
      <div v-if="!catForm._id" class="field">
        <label>分类类型</label>
        <SelectMenu v-model="catFormType" :options="catFormTypeOptions" />
      </div>

      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="catForm.icon" class="input" maxlength="8" :placeholder="catFormType === 'app' ? '📱' : '📁'" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input v-model="catForm.name" class="input" maxlength="30" placeholder="分类名称" />
        </div>
      </div>

      <div class="field">
        <label>描述(可选)</label>
        <input v-model="catForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>

      <!-- 网站 / APP 分类都支持上传图片图标(优先于 emoji 显示) -->
      <div class="field">
        <label>图标图片(可选,填了优先显示图片;留空用上面的 emoji)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="catForm.iconUrl || '未设置'">
            <img v-if="catForm.iconUrl" :key="catForm.iconUrl" :src="catForm.iconUrl" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ catForm.icon || '📁' }}</span>
          </span>
          <input v-model="catForm.iconUrl" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: catIconUploading }">
            {{ catIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="catIconUploading" @change="onPickCatIcon" />
          </label>
        </div>
      </div>

      <p class="hint">
        {{ catForm._id
          ? '修改网站分类的名称/图标/描述,首页侧栏同步更新'
          : (catFormType === 'app'
            ? 'APP 分类独立于网站分类,首页 APP 区块与 APP 表单的分类下拉都取自这里'
            : '网站分类用于首页网站分组,创建后可在列表里维护二级分类') }}
      </p>

      <div class="actions">
        <button class="btn" @click="catModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!catForm.name.trim()" @click="saveCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 广告表单模态(左侧表单 + 右侧实时效果图;点遮罩不关闭) -->
  <div v-if="adModalOpen" class="overlay">
    <div class="modal ad-modal">
      <div class="ad-form">
        <h3>{{ adForm._id ? '编辑广告' : '添加广告' }}</h3>
        <div class="field"><label>名称(仅备注,不对外显示)</label><input v-model="adForm.name" class="input" placeholder="如:首页横幅-推广A" /></div>
        <div class="row" style="margin-bottom: 0; align-items: flex-start">
          <div class="field" style="flex: 1; min-width: 0">
            <label>显示页面</label>
            <SelectMenu v-model="adPage" :options="AD_PAGE_OPTIONS" />
          </div>
          <div class="field" style="flex: 1; min-width: 0">
            <label>显示位置</label>
            <SelectMenu v-model="adForm.position" :options="adPosOptions" />
          </div>
        </div>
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
          <span class="ad-preview-pos">
            {{ adPage === 'detail' ? '详情页' : '首页' }} · {{ POS_LABEL[adForm.position] }}
          </span>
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

  <!-- 二级分类表单模态(点遮罩不关闭) -->
  <div v-if="subModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ subForm._id ? '重命名二级分类' : '添加二级分类' }}</h3>
      <div class="field">
        <label>名称(该分类下唯一)</label>
        <input
          v-model="subForm.name" class="input" maxlength="30"
          placeholder="如:代码托管 / 包管理 / 算法刷题"
          @keydown.enter="saveSub"
        />
      </div>
      <p class="hint">添加后可在「网站」编辑里选择;重命名会同步更新已有网站的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="subModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!subForm.name.trim()" @click="saveSub">保存</button>
      </div>
    </div>
  </div>

  <!-- APP 二级分类表单模态(点遮罩不关闭) -->
  <div v-if="appSubModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ appSubForm._id ? '重命名 APP 二级分类' : '添加 APP 二级分类' }}</h3>
      <div class="field">
        <label>所属分类</label>
        <input class="input" :value="appSubForm.categoryName" readonly />
      </div>
      <div class="field">
        <label>名称(同一级分类下唯一)</label>
        <input
          v-model="appSubForm.name" class="input" maxlength="30"
          placeholder="如:笔记 / 修图 / 播放器"
          @keydown.enter="saveAppSub"
        />
      </div>
      <p class="hint">重命名会同步更新已有 APP 的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="appSubModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!appSubForm.name.trim()" @click="saveAppSub">保存</button>
      </div>
    </div>
  </div>

  <!-- APP 分类表单模态(点遮罩不关闭) -->
  <div v-if="appCatModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ appCatForm._id ? '编辑 APP 分类' : '添加 APP 分类' }}</h3>

      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="appCatForm.emoji" class="input" maxlength="8" placeholder="📱" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input
            v-model="appCatForm.name" class="input" maxlength="30"
            placeholder="分类名称"
            @keydown.enter="saveAppCat"
          />
        </div>
      </div>

      <div class="field">
        <label>描述(可选)</label>
        <input v-model="appCatForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>

      <div class="field">
        <label>图标图片(可选,填了优先显示图片;留空用上面的 emoji)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="appCatForm.icon || '未设置'">
            <img v-if="appCatForm.icon" :key="appCatForm.icon" :src="appCatForm.icon" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ appCatForm.emoji || '📱' }}</span>
          </span>
          <input v-model="appCatForm.icon" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: appCatIconUploading }" title="上传本地图片(≤4MB)">
            {{ appCatIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="appCatIconUploading" @change="onPickAppCatIcon" />
          </label>
        </div>
      </div>

      <p class="hint">APP 分类独立于网站分类;重命名会同步更新已有 APP 的分类。</p>
      <div class="actions">
        <button class="btn" @click="appCatModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!appCatForm.name.trim()" @click="saveAppCat">保存</button>
      </div>
    </div>
  </div>

  <!-- APP 表单模态(左侧表单 + 右侧实时预览;点遮罩不关闭,避免误触丢内容) -->
  <div v-if="appModalOpen" class="overlay">
    <div class="modal app-modal">
      <div class="app-form">
        <h3>{{ appForm._id ? '编辑 APP' : '添加 APP' }}</h3>

        <div class="field"><label>名称</label><input v-model="appForm.name" class="input" maxlength="60" placeholder="APP 名称" /></div>

        <div class="row">
          <div class="field" style="flex: 1; min-width: 0">
            <label>分类</label>
            <SelectMenu v-model="appForm.category" :options="appCatSelectOptions" placeholder="选择 APP 分类" />
          </div>
          <div class="field" style="flex: 1; min-width: 0">
            <label>二级分类</label>
            <SelectMenu
              v-model="appForm.subcategory" :options="appSubSelectOptions"
              :placeholder="appForm.category ? '选择二级分类' : '请先选择分类'"
            />
          </div>
        </div>
        <p class="hint" style="margin: -6px 0 2px">
          分类 / 二级分类都在「分类 → APP 分类」里统一增删改;想新增请到那里操作
        </p>

        <div class="field">
          <label>图标 URL(可选,留空显示名称首字)</label>
          <div class="row icon-row">
            <span class="icon-preview" :title="appForm.icon || '未设置'">
              <img v-if="appForm.icon" :src="appForm.icon" alt="" referrerpolicy="no-referrer" />
              <span v-else class="ph">📱</span>
            </span>
            <input v-model="appForm.icon" class="input" placeholder="https://…/icon.png" />
          </div>
        </div>

        <div class="field">
          <label>简介</label>
          <textarea v-model="appForm.description" class="input" maxlength="500" placeholder="一句话介绍这个 APP"></textarea>
        </div>

        <div class="field">
          <div class="label-row">
            <label>详情介绍(Markdown,可选)</label>
            <button type="button" class="btn small md-open-btn" @click="openMdEditor('app')">✎ 编辑器</button>
          </div>
          <textarea
            v-model="appForm.details" class="input" rows="6" maxlength="10000"
            placeholder="支持 Markdown:## 标题、- 列表、> 引用、**粗体**、[链接](https://example.com)"
            @dblclick="openMdEditor"
          />
          <p class="hint" style="margin: 6px 0 0">
            详情页会渲染这块内容;留空则不显示「应用详情」区块(双击输入框也可打开编辑器)
          </p>
        </div>

        <div class="row">
          <div class="field" style="flex: 1; min-width: 0">
            <label>平台</label>
            <SelectMenu v-model="appForm.platform" :options="PLATFORM_OPTIONS" />
          </div>
          <div class="field" style="flex: 1; min-width: 0"><label>版本</label><input v-model="appForm.version" class="input" placeholder="1.0.0" /></div>
          <div class="field" style="flex: 1; min-width: 0"><label>大小</label><input v-model="appForm.size" class="input" placeholder="32MB" /></div>
        </div>

        <div class="field"><label>下载地址(可选)</label><input v-model="appForm.downloadUrl" class="input" placeholder="https://… 或应用商店链接" /></div>

        <div class="field">
          <label>标签(回车添加,最多 8 个)</label>
          <TagInput v-model="appForm.tags" placeholder="输入标签后回车,如: 工具" />
        </div>

        <div class="field">
          <label>运行截图(可多张,详情页横向滚动查看)</label>
          <div class="row" style="margin-bottom: 8px">
            <SelectMenu v-model="appForm.orientation" :options="ORIENTATION_OPTIONS" style="width: 180px" />
            <span class="hint" style="margin: 0">截图方向决定详情页轮播的展示比例</span>
          </div>
          <div class="shot-grid">
            <div v-for="(s, i) in appForm.screenshots" :key="s + i" class="shot-thumb">
              <img :src="s" alt="" referrerpolicy="no-referrer" />
              <div class="shot-ops">
                <button class="mini" title="前移" :disabled="i === 0" @click="moveShot(i, -1)">←</button>
                <button class="mini" title="后移" :disabled="i === appForm.screenshots.length - 1" @click="moveShot(i, 1)">→</button>
                <button class="mini danger" title="移除" @click="removeShot(i)">✕</button>
              </div>
            </div>
            <label class="shot-add" :class="{ disabled: appUploading }" title="可多选图片上传">
              <span v-if="appUploading">上传中…</span>
              <span v-else>＋<br />上传截图</span>
              <input type="file" accept="image/*" multiple hidden :disabled="appUploading" @change="onPickAppShots" />
            </label>
          </div>
          <p class="hint" style="margin-top: 6px">支持多选上传,单张 ≤ 4MB;保存后可在详情页滚动查看</p>
        </div>

        <label class="ad-enabled">
          <input type="checkbox" v-model="appForm.enabled" />
          在首页「APP 推荐」中展示
        </label>

        <div class="actions">
          <button class="btn" @click="appModalOpen = false">取消</button>
          <button class="btn primary" :disabled="!appForm.name.trim()" @click="saveApp">保存</button>
        </div>
      </div>

      <div class="app-preview">
        <div class="pv-label">实时预览</div>
        <div class="pv-stage">
          <div class="pv-cap">首页卡片</div>
          <div class="pv-card-box">
            <AppCard :app="appPreview" />
          </div>

          <div class="pv-cap">详情页</div>
          <div class="pv-hero">
            <span class="pv-thumb">
              <img v-if="appPreview.icon" :src="appPreview.icon" alt="" referrerpolicy="no-referrer" />
              <span v-else class="pv-fb">{{ (appPreview.name || '?').charAt(0).toUpperCase() }}</span>
            </span>
            <div class="pv-info">
              <b>{{ appPreview.name }}</b>
              <i>{{ appPreview.description || '暂无简介' }}</i>
              <div class="pv-meta">
                <span class="pv-chip accent">{{ appPreviewPlatform }}</span>
                <span v-if="appPreview.subcategory || appPreview.category" class="pv-chip">
                  {{ appPreview.subcategory || appPreview.category }}
                </span>
                <span v-if="appPreview.version" class="pv-chip">v{{ appPreview.version }}</span>
                <span v-if="appPreview.size" class="pv-chip">{{ appPreview.size }}</span>
                <span
                  v-for="t in appPreview.tags" :key="t" class="pv-chip"
                  :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
                >{{ t }}</span>
              </div>
            </div>
          </div>

          <template v-if="appPreviewDetails">
            <div class="pv-cap">应用详情(Markdown)</div>
            <div class="pv-md md-doc" v-html="appPreviewDetails"></div>
          </template>
          <div v-else class="pv-noshot">填写「详情介绍」后,这里会实时渲染 Markdown</div>

          <template v-if="appPreview.screenshots.length">
            <div class="pv-cap">运行截图({{ appPreview.screenshots.length }} 张)</div>
            <div class="pv-shot app-shot">
              <img :src="appPreview.screenshots[0]" alt="运行截图" referrerpolicy="no-referrer" />
            </div>
          </template>
        </div>
      </div>

    </div>
  </div>

  <!-- 评论设置弹窗(点遮罩不关闭) -->
  <div v-if="settingsOpen" class="overlay">
    <div class="modal cm-settings-modal">
      <h3>评论管理设置</h3>
      <div class="field">
        <label>评论开关</label>
        <button type="button" class="btn" :class="{ primary: cmSettings.enabled }" @click="cmSettings.enabled = !cmSettings.enabled">
          {{ cmSettings.enabled ? '✅ 已开启(点击关闭)' : '⛔ 已关闭(点击开启)' }}
        </button>
      </div>
      <div class="field">
        <label>发布间隔(秒,0 表示不限制)</label>
        <input v-model.number="cmSettings.interval" class="input" type="number" min="0" max="3600" />
      </div>
      <div class="field">
        <div class="label-row">
          <label>屏蔽关键词(逗号/空格分隔)</label>
          <span class="kw-actions">
            <button type="button" class="btn small" :disabled="importingKeywords" @click="importKeywordLib">
              {{ importingKeywords ? '导入中…' : '📥 导入违规词库' }}
            </button>
            <button type="button" class="btn small" @click="openKeywordFile">查看文件</button>
          </span>
        </div>
        <input v-model="cmSettings.keywordsText" class="input" type="text" placeholder="例如:广告, 赌博, 辱骂" />
        <p class="hint" style="margin: 6px 0 0">
          已选 {{ keywordsCount }} 个词(上限 {{ KW_LIMIT }});词库在 web/public/sensitive-words.txt,可直接编辑后重新导入
        </p>
      </div>

      <div class="row">
        <div class="field" style="flex: 1; min-width: 0">
          <label>单条最多字数</label>
          <input v-model.number="cmSettings.maxLength" class="input" type="number" min="20" max="2000" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>单 IP 每小时上限(0 不限)</label>
          <input v-model.number="cmSettings.ipLimit" class="input" type="number" min="0" max="100" />
        </div>
      </div>

      <div class="cm-switches">
        <button type="button" class="cm-switch" :class="{ on: cmSettings.moderation }" @click="cmSettings.moderation = !cmSettings.moderation">
          <span class="dot" />{{ cmSettings.moderation ? '先审后发:已开启' : '先审后发:已关闭' }}
        </button>
        <button type="button" class="cm-switch" :class="{ on: cmSettings.requireEmail }" @click="cmSettings.requireEmail = !cmSettings.requireEmail">
          <span class="dot" />{{ cmSettings.requireEmail ? '必须填写邮箱:是' : '必须填写邮箱:否' }}
        </button>
        <button type="button" class="cm-switch" :class="{ on: cmSettings.blockLinks }" @click="cmSettings.blockLinks = !cmSettings.blockLinks">
          <span class="dot" />{{ cmSettings.blockLinks ? '禁止评论带链接:是' : '禁止评论带链接:否' }}
        </button>
      </div>
      <p class="hint" style="margin: 2px 0 0">
        先审后发开启后,访客新评论需在「评论」页通过审核才会展示;管理员本人发言不受限制
      </p>

      <div class="row" style="margin-top: 14px">
        <button type="button" class="btn primary" :disabled="settingsSaving" @click="saveCommentSettings">
          {{ settingsSaving ? '保存中…' : '保存设置' }}
        </button>
        <button type="button" class="btn" @click="settingsOpen = false">取消</button>
      </div>
    </div>
  </div>

  <!-- 违规词库查看(站内弹窗,不再跳浏览器打开原始 txt) -->
  <div v-if="kwFileOpen" class="overlay kw-overlay">
    <div class="kw-modal">
      <header class="kw-head">
        <b>违规词库</b>
        <span class="hint" style="margin: 0">
          web/public/sensitive-words.txt · {{ kwFileWords.length }} 个词 · {{ kwFileLines }} 行
        </span>
        <button type="button" class="btn small" @click="kwFileOpen = false">✕</button>
      </header>
      <div v-if="kwFileLoading" class="kw-body">读取中…</div>
      <pre v-else class="kw-body">{{ kwFileText }}</pre>
      <footer class="kw-foot">
        <button type="button" class="btn small" @click="reloadKeywordFile">↻ 重新读取</button>
        <button type="button" class="btn small" :disabled="!kwFileText" @click="copyKeywordFile">📋 复制全文</button>
        <button type="button" class="btn small primary" :disabled="!kwFileWords.length" @click="importKeywordLib">
          📥 合并到关键词
        </button>
        <button type="button" class="btn small" style="margin-left: auto" @click="kwFileOpen = false">关闭</button>
      </footer>
    </div>
  </div>

  <!-- 悬浮 Markdown 编辑器(网站 / APP 共用):左编辑、右预览,Teleport 到 body 避免嵌套弹窗定位问题 -->
  <Teleport to="body">
    <div v-if="mdModalOpen" class="overlay md-overlay">
      <div class="md-editor-modal">
        <header class="md-editor-head">
          <b>{{ mdTarget === 'site' ? '编辑网站详情介绍' : '编辑 APP 详情介绍' }}</b>
          <span class="hint" style="margin: 0">Markdown · 右侧实时预览 · Esc 关闭 · Ctrl/⌘+Enter 应用</span>
          <button type="button" class="btn small" @click="mdModalOpen = false">✕</button>
        </header>

        <div class="md-tools">
          <button
            v-for="t in MD_SNIPPETS" :key="t.label" type="button"
            class="btn small md-tool" :title="t.title"
            @click="insertMd(t.before, t.after, t.placeholder)"
          >{{ t.label }}</button>
          <span class="md-count">{{ mdDraft.length }} / 10000</span>
        </div>

        <div class="md-editor-body">
          <textarea
            ref="mdTextarea" v-model="mdDraft" class="md-input" maxlength="10000"
            placeholder="## 介绍&#10;> 一句话亮点&#10;&#10;### 核心特性&#10;- **特性一**:说明文字&#10;- **特性二**:说明文字"
          ></textarea>
          <div class="md-preview-pane">
            <div class="md-pane-cap">预览</div>
            <div v-if="mdDraftHtml" class="md-render md-doc" v-html="mdDraftHtml"></div>
            <div v-else class="md-render md-empty">左侧输入 Markdown,这里实时预览</div>
          </div>
        </div>

        <footer class="md-editor-foot">
          <button type="button" class="btn" @click="mdModalOpen = false">取消</button>
          <button type="button" class="btn primary" @click="applyMdEditor">应用</button>
        </footer>
      </div>
    </div>
  </Teleport>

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
  overflow: hidden;
}
.cat-badge img { width: 22px; height: 22px; object-fit: contain; }
.cnt-badge {
  flex: none; font-size: 12px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 999px; padding: 4px 10px;
}
.hint { font-size: 12.5px; color: var(--text-soft); }
.meta b { flex: none; }
.meta .url { flex: 1; min-width: 0; }
.sub-badge {
  flex: none; font-size: 11px; color: var(--accent);
  background: var(--accent-soft); border-radius: 6px; padding: 1px 6px;
}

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

/* 分类页:类型切换分段控件 */
.seg {
  display: inline-flex; flex: none; padding: 3px; gap: 3px;
  border: 1px solid var(--border); border-radius: 10px; background: var(--bg-soft);
}
.seg-btn {
  border: none; background: transparent; color: var(--text-soft);
  font-size: 12.5px; padding: 4px 10px; border-radius: 8px; cursor: pointer;
  transition: all 0.15s; white-space: nowrap;
}
.seg-btn:hover { color: var(--accent); }
.seg-btn.on {
  color: #fff; background: linear-gradient(135deg, var(--accent), var(--accent-2));
}

/* 分类列表里的二级分类管理 */
.sub-line {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  padding: 2px 0 6px 34px; margin-top: -2px;
}
.sub-line-label { font-size: 11px; color: var(--text-soft); }
.sub-pill {
  display: inline-flex; align-items: center; gap: 5px;
  border: 1px solid var(--border); background: var(--bg-soft); color: var(--accent);
  border-radius: 999px; padding: 2px 8px; font-size: 11.5px; cursor: pointer;
  transition: all 0.15s;
}
.sub-pill:hover { border-color: var(--accent); background: var(--accent-soft); }
.sub-pill.virtual { opacity: 0.6; border-style: dashed; }
.sub-pill .x { font-style: normal; color: var(--text-soft); }
.sub-pill .x:hover { color: var(--danger); }
.sub-add {
  border: 1px dashed var(--border); background: transparent; color: var(--text-soft);
  border-radius: 999px; padding: 2px 9px; font-size: 11.5px; cursor: pointer;
  transition: all 0.15s;
}
.sub-add:hover { color: var(--accent); border-color: var(--accent); }

/* APP 推荐:表单与截图上传 */
/* 左侧表单 + 右侧实时预览(首页卡片 / 详情页 / Markdown 详情) */
.app-modal {
  display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 20px;
  width: 100%; max-width: min(1040px, 94vw);
  height: min(86vh, 820px); max-height: 86vh;
  overflow: hidden; align-items: stretch;
}
.app-form { min-width: 0; height: 100%; overflow: auto; padding-right: 6px; }
.app-preview {
  display: flex; flex-direction: column; gap: 10px;
  height: 100%; overflow: auto; padding-right: 2px;
}
.app-preview .pv-card-box :deep(.app-card) { pointer-events: none; width: 100%; cursor: default; }
.app-preview .pv-card-box :deep(.app-card:hover) { transform: none; box-shadow: none; border-color: var(--border); }
.pv-md {
  font-size: 12.5px; padding: 10px 12px; border-radius: 12px;
  background: var(--card); border: 1px solid var(--border);
  max-height: 240px; overflow: auto;
}
/* Markdown 渲染排版(右侧预览 & 悬浮编辑器预览共用) */
.md-doc { line-height: 1.75; color: var(--text); }
.md-doc :deep(> :first-child) { margin-top: 0; }
.md-doc :deep(> :last-child) { margin-bottom: 0; }
.md-doc :deep(h1), .md-doc :deep(h2) { font-size: 1.15em; margin: 12px 0 6px; color: var(--accent); }
.md-doc :deep(h3) { font-size: 1.05em; margin: 10px 0 5px; color: var(--accent); }
.md-doc :deep(p) { margin: 6px 0; }
.md-doc :deep(ul), .md-doc :deep(ol) { margin: 6px 0; padding-left: 20px; }
.md-doc :deep(li) { margin: 3px 0; }
.md-doc :deep(blockquote) {
  margin: 8px 0; padding: 6px 10px;
  border-left: 3px solid var(--accent); border-radius: 0 8px 8px 0;
  background: var(--accent-soft); color: var(--text-soft);
}
.md-doc :deep(code) {
  padding: 1px 5px; border-radius: 5px;
  background: var(--bg-soft); color: var(--accent); font-size: 0.92em;
}
.md-doc :deep(pre) { background: var(--bg-soft); padding: 10px; border-radius: 8px; overflow: auto; }
.md-doc :deep(pre code) { background: none; padding: 0; }
.md-doc :deep(img) { max-width: 100%; border-radius: 8px; }
.md-doc :deep(a) { color: var(--accent); text-decoration: underline; }
.md-doc :deep(hr) { border: 0; border-top: 1px solid var(--border); margin: 10px 0; }
.md-doc :deep(table) { width: 100%; border-collapse: collapse; }
.md-doc :deep(th), .md-doc :deep(td) { border: 1px solid var(--border); padding: 4px 8px; }
.pv-shot.app-shot img { aspect-ratio: auto; max-height: 200px; object-fit: contain; background: var(--bg-soft); }

/* 字段标题行 + 打开编辑器的小按钮 */
.label-row {
  display: flex; align-items: center; justify-content: space-between;
  gap: 10px; margin-bottom: 6px;
}
.label-row label { margin-bottom: 0; }
.md-open-btn { flex: none; font-size: 12px; padding: 3px 10px; }

/* 悬浮 Markdown 编辑器 */
.md-overlay { z-index: 120; }
.md-editor-modal {
  display: flex; flex-direction: column; gap: 10px;
  width: min(1080px, 96vw); height: min(86vh, 780px);
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 18px; padding: 18px; box-shadow: var(--shadow-hover);
}
.md-editor-head { display: flex; align-items: center; gap: 10px; flex: none; }
.md-editor-head b { font-size: 15px; }
.md-editor-head .btn { margin-left: auto; }
.md-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: none; }
.md-tools .md-tool { font-size: 12px; padding: 3px 9px; }
.md-count { margin-left: auto; font-size: 11.5px; color: var(--text-soft); }
.md-editor-body {
  flex: 1; min-height: 0;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px;
}
.md-input {
  width: 100%; height: 100%; min-height: 0; resize: none;
  padding: 12px 14px; border-radius: 12px;
  border: 1px solid var(--border); background: var(--card); color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 13px; line-height: 1.75; outline: none;
}
.md-input:focus { border-color: var(--accent); }
.md-preview-pane {
  display: flex; flex-direction: column; min-height: 0;
  border: 1px solid var(--border); border-radius: 12px;
  background: var(--card); overflow: hidden;
}
.md-pane-cap {
  flex: none; padding: 6px 12px; font-size: 11.5px; color: var(--text-soft);
  border-bottom: 1px solid var(--border); background: var(--bg-soft);
}
.md-render { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px; font-size: 13px; }
.md-empty { font-size: 12.5px; color: var(--text-soft); }
.md-editor-foot { flex: none; display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 900px) {
  .md-editor-body { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
}
.app-cat { font-style: normal; color: var(--accent); }
.app-cat.none { color: var(--text-soft); }
.shot-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.shot-thumb {
  position: relative; width: 108px; height: 68px;
  border-radius: 10px; overflow: hidden;
  border: 1px solid var(--border); background: var(--bg-soft);
}
.shot-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.shot-ops {
  position: absolute; left: 0; right: 0; bottom: 0;
  display: flex; gap: 3px; padding: 3px;
  background: rgba(2, 6, 23, 0.6);
}
.shot-ops .mini {
  flex: 1; border: none; border-radius: 5px; padding: 2px 0;
  font-size: 10.5px; line-height: 1.4; color: #fff;
  background: rgba(255, 255, 255, 0.18); cursor: pointer;
}
.shot-ops .mini:hover { background: rgba(255, 255, 255, 0.3); }
.shot-ops .mini.danger { background: rgba(239, 68, 68, 0.78); }
.shot-ops .mini:disabled { opacity: 0.35; cursor: not-allowed; }
.shot-add {
  width: 108px; height: 68px; flex: none;
  display: flex; align-items: center; justify-content: center;
  text-align: center; font-size: 12px; line-height: 1.4;
  color: var(--text-soft); cursor: pointer;
  border: 1px dashed var(--border); border-radius: 10px;
  transition: all 0.15s;
}
.shot-add:hover { border-color: var(--accent); color: var(--accent); }
.shot-add.disabled { opacity: 0.6; pointer-events: none; }

/* 首页区块顺序(折叠区) */
.mix-box {
  margin-top: 18px; padding-top: 12px;
  border-top: 1px dashed var(--border);
}
.mix-box > summary {
  display: flex; align-items: center; gap: 8px;
  font-size: 13px; color: var(--text-soft); cursor: pointer;
  list-style: none;
}
.mix-box > summary::-webkit-details-marker { display: none; }
.mix-box > summary::before { content: '▸'; font-size: 11px; }
.mix-box[open] > summary::before { content: '▾'; }
.mix-box[open] > summary { color: var(--text); }
.mix-box > summary em { font-style: normal; font-size: 12px; }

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

/* 网站表单:左侧表单 + 右侧实时预览(首页卡片 + 详情页 + Markdown 详情) */
.site-modal {
  display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 20px;
  width: 100%; max-width: min(1040px, 94vw);
  height: min(86vh, 820px); max-height: 86vh;
  overflow: hidden; align-items: stretch;
}
.site-form { min-width: 0; height: 100%; overflow: auto; padding-right: 6px; }
.site-preview {
  display: flex; flex-direction: column; gap: 10px;
  height: 100%; overflow: auto; padding-right: 2px;
}
/* 表单很长时,取消/保存固定在左栏底部 */
.site-form .actions,
.app-form .actions {
  position: sticky; bottom: 0; z-index: 1;
  margin-top: 18px; padding: 10px 0 2px;
  background: var(--panel-solid);
}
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
.pv-chip-ic { width: 12px; height: 12px; object-fit: contain; vertical-align: -2px; margin-right: 2px; }
.pv-shot { border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
.pv-shot img { width: 100%; display: block; aspect-ratio: 16 / 9; object-fit: cover; object-position: top; }
.pv-noshot { font-size: 11.5px; color: var(--text-soft); }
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

/* 评论管理 */
.cm-loading { text-align: center; padding: 40px 0; color: var(--text-soft); font-size: 13px; }
.cm-list { display: flex; flex-direction: column; gap: 10px; }
.cm-row {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 14px; border: 1px solid var(--border);
  border-radius: 12px; background: var(--panel-solid);
}
.cm-main { flex: 1; min-width: 0; }
.cm-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }
.cm-target { color: var(--accent); font-weight: 600; }
.cm-author { color: var(--text); font-weight: 600; }
.cm-reply, .cm-time { color: var(--text-soft); }
.cm-admin { padding: 1px 6px; border-radius: 6px; background: var(--accent-soft); color: var(--accent); }
.cm-content {
  margin: 7px 0 0; font-size: 13px; color: var(--text);
  line-height: 1.6; white-space: pre-wrap; word-break: break-word;
}
.cm-row.cm-pending { border-color: color-mix(in srgb, #f59e0b 45%, var(--border)); background: color-mix(in srgb, #f59e0b 6%, var(--panel-solid)); }
.cm-pending-badge {
  padding: 1px 7px; border-radius: 6px; font-size: 11px;
  background: color-mix(in srgb, #f59e0b 18%, transparent); color: #b45309;
}
.cm-email, .cm-ip {
  font-size: 11.5px; color: var(--text-soft);
  max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cm-ops { display: flex; flex-direction: column; gap: 6px; flex: none; }
.cm-switches { display: flex; flex-wrap: wrap; gap: 8px; }
.cm-switch {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 11px; border-radius: 9px; cursor: pointer;
  border: 1px solid var(--border); background: var(--bg-soft);
  color: var(--text-soft); font-size: 12.5px; transition: all 0.15s;
}
.cm-switch .dot {
  width: 8px; height: 8px; border-radius: 50%;
  background: var(--text-soft); opacity: 0.5;
}
.cm-switch.on {
  border-color: var(--accent); color: var(--accent);
  background: var(--accent-soft);
}
.cm-switch.on .dot { background: var(--accent); opacity: 1; }
.kw-actions { display: inline-flex; gap: 8px; align-items: center; }
.kw-actions .btn { font-size: 12px; padding: 3px 10px; text-decoration: none; }

/* 违规词库查看弹窗 */
.kw-overlay { z-index: 122; }
.kw-modal {
  display: flex; flex-direction: column; gap: 10px;
  width: min(760px, 94vw); max-height: 82vh; padding: 18px;
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 18px; box-shadow: var(--shadow-hover);
}
.kw-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.kw-head .btn { margin-left: auto; }
.kw-body {
  flex: 1; min-height: 120px; margin: 0; overflow: auto;
  white-space: pre-wrap; word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px; line-height: 1.75; color: var(--text);
  background: var(--bg-soft); border: 1px solid var(--border);
  border-radius: 12px; padding: 12px 14px;
}
.kw-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* 窄屏:网站 / APP 表单改成单栏,整块弹窗滚动(放在最后保证覆盖上面的固定高度) */
@media (max-width: 900px) {
  .app-modal, .site-modal {
    grid-template-columns: 1fr; height: auto; max-height: 86vh; overflow: auto;
  }
  .app-form, .site-form { height: auto; overflow: visible; padding-right: 0; }
  .app-preview, .site-preview { height: auto; max-height: none; overflow: visible; }
  .app-form .actions, .site-form .actions { position: static; }
}
</style>
