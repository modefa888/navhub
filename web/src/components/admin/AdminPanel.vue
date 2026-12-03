<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount, h } from 'vue';
import { store, homeSections, showToast, loadData, logout, navigate } from '../../store.js';
import {
  normalizeSections as normalizeSectionsBase,
  normalizeHiddenSections,
  sameSectionOrder,
  sameHiddenSections,
} from '../../utils/sectionOrder.js';
import { CATEGORY_TYPES } from '../../utils/categoryRoute.js';
import SelectMenu from '../common/SelectMenu.vue';
import ConfirmDialog from '../common/ConfirmDialog.vue';
import AdZone from '../ads/AdZone.vue';
import AdPreviewItem from '../ads/AdPreviewItem.vue';
import SiteCard from '../sites/SiteCard.vue';
import AppCard from '../apps/AppCard.vue';
import MediaAdmin from './MediaAdmin.vue';
import ArticleAdmin from './ArticleAdmin.vue';
import BookAdmin from './BookAdmin.vue';
import PhotoAdmin from './PhotoAdmin.vue';
import CustomPageAdmin from './CustomPageAdmin.vue';
import ImageBedAdmin from './ImageBedAdmin.vue';
import TagInput from '../common/TagInput.vue';
import NetdiskPasswordModal from '../common/NetdiskPasswordModal.vue';
import { marked } from 'marked';
import { api, getToken } from '../../api.js';
import { tagColor } from '../../utils/tagcolor.js';
import { cardAdOnPage } from '../../utils/cardAdScope.js';
import { chinaProvinces, chinaJd, chinaSouthFrame, chinaSouthJd, normalizeProvince, PROVINCE_LABELS } from '../../utils/chinaMap.js';

const emit = defineEmits(['close']);
// page=true:作为独立页面渲染(设置页);false:右侧抽屉(未再使用,保留兼容)
const props = defineProps({ page: { type: Boolean, default: false } });
// 当前模块:写入 localStorage,刷新 /settings 后自动恢复到上次打开的模块(如 APP)
const ADMIN_TAB_KEY = 'navhub_admin_tab';
const VALID_TABS = ['sites', 'cats', 'ads', 'apps', 'media', 'articles', 'books', 'photos', 'pages', 'comments', 'import', 'log', 'dash', 'wap', 'account', 'images'];
function readSavedTab() {
  try {
    const saved = localStorage.getItem(ADMIN_TAB_KEY);
    return VALID_TABS.includes(saved) ? saved : 'sites';
  } catch { return 'sites'; }
}
const tab = ref(readSavedTab());
watch(tab, (v) => {
  try { localStorage.setItem(ADMIN_TAB_KEY, v); } catch { /* 隐私模式忽略 */ }
});
const filterCat = ref('');
const siteSearch = ref('');
const mediaAdminRef = ref(null);
const articleAdminRef = ref(null);
const bookAdminRef = ref(null);
const photoAdminRef = ref(null);
const imageBedRef = ref(null);

// 评论管理
const comments = ref([]);
const commentsLoading = ref(false);
// 访客环境:设备图标 + 详情展开(UA / 来源页 / 分辨率 / 访客标识)
const cmEnvOpen = ref({});
const CM_DEVICE_ICON = { desktop: '💻', mobile: '📱', tablet: '💻', bot: '🤖', unknown: '❔' };
const cmDeviceIcon = (c) => CM_DEVICE_ICON[c.deviceKey] || '💻';
// 评论所属目标类型展示名（含自定义页面）
const COMMENT_TARGET_LABEL = { site: '网站', app: 'APP', media: '影视', article: '文章', book: '图书', photo: '写真', customPage: '自定义页面' };
// 「已恢复显示」的悬浮提示:什么时候、被谁重新放出来的
function cmRestoredTitle(c) {
  const t = c.restoredAt ? new Date(c.restoredAt).toLocaleString('zh-CN', { hour12: false }) : '';
  return `${t}${c.restoredBy ? ` 由 ${c.restoredBy} ` : ' '}恢复显示`;
}
function toggleCmEnv(id) {
  cmEnvOpen.value[id] = !cmEnvOpen.value[id];
}
function cmReferer(v = '') {
  if (!v) return '直接访问 / 站内跳转';
  try {
    const u = new URL(v);
    return `${u.host}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 80);
  } catch {
    return String(v).slice(0, 80);
  }
}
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
watch(tab, (v) => {
  if (v === 'comments') loadComments();
  if (v === 'log') { loadOpLogs(true); loadDailyStats(); }
  if (v === 'dash') loadData(true);
  if (v === 'wap') loadWapStats();
  if (v === 'media') mediaAdminRef.value?.load();
  if (v === 'articles') articleAdminRef.value?.load();
  if (v === 'books') bookAdminRef.value?.load();
  if (v === 'photos') photoAdminRef.value?.load();
  if (v === 'images') imageBedRef.value?.load();
});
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
  hideModule: false,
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
    cmSettings.hideModule = s.hideModule === true;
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
      hideModule: cmSettings.hideModule,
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

// APP 条目的独立网盘加密(新建未保存时弹窗会提示先保存)
const appNdOpen = ref(false);
function openNetdiskSettings() { appNdOpen.value = true; }

// 评论审核:全部 / 待审核 / 已隐藏 三种视图
const cmFilter = ref('all');
// 按单个目标(网页/APP/影视/…)查看:值为 `${type}:${id}`,空表示全站
const cmTarget = ref('');
const cmQuery = ref('');
const cmTargetKey = (c) => `${c.targetType}:${c.targetId}`;
// 有评论的目标清单,按评论数从多到少,方便直接定位某个网页
const cmTargets = computed(() => {
  const map = new Map();
  comments.value.forEach((c) => {
    const key = cmTargetKey(c);
    const item = map.get(key) || {
      value: key,
      name: c.targetName || '已删除',
      type: COMMENT_TARGET_LABEL[c.targetType] || c.targetType,
      count: 0,
    };
    item.count++;
    map.set(key, item);
  });
  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
    .map((x) => ({ ...x, label: `${COMMENT_TARGET_ICON[x.type] || '💬'} ${x.type} · ${x.name} (${x.count})` }));
});
const COMMENT_TARGET_ICON = {
  网站: '🌐', APP: '📱', 影视: '🎬', 文章: '📰', 图书: '📚', 自定义页面: '📄',
};
const cmTargetOptions = computed(() => [
  { value: '', label: '🌐 全部网页' },
  ...cmTargets.value,
]);
const cmScoped = computed(() => {
  const q = cmQuery.value.trim().toLowerCase();
  return comments.value.filter((c) => {
    if (cmTarget.value && cmTargetKey(c) !== cmTarget.value) return false;
    if (!q) return true;
    return [c.author, c.content, c.targetName, c.email, c.ip, c.replyTo]
      .some((v) => String(v || '').toLowerCase().includes(q));
  });
});
const cmPendingCount = computed(() => cmScoped.value.filter((c) => c.status === 'pending').length);
const cmHiddenCount = computed(() => cmScoped.value.filter((c) => c.status === 'hidden').length);
const cmVisible = computed(() =>
  cmFilter.value === 'all' ? cmScoped.value : cmScoped.value.filter((c) => c.status === cmFilter.value)
);
const cmEmptyText = computed(() => {
  if (!comments.value.length) return '暂无评论';
  if (cmTarget.value || cmQuery.value.trim()) return '该网页/关键词下没有匹配的评论';
  if (cmFilter.value === 'pending') return '没有待审核的评论';
  if (cmFilter.value === 'hidden') return '没有已隐藏的评论';
  return '暂无评论';
});
function focusCmTarget(c) {
  cmTarget.value = cmTargetKey(c);
  cmFilter.value = 'all';
  cmQuery.value = '';
}
async function setCommentStatus(c, status, okText) {
  try {
    const updated = await api.setCommentStatus(c._id, status);
    Object.assign(c, updated);
    // 当前筛选视图里已经没有它了(如「已隐藏」里点了恢复显示),自动回到全部
    if (cmFilter.value !== 'all' && cmFilter.value !== status) cmFilter.value = 'all';
    showToast(okText);
  } catch (e) {
    showToast(e.message || '操作失败');
  }
}
async function approveComment(c) {
  await setCommentStatus(c, 'approved', '已通过审核');
}
async function restoreComment(c) {
  await setCommentStatus(c, 'approved', '已恢复显示');
}
async function hideComment(c) {
  await setCommentStatus(c, 'hidden', '已隐藏,前台不再展示');
}
async function rejectComment(c) {
  await deleteComment(c);
}

function onBackdrop() {
  if (!props.page) emit('close');
}

/* ===== 数据备份(JSON):网站 / APP / 影视 / 广告 的导出与导入 ===== */
const KIND_LABEL = { sites: '网站', apps: 'APP', media: '影视', articles: '文章', books: '图书', photos: '写真', customPages: '自定义页面', ads: '广告' };
const jsonModeOptions = [
  { value: 'merge', label: '合并模式(跳过已存在)' },
  { value: 'replace', label: '覆盖模式(清空后导入)' },
];
const jsonImporting = ref(false);
const jsonImport = reactive({ file: '', kind: '', items: [], categories: [], count: 0, mode: 'merge' });
const jsonImportResult = ref('');
const jsonFileName = computed(() => `navhub-${jsonImport.kind}-${new Date().toISOString().slice(0, 10)}.json`);

/* ===== 导出备份:右下角悬浮进度,生成完成后确认才下载 ===== */
const EXPORT_META = {
  sites: { label: '网站数据', icon: '🌐', desc: '网站、分类与访问统计' },
  apps: { label: 'APP 数据', icon: '📱', desc: '应用、分类与截图信息' },
  media: { label: '影视分享数据', icon: '🎬', desc: '影视条目、分类、海报与分享链接' },
  articles: { label: '文章数据', icon: '📰', desc: '文章、分类、封面与正文' },
  books: { label: '图书数据', icon: '📚', desc: '图书、分类、封面与元数据' },
  photos: { label: '写真数据', icon: '📷', desc: '写真、分类、图集与拍摄信息' },
  customPages: { label: '自定义页面数据', icon: '🧩', desc: '页面路径、区块顺序与各块填写的数据' },
  ads: { label: '广告数据', icon: '📣', desc: '广告位、投放内容与排序' },
};
const exportKinds = Object.entries(EXPORT_META).map(([value, meta]) => ({ value, ...meta }));
const exportTask = reactive({
  open: false,
  status: 'idle', // preparing | streaming | ready | error
  kind: '',
  label: '',
  icon: '',
  fileName: '',
  progress: 0,
  loaded: 0,
  total: 0,
  blob: null,
  message: '',
});
let exportController = null;
let exportObjectUrl = '';
const exportDockRef = ref(null);   // 内嵌进度卡:开始导出时滚到可见位置
const exportStageText = computed(() => ({
  preparing: '请求数据',
  streaming: '生成文件',
  ready: '可以下载',
  error: '生成失败',
}[exportTask.status] || ''));
// 备份页的现有数据量(网站 / 分类 / APP / 广告)
const dataStats = computed(() => [
  { key: 'sites', icon: '🌐', label: '网站', value: store.sites.length },
  { key: 'cats', icon: '📂', label: '分类', value: store.categories.length },
  { key: 'apps', icon: '📱', label: 'APP', value: store.apps.length },
  { key: 'ads', icon: '📣', label: '广告', value: store.ads.length },
]);

function humanSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
function exportFileNameFrom(res, fallback) {
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename="?([^";]+)"?/i) || cd.match(/filename\*=UTF-8''([^;]+)/i);
  if (!m) return fallback;
  try { return decodeURIComponent(m[1].trim()); } catch { return m[1].trim(); }
}
function resetExportTask() {
  Object.assign(exportTask, {
    open: true, status: 'preparing', kind: '', label: '', icon: '',
    fileName: '', progress: 6, loaded: 0, total: 0, blob: null, message: '正在连接服务器…',
  });
}

async function exportData(kind) {
  if (exportTask.status === 'preparing' || exportTask.status === 'streaming') {
    return showToast('备份正在生成中,请稍候');
  }
  if (exportObjectUrl) {
    URL.revokeObjectURL(exportObjectUrl);
    exportObjectUrl = '';
  }
  exportController?.abort();
  resetExportTask();
  // 进度卡内嵌在备份页空白区,小屏或长列表时先滚到可见处
  nextTick(() => exportDockRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  const meta = EXPORT_META[kind] || { label: kind, icon: '📦' };
  Object.assign(exportTask, {
    kind,
    label: meta.label,
    icon: meta.icon,
    fileName: `navhub-${kind}-${new Date().toISOString().slice(0, 10)}.json`,
  });
  exportController = new AbortController();
  try {
    const res = await fetch(`/api/import/export/${kind}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
      signal: exportController.signal,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `导出失败(${res.status})`);
    exportTask.fileName = exportFileNameFrom(res, exportTask.fileName);
    exportTask.total = Number(res.headers.get('Content-Length')) || 0;
    exportTask.status = 'streaming';
    exportTask.progress = 18;
    exportTask.message = '正在写入备份文件…';

    const chunks = [];
    if (res.body?.getReader) {
      const reader = res.body.getReader();
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        exportTask.loaded = loaded;
        exportTask.progress = exportTask.total
          ? Math.min(98, Math.round((loaded / exportTask.total) * 100))
          : Math.min(92, 24 + Math.round(loaded / 8192));
      }
    }
    if (!exportTask.blob) {
      exportTask.blob = res.body?.getReader
        ? new Blob(chunks, { type: 'application/json;charset=utf-8' })
        : await res.blob();
    }
    exportTask.loaded = exportTask.blob.size;
    exportTask.total = exportTask.loaded;
    exportTask.progress = 100;
    exportTask.status = 'ready';
    exportTask.message = '备份文件已生成,确认后立即开始下载';
  } catch (e) {
    if (e.name === 'AbortError') return;
    exportTask.status = 'error';
    exportTask.message = e.message || '备份生成失败';
    showToast(e.message || '导出失败');
  } finally {
    exportController = null;
  }
}

function closeExportTask() {
  if (exportTask.status === 'preparing' || exportTask.status === 'streaming') exportController?.abort();
  exportTask.open = false;
  if (exportTask.status === 'error') exportTask.status = 'idle';
}
function confirmExportDownload() {
  if (exportTask.status !== 'ready' || !exportTask.blob) return;
  if (exportObjectUrl) URL.revokeObjectURL(exportObjectUrl);
  exportObjectUrl = URL.createObjectURL(exportTask.blob);
  const a = document.createElement('a');
  a.href = exportObjectUrl;
  a.download = exportTask.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  exportTask.open = false;
  showToast('已开始下载备份文件');
  setTimeout(() => {
    if (exportObjectUrl) {
      URL.revokeObjectURL(exportObjectUrl);
      exportObjectUrl = '';
    }
  }, 15000);
}

// 从导出文件结构自动识别数据类型
function detectJsonKind(items, declared) {
  if (['sites', 'apps', 'media', 'articles', 'books', 'photos', 'customPages', 'ads'].includes(declared)) return declared;
  const s = items[0] || {};
  if ('slug' in s && 'blocks' in s) return 'customPages';
  if ('images' in s || 'location' in s || 'model' in s) return 'photos';
  if ('isbn' in s || 'translator' in s || 'publisher' in s) return 'books';
  if ('cover' in s && 'details' in s && !('poster' in s) && !('backdrop' in s)) return 'articles';
  if ('poster' in s || 'backdrop' in s || 'links' in s || 'cast' in s) return 'media';
  if ('screenshots' in s || 'platform' in s || 'downloadUrl' in s) return 'apps';
  if ('type' in s && 'position' in s) return 'ads';
  if ('url' in s) return 'sites';
  return '';
}

function onImportJsonFile(e) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  f.text()
    .then((text) => {
      const data = JSON.parse(text);
      const items = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(items) || !items.length) throw new Error('文件里没有可导入的数据');
      const kind = detectJsonKind(items, data.kind);
      if (!kind) throw new Error('无法识别数据类型(需要网站 / APP / 影视 / 文章 / 图书 / 自定义页面 / 广告的导出文件)');
      Object.assign(jsonImport, {
        file: f.name, kind, items, count: items.length, mode: 'merge',
        categories: Array.isArray(data.categories) ? data.categories : [],
      });
      jsonImportResult.value = '';
      showToast(`已解析 ${items.length} 条${KIND_LABEL[kind]}数据,请选择导入模式`);
    })
    .catch((err) => showToast(err.message || '文件解析失败'));
}

async function runJsonImport() {
  if (!jsonImport.kind || jsonImporting.value) return;
  if (jsonImport.mode === 'replace' && !(await confirmRef.value.confirm({
    title: `覆盖导入${KIND_LABEL[jsonImport.kind]}`,
    message: `将清空现有${KIND_LABEL[jsonImport.kind]}的全部数据,再导入 ${jsonImport.count} 条,该操作不可恢复。确定吗?`,
    confirmText: '清空并导入',
    danger: true,
  }))) return;
  jsonImporting.value = true;
  try {
    const r = await api.importJson(jsonImport.kind, jsonImport.items, jsonImport.mode, jsonImport.categories);
    jsonImportResult.value = r.message || '导入完成';
    showToast('导入完成');
    Object.assign(jsonImport, { file: '', kind: '', items: [], categories: [], count: 0 });
    await loadData(true);
  } catch (e) {
    showToast(e.message || '导入失败');
  } finally {
    jsonImporting.value = false;
  }
}

// 网站列表按分类分组(叠加本页搜索框 + 顶部搜索栏的关键词过滤)
const kw = computed(() => String(siteSearch.value || '').trim().toLowerCase());
const headerKw = computed(() => String(store.keyword || '').trim().toLowerCase());
function matchKw(s) {
  const terms = [kw.value, headerKw.value].filter(Boolean);
  if (!terms.length) return true;
  const hay = [
    s.name, s.description, s.url, s.subcategory, s.details,
    (s.tags || []).join(' '),
  ].join(' ').toLowerCase();
  return terms.every((t) => hay.includes(t));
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
    const dragged = adminApps.value.find((x) => x._id === id);
    const target = adminApps.value.find((x) => x._id === overId);
    if (!dragged || !target || (dragged.category || '') !== (target.category || '')) return; // 跨分类排序不支持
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
      const mediaCatIds = homeSections.value
        .filter((x) => x.type === 'mediacat')
        .map((x) => x.meta?._id)
        .filter(Boolean);
      const articleCatIds = homeSections.value
        .filter((x) => x.type === 'articlecat')
        .map((x) => x.meta?._id)
        .filter(Boolean);
      const bookCatIds = homeSections.value
        .filter((x) => x.type === 'bookcat')
        .map((x) => x.meta?._id)
        .filter(Boolean);
      const photoCatIds = homeSections.value
        .filter((x) => x.type === 'photocat')
        .map((x) => x.meta?._id)
        .filter(Boolean);
      const catById = new Map(store.categories.map((c) => [c._id, c]));
      store.categories = catIds.map((id) => catById.get(id)).filter(Boolean);
      const appById = new Map(store.appCategories.map((c) => [c._id, c]));
      store.appCategories = appCatIds.map((id) => appById.get(id)).filter(Boolean);
      const mediaById = new Map(store.mediaCategories.map((c) => [c._id, c]));
      store.mediaCategories = mediaCatIds.map((id) => mediaById.get(id)).filter(Boolean);
      const articleById = new Map(store.articleCategories.map((c) => [c._id, c]));
      store.articleCategories = articleCatIds.map((id) => articleById.get(id)).filter(Boolean);
      const bookById = new Map(store.bookCategories.map((c) => [c._id, c]));
      store.bookCategories = bookCatIds.map((id) => bookById.get(id)).filter(Boolean);
      const photoById = new Map(store.photoCategories.map((c) => [c._id, c]));
      store.photoCategories = photoCatIds.map((id) => photoById.get(id)).filter(Boolean);
      await Promise.all([
        api.reorderCategories(catIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {}),
        appCatIds.length
          ? api.reorderAppCategories(appCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
        mediaCatIds.length
          ? api.reorderMediaCategories(mediaCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
        articleCatIds.length
          ? api.reorderArticleCategories(articleCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
        bookCatIds.length
          ? api.reorderBookCategories(bookCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
        photoCatIds.length
          ? api.reorderPhotoCategories(photoCatIds.map((id, i) => ({ _id: id, order: i }))).catch(() => {})
          : Promise.resolve(),
      ]);
      showToast('首页区块顺序已保存');
    }
  } catch (err) {
    showToast(err.message);
  }
}

/* ===== 详情页模块顺序:网站 / APP 共用一套拖拽逻辑(与影视模块一致) ===== */
// 注意:这些常量必须在使用它们的表单之前初始化,否则会触发 TDZ 错误
const SITE_SECTIONS = [
  { key: 'hero', label: '网站信息', icon: '🖼️' },
  { key: 'details', label: '网站详情', icon: '📝' },
  { key: 'shot', label: '网站截图', icon: '🖼' },
  { key: 'stats', label: '数据统计', icon: '📊' },
  { key: 'actions', label: '操作按钮', icon: '⚡' },
  { key: 'related', label: '同分类推荐', icon: '🧩' },
  { key: 'comments', label: '评论区', icon: '💬' },
];
const APP_SECTIONS = [
  { key: 'hero', label: '应用信息', icon: '📱' },
  { key: 'details', label: '应用详情', icon: '📝' },
  { key: 'netdisk', label: '网盘资源', icon: '📦' },
  { key: 'shots', label: '运行截图', icon: '🎞️' },
  { key: 'stats', label: '数据统计', icon: '📊' },
  { key: 'actions', label: '操作按钮', icon: '⚡' },
  { key: 'related', label: '同类推荐', icon: '🧩' },
  { key: 'comments', label: '评论区', icon: '💬' },
];
// section 排序与隐藏过滤统一由 utils/sectionOrder.js 实现；网站/APP 后台沿用 inPlace 补齐。
const normalizeSections = (order, options) => normalizeSectionsBase(order, options, 'inPlace');
// APP 网盘链接:名称 / 地址 / 提取码三项,与下载地址独立
const emptyAppNetdisk = () => ({ label: '百度网盘', url: '', code: '' });
function normalizeAppNetdisks(list) {
  const arr = (Array.isArray(list) ? list : [])
    .map((l) => ({
      label: String(l?.label || '').trim().slice(0, 30),
      url: String(l?.url || '').trim(),
      code: String(l?.code || '').trim().slice(0, 20),
    }))
    .filter((l) => l.url)
    .slice(0, 8);
  return arr.length ? arr : [emptyAppNetdisk()];
}

/* ===== 网站详情页统一顺序:全站共用一份,单个网站可切换为独立排序 ===== */
const SITE_SECTION_LAYOUT_KEY = 'site-detail';
const globalSiteSections = ref(normalizeSections([], SITE_SECTIONS));
const globalSiteHidden = ref([]);
const globalSectionsLoaded = ref(false);
const globalSectionModalOpen = ref(false);
const globalSectionSaving = ref(false);
const globalSectionDirty = ref(false);
async function loadGlobalSiteSections(force = false) {
  if (globalSectionsLoaded.value && !force) return;
  try {
    const layout = await api.layout(SITE_SECTION_LAYOUT_KEY);
    globalSiteSections.value = normalizeSections(layout?.sections, SITE_SECTIONS);
    globalSiteHidden.value = normalizeHiddenSections(layout?.hiddenSections, SITE_SECTIONS);
    globalSectionsLoaded.value = true;
  } catch (e) {
    showToast(e.message || '统一排序加载失败,已使用默认顺序');
  }
}
async function openGlobalSectionModal() {
  await loadGlobalSiteSections();
  globalSectionModalOpen.value = true;
}
async function saveGlobalSiteSections() {
  if (globalSectionSaving.value) return;
  globalSectionSaving.value = true;
  try {
    const sections = normalizeSections(globalSiteSections.value, SITE_SECTIONS);
    const hidden = normalizeHiddenSections(globalSiteHidden.value, SITE_SECTIONS);
    await api.saveLayout({ key: SITE_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
    globalSiteSections.value = sections;
    globalSiteHidden.value = hidden;
    globalSectionDirty.value = false;
    // 本地缓存同步,不必重新拉取整站数据
    store.sites.forEach((s) => {
      if (s.useGlobalSections !== false) {
        s.sectionOrder = [...sections];
        s.hiddenSections = [...hidden];
      }
    });
    if (siteForm.useGlobalSections) {
      siteForm.sectionOrder = [...sections];
      siteForm.hiddenSections = [...hidden];
    }
    showToast('全站详情页统一排序已保存');
    globalSectionModalOpen.value = false;
  } catch (e) {
    showToast(e.message || '统一排序保存失败');
  } finally {
    globalSectionSaving.value = false;
  }
}
function resetGlobalSiteSections() {
  globalSiteSections.value = normalizeSections([], SITE_SECTIONS);
  globalSiteHidden.value = [];
  globalSectionDirty.value = false;
  showToast('已恢复网站默认排序，点击保存后生效');
}
/* ===== APP 详情页统一顺序:全站共用一份,单个 APP 可切换为独立排序 ===== */
const APP_SECTION_LAYOUT_KEY = 'app-detail';
const globalAppSections = ref(normalizeSections([], APP_SECTIONS));
const globalAppHidden = ref([]);
const globalAppSectionsLoaded = ref(false);
const globalAppModalOpen = ref(false);
const globalAppSaving = ref(false);
const globalAppDirty = ref(false);
async function loadGlobalAppSections(force = false) {
  if (globalAppSectionsLoaded.value && !force) return;
  try {
    const layout = await api.layout(APP_SECTION_LAYOUT_KEY);
    globalAppSections.value = normalizeSections(layout?.sections, APP_SECTIONS);
    globalAppHidden.value = normalizeHiddenSections(layout?.hiddenSections, APP_SECTIONS);
    globalAppSectionsLoaded.value = true;
  } catch (e) {
    showToast(e.message || 'APP 统一排序加载失败,已使用默认顺序');
  }
}
async function openGlobalAppModal() {
  await loadGlobalAppSections();
  globalAppModalOpen.value = true;
}
async function saveGlobalAppSections() {
  if (globalAppSaving.value) return;
  globalAppSaving.value = true;
  try {
    const sections = normalizeSections(globalAppSections.value, APP_SECTIONS);
    const hidden = normalizeHiddenSections(globalAppHidden.value, APP_SECTIONS);
    await api.saveLayout({ key: APP_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
    globalAppSections.value = sections;
    globalAppHidden.value = hidden;
    globalAppDirty.value = false;
    store.apps.forEach((a) => {
      if (a.useGlobalSections !== false) {
        a.sectionOrder = [...sections];
        a.hiddenSections = [...hidden];
      }
    });
    adminApps.value.forEach((a) => {
      if (a.useGlobalSections !== false) {
        a.sectionOrder = [...sections];
        a.hiddenSections = [...hidden];
      }
    });
    if (appForm.useGlobalSections) {
      appForm.sectionOrder = [...sections];
      appForm.hiddenSections = [...hidden];
    }
    showToast('APP 详情页统一排序已保存');
    globalAppModalOpen.value = false;
  } catch (e) {
    showToast(e.message || 'APP 统一排序保存失败');
  } finally {
    globalAppSaving.value = false;
  }
}
function resetGlobalAppSections() {
  globalAppSections.value = normalizeSections([], APP_SECTIONS);
  globalAppHidden.value = [];
  globalAppDirty.value = false;
  showToast('已恢复 APP 默认排序，点击保存后生效');
}

const sectionOptionsOf = (type) => (String(type).startsWith('app') ? APP_SECTIONS : SITE_SECTIONS);
function sectionLabel(key, type) {
  const list = sectionOptionsOf(type);
  return list.find((s) => s.key === key)?.label || key;
}
function sectionIcon(key, type) {
  const list = sectionOptionsOf(type);
  return list.find((s) => s.key === key)?.icon || '•';
}
const dragSectionType = ref('');
const dragSectionKey = ref('');
const dragSectionOver = ref('');
function onSectionDragStart(e, key, type) {
  dragSectionType.value = type;
  dragSectionKey.value = key;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', key);
}
function onSectionDragOver(e, key, type) {
  e.preventDefault();
  if (dragSectionType.value !== type) return;
  dragSectionOver.value = key;
}
function onSectionDrop(e, key, type) {
  e.preventDefault();
  const from = dragSectionKey.value || e.dataTransfer.getData('text/plain');
  const isSameType = dragSectionType.value === type;
  onSectionDragEnd();
  if (!isSameType || !from || from === key) return;
  const isApp = String(type).startsWith('app');
  const form = isApp ? appForm : siteForm;
  const options = isApp ? APP_SECTIONS : SITE_SECTIONS;
  const globalRef = isApp ? globalAppSections : globalSiteSections;
  const globalHiddenRef = isApp ? globalAppHidden : globalSiteHidden;
  const dirtyRef = isApp ? globalAppDirty : globalSectionDirty;
  const isGlobalModal = type.endsWith('-global');
  // 编辑弹窗里的拖动始终只改当前条目;要改全站顺序请用列表上的「全站详情页排序」
  const source = isGlobalModal ? globalRef.value : form.sectionOrder;
  const arr = normalizeSections(source, options).filter((k) => k !== from);
  const target = arr.indexOf(key);
  if (target < 0) return;
  arr.splice(target, 0, from);
  if (isGlobalModal) {
    globalRef.value = arr;
    dirtyRef.value = true;
    return;
  }
  form.sectionOrder = arr;
  form.customSectionOrder = [...arr];
  form.customHiddenSections = normalizeHiddenSections(form.hiddenSections, options);
  // 顺序或隐藏项与全站设置不一致时,自动切换为当前条目的独立排序
  if (!sameSectionOrder(arr, normalizeSections(globalRef.value, options))
    || !sameHiddenSections(form.hiddenSections, globalHiddenRef.value, options)) {
    form.useGlobalSections = false;
  }
}
function onSectionDragEnd() {
  dragSectionType.value = '';
  dragSectionKey.value = '';
  dragSectionOver.value = '';
}
// 编辑弹窗里切换显示/隐藏:只改当前条目,与全局不同就切到独立模式
function toggleSectionHidden(key, type) {
  const isApp = String(type).startsWith('app');
  const form = isApp ? appForm : siteForm;
  const options = isApp ? APP_SECTIONS : SITE_SECTIONS;
  const globalRef = isApp ? globalAppHidden : globalSiteHidden;
  const arr = normalizeHiddenSections(form.hiddenSections, options);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  form.hiddenSections = arr;
  form.customHiddenSections = [...arr];
  if (!sameHiddenSections(arr, globalRef.value, options)) form.useGlobalSections = false;
}
// 全站排序弹窗里切换显示/隐藏:写入 Layout,保存后对所有条目生效
function toggleGlobalSectionHidden(key, type) {
  const isApp = String(type).startsWith('app');
  const options = isApp ? APP_SECTIONS : SITE_SECTIONS;
  const globalRef = isApp ? globalAppHidden : globalSiteHidden;
  const dirtyRef = isApp ? globalAppDirty : globalSectionDirty;
  const arr = normalizeHiddenSections(globalRef.value, options);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  globalRef.value = arr;
  dirtyRef.value = true;
}

/* ===== 网站 CRUD ===== */
const siteForm = reactive({
  _id: '', name: '', url: '', description: '', details: '', icon: '', tags: '', screenshot: '',
  needVerify: false, enabled: true, categoryId: '', subcategory: '',
  useGlobalSections: true,
  sectionOrder: normalizeSections([], SITE_SECTIONS),
  customSectionOrder: normalizeSections([], SITE_SECTIONS), // 独立排序的备份,切回统一时保留
  hiddenSections: [],
  customHiddenSections: [], // 独立隐藏项的备份
});
const siteFormCat = ref('');
const siteOrderedSections = computed(() => normalizeSections(siteForm.sectionOrder, SITE_SECTIONS));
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
    .split(/[,，、;；\s]+/)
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

async function openAddSite(catId) {
  tab.value = 'sites'; // 从「添加网站」入口进来,背景切回网站模块
  await loadGlobalSiteSections();
  Object.assign(siteForm, {
    _id: '', name: '', url: '', description: '', details: '', icon: '', tags: '', screenshot: '',
    needVerify: false, enabled: true, subcategory: '', useGlobalSections: true,
    sectionOrder: [...globalSiteSections.value],
    customSectionOrder: normalizeSections([], SITE_SECTIONS),
    hiddenSections: [...globalSiteHidden.value],
    customHiddenSections: [],
  });
  globalSectionDirty.value = false;
  siteFormCat.value = catId || store.categories[0]?._id || '';
  syncSitePreview();
  siteModalOpen.value = true;
}
async function openEditSite(site) {
  await loadGlobalSiteSections();
  const useGlobal = site.useGlobalSections !== false;
  const custom = normalizeSections(site.customSectionOrder || site.sectionOrder, SITE_SECTIONS);
  const customHidden = normalizeHiddenSections(site.customHiddenSections || site.hiddenSections, SITE_SECTIONS);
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
    enabled: site.enabled !== false,
    subcategory: site.subcategory || '',
    useGlobalSections: useGlobal,
    sectionOrder: useGlobal ? [...globalSiteSections.value] : custom,
    customSectionOrder: custom,
    hiddenSections: useGlobal ? [...globalSiteHidden.value] : customHidden,
    customHiddenSections: customHidden,
  });
  globalSectionDirty.value = false;
  siteFormCat.value = site.category?._id || site.category;
  syncSitePreview();
  siteModalOpen.value = true;
}
// 切换排序模式:统一 ↔ 独立(切换时保留各自的顺序,不丢失)
function onSiteSectionModeChange() {
  if (siteForm.useGlobalSections) {
    siteForm.customSectionOrder = normalizeSections(siteForm.sectionOrder, SITE_SECTIONS);
    siteForm.customHiddenSections = normalizeHiddenSections(siteForm.hiddenSections, SITE_SECTIONS);
    siteForm.sectionOrder = [...globalSiteSections.value];
    siteForm.hiddenSections = [...globalSiteHidden.value];
  } else {
    siteForm.sectionOrder = normalizeSections(siteForm.customSectionOrder, SITE_SECTIONS);
    siteForm.hiddenSections = normalizeHiddenSections(siteForm.customHiddenSections, SITE_SECTIONS);
  }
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
    const { customSectionOrder: _ignored, customHiddenSections: _ignoredHidden, ...formRest } = siteForm;
    const useGlobal = siteForm.useGlobalSections !== false;
    const customOrder = normalizeSections(
      useGlobal ? siteForm.customSectionOrder : siteForm.sectionOrder,
      SITE_SECTIONS
    );
    const customHidden = normalizeHiddenSections(
      useGlobal ? siteForm.customHiddenSections : siteForm.hiddenSections,
      SITE_SECTIONS
    );
    const payload = {
      ...formRest,
      tags: tagsToArray(siteForm.tags),
      sectionOrder: customOrder, // 统一模式下保留该站原来的独立顺序,不覆盖
      hiddenSections: customHidden,
      useGlobalSections: useGlobal,
      categoryId: siteFormCat.value,
    };
    const saved = siteForm._id
      ? await api.updateSite(siteForm._id, payload)
      : await api.createSite(payload);

    // 若在全站排序弹窗里改过配置:随本次保存一起写入 Layout
    if (globalSectionDirty.value) {
      const sections = normalizeSections(globalSiteSections.value, SITE_SECTIONS);
      const hidden = normalizeHiddenSections(globalSiteHidden.value, SITE_SECTIONS);
      await api.saveLayout({ key: SITE_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
      globalSiteSections.value = sections;
      globalSiteHidden.value = hidden;
      globalSectionDirty.value = false;
      store.sites.forEach((s) => {
        if (s.useGlobalSections !== false) {
          s.sectionOrder = [...sections];
          s.hiddenSections = [...hidden];
        }
      });
    }

    const effective = {
      ...saved,
      useGlobalSections: saved.useGlobalSections !== false,
      customSectionOrder: normalizeSections(saved.sectionOrder, SITE_SECTIONS),
      customHiddenSections: normalizeHiddenSections(saved.hiddenSections, SITE_SECTIONS),
      hiddenSections: saved.useGlobalSections !== false
        ? [...globalSiteHidden.value]
        : normalizeHiddenSections(saved.hiddenSections, SITE_SECTIONS),
      sectionOrder: saved.useGlobalSections !== false
        ? [...globalSiteSections.value]
        : normalizeSections(saved.sectionOrder, SITE_SECTIONS),
    };
    if (siteForm._id) {
      const i = store.sites.findIndex((s) => s._id === effective._id);
      if (i !== -1) {
        const oldCatId = String(store.sites[i].category?._id || store.sites[i].category);
        const newCatId = String(effective.category);
        store.sites[i] = withCategory(effective);
        if (oldCatId !== newCatId) {
          bumpSiteCount(oldCatId, -1);
          bumpSiteCount(newCatId, 1);
        }
      }
      // 热门区同步
      const t = store.topSites.find((x) => x._id === effective._id);
      if (t) Object.assign(t, withCategory(effective));
    } else {
      store.sites.push(withCategory(effective));
      bumpSiteCount(siteFormCat.value, 1);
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
    showToast(useGlobal ? '已保存(使用全站统一排序)' : '已保存(当前网站独立排序)');
  } catch (e) {
    showToast(e.message);
  }
}

// 网站上线/停用切换:后端写入 enabled,前台 visibleSites 自动过滤;
// 热门榜由后端过滤,重新拉取同步;分类计数按启用状态增减。
async function toggleSiteEnabled(site) {
  try {
    const next = site.enabled === false;
    const updated = await api.updateSite(site._id, { enabled: next });
    const i = store.sites.findIndex((s) => s._id === site._id);
    if (i !== -1) store.sites[i] = { ...store.sites[i], ...updated };
    bumpSiteCount(site.category?._id || site.category, next ? 1 : -1);
    api.topSites(12).then((list) => (store.topSites = list)).catch(() => {});
    showToast(next ? '已上线' : '已停用');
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
// 广告按页面分组:主页 / 详情页(detail/detailL/detailR) / 分类页(categoryL/categoryR)
const adGroup = ref('home');
const DETAIL_POS = new Set(['detail', 'detailL', 'detailR']);
const CATEGORY_POS = new Set(['categoryL', 'categoryR']);
const isDetailPos = (pos) => DETAIL_POS.has(pos);
const isCategoryPos = (pos) => CATEGORY_POS.has(pos);
const groupOfPos = (pos) => (isDetailPos(pos) ? 'detail' : isCategoryPos(pos) ? 'category' : 'home');
const filteredAds = computed(() => adminAds.value.filter((a) => groupOfPos(a.position) === adGroup.value));
const homeAdCount = computed(() => adminAds.value.filter((a) => groupOfPos(a.position) === 'home').length);
const detailAdCount = computed(() => adminAds.value.filter((a) => isDetailPos(a.position)).length);
const categoryAdCount = computed(() => adminAds.value.filter((a) => isCategoryPos(a.position)).length);

// 广告视图:列表 / 页面位置图(可视化预览,点击广告位里的广告直接编辑)
const adView = ref('list');
// 页面位置图:每个广告位的展示配置。pos=广告位,type=仅某类型,noType=排除某类型
const adMapSlots = {
  home: [
    { key: 'banner', label: '⭐ 顶部横幅', hint: '搜索框下方通栏', pos: 'banner' },
    { key: 'sidebar', label: '📐 右侧栏', hint: '宽屏侧栏竖幅', pos: 'sidebar' },
    { key: 'inline', label: '📋 网站分类区块之间', hint: '文字/图片广告', pos: 'inline', noType: ['card'] },
    { key: 'card', label: '🎴 网站模拟卡片', hint: '混入网站卡片网格', pos: 'inline', type: 'card', scope: 'home' },
    { key: 'appinline', label: '📱 APP/影视/文章/图书模拟卡片', hint: '混入对应分类卡片网格', pos: 'appinline', presetType: 'appcard', scope: 'home' },
    { key: 'footer', label: '📄 页脚上方', hint: '首页底部', pos: 'footer' },
  ],
  detail: [
    { key: 'detailL', label: '⬅️ 详情页左侧', hint: '宽屏 sticky 竖幅', pos: 'detailL' },
    { key: 'detail', label: '📄 详情页通栏', hint: '同分类推荐上方', pos: 'detail' },
    { key: 'detailR', label: '➡️ 详情页右侧', hint: '宽屏 sticky 竖幅', pos: 'detailR' },
  ],
  category: [
    { key: 'categoryL', label: '⬅️ 分类页左侧', hint: '宽屏 sticky 竖幅', pos: 'categoryL' },
    // 分类页中间卡片网格:包含「仅分类页」和「共用」归属的卡片广告
    { key: 'cardgrid', label: '🎴 分类卡片网格', hint: '分类页卡片 + 共用卡片混入此处', pos: ['inline', 'appinline'], types: ['card', 'appcard'], scope: 'category', presetType: 'card' },
    { key: 'categoryR', label: '➡️ 分类页右侧', hint: '宽屏 sticky 竖幅', pos: 'categoryR' },
  ],
};
const mapSlots = computed(() => adMapSlots[adGroup.value] || []);
function slotAds(s) {
  if (!s) return [];
  return adminAds.value.filter((a) => {
    const posOk = Array.isArray(s.pos) ? s.pos.includes(a.position) : (s.pos ? a.position === s.pos : true);
    const typeOk = s.types ? s.types.includes(a.type) : (!s.type || a.type === s.type);
    const scopeOk = s.scope ? cardAdOnPage(a, s.scope) : true;
    return posOk && typeOk && !(s.noType || []).includes(a.type) && scopeOk;
  });
}
function addToSlot(s) {
  const pos = Array.isArray(s.pos) ? (s.pos[0] || 'banner') : s.pos;
  openAddAd(pos);
  const t = s.presetType || s.type || (s.types ? s.types[0] : '');
  if (t) adForm.type = t;
  normalizeInlineCat();
  syncPreview();
}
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
    syncMediaSubcats();
    syncArticleSubcats();
    syncBookSubcats();
    syncPhotoSubcats();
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

const POS_LABEL = { banner: '首页横幅', inline: '分类之间', sidebar: '侧栏', footer: '页脚上方', detail: '详情页', detailL: '详情页左侧', detailR: '详情页右侧', appinline: 'APP 区块之间', categoryL: '分类页左侧', categoryR: '分类页右侧' };
const TYPE_LABEL = { image: '图片', text: '文字卡片', html: '代码', card: '网站模拟卡片', appcard: '分类模拟卡片(APP/影视/文章/图书)' };
// 列表行用的类型图标徽章
const AD_TYPE_ICON = { image: '🖼️', text: '📝', html: '🧩', card: '🃏', appcard: '🎴' };
const AD_TYPE_TONE = { image: 'blue', text: 'emerald', html: 'violet', card: 'amber', appcard: 'rose' };
// inline 广告在列表里显示它挂在哪个分类之后;模拟卡片则显示混入哪个分类网格
function posLabel(a) {
  if (a.type === 'appcard') return `分类模拟卡片 · ${a.appCategory || '默认分类'}`;
  if (a.position !== 'inline') return POS_LABEL[a.position];
  const c = store.categories.find((x) => x._id === (a.afterCategory || ''));
  const name = c ? c.name : '首个分类';
  return a.type === 'card' ? `模拟卡片 · ${name}网格内` : `分类之间 · ${name}后`;
}
// 广告位:先选页面(首页 / 详情页),再选该页面下的具体位置
const AD_PAGE_OPTIONS = [
  { value: 'home', label: '🏠 首页' },
  { value: 'detail', label: '📄 详情页' },
  { value: 'category', label: '🗂️ 分类页' },
];
const HOME_POS_OPTIONS = [
  { value: 'banner', label: '⭐ 顶部横幅(搜索框下方)' },
  { value: 'inline', label: '📋 网站分类区块之间' },
  { value: 'sidebar', label: '🖥️ 侧边栏' },
  { value: 'footer', label: '⬇️ 页脚上方' },
  { value: 'appinline', label: '📱 APP 分类区块之间' },
];
const DETAIL_POS_OPTIONS = [
  { value: 'detail', label: '📄 通栏(同分类推荐上方)' },
  { value: 'detailL', label: '⬅️ 左侧(宽屏显示)' },
  { value: 'detailR', label: '➡️ 右侧(宽屏显示)' },
];
const CATEGORY_POS_OPTIONS = [
  { value: 'categoryL', label: '⬅️ 左侧(宽屏显示)' },
  { value: 'categoryR', label: '➡️ 右侧(宽屏显示)' },
];
// 分类模拟卡片的目标分类:APP / 影视 / 文章 三类一级分类合并(分类页与首页共用同一套 appcard 数据)
const adCardCatOptions = computed(() => {
  const out = [];
  store.appCategories.forEach((c) => out.push({ value: c.name, label: `📱 APP · ${c.name}` }));
  store.mediaCategories.forEach((c) => out.push({ value: c.name, label: `🎬 影视 · ${c.name}` }));
  store.articleCategories.forEach((c) => out.push({ value: c.name, label: `📰 文章 · ${c.name}` }));
  store.bookCategories.forEach((c) => out.push({ value: c.name, label: `📚 图书 · ${c.name}` }));
  store.photoCategories.forEach((c) => out.push({ value: c.name, label: `📷 写真 · ${c.name}` }));
  return [...new Map(out.map((o) => [o.value, o])).values()];
});
// 当前目标分类所属模块,决定后台预览用哪种卡片外观
const adCardPreviewKind = computed(() => {
  // 显式卡片样式优先;否则按目标分类推断(影视/文章/APP)
  if (CATEGORY_TYPES.includes(adForm.cardStyle)) return adForm.cardStyle;
  const n = adForm.appCategory;
  if (store.mediaCategories.some((c) => c.name === n)) return 'media';
  if (store.articleCategories.some((c) => c.name === n)) return 'article';
  if (store.bookCategories.some((c) => c.name === n)) return 'book';
  if (store.photoCategories.some((c) => c.name === n)) return 'photo';
  return 'app';
});
// 页面切换:保留仍在当前页的广告位,否则落到该页第一个位置
const adPage = computed({
  get: () => groupOfPos(adForm.position),
  set: (v) => {
    const list = v === 'detail' ? DETAIL_POS_OPTIONS : v === 'category' ? CATEGORY_POS_OPTIONS : HOME_POS_OPTIONS;
    if (!list.some((o) => o.value === adForm.position)) adForm.position = list[0].value;
  },
});
const adPosOptions = computed(() =>
  adPage.value === 'detail' ? DETAIL_POS_OPTIONS : adPage.value === 'category' ? CATEGORY_POS_OPTIONS : HOME_POS_OPTIONS
);
const typeOptions = [
  { value: 'image', label: '🖼️ 图片 Banner' },
  { value: 'text', label: '📝 文字/链接卡片' },
  { value: 'card', label: '🃏 模拟卡片(混入网站网格)' },
  { value: 'appcard', label: '🎴 分类模拟卡片(混入 APP/影视/文章/图书网格)' },
  { value: 'html', label: '🧩 自定义 HTML/JS' },
];
// 内容类型只允许该广告位真正能渲染的类型:
// appinline 除了混进 APP/影视/文章/图书网格的 appcard,也支持在卡片区块前放一个独立广告位(image/text/html);
// inline 额外支持 card 混入网站网格;其余独立广告位只渲染 image/text/html(AdZone 过滤掉 card/appcard)。
const AD_TYPES_BY_POSITION = {
  appinline: ['image', 'text', 'appcard', 'html'],
  inline: ['image', 'text', 'card', 'html'],
};
const DEFAULT_TYPES = ['image', 'text', 'html'];
// APP 区块前的独立广告默认按 APP/影视/文章/图书卡片尺寸显示,避免图片横幅铺满整列
const CARD_AD_W = 232;
const CARD_AD_H = 210;
function allowedTypesFor(pos) { return AD_TYPES_BY_POSITION[pos] || DEFAULT_TYPES; }
const adTypeOptions = computed(() => {
  const allowed = allowedTypesFor(adForm.position);
  return typeOptions.filter((o) => allowed.includes(o.value));
});
// 拖拽过程中被卸载(切 tab / 关闭面板)时清理监听,避免指针状态残留
onBeforeUnmount(() => {
  resetDrag();
  exportController?.abort();
  if (exportObjectUrl) URL.revokeObjectURL(exportObjectUrl);
});

const adModalOpen = ref(false);
const adForm = reactive({
  _id: '', name: '', type: 'image', position: 'banner', afterCategory: '', appCategory: '', scope: 'home',
  title: '', icon: '📢', description: '', imageUrl: '', linkUrl: '', html: '', enabled: true, closable: false, heat: 0, rating: 0, width: 0, height: 0, cardStyle: 'auto', imageOnly: false,
  startAt: '', endAt: '', // datetime-local 字符串(本地时间),保存时转 ISO
});
// 新建广告:名称前缀由「显示页面 + 显示位置 + 内容类型」自动生成。
// 若用户改过名称(不再以旧前缀开头)则保留自定义内容,只替换前缀部分。
const AD_PREFIX_PAGE = { home: '首页', detail: '详情页', category: '分类页' };
const AD_PREFIX_POS = {
  banner: '顶部横幅', inline: '分类之间', sidebar: '侧栏', footer: '页脚', appinline: '模拟卡片',
  detail: '通栏', detailL: '左竖幅', detailR: '右竖幅', categoryL: '左竖幅', categoryR: '右竖幅',
};
const AD_PREFIX_TYPE = { image: '图片', text: '文字', html: '代码', card: '网站卡片', appcard: '模拟卡片' };
const adNamePrefix = computed(() =>
  `${AD_PREFIX_PAGE[adPage.value] || '首页'}-${AD_PREFIX_POS[adForm.position] || '横幅'}-${AD_PREFIX_TYPE[adForm.type] || '图片'}-`
);
let lastAutoPrefix = '';
function refreshAutoName() {
  if (adForm._id) return; // 编辑已有广告时不改名
  const next = adNamePrefix.value;
  const name = adForm.name || '';
  if (!name || (lastAutoPrefix && name.startsWith(lastAutoPrefix))) {
    adForm.name = next + (lastAutoPrefix ? name.slice(lastAutoPrefix.length) : '');
  }
  lastAutoPrefix = next;
}
watch([adPage, () => adForm.position, () => adForm.type], refreshAutoName);
// Date/ISO -> datetime-local 值(本地时区,YYYY-MM-DDTHH:mm)
function toLocalInput(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
// 投放时间段状态:未开始 / 投放中 / 已过期 / 长期有效
function adTimeStatus(a) {
  if (!a.startAt && !a.endAt) return '';
  const now = Date.now();
  if (a.startAt && new Date(a.startAt).getTime() > now) return '未开始';
  if (a.endAt && new Date(a.endAt).getTime() <= now) return '已过期';
  return '投放中';
}
function adTimeClass(a) {
  return { '未开始': 'pending', '投放中': 'live', '已过期': 'expired' }[adTimeStatus(a)] || '';
}
// inline / appinline 广告:未指定分类时默认插到第一个分类之后
function normalizeInlineCat() {
  if (adForm.position === 'inline' && adForm.type !== 'appcard' && !adForm.afterCategory) {
    adForm.afterCategory = store.categories[0]?._id || '';
  }
  if (adForm.type === 'appcard' && adForm.position === 'appinline' && !adForm.appCategory) {
    adForm.appCategory = store.appCategories[0]?.name || 'APP 推荐';
  }
}
let adFormLoading = false;
// 类型变了:优先保留类型,把位置挪到支持它的广告位
function normalizeAdPositionForType() {
  const t = adForm.type;
  if (t === 'appcard' && adForm.position !== 'appinline') adForm.position = 'appinline';
  else if (t === 'card' && adForm.position !== 'inline') adForm.position = 'inline';
}
// 位置变了:当前类型若不被支持,自动切到该位置第一个可用类型
function normalizeAdTypeForPosition() {
  const allowed = allowedTypesFor(adForm.position);
  if (!allowed.includes(adForm.type)) adForm.type = allowed[0];
}
// 独立广告位尺寸留空时自动填卡片尺寸,避免成品被拉成整列大图
function fillCardSizeIfNeeded() {
  if (!DEFAULT_TYPES.includes(adForm.type)) return;
  if (!adForm.width) adForm.width = CARD_AD_W;
  if (!adForm.height) adForm.height = CARD_AD_H;
}
watch(() => adForm.position, () => {
  if (adFormLoading) return;
  normalizeAdTypeForPosition();
  if (adForm.position === 'appinline') fillCardSizeIfNeeded();
  normalizeInlineCat();
});
watch(() => adForm.type, () => {
  if (adFormLoading) return;
  normalizeAdPositionForType();
  if (adForm.position === 'appinline') fillCardSizeIfNeeded();
  normalizeInlineCat();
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
  () => [adForm.type, adForm.position, adForm.title, adForm.icon, adForm.description, adForm.imageUrl, adForm.linkUrl, adForm.html, adForm.closable, adForm.heat, adForm.rating, adForm.width, adForm.height, adForm.cardStyle, adForm.afterCategory, adForm.appCategory, adForm.imageOnly].join('\u0000'),
  () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(syncPreview, 350);
  }
);
// 必填内容未填时显示占位提示
const previewEmpty = computed(() => {
  if (adForm.type === 'image') return !adForm.imageUrl.trim();
  if (adForm.type === 'card') return adForm.imageOnly ? !adForm.imageUrl.trim() : !adForm.title.trim();
  if (adForm.type === 'appcard') return !adForm.title.trim();
  if (adForm.type === 'text') return !adForm.title.trim();
  return !adForm.html.trim();
});

/* 预览按「页面骨架」渲染:首页/详情页/分类页各有固定布局宽度,整体缩放适配面板列宽。
   骨架宽度取首页内容区真实宽度 1024px,让广告槽位比例贴近真实页面。 */
const stageWrap = ref(null);
const previewScale = ref(1);
const SKELETON_W = 1024;
const previewRealW = computed(() => SKELETON_W);
// 当前广告在骨架里高亮的槽位(广告类型 -> 卡片网格;其他 -> 位置名)
const previewSlot = computed(() => (
  adForm.type === 'card' || (adForm.type === 'appcard' && adForm.cardStyle === 'site') ? 'cardgrid'
    : adForm.type === 'appcard' ? 'appgrid'
      : adForm.position
));
// 骨架槽位:广告所在槽位高亮并渲染真实广告,其余槽位显示占位提示。
// 用函数式组件避免在模板里重复十几处 v-if。
const PvSlot = {
  props: { name: { type: String, required: true }, label: { type: String, default: '' }, hint: { type: String, default: '' } },
  setup(props) {
    return () => {
      const active = previewSlot.value === props.name;
      const isCardGrid = props.name === 'cardgrid' || props.name === 'appgrid';
      let content;
      if (!active) {
        content = h('span', { class: 'pv-slot-idle' }, props.label || props.hint);
      } else if (previewEmpty.value || !previewAd.value) {
        content = h('span', { class: 'pv-slot-ph' }, `${props.label} · 填写内容后显示`);
      } else {
        const adNode = h(AdPreviewItem, {
          ad: previewAd.value,
          position: adForm.position,
          cardKind: adCardPreviewKind.value,
        });
        // 卡片广告按首页/分类页真实网格渲染:占一格,两侧放占位卡,避免被拉成整行大图
        content = isCardGrid
          ? h('div', { class: 'pv-grid-preview' }, [
              h('i', { class: 'pv-grid-ph' }),
              adNode,
              h('i', { class: 'pv-grid-ph' }),
            ])
          : adNode;
      }
      return h('div', { class: ['pv-slot', { on: active, grid: isCardGrid }] }, [content]);
    };
  },
};
/* ===== 列表行「效果」弹层:复用同一套骨架,但渲染列表里点开的那一条真实广告 ===== */
const adEffectAd = ref(null);
const effectStageWrap = ref(null);
const effectScale = ref(1);
// 该广告在骨架里高亮的槽位(与表单预览 previewSlot 同一规则)
const effectSlot = computed(() => {
  const a = adEffectAd.value;
  if (!a) return '';
  if (a.type === 'card' || (a.type === 'appcard' && a.cardStyle === 'site')) return 'cardgrid';
  if (a.type === 'appcard') return 'appgrid';
  return a.position;
});
// 分类模拟卡片的卡片外观:显式 cardStyle 优先,否则按目标分类推断
const effectCardKind = computed(() => {
  const a = adEffectAd.value;
  if (!a) return 'app';
  if (CATEGORY_TYPES.includes(a.cardStyle)) return a.cardStyle;
  const n = a.appCategory;
  if (store.mediaCategories.some((c) => c.name === n)) return 'media';
  if (store.articleCategories.some((c) => c.name === n)) return 'article';
  if (store.bookCategories.some((c) => c.name === n)) return 'book';
  return 'app';
});
// 与 PvSlot 同构,但数据取自 adEffectAd(而非正在编辑的 adForm)
const EffectSlot = {
  props: { name: { type: String, required: true }, label: { type: String, default: '' } },
  setup(props) {
    return () => {
      const a = adEffectAd.value;
      const active = !!a && effectSlot.value === props.name;
      const isCardGrid = props.name === 'cardgrid' || props.name === 'appgrid';
      let content;
      if (!active) {
        content = h('span', { class: 'pv-slot-idle' }, props.label);
      } else {
        const adNode = h(AdPreviewItem, { ad: a, position: a.position, cardKind: effectCardKind.value });
        content = isCardGrid
          ? h('div', { class: 'pv-grid-preview' }, [h('i', { class: 'pv-grid-ph' }), adNode, h('i', { class: 'pv-grid-ph' })])
          : adNode;
      }
      return h('div', { class: ['pv-slot', { on: active, grid: isCardGrid }] }, [content]);
    };
  },
};
function fitEffect() {
  const el = effectStageWrap.value;
  if (!el) return;
  const avail = el.clientWidth - 24;
  effectScale.value = Math.min(1, Math.max(0.2, avail / SKELETON_W));
}
function openAdEffect(a) {
  adEffectAd.value = a;
  nextTick(fitEffect);
}
let effectRO = null;
watch(adEffectAd, async (a) => {
  effectRO?.disconnect();
  effectRO = null;
  if (!a) return;
  await nextTick();
  fitEffect();
  effectRO = new ResizeObserver(fitEffect);
  if (effectStageWrap.value) effectRO.observe(effectStageWrap.value);
});
onBeforeUnmount(() => effectRO?.disconnect());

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

function openAddAd(presetPos) {
  lastAutoPrefix = '';
  const defaultPos = adGroup.value === 'detail' ? 'detail' : adGroup.value === 'category' ? 'categoryL' : 'banner';
  adFormLoading = true;
  Object.assign(adForm, {
    _id: '', name: '', type: 'image',
    position: presetPos || defaultPos,
    afterCategory: '', appCategory: '', scope: 'home',
    title: '', icon: '📢', description: '', imageUrl: '', linkUrl: '', html: '', enabled: true, closable: false, heat: 0, rating: 0,
    width: CARD_AD_W,
    height: CARD_AD_H,
    cardStyle: 'auto', imageOnly: false,
    startAt: '', endAt: '',
  });
  normalizeAdPositionForType();
  normalizeAdTypeForPosition();
  normalizeInlineCat();
  adFormLoading = false;
  refreshAutoName();
  syncPreview();
  adModalOpen.value = true;
}
function openEditAd(ad) {
  lastAutoPrefix = '';
  adFormLoading = true;
  Object.assign(adForm, {
    _id: ad._id, name: ad.name, type: ad.type, position: ad.position,
    afterCategory: ad.afterCategory || '',
    appCategory: ad.appCategory || '',
    scope: ad.scope || 'home',
    title: ad.title || '', icon: ad.icon || '📢', description: ad.description || '',
    imageUrl: ad.imageUrl || '', linkUrl: ad.linkUrl || '', html: ad.html || '',
    enabled: ad.enabled !== false, closable: ad.closable === true, heat: ad.heat || 0, rating: ad.rating || 0,
    width: ad.width || 0, height: ad.height || 0,
    cardStyle: ad.cardStyle || 'auto', imageOnly: ad.imageOnly === true,
    startAt: toLocalInput(ad.startAt), endAt: toLocalInput(ad.endAt),
  });
  // 旧数据可能存在「appinline + 模拟卡片」这类不匹配组合:保留内容类型,挪到支持的广告位
  normalizeAdPositionForType();
  normalizeAdTypeForPosition();
  // 旧数据:APP 区块前的独立广告没设尺寸,补成卡片尺寸
  if (adForm.position === 'appinline') fillCardSizeIfNeeded();
  normalizeInlineCat();
  adFormLoading = false;
  syncPreview();
  adModalOpen.value = true;
}

function adValidate() {
  if (!adForm.name.trim()) return '请填写广告名称';
  if (adForm.type === 'image' && !adForm.imageUrl.trim()) return '图片 Banner 需要填写图片 URL';
  if (adForm.type === 'text' && !adForm.title.trim()) return '文字卡片需要填写标题';
  if (adForm.type === 'card' && adForm.imageOnly && !adForm.imageUrl.trim()) return '纯图片卡片需要填写图片 URL';
  if (adForm.type === 'card' && !adForm.imageOnly && !adForm.title.trim()) return '模拟卡片需要填写卡片名称';
  if (adForm.type === 'appcard' && !adForm.title.trim()) return '分类模拟卡片需要填写卡片名称';
  if (adForm.type === 'html' && !adForm.html.trim()) return '请填写广告代码';
  if (adForm.startAt && adForm.endAt && new Date(adForm.endAt) <= new Date(adForm.startAt)) return '下线时间必须晚于上线时间';
  return '';
}

async function saveAd() {
  const err = adValidate();
  if (err) return showToast(err);
  // datetime-local(本地时间)转 ISO 再提交,避免时区偏移
  const payload = {
    ...adForm,
    startAt: adForm.startAt ? new Date(adForm.startAt).toISOString() : '',
    endAt: adForm.endAt ? new Date(adForm.endAt).toISOString() : '',
  };
  try {
    if (adForm._id) {
      const updated = await api.updateAd(adForm._id, payload);
      const i = adminAds.value.findIndex((a) => a._id === updated._id);
      if (i !== -1) adminAds.value[i] = updated;
    } else {
      const created = await api.createAd(payload);
      adminAds.value.push(created);
    }
    adModalOpen.value = false;
    adGroup.value = groupOfPos(adForm.position);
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

// 编辑弹窗底部的删除按钮:同样走二次确认,确认后关闭弹窗
async function removeAdFromModal() {
  if (!adForm._id) return;
  if (!(await confirmRef.value.confirm({
    title: '删除广告',
    message: `确定删除广告「${adForm.name}」?该操作不可恢复。`,
    confirmText: '删除',
    danger: true,
  }))) return;
  try {
    await api.deleteAd(adForm._id);
    adminAds.value = adminAds.value.filter((a) => a._id !== adForm._id);
    adModalOpen.value = false;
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
  downloadUrl: '', netdiskLinks: [emptyAppNetdisk()], version: '', size: '', tags: '', screenshots: [], orientation: 'portrait', enabled: true,
  useGlobalSections: true,
  sectionOrder: normalizeSections([], APP_SECTIONS),
  customSectionOrder: normalizeSections([], APP_SECTIONS),
  hiddenSections: [],
  customHiddenSections: [],
});
const appOrderedSections = computed(() => normalizeSections(appForm.sectionOrder, APP_SECTIONS));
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
const appSearch = ref('');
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
const appKw = computed(() => String(appSearch.value || '').trim().toLowerCase());
const filteredApps = computed(() =>
  adminApps.value.filter((a) => {
    if (appFilterCat.value && a.category !== appFilterCat.value) return false;
    if (appFilterSub.value && (a.subcategory || '') !== appFilterSub.value) return false;
    if (appKw.value) {
      const hay = [
        a.name, a.category, a.subcategory, a.platform, a.version, a.size,
        a.description, a.details, a.downloadUrl,
        (a.tags || []).join(' '),
        (a.netdiskLinks || []).map((l) => `${l.label || ''} ${l.url || ''} ${l.code || ''}`).join(' '),
      ].join(' ').toLowerCase();
      if (!hay.includes(appKw.value)) return false;
    }
    return true;
  })
);
// 按一级分类分组显示(布局对齐网站列表):先按分类目录顺序,再补上列表里用到但目录没有的分类
const groupedApps = computed(() => {
  const apps = filteredApps.value;
  const names = [];
  const add = (name) => { if (!names.includes(name)) names.push(name); };
  store.appCategories.forEach((c) => {
    if (!appFilterCat.value || c.name === appFilterCat.value) add(c.name);
  });
  apps.forEach((a) => add(a.category || ''));
  return names
    .map((name) => {
      const cat = store.appCategories.find((c) => c.name === name);
      return {
        key: name || '__none__',
        name: name || '未分类',
        emoji: cat?.emoji || '📱',
        apps: apps.filter((a) => (a.category || '') === name),
      };
    })
    .filter((g) => g.apps.length || (appFilterCat.value && !appFilterSub.value));
});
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
  netdiskLinks: normalizeAppNetdisks(appForm.netdiskLinks),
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

async function openAddApp() {
  await loadGlobalAppSections();
  Object.assign(appForm, {
    _id: '', name: '',
    category: appFilterCat.value || store.appCategories[0]?.name || 'APP 推荐',
    subcategory: appFilterSub.value || '',
    icon: '', description: '', details: '', platform: 'android',
    downloadUrl: '', netdiskLinks: [emptyAppNetdisk()], version: '', size: '', tags: '', screenshots: [], orientation: 'portrait', enabled: true,
    useGlobalSections: true,
    sectionOrder: [...globalAppSections.value],
    customSectionOrder: normalizeSections([], APP_SECTIONS),
    hiddenSections: [...globalAppHidden.value],
    customHiddenSections: [],
  });
  globalAppDirty.value = false;
  appModalOpen.value = true;
}
async function openEditApp(a) {
  await loadGlobalAppSections();
  const useGlobal = a.useGlobalSections !== false;
  const custom = normalizeSections(a.customSectionOrder || a.sectionOrder, APP_SECTIONS);
  const customHidden = normalizeHiddenSections(a.customHiddenSections || a.hiddenSections, APP_SECTIONS);
  Object.assign(appForm, {
    _id: a._id,
    name: a.name,
    category: a.category || '',
    subcategory: a.subcategory || '',
    icon: a.icon || '',
    description: a.description || '',
    details: a.details || '',
    platform: a.platform || 'android',
    downloadUrl: a.downloadUrl || '',
    netdiskLinks: normalizeAppNetdisks(a.netdiskLinks),
    version: a.version || '',
    size: a.size || '',
    tags: (a.tags || []).join(', '),
    screenshots: [...(a.screenshots || [])],
    orientation: a.orientation === 'landscape' ? 'landscape' : 'portrait',
    enabled: a.enabled !== false,
    useGlobalSections: useGlobal,
    sectionOrder: useGlobal ? [...globalAppSections.value] : custom,
    customSectionOrder: custom,
    hiddenSections: useGlobal ? [...globalAppHidden.value] : customHidden,
    customHiddenSections: customHidden,
  });
  globalAppDirty.value = false;
  appModalOpen.value = true;
}
function onAppSectionModeChange() {
  if (appForm.useGlobalSections) {
    appForm.customSectionOrder = normalizeSections(appForm.sectionOrder, APP_SECTIONS);
    appForm.customHiddenSections = normalizeHiddenSections(appForm.hiddenSections, APP_SECTIONS);
    appForm.sectionOrder = [...globalAppSections.value];
    appForm.hiddenSections = [...globalAppHidden.value];
  } else {
    appForm.sectionOrder = normalizeSections(appForm.customSectionOrder, APP_SECTIONS);
    appForm.hiddenSections = normalizeHiddenSections(appForm.customHiddenSections, APP_SECTIONS);
  }
}

async function saveApp() {
  if (!appForm.name.trim()) return showToast('请填写 APP 名称');
  try {
    const useGlobal = appForm.useGlobalSections !== false;
    const customOrder = normalizeSections(
      useGlobal ? appForm.customSectionOrder : appForm.sectionOrder,
      APP_SECTIONS
    );
    const customHidden = normalizeHiddenSections(
      useGlobal ? appForm.customHiddenSections : appForm.hiddenSections,
      APP_SECTIONS
    );
    const payload = {
      name: appForm.name,
      category: appForm.category,
      subcategory: appForm.subcategory,
      icon: appForm.icon,
      description: appForm.description,
      details: appForm.details,
      platform: appForm.platform,
      downloadUrl: appForm.downloadUrl,
      netdiskLinks: normalizeAppNetdisks(appForm.netdiskLinks),
      version: appForm.version,
      size: appForm.size,
      tags: tagsToArray(appForm.tags),
      screenshots: [...appForm.screenshots],
      orientation: appForm.orientation,
      enabled: appForm.enabled,
      useGlobalSections: useGlobal,
      sectionOrder: customOrder,
      hiddenSections: customHidden,
    };
    const saved = appForm._id
      ? await api.updateApp(appForm._id, payload)
      : await api.createApp(payload);

    if (globalAppDirty.value) {
      const sections = normalizeSections(globalAppSections.value, APP_SECTIONS);
      const hidden = normalizeHiddenSections(globalAppHidden.value, APP_SECTIONS);
      await api.saveLayout({ key: APP_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
      globalAppSections.value = sections;
      globalAppHidden.value = hidden;
      globalAppDirty.value = false;
      store.apps.forEach((a) => {
        if (a.useGlobalSections !== false) {
          a.sectionOrder = [...sections];
          a.hiddenSections = [...hidden];
        }
      });
      adminApps.value.forEach((a) => {
        if (a.useGlobalSections !== false) {
          a.sectionOrder = [...sections];
          a.hiddenSections = [...hidden];
        }
      });
    }

    const effective = {
      ...saved,
      useGlobalSections: saved.useGlobalSections !== false,
      customSectionOrder: normalizeSections(saved.sectionOrder, APP_SECTIONS),
      customHiddenSections: normalizeHiddenSections(saved.hiddenSections, APP_SECTIONS),
      hiddenSections: saved.useGlobalSections !== false
        ? [...globalAppHidden.value]
        : normalizeHiddenSections(saved.hiddenSections, APP_SECTIONS),
      sectionOrder: saved.useGlobalSections !== false
        ? [...globalAppSections.value]
        : normalizeSections(saved.sectionOrder, APP_SECTIONS),
    };
    if (appForm._id) {
      const i = adminApps.value.findIndex((a) => a._id === effective._id);
      if (i !== -1) adminApps.value[i] = effective;
    } else {
      adminApps.value.push(effective);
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
    showToast(useGlobal ? '已保存(使用全站统一排序)' : '已保存(当前 APP 独立排序)');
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
function addAppNetdisk() {
  if (appForm.netdiskLinks.length >= 8) return showToast('最多添加 8 个网盘');
  appForm.netdiskLinks.push(emptyAppNetdisk());
}
function removeAppNetdisk(i) {
  appForm.netdiskLinks.splice(i, 1);
  if (!appForm.netdiskLinks.length) appForm.netdiskLinks.push(emptyAppNetdisk());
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

/* ===== 影视分类管理(与网站 / APP 分类独立) ===== */
const mediaCatModalOpen = ref(false);
const mediaCatIconUploading = ref(false);
const mediaCatForm = reactive({ _id: '', name: '', emoji: '🎬', description: '', icon: '' });

const mediaCatList = computed(() => {
  const map = new Map();
  store.mediaCategories.forEach((c) => map.set(c.name, { ...c }));
  store.medias.forEach((m) => {
    const n = String(m.category || '').trim();
    if (n && !map.has(n)) map.set(n, { _id: '', name: n });
  });
  return [...map.values()];
});
function mediaCountOf(name) {
  return store.medias.filter((m) => m.category === name).length;
}
function openAddMediaCat() {
  Object.assign(mediaCatForm, { _id: '', name: '', emoji: '🎬', description: '', icon: '' });
  mediaCatModalOpen.value = true;
}
function openEditMediaCat(c) {
  Object.assign(mediaCatForm, {
    _id: c._id, name: c.name, emoji: c.emoji || '🎬', description: c.description || '', icon: c.icon || '',
  });
  mediaCatModalOpen.value = true;
}
async function onPickMediaCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  mediaCatIconUploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    mediaCatForm.icon = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    mediaCatIconUploading.value = false;
  }
}
async function saveMediaCat() {
  const name = mediaCatForm.name.trim();
  if (!name) return showToast('请填写影视分类名称');
  const payload = {
    name, emoji: mediaCatForm.emoji.trim() || '🎬',
    description: mediaCatForm.description.trim(), icon: mediaCatForm.icon.trim(),
  };
  try {
    if (mediaCatForm._id) {
      const old = store.mediaCategories.find((x) => x._id === mediaCatForm._id);
      const updated = await api.updateMediaCategory(mediaCatForm._id, payload);
      const i = store.mediaCategories.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.mediaCategories[i] = updated;
      if (old && old.name !== updated.name) {
        store.medias.forEach((m) => { if (m.category === old.name) m.category = updated.name; });
      }
    } else {
      const created = await api.createMediaCategory(payload);
      store.mediaCategories.push(created);
    }
    mediaCatModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '影视分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeMediaCat(c) {
  if (!c._id) return showToast('该分类还没登记到目录,先点「登记/改名」保存一次即可管理');
  if (!(await confirmRef.value.confirm({
    title: '删除影视分类',
    message: `删除「${c.name}」后,该分类下的 ${mediaCountOf(c.name)} 部影视会变为未分类(影视本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteMediaCategory(c._id);
    store.mediaCategories = store.mediaCategories.filter((x) => x._id !== c._id);
    store.medias.forEach((m) => { if (m.category === c.name) m.category = ''; });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '影视分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 影视二级分类管理 ===== */
const mediaSubModalOpen = ref(false);
const mediaSubForm = reactive({ _id: '', name: '', categoryId: '', categoryName: '' });
function mediaCatOfName(name) {
  return store.mediaCategories.find((c) => c.name === name);
}
function mediaSubNamesOf(catName) {
  if (!catName) return [];
  const cat = mediaCatOfName(catName);
  const fromTable = cat
    ? store.mediaSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    : [];
  const fromData = store.medias.filter((m) => m.category === catName).map((m) => m.subcategory).filter(Boolean);
  return [...new Set([...fromTable, ...fromData])];
}
function mediaSubPills(cat) {
  const list = cat._id
    ? store.mediaSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => ({ ...s }))
    : [];
  const names = new Set(list.map((s) => s.name));
  store.medias.filter((m) => m.category === cat.name).forEach((m) => {
    const n = String(m.subcategory || '').trim();
    if (!n || names.has(n)) return;
    names.add(n);
    list.push({ _id: '', name: n, virtual: true });
  });
  return list;
}
let mediaSubSynced = false;
async function syncMediaSubcats() {
  if (!store.isAdmin || mediaSubSynced || !store.mediaCategories.length) return;
  mediaSubSynced = true;
  for (const cat of store.mediaCategories) {
    const existing = new Set(
      store.mediaSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    );
    const used = [...new Set(store.medias.filter((m) => m.category === cat.name).map((m) => m.subcategory).filter(Boolean))];
    for (const name of used) {
      if (existing.has(name)) continue;
      try {
        store.mediaSubcats.push(await api.createMediaSubcategory({ name, category: cat._id }));
      } catch { /* 已存在或接口未就绪 */ }
    }
  }
}
function openAddMediaSub(cat) {
  if (!cat._id) return showToast('请先登记该影视分类(点「登记/改名」)后再添加二级分类');
  Object.assign(mediaSubForm, { _id: '', name: '', categoryId: String(cat._id), categoryName: cat.name });
  mediaSubModalOpen.value = true;
}
function openEditMediaSub(sub, cat) {
  if (!sub._id) return showToast('该二级分类还没登记到目录,请重启 Node 服务后会自动登记');
  Object.assign(mediaSubForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category), categoryName: cat.name });
  mediaSubModalOpen.value = true;
}
async function saveMediaSub() {
  const name = mediaSubForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (mediaSubForm._id) {
      const old = store.mediaSubcats.find((x) => x._id === mediaSubForm._id);
      const updated = await api.updateMediaSubcategory(mediaSubForm._id, { name });
      const i = store.mediaSubcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.mediaSubcats[i] = updated;
      if (old && old.name !== updated.name) {
        const patch = { subcategory: updated.name };
        store.medias.forEach((m) => {
          if (m.category === mediaSubForm.categoryName && m.subcategory === old.name) Object.assign(m, patch);
        });
      }
    } else {
      const created = await api.createMediaSubcategory({ name, category: mediaSubForm.categoryId });
      store.mediaSubcats.push(created);
    }
    mediaSubModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '影视二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeMediaSub(sub, cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除影视二级分类',
    message: `删除「${sub.name}」后,该分类下影视的二级分类会被清空(影视本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteMediaSubcategory(sub._id);
    store.mediaSubcats = store.mediaSubcats.filter((x) => x._id !== sub._id);
    store.medias.forEach((m) => {
      if (m.category === cat.name && m.subcategory === sub.name) m.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '影视二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 文章分类管理(与网站 / APP / 影视分类独立) ===== */
const articleCatModalOpen = ref(false);
const articleCatIconUploading = ref(false);
const articleCatForm = reactive({ _id: '', name: '', emoji: '📰', description: '', icon: '' });
function articleCountOf(name) {
  return store.articles.filter((a) => a.category === name).length;
}
function openAddArticleCat() {
  Object.assign(articleCatForm, { _id: '', name: '', emoji: '📰', description: '', icon: '' });
  articleCatModalOpen.value = true;
}
function openEditArticleCat(c) {
  Object.assign(articleCatForm, {
    _id: c._id, name: c.name, emoji: c.emoji || '📰', description: c.description || '', icon: c.icon || '',
  });
  articleCatModalOpen.value = true;
}
async function onPickArticleCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  articleCatIconUploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    articleCatForm.icon = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    articleCatIconUploading.value = false;
  }
}
async function saveArticleCat() {
  const name = articleCatForm.name.trim();
  if (!name) return showToast('请填写文章分类名称');
  const payload = {
    name, emoji: articleCatForm.emoji.trim() || '📰',
    description: articleCatForm.description.trim(), icon: articleCatForm.icon.trim(),
  };
  try {
    if (articleCatForm._id) {
      const old = store.articleCategories.find((x) => x._id === articleCatForm._id);
      const updated = await api.updateArticleCategory(articleCatForm._id, payload);
      const i = store.articleCategories.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.articleCategories[i] = updated;
      if (old && old.name !== updated.name) {
        store.articles.forEach((a) => { if (a.category === old.name) a.category = updated.name; });
      }
    } else {
      const created = await api.createArticleCategory(payload);
      store.articleCategories.push(created);
    }
    articleCatModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '文章分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeArticleCat(c) {
  if (!c._id) return showToast('该分类还没登记到目录,先点「登记/改名」保存一次即可管理');
  if (!(await confirmRef.value.confirm({
    title: '删除文章分类',
    message: `删除「${c.name}」后,该分类下的 ${articleCountOf(c.name)} 篇文章会变为未分类(文章本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteArticleCategory(c._id);
    store.articleCategories = store.articleCategories.filter((x) => x._id !== c._id);
    store.articles.forEach((a) => { if (a.category === c.name) a.category = ''; });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '文章分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 文章二级分类管理 ===== */
const articleSubModalOpen = ref(false);
const articleSubForm = reactive({ _id: '', name: '', categoryId: '', categoryName: '' });
function articleCatOfName(name) {
  return store.articleCategories.find((c) => c.name === name);
}
function articleSubPills(cat) {
  const list = cat._id
    ? store.articleSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => ({ ...s }))
    : [];
  const names = new Set(list.map((s) => s.name));
  store.articles.filter((a) => a.category === cat.name).forEach((a) => {
    const n = String(a.subcategory || '').trim();
    if (!n || names.has(n)) return;
    names.add(n);
    list.push({ _id: '', name: n, virtual: true });
  });
  return list;
}
let articleSubSynced = false;
async function syncArticleSubcats() {
  if (!store.isAdmin || articleSubSynced || !store.articleCategories.length) return;
  articleSubSynced = true;
  for (const cat of store.articleCategories) {
    const existing = new Set(
      store.articleSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    );
    const used = [...new Set(store.articles.filter((a) => a.category === cat.name).map((a) => a.subcategory).filter(Boolean))];
    for (const name of used) {
      if (existing.has(name)) continue;
      try {
        store.articleSubcats.push(await api.createArticleSubcategory({ name, category: cat._id }));
      } catch { /* 已存在或接口未就绪 */ }
    }
  }
}
function openAddArticleSub(cat) {
  if (!cat._id) return showToast('请先登记该文章分类(点「登记/改名」)后再添加二级分类');
  Object.assign(articleSubForm, { _id: '', name: '', categoryId: String(cat._id), categoryName: cat.name });
  articleSubModalOpen.value = true;
}
function openEditArticleSub(sub, cat) {
  if (!sub._id) return showToast('该二级分类还没登记到目录,请重启 Node 服务后会自动登记');
  Object.assign(articleSubForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category), categoryName: cat.name });
  articleSubModalOpen.value = true;
}
async function saveArticleSub() {
  const name = articleSubForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (articleSubForm._id) {
      const old = store.articleSubcats.find((x) => x._id === articleSubForm._id);
      const updated = await api.updateArticleSubcategory(articleSubForm._id, { name });
      const i = store.articleSubcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.articleSubcats[i] = updated;
      if (old && old.name !== updated.name) {
        const patch = { subcategory: updated.name };
        store.articles.forEach((a) => {
          if (a.category === articleSubForm.categoryName && a.subcategory === old.name) Object.assign(a, patch);
        });
      }
    } else {
      const created = await api.createArticleSubcategory({ name, category: articleSubForm.categoryId });
      store.articleSubcats.push(created);
    }
    articleSubModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '文章二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeArticleSub(sub, cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除文章二级分类',
    message: `删除「${sub.name}」后,该分类下文章的二级分类会被清空(文章本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteArticleSubcategory(sub._id);
    store.articleSubcats = store.articleSubcats.filter((x) => x._id !== sub._id);
    store.articles.forEach((a) => {
      if (a.category === cat.name && a.subcategory === sub.name) a.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '文章二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 图书分类管理(与网站 / APP / 影视 / 文章分类独立) ===== */
const bookCatModalOpen = ref(false);
const bookCatIconUploading = ref(false);
const bookCatForm = reactive({ _id: '', name: '', emoji: '📚', description: '', icon: '' });
function bookCountOf(name) {
  return store.books.filter((b) => b.category === name).length;
}
function openAddBookCat() {
  Object.assign(bookCatForm, { _id: '', name: '', emoji: '📚', description: '', icon: '' });
  bookCatModalOpen.value = true;
}
function openEditBookCat(c) {
  Object.assign(bookCatForm, {
    _id: c._id, name: c.name, emoji: c.emoji || '📚', description: c.description || '', icon: c.icon || '',
  });
  bookCatModalOpen.value = true;
}
async function onPickBookCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  bookCatIconUploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    bookCatForm.icon = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    bookCatIconUploading.value = false;
  }
}
async function saveBookCat() {
  const name = bookCatForm.name.trim();
  if (!name) return showToast('请填写图书分类名称');
  const payload = {
    name, emoji: bookCatForm.emoji.trim() || '📚',
    description: bookCatForm.description.trim(), icon: bookCatForm.icon.trim(),
  };
  try {
    if (bookCatForm._id) {
      const old = store.bookCategories.find((x) => x._id === bookCatForm._id);
      const updated = await api.updateBookCategory(bookCatForm._id, payload);
      const i = store.bookCategories.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.bookCategories[i] = updated;
      if (old && old.name !== updated.name) {
        store.books.forEach((b) => { if (b.category === old.name) b.category = updated.name; });
      }
    } else {
      const created = await api.createBookCategory(payload);
      store.bookCategories.push(created);
    }
    bookCatModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '图书分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeBookCat(c) {
  if (!c._id) return showToast('该分类还没登记到目录,先点「登记/改名」保存一次即可管理');
  if (!(await confirmRef.value.confirm({
    title: '删除图书分类',
    message: `删除「${c.name}」后,该分类下的 ${bookCountOf(c.name)} 本图书会变为未分类(图书本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteBookCategory(c._id);
    store.bookCategories = store.bookCategories.filter((x) => x._id !== c._id);
    store.books.forEach((b) => { if (b.category === c.name) b.category = ''; });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '图书分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 图书二级分类管理 ===== */
const bookSubModalOpen = ref(false);
const bookSubForm = reactive({ _id: '', name: '', categoryId: '', categoryName: '' });
function bookCatOfName(name) {
  return store.bookCategories.find((c) => c.name === name);
}
function bookSubPills(cat) {
  const list = cat._id
    ? store.bookSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => ({ ...s }))
    : [];
  const names = new Set(list.map((s) => s.name));
  store.books.filter((b) => b.category === cat.name).forEach((b) => {
    const n = String(b.subcategory || '').trim();
    if (!n || names.has(n)) return;
    names.add(n);
    list.push({ _id: '', name: n, virtual: true });
  });
  return list;
}
let bookSubSynced = false;
async function syncBookSubcats() {
  if (!store.isAdmin || bookSubSynced || !store.bookCategories.length) return;
  bookSubSynced = true;
  for (const cat of store.bookCategories) {
    const existing = new Set(
      store.bookSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    );
    const used = [...new Set(store.books.filter((b) => b.category === cat.name).map((b) => b.subcategory).filter(Boolean))];
    for (const name of used) {
      if (existing.has(name)) continue;
      try {
        store.bookSubcats.push(await api.createBookSubcategory({ name, category: cat._id }));
      } catch { /* 已存在或接口未就绪 */ }
    }
  }
}
function openAddBookSub(cat) {
  if (!cat._id) return showToast('请先登记该图书分类(点「登记/改名」)后再添加二级分类');
  Object.assign(bookSubForm, { _id: '', name: '', categoryId: String(cat._id), categoryName: cat.name });
  bookSubModalOpen.value = true;
}
function openEditBookSub(sub, cat) {
  if (!sub._id) return showToast('该二级分类还没登记到目录,请重启 Node 服务后会自动登记');
  Object.assign(bookSubForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category), categoryName: cat.name });
  bookSubModalOpen.value = true;
}
async function saveBookSub() {
  const name = bookSubForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (bookSubForm._id) {
      const old = store.bookSubcats.find((x) => x._id === bookSubForm._id);
      const updated = await api.updateBookSubcategory(bookSubForm._id, { name });
      const i = store.bookSubcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.bookSubcats[i] = updated;
      if (old && old.name !== updated.name) {
        const patch = { subcategory: updated.name };
        store.books.forEach((b) => {
          if (b.category === bookSubForm.categoryName && b.subcategory === old.name) Object.assign(b, patch);
        });
      }
    } else {
      const created = await api.createBookSubcategory({ name, category: bookSubForm.categoryId });
      store.bookSubcats.push(created);
    }
    bookSubModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '图书二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removeBookSub(sub, cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除图书二级分类',
    message: `删除「${sub.name}」后,该分类下图书的二级分类会被清空(图书本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteBookSubcategory(sub._id);
    store.bookSubcats = store.bookSubcats.filter((x) => x._id !== sub._id);
    store.books.forEach((b) => {
      if (b.category === cat.name && b.subcategory === sub.name) b.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '图书二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}


/* ===== 写真分类管理(与网站 / APP / 影视 / 文章分类独立) ===== */
const photoCatModalOpen = ref(false);
const photoCatIconUploading = ref(false);
const photoCatForm = reactive({ _id: '', name: '', emoji: '📷', description: '', icon: '' });
function photoCountOf(name) {
  return store.photos.filter((b) => b.category === name).length;
}
function openAddPhotoCat() {
  Object.assign(photoCatForm, { _id: '', name: '', emoji: '📷', description: '', icon: '' });
  photoCatModalOpen.value = true;
}
function openEditPhotoCat(c) {
  Object.assign(photoCatForm, {
    _id: c._id, name: c.name, emoji: c.emoji || '📷', description: c.description || '', icon: c.icon || '',
  });
  photoCatModalOpen.value = true;
}
async function onPickPhotoCatIcon(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  photoCatIconUploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    photoCatForm.icon = r.url;
    showToast('图标已上传');
  } catch (err) {
    showToast(err.message);
  } finally {
    photoCatIconUploading.value = false;
  }
}
async function savePhotoCat() {
  const name = photoCatForm.name.trim();
  if (!name) return showToast('请填写写真分类名称');
  const payload = {
    name, emoji: photoCatForm.emoji.trim() || '📷',
    description: photoCatForm.description.trim(), icon: photoCatForm.icon.trim(),
  };
  try {
    if (photoCatForm._id) {
      const old = store.photoCategories.find((x) => x._id === photoCatForm._id);
      const updated = await api.updatePhotoCategory(photoCatForm._id, payload);
      const i = store.photoCategories.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.photoCategories[i] = updated;
      if (old && old.name !== updated.name) {
        store.photos.forEach((b) => { if (b.category === old.name) b.category = updated.name; });
      }
    } else {
      const created = await api.createPhotoCategory(payload);
      store.photoCategories.push(created);
    }
    photoCatModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '写真分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removePhotoCat(c) {
  if (!c._id) return showToast('该分类还没登记到目录,先点「登记/改名」保存一次即可管理');
  if (!(await confirmRef.value.confirm({
    title: '删除写真分类',
    message: `删除「${c.name}」后,该分类下的 ${photoCountOf(c.name)} 张写真会变为未分类(写真本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deletePhotoCategory(c._id);
    store.photoCategories = store.photoCategories.filter((x) => x._id !== c._id);
    store.photos.forEach((b) => { if (b.category === c.name) b.category = ''; });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '写真分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 写真二级分类管理 ===== */
const photoSubModalOpen = ref(false);
const photoSubForm = reactive({ _id: '', name: '', categoryId: '', categoryName: '' });
function photoCatOfName(name) {
  return store.photoCategories.find((c) => c.name === name);
}
function photoSubPills(cat) {
  const list = cat._id
    ? store.photoSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => ({ ...s }))
    : [];
  const names = new Set(list.map((s) => s.name));
  store.photos.filter((b) => b.category === cat.name).forEach((b) => {
    const n = String(b.subcategory || '').trim();
    if (!n || names.has(n)) return;
    names.add(n);
    list.push({ _id: '', name: n, virtual: true });
  });
  return list;
}
let photoSubSynced = false;
async function syncPhotoSubcats() {
  if (!store.isAdmin || photoSubSynced || !store.photoCategories.length) return;
  photoSubSynced = true;
  for (const cat of store.photoCategories) {
    const existing = new Set(
      store.photoSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    );
    const used = [...new Set(store.photos.filter((b) => b.category === cat.name).map((b) => b.subcategory).filter(Boolean))];
    for (const name of used) {
      if (existing.has(name)) continue;
      try {
        store.photoSubcats.push(await api.createPhotoSubcategory({ name, category: cat._id }));
      } catch { /* 已存在或接口未就绪 */ }
    }
  }
}
function openAddPhotoSub(cat) {
  if (!cat._id) return showToast('请先登记该写真分类(点「登记/改名」)后再添加二级分类');
  Object.assign(photoSubForm, { _id: '', name: '', categoryId: String(cat._id), categoryName: cat.name });
  photoSubModalOpen.value = true;
}
function openEditPhotoSub(sub, cat) {
  if (!sub._id) return showToast('该二级分类还没登记到目录,请重启 Node 服务后会自动登记');
  Object.assign(photoSubForm, { _id: sub._id, name: sub.name, categoryId: String(sub.category), categoryName: cat.name });
  photoSubModalOpen.value = true;
}
async function savePhotoSub() {
  const name = photoSubForm.name.trim();
  if (!name) return showToast('请填写二级分类名称');
  try {
    if (photoSubForm._id) {
      const old = store.photoSubcats.find((x) => x._id === photoSubForm._id);
      const updated = await api.updatePhotoSubcategory(photoSubForm._id, { name });
      const i = store.photoSubcats.findIndex((x) => x._id === updated._id);
      if (i !== -1) store.photoSubcats[i] = updated;
      if (old && old.name !== updated.name) {
        const patch = { subcategory: updated.name };
        store.photos.forEach((b) => {
          if (b.category === photoSubForm.categoryName && b.subcategory === old.name) Object.assign(b, patch);
        });
      }
    } else {
      const created = await api.createPhotoSubcategory({ name, category: photoSubForm.categoryId });
      store.photoSubcats.push(created);
    }
    photoSubModalOpen.value = false;
    showToast('已保存');
  } catch (e) {
    showToast(e.status === 404 ? '写真二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}
async function removePhotoSub(sub, cat) {
  if (!(await confirmRef.value.confirm({
    title: '删除写真二级分类',
    message: `删除「${sub.name}」后,该分类下写真的二级分类会被清空(写真本身保留)。确定吗?`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deletePhotoSubcategory(sub._id);
    store.photoSubcats = store.photoSubcats.filter((x) => x._id !== sub._id);
    store.photos.forEach((b) => {
      if (b.category === cat.name && b.subcategory === sub.name) b.subcategory = '';
    });
    showToast('已删除');
  } catch (e) {
    showToast(e.status === 404 ? '写真二级分类接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

/* ===== 书签导入:先在本地解析预览,二次确认后才写入数据库 ===== */
const importView = ref('bookmark');  // bookmark | backup,导入面板内的子标签
const importing = ref(false);
const importResult = ref('');
const importHtml = ref('');        // 已选文件的原文,确认时才提交
const importFileName = ref('');
const importPreview = ref(null);   // { groups, totalSites, totalNew, totalDup }
const IMPORT_MAX_CATEGORIES = 60;  // 与后端保持一致
const IMPORT_MAX_PER_CATEGORY = 120;

// 本地解析 Netscape 书签 HTML:每个链接取最近一级 <H3> 文件夹作为分类名;
// 直接挂在根目录(没有文件夹)的书签单独归入「未分类」,且不占用分类数上限
const IMPORT_UNCATEGORIZED = '未分类';
function parseBookmarksHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // 先占位,保证「未分类」永远排在第一个、不会被上限挤掉
  const groups = new Map([[IMPORT_UNCATEGORIZED, []]]);
  const skippedCats = new Set();
  let skippedSites = 0;
  doc.querySelectorAll('a[href]').forEach((a) => {
    const url = (a.getAttribute('href') || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    const name = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return;
    let folder = IMPORT_UNCATEGORIZED;
    // 取最近一级 <DL> 之前的 <H3> 作为分类名(浏览器解析时 H3 可能在 <DT> 内)
    let node = a.closest('dl')?.previousElementSibling;
    let h3 = null;
    while (node && !h3) {
      h3 = node.tagName === 'H3' ? node : node.querySelector?.('h3');
      if (!h3) node = node.previousElementSibling;
    }
    if (h3) {
      folder = (h3.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) || IMPORT_UNCATEGORIZED;
    }
    if (!groups.has(folder)) {
      // 上限只约束真实分类,「未分类」单独保留
      if (groups.size > IMPORT_MAX_CATEGORIES) { skippedCats.add(folder); skippedSites++; return; }
      groups.set(folder, []);
    }
    const list = groups.get(folder);
    if (list.length >= IMPORT_MAX_PER_CATEGORY) { skippedSites++; return; }
    if (!list.some((s) => s.url === url)) list.push({ name, url: url.slice(0, 500) });
  });
  const list = [...groups.entries()]
    .filter(([, sites]) => sites.length)          // 没有未分类书签时不显示空分组
    .map(([name, sites]) => ({ name, sites }));
  return { groups: list, skippedCats: skippedCats.size, skippedSites };
}

// 生成预览:标注每个分类是新建还是已存在、每条书签是否重复
function buildImportPreview(html) {
  const { groups, skippedCats, skippedSites } = parseBookmarksHtml(html);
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
    return {
      name,
      uncategorized: name === IMPORT_UNCATEGORIZED,
      isNew: !existCats.has(name),
      sites: items, newCount, dupCount, checked: true,
    };
  });
  return { groups: out, totalSites, totalNew, totalDup, skippedCats, skippedSites };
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
    const uncat = preview.groups.find((g) => g.uncategorized);
    showToast(
      `已解析 ${preview.groups.length} 个分类 / ${preview.totalSites} 条书签`
      + (uncat ? `(含未分类 ${uncat.sites.length} 条)` : '')
      + ',确认后才会保存'
    );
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
    const r = await api.importBookmarks(payloadHtml, fileName);
    importResult.value = r.message;
    importPreview.value = null;
    importHtml.value = '';
    importFileName.value = '';
    showToast('导入完成');
    await loadData(true); // 静默刷新,不闪 loading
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

/* ===== 操作记录(服务端审计日志:谁 / 何时 / 对什么做了什么) ===== */
const opLogs = ref([]);
const opLogTotal = ref(0);
const opLogPage = ref(1);
const opLogLoading = ref(false);
const opLogTarget = ref('');
const opLogQuery = ref('');
const opLogDate = ref(''); // 按天查看:YYYY-MM-DD,空串表示全部日期
const opLogReverting = ref('');
const opLogError = ref('');
const opLogStats = reactive({ all: 0, today: 0, reverted: 0, byTarget: {} });
// 按天统计卡片:最近 7 天每天的操作量,点某天直接筛选那一天
const dailyStats = ref([]);
const dailyTotal = ref(0);
const dailyLoading = ref(false);
const activeDates = ref(new Set()); // 近半年有操作记录的日期,用于禁用空白日期
function dailyBarHeight(n) {
  const max = Math.max(1, ...dailyStats.value.map((d) => d.count));
  return `${Math.max(4, Math.round((n / max) * 100))}%`;
}

const LOG_ACTION_LABEL = {
  create: '新增', update: '修改', delete: '删除', reorder: '排序',
  import: '导入', export: '导出', review: '审核', password: '改密', login: '登录',
};
// 与后端 server/middleware/audit.js RESOURCES 的 key/label/icon 保持一致，
// 旧日志里常见的别名也在这里兜底，避免详情页出现裸英文 target。
const LOG_TARGET_META = {
  site: { label: '网站', icon: '🌐' },
  category: { label: '分类', icon: '📂' },
  subcategory: { label: '二级分类', icon: '🏷️' },
  ad: { label: '广告', icon: '📢' },
  'ad-settings': { label: '广告设置', icon: '🎛️' },
  app: { label: 'APP', icon: '📱' },
  'app-category': { label: 'APP 分类', icon: '🗂️' },
  'app-subcategory': { label: 'APP 二级分类', icon: '🏷️' },
  media: { label: '影视分享', icon: '🎬' },
  'media-category': { label: '影视分类', icon: '🎞️' },
  'media-subcategory': { label: '影视二级分类', icon: '🏷️' },
  article: { label: '文章', icon: '📰' },
  'article-category': { label: '文章分类', icon: '🗃️' },
  'article-subcategory': { label: '文章二级分类', icon: '🏷️' },
  book: { label: '图书', icon: '📚' },
  'book-category': { label: '图书分类', icon: '📚' },
  'book-subcategory': { label: '图书二级分类', icon: '🏷️' },
  photo: { label: '写真', icon: '📷' },
  'photo-category': { label: '写真分类', icon: '📷' },
  'photo-subcategory': { label: '写真二级分类', icon: '🏷️' },
  'custom-pages': { label: '自定义页面', icon: '📄' },
  'custom-page': { label: '自定义页面', icon: '📄' },
  comment: { label: '评论', icon: '💬' },
  import: { label: '数据导入', icon: '📥' },
  layout: { label: '首页布局', icon: '🧩' },
  'comment-settings': { label: '评论设置', icon: '⚙️' },
  'netdisk-settings': { label: '网盘设置', icon: '📦' },
  auth: { label: '账号', icon: '🔑' },
  'wap-stats': { label: 'WAP 统计', icon: '📊' },
  imagebed: { label: '图床', icon: '🖼️' },
};
const logTargetMeta = (target) => LOG_TARGET_META[target] || { label: target || '其它', icon: '•' };
// 按模块统一配色，日志行图标徽章、统计卡、筛选胶囊共用
const LOG_TARGET_TONE = {
  site: 'blue', category: 'amber', subcategory: 'amber', ad: 'rose', 'ad-settings': 'rose', app: 'violet',
  'app-category': 'violet', 'app-subcategory': 'violet', media: 'cyan',
  'media-category': 'cyan', 'media-subcategory': 'cyan', article: 'emerald',
  'article-category': 'emerald', 'article-subcategory': 'emerald', book: 'orange',
  'book-category': 'orange', 'book-subcategory': 'orange',
  photo: 'pink', 'photo-category': 'pink', 'photo-subcategory': 'pink',
  'custom-pages': 'indigo', 'custom-page': 'indigo', comment: 'sky',
  import: 'indigo', layout: 'teal', 'comment-settings': 'slate', 'netdisk-settings': 'slate', auth: 'slate',
  'wap-stats': 'teal', imagebed: 'pink',
};
const logTone = (target) => LOG_TARGET_TONE[target] || 'slate';
const LOG_FILTERS = [
  { value: '', label: '全部', icon: '🗂️', tone: 'slate' },
  { value: 'site', label: '网站', icon: '🌐', tone: 'blue' },
  { value: 'category', label: '分类', icon: '📂', tone: 'amber' },
  { value: 'app', label: 'APP', icon: '📱', tone: 'violet' },
  { value: 'media', label: '影视', icon: '🎬', tone: 'cyan' },
  { value: 'article', label: '文章', icon: '📰', tone: 'emerald' },
  { value: 'book', label: '图书', icon: '📚', tone: 'orange' },
  { value: 'photo', label: '写真', icon: '📷', tone: 'pink' },
  { value: 'custom-pages', label: '页面', icon: '📄', tone: 'indigo' },
  { value: 'ad', label: '广告', icon: '📢', tone: 'rose' },
  { value: 'comment', label: '评论', icon: '💬', tone: 'sky' },
  { value: 'import', label: '导入导出', icon: '📥', tone: 'indigo' },
  { value: 'layout', label: '布局', icon: '🧩', tone: 'teal' },
  { value: 'comment-settings', label: '评论设置', icon: '⚙️', tone: 'slate' },
  { value: 'netdisk-settings', label: '网盘设置', icon: '📦', tone: 'slate' },
  { value: 'auth', label: '账号', icon: '🔑', tone: 'slate' },
];

// 本地日期字符串(YYYY-MM-DD),给日期选择框的「今天」快捷用
function localDateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const logToday = localDateStr();
const logFiltered = computed(() => !!(opLogTarget.value || opLogQuery.value || opLogDate.value));

// 自定义日期日历(替代原生 <input type="date"> 弹窗)
const datePickerOpen = ref(false);
const datePickerRef = ref(null);
const datePickerPos = reactive({ top: 0, left: 0 });
const datePickerMonth = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
const datePickerCells = computed(() => {
  const y = datePickerMonth.value.getFullYear();
  const m = datePickerMonth.value.getMonth();
  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7)); // 周一开头
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = localDateStr(d);
    const hasLog = activeDates.value.has(key);
    return {
      key: i,
      date: key,
      day: d.getDate(),
      inMonth: d.getMonth() === m,
      // 跨月且有记录的日期不该和「无记录」一样淡,否则看起来像不可点
      out: d.getMonth() !== m && !hasLog,
      today: key === logToday,
      selected: key === opLogDate.value,
      future: d > now,
      empty: !hasLog,
    };
  });
});
function shiftLogMonth(n) {
  const d = datePickerMonth.value;
  datePickerMonth.value = new Date(d.getFullYear(), d.getMonth() + n, 1);
}
function toggleDatePicker() {
  if (!datePickerOpen.value) {
    if (opLogDate.value) {
      const [y, m] = opLogDate.value.split('-').map(Number);
      if (y && m) datePickerMonth.value = new Date(y, m - 1, 1);
    }
    // 弹层挂到 body,避免被面板 overflow:hidden 裁切;下方空间不够就向上展开
    const el = datePickerRef.value;
    if (el) {
      const r = el.getBoundingClientRect();
      const popH = 280;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 240));
      const top = window.innerHeight - r.bottom >= popH + 12
        ? r.bottom + 6
        : Math.max(8, r.top - popH - 6);
      Object.assign(datePickerPos, { top, left });
    }
  }
  datePickerOpen.value = !datePickerOpen.value;
}
function pickLogDate(value) {
  datePickerOpen.value = false;
  setLogDate(value);
}

function fmtLogTime(v) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return `昨天 ${hm}`;
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${hm}`;
}

// 展开某条日志的详细操作内容(接口、结果、IP、字段级变更)
const logOpen = ref(new Set());
function toggleLogDetail(r) {
  const next = new Set(logOpen.value);
  if (next.has(r._id)) next.delete(r._id);
  else next.add(r._id);
  logOpen.value = next;
}
// 行内只展示前两条变更,其余收进「详情」
const logTopChanges = (r) => (Array.isArray(r.changes) ? r.changes.slice(0, 2) : []);
const logMoreChanges = (r) => Math.max((r.changes?.length || 0) - 2, 0);
// 变更已经完整表达时不再重复展示同一段说明
function logShowNote(r) {
  if (!r.detail) return false;
  const list = Array.isArray(r.changes) ? r.changes : [];
  if (!list.length) return true;
  return list.some((c) => !String(r.detail).includes(`${c.label}:`));
}

async function loadOpLogs(reset = true) {
  if (opLogLoading.value) return;
  if (reset) opLogPage.value = 1;
  opLogLoading.value = true;
  try {
    const r = await api.oplogs({
      page: opLogPage.value,
      limit: 30,
      target: opLogTarget.value,
      date: opLogDate.value,
      q: opLogQuery.value.trim(),
    });
    opLogs.value = reset ? r.items : [...opLogs.value, ...r.items];
    opLogTotal.value = r.total;
    opLogError.value = '';
    Object.assign(opLogStats, r.stats || {});
  } catch (e) {
    // 后端未重启时接口还是 404,给出可执行的提示而不是空列表
    opLogError.value = e.status === 404
      ? '服务端还没加载操作日志接口,请重启 Node 服务(如 npm start)后再刷新本页'
      : (e.message || '记录加载失败');
  } finally {
    opLogLoading.value = false;
  }
}

async function loadDailyStats() {
  if (dailyLoading.value) return;
  dailyLoading.value = true;
  try {
    const r = await api.oplogsDaily(7);
    dailyStats.value = Array.isArray(r.items) ? r.items : [];
    dailyTotal.value = r.total || 0;
    activeDates.value = new Set(Array.isArray(r.activeDates) ? r.activeDates : []);
  } catch {
    dailyStats.value = [];
    dailyTotal.value = 0;
    activeDates.value = new Set();
  } finally {
    dailyLoading.value = false;
  }
}

function loadMoreOpLogs() {
  if (opLogLoading.value || opLogs.value.length >= opLogTotal.value) return;
  opLogPage.value += 1;
  loadOpLogs(false);
}

// 输入关键词时防抖搜索
let opLogSearchTimer = null;
watch(opLogQuery, () => {
  if (tab.value !== 'log') return;
  clearTimeout(opLogSearchTimer);
  opLogSearchTimer = setTimeout(() => loadOpLogs(true), 350);
});

function setOpLogTarget(value) {
  if (opLogTarget.value === value) return;
  opLogTarget.value = value;
  loadOpLogs(true);
}

function setLogDate(value) {
  if (opLogDate.value === value) return;
  opLogDate.value = value;
  loadOpLogs(true);
}

const REVERTABLE_TARGET = new Set([
  'site', 'category', 'subcategory', 'ad', 'app', 'app-category', 'app-subcategory', 'photo',
]);
function canRevert(rec) {
  if (rec.reverted) return false;
  // 修改 / 审核:只有审计时存了旧值的记录才能还原(旧数据没有这份快照)
  if (rec.action === 'update' || rec.action === 'review') {
    return Object.keys(rec.revertFields || {}).length > 0;
  }
  if (rec.action === 'create') return REVERTABLE_TARGET.has(rec.target) && (rec.entityIds?.length || 0) > 0;
  if (rec.action === 'import') return (rec.entityIds?.length || 0) > 0;
  return false;
}

const REVERT_DELETE = {
  site: (id) => api.deleteSite(id, true),
  category: (id) => api.deleteCategory(id, true),
  subcategory: (id) => api.deleteSubcategory(id, true),
  ad: (id) => api.deleteAd(id, true),
  app: (id) => api.deleteApp(id, true),
  'app-category': (id) => api.deleteAppCategory(id, true),
  'app-subcategory': (id) => api.deleteAppSubcategory(id, true),
  photo: (id) => api.deletePhoto(id, true),
};

async function revertOpLog(rec) {
  if (!canRevert(rec) || opLogReverting.value) return;
  const isEdit = rec.action === 'update' || rec.action === 'review';
  const fieldCount = Object.keys(rec.revertFields || {}).length;
  const siteCount = rec.entityIds?.length || 0;
  const catCount = rec.catIds?.length || 0;
  const what = [
    siteCount ? `${siteCount} 条新增数据` : '',
    catCount ? `${catCount} 个新建分类` : '',
  ].filter(Boolean).join('、') || '本次新增的数据';
  const ok = await confirmRef.value.confirm({
    title: isEdit ? '还原本次修改' : '回撤本次操作',
    message: isEdit
      ? `将把本次修改的 ${fieldCount} 个字段还原为修改前的值,确定回撤吗?`
      : `将删除${what},确定回撤吗?`,
    confirmText: '回撤',
    danger: true,
  });
  if (!ok) return;

  opLogReverting.value = rec._id;
  let failed = 0;
  const run = async (fn) => {
    try { await fn(); } catch { failed++; }
  };
  try {
    if (isEdit) {
      // 修改类回撤由服务端按日志里的旧值写回,并清缓存
      await api.markOplogReverted(rec._id);
    } else {
      if (rec.action === 'import') {
        for (const id of rec.entityIds || []) await run(() => api.deleteSite(id, true));
        // 分类里若还有别处加进来的网站就保留,避免误删
        for (const id of rec.catIds || []) {
          const hasOther = store.sites.some(
            (s) => String(s.category?._id || s.category) === id && !(rec.entityIds || []).includes(s._id)
          );
          if (!hasOther) await run(() => api.deleteCategory(id, true));
        }
      } else {
        const remove = REVERT_DELETE[rec.target];
        if (remove) for (const id of rec.entityIds || []) await run(() => remove(id));
      }
      await api.markOplogReverted(rec._id);
    }
    rec.reverted = true;
    showToast(isEdit ? '已还原本次修改' : (failed ? `已回撤(${failed} 项可能已被手动删除)` : '已回撤'));
    await loadData(true);
    await loadOpLogs(true);
  } catch (e) {
    showToast(e.message || '回撤失败');
  } finally {
    opLogReverting.value = '';
  }
}

async function onClearOpLogs() {
  if (!opLogTotal.value) return;
  const ok = await confirmRef.value.confirm({
    title: '清空操作记录',
    message: `共 ${opLogStats.all} 条记录,清空后无法恢复,确定清空吗?`,
    confirmText: '清空',
    danger: true,
  });
  if (!ok) return;
  try {
    await api.clearOplogs();
    opLogs.value = [];
    opLogTotal.value = 0;
    opLogPage.value = 1;
    Object.assign(opLogStats, { all: 0, today: 0, reverted: 0, byTarget: {} });
    showToast('记录已清空');
    await loadDailyStats();
  } catch (e) {
    showToast(e.message || '清空失败');
  }
}

/* ===== 数据可视化面板 ===== */
// 所有统计都基于 store 现有数据实时计算,无需额外请求
const heatOf = (s) => (s.views || 0) + (s.clicks || 0) * 2 + (s.likes || 0) * 5;
// 五类内容统一汇总:网站 / APP / 影视 / 文章 / 图书
const dashAllContent = computed(() => [
  ...store.sites, ...store.apps, ...store.medias, ...store.articles, ...store.books, ...store.photos,
]);

const dashTotal = computed(() => ({
  sites: store.sites.length,
  categories: store.categories.length,
  subcats: store.subcats.length,
  apps: store.apps.length,
  appCategories: store.appCategories.length,
  medias: store.medias.length,
  mediaCategories: store.mediaCategories.length,
  articles: store.articles.length,
  articleCategories: store.articleCategories.length,
  books: store.books.length,
  bookCategories: store.bookCategories.length,
  photos: store.photos.length,
  photoCategories: store.photoCategories.length,
  ads: store.ads.length,
}));
const dashViews = computed(() => dashAllContent.value.reduce((n, s) => n + (s.views || 0), 0));
const dashClicks = computed(() => dashAllContent.value.reduce((n, s) => n + (s.clicks || 0), 0));
const dashLikes = computed(() => dashAllContent.value.reduce((n, s) => n + (s.likes || 0), 0));
const dashHeat = computed(() => dashAllContent.value.reduce((n, s) => n + heatOf(s), 0));

// 顶部核心指标卡
const dashKpis = computed(() => [
  { icon: '🌐', label: '网站总数', value: dashTotal.value.sites, bg: 'rgba(99,102,241,.14)', fg: '#6366f1', tip: '' },
  { icon: '📱', label: 'APP 总数', value: dashTotal.value.apps, bg: 'rgba(34,197,94,.14)', fg: '#22c55e', tip: '' },
  { icon: '🎬', label: '影视总数', value: dashTotal.value.medias, bg: 'rgba(239,68,68,.14)', fg: '#ef4444', tip: '' },
  { icon: '📰', label: '文章总数', value: dashTotal.value.articles, bg: 'rgba(20,184,166,.14)', fg: '#14b8a6', tip: '' },
  { icon: '📚', label: '图书总数', value: dashTotal.value.books, bg: 'rgba(59,130,246,.14)', fg: '#3b82f6', tip: '' },
  { icon: '👁️', label: '总浏览量', value: fmtK(dashViews.value), bg: 'rgba(245,158,11,.14)', fg: '#f59e0b', tip: '网站/APP/影视/文章/图书/图书详情页浏览量合计' },
  { icon: '🔥', label: '综合热度', value: fmtK(dashHeat.value), bg: 'rgba(236,72,153,.14)', fg: '#ec4899', tip: '浏览×1 + 跳转×2 + 点赞×5(全模块)' },
]);

// 分类下网站数量(条形图)
const dashCatSites = computed(() =>
  store.categories
    .map((c) => ({ name: c.name, icon: c.icon || '📁', n: store.sites.filter((s) => (s.category?._id || s.category) === c._id).length }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
);
const dashCatMax = computed(() => Math.max(1, ...dashCatSites.value.map((c) => c.n)));

// 通用:某类内容的分类分布(影视/文章),category 字段存的是分类名
function categoryCounts(categories, items) {
  return categories
    .map((c) => ({ name: c.name, icon: c.emoji || c.icon || '📁', n: items.filter((it) => it.category === c.name).length }))
    .filter((c) => c.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);
}
const dashCatMedias = computed(() => categoryCounts(store.mediaCategories, store.medias));
const dashCatArticles = computed(() => categoryCounts(store.articleCategories, store.articles));
const dashCatBooks = computed(() => categoryCounts(store.bookCategories, store.books));
const dashCatMediaMax = computed(() => Math.max(1, ...dashCatMedias.value.map((c) => c.n)));
const dashCatArticleMax = computed(() => Math.max(1, ...dashCatArticles.value.map((c) => c.n)));
const dashCatBookMax = computed(() => Math.max(1, ...dashCatBooks.value.map((c) => c.n)));

// 各平台 APP 数量(环形图)
const dashAppPlatform = computed(() => {
  const ios = store.apps.filter((a) => a.platform === 'ios').length;
  const android = store.apps.filter((a) => a.platform === 'android').length;
  const both = store.apps.filter((a) => a.platform === 'both').length;
  return [
    { label: 'Android', n: android, color: '#22c55e' },
    { label: 'iOS', n: ios, color: '#94a3b8' },
    { label: '双平台', n: both, color: '#6366f1' },
  ];
});
const dashAppPlatformTotal = computed(() => dashAppPlatform.value.reduce((n, p) => n + p.n, 0));

// 热度 Top(全模块混合:网站/APP/影视/文章/图书)
const DASH_CONTENT_KIND = [
  { key: 'site', icon: '🌐' },
  { key: 'app', icon: '📱' },
  { key: 'media', icon: '🎬' },
  { key: 'article', icon: '📰' },
  { key: 'book', icon: '📚' },
  { key: 'photo', icon: '📷' },
];
const dashTopSites = computed(() =>
  [
    ...store.sites.map((s) => ({ ...s, _kind: 'site' })),
    ...store.apps.map((s) => ({ ...s, _kind: 'app' })),
    ...store.medias.map((s) => ({ ...s, _kind: 'media' })),
    ...store.articles.map((s) => ({ ...s, _kind: 'article' })),
    ...store.books.map((s) => ({ ...s, _kind: 'book' })),
    ...store.photos.map((s) => ({ ...s, _kind: 'photo' })),
  ]
    .map((s) => ({
      name: s.name,
      heat: heatOf(s),
      kind: s._kind,
      icon: DASH_CONTENT_KIND.find((k) => k.key === s._kind)?.icon || '📄',
    }))
    .sort((a, b) => b.heat - a.heat)
    .slice(0, 8)
    .filter((s) => s.heat > 0)
);
const dashTopMax = computed(() => Math.max(1, ...dashTopSites.value.map((s) => s.heat)));

// 广告位分布
const dashAdPos = computed(() => {
  const labels = { banner: '横幅', inline: '区块间', sidebar: '侧栏', footer: '页脚', detail: '详情页', appinline: 'APP 区' };
  const pos = {};
  store.ads.forEach((a) => { pos[a.position] = (pos[a.position] || 0) + 1; });
  return Object.entries(pos)
    .map(([k, n]) => ({ label: labels[k] || k, n }))
    .sort((a, b) => b.n - a.n);
});
const dashAdPosMax = computed(() => Math.max(1, ...dashAdPos.value.map((p) => p.n)));

// 环形图路径(带圆角起点,科技感)
function ringPath(r, frac) {
  const cx = 54, cy = 54;
  const full = 2 * Math.PI * r;
  const len = Math.max(frac * full, 0.0001);
  return `${full.toFixed(2)} ${len.toFixed(2)}`;
}
const dashRing = computed(() => {
  const total = Math.max(dashAppPlatformTotal.value, 1);
  let acc = 0;
  return dashAppPlatform.value.map((p) => {
    const from = acc / total;
    acc += p.n;
    return { ...p, from, to: acc / total };
  });
});

// 仪表盘缩放函数:数值 -> 更易读
function fmtK(n) {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// 互动热度的构成分段条(浏览/跳转/点赞在综合热度中的占比)
const dashHeatSegs = computed(() => {
  const views = dashViews.value;
  const clicks = dashClicks.value * 2;
  const likes = dashLikes.value * 5;
  const total = views + clicks + likes;
  if (!total) return [];
  const seg = (v, c, t) => ({ k: t, c, w: Math.max((v / total) * 100, v ? 2 : 0), t: `${t} ${fmtK(v)}` });
  return [
    seg(views, '#6366f1', '浏览'),
    seg(clicks, '#22c55e', '跳转'),
    seg(likes, '#f59e0b', '点赞'),
  ].filter((s) => s.w > 0);
});

/* ===== WAP 移动端数据统计 ===== */
const wapData = ref(null);
const wapLoading = ref(false);
const wapError = ref('');

const WAP_DEVICE_LABEL = { mobile: '手机', tablet: '平板', desktop: '电脑' };
const WAP_DEVICE_ICON = { mobile: '📱', tablet: '💻', desktop: '🖥️' };
const WAP_DEVICE_COLOR = { mobile: '#6366f1', tablet: '#22c55e', desktop: '#f59e0b' };
const WAP_ACTION_LABEL = { view: '浏览', click: '点击', like: '点赞', visit: '首页访问' };
const WAP_ACTION_COLOR = { view: '#6366f1', click: '#22c55e', like: '#f59e0b', visit: '#ec4899' };

async function loadWapStats() {
  wapLoading.value = true;
  wapError.value = '';
  try {
    wapData.value = await api.wapStats();
  } catch (e) {
    wapError.value = e.message || '加载失败';
  } finally {
    wapLoading.value = false;
  }
}
async function clearWapStats() {
  if (!wapData.value?.total) return;
  const ok = await confirmRef.value.confirm({
    title: '清空访问统计',
    message: `共 ${wapData.value.total} 条访问统计,清空后无法恢复,确定清空吗?`,
    confirmText: '清空',
    danger: true,
  });
  if (!ok) return;
  try {
    await api.clearWapStats();
    wapData.value = null;
    showToast('访问统计已清空');
  } catch (e) {
    showToast(e.message || '清空失败');
  }
}

const wapTotal = computed(() => wapData.value?.total || 0);
const wapToday = computed(() => wapData.value?.today || 0);
const wapDesktop = computed(() => wapData.value?.desktop || 0);
const wapMobile = computed(() => wapData.value?.mobile || 0);
const wapHome = computed(() => wapData.value?.home || 0);
const wapByDevice = computed(() => wapData.value?.byDevice || {});
const wapByOs = computed(() => wapData.value?.byOs || {});
const wapByBrowser = computed(() => wapData.value?.byBrowser || {});
const wapByAction = computed(() => wapData.value?.byAction || {});
const wapByKind = computed(() => wapData.value?.byKind || {});
const wapTop = computed(() => wapData.value?.topTargets || []);
const wapTrend = computed(() => wapData.value?.trend || []);
const wapTrendDetail = computed(() => wapData.value?.trendDetail || {});

// 归一化占比列表(取前若干,补「其他」)
function wapShares(obj, top = 5) {
  const entries = Object.entries(obj || {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  if (!total) return [];
  const picked = entries.slice(0, top);
  const pickedSum = picked.reduce((s, [, n]) => s + n, 0);
  const out = picked.map(([k, n]) => ({ label: k || '未知', n, pct: Math.round((n / total) * 100) }));
  if (entries.length > top) {
    out.push({ label: '其他', n: total - pickedSum, pct: Math.round(((total - pickedSum) / total) * 100) });
  }
  return out;
}
const wapDeviceShares = computed(() => wapShares(wapByDevice.value, 3));
const wapOsShares = computed(() => wapShares(wapByOs.value, 5));
const wapBrowserShares = computed(() => wapShares(wapByBrowser.value, 5));
const wapActionShares = computed(() => wapShares(wapByAction.value, 3));
const WAP_KIND_META = {
  site: { label: '网站', icon: '🌐', color: '#6366f1' },
  app: { label: 'APP', icon: '📱', color: '#22c55e' },
  media: { label: '影视', icon: '🎬', color: '#ef4444' },
  article: { label: '文章', icon: '📰', color: '#14b8a6' },
  photo: { label: '写真', icon: '📷', color: '#f59e0b' },
  home: { label: '首页', icon: '🏠', color: '#ec4899' },
};
// 内容模块访问构成:始终列出全部模块(含 0 次),避免新模块因暂无数据而缺失
const WAP_KIND_ORDER = Object.keys(WAP_KIND_META);
const wapKindShares = computed(() =>
  WAP_KIND_ORDER.map((kind) => {
    const n = wapByKind.value[kind] || 0;
    const meta = WAP_KIND_META[kind];
    return {
      kind, label: meta.label, icon: meta.icon, color: meta.color, n,
      pct: Math.round((n / Math.max(wapTotal.value, 1)) * 100),
    };
  }).sort((a, b) => b.n - a.n || WAP_KIND_ORDER.indexOf(a.kind) - WAP_KIND_ORDER.indexOf(b.kind))
);
const wapKindCount = (kind) => wapByKind.value[kind] || 0;

// 趋势图最大值
const wapTrendMax = computed(() => Math.max(1, ...wapTrend.value.map((t) => t.n)));
// 环形图:设备占比(手机 / 平板 / 电脑)
const wapDeviceRing = computed(() => {
  const total = Math.max(wapTotal.value, 1);
  let acc = 0;
  return wapDeviceShares.value.map((s) => {
    const from = acc / total;
    acc += s.n;
    return { ...s, from, to: acc / total };
  });
});

/* ===== 地区分布地图 ===== */
const wapByProvince = computed(() => wapData.value?.byProvince || {});
// 省份名 -> 用户数(归一化后),用于地图着色
const wapProvinceMap = computed(() => {
  const map = {};
  for (const [name, n] of Object.entries(wapByProvince.value)) {
    const full = normalizeProvince(name);
    if (full) map[full] = (map[full] || 0) + n;
  }
  return map;
});
// 地图省份着色数据:每个省份 { name, d, n, hot }
const wapMapProvinces = computed(() => {
  const max = Math.max(1, ...Object.values(wapProvinceMap.value));
  return chinaProvinces.map((p) => {
    const n = wapProvinceMap.value[p.name] || 0;
    return { ...p, n, level: n > 0 ? Math.max(1, Math.ceil((n / max) * 5)) : 0 };
  });
});
// 地图省份标签:简称 + 标签坐标(用于 SVG 文字标注)
const wapMapLabels = computed(() =>
  chinaProvinces
    .map((p) => {
      const pt = PROVINCE_LABELS[p.name];
      if (!pt) return null;
      // 简称:去掉「省/市/自治区/特别行政区」等后缀
      const short = p.name.replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/g, '');
      return { name: p.name, short, x: pt.x, y: pt.y, n: wapProvinceMap.value[p.name] || 0 };
    })
    .filter(Boolean)
);
// 地区排行(省份 -> 用户数,降序,排除未知)
const wapProvinceRank = computed(() =>
  Object.entries(wapProvinceMap.value)
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({ name: name.replace(/(省|市|自治区|特别行政区)$/g, ''), n }))
);
// 地图最大用户数(用于热力分级提示)
const wapProvinceMax = computed(() => Math.max(0, ...Object.values(wapProvinceMap.value)));
// 未知地区用户数(内网/未解析 IP)
const wapProvinceUnknown = computed(() => wapByProvince.value['未知'] || 0);
// 地图唯一用户总数(所有省份之和,不含未知)
const wapProvinceTotal = computed(() => Object.values(wapProvinceMap.value).reduce((s, n) => s + n, 0));

// 省份详细构成(设备/系统/浏览器/动作),按归一化省份名索引,供地图悬停提示
const wapByProvinceDetail = computed(() => {
  const raw = wapData.value?.byProvinceDetail || {};
  const map = {};
  for (const [name, detail] of Object.entries(raw)) {
    const full = normalizeProvince(name);
    const key = full || name;
    if (!map[key]) {
      map[key] = { n: 0, devices: [], oss: [], browsers: [], actions: [] };
    }
    map[key].n += detail.n || 0;
    // 合并分布(同名项累加)
    const merge = (target, list) => {
      for (const item of list || []) {
        const found = target.find((t) => t.name === item.name);
        if (found) found.n += item.n;
        else target.push({ name: item.name, n: item.n });
      }
    };
    merge(map[key].devices, detail.devices);
    merge(map[key].oss, detail.oss);
    merge(map[key].browsers, detail.browsers);
    merge(map[key].actions, detail.actions);
  }
  // 各分布排序
  for (const k of Object.keys(map)) {
    const sortDesc = (a, b) => b.n - a.n;
    map[k].devices.sort(sortDesc);
    map[k].oss.sort(sortDesc);
    map[k].browsers.sort(sortDesc);
    map[k].actions.sort(sortDesc);
  }
  return map;
});

// 地图悬停提示框状态
const wapTooltip = reactive({ show: false, x: 0, y: 0, name: '', n: 0, devices: [], oss: [], browsers: [], actions: [] });
function onProvEnter(p, ev) {
  const detail = wapByProvinceDetail.value[p.name] || { n: p.n || 0, devices: [], oss: [], browsers: [], actions: [] };
  wapTooltip.show = true;
  wapTooltip.name = p.name;
  wapTooltip.n = p.n || 0;
  wapTooltip.devices = detail.devices || [];
  wapTooltip.oss = detail.oss || [];
  wapTooltip.browsers = detail.browsers || [];
  wapTooltip.actions = detail.actions || [];
  moveTooltip(ev);
}
// 通用提示框定位:相对指定容器跟随鼠标,右侧/底部溢出时翻转,避免被面板裁切
function positionTip(state, ev, anchorSel) {
  const wrap = ev.currentTarget?.closest?.(anchorSel) || ev.currentTarget;
  const wrapRect = wrap.getBoundingClientRect();
  const tip = wrap.querySelector?.('.wap-tooltip');
  const tipW = tip ? tip.offsetWidth : 200;
  const tipH = tip ? tip.offsetHeight : 200;
  let x = ev.clientX - wrapRect.left + 16;
  let y = ev.clientY - wrapRect.top + 14;
  // 右侧溢出 -> 翻到鼠标左侧
  if (x + tipW > wrapRect.width - 4) x = ev.clientX - wrapRect.left - tipW - 16;
  // 底部溢出 -> 翻到鼠标上方
  if (y + tipH > wrapRect.height - 4) y = ev.clientY - wrapRect.top - tipH - 14;
  state.x = Math.max(4, x);
  state.y = Math.max(4, y);
}
function moveTooltip(ev) {
  positionTip(wapTooltip, ev, '.wap-map-wrap');
}
function onProvLeave() {
  wapTooltip.show = false;
}

// 趋势柱悬停提示:复用地图提示框的样式与字段
const trendTip = reactive({ show: false, x: 0, y: 0, date: '', n: 0, devices: [], oss: [], browsers: [], actions: [] });
function onTrendEnter(t, ev) {
  const d = wapTrendDetail.value[t.date] || { n: t.n || 0, devices: [], oss: [], browsers: [], actions: [] };
  trendTip.show = true;
  trendTip.date = t.date;
  trendTip.n = t.n || 0;
  trendTip.devices = d.devices || [];
  trendTip.oss = d.oss || [];
  trendTip.browsers = d.browsers || [];
  trendTip.actions = d.actions || [];
  moveTrendTooltip(ev);
}
// 趋势提示框用 fixed 定位(视口坐标),避免被滚动面板裁切
function moveTrendTooltip(ev) {
  const tip = document.querySelector('.wap-trend-tip');
  const tipW = tip ? tip.offsetWidth : 200;
  const tipH = tip ? tip.offsetHeight : 220;
  let x = ev.clientX + 16;
  let y = ev.clientY + 14;
  if (x + tipW > window.innerWidth - 4) x = ev.clientX - tipW - 16;
  if (y + tipH > window.innerHeight - 4) y = ev.clientY - tipH - 14;
  trendTip.x = Math.max(4, x);
  trendTip.y = Math.max(4, y);
}
function onTrendLeave() {
  trendTip.show = false;
}
// 省份详情弹窗状态
const provModal = reactive({ show: false, name: '', short: '', n: 0, devices: [], oss: [], browsers: [], actions: [], level: 0 });
function onProvClick(p) {
  const detail = wapByProvinceDetail.value[p.name] || { n: p.n || 0, devices: [], oss: [], browsers: [], actions: [] };
  provModal.show = true;
  provModal.name = p.name;
  provModal.short = p.name.replace(/(壮族自治区|回族自治区|维吾尔自治区|特别行政区|自治区|省|市)$/g, '');
  provModal.n = p.n || 0;
  provModal.level = p.level || 0;
  provModal.devices = detail.devices || [];
  provModal.oss = detail.oss || [];
  provModal.browsers = detail.browsers || [];
  provModal.actions = detail.actions || [];
  wapTooltip.show = false;
}
function closeProvModal() {
  provModal.show = false;
}
// 单个网站/APP 的访问地区分布弹窗
const targetModal = reactive({ show: false, loading: false, name: '', kind: '', n: 0, byProvince: {}, byProvinceDetail: {}, detail: null, provinceMax: 0 });
const targetProvinceMap = computed(() => {
  const map = {};
  for (const [name, n] of Object.entries(targetModal.byProvince || {})) {
    const full = normalizeProvince(name);
    if (full) map[full] = (map[full] || 0) + n;
  }
  return map;
});
const targetMapProvinces = computed(() => {
  const max = Math.max(1, ...Object.values(targetProvinceMap.value));
  return chinaProvinces.map((p) => {
    const n = targetProvinceMap.value[p.name] || 0;
    return { ...p, n, level: n > 0 ? Math.max(1, Math.ceil((n / max) * 5)) : 0 };
  });
});
const targetProvinceTotal = computed(() => Object.values(targetProvinceMap.value).reduce((s, n) => s + n, 0));
const targetProvinceMax = computed(() => Math.max(0, ...Object.values(targetProvinceMap.value)));
// 站点详情弹窗的省份排行(降序,排除未知)
const targetProvinceRank = computed(() =>
  Object.entries(targetProvinceMap.value)
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({ name: name.replace(/(省|市|自治区|特别行政区)$/g, ''), full: name, n }))
);
// 站点详情弹窗:按省份拆分的详细构成(归一化省份名索引),供排序列表悬停信息
const targetByProvinceDetail = computed(() => {
  const raw = targetModal.byProvinceDetail || {};
  const map = {};
  for (const [name, detail] of Object.entries(raw)) {
    const full = normalizeProvince(name);
    const key = full || name;
    if (!map[key]) map[key] = { n: 0, devices: [], oss: [], browsers: [], actions: [] };
    map[key].n += detail.n || 0;
    const merge = (target, list) => {
      for (const item of list || []) {
        const found = target.find((t) => t.name === item.name);
        if (found) found.n += item.n;
        else target.push({ name: item.name, n: item.n });
      }
    };
    merge(map[key].devices, detail.devices);
    merge(map[key].oss, detail.oss);
    merge(map[key].browsers, detail.browsers);
    merge(map[key].actions, detail.actions);
  }
  for (const k of Object.keys(map)) {
    const sortDesc = (a, b) => b.n - a.n;
    map[k].devices.sort(sortDesc);
    map[k].oss.sort(sortDesc);
    map[k].browsers.sort(sortDesc);
    map[k].actions.sort(sortDesc);
  }
  return map;
});
async function onTopClick(t) {
  targetModal.show = true;
  targetModal.loading = true;
  targetModal.name = t.name;
  targetModal.kind = t.kind;
  targetModal.n = t.n || 0;
  targetModal.byProvince = {};
  targetModal.byProvinceDetail = {};
  targetModal.detail = null;
  try {
    const data = await api.wapTargetStats(t.id);
    targetModal.byProvince = data.byProvince || {};
    targetModal.byProvinceDetail = data.byProvinceDetail || {};
    targetModal.detail = data.detail || null;
    targetModal.n = data.total || t.n || 0;
  } catch (e) {
    showToast(e.message || '加载地区分布失败');
  } finally {
    targetModal.loading = false;
  }
}
function closeTargetModal() {
  targetModal.show = false;
}
// 站点详情弹窗:排序列表项悬停信息(省份设备/系统/浏览器/行为构成)
const targetTooltip = reactive({ show: false, x: 0, y: 0, name: '', n: 0, devices: [], oss: [], browsers: [], actions: [] });
function fillTargetTooltip(full, n) {
  const detail = targetByProvinceDetail.value[full] || { n: n || 0, devices: [], oss: [], browsers: [], actions: [] };
  targetTooltip.show = true;
  targetTooltip.name = full;
  targetTooltip.n = n || 0;
  targetTooltip.devices = detail.devices || [];
  targetTooltip.oss = detail.oss || [];
  targetTooltip.browsers = detail.browsers || [];
  targetTooltip.actions = detail.actions || [];
}
function onTargetRankEnter(item, ev) {
  fillTargetTooltip(item.full, item.n);
  moveTargetTooltip(ev);
}
// 地图省份悬停:直接显示该省信息(地图 + 排行列表共用同一 tooltip)
function onTargetMapEnter(p, ev) {
  fillTargetTooltip(p.name, p.n);
  moveTargetTooltip(ev);
}
function moveTargetTooltip(ev) {
  // 相对 .target-map-layout 定位,地图与右侧排行列表都能跟随鼠标
  const host = ev.currentTarget?.closest?.('.target-map-layout') || ev.currentTarget;
  const hostRect = host.getBoundingClientRect();
  const tip = host.querySelector?.('.target-rank-tip');
  const tipW = tip ? tip.offsetWidth : 220;
  const tipH = tip ? tip.offsetHeight : 220;
  let x = ev.clientX - hostRect.left + 14;
  let y = ev.clientY - hostRect.top + 10;
  if (x + tipW > hostRect.width - 4) x = ev.clientX - hostRect.left - tipW - 14;
  if (y + tipH > hostRect.height - 4) y = ev.clientY - hostRect.top - tipH - 10;
  if (x < 4) x = 4;
  if (y < 4) y = 4;
  targetTooltip.x = x;
  targetTooltip.y = y;
}
function onTargetRankLeave() {
  targetTooltip.show = false;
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

// 刷新后 tab 从 localStorage 恢复(可能不是 sites),watch 不会因初始值触发,
// 这里在挂载后按当前 tab 主动加载一次,避免列表空白
onMounted(() => {
  const v = tab.value;
  if (v === 'comments') loadComments();
  else if (v === 'log') { loadOpLogs(true); loadDailyStats(); }
  else if (v === 'dash') loadData(true);
  else if (v === 'wap') loadWapStats();
  else if (v === 'media') nextTick(() => mediaAdminRef.value?.load());
  else if (v === 'articles') nextTick(() => articleAdminRef.value?.load());
  else if (v === 'photos') nextTick(() => photoAdminRef.value?.load());
  else if (v === 'images') nextTick(() => imageBedRef.value?.load());
  else if (v === 'ads' && !adsLoaded.value) { adsLoaded.value = true; loadAds(); }
  else if (v === 'apps' && !appsLoaded.value) { appsLoaded.value = true; loadApps(); }
  else if (v === 'cats') { syncSubcats(); syncAppSubcats(); syncMediaSubcats(); syncArticleSubcats(); syncBookSubcats(); syncPhotoSubcats(); }
});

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
        <button v-for="t in [['sites','网站'],['cats','分类'],['ads','广告'],['apps','APP'],['media','影视'],['articles','文章'],['books','图书'],['photos','写真'],['pages','页面'],['comments','评论'],['import','导入'],['log','记录'],['dash','统计'],['wap','WAP'],['account','账号'],['images','图床']]" :key="t[0]"
          class="tab" :class="{ active: tab === t[0] }" @click="tab = t[0]">{{ t[1] }}</button>
      </div>

      <!-- 网站 -->
      <div v-if="tab === 'sites'" class="pane">
        <div class="pane-head bar-head">
          <input v-model="siteSearch" class="input pane-search" type="search"
            aria-label="搜索网站" placeholder="搜名称 / 网址 / 标签 / 简介" />
          <SelectMenu v-model="filterCat" class="slim" :options="filterOptions" placeholder="全部分类" />
          <span class="hint bar-hint" title="同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新">
            同一分类内可拖拽 ⋮⋮ 调整网站顺序,首页卡片同步更新
          </span>
          <button class="btn" @click="openGlobalSectionModal">🧩 全站详情页排序</button>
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
                  <span v-if="s.enabled === false" class="site-off-tag">已停用</span>
                </div>
                <button class="btn small site-toggle" :class="{ 'toggle-on': s.enabled !== false, 'toggle-off': s.enabled === false }"
                  :title="s.enabled === false ? '点击重新上线(前台显示)' : '点击停用(前台隐藏)'"
                  @click="toggleSiteEnabled(s)">
                  {{ s.enabled === false ? '已停用' : '已上线' }}
                </button>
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
            {{ (siteSearch || store.keyword).trim() ? `没有匹配「${(siteSearch || store.keyword).trim()}」的网站` : '暂无网站' }}
          </div>
        </div>
      </div>

      <!-- 分类:网站 / APP / 影视分类同页展示 -->
      <div v-if="tab === 'cats'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint" title="网站、APP、影视、文章、图书分类混排在一起,拖拽 ⋮⋮ 决定首页各区块的先后顺序;每行下方可维护二级分类">
            网站 + APP + 影视 + 文章 + 图书分类混排,拖拽 ⋮⋮ 决定首页区块顺序
          </span>
          <button class="btn" @click="openAddBookCat()">＋ 添加图书分类</button>
          <button class="btn" @click="openAddPhotoCat()">＋ 添加写真分类</button>
          <button class="btn" @click="openAddArticleCat()">＋ 添加文章分类</button>
          <button class="btn" @click="openAddMediaCat()">＋ 添加影视分类</button>
          <button class="btn primary bar-add" @click="openAddCat()">＋ 添加分类</button>
        </div>
        <div class="pane-body">
          <div class="list">
            <template v-for="s in homeSections" :key="s.key">
              <div class="item" :class="[s.type === 'cat' ? 'cat-item' : (s.type === 'mediacat' ? 'media-cat-item' : s.type === 'articlecat' ? 'article-cat-item' : s.type === 'bookcat' ? 'book-cat-item' : s.type === 'photocat' ? 'photo-cat-item' : 'app-cat-item'), { dragging: draggingId === s.key }]"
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
                    <template v-else>{{ s.meta.emoji || (s.type === 'mediacat' ? '🎬' : s.type === 'articlecat' ? '📰' : s.type === 'bookcat' ? '📚' : s.type === 'photocat' ? '📷' : '📱') }}</template>
                  </template>
                </span>
                <div class="meta">
                  <b>{{ s.type === 'cat' ? s.cat.name : s.name }}</b>
                  <span class="url">
                    <template v-if="s.type === 'cat'">
                      {{ s.cat.siteCount || 0 }} 个网站<template v-if="s.cat.description"> · {{ s.cat.description }}</template>
                    </template>
                    <template v-else-if="s.type === 'mediacat'">
                      {{ mediaCountOf(s.name) }} 部影视<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                    <template v-else-if="s.type === 'articlecat'">
                      {{ articleCountOf(s.name) }} 篇文章<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                    <template v-else-if="s.type === 'bookcat'">
                      {{ bookCountOf(s.name) }} 本图书<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                    <template v-else-if="s.type === 'photocat'">
                      {{ photoCountOf(s.name) }} 组写真<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                    <template v-else>
                      {{ appCountOf(s.name) }} 个 APP<template v-if="s.meta.description"> · {{ s.meta.description }}</template>
                    </template>
                  </span>
                </div>
                <span class="cnt-badge">
                  {{ s.type === 'cat' ? '网站分类' : (s.type === 'mediacat' ? '影视分类' : s.type === 'articlecat' ? '文章分类' : s.type === 'bookcat' ? '图书分类' : s.type === 'photocat' ? '写真分类' : 'APP 分类') }}
                </span>
                <div class="ops">
                  <button class="btn small" @click="s.type === 'cat' ? openEditCat(s.cat) : (s.type === 'mediacat' ? openEditMediaCat(s.meta) : s.type === 'articlecat' ? openEditArticleCat(s.meta) : s.type === 'bookcat' ? openEditBookCat(s.meta) : s.type === 'photocat' ? openEditPhotoCat(s.meta) : openEditAppCat(s.meta))">
                    {{ s.type === 'cat' ? '编辑' : (s.meta._id ? '编辑' : '登记/改名') }}
                  </button>
                  <button v-if="s.type === 'cat' || s.meta._id" class="btn small danger"
                    @click="s.type === 'cat' ? removeCat(s.cat) : (s.type === 'mediacat' ? removeMediaCat(s.meta) : s.type === 'articlecat' ? removeArticleCat(s.meta) : s.type === 'bookcat' ? removeBookCat(s.meta) : s.type === 'photocat' ? removePhotoCat(s.meta) : removeAppCat(s.meta))">删除</button>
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
                <template v-else-if="s.type === 'appcat'">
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
                <template v-else-if="s.type === 'articlecat'">
                  <button
                    v-for="sub in articleSubPills(s.meta)" :key="sub.name" class="sub-pill"
                    :class="{ virtual: sub.virtual }"
                    :title="sub.virtual ? '尚未登记到目录(重启服务后自动登记)' : `点击重命名「${sub.name}」`"
                    @click="openEditArticleSub(sub, s.meta)"
                  >
                    {{ sub.name }}<i v-if="!sub.virtual" class="x" title="删除该二级分类" @click.stop="removeArticleSub(sub, s.meta)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddArticleSub(s.meta)">＋ 添加二级分类</button>
                </template>
                <template v-else-if="s.type === 'bookcat'">
                  <button
                    v-for="sub in bookSubPills(s.meta)" :key="sub.name" class="sub-pill"
                    :class="{ virtual: sub.virtual }"
                    :title="sub.virtual ? '尚未登记到目录(重启服务后自动登记)' : `点击重命名「${sub.name}」`"
                    @click="openEditBookSub(sub, s.meta)"
                  >
                    {{ sub.name }}<i v-if="!sub.virtual" class="x" title="删除该二级分类" @click.stop="removeBookSub(sub, s.meta)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddBookSub(s.meta)">＋ 添加二级分类</button>
                </template>
                <template v-else-if="s.type === 'photocat'">
                  <button
                    v-for="sub in photoSubPills(s.meta)" :key="sub.name" class="sub-pill"
                    :class="{ virtual: sub.virtual }"
                    :title="sub.virtual ? '尚未登记到目录(重启服务后自动登记)' : `点击重命名「${sub.name}」`"
                    @click="openEditPhotoSub(sub, s.meta)"
                  >
                    {{ sub.name }}<i v-if="!sub.virtual" class="x" title="删除该二级分类" @click.stop="removePhotoSub(sub, s.meta)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddPhotoSub(s.meta)">＋ 添加二级分类</button>
                </template>
                <template v-else>
                  <button
                    v-for="sub in mediaSubPills(s.meta)" :key="sub.name" class="sub-pill"
                    :class="{ virtual: sub.virtual }"
                    :title="sub.virtual ? '尚未登记到目录(重启服务后自动登记)' : `点击重命名「${sub.name}」`"
                    @click="openEditMediaSub(sub, s.meta)"
                  >
                    {{ sub.name }}<i v-if="!sub.virtual" class="x" title="删除该二级分类" @click.stop="removeMediaSub(sub, s.meta)">×</i>
                  </button>
                  <button class="sub-add" @click="openAddMediaSub(s.meta)">＋ 添加二级分类</button>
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
            <button class="sub-tab" :class="{ active: adGroup === 'category' }" @click="adGroup = 'category'">
              分类页 <span class="cnt">{{ categoryAdCount }}</span>
            </button>
          </div>
          <div class="ad-view-switch">
            <button class="vbtn" :class="{ active: adView === 'list' }" @click="adView = 'list'" title="列表视图">☰ 列表</button>
            <button class="vbtn" :class="{ active: adView === 'map' }" @click="adView = 'map'" title="页面位置图：点击广告位里的广告直接编辑">🗺 位置图</button>
          </div>
          <span class="hint ad-head-hint" title="拖拽 ⋮⋮ 调整顺序;「分类之间」的广告显示在所选分类区块之后">
            拖拽 ⋮⋮ 调整顺序;「分类之间」的广告显示在所选分类区块之后
          </span>
          <button class="btn primary ad-head-add" @click="openAddAd()">＋ 添加广告</button>
        </div>
        <div class="pane-body">
          <!-- 页面位置图:按真实页面结构画出广告位,点击广告直接编辑 -->
          <div v-if="adView === 'map'" class="ad-map">
            <div class="ad-map-tip">🗺 下面是「{{ adGroup === 'home' ? '首页' : adGroup === 'detail' ? '详情页' : '分类页' }}」的广告位分布，点击广告可直接修改，点「＋」在该位置新建。</div>
            <!-- 首页 -->
            <div v-if="adGroup === 'home'" class="mock-page">
              <div class="mock-topbar">🔍 全站搜索框</div>
              <div class="mock-cols">
                <div class="mock-main">
                  <div v-for="s in ['banner','inline','card','appinline','footer']" :key="s" class="mock-slot-wrap">
                    <div class="mock-content-line" v-if="s === 'inline'">📁 网站分类区块 A</div>
                    <div class="mock-content-line" v-if="s === 'appinline'">📱 APP · 🎬 影视 · 📰 文章 区块</div>
                    <div class="mock-slot" :class="'slot-' + s">
                      <div class="slot-head">
                        <span>{{ mapSlots.find((x) => x.key === s)?.label }}</span>
                        <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === s))" title="在此位置添加广告">＋</button>
                      </div>
                      <div class="slot-ads">
                        <template v-if="slotAds(mapSlots.find((x) => x.key === s)).length">
                          <button
                            v-for="a in slotAds(mapSlots.find((x) => x.key === s))" :key="a._id"
                            class="slot-ad" :class="{ off: !a.enabled }"
                            :title="`点击编辑：${a.name}`" @click="openEditAd(a)"
                          >{{ a.name }}</button>
                        </template>
                        <span v-else class="slot-empty">暂无广告</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="mock-side">
                  <div class="mock-slot slot-sidebar">
                    <div class="slot-head">
                      <span>{{ mapSlots.find((x) => x.key === 'sidebar')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'sidebar'))" title="在此位置添加广告">＋</button>
                    </div>
                    <div class="slot-ads">
                      <template v-if="slotAds(mapSlots.find((x) => x.key === 'sidebar')).length">
                        <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'sidebar'))" :key="a._id"
                          class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      </template>
                      <span v-else class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <!-- 详情页 -->
            <div v-else-if="adGroup === 'detail'" class="mock-page mock-detail">
              <div class="mock-detail-cols">
                <div class="mock-rail">
                  <div class="mock-slot slot-detailL">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'detailL')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'detailL'))" title="在此位置添加广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'detailL'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'detailL')).length" class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                </div>
                <div class="mock-detail-main">
                  <div class="mock-content-line">📄 详情正文 / 播放器 / 网盘卡片</div>
                  <div class="mock-slot slot-detail">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'detail')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'detail'))" title="在此位置添加广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'detail'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'detail')).length" class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                  <div class="mock-content-line">🔗 同分类推荐</div>
                </div>
                <div class="mock-rail">
                  <div class="mock-slot slot-detailR">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'detailR')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'detailR'))" title="在此位置添加广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'detailR'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'detailR')).length" class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <!-- 分类页 -->
            <div v-else class="mock-page mock-category">
              <div class="mock-detail-cols">
                <div class="mock-rail">
                  <div class="mock-slot slot-categoryL">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'categoryL')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'categoryL'))" title="在此位置添加广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'categoryL'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'categoryL')).length" class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                </div>
                <div class="mock-detail-main">
                  <div class="mock-content-line">📁 分类信息 + 二级分类胶囊 + 搜索</div>
                  <div class="mock-slot slot-cardgrid">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'cardgrid')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'cardgrid'))" title="在此位置添加卡片广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'cardgrid'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'cardgrid')).length" class="slot-empty">暂无卡片广告（归属选「仅分类页」或「共用」）</span>
                    </div>
                  </div>
                  <div class="mock-content-line hint-line">🗂️ 卡片按目标分类混入对应分类页网格</div>
                </div>
                <div class="mock-rail">
                  <div class="mock-slot slot-categoryR">
                    <div class="slot-head"><span>{{ mapSlots.find((x) => x.key === 'categoryR')?.label }}</span>
                      <button class="slot-add" @click="addToSlot(mapSlots.find((x) => x.key === 'categoryR'))" title="在此位置添加广告">＋</button></div>
                    <div class="slot-ads">
                      <button v-for="a in slotAds(mapSlots.find((x) => x.key === 'categoryR'))" :key="a._id" class="slot-ad" :class="{ off: !a.enabled }" :title="`点击编辑：${a.name}`" @click="openEditAd(a)">{{ a.name }}</button>
                      <span v-if="!slotAds(mapSlots.find((x) => x.key === 'categoryR')).length" class="slot-empty">暂无广告</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <!-- 列表视图 -->
          <div v-else class="list">
            <div v-for="a in filteredAds" :key="a._id" class="item ad-row"
              data-drag-kind="ad" :data-drag-id="a._id"
              :class="{ dragging: draggingId === a._id }"
              @pointerdown="onRowPointerDown($event, 'ad', a)"
            >
              <span class="drag-handle" title="拖拽排序">⋮⋮</span>
              <span class="ad-type-badge" :class="'tone-' + AD_TYPE_TONE[a.type]" :title="TYPE_LABEL[a.type]">{{ AD_TYPE_ICON[a.type] || '📢' }}</span>
              <div class="ad-main">
                <div class="ad-title-row">
                  <b>{{ a.name }}</b>
                  <span class="ad-mini-id" :title="a._id">#{{ String(a._id || '').slice(-6) }}</span>
                </div>
                <div class="ad-sub-row">
                  <span class="ad-pos">{{ posLabel(a) }}</span>
                  <span class="ad-sep">·</span>
                  <span>{{ a.clicks || 0 }} 次点击</span>
                  <span v-if="a.type === 'card' || a.type === 'appcard'" class="scope-badge">{{ (a.scope || 'home') === 'shared' ? '🔗 共用' : (a.scope || 'home') === 'category' ? '分类页卡片' : '首页卡片' }}</span>
                  <span v-if="adTimeStatus(a)" class="ad-time" :class="'ad-time-' + adTimeClass(a)">{{ adTimeStatus(a) }}</span>
                </div>
              </div>
              <button class="btn small ad-toggle" :class="{ 'toggle-on': a.enabled, 'toggle-off': !a.enabled }" @click="toggleAd(a)">
                {{ a.enabled ? '已上线' : '已停用' }}
              </button>
              <div class="ops">
                <button class="btn small ad-effect-btn" title="查看这条广告在前台的实际显示效果" @click="openAdEffect(a)">👁 效果</button>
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
          <input v-model="appSearch" class="input pane-search" type="search"
            aria-label="搜索 APP" placeholder="搜名称 / 平台 / 标签 / 简介" />
          <SelectMenu v-model="appCatFilter" class="slim" :options="appFilterOptions" placeholder="全部分类" />
          <span class="hint bar-hint" title="按一级分类分组显示;同一分类内可拖拽 ⋮⋮ 调整 APP 顺序,详情页同步更新">
            按分类分组显示;同一分类内可拖拽 ⋮⋮ 调整 APP 顺序
          </span>
          <button class="btn" @click="openGlobalAppModal">🧩 全站详情页排序</button>
          <button class="btn primary bar-add" @click="openAddApp()">＋ 添加 APP</button>
        </div>
        <div class="pane-body">
          <template v-for="group in groupedApps" :key="group.key">
            <div class="group-title">
              <span>{{ group.emoji }} {{ group.name }}</span>
              <span class="gc">{{ group.apps.length }}</span>
            </div>
            <div class="list">
              <div v-for="a in group.apps" :key="a._id" class="item app-row"
                data-drag-kind="app" :data-drag-id="a._id"
                :class="{ dragging: draggingId === a._id }"
                @pointerdown="onRowPointerDown($event, 'app', a)"
              >
                <span class="drag-handle" title="拖拽排序(同分类内)">⋮⋮</span>
                <span class="mini-thumb">
                  <img v-if="a.icon" :src="a.icon" alt="" referrerpolicy="no-referrer" />
                  <span v-else class="fb">{{ (a.name || '?').charAt(0).toUpperCase() }}</span>
                </span>
                <div class="meta">
                  <b>{{ a.name }}</b>
                  <span v-if="a.subcategory" class="sub-badge">{{ a.subcategory }}</span>
                  <span class="url">
                    {{ PLATFORM_LABEL[a.platform] || 'Android' }}<template v-if="a.version"> · v{{ a.version }}</template>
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
              <div v-if="!group.apps.length" class="empty">该分类下暂无 APP</div>
            </div>
          </template>
          <div v-if="appsErr" class="empty">
            无法加载 APP 数据:{{ appsErr }}<br />
            <span class="hint">如果是刚更新代码,请重启 Node 服务后再试</span>
          </div>
          <div v-else-if="!groupedApps.length" class="empty">
            {{ appSearch.trim() ? `没有匹配「${appSearch.trim()}」的 APP` : (adminApps.length ? '该分类下还没有 APP' : '还没有推荐 APP,点击右上角按钮添加') }}
          </div>
        </div>
      </div>

      <!-- 影视分享 -->
      <div v-if="tab === 'media'" class="pane">
        <MediaAdmin ref="mediaAdminRef" />
      </div>

      <!-- 文章 -->
      <div v-if="tab === 'articles'" class="pane">
        <ArticleAdmin ref="articleAdminRef" />
      </div>

      <!-- 图书 -->
      <div v-if="tab === 'books'" class="pane">
        <BookAdmin ref="bookAdminRef" />
      </div>
      <div v-if="tab === 'photos'" class="pane">
        <PhotoAdmin ref="photoAdminRef" />
      </div>

      <!-- 自定义页面：拖拽公共组件拼装 -->
      <div v-if="tab === 'pages'" class="pane">
        <CustomPageAdmin />
      </div>

      <!-- 图床 -->
      <div v-if="tab === 'images'" class="pane">
        <ImageBedAdmin ref="imageBedRef" />
      </div>

      <!-- 评论管理 -->
      <div v-if="tab === 'comments'" class="pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint">按网页筛选评论,可审核、隐藏、删除不当内容</span>
          <div class="cm-filters" role="group" aria-label="评论筛选">
            <button type="button" class="btn" :class="{ primary: cmFilter === 'all' }" @click="cmFilter = 'all'">
              全部 {{ cmScoped.length }}
            </button>
            <button
              type="button" class="btn" :class="{ primary: cmFilter === 'pending' }"
              :disabled="!cmPendingCount"
              @click="cmFilter = cmFilter === 'pending' ? 'all' : 'pending'"
            >待审核 {{ cmPendingCount }}</button>
            <button
              v-if="cmHiddenCount"
              type="button" class="btn" :class="{ primary: cmFilter === 'hidden' }"
              @click="cmFilter = cmFilter === 'hidden' ? 'all' : 'hidden'"
            >已隐藏 {{ cmHiddenCount }}</button>
          </div>
          <button class="btn" @click="openCommentSettings">⚙ 设置</button>
          <button class="btn bar-add" @click="loadComments">↻ 刷新</button>
        </div>
        <div class="cm-bar">
          <SelectMenu v-model="cmTarget" class="cm-target-select" :options="cmTargetOptions"
            placeholder="🌐 全部网页" />
          <input v-model="cmQuery" class="cm-search" type="search"
            aria-label="搜索评论" placeholder="搜索内容 / 昵称 / 目标 / IP" />
          <span v-if="cmTarget" class="cm-target-tag">
            正在查看:{{ cmTargets.find((t) => t.value === cmTarget)?.name || '已删除' }}
            <button type="button" title="清除网页筛选" @click="cmTarget = ''">×</button>
          </span>
          <span class="hint cm-count">共 {{ cmVisible.length }} 条 / 全站 {{ comments.length }} 条</span>
        </div>
        <div class="pane-body">
          <div v-if="commentsLoading" class="cm-loading">评论加载中…</div>
          <div v-else-if="!cmVisible.length" class="empty">{{ cmEmptyText }}</div>
          <div v-else class="cm-list">
            <div v-for="c in cmVisible" :key="c._id" class="cm-row" :class="{ 'cm-pending': c.status === 'pending', 'cm-hidden': c.status === 'hidden' }">
              <div class="cm-main">
                <div class="cm-meta">
                  <button type="button" class="cm-target" :title="`只看「${c.targetName}」的评论`"
                    @click="focusCmTarget(c)">
                    {{ COMMENT_TARGET_LABEL[c.targetType] || 'APP' }} · {{ c.targetName }}
                  </button>
                  <span class="cm-author">{{ c.author }}</span>
                  <span v-if="c.replyTo" class="cm-reply">回复 @{{ c.replyTo }}</span>
                  <span v-if="c.isAdmin" class="cm-admin">管理员</span>
                  <span v-if="c.status === 'pending'" class="cm-pending-badge">待审核</span>
                  <span v-if="c.status === 'hidden'" class="cm-hidden-badge">已隐藏</span>
                  <span
                    v-if="c.status === 'approved' && c.restoredAt"
                    class="cm-restored-badge"
                    :title="cmRestoredTitle(c)"
                  >已恢复显示</span>
                  <span class="cm-likes" :class="{ hot: (c.likes || 0) > 0 }" :title="`被点赞 ${c.likes || 0} 次`">
                    👍 {{ c.likes || 0 }}
                  </span>
                  <span v-if="c.email" class="cm-email" :title="c.email">✉ {{ c.email }}</span>
                  <span class="cm-time">{{ commentTime(c.createdAt) }}</span>
                </div>
                <p class="cm-content">{{ c.content }}</p>
                <div class="cm-env">
                  <template v-if="c.device || c.browser || c.ip">
                    <span class="cm-chip cm-chip-dev">{{ cmDeviceIcon(c) }} {{ c.device || '未知设备' }}</span>
                    <span v-if="c.os" class="cm-chip">{{ c.os }}</span>
                    <span v-if="c.browser" class="cm-chip">{{ c.browser }}</span>
                    <span v-if="c.ip" class="cm-chip cm-chip-ip" :title="`IP ${c.ip}`">
                      🌐 {{ c.ip }}<em v-if="c.ipGeo"> · {{ c.ipGeo }}</em>
                    </span>
                  </template>
                  <span v-else class="cm-chip cm-chip-off">环境未记录</span>
                  <button
                    v-if="c.ua || c.referer || c.screen || c.lang || c.visitorId"
                    type="button" class="cm-env-more"
                    @click="toggleCmEnv(c._id)"
                  >{{ cmEnvOpen[c._id] ? '收起' : '详情' }}</button>
                </div>
                <dl v-if="cmEnvOpen[c._id]" class="cm-env-detail">
                  <div><dt>浏览器标识</dt><dd class="cm-mono">{{ c.ua || '未记录' }}</dd></div>
                  <div><dt>访问页面</dt><dd class="cm-mono">{{ cmReferer(c.referer) }}</dd></div>
                  <div><dt>屏幕 / 语言</dt><dd>{{ c.screen || '未记录' }} · {{ c.lang || '未记录' }}</dd></div>
                  <div><dt>访客标识</dt><dd class="cm-mono">{{ c.visitorId || '未记录' }}</dd></div>
                </dl>
              </div>
              <div class="cm-ops">
                <button v-if="c.status === 'pending'" class="btn small primary" @click="approveComment(c)">通过</button>
                <button v-if="c.status === 'pending'" class="btn small" @click="rejectComment(c)">驳回</button>
                <button v-if="c.status === 'hidden'" class="btn small primary" @click="restoreComment(c)">恢复显示</button>
                <button v-if="c.status === 'approved'" class="btn small" @click="hideComment(c)">隐藏</button>
                <button class="btn danger small" @click="deleteComment(c)">删除</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 导入 -->
      <div v-if="tab === 'import'" class="pane">
        <div class="pane-head imp-head">
          <!-- 两块模块用子标签切换,避免纵向堆叠把书签预览挤到折叠区 -->
          <div class="imp-switch" role="tablist" aria-label="导入方式">
            <button
              type="button" role="tab" class="imp-switch-btn"
              :class="{ active: importView === 'bookmark' }"
              :aria-selected="importView === 'bookmark'"
              @click="importView = 'bookmark'"
            >
              <span class="imp-switch-ico">🔖</span>
              <span class="imp-switch-text"><b>书签导入</b><small>浏览器 HTML</small></span>
            </button>
            <button
              type="button" role="tab" class="imp-switch-btn"
              :class="{ active: importView === 'backup' }"
              :aria-selected="importView === 'backup'"
              @click="importView = 'backup'"
            >
              <span class="imp-switch-ico">🗂️</span>
              <span class="imp-switch-text"><b>数据备份</b><small>JSON 导出 / 恢复</small></span>
              <i v-if="exportTask.open" class="imp-switch-dot" :class="{ ready: exportTask.status === 'ready' }" aria-hidden="true"></i>
            </button>
          </div>
          <label
            v-if="importView === 'bookmark'"
            class="btn primary filebtn imp-head-act" :class="{ disabled: importing || !!clearingCat }"
          >
            {{ importing ? '导入中…' : (importPreview ? '重新选择文件' : '选择书签 HTML 文件') }}
            <input type="file" accept=".html,.htm" hidden :disabled="importing" @change="onPickFile" />
          </label>
          <span v-else class="io-format imp-head-act">JSON</span>
        </div>
        <!-- 书签导入:提示行(不用 title 原生提示,避免浮层遮挡标签页) -->
        <p v-if="importView === 'bookmark'" class="imp-tip">
          <template v-if="importPreview">
            <b class="imp-file">{{ importFileName }}</b>
            · {{ importPreview.groups.length }} 个分类 · {{ importPreview.totalSites }} 条书签
            · <em class="imp-new">可导入 {{ importPreview.totalNew }} 条</em>
            · 已选 {{ selectedCount }} 条<template v-if="importPreview.totalDup"> · <em class="imp-dup">重复跳过 {{ importPreview.totalDup }} 条</em></template>
            <template v-if="importPreview.skippedSites"> · <em class="imp-warn" title="受「最多 60 个分类 / 每分类 120 条」限制,这些书签本次不会导入">超出上限略过 {{ importPreview.skippedCats ? `${importPreview.skippedCats} 个分类 / ` : '' }}{{ importPreview.skippedSites }} 条</em></template>
          </template>
          <template v-else>从浏览器导出书签(书签管理器 → 导出书签 → HTML 文件)。选择文件后先解析出预览,确认无误再点击导入才会写入数据库;已存在的链接会自动跳过。</template>
        </p>
        <!-- 数据备份(JSON):网站 / APP / 广告 的导出与导入 -->
        <div v-if="importView === 'backup'" class="pane-body imp-backup">
          <p class="imp-tip">导出为 JSON 文件留存备份,或导入到其它 NavHub 环境;导出生成后需确认才会下载。</p>
          <div class="io-grid">
            <section class="io-card">
              <div class="io-card-head">
                <span class="io-card-icon down">⬇️</span>
                <div>
                  <b>导出备份</b>
                  <small>生成后需确认才会下载</small>
                </div>
              </div>
              <div class="export-list">
                <button
                  v-for="item in exportKinds" :key="item.value" type="button"
                  class="export-item" @click="exportData(item.value)"
                >
                  <span class="export-emoji">{{ item.icon }}</span>
                  <span class="export-text">
                    <b>{{ item.label }}</b>
                    <small>{{ item.desc }}</small>
                  </span>
                  <span class="export-arrow">↓</span>
                </button>
              </div>
            </section>

            <section class="io-card">
              <div class="io-card-head">
                <span class="io-card-icon up">⬆️</span>
                <div>
                  <b>导入恢复</b>
                  <small>自动识别类型,先预览再写入</small>
                </div>
              </div>
              <label class="io-drop" :class="{ disabled: jsonImporting }">
                <input type="file" accept=".json,application/json" hidden :disabled="jsonImporting" @change="onImportJsonFile" />
                <span class="io-drop-icon">{{ jsonImport.file ? '📄' : '📥' }}</span>
                <span class="io-drop-text">
                  <b>{{ jsonImport.file || '选择 JSON 备份文件' }}</b>
                  <small>{{ jsonImporting ? '正在导入…' : '点击选择,或使用浏览器拖入文件' }}</small>
                </span>
              </label>
              <div v-if="jsonImport.kind" class="io-import-confirm">
                <div class="io-file-meta">
                  <span class="io-chip">{{ KIND_LABEL[jsonImport.kind] }}</span>
                  <span>{{ jsonImport.count }} 条数据</span>
                  <span class="io-file-name" :title="jsonImport.file">{{ jsonImport.file }}</span>
                </div>
                <div class="io-mode-row">
                  <span class="io-mode-label">导入模式</span>
                  <SelectMenu v-model="jsonImport.mode" :options="jsonModeOptions" style="width: 210px" />
                  <button type="button" class="btn primary" :disabled="jsonImporting" @click="runJsonImport">
                    {{ jsonImporting ? '导入中…' : '执行导入' }}
                  </button>
                </div>
              </div>
            </section>
          </div>

          <div class="io-steps">
            <span class="io-step"><i>1</i>选择导出类型</span>
            <span class="io-step"><i>2</i>查看生成进度</span>
            <span class="io-step"><i>3</i>确认后自动下载</span>
          </div>

          <!-- 导出进度:内嵌在备份页空白区,生成完成后确认才下载 -->
          <div v-if="exportTask.open" ref="exportDockRef" class="export-dock">
            <div
              class="export-ring"
              :class="{
                busy: exportTask.status === 'preparing' || exportTask.status === 'streaming',
                error: exportTask.status === 'error',
              }"
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle class="ring-track" cx="50" cy="50" r="42"></circle>
                <circle
                  class="ring-bar" cx="50" cy="50" r="42"
                  stroke-dasharray="264"
                  :stroke-dashoffset="264 * (1 - exportTask.progress / 100)"
                ></circle>
              </svg>
              <span class="ring-pct">{{ exportTask.progress }}<small>%</small></span>
            </div>
            <div class="export-dock-info">
              <div class="export-dock-title">
                <span>{{ exportTask.icon || '📦' }}</span>
                <b>{{ exportTask.label || '正在生成备份' }}</b>
                <span class="export-stage" :class="exportTask.status">{{ exportStageText }}</span>
              </div>
              <p class="export-msg">{{ exportTask.message }}</p>
              <span class="export-file" :title="exportTask.fileName">
                {{ exportTask.fileName }}
                <em v-if="exportTask.total"> · {{ humanSize(exportTask.loaded) }} / {{ humanSize(exportTask.total) }}</em>
              </span>
            </div>
            <!-- 数据统计:网站 / 分类 / APP / 广告 的现有数量 -->
            <div class="export-stats">
              <span v-for="st in dataStats" :key="st.key" class="export-stat" :title="`当前共 ${st.value} 个${st.label}`">
                <span class="export-stat-ico">{{ st.icon }}</span>
                <b>{{ st.value }}</b>
                <small>{{ st.label }}</small>
              </span>
            </div>
            <div class="export-dock-foot">
              <button type="button" class="btn small" @click="closeExportTask">
                {{ exportTask.status === 'preparing' || exportTask.status === 'streaming' ? '取消' : '关闭' }}
              </button>
              <button v-if="exportTask.status === 'ready'" type="button" class="btn small primary" @click="confirmExportDownload">确认下载 ↓</button>
              <button v-else-if="exportTask.status === 'error'" type="button" class="btn small primary" @click="exportData(exportTask.kind)">重试</button>
              <button v-else type="button" class="btn small primary disabled" disabled>生成中…</button>
            </div>
          </div>
          <div v-else class="export-slot">
            <span class="export-slot-ico">📦</span>
            <div class="export-slot-main">
              <b>选择上方任一导出类型后,生成进度会显示在这里</b>
              <span class="export-slot-hint">
                当前数据:<template v-for="(st, i) in dataStats" :key="st.key">{{ i ? ' · ' : '' }}{{ st.label }} {{ st.value }} 个</template>
              </span>
            </div>
          </div>
          <p v-if="jsonImportResult" class="ok io-result">{{ jsonImportResult }}</p>
        </div>

        <div v-if="importView === 'bookmark'" class="pane-body">
          <p v-if="importResult" class="ok">{{ importResult }}</p>

          <!-- 未选择文件时的引导,避免大块空白 -->
          <div v-if="!importPreview" class="io-empty">
            <span class="io-empty-icon">🔖</span>
            <b>还没有选择书签文件</b>
            <span>在上方选择浏览器导出的书签 HTML,解析后可逐项勾选导入,确认前不会写入数据库</span>
          </div>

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
                    <b>
                      {{ g.name }}
                      <span v-if="g.uncategorized" class="imp-tag" title="这些书签在浏览器里直接挂在书签栏/根目录,没有归属文件夹">无文件夹</span>
                    </b>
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

      <!-- 记录:所有管理员操作日志(统计与筛选固定,只有下方日志列表滚动) -->
      <div v-if="tab === 'log'" class="pane log-pane">
        <div class="pane-head bar-head log-head">
          <span class="hint bar-hint">记录所有管理员操作:新增 / 修改 / 删除 / 排序 / 导入导出 / 登录,点「详情」可看接口与字段级变更</span>
          <div class="log-head-act">
            <button class="btn small" :disabled="opLogLoading" @click="loadOpLogs(true)">刷新</button>
            <button class="btn small danger" :disabled="!opLogTotal || opLogLoading" @click="onClearOpLogs">清空记录</button>
          </div>
        </div>

        <div class="log-fixed">
          <div class="log-sum">
            <div class="log-stat tone-blue">
              <span class="log-stat-ico">🧾</span>
              <div class="log-stat-body"><b>{{ opLogStats.all }}</b><span>累计操作</span></div>
            </div>
            <div class="log-stat tone-emerald">
              <span class="log-stat-ico">📈</span>
              <div class="log-stat-body"><b>{{ opLogStats.today }}</b><span>今日操作</span></div>
            </div>
            <div class="log-stat tone-amber">
              <span class="log-stat-ico">↩️</span>
              <div class="log-stat-body"><b>{{ opLogStats.reverted }}</b><span>已回撤</span></div>
            </div>
            <div class="log-stat wide tone-violet">
              <span class="log-stat-ico">👤</span>
              <div class="log-stat-body"><b>{{ store.username || '管理员' }}</b><span>当前操作人</span></div>
            </div>
          </div>

          <div v-if="dailyStats.length" class="log-daily">
            <div class="log-daily-head">
              <b>📊 按天统计</b>
              <span>近 {{ dailyStats.length }} 天共 {{ dailyTotal }} 次操作</span>
              <span v-if="dailyLoading" class="log-daily-loading">刷新中…</span>
              <span v-else class="log-daily-hint">点柱子查看当天记录</span>
            </div>
            <div class="log-daily-bars">
              <button v-for="d in dailyStats" :key="d.date" type="button" class="log-daily-day"
                :class="{ active: opLogDate === d.date, today: d.date === logToday, zero: d.count === 0 }"
                :disabled="d.count === 0"
                :title="d.count ? `${d.date} · ${d.count} 次操作,点击查看当天记录` : `${d.date} · 无操作记录`"
                @click="setLogDate(opLogDate === d.date ? '' : d.date)">
                <span class="log-daily-bar-wrap">
                  <span class="log-daily-bar" :style="{ height: dailyBarHeight(d.count) }"></span>
                </span>
                <em class="log-daily-num">{{ d.count }}</em>
                <span class="log-daily-date">{{ d.date === logToday ? '今天' : d.date.slice(5) }}</span>
              </button>
            </div>
          </div>

          <div class="log-toolbar">
            <div class="log-chips">
              <button v-for="f in LOG_FILTERS" :key="f.value" type="button" class="log-chip"
                :class="['tone-' + f.tone, { active: opLogTarget === f.value }]" @click="setOpLogTarget(f.value)">
                <span>{{ f.icon }}</span>{{ f.label }}
                <em v-if="f.value && opLogStats.byTarget?.[f.value]">{{ opLogStats.byTarget[f.value] }}</em>
              </button>
            </div>
            <div class="log-tools">
              <span class="log-count">
                共 <b>{{ opLogTotal }}</b> 条{{ logFiltered ? '(已筛选)' : '' }}
              </span>
              <div class="log-date-pick" ref="datePickerRef">
                <button type="button" class="log-date-trigger" :class="{ active: !!opLogDate }"
                  :title="opLogDate ? `按天查看:${opLogDate}` : '按天查看'" @click="toggleDatePicker">
                  <span>📅</span><span class="log-date-value">{{ opLogDate || '选择日期' }}</span><span class="log-date-caret">▾</span>
                </button>
                <button type="button" class="log-date-today" :class="{ active: opLogDate === logToday }"
                  @click="setLogDate(logToday)">今天</button>
                <button v-if="opLogDate" type="button" class="log-date-clear" title="清除日期" @click="setLogDate('')">×</button>

              </div>
              <input v-model="opLogQuery" class="log-search" type="search" placeholder="搜索对象 / 说明 / 操作人" />
            </div>
          </div>
        </div>

        <div class="log-scroll">
          <div v-if="opLogLoading && !opLogs.length" class="log-skeleton">加载中…</div>
          <div v-else-if="opLogError" class="log-empty">
            <span class="log-empty-ico">⚠️</span>
            <b>操作日志暂不可用</b>
            <span>{{ opLogError }}</span>
          </div>
          <div v-else-if="!opLogs.length" class="log-empty">
            <span class="log-empty-ico">🧾</span>
            <b>{{ logFiltered ? '没有匹配的操作记录' : '还没有操作记录' }}</b>
            <span>
              {{ logFiltered
                ? '换个类型、日期或关键词试试'
                : '在网站 / 分类 / APP / 广告等标签页里的新增、修改、删除都会记录在这里' }}
            </span>
          </div>
          <div v-else class="list log-list">
            <div v-for="r in opLogs" :key="r._id" class="item log-row"
              :class="{ undone: r.reverted, open: logOpen.has(r._id) }">
              <span class="log-ico" :class="'tone-' + logTone(r.target)" :title="logTargetMeta(r.target).label">
                {{ logTargetMeta(r.target).icon }}
              </span>
              <div class="meta">
                <b>
                  <em class="log-act" :class="'a-' + r.action">{{ LOG_ACTION_LABEL[r.action] || r.action }}</em>
                  {{ logTargetMeta(r.target).label }}<template v-if="r.label"> · {{ r.label }}</template>
                  <span v-if="r.changes && r.changes.length" class="log-num">{{ r.changes.length }} 项变更</span>
                </b>
                <div v-if="logTopChanges(r).length" class="log-diff">
                  <span v-for="(c, i) in logTopChanges(r)" :key="i" class="log-diff-item">
                    <em>{{ c.label }}</em>
                    <s>{{ c.from }}</s><i class="ar">→</i><span class="v">{{ c.to }}</span>
                  </span>
                  <span v-if="logMoreChanges(r)" class="log-diff-more">+{{ logMoreChanges(r) }}</span>
                </div>
                <span class="url">
                  <template v-if="r.detail && !(r.changes && r.changes.length)">{{ r.detail }} · </template>{{ fmtLogTime(r.at) }} · {{ r.username || '管理员' }}
                </span>
              </div>
              <div class="log-side">
                <span v-if="r.reverted" class="cnt-badge">已回撤</span>
                <button v-else-if="canRevert(r)" class="btn small danger" :disabled="!!opLogReverting" @click="revertOpLog(r)">
                  {{ opLogReverting === r._id ? '回撤中…' : '回撤' }}
                </button>
                <button type="button" class="btn small log-more-btn" @click="toggleLogDetail(r)">
                  {{ logOpen.has(r._id) ? '收起' : '详情' }}
                </button>
              </div>
              <div v-if="logOpen.has(r._id)" class="log-detail">
                <div class="log-detail-line">
                  <span>接口</span>
                  <code>{{ r.method || '—' }} {{ r.path || '—' }}</code>
                </div>
                <div class="log-detail-line">
                  <span>结果</span>
                  <code>{{ r.status ? `HTTP ${r.status}` : '成功' }}</code>
                </div>
                <div v-if="r.ip" class="log-detail-line">
                  <span>来源 IP</span>
                  <code>{{ r.ip }}</code>
                </div>
                <div v-if="logShowNote(r)" class="log-detail-line">
                  <span>说明</span>
                  <code>{{ r.detail }}</code>
                </div>
                <div v-if="r.changes && r.changes.length" class="log-change-list">
                  <div v-for="(c, i) in r.changes" :key="i" class="log-change">
                    <span class="log-change-k">{{ c.label }}</span>
                    <span class="log-change-v old">{{ c.from }}</span>
                    <span class="log-change-ar">→</span>
                    <span class="log-change-v new">{{ c.to }}</span>
                  </div>
                </div>
                <div v-else class="log-detail-none">该操作没有字段级变更记录</div>
              </div>
            </div>
          </div>

          <button v-if="opLogs.length && opLogs.length < opLogTotal" type="button" class="btn log-more"
            :disabled="opLogLoading" @click="loadMoreOpLogs">
            {{ opLogLoading ? '加载中…' : `加载更多(${opLogTotal - opLogs.length})` }}
          </button>
        </div>
      </div>

      <!-- 账号 -->
      <div v-if="tab === 'dash'" class="pane dash-pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint">实时统计全站数据:网站/APP/影视/文章/图书的内容规模、热度排行、分类分布与平台构成,数据随管理操作实时更新</span>
          <button class="btn small" @click="loadData(true)">↻ 刷新</button>
        </div>
        <div class="pane-body dash-body">
          <!-- 核心指标卡 -->
          <div class="dash-kpis">
            <div class="dash-kpi" v-for="k in dashKpis" :key="k.label">
              <span class="dash-kpi-ico" :style="{ background: k.bg, color: k.fg }">{{ k.icon }}</span>
              <div class="dash-kpi-meta">
                <b>{{ k.value }}</b>
                <span>{{ k.label }}</span>
              </div>
              <i class="dash-kpi-tip" v-if="k.tip">{{ k.tip }}</i>
            </div>
          </div>

          <div class="dash-grid">
            <!-- 热度 Top 站点 -->
            <div class="dash-card">
              <h4 class="dash-title">🔥 热度排行<span class="dash-sub">· 全模块混合</span></h4>
              <div v-if="!dashTopSites.length" class="dash-empty">暂无热度数据,内容被访问后这里会亮起来</div>
              <div v-else class="dash-hbars">
                <div v-for="s in dashTopSites" :key="s.kind + s.name" class="dash-hbar">
                  <span class="dash-hbar-name" :title="s.name">{{ s.icon }} {{ s.name }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (s.heat / dashTopMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ fmtK(s.heat) }}</span>
                </div>
              </div>
            </div>

            <!-- 分类站点分布 -->
            <div class="dash-card">
              <h4 class="dash-title">📂 分类站点分布</h4>
              <div v-if="!dashCatSites.length" class="dash-empty">还没有分类下的站点</div>
              <div v-else class="dash-hbars">
                <div v-for="c in dashCatSites" :key="c.name" class="dash-hbar">
                  <span class="dash-hbar-name" :title="c.name">{{ c.icon }} {{ c.name }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (c.n / dashCatMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ c.n }}</span>
                </div>
              </div>
            </div>

            <!-- 影视分类分布 -->
            <div class="dash-card">
              <h4 class="dash-title">🎬 影视分类分布</h4>
              <div v-if="!dashCatMedias.length" class="dash-empty">还没有影视分类内容</div>
              <div v-else class="dash-hbars">
                <div v-for="c in dashCatMedias" :key="c.name" class="dash-hbar">
                  <span class="dash-hbar-name" :title="c.name">{{ c.icon }} {{ c.name }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (c.n / dashCatMediaMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ c.n }}</span>
                </div>
              </div>
            </div>

            <!-- 文章分类分布 -->
            <div class="dash-card">
              <h4 class="dash-title">📰 文章分类分布</h4>
              <div v-if="!dashCatArticles.length" class="dash-empty">还没有文章分类内容</div>
              <div v-else class="dash-hbars">
                <div v-for="c in dashCatArticles" :key="c.name" class="dash-hbar">
                  <span class="dash-hbar-name" :title="c.name">{{ c.icon }} {{ c.name }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (c.n / dashCatArticleMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ c.n }}</span>
                </div>
              </div>
            </div>

            <!-- 图书分类分布 -->
            <div class="dash-card">
              <h4 class="dash-title">📚 图书分类分布</h4>
              <div v-if="!dashCatBooks.length" class="dash-empty">还没有图书分类内容</div>
              <div v-else class="dash-hbars">
                <div v-for="c in dashCatBooks" :key="c.name" class="dash-hbar">
                  <span class="dash-hbar-name" :title="c.name">{{ c.icon }} {{ c.name }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (c.n / dashCatBookMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ c.n }}</span>
                </div>
              </div>
            </div>

            <!-- APP 平台环形图 -->
            <div class="dash-card dash-ring-card">
              <h4 class="dash-title">📱 APP 平台构成</h4>
              <div v-if="!dashAppPlatformTotal" class="dash-empty">暂无 APP</div>
              <div v-else class="dash-ring-wrap">
                <svg viewBox="0 0 120 120" class="dash-ring">
                  <defs>
                    <linearGradient id="dashGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stop-color="var(--accent)"/><stop offset="100%" stop-color="var(--accent-2)"/>
                    </linearGradient>
                  </defs>
                  <circle cx="60" cy="60" r="46" fill="none" stroke="var(--bg-soft)" stroke-width="12"/>
                  <circle v-for="(seg, i) in dashRing" :key="seg.label" cx="60" cy="60" r="46" fill="none"
                    :stroke="seg.color" stroke-width="12" stroke-linecap="round"
                    :stroke-dasharray="ringPath(46, seg.to - seg.from)"
                    :stroke-dashoffset="-(seg.from * 2 * Math.PI * 46)"
                    :style="{ transform: 'rotate(-90deg)', transformOrigin: 'center' }"/>
                  <text x="60" y="56" text-anchor="middle" class="dash-ring-num">{{ dashAppPlatformTotal }}</text>
                  <text x="60" y="72" text-anchor="middle" class="dash-ring-lab">APP</text>
                </svg>
                <div class="dash-legend">
                  <div v-for="seg in dashAppPlatform" :key="seg.label" class="dash-legend-item">
                    <i :style="{ background: seg.color }"></i>
                    <span>{{ seg.label }}</span>
                    <b>{{ seg.n }}</b>
                    <em>{{ Math.round(seg.n / dashAppPlatformTotal * 100) }}%</em>
                  </div>
                </div>
              </div>
            </div>

            <!-- 广告位分布 -->
            <div class="dash-card">
              <h4 class="dash-title">📢 广告位分布</h4>
              <div v-if="!dashAdPos.length" class="dash-empty">暂无广告</div>
              <div v-else class="dash-hbars">
                <div v-for="p in dashAdPos" :key="p.label" class="dash-hbar">
                  <span class="dash-hbar-name">{{ p.label }}</span>
                  <span class="dash-hbar-track">
                    <i :style="{ width: (p.n / dashAdPosMax * 100).toFixed(1) + '%' }"></i>
                  </span>
                  <span class="dash-hbar-val">{{ p.n }}</span>
                </div>
              </div>
            </div>

            <!-- 互动数据汇总 -->
            <div class="dash-card">
              <h4 class="dash-title">💬 互动热度</h4>
              <div class="dash-metrics">
                <div class="dash-metric">
                  <span class="dash-metric-dot" style="background:#6366f1"></span>
                  <div><b>{{ fmtK(dashViews) }}</b><span>浏览</span></div>
                </div>
                <div class="dash-metric">
                  <span class="dash-metric-dot" style="background:#22c55e"></span>
                  <div><b>{{ fmtK(dashClicks) }}</b><span>跳转访问</span></div>
                </div>
                <div class="dash-metric">
                  <span class="dash-metric-dot" style="background:#f59e0b"></span>
                  <div><b>{{ fmtK(dashLikes) }}</b><span>点赞</span></div>
                </div>
                <div class="dash-metric">
                  <span class="dash-metric-dot" style="background:#ec4899"></span>
                  <div><b>{{ fmtK(dashHeat) }}</b><span>综合热度</span></div>
                </div>
              </div>
              <div class="dash-heat-bar">
                <i v-for="m in dashHeatSegs" :key="m.k" :style="{ flex: m.w, background: m.c }" :title="m.t"></i>
              </div>
            </div>

            <!-- 内容规模 -->
            <div class="dash-card">
              <h4 class="dash-title">🧩 内容规模</h4>
              <div class="dash-metrics">
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#6366f1"></span><div><b>{{ dashTotal.sites }}</b><span>网站</span></div></div>
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#8b5cf6"></span><div><b>{{ dashTotal.categories }}</b><span>分类</span></div></div>
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#22c55e"></span><div><b>{{ dashTotal.apps }}</b><span>APP</span></div></div>
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#ef4444"></span><div><b>{{ dashTotal.medias }}</b><span>影视</span></div></div>
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#14b8a6"></span><div><b>{{ dashTotal.articles }}</b><span>文章</span></div></div>
                <div class="dash-metric"><span class="dash-metric-dot" style="background:#f59e0b"></span><div><b>{{ dashTotal.ads }}</b><span>广告</span></div></div>
              </div>
              <div class="dash-tags">
                <span>二级分类 {{ dashTotal.subcats }}</span>
                <span>APP 分类 {{ dashTotal.appCategories }}</span>
                <span>影视分类 {{ dashTotal.mediaCategories }}</span>
                <span>文章分类 {{ dashTotal.articleCategories }}</span>
                <span>图书分类 {{ dashTotal.bookCategories }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 访问数据统计(桌面端 + 移动端) -->
      <div v-if="tab === 'wap'" class="pane wap-pane">
        <div class="pane-head bar-head">
          <span class="hint bar-hint">访问统计:手机、平板、电脑的浏览、点击、点赞全端追踪</span>
          <div class="wap-head-act">
            <button class="btn small" :disabled="wapLoading" @click="loadWapStats">↻ 刷新</button>
            <button class="btn small danger" :disabled="!wapTotal || wapLoading" @click="clearWapStats">清空</button>
          </div>
        </div>
        <div class="pane-body wap-body">
          <div v-if="wapLoading && !wapData" class="dash-empty" style="padding:40px 0">统计加载中…</div>
          <div v-else-if="wapError" class="dash-empty" style="padding:40px 0">
            ⚠️ 访问统计暂不可用<template v-if="wapError">:{{ wapError }}</template>
          </div>
          <template v-else>
            <!-- 核心指标 -->
            <div class="dash-kpis wap-kpis">
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(99,102,241,.14);color:#6366f1">📊</span>
                <div class="dash-kpi-meta"><b>{{ wapTotal }}</b><span>访问总量</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(34,197,94,.14);color:#22c55e">🕐</span>
                <div class="dash-kpi-meta"><b>{{ wapToday }}</b><span>今日访问</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(236,72,153,.14);color:#ec4899">🏠</span>
                <div class="dash-kpi-meta"><b>{{ wapHome }}</b><span>首页访问</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(245,158,11,.14);color:#f59e0b">🖥️</span>
                <div class="dash-kpi-meta"><b>{{ wapDesktop }}</b><span>桌面端访问</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(14,165,233,.14);color:#0ea5e9">📲</span>
                <div class="dash-kpi-meta"><b>{{ wapMobile }}</b><span>移动端访问</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(239,68,68,.14);color:#ef4444">🎬</span>
                <div class="dash-kpi-meta"><b>{{ wapKindCount('media') }}</b><span>影视访问</span></div>
              </div>
              <div class="dash-kpi">
                <span class="dash-kpi-ico" style="background:rgba(20,184,166,.14);color:#14b8a6">📰</span>
                <div class="dash-kpi-meta"><b>{{ wapKindCount('article') }}</b><span>文章访问</span></div>
              </div>
            </div>

            <div class="dash-grid">
              <!-- 近 14 天趋势 -->
              <div class="dash-card" style="grid-column: 1 / -1">
                <h4 class="dash-title">📈 近 14 天访问趋势</h4>
                <div v-if="!wapTrend.some((t) => t.n)" class="dash-empty">暂无趋势数据,访问后会逐日累积</div>
                <div v-else class="wap-trend-wrap">
                  <!-- 趋势柱悬停提示框(样式复用地图提示) -->
                  <transition name="waptip">
                    <div v-if="trendTip.show" class="wap-tooltip wap-trend-tip" :style="{ left: trendTip.x + 'px', top: trendTip.y + 'px' }">
                      <div class="waptip-head">
                        <span class="waptip-name">{{ trendTip.date }}</span>
                        <span class="waptip-count">{{ trendTip.n }} 次</span>
                      </div>
                      <template v-if="trendTip.n > 0">
                        <div v-if="trendTip.devices.length" class="waptip-sec">
                          <div class="waptip-sec-title">设备</div>
                          <div class="waptip-bars">
                            <div v-for="d in trendTip.devices.slice(0, 3)" :key="d.name" class="waptip-row">
                              <span class="waptip-row-name">{{ d.name }}</span>
                              <span class="waptip-row-bar"><i :style="{ width: (d.n / trendTip.devices[0].n * 100).toFixed(1) + '%' }"></i></span>
                              <span class="waptip-row-n">{{ d.n }}</span>
                            </div>
                          </div>
                        </div>
                        <div v-if="trendTip.oss.length" class="waptip-sec">
                          <div class="waptip-sec-title">系统</div>
                          <div class="waptip-tags">
                            <span v-for="o in trendTip.oss.slice(0, 3)" :key="o.name" class="waptip-tag">{{ o.name }}<em>{{ o.n }}</em></span>
                          </div>
                        </div>
                        <div v-if="trendTip.browsers.length" class="waptip-sec">
                          <div class="waptip-sec-title">浏览器</div>
                          <div class="waptip-tags">
                            <span v-for="b in trendTip.browsers.slice(0, 3)" :key="b.name" class="waptip-tag">{{ b.name }}<em>{{ b.n }}</em></span>
                          </div>
                        </div>
                        <div v-if="trendTip.actions.length" class="waptip-sec">
                          <div class="waptip-sec-title">行为</div>
                          <div class="waptip-tags">
                            <span v-for="a in trendTip.actions.slice(0, 4)" :key="a.name" class="waptip-tag">{{ WAP_ACTION_LABEL[a.name] || a.name }}<em>{{ a.n }}</em></span>
                          </div>
                        </div>
                      </template>
                      <div v-else class="waptip-empty">暂无访问数据</div>
                    </div>
                  </transition>
                  <div class="wap-trend">
                    <div v-for="t in wapTrend" :key="t.date" class="wap-trend-col"
                      @mouseenter="onTrendEnter(t, $event)" @mousemove="moveTrendTooltip" @mouseleave="onTrendLeave">
                      <span class="wap-trend-bar" :style="{ height: (t.n / wapTrendMax * 100).toFixed(1) + '%' }"></span>
                      <em>{{ t.date.slice(5) }}</em>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 地区分布地图 -->
              <div class="dash-card wap-map-card" style="grid-column: 1 / -1">
                <h4 class="dash-title">🗺️ 地区分布<span class="dash-sub">· 唯一访客 {{ wapProvinceTotal }} 人<template v-if="wapProvinceUnknown"> · 未识别 {{ wapProvinceUnknown }}</template></span></h4>
                <div v-if="!wapProvinceTotal && !wapProvinceUnknown" class="dash-empty">暂无地区数据,访客访问后这里会点亮对应省份</div>
                <div v-else class="wap-map-wrap">
                  <!-- 省份悬停提示框 -->
                  <transition name="waptip">
                    <div v-if="wapTooltip.show" class="wap-tooltip" :style="{ left: wapTooltip.x + 'px', top: wapTooltip.y + 'px' }">
                      <div class="waptip-head">
                        <span class="waptip-name">{{ wapTooltip.name }}</span>
                        <span class="waptip-count">{{ wapTooltip.n }} 人</span>
                      </div>
                      <template v-if="wapTooltip.n > 0">
                        <div v-if="wapTooltip.devices.length" class="waptip-sec">
                          <div class="waptip-sec-title">设备</div>
                          <div class="waptip-bars">
                            <div v-for="d in wapTooltip.devices.slice(0, 3)" :key="d.name" class="waptip-row">
                              <span class="waptip-row-name">{{ d.name }}</span>
                              <span class="waptip-row-bar"><i :style="{ width: (d.n / wapTooltip.devices[0].n * 100).toFixed(1) + '%' }"></i></span>
                              <span class="waptip-row-n">{{ d.n }}</span>
                            </div>
                          </div>
                        </div>
                        <div v-if="wapTooltip.oss.length" class="waptip-sec">
                          <div class="waptip-sec-title">系统</div>
                          <div class="waptip-tags">
                            <span v-for="o in wapTooltip.oss.slice(0, 3)" :key="o.name" class="waptip-tag">{{ o.name }}<em>{{ o.n }}</em></span>
                          </div>
                        </div>
                        <div v-if="wapTooltip.browsers.length" class="waptip-sec">
                          <div class="waptip-sec-title">浏览器</div>
                          <div class="waptip-tags">
                            <span v-for="b in wapTooltip.browsers.slice(0, 3)" :key="b.name" class="waptip-tag">{{ b.name }}<em>{{ b.n }}</em></span>
                          </div>
                        </div>
                        <div v-if="wapTooltip.actions.length" class="waptip-sec">
                          <div class="waptip-sec-title">行为</div>
                          <div class="waptip-tags">
                            <span v-for="a in wapTooltip.actions.slice(0, 4)" :key="a.name" class="waptip-tag">{{ WAP_ACTION_LABEL[a.name] || a.name }}<em>{{ a.n }}</em></span>
                          </div>
                        </div>
                      </template>
                      <div v-else class="waptip-empty">暂无访问数据</div>
                    </div>
                  </transition>
                  <svg class="wap-map" viewBox="0 0 600 480" role="img" aria-label="中国各地区用户数量分布图">
                    <!-- 省份:按用户数分级着色 -->
                    <path v-for="p in wapMapProvinces" :key="p.adcode" :d="p.d"
                      :class="['wap-map-prov', 'lv' + p.level]"
                      @mouseenter="onProvEnter(p, $event)"
                      @mousemove="moveTooltip"
                      @mouseleave="onProvLeave"
                      @click="onProvClick(p)"/>
                    <!-- 省份名标签 -->
                    <text v-for="l in wapMapLabels" :key="'lab' + l.name"
                      :x="l.x" :y="l.y"
                      :class="['wap-map-label', l.n > 0 ? 'on' : '']"
                      text-anchor="middle">{{ l.short }}</text>
                    <!-- 九段线(南海诸岛海上界线) -->
                    <path v-for="(jd, i) in chinaJd" :key="'jd' + i" :d="jd" class="wap-map-jd"/>
                    <!-- 南海诸岛附图框与界线 -->
                    <rect :x="chinaSouthFrame.x" :y="chinaSouthFrame.y" :width="chinaSouthFrame.w" :height="chinaSouthFrame.h" class="wap-map-frame"/>
                    <path v-if="chinaSouthJd" :d="chinaSouthJd" class="wap-map-jd"/>
                  </svg>
                  <div class="wap-map-side">
                    <div v-if="!wapProvinceRank.length" class="dash-empty" style="padding:20px 0">暂无省份数据</div>
                    <div v-else class="wap-map-rank">
                      <div v-for="(r, i) in wapProvinceRank.slice(0, 10)" :key="r.name" class="wap-map-rank-item">
                        <span class="wap-map-rank-no" :class="'r' + (i + 1)">{{ i + 1 }}</span>
                        <span class="wap-map-rank-name" :title="r.name">{{ r.name }}</span>
                        <span class="wap-map-rank-bar"><i :style="{ width: (r.n / wapProvinceMax * 100).toFixed(1) + '%' }"></i></span>
                        <span class="wap-map-rank-n">{{ r.n }}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 省份详情弹窗 -->
              <transition name="provmodal">
                <div v-if="provModal.show" class="prov-modal-mask" @click.self="closeProvModal">
                  <div class="prov-modal">
                    <div class="prov-modal-head">
                      <div class="prov-modal-title">
                        <span class="prov-modal-dot" :class="'lv' + provModal.level"></span>
                        <span class="prov-modal-name">{{ provModal.name }}</span>
                        <span class="prov-modal-count">{{ provModal.n }} 人</span>
                      </div>
                      <button class="prov-modal-close" @click="closeProvModal" aria-label="关闭">✕</button>
                    </div>
                    <div class="prov-modal-body">
                      <!-- 小地图:高亮被点省份 -->
                      <div class="prov-modal-map">
                        <svg viewBox="0 0 600 480" role="img" :aria-label="`${provModal.name}位置`">
                          <path v-for="p in wapMapProvinces" :key="'m' + p.adcode" :d="p.d"
                            :class="['wap-map-prov', p.name === provModal.name ? 'active' : 'dim']"/>
                          <path v-for="(jd, i) in chinaJd" :key="'mjd' + i" :d="jd" class="wap-map-jd"/>
                          <rect :x="chinaSouthFrame.x" :y="chinaSouthFrame.y" :width="chinaSouthFrame.w" :height="chinaSouthFrame.h" class="wap-map-frame"/>
                          <path v-if="chinaSouthJd" :d="chinaSouthJd" class="wap-map-jd"/>
                        </svg>
                      </div>
                      <!-- 明细 -->
                      <div class="prov-modal-detail">
                        <template v-if="provModal.n > 0">
                          <div v-if="provModal.devices.length" class="pm-sec">
                            <div class="pm-sec-title">设备构成</div>
                            <div class="pm-rows">
                              <div v-for="d in provModal.devices" :key="d.name" class="pm-row">
                                <span class="pm-row-name">{{ d.name }}</span>
                                <span class="pm-row-bar"><i :style="{ width: (d.n / provModal.devices[0].n * 100).toFixed(1) + '%' }"></i></span>
                                <span class="pm-row-n">{{ d.n }}</span>
                              </div>
                            </div>
                          </div>
                          <div v-if="provModal.oss.length" class="pm-sec">
                            <div class="pm-sec-title">系统分布</div>
                            <div class="pm-tags">
                              <span v-for="o in provModal.oss" :key="o.name" class="pm-tag">{{ o.name }}<em>{{ o.n }}</em></span>
                            </div>
                          </div>
                          <div v-if="provModal.browsers.length" class="pm-sec">
                            <div class="pm-sec-title">浏览器分布</div>
                            <div class="pm-tags">
                              <span v-for="b in provModal.browsers" :key="b.name" class="pm-tag">{{ b.name }}<em>{{ b.n }}</em></span>
                            </div>
                          </div>
                          <div v-if="provModal.actions.length" class="pm-sec">
                            <div class="pm-sec-title">行为构成</div>
                            <div class="pm-tags">
                              <span v-for="a in provModal.actions" :key="a.name" class="pm-tag">{{ WAP_ACTION_LABEL[a.name] || a.name }}<em>{{ a.n }}</em></span>
                            </div>
                          </div>
                        </template>
                        <div v-else class="pm-empty">该地区暂无访问数据</div>
                      </div>
                    </div>
                  </div>
                </div>
              </transition>

              <!-- 单个网站/APP 地区分布弹窗 -->
              <transition name="provmodal">
                <div v-if="targetModal.show" class="prov-modal-mask" @click.self="closeTargetModal">
                  <div class="prov-modal">
                    <div class="prov-modal-head">
                      <div class="prov-modal-title">
                        <span class="prov-modal-dot lv5"></span>
                        <span class="prov-modal-name">{{ targetModal.name }}</span>
                        <span class="prov-modal-kind-tag">{{ targetModal.kind === 'app' ? 'APP' : (targetModal.kind === 'media' ? '影视' : targetModal.kind === 'article' ? '文章' : '网站') }}</span>
                        <span class="prov-modal-count">{{ targetModal.n }} 次</span>
                      </div>
                      <button class="prov-modal-close" @click="closeTargetModal" aria-label="关闭">✕</button>
                    </div>
                    <div class="prov-modal-body">
                      <div v-if="targetModal.loading" class="pm-empty">地区分布加载中…</div>
                      <template v-else>
                        <!-- 地图 + 排序列表 -->
                        <div class="target-map-layout">
                          <div class="prov-modal-map">
                            <svg viewBox="0 0 600 480" role="img" :aria-label="`${targetModal.name} 用户地区分布`">
                              <path v-for="p in targetMapProvinces" :key="'tm' + p.adcode" :d="p.d"
                                :class="['wap-map-prov', 'lv' + p.level]"
                                @mouseenter="onTargetMapEnter(p, $event)"
                                @mousemove="moveTargetTooltip"
                                @mouseleave="onTargetRankLeave"/>
                              <text v-for="l in wapMapLabels" :key="'tmlab' + l.name"
                                :x="l.x" :y="l.y"
                                :class="['wap-map-label', (targetProvinceMap[l.name] || 0) > 0 ? 'on' : '']"
                                text-anchor="middle">{{ l.short }}</text>
                              <path v-for="(jd, i) in chinaJd" :key="'tmjd' + i" :d="jd" class="wap-map-jd"/>
                              <rect :x="chinaSouthFrame.x" :y="chinaSouthFrame.y" :width="chinaSouthFrame.w" :height="chinaSouthFrame.h" class="wap-map-frame"/>
                              <path v-if="chinaSouthJd" :d="chinaSouthJd" class="wap-map-jd"/>
                            </svg>
                          </div>
                          <!-- 省份排序列表 + 悬停信息悬浮框(地图与列表共用) -->
                          <div class="target-rank-side">
                            <div class="target-rank-title">地区排行</div>
                            <div v-if="!targetProvinceRank.length" class="dash-empty" style="padding:12px 0">暂无省份数据</div>
                            <div v-else class="target-rank-list">
                              <div v-for="(r, i) in targetProvinceRank" :key="r.full" class="wap-map-rank-item"
                                @mouseenter="onTargetRankEnter(r, $event)"
                                @mousemove="moveTargetTooltip"
                                @mouseleave="onTargetRankLeave">
                                <span class="wap-map-rank-no" :class="'r' + (i + 1)">{{ i + 1 }}</span>
                                <span class="wap-map-rank-name" :title="r.full">{{ r.name }}</span>
                                <span class="wap-map-rank-bar"><i :style="{ width: (r.n / targetProvinceMax * 100).toFixed(1) + '%' }"></i></span>
                                <span class="wap-map-rank-n">{{ r.n }}</span>
                              </div>
                            </div>
                          </div>
                          <transition name="waptip">
                            <div v-if="targetTooltip.show" class="wap-tooltip target-rank-tip" :style="{ left: targetTooltip.x + 'px', top: targetTooltip.y + 'px' }">
                                <div class="waptip-head">
                                  <span class="waptip-name">{{ targetTooltip.name }}</span>
                                  <span class="waptip-count">{{ targetTooltip.n }} 人</span>
                                </div>
                                <template v-if="targetTooltip.n > 0">
                                  <div v-if="targetTooltip.devices.length" class="waptip-sec">
                                    <div class="waptip-sec-title">设备</div>
                                    <div class="waptip-bars">
                                      <div v-for="d in targetTooltip.devices.slice(0, 3)" :key="d.name" class="waptip-row">
                                        <span class="waptip-row-name">{{ d.name }}</span>
                                        <span class="waptip-row-bar"><i :style="{ width: (d.n / targetTooltip.devices[0].n * 100).toFixed(1) + '%' }"></i></span>
                                        <span class="waptip-row-n">{{ d.n }}</span>
                                      </div>
                                    </div>
                                  </div>
                                  <div v-if="targetTooltip.oss.length" class="waptip-sec">
                                    <div class="waptip-sec-title">系统</div>
                                    <div class="waptip-tags">
                                      <span v-for="o in targetTooltip.oss.slice(0, 3)" :key="o.name" class="waptip-tag">{{ o.name }}<em>{{ o.n }}</em></span>
                                    </div>
                                  </div>
                                  <div v-if="targetTooltip.browsers.length" class="waptip-sec">
                                    <div class="waptip-sec-title">浏览器</div>
                                    <div class="waptip-tags">
                                      <span v-for="b in targetTooltip.browsers.slice(0, 3)" :key="b.name" class="waptip-tag">{{ b.name }}<em>{{ b.n }}</em></span>
                                    </div>
                                  </div>
                                  <div v-if="targetTooltip.actions.length" class="waptip-sec">
                                    <div class="waptip-sec-title">行为</div>
                                    <div class="waptip-tags">
                                      <span v-for="a in targetTooltip.actions.slice(0, 4)" :key="a.name" class="waptip-tag">{{ WAP_ACTION_LABEL[a.name] || a.name }}<em>{{ a.n }}</em></span>
                                    </div>
                                  </div>
                                </template>
                                <div v-else class="waptip-empty">暂无访问数据</div>
                              </div>
                          </transition>
                        </div>
                        <div class="prov-modal-map-sub">· 唯一访客 {{ targetProvinceTotal }} 人</div>
                        <!-- 明细 -->
                        <div v-if="targetModal.detail" class="prov-modal-detail">
                          <div v-if="targetModal.detail.devices?.length" class="pm-sec">
                            <div class="pm-sec-title">设备构成</div>
                            <div class="pm-rows">
                              <div v-for="d in targetModal.detail.devices" :key="d.name" class="pm-row">
                                <span class="pm-row-name">{{ d.name }}</span>
                                <span class="pm-row-bar"><i :style="{ width: (d.n / targetModal.detail.devices[0].n * 100).toFixed(1) + '%' }"></i></span>
                                <span class="pm-row-n">{{ d.n }}</span>
                              </div>
                            </div>
                          </div>
                          <div v-if="targetModal.detail.oss?.length" class="pm-sec">
                            <div class="pm-sec-title">系统分布</div>
                            <div class="pm-tags">
                              <span v-for="o in targetModal.detail.oss" :key="o.name" class="pm-tag">{{ o.name }}<em>{{ o.n }}</em></span>
                            </div>
                          </div>
                          <div v-if="targetModal.detail.browsers?.length" class="pm-sec">
                            <div class="pm-sec-title">浏览器分布</div>
                            <div class="pm-tags">
                              <span v-for="b in targetModal.detail.browsers" :key="b.name" class="pm-tag">{{ b.name }}<em>{{ b.n }}</em></span>
                            </div>
                          </div>
                          <div v-if="targetModal.detail.actions?.length" class="pm-sec">
                            <div class="pm-sec-title">行为构成</div>
                            <div class="pm-tags">
                              <span v-for="a in targetModal.detail.actions" :key="a.name" class="pm-tag">{{ WAP_ACTION_LABEL[a.name] || a.name }}<em>{{ a.n }}</em></span>
                            </div>
                          </div>
                        </div>
                        <div v-else class="pm-empty">该站点暂无地区数据</div>
                      </template>
                    </div>
                  </div>
                </div>
              </transition>

              <!-- 设备构成环形图 -->
              <div class="dash-card dash-ring-card">
                <h4 class="dash-title">📱 设备构成</h4>
                <div v-if="!wapTotal" class="dash-empty">暂无数据</div>
                <div v-else class="dash-ring-wrap">
                  <svg viewBox="0 0 120 120" class="dash-ring">
                    <circle cx="60" cy="60" r="46" fill="none" stroke="var(--bg-soft)" stroke-width="12"/>
                    <circle v-for="(seg, i) in wapDeviceRing" :key="seg.label" cx="60" cy="60" r="46" fill="none"
                      :stroke="WAP_DEVICE_COLOR[seg.label] || ['#6366f1','#22c55e','#f59e0b'][i % 3]" stroke-width="12" stroke-linecap="round"
                      :stroke-dasharray="ringPath(46, seg.to - seg.from)"
                      :stroke-dashoffset="-(seg.from * 2 * Math.PI * 46)"
                      :style="{ transform: 'rotate(-90deg)', transformOrigin: 'center' }"/>
                    <text x="60" y="56" text-anchor="middle" class="dash-ring-num">{{ wapTotal }}</text>
                    <text x="60" y="72" text-anchor="middle" class="dash-ring-lab">访问</text>
                  </svg>
                  <div class="dash-legend">
                    <div v-for="s in wapDeviceShares" :key="s.label" class="dash-legend-item">
                      <i :style="{ background: WAP_DEVICE_COLOR[s.label] || ['#6366f1','#22c55e','#f59e0b'][wapDeviceShares.indexOf(s) % 3] }"></i>
                      <span>{{ WAP_DEVICE_LABEL[s.label] || s.label }}</span>
                      <b>{{ s.n }}</b><em>{{ s.pct }}%</em>
                    </div>
                  </div>
                </div>
              </div>

              <!-- 系统分布 -->
              <div class="dash-card">
                <h4 class="dash-title">🖥️ 系统分布</h4>
                <div v-if="!wapOsShares.length" class="dash-empty">暂无数据</div>
                <div v-else class="dash-hbars">
                  <div v-for="s in wapOsShares" :key="s.label" class="dash-hbar">
                    <span class="dash-hbar-name" :title="s.label">{{ s.label }}</span>
                    <span class="dash-hbar-track"><i :style="{ width: s.pct + '%' }"></i></span>
                    <span class="dash-hbar-val">{{ s.pct }}%</span>
                  </div>
                </div>
              </div>

              <!-- 浏览器分布 -->
              <div class="dash-card">
                <h4 class="dash-title">🌐 浏览器分布</h4>
                <div v-if="!wapBrowserShares.length" class="dash-empty">暂无数据</div>
                <div v-else class="dash-hbars">
                  <div v-for="s in wapBrowserShares" :key="s.label" class="dash-hbar">
                    <span class="dash-hbar-name" :title="s.label">{{ s.label }}</span>
                    <span class="dash-hbar-track"><i :style="{ width: s.pct + '%' }"></i></span>
                    <span class="dash-hbar-val">{{ s.pct }}%</span>
                  </div>
                </div>
              </div>

              <!-- 访问行为构成 -->
              <div class="dash-card">
                <h4 class="dash-title">👆 行为构成</h4>
                <div v-if="!wapActionShares.length" class="dash-empty">暂无数据</div>
                <div v-else class="dash-hbars">
                  <div v-for="s in wapActionShares" :key="s.label" class="dash-hbar">
                    <span class="dash-hbar-name">{{ WAP_ACTION_LABEL[s.label] || s.label }}</span>
                    <span class="dash-hbar-track"><i :style="{ width: s.pct + '%', background: WAP_ACTION_COLOR[s.label] || 'var(--accent)' }"></i></span>
                    <span class="dash-hbar-val">{{ s.n }}</span>
                  </div>
                </div>
              </div>

              <!-- 内容模块访问构成 -->
              <div class="dash-card">
                <h4 class="dash-title">🧩 内容模块访问构成</h4>
                <div v-if="!wapTotal" class="dash-empty">暂无数据</div>
                <div v-else class="dash-hbars">
                  <div v-for="s in wapKindShares" :key="s.kind" class="dash-hbar">
                    <span class="dash-hbar-name">{{ s.icon }} {{ s.label }}</span>
                    <span class="dash-hbar-track"><i :style="{ width: s.pct + '%', background: s.color }"></i></span>
                    <span class="dash-hbar-val">{{ s.n }}</span>
                  </div>
                </div>
              </div>

              <!-- 访问 Top -->
              <div class="dash-card" style="grid-column: 1 / -1">
                <h4 class="dash-title">🏆 访问 Top</h4>
                <div v-if="!wapTop.length" class="dash-empty">暂无排行数据</div>
                <div v-else class="wap-top">
                  <div v-for="(t, i) in wapTop" :key="t.id" class="wap-top-item" role="button" tabindex="0" @click="onTopClick(t)" @keydown.enter="onTopClick(t)">
                    <span class="wap-top-rank" :class="'r' + (i + 1)">{{ i + 1 }}</span>
                    <span class="wap-top-name" :title="`${t.name}（点击查看地区分布）`">{{ t.name }}</span>
                    <span class="wap-top-kind">{{ t.kind === 'app' ? 'APP' : (t.kind === 'media' ? '影视' : t.kind === 'article' ? '文章' : '网站') }}</span>
                    <span class="wap-top-n">{{ t.n }}</span>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </div>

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
        <label class="nv-check">
          <input type="checkbox" v-model="siteForm.enabled" />
          上线显示(取消勾选则前台不再展示该网站,后台仍可重新上线)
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
          <div class="pv-cap order-cap">详情页模块顺序 · 拖动卡片调整位置</div>
          <label class="nv-check section-mode">
            <input type="checkbox" v-model="siteForm.useGlobalSections" @change="onSiteSectionModeChange" />
            使用全站统一排序（所有网站详情页）
          </label>
          <p class="section-mode-hint">
            {{ siteForm.useGlobalSections
              ? '当前使用全站统一顺序；在下方拖动或点 👁 隐藏模块，会改为该网站的独立设置并自动取消此勾选。'
              : '当前使用独立顺序；拖动或点 👁 只影响这一个网站，其他网站仍使用全站统一设置。' }}
          </p>
          <div class="section-sort-list">
            <div v-for="key in siteOrderedSections" :key="key" class="section-card"
              :class="{ dragging: dragSectionType === 'site' && dragSectionKey === key, 'drag-over': dragSectionType === 'site' && dragSectionOver === key && dragSectionKey !== key, 'is-hidden': siteForm.hiddenSections.includes(key) }"
              draggable="true"
              @dragstart="onSectionDragStart($event, key, 'site')"
              @dragover="onSectionDragOver($event, key, 'site')"
              @drop="onSectionDrop($event, key, 'site')"
              @dragend="onSectionDragEnd">
              <div class="section-head">
                <span class="sort-handle" title="拖动排序">⠿</span>
                <b>{{ sectionIcon(key, 'site') }} {{ sectionLabel(key, 'site') }}</b>
                <button class="sec-eye" :title="siteForm.hiddenSections.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
                  @click.stop="toggleSectionHidden(key, 'site')">
                  {{ siteForm.hiddenSections.includes(key) ? '🙈' : '👁' }}
                </button>
                <span class="section-index">{{ siteOrderedSections.indexOf(key) + 1 }}</span>
              </div>
              <div class="section-body">
                <template v-if="key === 'hero'">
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
                </template>
                <template v-else-if="key === 'details'">
                  <div v-if="sitePreviewDetails" class="pv-md md-doc" v-html="sitePreviewDetails"></div>
                  <div v-else class="pv-noshot">填写「详情介绍」后,这里会实时渲染 Markdown</div>
                </template>
                <template v-else-if="key === 'shot'">
                  <div v-if="sitePreview.needVerify && !sitePreview.screenshot" class="pv-shot pv-noshot" style="text-align: center; padding: 14px 10px;">
                    🔒 该站点有访问验证<br />详情页显示「需自行查看」引导卡片
                  </div>
                  <div v-else-if="sitePreview.screenshot && pvShotOk" class="pv-shot">
                    <img :src="sitePreview.screenshot" alt="网站截图" @error="pvShotOk = false" />
                  </div>
                  <div v-else-if="!sitePreview.screenshot && !pvShotOk" class="pv-noshot">截图服务暂不可用,已隐藏</div>
                  <div v-else-if="!sitePreview.screenshot" class="pv-noshot">留空时详情页会自动生成站点截图</div>
                </template>
                <template v-else-if="key === 'stats'">
                  <div class="pv-link-tags">
                    <span class="pv-chip">🔥 热度</span><span class="pv-chip">👁 浏览</span>
                    <span class="pv-chip">🚀 跳转</span><span class="pv-chip">❤️ 点赞</span>
                  </div>
                </template>
                <template v-else-if="key === 'actions'">
                  <div class="pv-link-tags">
                    <span class="pv-chip">🚀 访问网站</span><span class="pv-chip">🤍 点赞</span><span class="pv-chip">📋 复制链接</span>
                  </div>
                </template>
                <template v-else>
                  <div class="pv-noshot">{{ sectionLabel(key, 'site') }}模块</div>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 全站统一详情页排序 -->
  <div v-if="globalSectionModalOpen" class="overlay">
    <div class="modal global-section-modal">
      <h3>全站详情页统一排序</h3>
      <p class="hint">
        拖动卡片决定所有网站详情页的模块顺序，点 👁 可隐藏/显示模块。需要单独设置的网站，可在「编辑网站」里关闭「使用全站统一排序」。
      </p>
      <div class="section-sort-list">
        <div v-for="key in globalSiteSections" :key="key" class="section-card global-section-card"
          :class="{ dragging: dragSectionType === 'site-global' && dragSectionKey === key, 'drag-over': dragSectionType === 'site-global' && dragSectionOver === key && dragSectionKey !== key, 'is-hidden': globalSiteHidden.includes(key) }"
          draggable="true"
          @dragstart="onSectionDragStart($event, key, 'site-global')"
          @dragover="onSectionDragOver($event, key, 'site-global')"
          @drop="onSectionDrop($event, key, 'site-global')"
          @dragend="onSectionDragEnd">
          <div class="section-head">
            <span class="sort-handle" title="拖动排序">⠿</span>
            <b>{{ sectionIcon(key, 'site') }} {{ sectionLabel(key, 'site') }}</b>
            <button class="sec-eye" :title="globalSiteHidden.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
              @click.stop="toggleGlobalSectionHidden(key, 'site')">
              {{ globalSiteHidden.includes(key) ? '🙈' : '👁' }}
            </button>
            <span class="section-index">{{ globalSiteSections.indexOf(key) + 1 }}</span>
          </div>
        </div>
      </div>
      <div class="actions">
        <button class="btn btn-reset-default" @click="resetGlobalSiteSections">恢复默认设置</button>
        <button class="btn" @click="globalSectionModalOpen = false">取消</button>
        <button class="btn primary" :disabled="globalSectionSaving" @click="saveGlobalSiteSections">
          {{ globalSectionSaving ? '保存中…' : '保存全站排序' }}
        </button>
      </div>
    </div>
  </div>

  <!-- 全站统一 APP 详情页排序 -->
  <div v-if="globalAppModalOpen" class="overlay">
    <div class="modal global-section-modal">
      <h3>全站 APP 详情页统一排序</h3>
      <p class="hint">
        拖动卡片决定所有 APP 详情页的模块顺序，点 👁 可隐藏/显示模块。需要单独设置的 APP，可在「编辑 APP」里关闭「使用全站统一排序」。
      </p>
      <div class="section-sort-list">
        <div v-for="key in globalAppSections" :key="key" class="section-card global-section-card"
          :class="{ dragging: dragSectionType === 'app-global' && dragSectionKey === key, 'drag-over': dragSectionType === 'app-global' && dragSectionOver === key && dragSectionKey !== key, 'is-hidden': globalAppHidden.includes(key) }"
          draggable="true"
          @dragstart="onSectionDragStart($event, key, 'app-global')"
          @dragover="onSectionDragOver($event, key, 'app-global')"
          @drop="onSectionDrop($event, key, 'app-global')"
          @dragend="onSectionDragEnd">
          <div class="section-head">
            <span class="sort-handle" title="拖动排序">⠿</span>
            <b>{{ sectionIcon(key, 'app') }} {{ sectionLabel(key, 'app') }}</b>
            <button class="sec-eye" :title="globalAppHidden.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
              @click.stop="toggleGlobalSectionHidden(key, 'app')">
              {{ globalAppHidden.includes(key) ? '🙈' : '👁' }}
            </button>
            <span class="section-index">{{ globalAppSections.indexOf(key) + 1 }}</span>
          </div>
        </div>
      </div>
      <div class="actions">
        <button class="btn btn-reset-default" @click="resetGlobalAppSections">恢复默认设置</button>
        <button class="btn" @click="globalAppModalOpen = false">取消</button>
        <button class="btn primary" :disabled="globalAppSaving" @click="saveGlobalAppSections">
          {{ globalAppSaving ? '保存中…' : '保存全站 APP 排序' }}
        </button>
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
        <div class="field"><label>名称(仅备注,不对外显示) <span class="hint-inline">前缀按下面的页面/位置/类型自动生成</span></label><input v-model="adForm.name" class="input" :placeholder="`如:${adNamePrefix}推广A`" /></div>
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
        <div class="field" v-if="adForm.position === 'inline' && adForm.type !== 'appcard'">
          <label>{{ adForm.type === 'card' ? '插入到哪个分类的卡片网格中' : '插入在哪个分类之后' }}</label>
          <SelectMenu v-model="adForm.afterCategory" :options="catOptions" placeholder="选择分类" />
        </div>
        <div class="field" v-else-if="adForm.type === 'appcard'">
          <label>插入到哪个分类的网格中(APP / 影视 / 文章)</label>
          <SelectMenu v-model="adForm.appCategory" :options="adCardCatOptions" placeholder="选择分类" />
        </div>
        <div class="field" v-if="adForm.type === 'card' || adForm.type === 'appcard'">
          <label>卡片归属 <span class="hint-inline">(选「共用」该卡片在首页和分类页都显示)</span></label>
          <SelectMenu v-model="adForm.scope" :options="[{ value: 'home', label: '🏠 仅首页卡片' }, { value: 'category', label: '🗂️ 仅分类页卡片' }, { value: 'shared', label: '🔗 共用(两个页面都显示)' }]" />
        </div>
        <div class="field">
          <label>内容类型 <span class="hint-inline">(已按上方显示位置过滤)</span></label>
          <SelectMenu v-model="adForm.type" :options="adTypeOptions" />
        </div>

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
          <div class="row" style="margin-bottom: 0; align-items: flex-start">
            <div class="field" style="flex: 0 0 96px">
              <label>图标</label>
              <input v-model="adForm.icon" class="input" maxlength="8" placeholder="📢" />
            </div>
            <div class="field" style="flex: 1; min-width: 0">
              <label>标题</label><input v-model="adForm.title" class="input" maxlength="40" placeholder="广告标题" />
            </div>
          </div>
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

        <!-- 分类模拟卡片(APP/影视/文章/图书):每种卡片样式都有对应编辑项 -->
        <template v-else-if="adForm.type === 'appcard'">
          <div class="field">
            <label>卡片样式</label>
            <SelectMenu v-model="adForm.cardStyle" :options="[
              { value: 'auto', label: '自动(按下面选择的分类判断)' },
              { value: 'app', label: '📱 APP 卡片' },
              { value: 'media', label: '🎬 影视卡片(可填评分)' },
              { value: 'article', label: '📰 文章卡片' },
              { value: 'book', label: '📚 图书卡片' },
              { value: 'photo', label: '📷 写真卡片' },
            ]" />
          </div>
          <div class="field">
            <label>封面图片 URL(可选,留空显示占位图)</label>
            <div class="row icon-row">
              <span class="icon-preview wide" :title="adForm.imageUrl || '未设置'">
                <img v-if="adForm.imageUrl" :key="adForm.imageUrl" :src="adForm.imageUrl" alt=""
                  @load="adImgOk = true" @error="adImgOk = false" />
                <span v-if="!adForm.imageUrl || adImgOk === false" class="ph">{{ adForm.imageUrl ? '🚫' : '🖼️' }}</span>
              </span>
              <input v-model="adForm.imageUrl" class="input" placeholder="https://…/cover.png" />
            </div>
          </div>
          <div class="field"><label>卡片名称</label><input v-model="adForm.title" class="input" maxlength="40" placeholder="如:追剧神器" /></div>
          <div class="field"><label>描述(可选)</label><input v-model="adForm.description" class="input" maxlength="100" placeholder="一句话描述" /></div>
          <div class="field" v-if="adCardPreviewKind === 'media'"><label>模拟评分(可选,显示为 ⭐ 数值)</label><input v-model.number="adForm.rating" type="number" min="0" max="10" step="0.1" class="input" placeholder="如:9.2" /></div>
          <div class="field"><label>模拟热度(可选,显示为 🔥 数值)</label><input v-model.number="adForm.heat" type="number" min="0" class="input" placeholder="0" /></div>
          <div class="field"><label>跳转链接(可选)</label><input v-model="adForm.linkUrl" class="input" placeholder="https://example.com" /></div>
        </template>

        <template v-else>
          <div class="field">
            <label>广告代码(可粘贴 AdSense 等联盟代码,原样渲染并执行脚本)</label>
            <textarea v-model="adForm.html" class="input code" rows="6" placeholder="<div>…</div>"></textarea>
          </div>
        </template>

        <!-- 独立广告位尺寸:不填则按广告位自适应;APP 区块前默认给卡片尺寸 -->
        <template v-if="DEFAULT_TYPES.includes(adForm.type)">
          <div class="field">
            <label>显示尺寸(px) <span class="hint-inline">已自动填入卡片尺寸 {{ CARD_AD_W }}×{{ CARD_AD_H }},清空则为自适应</span></label>
            <div class="row" style="margin-bottom: 0">
              <input v-model.number="adForm.width" type="number" min="0" max="2000" class="input" placeholder="宽度,如 232" title="宽度" />
              <input v-model.number="adForm.height" type="number" min="0" max="2000" class="input" placeholder="高度,如 210" title="高度" />
            </div>
          </div>
        </template>

        <div class="field">
          <label>投放时间段(可选,留空表示不限制)</label>
          <div class="row" style="margin-bottom: 0">
            <input v-model="adForm.startAt" type="datetime-local" class="input" title="上线时间" />
            <input v-model="adForm.endAt" type="datetime-local" class="input" title="下线时间" />
          </div>
          <p class="hint" style="margin: 6px 0 0">
            左:开始时间　右:结束时间。到点自动上线/下线;均留空则长期有效(仍受上方「上线显示」开关控制)
          </p>
        </div>

        <label class="ad-enabled">
          <input type="checkbox" v-model="adForm.enabled" />
          上线显示(取消勾选则暂时下线)
        </label>
        <label class="ad-enabled">
          <input type="checkbox" v-model="adForm.closable" />
          显示关闭按钮(用户可在广告右上角关闭)
        </label>

        <div class="actions">
          <button v-if="adForm._id" class="btn btn-reset-default ad-del-btn" @click="removeAdFromModal">🗑 删除广告</button>
          <button class="btn" @click="adModalOpen = false">取消</button>
          <button class="btn primary" :disabled="!adForm.name" @click="saveAd">保存</button>
        </div>
      </div>

      <div class="ad-preview">
        <div class="ad-preview-head">
          实时预览
          <span class="ad-preview-pos">
            {{ adPage === 'detail' ? '详情页' : adPage === 'category' ? '分类页' : '首页' }} · {{ POS_LABEL[adForm.position] }}
          </span>
        </div>
        <div class="ad-preview-stage" ref="stageWrap">
          <div class="pv-canvas" :style="{ width: previewRealW + 'px', zoom: previewScale }">
            <!-- 首页骨架 -->
            <div v-if="adPage === 'home'" class="pv-page pv-home">
              <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
              <PvSlot name="banner" label="顶部横幅(搜索框下方)" />
              <div class="pv-body">
                <div class="pv-side"><div class="pv-navline">网站分类</div><div class="pv-navline">APP 推荐</div><div class="pv-navline">影视分享</div><div class="pv-navline">文章</div><PvSlot name="sidebar" label="侧栏竖幅" /></div>
                <div class="pv-main">
                  <div class="pv-blocklabel">📁 网站分类区块 A</div>
                  <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
                  <PvSlot name="inline" label="分类之间(文字/图片)" />
                  <div class="pv-blocklabel">📁 网站分类区块 B</div>
                  <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
                  <PvSlot name="cardgrid" label="网站模拟卡片网格" />
                  <div class="pv-blocklabel">📱 APP · 🎬 影视 · 📰 文章 区块</div>
                  <PvSlot name="appinline" label="APP 区块之间" />
                  <PvSlot name="appgrid" label="分类模拟卡片网格" />
                </div>
              </div>
              <PvSlot name="footer" label="页脚上方" />
            </div>
            <!-- 详情页骨架 -->
            <div v-else-if="adPage === 'detail'" class="pv-page pv-detail">
              <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
              <div class="pv-body pv-body3">
                <div class="pv-side"><PvSlot name="detailL" label="左侧竖幅" /></div>
                <div class="pv-main">
                  <div class="pv-blocklabel">📄 标题 / 详情正文</div>
                  <div class="pv-paraline"></div><div class="pv-paraline"></div><div class="pv-paraline short"></div>
                  <PvSlot name="detail" label="通栏(同分类推荐上方)" />
                  <div class="pv-blocklabel">🔗 同分类推荐</div>
                  <div class="pv-minicards"><i></i><i></i><i></i></div>
                </div>
                <div class="pv-side"><PvSlot name="detailR" label="右侧竖幅" /></div>
              </div>
            </div>
            <!-- 分类页骨架 -->
            <div v-else class="pv-page pv-category">
              <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
              <div class="pv-body pv-body3">
                <div class="pv-side"><PvSlot name="categoryL" label="左侧竖幅" /></div>
                <div class="pv-main">
                  <div class="pv-blocklabel">📁 分类信息 + 胶囊 + 搜索</div>
                  <PvSlot name="cardgrid" label="网站模拟卡片网格" />
                  <PvSlot name="appgrid" label="分类模拟卡片网格" />
                  <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
                </div>
                <div class="pv-side"><PvSlot name="categoryR" label="右侧竖幅" /></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 广告效果预览弹层(列表行「👁 效果」进入,复用页面骨架渲染真实广告) -->
  <div v-if="adEffectAd" class="overlay" @click.self="adEffectAd = null">
    <div class="modal ad-effect-modal">
      <div class="ad-effect-head">
        <div>
          <h3>👁 广告效果预览</h3>
          <p class="hint">{{ adEffectAd.name }} · {{ posLabel(adEffectAd) }}</p>
        </div>
        <button class="btn small" @click="adEffectAd = null">关闭</button>
      </div>
      <div class="ad-effect-tags">
        <span class="ad-effect-chip" :class="'tone-' + AD_TYPE_TONE[adEffectAd.type]">{{ AD_TYPE_ICON[adEffectAd.type] }} {{ TYPE_LABEL[adEffectAd.type] }}</span>
        <span class="ad-effect-chip">{{ groupOfPos(adEffectAd.position) === 'home' ? '首页' : groupOfPos(adEffectAd.position) === 'detail' ? '详情页' : '分类页' }}</span>
        <span v-if="adEffectAd.width || adEffectAd.height" class="ad-effect-chip">{{ adEffectAd.width || '自适应' }}×{{ adEffectAd.height || '自适应' }} px</span>
        <span class="ad-effect-chip" :class="adEffectAd.enabled ? 'chip-on' : 'chip-off'">{{ adEffectAd.enabled ? '已上线' : '已停用' }}</span>
      </div>
      <div class="ad-preview-stage ad-effect-stage" ref="effectStageWrap">
        <div class="pv-canvas" :style="{ width: previewRealW + 'px', zoom: effectScale }">
          <div v-if="groupOfPos(adEffectAd.position) === 'home'" class="pv-page pv-home">
            <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
            <EffectSlot name="banner" label="顶部横幅(搜索框下方)" />
            <div class="pv-body">
              <div class="pv-side"><div class="pv-navline">网站分类</div><div class="pv-navline">APP 推荐</div><div class="pv-navline">影视分享</div><div class="pv-navline">文章</div><EffectSlot name="sidebar" label="侧栏竖幅" /></div>
              <div class="pv-main">
                <div class="pv-blocklabel">📁 网站分类区块 A</div>
                <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
                <EffectSlot name="inline" label="分类之间(文字/图片)" />
                <div class="pv-blocklabel">📁 网站分类区块 B</div>
                <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
                <EffectSlot name="cardgrid" label="网站模拟卡片网格" />
                <div class="pv-blocklabel">📱 APP · 🎬 影视 · 📰 文章 区块</div>
                <EffectSlot name="appinline" label="APP 区块之间" />
                <EffectSlot name="appgrid" label="分类模拟卡片网格" />
              </div>
            </div>
            <EffectSlot name="footer" label="页脚上方" />
          </div>
          <div v-else-if="groupOfPos(adEffectAd.position) === 'detail'" class="pv-page pv-detail">
            <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
            <div class="pv-body pv-body3">
              <div class="pv-side"><EffectSlot name="detailL" label="左侧竖幅" /></div>
              <div class="pv-main">
                <div class="pv-blocklabel">📄 标题 / 详情正文</div>
                <div class="pv-paraline"></div><div class="pv-paraline"></div><div class="pv-paraline short"></div>
                <EffectSlot name="detail" label="通栏(同分类推荐上方)" />
                <div class="pv-blocklabel">🔗 同分类推荐</div>
                <div class="pv-minicards"><i></i><i></i><i></i></div>
              </div>
              <div class="pv-side"><EffectSlot name="detailR" label="右侧竖幅" /></div>
            </div>
          </div>
          <div v-else class="pv-page pv-category">
            <div class="pv-topbar"><span class="pv-logo">N</span><span class="pv-search">🔍 搜索本站…</span><span class="pv-btn">本站</span></div>
            <div class="pv-body pv-body3">
              <div class="pv-side"><EffectSlot name="categoryL" label="左侧竖幅" /></div>
              <div class="pv-main">
                <div class="pv-blocklabel">📁 分类信息 + 胶囊 + 搜索</div>
                <EffectSlot name="cardgrid" label="网站模拟卡片网格" />
                <EffectSlot name="appgrid" label="分类模拟卡片网格" />
                <div class="pv-minicards"><i></i><i></i><i></i><i></i></div>
              </div>
              <div class="pv-side"><EffectSlot name="categoryR" label="右侧竖幅" /></div>
            </div>
          </div>
        </div>
      </div>
      <p class="ad-effect-foot">高亮框内为这条广告的投放位置与实际样式；预览不计入点击，最终以网站前台显示为准。</p>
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

  <!-- 影视分类表单模态 -->
  <div v-if="mediaCatModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ mediaCatForm._id ? '编辑影视分类' : '添加影视分类' }}</h3>
      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="mediaCatForm.emoji" class="input" maxlength="8" placeholder="🎬" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input v-model="mediaCatForm.name" class="input" maxlength="30" placeholder="影视分类名称"
            @keydown.enter="saveMediaCat" />
        </div>
      </div>
      <div class="field">
        <label>描述(可选)</label>
        <input v-model="mediaCatForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>
      <div class="field">
        <label>图标图片(可选,填了优先显示图片)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="mediaCatForm.icon || '未设置'">
            <img v-if="mediaCatForm.icon" :key="mediaCatForm.icon" :src="mediaCatForm.icon" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ mediaCatForm.emoji || '🎬' }}</span>
          </span>
          <input v-model="mediaCatForm.icon" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: mediaCatIconUploading }" title="上传本地图片(≤4MB)">
            {{ mediaCatIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="mediaCatIconUploading" @change="onPickMediaCatIcon" />
          </label>
        </div>
      </div>
      <p class="hint">影视分类独立于网站 / APP 分类;重命名会同步更新已有影视的分类。</p>
      <div class="actions">
        <button class="btn" @click="mediaCatModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!mediaCatForm.name.trim()" @click="saveMediaCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 影视二级分类表单模态 -->
  <div v-if="mediaSubModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ mediaSubForm._id ? '重命名影视二级分类' : '添加影视二级分类' }}</h3>
      <div class="field">
        <label>所属分类</label>
        <input class="input" :value="mediaSubForm.categoryName" readonly />
      </div>
      <div class="field">
        <label>名称(同一级分类下唯一)</label>
        <input v-model="mediaSubForm.name" class="input" maxlength="30" placeholder="如:科幻 / 剧情 / 动画"
          @keydown.enter="saveMediaSub" />
      </div>
      <p class="hint">重命名会同步更新已有影视的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="mediaSubModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!mediaSubForm.name.trim()" @click="saveMediaSub">保存</button>
      </div>
    </div>
  </div>

  <!-- 文章分类表单模态 -->
  <div v-if="articleCatModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ articleCatForm._id ? '编辑文章分类' : '添加文章分类' }}</h3>
      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="articleCatForm.emoji" class="input" maxlength="8" placeholder="📰" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input v-model="articleCatForm.name" class="input" maxlength="30" placeholder="文章分类名称"
            @keydown.enter="saveArticleCat" />
        </div>
      </div>
      <div class="field">
        <label>描述(可选)</label>
        <input v-model="articleCatForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>
      <div class="field">
        <label>图标图片(可选,填了优先显示图片)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="articleCatForm.icon || '未设置'">
            <img v-if="articleCatForm.icon" :key="articleCatForm.icon" :src="articleCatForm.icon" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ articleCatForm.emoji || '📰' }}</span>
          </span>
          <input v-model="articleCatForm.icon" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: articleCatIconUploading }" title="上传本地图片(≤4MB)">
            {{ articleCatIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="articleCatIconUploading" @change="onPickArticleCatIcon" />
          </label>
        </div>
      </div>
      <p class="hint">文章分类独立于网站 / APP / 影视分类;重命名会同步更新已有文章的分类。</p>
      <div class="actions">
        <button class="btn" @click="articleCatModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!articleCatForm.name.trim()" @click="saveArticleCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 文章二级分类表单模态 -->
  <div v-if="articleSubModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ articleSubForm._id ? '重命名文章二级分类' : '添加文章二级分类' }}</h3>
      <div class="field">
        <label>所属分类</label>
        <input class="input" :value="articleSubForm.categoryName" readonly />
      </div>
      <div class="field">
        <label>名称(同一级分类下唯一)</label>
        <input v-model="articleSubForm.name" class="input" maxlength="30" placeholder="如:教程 / 资讯 / 评测"
          @keydown.enter="saveArticleSub" />
      </div>
      <p class="hint">重命名会同步更新已有文章的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="articleSubModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!articleSubForm.name.trim()" @click="saveArticleSub">保存</button>
      </div>
    </div>
  </div>

  <!-- 图书分类表单模态 -->
  <div v-if="bookCatModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ bookCatForm._id ? '编辑图书分类' : '添加图书分类' }}</h3>
      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="bookCatForm.emoji" class="input" maxlength="8" placeholder="📚" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input v-model="bookCatForm.name" class="input" maxlength="30" placeholder="图书分类名称"
            @keydown.enter="saveBookCat" />
        </div>
      </div>
      <div class="field">
        <label>描述(可选)</label>
        <input v-model="bookCatForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>
      <div class="field">
        <label>图标图片(可选,填了优先显示图片)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="bookCatForm.icon || '未设置'">
            <img v-if="bookCatForm.icon" :key="bookCatForm.icon" :src="bookCatForm.icon" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ bookCatForm.emoji || '📚' }}</span>
          </span>
          <input v-model="bookCatForm.icon" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: bookCatIconUploading }" title="上传本地图片(≤4MB)">
            {{ bookCatIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="bookCatIconUploading" @change="onPickBookCatIcon" />
          </label>
        </div>
      </div>
      <p class="hint">图书分类独立于网站 / APP / 影视 / 文章分类;重命名会同步更新已有图书的分类。</p>
      <div class="actions">
        <button class="btn" @click="bookCatModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!bookCatForm.name.trim()" @click="saveBookCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 图书二级分类表单模态 -->
  <div v-if="bookSubModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ bookSubForm._id ? '重命名图书二级分类' : '添加图书二级分类' }}</h3>
      <div class="field">
        <label>所属分类</label>
        <input class="input" :value="bookSubForm.categoryName" readonly />
      </div>
      <div class="field">
        <label>名称(同一级分类下唯一)</label>
        <input v-model="bookSubForm.name" class="input" maxlength="30" placeholder="如:长篇 / 历史 / 编程"
          @keydown.enter="saveBookSub" />
      </div>
      <p class="hint">重命名会同步更新已有图书的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="bookSubModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!bookSubForm.name.trim()" @click="saveBookSub">保存</button>
      </div>
    </div>
  </div>

  <!-- 写真分类表单模态 -->
  <div v-if="photoCatModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ photoCatForm._id ? '编辑写真分类' : '添加写真分类' }}</h3>
      <div class="row">
        <div class="field" style="flex: 0 0 96px">
          <label>图标</label>
          <input v-model="photoCatForm.emoji" class="input" maxlength="8" placeholder="📷" />
        </div>
        <div class="field" style="flex: 1; min-width: 0">
          <label>名称</label>
          <input v-model="photoCatForm.name" class="input" maxlength="30" placeholder="写真分类名称"
            @keydown.enter="savePhotoCat" />
        </div>
      </div>
      <div class="field">
        <label>描述(可选)</label>
        <input v-model="photoCatForm.description" class="input" maxlength="100" placeholder="一句话说明" />
      </div>
      <div class="field">
        <label>图标图片(可选,填了优先显示图片)</label>
        <div class="row icon-row">
          <span class="icon-preview" :title="photoCatForm.icon || '未设置'">
            <img v-if="photoCatForm.icon" :key="photoCatForm.icon" :src="photoCatForm.icon" alt="" referrerpolicy="no-referrer" />
            <span v-else class="ph">{{ photoCatForm.emoji || '📷' }}</span>
          </span>
          <input v-model="photoCatForm.icon" class="input" placeholder="https://…/icon.png" />
          <label class="btn small" :class="{ disabled: photoCatIconUploading }" title="上传本地图片(≤4MB)">
            {{ photoCatIconUploading ? '上传中…' : '上传' }}
            <input type="file" accept="image/*" hidden :disabled="photoCatIconUploading" @change="onPickPhotoCatIcon" />
          </label>
        </div>
      </div>
      <p class="hint">写真分类独立于网站 / APP / 影视 / 文章分类;重命名会同步更新已有写真的分类。</p>
      <div class="actions">
        <button class="btn" @click="photoCatModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!photoCatForm.name.trim()" @click="savePhotoCat">保存</button>
      </div>
    </div>
  </div>

  <!-- 写真二级分类表单模态 -->
  <div v-if="photoSubModalOpen" class="overlay">
    <div class="modal">
      <h3>{{ photoSubForm._id ? '重命名写真二级分类' : '添加写真二级分类' }}</h3>
      <div class="field">
        <label>所属分类</label>
        <input class="input" :value="photoSubForm.categoryName" readonly />
      </div>
      <div class="field">
        <label>名称(同一级分类下唯一)</label>
        <input v-model="photoSubForm.name" class="input" maxlength="30" placeholder="如:长篇 / 历史 / 编程"
          @keydown.enter="savePhotoSub" />
      </div>
      <p class="hint">重命名会同步更新已有写真的二级分类。</p>
      <div class="actions">
        <button class="btn" @click="photoSubModalOpen = false">取消</button>
        <button class="btn primary" :disabled="!photoSubForm.name.trim()" @click="savePhotoSub">保存</button>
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

        <div class="field link-module">
          <div class="label-row">
            <label>网盘链接(可选)</label>
            <span class="nd-field-actions">
              <button type="button" class="btn small" title="为本条 APP 单独设置网盘访问密码" @click="openNetdiskSettings">🔒 加密设置</button>
              <button type="button" class="btn small" @click="addAppNetdisk">＋ 添加网盘</button>
            </span>
          </div>
          <p class="hint">与下载地址独立展示；支持百度网盘 / 夸克 / 阿里云盘等，可带提取码</p>
          <div v-for="(l, i) in appForm.netdiskLinks" :key="'nd' + i" class="row link-row">
            <input v-model="l.label" class="input label-input" maxlength="30" placeholder="百度网盘 / 夸克网盘" />
            <input v-model="l.url" class="input" placeholder="https://pan.baidu.com/s/…" />
            <input v-model="l.code" class="input code-input" maxlength="20" placeholder="提取码" />
            <button type="button" class="btn small danger" title="移除" @click="removeAppNetdisk(i)">✕</button>
          </div>
        </div>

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

          <div class="pv-cap order-cap">详情页模块顺序 · 拖动卡片调整位置</div>
          <label class="nv-check section-mode">
            <input type="checkbox" v-model="appForm.useGlobalSections" @change="onAppSectionModeChange" />
            使用全站统一排序（所有 APP 详情页）
          </label>
          <p class="section-mode-hint">
            {{ appForm.useGlobalSections
              ? '当前使用全站统一顺序；在下方拖动或点 👁 隐藏模块，会改为该 APP 的独立设置并自动取消此勾选。'
              : '当前使用独立顺序；拖动或点 👁 只影响这一个 APP，其他 APP 仍使用全站统一设置。' }}
          </p>
          <div class="section-sort-list">
            <div v-for="key in appOrderedSections" :key="key" class="section-card"
              :class="{ dragging: dragSectionType === 'app' && dragSectionKey === key, 'drag-over': dragSectionType === 'app' && dragSectionOver === key && dragSectionKey !== key, 'is-hidden': appForm.hiddenSections.includes(key) }"
              draggable="true"
              @dragstart="onSectionDragStart($event, key, 'app')"
              @dragover="onSectionDragOver($event, key, 'app')"
              @drop="onSectionDrop($event, key, 'app')"
              @dragend="onSectionDragEnd">
              <div class="section-head">
                <span class="sort-handle" title="拖动排序">⠿</span>
                <b>{{ sectionIcon(key, 'app') }} {{ sectionLabel(key, 'app') }}</b>
                <button class="sec-eye" :title="appForm.hiddenSections.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
                  @click.stop="toggleSectionHidden(key, 'app')">
                  {{ appForm.hiddenSections.includes(key) ? '🙈' : '👁' }}
                </button>
                <span class="section-index">{{ appOrderedSections.indexOf(key) + 1 }}</span>
              </div>
              <div class="section-body">
                <template v-if="key === 'hero'">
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
                </template>
                <template v-else-if="key === 'details'">
                  <div v-if="appPreviewDetails" class="pv-md md-doc" v-html="appPreviewDetails"></div>
                  <div v-else class="pv-noshot">填写「详情介绍」后,这里会实时渲染 Markdown</div>
                </template>
                <template v-else-if="key === 'netdisk'">
                  <div class="pv-link-tags">
                    <span class="pv-chip">📦 网盘资源 {{ appPreview.netdiskLinks.filter((l) => l.url.trim()).length }} 个</span>
                  </div>
                </template>
                <template v-else-if="key === 'shots'">
                  <div v-if="appPreview.screenshots.length" class="pv-shot app-shot">
                    <img :src="appPreview.screenshots[0]" alt="运行截图" referrerpolicy="no-referrer" />
                  </div>
                  <div v-else class="pv-noshot">上传运行截图后,这里会实时预览</div>
                </template>
                <template v-else-if="key === 'stats'">
                  <div class="pv-link-tags">
                    <span class="pv-chip">🔥 热度</span><span class="pv-chip">👁 浏览</span>
                    <span class="pv-chip">🚀 下载</span><span class="pv-chip">❤️ 点赞</span>
                  </div>
                </template>
                <template v-else-if="key === 'actions'">
                  <div class="pv-link-tags">
                    <span class="pv-chip">⬇ 下载安装</span><span class="pv-chip">🤍 点赞</span><span class="pv-chip">📋 复制链接</span>
                  </div>
                </template>
                <template v-else>
                  <div class="pv-noshot">{{ sectionLabel(key, 'app') }}模块</div>
                </template>
              </div>
            </div>
          </div>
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
        <div class="cm-switch-row">
          <button type="button" class="btn" :class="{ primary: cmSettings.enabled }" @click="cmSettings.enabled = !cmSettings.enabled">
            {{ cmSettings.enabled ? '✅ 已开启(点击关闭)' : '⛔ 已关闭(点击开启)' }}
          </button>
          <button type="button" class="cm-switch" :class="{ on: cmSettings.hideModule }"
            title="开启后前台所有页面都不显示评论区模块(含标题),已有评论数据保留"
            @click="cmSettings.hideModule = !cmSettings.hideModule">
            <span class="dot" />{{ cmSettings.hideModule ? '不显示评论模块:是' : '不显示评论模块:否' }}
          </button>
        </div>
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

  <!-- 日期日历:挂到 body,避免被面板 overflow:hidden 裁切 -->
  <Teleport to="body">
    <template v-if="datePickerOpen">
      <div class="date-pop-mask" @click="datePickerOpen = false"></div>
      <div class="date-pop" :style="{ top: datePickerPos.top + 'px', left: datePickerPos.left + 'px' }">
        <div class="date-pop-head">
          <button type="button" aria-label="上个月" @click="shiftLogMonth(-1)">‹</button>
          <b>{{ datePickerMonth.getFullYear() }} 年 {{ datePickerMonth.getMonth() + 1 }} 月</b>
          <button type="button" aria-label="下个月" @click="shiftLogMonth(1)">›</button>
        </div>
        <div class="date-pop-week"><span v-for="w in ['一','二','三','四','五','六','日']" :key="w">{{ w }}</span></div>
        <div class="date-pop-grid">
          <button v-for="c in datePickerCells" :key="c.key" type="button" class="date-pop-day"
            :class="{ out: c.out, today: c.today, selected: c.selected, future: c.future, empty: c.empty }"
            :disabled="c.future || (activeDates.size > 0 && c.empty)"
            :title="c.empty ? '当天无操作记录' : `${c.date} · 点击查看当天记录`"
            @click="pickLogDate(c.date)">{{ c.day }}</button>
        </div>
        <div class="date-pop-foot">
          <button type="button" @click="pickLogDate(logToday)">今天</button>
          <button type="button" @click="pickLogDate('')">清除</button>
        </div>
      </div>
    </template>
  </Teleport>

  <!-- 自定义二次确认弹窗 -->
  <ConfirmDialog ref="confirmRef" />

  <!-- APP 条目独立网盘加密 -->
  <NetdiskPasswordModal v-if="appNdOpen" type="app" :id="appForm._id" :title="appForm.name"
    @close="appNdOpen = false" @saved="appNdOpen = false" />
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
.nd-settings-card { display: flex; flex-direction: column; gap: 14px; padding: 18px; border-radius: 16px; border: 1px solid var(--border); background: var(--card); max-width: 820px; }
.nd-settings-modal { max-width: 620px; }
.nd-field-actions { display: inline-flex; align-items: center; gap: 6px; }
.nd-settings-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }

.bar-head .slim { flex: none; width: 220px; }
.pane-search { flex: 0 0 220px; width: 220px; }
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
/* 广告视图切换(列表 / 页面位置图) */
.ad-view-switch { display: inline-flex; align-items: center; gap: 4px; flex: none; background: var(--bg-soft); border: 1px solid var(--border); border-radius: 9px; padding: 2px; }
.ad-view-switch .vbtn {
  display: inline-flex; align-items: center; justify-content: center;
  height: 28px; line-height: 1; box-sizing: border-box;
  border: none; background: transparent; color: var(--text-soft);
  padding: 0 10px; border-radius: 7px; font-size: 12px; cursor: pointer; white-space: nowrap;
}
.ad-view-switch .vbtn.active { background: var(--card); color: var(--accent); box-shadow: 0 1px 3px rgba(0,0,0,.08); font-weight: 600; }
.hint-inline { font-size: 11px; color: var(--text-soft); font-weight: 400; }
.scope-badge { color: var(--accent); background: var(--accent-soft); border-radius: 5px; padding: 0 5px; font-size: 11px; }
@media (max-width: 760px) {
  .ad-head-hint, .bar-hint { display: none; }
  .bar-head .slim { width: 150px; }
  .pane-search { flex-basis: 150px; width: 150px; }
  .ad-head { flex-wrap: wrap; }
}

/* ===== 广告页面位置图(可视化预览) ===== */
.ad-map { padding: 2px 0 8px; }
.ad-map-tip {
  font-size: 12px; color: var(--text-soft); line-height: 1.6;
  background: var(--accent-soft); border: 1px solid var(--border);
  border-radius: 10px; padding: 8px 12px; margin-bottom: 12px;
}
.mock-page {
  border: 1px solid var(--border); border-radius: 14px; background: var(--bg-soft);
  padding: 12px; overflow: hidden;
}
.mock-topbar {
  border: 1px dashed var(--border); border-radius: 8px; padding: 7px 10px;
  font-size: 12px; color: var(--text-soft); background: var(--card); margin-bottom: 10px;
}
.mock-cols { display: flex; gap: 10px; align-items: flex-start; }
.mock-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.mock-side { flex: 0 0 150px; }
.mock-detail-cols { display: flex; gap: 10px; align-items: flex-start; }
.mock-detail-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.mock-rail { flex: 0 0 150px; }
.mock-content-line {
  border: 1px dashed var(--border); border-radius: 8px; padding: 10px;
  font-size: 11.5px; color: var(--text-soft); background: var(--card); text-align: center;
}
.mock-content-line.hint-line { border-style: solid; opacity: .7; padding: 6px; }
.mock-slot-wrap { display: flex; flex-direction: column; gap: 8px; }
.mock-slot {
  border: 1px solid var(--accent); border-radius: 10px; background: var(--card);
  padding: 8px 10px; min-height: 46px;
}
.slot-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 12px; font-weight: 600; color: var(--accent); margin-bottom: 6px;
}
.slot-add {
  flex: none; width: 20px; height: 20px; line-height: 18px; text-align: center;
  border: 1px solid var(--accent); border-radius: 6px; background: var(--accent-soft);
  color: var(--accent); font-size: 14px; cursor: pointer; padding: 0;
}
.slot-add:hover { background: var(--accent); color: #fff; }
.slot-ads { display: flex; flex-wrap: wrap; gap: 5px; }
.slot-ad {
  border: 1px solid var(--border); border-radius: 7px; background: var(--bg-soft);
  color: var(--text); font-size: 11.5px; padding: 3px 8px; cursor: pointer;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.slot-ad:hover { border-color: var(--accent); color: var(--accent); }
.slot-ad.off { opacity: .5; text-decoration: line-through; }
.slot-empty { font-size: 11px; color: var(--text-soft); opacity: .7; }
@media (max-width: 640px) {
  .mock-side, .mock-rail { flex-basis: 110px; }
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
  flex: 1; min-width: 0; padding: 8px 4px; border: 1px solid var(--border); border-radius: 10px;
  background: transparent; color: var(--text-soft); font-size: 14px; font-weight: 500;
  white-space: nowrap; text-align: center;
  cursor: pointer; transition: color 0.2s, background 0.2s, border-color 0.2s;
}
.tab.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
/* 窄屏:13 个标签用 7 列 2 行网格,中文横排不折行 */
@media (max-width: 720px) {
  .tabs { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; margin: 12px 0 14px; }
  .tab { width: 100%; padding: 8px 2px; font-size: 12.5px; border-radius: 9px; }
}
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
/* APP 网盘链接表单 */
.link-module { padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-soft); }
.link-module .hint { margin: -2px 0 8px; font-size: 11.5px; }
.link-module .label-row { margin-bottom: 2px; justify-content: space-between; }
.link-row { gap: 6px; margin-bottom: 6px; }
.label-input { flex: 0 0 130px; }
.code-input { flex: 0 0 78px; }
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

/* 操作记录(服务端审计日志) */
.log-head { flex-wrap: wrap; }
.log-head-act { flex: none; margin-left: auto; display: flex; gap: 8px; }
/* 各模块统一色调:图标徽章 / 统计卡 / 筛选胶囊共用同一组 tone */
.log-pane.tone-blue { --tone: #3b82f6; --tone-soft: rgba(59, 130, 246, 0.12); }
.log-pane .tone-blue { --tone: #3b82f6; --tone-soft: rgba(59, 130, 246, 0.12); }
.log-pane .tone-amber { --tone: #d97706; --tone-soft: rgba(217, 119, 6, 0.14); }
.log-pane .tone-rose { --tone: #e11d48; --tone-soft: rgba(225, 29, 72, 0.12); }
.log-pane .tone-violet { --tone: #7c3aed; --tone-soft: rgba(124, 58, 237, 0.12); }
.log-pane .tone-cyan { --tone: #0891b2; --tone-soft: rgba(8, 145, 178, 0.13); }
.log-pane .tone-emerald { --tone: #059669; --tone-soft: rgba(5, 150, 105, 0.13); }
.log-pane .tone-orange { --tone: #ea580c; --tone-soft: rgba(234, 88, 12, 0.13); }
.log-pane .tone-sky { --tone: #0284c7; --tone-soft: rgba(2, 132, 199, 0.13); }
.log-pane .tone-indigo { --tone: #4f46e5; --tone-soft: rgba(79, 70, 229, 0.13); }
.log-pane .tone-teal { --tone: #0d9488; --tone-soft: rgba(13, 148, 136, 0.13); }
.log-pane .tone-pink { --tone: #db2777; --tone-soft: rgba(219, 39, 119, 0.13); }
.log-pane .tone-slate { --tone: #64748b; --tone-soft: rgba(100, 116, 139, 0.13); }
.log-sum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.log-stat {
  display: flex; align-items: center; gap: 10px; min-width: 0;
  padding: 10px 12px; border: 1px solid var(--border); border-radius: 13px;
  background: linear-gradient(135deg, var(--tone-soft, var(--accent-soft)), transparent 72%), var(--panel-solid);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.log-stat-ico {
  flex: none; display: grid; place-items: center; width: 34px; height: 34px;
  border-radius: 10px; background: var(--tone-soft, var(--accent-soft)); font-size: 16px;
}
.log-stat-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.log-stat b { font-size: 19px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.log-stat span:not(.log-stat-ico) { font-size: 11.5px; color: var(--text-soft); }
.log-stat.wide b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* 按天统计:近 7 天柱状图,点某天切换日期筛选 */
.log-daily {
  margin-bottom: 12px; padding: 9px 12px 8px;
  border: 1px solid var(--border); border-radius: 13px;
  background: var(--panel-solid); box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.log-daily-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.log-daily-head b { font-size: 12.5px; }
.log-daily-head > span { font-size: 11px; color: var(--text-soft); }
.log-daily-hint, .log-daily-loading { margin-left: auto; }
.log-daily-loading { color: var(--accent) !important; }
.log-daily-bars { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.log-daily-day {
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  min-width: 0; padding: 3px 2px 4px;
  border: 1px solid transparent; border-radius: 8px; background: transparent;
  color: var(--text-soft); cursor: pointer; transition: all 0.15s;
}
.log-daily-day:hover:not(:disabled) { background: var(--bg-soft); border-color: var(--border); }
.log-daily-day.active { background: var(--accent-soft); border-color: var(--accent); }
.log-daily-day:disabled { opacity: 0.38; cursor: not-allowed; }
.log-daily-day:disabled:hover { background: transparent; border-color: transparent; }
.log-daily-day.zero .log-daily-bar { background: var(--border); }
.log-daily-bar-wrap { width: 100%; height: 40px; display: flex; align-items: flex-end; justify-content: center; }
.log-daily-bar {
  display: block; width: 62%; max-width: 26px; min-height: 4px;
  border-radius: 5px 5px 2px 2px;
  background: linear-gradient(180deg, #60a5fa, #3b82f6);
  transition: height 0.25s ease;
}
.log-daily-day.active .log-daily-bar { background: linear-gradient(180deg, #818cf8, #4f46e5); }
.log-daily-num {
  font-style: normal; font-size: 11px; font-weight: 600; color: var(--text);
  line-height: 1.2; font-variant-numeric: tabular-nums;
}
.log-daily-date { font-size: 10px; color: var(--text-soft); white-space: nowrap; }
.log-daily-day.today .log-daily-date { color: var(--accent); font-weight: 600; }
/* 统计与筛选整块固定,只有下方日志列表滚动 */
.log-fixed { flex: none; }
.log-scroll { flex: 1; min-height: 0; }
.drawer.page .log-pane .log-fixed { flex: none; }
.drawer.page .log-pane .log-scroll {
  overflow-y: auto; overflow-x: hidden;
  padding-right: 4px; scrollbar-gutter: stable;
}
.log-toolbar { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.log-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.log-tools { display: flex; align-items: center; gap: 8px; }
.log-count { font-size: 12px; color: var(--text-soft); }
.log-count b { color: var(--text); }
.log-chip {
  display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--panel-solid);
  color: var(--text-soft); font-size: 12px; cursor: pointer; transition: all 0.15s;
}
.log-chip > span { color: var(--tone, var(--text-soft)); font-size: 13px; }
.log-chip:hover { color: var(--text); border-color: var(--tone, var(--accent)); background: var(--tone-soft, transparent); }
.log-chip.active { background: var(--tone, var(--accent)); border-color: var(--tone, var(--accent)); color: #fff; }
.log-chip.active > span { color: #fff; }
.log-chip em {
  font-style: normal; font-size: 10.5px; line-height: 1.5; padding: 0 5px; border-radius: 999px;
  background: var(--bg-soft); color: var(--text-soft); font-variant-numeric: tabular-nums;
}
.log-chip.active em { background: rgba(255, 255, 255, 0.24); color: #fff; }
.log-date-pick {
  position: relative;
  flex: none; display: inline-flex; align-items: center; gap: 4px;
  height: 30px; padding: 0 5px;
  border: 1px solid var(--border); border-radius: 9px; background: var(--panel-solid);
}
.log-date-trigger {
  display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 6px;
  border: 1px solid var(--border); border-radius: 6px; background: var(--bg-soft);
  color: var(--text-soft); font-size: 11px; line-height: 1; cursor: pointer;
}
.log-date-trigger:hover, .log-date-trigger.active {
  color: var(--accent); border-color: var(--accent); background: var(--accent-soft);
}
.log-date-value { max-width: 88px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
.log-date-caret { font-size: 9px; opacity: 0.7; }
.log-date-today, .log-date-clear {
  height: 20px; padding: 0 6px; border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg-soft); color: var(--text-soft);
  font-size: 11px; line-height: 1; cursor: pointer;
}
.log-date-today.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
.log-date-clear { width: 20px; padding: 0; font-size: 14px; }
.log-date-today:hover, .log-date-clear:hover { color: var(--accent); border-color: var(--accent); }
/* 自定义日历弹层:不依赖浏览器原生 date picker */
.date-pop-mask { position: fixed; inset: 0; z-index: 140; }
.date-pop {
  position: fixed; z-index: 150;
  width: 232px; padding: 10px; box-sizing: border-box;
  border: 1px solid var(--border); border-radius: 12px;
  background: var(--panel-solid); box-shadow: 0 14px 34px rgba(15, 23, 42, 0.18);
}
.date-pop-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.date-pop-head b { font-size: 12px; color: var(--text); }
.date-pop-head button {
  width: 22px; height: 22px; flex: none; padding: 0; border: 1px solid var(--border); border-radius: 6px;
  background: var(--bg-soft); color: var(--text-soft);
  font-size: 14px; line-height: 1; cursor: pointer;
}
.date-pop-head button:hover { color: var(--accent); border-color: var(--accent); }
/* 固定列宽/行高:禁止被全局 button 样式撑开,保证 42 格严格 7 列 6 行 */
.date-pop-week, .date-pop-grid {
  display: grid; grid-template-columns: repeat(7, 28px); grid-auto-rows: 26px;
  justify-content: space-between; gap: 0;
}
.date-pop-week span {
  display: flex; align-items: center; justify-content: center;
  font-size: 10px; color: var(--text-soft);
}
.date-pop-day {
  display: flex; align-items: center; justify-content: center;
  width: 28px; height: 26px; margin: 0; padding: 0; box-sizing: border-box;
  border: 0; border-radius: 6px; background: transparent;
  color: var(--text); font-size: 11px; line-height: 1; cursor: pointer;
  font-variant-numeric: tabular-nums;
}
.date-pop-day:hover:not(:disabled) { background: var(--bg-soft); }
.date-pop-day.out { color: var(--text-soft); opacity: 0.62; }
.date-pop-day.today { color: var(--accent); font-weight: 700; }
.date-pop-day.selected { background: var(--accent); color: #fff; font-weight: 700; }
.date-pop-day.future, .date-pop-day.empty:disabled { opacity: 0.25; cursor: not-allowed; }
.date-pop-foot { display: flex; gap: 6px; margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--border); }
.date-pop-foot button {
  flex: 1; height: 25px; min-width: 0; padding: 0; border: 1px solid var(--border); border-radius: 7px;
  background: var(--bg-soft); color: var(--text-soft); font-size: 11px; cursor: pointer;
}
.date-pop-foot button:hover { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.log-search {
  flex: none; margin-left: auto; width: 220px; height: 30px; padding: 0 10px;
  border: 1px solid var(--border); border-radius: 9px;
  background: var(--panel-solid); color: var(--text); font-size: 12.5px;
}
.log-search:focus { outline: none; border-color: var(--accent); }
.log-ico {
  flex: none; display: grid; place-items: center; width: 28px; height: 28px;
  border-radius: 9px; font-size: 14px; line-height: 1;
  background: var(--tone-soft, var(--bg-soft)); border: 1px solid var(--border);
}
.log-row { align-items: flex-start; flex-wrap: wrap; }
.log-row .meta { min-width: 0; flex-wrap: wrap; row-gap: 2px; }
.log-row .meta b { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; white-space: normal; overflow: visible; }
.log-row .meta .url { font-size: 11.5px; line-height: 1.5; }
.log-side { flex: none; display: flex; align-items: center; gap: 6px; margin-left: auto; }
.log-num {
  font-size: 10.5px; line-height: 1.6; padding: 0 6px; border-radius: 999px;
  background: var(--accent-soft); color: var(--accent); font-weight: 600;
}
/* 行内变更摘要:字段 旧值 → 新值(强制换到标题下方独立一行) */
.log-diff { order: 3; flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 2px; }
.log-diff-item {
  display: inline-flex; align-items: center; gap: 4px; max-width: 100%;
  padding: 1px 7px; border-radius: 7px; border: 1px solid var(--border);
  background: var(--bg-soft); font-size: 11.5px; line-height: 1.7; overflow: hidden;
}
.log-diff-item em { font-style: normal; color: var(--text-soft); flex: none; }
.log-diff-item s, .log-diff-item .v {
  display: inline-block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  vertical-align: bottom;
}
.log-diff-item s { text-decoration: line-through; color: var(--text-soft); opacity: 0.75; max-width: 96px; }
.log-diff-item .ar { font-style: normal; color: var(--text-soft); font-size: 10px; flex: none; }
.log-diff-item .v { font-weight: 600; color: var(--accent); max-width: 120px; }
.log-diff-more { font-size: 11px; color: var(--text-soft); }
/* 展开后的详细操作内容 */
.log-detail {
  flex: 1 0 100%; margin: 6px 0 2px 34px;
  padding: 9px 11px; border-radius: 10px;
  border: 1px dashed var(--border); background: var(--bg-soft);
  display: flex; flex-direction: column; gap: 5px;
}
.log-detail-line { display: flex; gap: 8px; align-items: flex-start; font-size: 11.5px; line-height: 1.6; }
.log-detail-line > span { flex: none; width: 48px; color: var(--text-soft); }
.log-detail-line code {
  flex: 1; min-width: 0; font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--text); word-break: break-all;
}
.log-change-list { display: flex; flex-direction: column; gap: 3px; margin-top: 2px; }
.log-change { display: flex; align-items: baseline; gap: 6px; font-size: 11.5px; line-height: 1.7; flex-wrap: wrap; }
.log-change-k { flex: none; width: 62px; color: var(--text-soft); }
.log-change-v {
  padding: 0 6px; border-radius: 6px; max-width: 46%;
  word-break: break-all;
}
.log-change-v.old { color: var(--text-soft); background: color-mix(in srgb, var(--danger) 10%, transparent); text-decoration: line-through; }
.log-change-v.new { color: var(--accent); background: var(--accent-soft); font-weight: 600; }
.log-change-ar { color: var(--text-soft); font-size: 10.5px; }
.log-detail-none { font-size: 11.5px; color: var(--text-soft); }
.log-act {
  font-style: normal; font-size: 10.5px; font-weight: 700; line-height: 1.6;
  padding: 1px 6px; border-radius: 6px;
  background: var(--bg-soft); color: var(--text-soft); border: 1px solid var(--border);
}
.log-act.a-create { color: #0e9f6e; border-color: rgba(16, 185, 129, 0.35); background: rgba(16, 185, 129, 0.12); }
.log-act.a-update { color: #2563eb; border-color: rgba(37, 99, 235, 0.3); background: rgba(37, 99, 235, 0.1); }
.log-act.a-delete { color: var(--danger); border-color: rgba(239, 68, 68, 0.3); background: rgba(239, 68, 68, 0.1); }
.log-act.a-import, .log-act.a-export { color: #7c3aed; border-color: rgba(124, 58, 237, 0.3); background: rgba(124, 58, 237, 0.1); }
.log-act.a-review { color: #0891b2; border-color: rgba(8, 145, 178, 0.3); background: rgba(8, 145, 178, 0.1); }
.log-act.a-login, .log-act.a-password { color: #b45309; border-color: rgba(180, 83, 9, 0.3); background: rgba(180, 83, 9, 0.1); }
.log-row.undone { opacity: 0.55; }
.log-more { width: 100%; margin: 12px 0 2px; }
.log-skeleton { padding: 26px 0; text-align: center; color: var(--text-soft); font-size: 12.5px; }
.log-empty {
  display: flex; flex-direction: column; align-items: center; gap: 5px;
  padding: 44px 20px; text-align: center;
}
.log-empty-ico { font-size: 26px; opacity: 0.75; }
.log-empty b { font-size: 13.5px; }
.log-empty span:last-child { font-size: 12px; color: var(--text-soft); line-height: 1.6; max-width: 320px; }

/* ===== 数据可视化面板 ===== */
.dash-body { padding-right: 6px; }
.dash-kpis {
  display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px;
  margin-bottom: 14px;
}
/* WAP 7 个指标分两行(4+3),避免单个数字过大时撑出窄卡片 */
.dash-kpis.wap-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.dash-kpi {
  position: relative; display: flex; align-items: center; gap: 10px;
  padding: 13px 14px; border-radius: 14px;
  border: 1px solid var(--border); background: var(--panel-solid);
}
.dash-kpi:hover { z-index: 5; }
.dash-kpi::after {
  content: ''; position: absolute; right: 6px; top: 6px; width: 30px; height: 30px;
  border-radius: 50%; background: var(--accent-soft); opacity: 0.35; pointer-events: none;
}
.dash-kpi-ico {
  flex: none; width: 40px; height: 40px; border-radius: 11px;
  display: flex; align-items: center; justify-content: center; font-size: 20px;
}
.dash-kpi-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dash-kpi-meta b { font-size: 22px; line-height: 1.1; font-weight: 700; color: var(--text); }
.dash-kpi-meta span { font-size: 11.5px; color: var(--text-soft); }
/* 数字过长时自动缩放,不撑破卡片(文字广告等大数值场景) */
.dash-kpi-meta b { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dash-kpi-tip {
  position: absolute; left: 0; top: calc(100% + 6px); transform: translateY(-4px);
  width: max-content; max-width: 100%; padding: 6px 8px; border-radius: 8px;
  background: var(--text); color: var(--panel-solid);
  font-style: normal; font-size: 11px; line-height: 1.4; text-align: left; white-space: normal;
  box-shadow: 0 6px 18px rgba(0, 0, 0, .18);
  opacity: 0; visibility: hidden; pointer-events: none;
  transition: opacity .15s ease, transform .15s ease, visibility .15s ease;
  z-index: 30;
}
.dash-kpi-tip::before {
  content: ''; position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%);
  border: 5px solid transparent; border-bottom-color: var(--text);
}
.dash-kpi:hover .dash-kpi-tip { opacity: 1; visibility: visible; transform: translateY(0); }
.dash-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.dash-card {
  border: 1px solid var(--border); border-radius: 14px;
  background: var(--panel-solid); padding: 14px 16px 16px;
}
.dash-title {
  margin: 0 0 12px; font-size: 13.5px; font-weight: 700; color: var(--text);
  display: flex; align-items: center; gap: 6px;
}
.dash-empty { color: var(--text-soft); font-size: 12.5px; padding: 24px 0; text-align: center; }
/* 横向条形 */
.dash-hbars { display: flex; flex-direction: column; gap: 9px; }
.dash-hbar { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
.dash-hbar-name {
  flex: none; width: 96px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right;
}
.dash-hbar-track {
  flex: 1; height: 10px; border-radius: 999px;
  background: var(--bg-soft); overflow: hidden;
}
.dash-hbar-track i {
  display: block; height: 100%; border-radius: 999px;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}
.dash-hbar-val { flex: none; width: 40px; color: var(--text); font-weight: 600; text-align: left; }
/* 环形图 */
.dash-ring-card .dash-ring-wrap { display: flex; align-items: center; gap: 18px; }
.dash-ring { flex: none; width: 128px; height: 128px; }
.dash-ring-num { font-size: 22px; font-weight: 700; fill: var(--text); }
.dash-ring-lab { font-size: 10px; fill: var(--text-soft); }
.dash-legend { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 0; }
.dash-legend-item { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--text-soft); }
.dash-legend-item i { flex: none; width: 10px; height: 10px; border-radius: 3px; }
.dash-legend-item span { flex: 1; }
.dash-legend-item b { color: var(--text); font-weight: 600; }
.dash-legend-item em { font-style: normal; color: var(--text-soft); font-size: 11px; }
/* 指标块 */
.dash-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.dash-metric { display: flex; align-items: center; gap: 9px; }
.dash-metric-dot { flex: none; width: 9px; height: 9px; border-radius: 50%; }
.dash-metric div { display: flex; flex-direction: column; gap: 1px; }
.dash-metric b { font-size: 18px; line-height: 1.1; color: var(--text); }
.dash-metric span { font-size: 11px; color: var(--text-soft); }
.dash-heat-bar {
  margin-top: 14px; height: 8px; border-radius: 999px;
  display: flex; overflow: hidden; background: var(--bg-soft);
}
.dash-heat-bar i { height: 100%; min-width: 2px; }
.dash-tags { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 8px; }
.dash-tags span {
  font-size: 11.5px; color: var(--text-soft); background: var(--bg-soft);
  border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px;
}

/* 窄屏:指标卡两列、网格单列 */
@media (max-width: 720px) {
  .dash-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-kpis.wap-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dash-grid { grid-template-columns: 1fr; }
  .dash-hbar-name { width: 76px; }
  .dash-ring-card .dash-ring-wrap { justify-content: center; }
  .dash-kpi-tip { display: none; }
  .dash-kpi { padding: 11px 12px; }
  .dash-kpi-ico { width: 34px; height: 34px; font-size: 17px; border-radius: 9px; }
  .dash-kpi-meta b { font-size: 19px; }
}

/* ===== WAP 移动端统计 ===== */
.wap-head-act { flex: none; display: flex; align-items: center; gap: 8px; }
.wap-trend-wrap { position: relative; }
.wap-trend {
  display: flex; align-items: flex-end; gap: 6px; height: 160px; padding-top: 6px;
}
.wap-trend-col {
  flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end;
  height: 100%; gap: 5px; min-width: 0; cursor: pointer;
}
.wap-trend-bar {
  width: 100%; max-width: 26px; border-radius: 5px 5px 0 0;
  background: linear-gradient(180deg, var(--accent-2), var(--accent));
  min-height: 2px; transition: height 0.5s ease;
}
.wap-trend-col em {
  font-style: normal; font-size: 9.5px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
}
.wap-top { display: flex; flex-direction: column; gap: 6px; }
.wap-top-item { display: flex; align-items: center; gap: 10px; font-size: 12.5px; padding: 6px 8px; border-radius: 9px; cursor: pointer; transition: background 0.15s ease; }
.wap-top-item:hover { background: var(--accent-soft); }
.wap-top-item:nth-child(odd) { background: var(--bg-soft); }
.wap-top-rank {
  flex: none; width: 22px; height: 22px; border-radius: 7px;
  display: flex; align-items: center; justify-content: center;
  font-size: 11.5px; font-weight: 700; background: var(--bg-soft); color: var(--text-soft);
}
.wap-top-rank.r1 { background: linear-gradient(135deg,#fbbf24,#f59e0b); color: #fff; }
.wap-top-rank.r2 { background: linear-gradient(135deg,#cbd5e1,#94a3b8); color: #fff; }
.wap-top-rank.r3 { background: linear-gradient(135deg,#f59e0b,#d97706); color: #fff; }
.wap-top-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text); }
.wap-top-kind {
  flex: none; font-size: 10.5px; color: var(--text-soft);
  background: var(--bg-soft); border: 1px solid var(--border); border-radius: 6px; padding: 1px 6px;
}
.wap-top-n { flex: none; width: 40px; text-align: right; font-weight: 700; color: var(--accent); }

/* ===== 地区分布地图 ===== */
.wap-map-card .dash-sub { font-weight: 400; font-size: 12px; color: var(--text-soft); margin-left: 6px; }
.wap-map-wrap { display: flex; gap: 16px; align-items: flex-start; position: relative; }
.wap-map { flex: 1; min-width: 0; width: 100%; height: auto; display: block; }
.wap-map-prov { fill: var(--bg-soft); stroke: var(--border); stroke-width: 0.6; transition: fill 0.3s ease; cursor: pointer; }
.wap-map-prov.lv0 { fill: var(--bg-soft); }
.wap-map-prov.lv1 { fill: rgba(99, 102, 241, 0.28); }
.wap-map-prov.lv2 { fill: rgba(99, 102, 241, 0.45); }
.wap-map-prov.lv3 { fill: rgba(99, 102, 241, 0.65); }
.wap-map-prov.lv4 { fill: rgba(99, 102, 241, 0.82); }
.wap-map-prov.lv5 { fill: #6366f1; }
.wap-map-prov:hover { fill: var(--accent-2); stroke: var(--accent); stroke-width: 1; }
.wap-map-label {
  font-size: 9px; fill: var(--text-soft); pointer-events: none;
  stroke: var(--panel-solid); stroke-width: 2.5px; paint-order: stroke;
  font-weight: 600; letter-spacing: 0.5px;
}
.wap-map-label.on { fill: #fff; stroke: rgba(99, 102, 241, 0.35); }
.wap-tooltip {
  position: absolute; z-index: 30; pointer-events: none;
  min-width: 168px; max-width: 230px; padding: 10px 12px;
  background: var(--panel-solid); border: 1px solid var(--border); border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
  font-size: 12px; line-height: 1.5; color: var(--text);
}
/* 趋势提示框相对视口定位,不受滚动面板裁切(放在 .wap-tooltip 之后覆盖其 absolute) */
.wap-tooltip.wap-trend-tip { position: fixed; }
.wap-tooltip::before {
  content: ''; position: absolute; left: -5px; top: 14px;
  width: 10px; height: 10px; background: var(--panel-solid);
  border-left: 1px solid var(--border); border-bottom: 1px solid var(--border);
  transform: rotate(45deg);
}
.waptip-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.waptip-name { font-weight: 700; font-size: 13px; color: var(--text); }
.waptip-count { font-weight: 700; color: var(--accent); white-space: nowrap; }
.waptip-empty { color: var(--text-soft); padding: 2px 0; }
.waptip-sec { margin-top: 6px; }
.waptip-sec-title { font-size: 11px; color: var(--text-soft); margin-bottom: 3px; }
.waptip-bars { display: flex; flex-direction: column; gap: 3px; }
.waptip-row { display: flex; align-items: center; gap: 6px; }
.waptip-row-name { flex: none; width: 34px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.waptip-row-bar { flex: 1; height: 5px; border-radius: 999px; background: var(--bg-soft); overflow: hidden; }
.waptip-row-bar i { display: block; height: 100%; background: var(--accent); border-radius: 999px; min-width: 2px; }
.waptip-row-n { flex: none; width: 20px; text-align: right; font-weight: 600; color: var(--text); }
.waptip-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.waptip-tag { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 999px; background: var(--bg-soft); color: var(--text); }
.waptip-tag em { font-style: normal; font-weight: 700; color: var(--accent); }
.waptip-enter-active, .waptip-leave-active { transition: opacity 0.15s ease; }
.waptip-enter-from, .waptip-leave-to { opacity: 0; }

/* 省份详情弹窗 */
.prov-modal-mask {
  position: fixed; inset: 0; z-index: 100;
  background: rgba(15, 23, 42, 0.45);
  display: flex; align-items: center; justify-content: center;
  backdrop-filter: blur(2px);
}
.prov-modal {
  width: min(620px, calc(100vw - 40px)); max-height: calc(100vh - 80px);
  background: var(--panel-solid); border: 1px solid var(--border); border-radius: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.3);
  display: flex; flex-direction: column; overflow: hidden;
}
.prov-modal-head {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 18px; border-bottom: 1px solid var(--border);
}
.prov-modal-title { display: flex; align-items: center; gap: 10px; }
.prov-modal-dot { width: 12px; height: 12px; border-radius: 3px; background: var(--bg-soft); flex: none; }
.prov-modal-dot.lv1 { background: rgba(99, 102, 241, 0.28); }
.prov-modal-dot.lv2 { background: rgba(99, 102, 241, 0.45); }
.prov-modal-dot.lv3 { background: rgba(99, 102, 241, 0.65); }
.prov-modal-dot.lv4 { background: rgba(99, 102, 241, 0.82); }
.prov-modal-dot.lv5 { background: #6366f1; }
.prov-modal-name { font-size: 17px; font-weight: 700; color: var(--text); }
.prov-modal-kind-tag { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); }
.prov-modal-count { font-size: 14px; font-weight: 700; color: var(--accent); }
.prov-modal-close {
  flex: none; width: 30px; height: 30px; border-radius: 8px; border: none; cursor: pointer;
  background: var(--bg-soft); color: var(--text-soft); font-size: 15px; line-height: 1;
  display: flex; align-items: center; justify-content: center; transition: background 0.2s;
}
.prov-modal-close:hover { background: var(--border); color: var(--text); }
.prov-modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
.prov-modal-map { border: 1px solid var(--border); border-radius: 10px; background: var(--bg); padding: 4px; }
.prov-modal-map svg { width: 100%; height: auto; display: block; }
.prov-modal-map-sub { font-size: 12px; color: var(--text-soft); margin-top: 2px; }
.prov-modal-map .wap-map-prov.dim { fill: var(--bg-soft); stroke: var(--border); stroke-width: 0.5; cursor: default; }
.prov-modal-map .wap-map-prov.active { fill: var(--accent); stroke: var(--accent-2); stroke-width: 1.2; }
.prov-modal-detail { display: flex; flex-direction: column; gap: 12px; }
.pm-sec { display: flex; flex-direction: column; gap: 5px; }
.pm-sec-title { font-size: 12px; color: var(--text-soft); font-weight: 600; }
.pm-rows { display: flex; flex-direction: column; gap: 5px; }
.pm-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.pm-row-name { flex: none; width: 60px; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pm-row-bar { flex: 1; height: 7px; border-radius: 999px; background: var(--bg-soft); overflow: hidden; }
.pm-row-bar i { display: block; height: 100%; background: var(--accent); border-radius: 999px; min-width: 2px; }
.pm-row-n { flex: none; width: 30px; text-align: right; font-weight: 700; color: var(--accent); }
.pm-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.pm-tag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; background: var(--bg-soft); color: var(--text); font-size: 12px; }
.pm-tag em { font-style: normal; font-weight: 700; color: var(--accent); }
.pm-empty { color: var(--text-soft); padding: 10px 0; text-align: center; }
.provmodal-enter-active, .provmodal-leave-active { transition: opacity 0.2s ease; }
.provmodal-enter-active .prov-modal, .provmodal-leave-active .prov-modal { transition: transform 0.2s ease; }
.provmodal-enter-from, .provmodal-leave-to { opacity: 0; }
.provmodal-enter-from .prov-modal, .provmodal-leave-to .prov-modal { transform: scale(0.96) translateY(8px); }
.wap-map-jd { fill: none; stroke: var(--text-soft); stroke-width: 0.6; stroke-dasharray: 2 2; opacity: 0.7; }
.wap-map-frame { fill: none; stroke: var(--text-soft); stroke-width: 0.7; }
.wap-map-side { flex: none; width: 200px; display: flex; flex-direction: column; }
.wap-map-rank { display: flex; flex-direction: column; gap: 5px; }
.wap-map-rank-item { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.wap-map-rank-no {
  flex: none; width: 18px; height: 18px; border-radius: 5px;
  display: flex; align-items: center; justify-content: center;
  font-size: 10.5px; font-weight: 700; background: var(--bg-soft); color: var(--text-soft);
}
.wap-map-rank-no.r1 { background: linear-gradient(135deg,#fbbf24,#f59e0b); color: #fff; }
.wap-map-rank-no.r2 { background: linear-gradient(135deg,#cbd5e1,#94a3b8); color: #fff; }
.wap-map-rank-no.r3 { background: linear-gradient(135deg,#f59e0b,#d97706); color: #fff; }
.wap-map-rank-name { flex: none; width: 56px; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wap-map-rank-bar { flex: 1; height: 6px; border-radius: 999px; background: var(--bg-soft); overflow: hidden; }
.wap-map-rank-bar i { display: block; height: 100%; background: var(--accent); border-radius: 999px; min-width: 2px; }
.wap-map-rank-n { flex: none; width: 28px; text-align: right; font-weight: 700; color: var(--accent); }

/* 站点详情弹窗:地图 + 排序列表布局 */
.target-map-layout { display: flex; gap: 14px; align-items: flex-start; position: relative; }
.target-map-layout .prov-modal-map { flex: 1; min-width: 0; }
.target-rank-side { flex: none; width: 190px; display: flex; flex-direction: column; gap: 6px; position: relative; }
.target-rank-title { font-size: 12px; font-weight: 700; color: var(--text-soft); }
.target-rank-list { position: relative; display: flex; flex-direction: column; gap: 5px; max-height: 280px; overflow-y: auto; }
.target-rank-list .wap-map-rank-item { cursor: pointer; padding: 2px 4px; border-radius: 6px; transition: background 0.15s; }
.target-rank-list .wap-map-rank-item:hover { background: var(--accent-soft); }
.target-rank-tip { max-width: 240px; z-index: 40; }
@media (max-width: 720px) {
  .target-map-layout { flex-direction: column; }
  .target-rank-side { width: 100%; }
}

@media (max-width: 720px) {
  .wap-map-wrap { flex-direction: column; }
  .wap-map-side { width: 100%; }
  .wap-map { max-height: 280px; }
}

@media (max-width: 720px) {
  .wap-trend { height: 120px; gap: 4px; }
  .wap-trend-col em { font-size: 8.5px; }
}


/* 书签导入:头部单行 + 底部常驻操作条 */
.imp-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
/* 导入面板内的子标签:书签导入 / 数据备份 */
.imp-switch {
  display: inline-flex; gap: 4px; padding: 4px;
  border: 1px solid var(--border); border-radius: 13px; background: var(--bg-soft);
}
.imp-switch-btn {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px; border: 1px solid transparent; border-radius: 10px;
  background: transparent; color: var(--text-soft); cursor: pointer;
  font: inherit; text-align: left; line-height: 1.25;
  transition: color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;
}
.imp-switch-btn:hover { color: var(--text); background: var(--panel-solid); }
.imp-switch-btn.active {
  color: var(--text); background: var(--panel-solid);
  border-color: var(--border); box-shadow: var(--shadow);
}
.imp-switch-ico { font-size: 15px; line-height: 1; }
.imp-switch-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.imp-switch-text b { font-size: 12.5px; font-weight: 700; }
.imp-switch-text small { font-size: 10.5px; color: var(--text-soft); }
.imp-switch-btn.active .imp-switch-text small { color: var(--accent); }
.imp-head-act { flex: none; margin-left: auto; }
/* 备份进行中/待确认:子标签上的提示点 */
.imp-switch-dot {
  flex: none; width: 6px; height: 6px; border-radius: 50%;
  background: var(--accent); animation: impDotPulse 1.3s ease-in-out infinite;
}
.imp-switch-dot.ready { background: var(--ok); animation: none; }
@keyframes impDotPulse { 50% { opacity: 0.25; } }
.imp-tip {
  flex: none; margin: 0 0 10px; font-size: 12.5px; line-height: 1.65;
  color: var(--text-soft);
}
.imp-backup { padding-bottom: 2px; }
.imp-file { color: var(--text); font-weight: 600; }
.imp-new { color: var(--ok); font-style: normal; }
.imp-dup { color: var(--text-soft); font-style: normal; }
.imp-warn { color: var(--danger); font-style: normal; font-weight: 600; }
/* 「未分类」行的说明小标签 */
.imp-tag {
  display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px;
  font-size: 10px; font-weight: 600; vertical-align: middle;
  color: var(--text-soft); background: var(--bg-soft); border: 1px solid var(--border);
}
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

/* 数据备份(JSON):两栏卡片:导出备份 + 导入恢复 */
.io-format {
  flex: none; padding: 4px 9px; border-radius: 999px;
  font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em;
  color: var(--accent); background: var(--panel-solid); border: 1px solid var(--accent-soft);
}
.io-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.io-card {
  min-width: 0; padding: 13px; border-radius: 13px;
  background: var(--panel-solid); border: 1px solid var(--border);
}
.io-card-head { display: flex; align-items: center; gap: 9px; margin-bottom: 11px; }
.io-card-icon {
  flex: none; width: 30px; height: 30px; border-radius: 9px;
  display: grid; place-items: center; font-size: 15px;
}
.io-card-icon.down { background: rgba(16, 185, 129, 0.12); }
.io-card-icon.up { background: var(--accent-soft); }
.io-card-head div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.io-card-head b { font-size: 13.5px; }
.io-card-head small { font-size: 11.5px; color: var(--text-soft); }
.export-list { display: flex; flex-direction: column; gap: 6px; }
.export-item {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px;
  background: var(--bg-soft); color: var(--text); text-align: left; cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}
.export-item:hover {
  transform: translateY(-1px); border-color: var(--accent);
  background: var(--accent-soft); box-shadow: var(--shadow);
}
.export-emoji { flex: none; width: 26px; height: 26px; display: grid; place-items: center; font-size: 17px; }
.export-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.export-text b { font-size: 12.5px; }
.export-text small { font-size: 11px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.export-arrow { flex: none; color: var(--accent); font-weight: 700; }
.io-drop {
  display: flex; align-items: center; gap: 10px; padding: 11px 12px;
  border: 1px dashed var(--border); border-radius: 11px;
  background: var(--bg-soft); cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.io-drop:hover { border-color: var(--accent); background: var(--accent-soft); }
.io-drop.disabled { opacity: 0.55; cursor: not-allowed; }
.io-drop-icon { flex: none; font-size: 22px; }
.io-drop-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.io-drop-text b { font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.io-drop-text small { font-size: 11px; color: var(--text-soft); }
.io-import-confirm { margin-top: 9px; padding-top: 9px; border-top: 1px dashed var(--border); }
.io-file-meta { display: flex; align-items: center; gap: 7px; font-size: 11.5px; color: var(--text-soft); }
.io-chip {
  flex: none; padding: 2px 7px; border-radius: 999px; font-size: 11px;
  color: var(--accent); background: var(--accent-soft); font-weight: 700;
}
.io-file-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.io-mode-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.io-mode-label { font-size: 11.5px; color: var(--text-soft); }
.io-mode-row .btn { margin-left: auto; }
.io-steps {
  display: flex; flex-wrap: wrap; gap: 16px; margin-top: 12px;
  padding: 9px 2px 0; border-top: 1px solid var(--border);
}
.io-step { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-soft); }
.io-step i {
  width: 17px; height: 17px; border-radius: 50%; display: grid; place-items: center;
  font-size: 10px; font-style: normal; font-weight: 700;
  color: var(--accent); background: var(--accent-soft);
}
.io-result { margin: 8px 0 0; }
.io-empty {
  min-height: 160px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; text-align: center; color: var(--text-soft);
}
.io-empty-icon { font-size: 34px; opacity: 0.75; }
.io-empty b { color: var(--text); font-size: 13.5px; }
.io-empty span:last-child { font-size: 12px; max-width: 420px; line-height: 1.7; }

/* 导出备份:内嵌在备份页空白区的进度卡(不再悬浮遮挡页面) */
.export-dock {
  display: flex; align-items: center; gap: 14px;
  margin-top: 12px; padding: 13px 14px;
  border: 1px solid var(--border); border-radius: 14px;
  background: var(--panel-solid); box-shadow: var(--shadow);
  animation: exportDockIn 0.22s ease-out;
}
@keyframes exportDockIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
.export-ring { position: relative; flex: none; width: 62px; height: 62px; }
.export-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.export-ring circle { fill: none; stroke-width: 8; }
.ring-track { stroke: var(--bg-soft); }
.ring-bar {
  stroke: var(--accent); stroke-linecap: round;
  transform-origin: 50px 50px;
  transition: stroke-dashoffset 0.3s ease;
}
.export-ring.busy .ring-bar { animation: exportSpin 1.4s linear infinite; }
.export-ring.error .ring-bar { stroke: var(--danger); }
@keyframes exportSpin { to { transform: rotate(360deg); } }
.ring-pct {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 16px; font-weight: 800; color: var(--text);
}
.ring-pct small { font-size: 9px; margin-left: 1px; color: var(--text-soft); }
.export-dock-info { flex: 1; min-width: 0; }
.export-dock-title { display: flex; align-items: center; gap: 6px; }
.export-dock-title b { font-size: 13.5px; }
.export-stage {
  flex: none; padding: 1px 7px; border-radius: 999px;
  font-size: 10.5px; font-weight: 700;
  color: var(--accent); background: var(--accent-soft);
}
.export-stage.ready { color: var(--ok); background: rgba(16, 185, 129, 0.14); }
.export-stage.error { color: var(--danger); background: rgba(239, 68, 68, 0.12); }
/* 数据统计胶囊:网站 / 分类 / APP / 广告 */
.export-stats { flex: none; display: flex; align-items: center; gap: 6px; }
.export-stat {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 9px; border-radius: 9px;
  border: 1px solid var(--border); background: var(--bg-soft);
  font-size: 11px; color: var(--text-soft); white-space: nowrap;
}
.export-stat b { font-size: 12.5px; font-weight: 800; color: var(--text); }
.export-stat-ico { font-size: 12px; line-height: 1; }
.export-msg { margin: 3px 0; font-size: 12px; color: var(--text); }
.export-file {
  display: block; font-size: 11px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.export-file em { font-style: normal; color: var(--accent); }
.export-dock-foot { flex: none; display: flex; gap: 8px; }
/* 未开始导出时的占位:让空白区有明确含义 */
.export-slot {
  margin-top: 12px; min-height: 76px; padding: 14px;
  display: flex; align-items: center; justify-content: center; gap: 10px;
  border: 1px dashed var(--border); border-radius: 14px;
  color: var(--text-soft); text-align: center;
}
.export-slot-ico { font-size: 18px; opacity: 0.7; }
.export-slot-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.export-slot-main b { font-size: 12.5px; font-weight: 600; color: var(--text); }
.export-slot-hint { font-size: 11.5px; color: var(--text-soft); }
@media (max-width: 720px) {
  .io-grid { grid-template-columns: 1fr; }
  .export-dock { flex-wrap: wrap; }
  .export-dock-foot { order: 3; width: 100%; justify-content: flex-end; }
  .export-stats { order: 2; width: 100%; flex-wrap: wrap; }
  /* 小屏:子标签铺满整行,操作按钮换到第二行靠右 */
  .imp-switch { width: 100%; }
  .imp-switch-btn { flex: 1; justify-content: center; }
  .imp-switch-text { flex-direction: row; align-items: baseline; gap: 5px; }
  .imp-switch-text small { display: none; }
  .imp-switch-text b { white-space: nowrap; }
  .imp-head-act { margin-left: 0; }
  /* 小屏:统计四列紧凑、筛选胶囊单行横滑、搜索独占一行,给日志列表留高度 */
  .log-sum { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 10px; }
  .log-stat { padding: 6px 8px; border-radius: 10px; gap: 6px; }
  .log-stat-ico { width: 26px; height: 26px; border-radius: 8px; font-size: 13px; }
  .log-stat b { font-size: 15px; }
  .log-stat span:not(.log-stat-ico) { font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .log-stat.wide b { font-size: 12px; }
  .log-head-act { margin-left: 0; width: 100%; justify-content: flex-end; }
  .log-daily { padding: 7px 8px; margin-bottom: 8px; }
  .log-daily-bars { gap: 3px; }
  .log-daily-bar-wrap { height: 32px; }
  .log-daily-head > span { font-size: 10px; }
  .log-daily-num, .log-daily-date { font-size: 9.5px; }
  .log-toolbar { gap: 6px; margin-bottom: 8px; }
  .log-chips { flex-wrap: nowrap; overflow-x: auto; padding-bottom: 3px; scrollbar-width: none; }
  .log-chips::-webkit-scrollbar { display: none; }
  .log-chip { flex: none; height: 26px; padding: 0 9px; font-size: 11.5px; }
  .log-tools { flex-wrap: wrap; }
  .log-date-pick { height: 28px; }
  .log-date-value { max-width: 72px; }
  .log-search { width: 100%; margin-left: 0; }
  /* 变更明细:窄屏去掉左缩进,旧值/新值允许换行 */
  .log-detail { margin-left: 0; padding: 8px 9px; }
  .log-detail-line > span { width: 40px; }
  .log-change-k { width: 52px; }
  .log-change-v { max-width: 100%; }
  .log-change { gap: 4px; }
}

/* 上线/停用开关通用高亮(APP 等未单独限定的行,与影视模块一致) */
.toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.toggle-off { color: var(--text-soft); }

/* 网站列表上线/停用开关 */
.site-toggle { flex: none; min-width: 62px; }
.site-toggle.toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.site-toggle.toggle-off { color: var(--text-soft); }
.site-off-tag {
  flex: none; font-size: 10.5px; padding: 1px 6px; border-radius: 5px;
  color: var(--text-soft); background: var(--bg-soft); border: 1px solid var(--border);
}

/* 广告管理:列表行两行式布局(标题 + 元信息),类型徽章 + 效果按钮 */
.ad-row { gap: 10px; align-items: center; }
.ad-type-badge {
  flex: none; width: 34px; height: 34px; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center; font-size: 17px;
  border: 1px solid var(--border);
  background: var(--tone-soft); color: var(--tone); border-color: var(--tone-soft);
}
.ad-type-badge.tone-blue, .ad-effect-chip.tone-blue { --tone: #3b82f6; --tone-soft: rgba(59, 130, 246, 0.13); }
.ad-type-badge.tone-emerald, .ad-effect-chip.tone-emerald { --tone: #059669; --tone-soft: rgba(5, 150, 105, 0.13); }
.ad-type-badge.tone-violet, .ad-effect-chip.tone-violet { --tone: #7c3aed; --tone-soft: rgba(124, 58, 237, 0.13); }
.ad-type-badge.tone-amber, .ad-effect-chip.tone-amber { --tone: #d97706; --tone-soft: rgba(217, 119, 6, 0.14); }
.ad-type-badge.tone-rose, .ad-effect-chip.tone-rose { --tone: #e11d48; --tone-soft: rgba(225, 29, 72, 0.13); }
.ad-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.ad-title-row { display: flex; align-items: center; gap: 7px; min-width: 0; }
.ad-title-row b { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ad-mini-id { flex: none; font-size: 10px; color: var(--text-soft); opacity: 0.65; font-variant-numeric: tabular-nums; }
.ad-sub-row {
  display: flex; align-items: center; gap: 6px; min-width: 0;
  font-size: 11.5px; color: var(--text-soft); white-space: nowrap; overflow: hidden;
}
.ad-sub-row > span { flex: none; }
.ad-pos {
  max-width: 210px; overflow: hidden; text-overflow: ellipsis;
  color: var(--accent); background: var(--accent-soft); border-radius: 5px; padding: 1px 6px;
}
.ad-sep { opacity: 0.45; }
.ad-sub-row .ad-time { border-radius: 5px; padding: 1px 6px; }
.ad-sub-row .ad-time-live { background: rgba(22, 163, 74, 0.1); }
.ad-sub-row .ad-time-pending { background: rgba(37, 99, 235, 0.1); }
.ad-sub-row .ad-time-expired { background: var(--bg-soft); }
.ad-toggle { flex: none; min-width: 62px; }
.ad-effect-btn { color: var(--accent); border-color: var(--accent-soft); }
.ad-effect-btn:hover { background: var(--accent-soft); border-color: var(--accent); }
.ad-row .toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.ad-row .toggle-off { color: var(--text-soft); }

/* 广告效果弹层 */
.ad-effect-modal {
  display: flex; flex-direction: column; gap: 12px;
  width: 100%; max-width: min(1140px, 94vw);
  height: min(88vh, 820px); max-height: 88vh; overflow: hidden;
}
.ad-effect-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex: none; }
.ad-effect-head h3 { margin: 0 0 3px; font-size: 15px; color: var(--text); }
.ad-effect-head .hint { margin: 0; font-size: 11.5px; }
.ad-effect-tags { display: flex; flex-wrap: wrap; gap: 6px; flex: none; }
.ad-effect-chip {
  font-size: 11.5px; padding: 3px 10px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--bg-soft); color: var(--text-soft);
}
.ad-effect-chip[class*="tone-"] { color: var(--tone); background: var(--tone-soft); border-color: var(--tone-soft); }
.ad-effect-chip.chip-on { color: #059669; background: rgba(5, 150, 105, 0.12); border-color: rgba(5, 150, 105, 0.2); }
.ad-effect-chip.chip-off { color: var(--text-soft); }
/* 覆盖 .ad-preview-stage 的 overflow:hidden(定义更靠后),允许滚动查看被挡住的广告内容 */
.ad-preview-stage.ad-effect-stage {
  flex: 1; min-height: 0; overflow: auto;
  justify-content: flex-start; align-items: flex-start;
  scrollbar-gutter: stable;
}
.ad-effect-foot { flex: none; margin: 0; font-size: 11.5px; color: var(--text-soft); line-height: 1.5; }
/* 投放时间段状态:投放中=绿,未开始=蓝,已过期=灰 */
.ad-time-live { color: #16a34a; font-weight: 600; }
.ad-time-pending { color: #2563eb; font-weight: 600; }
.ad-time-expired { color: var(--text-soft); font-weight: 600; }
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
.app-form .actions,
.ad-form .actions {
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
/* 详情页模块拖拽排序卡片(网站 / APP,与影视后台保持一致) */
.order-cap { color: var(--accent); font-weight: 600; }
.section-mode { margin: 4px 0 2px; font-size: 11.5px; }
.section-mode-hint { margin: 0 0 8px; font-size: 11px; line-height: 1.55; color: var(--text-soft); }
.global-section-modal { width: min(460px, 100%); }
.global-section-card .section-head { padding: 10px 12px; }
.section-sort-list { display: flex; flex-direction: column; gap: 8px; }
.section-card {
  border: 1px solid var(--border); border-radius: 12px; background: var(--panel-solid);
  overflow: hidden; cursor: grab;
  transition: border-color 0.18s, box-shadow 0.18s, opacity 0.18s, transform 0.18s;
}
.section-card:active { cursor: grabbing; }
.section-card:hover { border-color: var(--accent); box-shadow: var(--shadow-hover); }
.section-card.dragging { opacity: 0.45; transform: scale(0.99); }
.section-card.drag-over { border-color: var(--accent); border-style: dashed; background: var(--accent-soft); }
.section-head {
  display: flex; align-items: center; gap: 6px; padding: 7px 9px;
  background: var(--accent-soft);
}
.section-head b { font-size: 12px; }
.sort-handle { font-size: 15px; color: var(--accent); line-height: 1; user-select: none; }
.section-index {
  margin-left: auto; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 6px;
  display: flex; align-items: center; justify-content: center; font-size: 10.5px;
  color: #fff; background: var(--accent);
}
.sec-eye {
  margin-left: auto; flex: none; border: 0; background: transparent; cursor: pointer;
  font-size: 14px; line-height: 1; padding: 3px 4px; border-radius: 6px;
}
.sec-eye:hover { background: var(--bg-soft); }
.section-head .sec-eye + .section-index { margin-left: 0; }
.section-card.is-hidden { opacity: 0.55; }
.section-card.is-hidden .section-head b { text-decoration: line-through; color: var(--text-soft); }
.section-body { padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.section-body .pv-md { max-height: 160px; }
.pv-link-tags { display: flex; flex-wrap: wrap; gap: 5px; }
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
  width: 100%; max-width: min(1560px, 94vw);
  /* 覆盖全局 .modal 的整窗滚动:左右两栏等高、各自独立滚动 */
  height: min(86vh, 820px); max-height: 86vh; overflow: hidden; align-items: stretch;
}
.ad-form {
  min-width: 0; height: 100%;
  overflow-y: auto; overscroll-behavior: contain; padding-right: 8px;
}
/* 滚动条细化,避免挤压表单 */
.ad-form::-webkit-scrollbar { width: 6px; }
.ad-form::-webkit-scrollbar-thumb { background: var(--border); border-radius: 999px; }
.ad-del-btn { color: var(--danger); border-color: var(--danger); }
.ad-del-btn:hover { background: var(--danger); color: #fff; }
.ad-preview {
  display: flex; flex-direction: column; gap: 10px;
  height: 100%; min-height: 0; overflow-y: auto; padding-right: 4px;
}
.ad-preview-head {
  display: flex; align-items: center; gap: 8px;
  font-size: 13px; font-weight: 700; color: var(--text-soft);
}
.ad-preview-pos {
  font-size: 11.5px; font-weight: 500; color: var(--accent);
  background: var(--accent-soft); border-radius: 999px; padding: 2px 9px;
}
.ad-preview-stage {
  display: flex; justify-content: center; align-items: flex-start;
  min-height: 200px; padding: 12px;
  border: 1px dashed var(--border); border-radius: 14px;
  background: var(--bg-soft);
  overflow: hidden;
}
.pv-canvas { flex: none; transform-origin: top center; }
/* 页面骨架:用占位块还原首页/详情页/分类页的真实布局,广告嵌在对应高亮槽位 */
.pv-page {
  width: 100%; box-sizing: border-box; padding: 10px 14px 14px;
  background: var(--card); border: 1px solid var(--border); border-radius: 10px;
  color: var(--text); font-size: 12px;
}
.pv-topbar { display: flex; align-items: center; gap: 10px; padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px solid var(--border); }
.pv-logo { width: 26px; height: 26px; border-radius: 7px; background: var(--accent); color: #fff; display: inline-flex; align-items: center; justify-content: center; font-weight: 700; }
.pv-search { flex: 1; height: 26px; border: 1px solid var(--border); border-radius: 7px; display: flex; align-items: center; padding: 0 10px; color: var(--text-soft); font-size: 11px; }
.pv-btn { height: 26px; padding: 0 12px; border-radius: 7px; background: var(--accent); color: #fff; display: inline-flex; align-items: center; font-size: 11px; }
.pv-body { display: flex; gap: 12px; align-items: stretch; }
.pv-body3 { display: grid; grid-template-columns: 180px minmax(0, 1fr) 180px; gap: 12px; }
.pv-side { flex: 0 0 180px; width: 180px; display: flex; flex-direction: column; gap: 8px; }
.pv-body3 .pv-side { width: 100%; flex: none; }
.pv-navline { height: 30px; border: 1px dashed var(--border); border-radius: 7px; display: flex; align-items: center; padding: 0 10px; color: var(--text-soft); font-size: 11px; }
.pv-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.pv-blocklabel { font-size: 11px; font-weight: 600; color: var(--text-soft); padding: 6px 2px 2px; }
.pv-paraline { height: 12px; border-radius: 4px; background: var(--bg-soft); }
.pv-paraline.short { width: 60%; }
.pv-minicards { display: flex; gap: 8px; }
.pv-minicards i { flex: 1; height: 40px; border: 1px solid var(--border); border-radius: 7px; background: var(--bg-soft); }
/* 槽位:空闲显示虚线占位;激活显示实线高亮并渲染真实广告 */
.pv-slot { border-radius: 9px; padding: 4px; min-height: 34px; box-sizing: border-box; }
.pv-slot-idle {
  display: flex; align-items: center; justify-content: center; min-height: 26px;
  border: 1px dashed var(--border); border-radius: 7px;
  color: var(--text-soft); opacity: .65; font-size: 10.5px; text-align: center; padding: 4px 8px;
}
.pv-slot.on { border: 2px solid var(--accent); background: var(--accent-soft); }
.pv-slot-ph { display: flex; align-items: center; justify-content: center; min-height: 30px; color: var(--accent); font-size: 11px; }
.pv-slot.on :deep(.ad-zone) { margin: 0; }
.pv-slot.on :deep(.ad-img img) { max-height: 220px; object-fit: cover; }
/* 卡片广告预览:与首页/分类页网格一致(每格约 232px 起),不要铺满整行 */
.pv-grid-preview { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; align-items: start; }
.pv-grid-ph { height: 210px; border: 1px dashed var(--border); border-radius: 14px; background: var(--bg-soft); }
.pv-grid-preview :deep(.card),
.pv-grid-preview :deep(.app-card),
.pv-grid-preview :deep(.media-card),
.pv-grid-preview :deep(.article-card) { width: 100%; min-width: 0; }
@media (max-width: 900px) {
  .ad-modal { grid-template-columns: 1fr; height: auto; max-height: 86vh; overflow-y: auto; }
  .ad-form { height: auto; overflow: visible; padding-right: 0; }
  .ad-preview { height: auto; overflow: visible; padding-right: 0; }
}

/* 评论管理 */
.cm-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.cm-target-select { flex: 0 0 260px; width: 260px; max-width: 100%; }
.cm-search {
  flex: 1 1 200px; min-width: 160px; height: 30px; padding: 0 10px;
  border: 1px solid var(--border); border-radius: 9px;
  background: var(--panel-solid); color: var(--text); font-size: 12.5px;
}
.cm-search:focus { outline: none; border-color: var(--accent); }
.cm-target-tag {
  display: inline-flex; align-items: center; gap: 5px; flex: none;
  font-size: 11.5px; color: var(--accent); background: var(--accent-soft);
  border: 1px solid var(--accent); border-radius: 999px; padding: 3px 6px 3px 10px;
  max-width: 240px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
}
.cm-target-tag button {
  flex: none; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 50%;
  background: rgba(255, 255, 255, 0.3); color: inherit; font-size: 13px; line-height: 1; cursor: pointer;
}
.cm-count { flex: none; margin-left: auto; font-size: 12px; }
.cm-filters { display: flex; align-items: center; gap: 6px; flex: none; }
.cm-filters .btn { font-size: 12.5px; padding: 5px 10px; white-space: nowrap; }
@media (max-width: 760px) {
  .cm-filters { flex: 1 1 auto; overflow-x: auto; }
  .cm-filters .btn { padding: 5px 8px; font-size: 12px; }
}
.cm-loading { text-align: center; padding: 40px 0; color: var(--text-soft); font-size: 13px; }
.cm-list { display: flex; flex-direction: column; gap: 10px; }
.cm-row {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 14px; border: 1px solid var(--border);
  border-radius: 12px; background: var(--panel-solid);
}
.cm-main { flex: 1; min-width: 0; }
.cm-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }
.cm-target {
  padding: 0; border: 0; background: transparent; cursor: pointer;
  color: var(--accent); font-weight: 600; font-size: inherit; font-family: inherit;
}
.cm-target:hover { text-decoration: underline; }
.cm-author { color: var(--text); font-weight: 600; }
.cm-reply, .cm-time { color: var(--text-soft); }
.cm-admin { padding: 1px 6px; border-radius: 6px; background: var(--accent-soft); color: var(--accent); }
.cm-content {
  margin: 7px 0 0; font-size: 13px; color: var(--text);
  line-height: 1.6; white-space: pre-wrap; word-break: break-word;
}
.cm-row.cm-pending { border-color: color-mix(in srgb, #f59e0b 45%, var(--border)); background: color-mix(in srgb, #f59e0b 6%, var(--panel-solid)); }
.cm-row.cm-hidden {
  border-style: dashed;
  border-color: color-mix(in srgb, #6b7280 35%, var(--border));
  background: color-mix(in srgb, #6b7280 5%, var(--panel-solid));
}
.cm-pending-badge {
  padding: 1px 7px; border-radius: 6px; font-size: 11px;
  background: color-mix(in srgb, #f59e0b 18%, transparent); color: #b45309;
}
.cm-hidden-badge {
  padding: 1px 7px; border-radius: 6px; font-size: 11px;
  background: color-mix(in srgb, #6b7280 16%, transparent); color: #4b5563;
}
.cm-restored-badge {
  padding: 1px 7px; border-radius: 6px; font-size: 11px;
  background: color-mix(in srgb, #10b981 16%, transparent); color: #047857;
}
/* 被点赞数:0 时低对比,有赞时高亮 */
.cm-likes {
  padding: 1px 6px; border-radius: 6px; font-size: 11.5px;
  color: var(--text-soft); border: 1px solid transparent;
  font-variant-numeric: tabular-nums; opacity: 0.7;
}
.cm-likes.hot {
  opacity: 1; color: #c2410c;
  background: color-mix(in srgb, #f97316 12%, transparent);
  border-color: color-mix(in srgb, #f97316 30%, transparent);
}
.cm-email, .cm-ip {
  font-size: 11.5px; color: var(--text-soft);
  max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
/* 访客环境:设备 / 系统 / 浏览器 / IP 胶囊 + 可展开详情 */
.cm-env {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  margin-top: 8px;
}
.cm-chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 8px; border-radius: 7px;
  border: 1px solid var(--border); background: var(--bg-soft);
  font-size: 11.5px; line-height: 1.7; color: var(--text-soft);
  max-width: 100%;
}
.cm-chip-dev {
  color: var(--text); font-weight: 600;
  background: color-mix(in srgb, var(--accent) 8%, var(--bg-soft));
  border-color: color-mix(in srgb, var(--accent) 28%, var(--border));
}
.cm-chip-ip {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  max-width: 320px;
}
.cm-chip-ip em { font-style: normal; opacity: 0.82; }
.cm-chip-off { opacity: 0.72; border-style: dashed; }
.cm-env-more {
  padding: 2px 9px; border-radius: 7px; cursor: pointer;
  border: 1px solid var(--border); background: transparent;
  color: var(--accent); font-size: 11.5px; line-height: 1.7;
  transition: all 0.15s;
}
.cm-env-more:hover { background: var(--accent-soft); border-color: var(--accent); }
.cm-env-detail {
  display: grid; grid-template-columns: 1fr; gap: 4px;
  margin: 8px 0 0; padding: 9px 11px;
  border: 1px dashed var(--border); border-radius: 10px;
  background: color-mix(in srgb, var(--bg-soft) 60%, transparent);
  font-size: 11.5px;
}
.cm-env-detail > div { display: flex; gap: 8px; align-items: flex-start; }
.cm-env-detail dt {
  flex: none; width: 74px; color: var(--text-soft);
}
.cm-env-detail dd {
  flex: 1; min-width: 0; margin: 0; color: var(--text);
  word-break: break-all; line-height: 1.6;
}
.cm-mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; }
@media (max-width: 560px) {
  .cm-env-detail > div { flex-direction: column; gap: 1px; }
  .cm-env-detail dt { width: auto; }
}
.cm-ops { display: flex; flex-direction: column; gap: 6px; flex: none; }
.cm-switch-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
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
  .app-form .actions, .site-form .actions, .ad-form .actions { position: static; }
}

/* ===== 移动端(≤480px)管理面板整体收紧,放大内容区 ===== */
@media (max-width: 480px) {
  /* 页面模式面板:缩小外边距与内边距,圆角更贴合窄屏 */
  .drawer.page {
    margin: 8px 8px 10px;
    padding: 14px 14px 16px;
    border-radius: 14px;
  }
  /* 面板标题行:紧凑些 */
  .drawer.page .head h3 { font-size: 16px; }
  /* 各 pane 内容区左右不再额外留白 */
  .drawer.page .pane-body { padding-right: 2px; }
  /* 统计卡片:指标更紧凑 */
  .dash-card { padding: 12px; border-radius: 12px; }
  .dash-kpis { gap: 8px; }
  .dash-kpi { padding: 10px 10px; }
  /* WAP 访问统计:7 个指标两行(4+3),图标与数字收紧 */
  .dash-kpis.wap-kpis { gap: 8px; }
  .wap-kpis .dash-kpi { gap: 7px; padding: 10px 9px; border-radius: 11px; }
  .wap-kpis .dash-kpi-ico { width: 30px; height: 30px; font-size: 16px; border-radius: 9px; }
  .wap-kpis .dash-kpi-meta b { font-size: 18px; }
  .wap-kpis .dash-kpi-meta span { font-size: 10.5px; }
  /* 趋势图与卡片标题 */
  .dash-title { font-size: 13px; }
  .dash-grid { gap: 10px; }
  .wap-trend { height: 110px; }
  /* 访问 Top:名次/名称/次数更紧凑 */
  .wap-top-item { padding: 6px 6px; gap: 7px; font-size: 12px; }
  .wap-top-n { width: 34px; }
  /* 地区分布地图:窄屏纵向排布时地图与排行间距收紧 */
  .wap-map-wrap { gap: 12px; }
  .wap-map-side { width: 100%; }
  /* 省份 / 站点详情弹窗:贴近屏幕边缘,留白收紧 */
  .prov-modal { width: calc(100vw - 20px); max-height: calc(100dvh - 60px); border-radius: 12px; }
  .prov-modal-head { padding: 12px 14px; }
  .prov-modal-body { padding: 12px 14px; gap: 12px; }
  .prov-modal-name { font-size: 15px; }
  /* 地图悬停提示框窄屏下缩小,避免遮挡 */
  .target-rank-tip, .wap-tooltip { max-width: 200px; font-size: 11px; padding: 8px 10px; }

  /* ===== 分类管理列表:两行布局,名称不被挤压 ===== */
  .cat-item, .app-cat-item, .media-cat-item, .article-cat-item {
    display: grid !important;
    grid-template-columns: auto 34px minmax(0, 1fr) auto;
    grid-template-rows: auto auto;
    align-items: center;
    gap: 4px 8px;
    padding: 9px 10px;
  }
  .cat-item > .drag-handle, .app-cat-item > .drag-handle, .media-cat-item, .article-cat-item > .drag-handle { grid-column: 1; grid-row: 1 / 3; align-self: center; }
  .cat-item > .cat-badge, .app-cat-item > .cat-badge, .media-cat-item, .article-cat-item > .cat-badge { grid-column: 2; grid-row: 1 / 3; width: 30px; height: 30px; }
  .cat-item > .meta, .app-cat-item > .meta, .media-cat-item, .article-cat-item > .meta { grid-column: 3; grid-row: 1; display: block; }
  .cat-item > .meta b, .app-cat-item > .meta b, .media-cat-item, .article-cat-item > .meta b {
    display: block; font-size: 14px; line-height: 1.4;
    white-space: normal; overflow: visible; word-break: break-word;
  }
  .cat-item > .meta .url, .app-cat-item > .meta .url, .media-cat-item, .article-cat-item > .meta .url { display: block; font-size: 11.5px; margin-top: 1px; }
  .cat-item > .cnt-badge, .app-cat-item > .cnt-badge, .media-cat-item, .article-cat-item > .cnt-badge { grid-column: 4; grid-row: 1; font-size: 11px; padding: 3px 8px; }
  .cat-item > .ops, .app-cat-item > .ops, .media-cat-item, .article-cat-item > .ops { grid-column: 3 / 5; grid-row: 2; justify-content: flex-end; }
  .cat-item > .ops .btn, .app-cat-item > .ops .btn, .media-cat-item, .article-cat-item > .ops .btn { padding: 5px 14px; }
  /* 二级分类:标签区左对齐贴齐图标,添加按钮换行独占,避免与标签挤在一起 */
  .sub-line { padding: 2px 0 8px 8px; gap: 6px; }
  .sub-line-label { width: 100%; margin-bottom: 1px; }
}
</style>
