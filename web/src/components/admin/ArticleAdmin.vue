<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { store, showToast } from '../../store.js';
import { api } from '../../api.js';
import { marked } from 'marked';
import SelectMenu from '../common/SelectMenu.vue';
import TagInput from '../common/TagInput.vue';
import ConfirmDialog from '../common/ConfirmDialog.vue';
import ArticleCard from '../articles/ArticleCard.vue';

const confirmRef = ref(null);
const list = ref([]);
const loaded = ref(false);
const err = ref('');
const filter = ref('');
const filterEnabled = ref('');
const keyword = ref('');
const modalOpen = ref(false);
const uploading = ref(false);

// 详情页可排序模块(与 ArticleDetailPage 的 DETAIL_SECTIONS 保持一致)
const SECTION_OPTIONS = [
  { key: 'hero', label: '文章头部', icon: '🖼️' },
  { key: 'toc', label: '文章目录', icon: '📑' },
  { key: 'details', label: '正文内容', icon: '📖' },
  { key: 'player', label: '播放模块', icon: '▶️' },
  { key: 'links', label: '参考链接', icon: '🔗' },
  { key: 'stats', label: '数据统计', icon: '📊' },
  { key: 'actions', label: '操作按钮', icon: '⚡' },
  { key: 'related', label: '相关推荐', icon: '🧩' },
  { key: 'comments', label: '评论区', icon: '💬' },
];
const DEFAULT_SECTIONS = SECTION_OPTIONS.map((s) => s.key);
function normalizeSections(order) {
  const valid = new Set(DEFAULT_SECTIONS);
  const out = [];
  (Array.isArray(order) ? order : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  // 缺失模块按默认相对位置插入
  SECTION_OPTIONS.forEach((s, idx) => {
    if (out.includes(s.key)) return;
    let at = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      const found = out.indexOf(SECTION_OPTIONS[i].key);
      if (found >= 0) { at = found + 1; break; }
    }
    out.splice(at < 0 ? Math.min(idx, out.length) : at, 0, s.key);
  });
  return out;
}
function sameSectionOrder(a, b) {
  return Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((key, i) => key === b[i]);
}
function normalizeHiddenSections(value) {
  const valid = new Set(DEFAULT_SECTIONS);
  const out = [];
  (Array.isArray(value) ? value : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  return out;
}
function sameHiddenSections(a, b) {
  return sameSectionOrder(
    [...normalizeHiddenSections(a)].sort(),
    [...normalizeHiddenSections(b)].sort()
  );
}
function sectionLabel(key) { return SECTION_OPTIONS.find((s) => s.key === key)?.label || key; }
function sectionIcon(key) { return SECTION_OPTIONS.find((s) => s.key === key)?.icon || '•'; }

/* ===== 全站统一详情页排序 ===== */
const ARTICLE_SECTION_LAYOUT_KEY = 'article-detail';
const globalSections = ref(normalizeSections([]));
const globalHidden = ref([]);
const globalSectionsLoaded = ref(false);
const globalModalOpen = ref(false);
const globalSaving = ref(false);
const globalDirty = ref(false);
async function loadGlobalSections(force = false) {
  if (globalSectionsLoaded.value && !force) return;
  try {
    const layout = await api.layout(ARTICLE_SECTION_LAYOUT_KEY);
    globalSections.value = normalizeSections(layout?.sections);
    globalHidden.value = normalizeHiddenSections(layout?.hiddenSections);
    globalSectionsLoaded.value = true;
  } catch (e) {
    showToast(e.message || '文章统一排序加载失败,已使用默认顺序');
  }
}
async function openGlobalModal() {
  await loadGlobalSections();
  globalModalOpen.value = true;
}
async function saveGlobalSections() {
  if (globalSaving.value) return;
  globalSaving.value = true;
  try {
    const sections = normalizeSections(globalSections.value);
    const hidden = normalizeHiddenSections(globalHidden.value);
    await api.saveLayout({ key: ARTICLE_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
    globalSections.value = sections;
    globalHidden.value = hidden;
    globalDirty.value = false;
    store.articles.forEach((a) => {
      if (a.useGlobalSections !== false) {
        a.sectionOrder = [...sections];
        a.hiddenSections = [...hidden];
      }
    });
    list.value.forEach((a) => {
      if (a.useGlobalSections !== false) {
        a.sectionOrder = [...sections];
        a.hiddenSections = [...hidden];
      }
    });
    if (form.useGlobalSections) {
      form.sectionOrder = [...sections];
      form.hiddenSections = [...hidden];
    }
    showToast('文章详情页统一排序已保存');
    globalModalOpen.value = false;
  } catch (e) {
    showToast(e.message || '文章统一排序保存失败');
  } finally {
    globalSaving.value = false;
  }
}
function resetGlobalSections() {
  globalSections.value = normalizeSections([]);
  globalHidden.value = [];
  globalDirty.value = false;
  showToast('已恢复文章默认排序，点击保存后生效');
}

/* ===== 悬浮 Markdown 编辑器 ===== */
const mdModalOpen = ref(false);
const mdDraft = ref('');
const mdTextarea = ref(null);
const mdDraftHtml = computed(() => String(mdDraft.value || '').trim() ? marked.parse(mdDraft.value) : '');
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
function openMdEditor() {
  mdDraft.value = form.details || '';
  mdModalOpen.value = true;
  nextTick(() => mdTextarea.value?.focus());
}
function applyMdEditor() {
  form.details = mdDraft.value;
  mdModalOpen.value = false;
  showToast('已写入正文,记得点「保存」');
}
function onMdKeydown(e) {
  if (e.key === 'Escape') { e.preventDefault(); mdModalOpen.value = false; return; }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); applyMdEditor(); }
}
watch(mdModalOpen, (open) => {
  if (open) window.addEventListener('keydown', onMdKeydown);
  else window.removeEventListener('keydown', onMdKeydown);
});
watch(modalOpen, (open) => { if (!open) mdModalOpen.value = false; });
onBeforeUnmount(() => window.removeEventListener('keydown', onMdKeydown));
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

/* ===== 表单 ===== */
const emptyLink = () => ({ label: '参考链接', url: '' });
const emptyPlayLink = () => ({ label: '在线播放', url: '' });
function emptyForm() {
  return {
    _id: '', name: '', category: '', subcategory: '', cover: '', author: '', source: '',
    publishDate: '', description: '', details: '',
    playLinks: [emptyPlayLink()], usePlayer: false,
    links: [emptyLink()], tags: '',
    enabled: true,
    useGlobalSections: true,
    sectionOrder: normalizeSections([]),
    customSectionOrder: normalizeSections([]),
    hiddenSections: [],
    customHiddenSections: [],
  };
}
const form = reactive(emptyForm());

const enabledFilterOptions = [
  { value: '', label: '全部上下架' },
  { value: 'yes', label: '已上线' },
  { value: 'no', label: '已停用' },
];
const catNames = computed(() => {
  const set = new Set(store.articleCategories.map((c) => c.name));
  list.value.forEach((a) => { if (a.category) set.add(a.category); });
  return [...set];
});
function subNamesOf(catName) {
  if (!catName) return [];
  const cat = store.articleCategories.find((c) => c.name === catName);
  const fromTable = cat
    ? store.articleSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    : [];
  const fromData = list.value.filter((a) => a.category === catName).map((a) => a.subcategory).filter(Boolean);
  return [...new Set([...fromTable, ...fromData])];
}
const catOptions = computed(() => catNames.value.map((n) => ({ value: n, label: n })));
const subOptions = computed(() => [
  { value: '', label: '（不设置二级分类）' },
  ...subNamesOf(form.category).map((n) => ({ value: n, label: n })),
]);
watch(() => form.category, () => {
  if (form.subcategory && !subNamesOf(form.category).includes(form.subcategory)) form.subcategory = '';
});

const filterOptions = computed(() => {
  const out = [{ value: '', label: '全部分类' }];
  catNames.value.forEach((cat) => {
    out.push({ value: cat, label: cat });
    subNamesOf(cat).forEach((sub) => out.push({ value: `sub:${cat}|${sub}`, label: `　└ ${sub}` }));
  });
  return out;
});
const filterCat = computed(() => {
  const v = String(filter.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|')[0] : v;
});
const filterSub = computed(() => {
  const v = String(filter.value || '');
  return v.startsWith('sub:') ? (v.slice(4).split('|')[1] || '') : '';
});
const hasFilters = computed(() => Boolean(filter.value || filterEnabled.value || keyword.value.trim()));
function resetFilters() { filter.value = ''; filterEnabled.value = ''; keyword.value = ''; }

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return list.value.filter((a) => {
    if (filterCat.value && (a.category || '') !== filterCat.value) return false;
    if (filterSub.value && (a.subcategory || '') !== filterSub.value) return false;
    if (filterEnabled.value === 'yes' && !a.enabled) return false;
    if (filterEnabled.value === 'no' && a.enabled) return false;
    if (kw) {
      const hay = [a.name, a.category, a.subcategory, a.author, a.source, a.description,
        ...(a.links || []).map((l) => l.url), ...(a.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
});

async function load() {
  try {
    list.value = await api.articles(true);
    err.value = '';
  } catch (e) {
    err.value = e.message;
    showToast(e.message);
  } finally {
    loaded.value = true;
  }
}
async function refreshStore() {
  try { store.articles = await api.articles(); } catch { /* 静默 */ }
}

function splitTags(s) {
  return String(s || '').split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean).slice(0, 8);
}

async function ensureCategory(cat, sub) {
  const name = String(cat || '').trim();
  if (!name) return;
  let parent = store.articleCategories.find((c) => c.name === name);
  if (!parent) {
    try {
      parent = await api.createArticleCategory({ name, emoji: '📰' });
      store.articleCategories.push(parent);
    } catch { /* 分类已存在等情况忽略 */ }
  }
  const subName = String(sub || '').trim();
  if (parent && subName) {
    const exists = store.articleSubcats.some(
      (s) => String(s.category?._id || s.category) === String(parent._id) && s.name === subName
    );
    if (!exists) {
      try {
        const created = await api.createArticleSubcategory({ name: subName, category: parent._id });
        store.articleSubcats.push(created);
      } catch { /* 忽略 */ }
    }
  }
}

function onSectionModeChange() {
  if (form.useGlobalSections) {
    form.sectionOrder = normalizeSections(globalSections.value);
    form.hiddenSections = normalizeHiddenSections(globalHidden.value);
  } else {
    form.sectionOrder = normalizeSections(form.customSectionOrder);
    form.hiddenSections = normalizeHiddenSections(form.customHiddenSections);
  }
}

async function openAdd() {
  await loadGlobalSections();
  Object.assign(form, emptyForm());
  form.sectionOrder = normalizeSections(globalSections.value);
  form.hiddenSections = normalizeHiddenSections(globalHidden.value);
  modalOpen.value = true;
}
async function openEdit(a) {
  await loadGlobalSections();
  const useGlobal = a.useGlobalSections !== false;
  const customOrder = normalizeSections(a.customSectionOrder || a.sectionOrder);
  const customHidden = normalizeHiddenSections(a.customHiddenSections || a.hiddenSections);
  Object.assign(form, {
    _id: a._id, name: a.name, category: a.category || '', subcategory: a.subcategory || '',
    cover: a.cover || '', author: a.author || '', source: a.source || '',
    publishDate: a.publishDate || '', description: a.description || '', details: a.details || '',
    playLinks: (a.playLinks || []).length
      ? a.playLinks.map((l) => ({ label: l.label || '在线播放', url: l.url || '' }))
      : [emptyPlayLink()],
    usePlayer: a.usePlayer === true,
    links: (a.links || []).length ? a.links.map((l) => ({ ...l })) : [emptyLink()],
    tags: (a.tags || []).join(', '),
    enabled: a.enabled !== false,
    useGlobalSections: useGlobal,
    sectionOrder: normalizeSections(useGlobal ? globalSections.value : customOrder),
    customSectionOrder: customOrder,
    hiddenSections: normalizeHiddenSections(useGlobal ? globalHidden.value : customHidden),
    customHiddenSections: customHidden,
  });
  modalOpen.value = true;
}

function adValidate() {
  if (!form.name.trim()) return '请填写文章标题';
  return '';
}

async function save() {
  const errMsg = adValidate();
  if (errMsg) return showToast(errMsg);
  const customOrder = normalizeSections(form.sectionOrder);
  const customHidden = normalizeHiddenSections(form.hiddenSections);
  const payload = {
    name: form.name.trim(), category: form.category, subcategory: form.subcategory,
    cover: form.cover.trim(), author: form.author, source: form.source,
    publishDate: form.publishDate, description: form.description, details: form.details,
    playLinks: form.playLinks
      .map((l) => ({ label: (l.label || '在线播放').trim(), url: (l.url || '').trim() }))
      .filter((l) => l.url),
    usePlayer: form.usePlayer,
    links: form.links.filter((l) => l.url),
    tags: splitTags(form.tags),
    enabled: form.enabled,
    useGlobalSections: form.useGlobalSections,
    sectionOrder: customOrder,
    hiddenSections: customHidden,
  };
  try {
    let saved;
    if (form._id) {
      saved = await api.updateArticle(form._id, payload);
      const i = list.value.findIndex((x) => x._id === saved._id);
      if (i !== -1) list.value[i] = saved;
    } else {
      saved = await api.createArticle(payload);
      list.value.push(saved);
    }
    // 若在全站排序弹窗里改过配置,随本次保存一起写入 Layout
    if (globalDirty.value) {
      const sections = normalizeSections(globalSections.value);
      const hidden = normalizeHiddenSections(globalHidden.value);
      await api.saveLayout({ key: ARTICLE_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
      globalSections.value = sections;
      globalHidden.value = hidden;
      globalDirty.value = false;
      store.articles.forEach((a) => {
        if (a.useGlobalSections !== false) { a.sectionOrder = [...sections]; a.hiddenSections = [...hidden]; }
      });
    }
    // 重建本地生效值
    const effective = {
      ...saved,
      useGlobalSections: saved.useGlobalSections !== false,
      customSectionOrder: saved.customSectionOrder || customOrder,
      customHiddenSections: saved.customHiddenSections || customHidden,
      sectionOrder: saved.useGlobalSections !== false ? [...globalSections.value] : customOrder,
      hiddenSections: saved.useGlobalSections !== false ? [...globalHidden.value] : customHidden,
    };
    const idx = list.value.findIndex((x) => x._id === effective._id);
    if (idx !== -1) list.value[idx] = effective;
    modalOpen.value = false;
    await ensureCategory(payload.category, payload.subcategory);
    await refreshStore();
    showToast('已保存');
  } catch (e) {
    showToast(e.message);
  }
}

async function remove(a) {
  if (!(await confirmRef.value.confirm({
    title: '删除文章', message: `确定删除「${a.name}」吗?该操作不可恢复。`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteArticle(a._id);
    list.value = list.value.filter((x) => x._id !== a._id);
    showToast('已删除');
    await refreshStore();
  } catch (e) { showToast(e.message); }
}
async function toggleEnabled(a) {
  try {
    const updated = await api.updateArticle(a._id, { enabled: !a.enabled });
    const i = list.value.findIndex((x) => x._id === a._id);
    if (i !== -1) list.value[i] = updated;
    await refreshStore();
  } catch (e) { showToast(e.message); }
}

/* ===== 列表拖拽排序 ===== */
const draggingId = ref('');
let dragCtx = null;
function onRowPointerDown(e, a) {
  if (e.button !== 0) return;
  if (dragCtx) resetDrag();
  if (e.target?.closest?.('button, a, input, select, textarea, [contenteditable="true"]')) return;
  if (e.pointerType !== 'mouse' && !e.target?.closest?.('.drag-handle')) return;
  dragCtx = { id: a._id, startX: e.clientX, startY: e.clientY, moved: false };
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
  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-drag-id]');
  if (!row || row.dataset.dragKind !== 'article') return;
  const overId = row.dataset.dragId;
  if (overId && overId !== ctx.id) moveRow(ctx.id, overId);
}
async function onRowPointerUp() {
  const ctx = dragCtx;
  resetDrag();
  if (ctx?.moved) await saveOrder();
}
function moveRow(id, overId) {
  const arr = [...list.value];
  const from = arr.findIndex((x) => x._id === id);
  const to = arr.findIndex((x) => x._id === overId);
  if (from < 0 || to < 0 || from === to) return;
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  arr.forEach((x, idx) => (x.order = idx));
  list.value = arr;
}
async function saveOrder() {
  try {
    await api.reorderArticles(list.value.map((x, idx) => ({ _id: x._id, order: idx })));
    showToast('顺序已保存');
    await refreshStore();
  } catch (e) { showToast(e.message); await load(); }
}
onBeforeUnmount(resetDrag);

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}
async function uploadImage(file) {
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  uploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    form.cover = r.url;
    showToast('图片已上传');
  } catch (e) { showToast(e.message); } finally { uploading.value = false; }
}
function addLink() { form.links.push(emptyLink()); }
function removeLink(i) { form.links.splice(i, 1); if (!form.links.length) addLink(); }
function addPlayLink() { form.playLinks.push(emptyPlayLink()); }
function removePlayLink(i) { form.playLinks.splice(i, 1); if (!form.playLinks.length) addPlayLink(); }

/* ===== 模块顺序拖拽 ===== */
const orderedSections = computed(() => normalizeSections(form.sectionOrder));
const dragKey = ref('');
const dragOverKey = ref('');
const dragScope = ref('');
function onSectionDragStart(e, key, scope = 'form') {
  dragScope.value = scope;
  dragKey.value = key;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', key);
}
function onSectionDragOver(e, key, scope = 'form') {
  e.preventDefault();
  if (dragScope.value !== scope) return;
  dragOverKey.value = key;
}
function onSectionDrop(e, key, scope = 'form') {
  e.preventDefault();
  const from = dragKey.value || e.dataTransfer.getData('text/plain');
  const sameScope = dragScope.value === scope;
  onSectionDragEnd();
  if (!sameScope || !from || from === key) return;
  const isGlobal = scope === 'global';
  const source = isGlobal ? globalSections.value : orderedSections.value;
  const arr = normalizeSections(source).filter((k) => k !== from);
  const target = arr.indexOf(key);
  if (target < 0) return;
  arr.splice(target, 0, from);
  if (isGlobal) { globalSections.value = arr; globalDirty.value = true; return; }
  form.sectionOrder = arr;
  form.customSectionOrder = [...arr];
  form.customHiddenSections = normalizeHiddenSections(form.hiddenSections);
  if (!sameSectionOrder(arr, normalizeSections(globalSections.value))
    || !sameHiddenSections(form.hiddenSections, globalHidden.value)) {
    form.useGlobalSections = false;
  }
}
function onSectionDragEnd() { dragKey.value = ''; dragOverKey.value = ''; dragScope.value = ''; }
function toggleSectionHidden(key) {
  const arr = normalizeHiddenSections(form.hiddenSections);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  form.hiddenSections = arr;
  form.customHiddenSections = [...arr];
  if (!sameHiddenSections(arr, globalHidden.value)) form.useGlobalSections = false;
}
function toggleGlobalSectionHidden(key) {
  const arr = normalizeHiddenSections(globalHidden.value);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  globalHidden.value = arr;
  globalDirty.value = true;
}

/* ===== 预览 ===== */
const preview = computed(() => ({
  _id: form._id || 'pv-article', name: form.name || '文章标题',
  category: form.category, subcategory: form.subcategory, cover: form.cover.trim(),
  description: form.description, author: form.author, publishDate: form.publishDate,
  tags: splitTags(form.tags), views: 0,
}));
const previewDetails = computed(() => (String(form.details || '').trim() ? marked.parse(form.details) : ''));

onMounted(load);
defineExpose({ load });
</script>

<template>
  <div class="article-admin">
    <div class="article-toolbar">
      <div class="pane-head bar-head">
        <input v-model="keyword" class="input article-search" type="search"
          aria-label="搜索文章" placeholder="搜索标题 / 分类 / 作者 / 标签 / 简介" />
        <span class="hint bar-hint" title="拖拽 ⋮⋮ 调整首页展示顺序">拖拽 ⋮⋮ 排序;分类在「分类 → 文章分类」里维护</span>
        <button class="btn" @click="openGlobalModal">🧩 全站详情页排序</button>
        <button class="btn bar-add" @click="load">↻ 刷新</button>
        <button class="btn primary" @click="openAdd">＋ 添加文章</button>
      </div>
      <div class="filter-row">
        <span class="filter-label">筛选</span>
        <SelectMenu v-model="filter" class="cat-select" :options="filterOptions" placeholder="全部分类" />
        <SelectMenu v-model="filterEnabled" :options="enabledFilterOptions" placeholder="全部上下架" />
        <button v-if="hasFilters" class="btn small" @click="resetFilters">清除筛选</button>
        <span class="hint filter-count">显示 {{ filtered.length }} / {{ list.length }} 条</span>
      </div>
    </div>
    <div class="pane-body">
      <div class="list">
        <div v-for="a in filtered" :key="a._id" class="item article-row"
          data-drag-kind="article" :data-drag-id="a._id"
          :class="{ dragging: draggingId === a._id }"
          @pointerdown="onRowPointerDown($event, a)"
        >
          <span class="drag-handle" title="拖拽排序">⋮⋮</span>
          <span class="mini-thumb">
            <img v-if="a.cover" :src="a.cover" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="fb">📰</span>
          </span>
          <div class="meta">
            <b>{{ a.name }}</b>
            <span class="url">
              <em class="app-cat">{{ a.subcategory || a.category || '未分类' }}</em>
              <template v-if="a.author"> · {{ a.author }}</template>
              <template v-if="a.publishDate"> · {{ a.publishDate }}</template>
              · 链接 {{ (a.links || []).length }} · {{ (a.tags || []).length }} 标签
            </span>
          </div>
          <button class="btn small" :class="{ 'toggle-on': a.enabled, 'toggle-off': !a.enabled }" @click="toggleEnabled(a)">
            {{ a.enabled ? '已上线' : '已停用' }}
          </button>
          <div class="ops">
            <button class="btn small" @click="openEdit(a)">编辑</button>
            <button class="btn small danger" @click="remove(a)">删除</button>
          </div>
        </div>
        <div v-if="err" class="empty">无法加载文章数据:{{ err }}<br /><span class="hint">如果是刚更新代码,请重启 Node 服务后再试</span></div>
        <div v-else-if="!filtered.length" class="empty">
          {{ hasFilters ? '没有匹配的文章,试试调整关键词或筛选条件' : '还没有文章,点击右上角按钮添加' }}
        </div>
      </div>
    </div>

    <ConfirmDialog ref="confirmRef" />

    <!-- 文章表单:左侧填写 + 右侧实时预览 -->
    <div v-if="modalOpen" class="overlay">
      <div class="modal article-modal">
        <div class="article-form">
          <h3>{{ form._id ? '编辑文章' : '添加文章' }}</h3>

          <div class="field"><label>标题</label><input v-model="form.name" class="input" maxlength="120" placeholder="文章标题" /></div>
          <div class="row">
            <div class="field" style="flex: 1; min-width: 0">
              <label>分类</label>
              <SelectMenu v-model="form.category" :options="catOptions" placeholder="选择文章分类" />
            </div>
            <div class="field" style="flex: 1; min-width: 0">
              <label>二级分类</label>
              <SelectMenu v-model="form.subcategory" :options="subOptions" :placeholder="form.category ? '选择二级分类' : '请先选择分类'" />
            </div>
          </div>
          <p class="hint" style="margin: -6px 0 2px">分类在「分类 → 文章分类」里增删改;保存时若分类不存在会自动创建</p>
          <div class="row">
            <div class="field" style="flex: 1; min-width: 0"><label>作者</label><input v-model="form.author" class="input" maxlength="60" placeholder="作者名" /></div>
            <div class="field" style="flex: 1; min-width: 0"><label>来源</label><input v-model="form.source" class="input" maxlength="120" placeholder="来源网站 / 出处" /></div>
            <div class="field" style="flex: 1; min-width: 0"><label>发布日期</label><input v-model="form.publishDate" class="input" maxlength="30" placeholder="2026-12-01" /></div>
          </div>
          <div class="field">
            <label>封面 URL(可选,留空用占位图)</label>
            <div class="row icon-row">
              <span class="icon-preview"><img v-if="form.cover" :src="form.cover" alt="" referrerpolicy="no-referrer" /><span v-else class="ph">📰</span></span>
              <input v-model="form.cover" class="input" placeholder="https://…/cover.jpg" />
              <label class="btn small" :class="{ disabled: uploading }">上传<input type="file" accept="image/*" hidden :disabled="uploading" @change="uploadImage($event.target.files?.[0])" /></label>
            </div>
          </div>
          <div class="field"><label>摘要</label><textarea v-model="form.description" class="input" maxlength="500" placeholder="一句话摘要"></textarea></div>
          <div class="field">
            <div class="label-row">
              <label>正文(Markdown,可选)</label>
              <button type="button" class="btn small md-open-btn" @click="openMdEditor">✎ 编辑器</button>
            </div>
            <textarea v-model="form.details" class="input" rows="5" maxlength="10000"
              placeholder="支持 Markdown:## 标题、- 列表、> 引用、**粗体**"
              @dblclick="openMdEditor" />
            <p class="hint" style="margin: 6px 0 0">详情页「正文内容」区块会渲染这块内容;双击输入框也可打开编辑器</p>
          </div>

          <!-- 播放模块:与影视编辑一致,播放链接独立保存,可开启页内播放器 -->
          <div class="field link-module">
            <div class="label-row">
              <label>▶️ 播放链接</label>
              <button type="button" class="btn small" @click="addPlayLink">＋ 添加播放链接</button>
            </div>
            <p class="hint">仅这里的 m3u8 / mp4 直链进入内置播放器;与参考链接相互独立</p>
            <div v-for="(l, i) in form.playLinks" :key="'p' + i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="在线播放 / 线路一" />
              <input v-model="l.url" class="input" placeholder="https://…/index.m3u8" />
              <button type="button" class="btn small danger" title="移除" @click="removePlayLink(i)">✕</button>
            </div>
            <label class="player-option">
              <input type="checkbox" v-model="form.usePlayer" />
              <span><b>一直直接当前页面播放</b><small>开启后详情页显示内置播放器;未开启时播放链接以卡片形式展示</small></span>
            </label>
          </div>

          <div class="field link-module">
            <div class="label-row">
              <label>🔗 参考链接</label>
              <button type="button" class="btn small" @click="addLink">＋ 添加链接</button>
            </div>
            <p class="hint">这些链接在详情页「参考链接」模块以卡片形式展示,点击新窗口打开</p>
            <div v-for="(l, i) in form.links" :key="i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="参考链接 / 原文" />
              <input v-model="l.url" class="input" placeholder="https://…" />
              <button type="button" class="btn small danger" title="移除" @click="removeLink(i)">✕</button>
            </div>
          </div>

          <div class="field"><label>标签(逗号或空格分隔)</label><TagInput v-model="form.tags" placeholder="输入标签后回车" /></div>

          <label class="article-enabled">
            <input type="checkbox" v-model="form.enabled" />
            上线显示(取消勾选则暂时下线)
          </label>

          <div class="actions">
            <button class="btn" @click="modalOpen = false">取消</button>
            <button class="btn primary" :disabled="!form.name" @click="save">保存</button>
          </div>
        </div>

        <div class="article-preview">
          <h4>实时预览 <span class="hint">文章卡片</span></h4>
          <ArticleCard :article="preview" />
          <h4 class="mt">模块顺序</h4>
          <label class="use-global">
            <input type="checkbox" :checked="form.useGlobalSections" @change="form.useGlobalSections = $event.target.checked; onSectionModeChange()" />
            使用全站统一排序
          </label>
          <p class="hint">拖动卡片调整本文章详情页模块顺序;与全站不同会自动取消上面的勾选</p>
          <div class="section-sort-list">
            <div v-for="key in orderedSections" :key="key" class="section-card"
              :class="{ dragging: dragScope === 'form' && dragKey === key, 'drag-over': dragScope === 'form' && dragOverKey === key && dragKey !== key, 'is-hidden': form.hiddenSections.includes(key) }"
              draggable="true"
              @dragstart="onSectionDragStart($event, key, 'form')"
              @dragover="onSectionDragOver($event, key, 'form')"
              @drop="onSectionDrop($event, key, 'form')"
              @dragend="onSectionDragEnd">
              <div class="section-head">
                <span class="sort-handle" title="拖动排序">⠿</span>
                <b>{{ sectionIcon(key) }} {{ sectionLabel(key) }}</b>
                <button class="sec-eye" :title="form.hiddenSections.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
                  @click.stop="toggleSectionHidden(key)">
                  {{ form.hiddenSections.includes(key) ? '🙈' : '👁' }}
                </button>
                <span class="section-index">{{ orderedSections.indexOf(key) + 1 }}</span>
              </div>
              <div class="section-body">
                <template v-if="key === 'hero'"><div class="pv-empty">标题 / 摘要 / 作者 / 分类 等头部信息</div></template>
                <template v-else-if="key === 'details'">
                  <div v-if="previewDetails" class="pv-md md-doc" v-html="previewDetails"></div>
                  <div v-else class="pv-empty">正文内容(填写后渲染 Markdown)</div>
                </template>
                <template v-else-if="key === 'player'">
                  <div v-if="form.playLinks.some((l) => l.url)" class="pv-links">
                    <span v-for="(l, i) in form.playLinks.filter((x) => x.url)" :key="i" class="pv-chip">
                      {{ form.usePlayer ? '▶ 内置播放器' : '▶' }} {{ l.label || '在线播放' }}
                    </span>
                  </div>
                  <div v-else class="pv-empty">播放链接(填写后显示)</div>
                </template>
                <template v-else-if="key === 'links'">
                  <div v-if="form.links.some((l) => l.url)" class="pv-links">
                    <span v-for="(l, i) in form.links.filter((x) => x.url)" :key="i" class="pv-chip">🔗 {{ l.label || '参考链接' }}</span>
                  </div>
                  <div v-else class="pv-empty">参考链接卡片</div>
                </template>
                <template v-else-if="key === 'stats'"><div class="pv-chip">📊 热度 / 浏览 / 点击 / 点赞</div></template>
                <template v-else-if="key === 'actions'"><div class="pv-chip">🤍 点赞　📋 复制链接</div></template>
                <template v-else><div class="pv-empty">{{ sectionLabel(key) }}模块</div></template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 全站统一文章详情页排序 -->
    <div v-if="globalModalOpen" class="overlay">
      <div class="modal global-section-modal">
        <h3>全站文章详情页统一排序</h3>
        <p class="hint">
          拖动卡片决定所有文章详情页的模块顺序，点 👁 可隐藏/显示模块。需要单独设置的文章，可在「编辑文章」里关闭「使用全站统一排序」。
        </p>
        <div class="section-sort-list">
          <div v-for="key in globalSections" :key="key" class="section-card global-section-card"
            :class="{ dragging: dragScope === 'global' && dragKey === key, 'drag-over': dragScope === 'global' && dragOverKey === key && dragKey !== key, 'is-hidden': globalHidden.includes(key) }"
            draggable="true"
            @dragstart="onSectionDragStart($event, key, 'global')"
            @dragover="onSectionDragOver($event, key, 'global')"
            @drop="onSectionDrop($event, key, 'global')"
            @dragend="onSectionDragEnd">
            <div class="section-head">
              <span class="sort-handle" title="拖动排序">⠿</span>
              <b>{{ sectionIcon(key) }} {{ sectionLabel(key) }}</b>
              <button class="sec-eye" :title="globalHidden.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
                @click.stop="toggleGlobalSectionHidden(key)">
                {{ globalHidden.includes(key) ? '🙈' : '👁' }}
              </button>
              <span class="section-index">{{ globalSections.indexOf(key) + 1 }}</span>
            </div>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn-reset-default" @click="resetGlobalSections">恢复默认设置</button>
          <button class="btn" @click="globalModalOpen = false">取消</button>
          <button class="btn primary" :disabled="globalSaving" @click="saveGlobalSections">
            {{ globalSaving ? '保存中…' : '保存全站文章排序' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 悬浮 Markdown 编辑器 -->
    <Teleport to="body">
      <div v-if="mdModalOpen" class="overlay md-overlay">
        <div class="md-editor-modal">
          <header class="md-editor-head">
            <b>编辑文章正文</b>
            <span class="hint" style="margin: 0">Markdown · 右侧实时预览 · Esc 关闭 · Ctrl/⌘+Enter 应用</span>
            <button type="button" class="btn small" @click="mdModalOpen = false">✕</button>
          </header>
          <div class="md-tools">
            <button v-for="t in MD_SNIPPETS" :key="t.label" type="button" class="btn small md-tool" :title="t.title"
              @click="insertMd(t.before, t.after, t.placeholder)">{{ t.label }}</button>
            <span class="md-count">{{ mdDraft.length }} / 10000</span>
          </div>
          <div class="md-editor-body">
            <textarea ref="mdTextarea" v-model="mdDraft" class="md-input" maxlength="10000"
              placeholder="## 标题&#10;> 一句话亮点&#10;&#10;### 小节&#10;- **要点一**:说明文字"></textarea>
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
  </div>
</template>

<style scoped>
.article-admin { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.hint { font-size: 12.5px; color: var(--text-soft); }
.article-toolbar { flex: none; }
.bar-head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px; }
.bar-hint { flex: 1; min-width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-add { flex: none; margin-left: auto; }
.article-search { flex: 0 0 260px; width: 260px; }
.filter-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.filter-label { flex: none; font-size: 12.5px; color: var(--text-soft); }
.filter-row :deep(.sm) { flex: 0 0 132px; width: 132px; }
.filter-row :deep(.cat-select) { flex-basis: 190px; width: 190px; }
.filter-count { flex: none; margin-left: auto; font-size: 12px; }
.pane-body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-right: 4px; }
.list { display: flex; flex-direction: column; gap: 6px; }
.item { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 12px; }
.item:hover { border-color: var(--accent-soft); }
.item.dragging { opacity: 0.45; border-color: var(--accent); }
.drag-handle { flex: none; cursor: grab; color: var(--text-soft); font-size: 15px; letter-spacing: -2px; user-select: none; padding: 0 1px; touch-action: none; }
.drag-handle:active { cursor: grabbing; }
.mini-thumb { flex: none; width: 44px; height: 44px; border-radius: 8px; overflow: hidden; background: var(--accent-soft); display: flex; align-items: center; justify-content: center; }
.mini-thumb img { width: 100%; height: 100%; object-fit: cover; }
.mini-thumb .fb { font-size: 20px; }
.meta { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.meta b { font-size: 14px; flex: none; }
.url { font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.app-cat { font-style: normal; color: var(--accent); }
.ops { display: flex; gap: 6px; flex: none; }
.toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.toggle-off { color: var(--text-soft); }
.empty { padding: 26px; text-align: center; font-size: 13px; color: var(--text-soft); border: 1px dashed var(--border); border-radius: 12px; }

.overlay { position: fixed; inset: 0; z-index: 110; background: rgba(2, 6, 23, 0.55); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; }
.modal { width: 100%; max-width: 460px; max-height: 86vh; overflow: auto; background: var(--panel-solid); border: 1px solid var(--border); border-radius: 18px; padding: 22px; box-shadow: var(--shadow-hover); }
.modal h3 { margin: 0 0 16px; font-size: 17px; }
.modal .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.modal .actions .btn-reset-default { margin-right: auto; }
.article-modal {
  max-width: min(1100px, 94vw); display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr); gap: 20px;
  height: min(86vh, 820px); max-height: 86vh; overflow: hidden; align-items: stretch;
}
.article-form, .article-preview { min-width: 0; height: 100%; overflow-y: auto; }
.article-form { padding-right: 8px; }
.article-preview { border-left: 1px solid var(--border); padding-left: 20px; padding-right: 4px; }
/* 表单很长时,取消/保存固定在左栏底部 */
.article-form .actions {
  position: sticky; bottom: 0; z-index: 1;
  margin-top: 18px; padding: 10px 0 2px;
  background: var(--panel-solid);
}
.article-preview h4 { margin: 0 0 10px; font-size: 14px; }
.article-preview h4.mt { margin-top: 18px; }
.field { margin-bottom: 12px; }
.field label, .field > label { display: block; font-size: 12.5px; margin-bottom: 5px; color: var(--text); }
.row { display: flex; gap: 8px; margin-bottom: 12px; }
.label-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
.label-row label { margin-bottom: 0; }
.icon-row { align-items: center; }
.icon-preview { width: 40px; height: 40px; flex: none; border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: var(--bg-soft); }
.icon-preview img { width: 100%; height: 100%; object-fit: cover; }
.icon-preview .ph { font-size: 18px; }
.article-enabled, .use-global { display: flex; align-items: center; gap: 8px; font-size: 13px; margin: 8px 0; cursor: pointer; }
.player-option { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; margin: 10px 0 2px; cursor: pointer; }
.player-option input { margin-top: 2px; accent-color: var(--accent); }
.player-option span { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; }
.player-option b { font-size: 12.5px; white-space: nowrap; }
.player-option small { font-size: 11.5px; color: var(--text-soft); line-height: 1.5; }
.link-module { padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-soft); }
.link-module .hint { margin: -2px 0 8px; font-size: 11.5px; }
.link-row { gap: 6px; margin-bottom: 6px; }
.label-input { flex: 0 0 130px; }
.pv-md { font-size: 12.5px; padding: 10px 12px; border-radius: 12px; background: var(--card); border: 1px solid var(--border); max-height: 200px; overflow: auto; }
.pv-empty { padding: 10px; border-radius: 9px; background: var(--bg-soft); color: var(--text-soft); font-size: 11.5px; }
.pv-chip { display: inline-block; font-size: 11px; padding: 3px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent); }
.pv-links { display: flex; flex-wrap: wrap; gap: 6px; }
.md-doc :deep(h2) { font-size: 1.15em; margin: 12px 0 6px; color: var(--accent); }
.md-doc :deep(h3) { font-size: 1.05em; margin: 10px 0 5px; color: var(--accent); }
.md-doc :deep(p) { margin: 6px 0; }
.md-doc :deep(ul) { margin: 6px 0; padding-left: 20px; }
.md-doc :deep(li) { margin: 3px 0; }
.md-doc :deep(blockquote) { margin: 8px 0; padding: 6px 10px; border-left: 3px solid var(--accent); background: var(--accent-soft); }
.md-doc :deep(code) { padding: 1px 5px; border-radius: 5px; background: var(--bg-soft); color: var(--accent); }
.md-doc :deep(a) { color: var(--accent); text-decoration: underline; }

.section-sort-list { display: flex; flex-direction: column; gap: 6px; }
.section-card { border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--card); }
.section-card.dragging { opacity: 0.45; border-color: var(--accent); }
.section-card.drag-over { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.section-card.is-hidden { opacity: 0.55; }
.section-card.is-hidden .section-head b { text-decoration: line-through; color: var(--text-soft); }
.section-head { display: flex; align-items: center; gap: 6px; padding: 7px 9px; background: var(--accent-soft); }
.section-head b { font-size: 12px; }
.sort-handle { font-size: 15px; color: var(--accent); line-height: 1; user-select: none; }
.section-index { margin-left: auto; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 10.5px; color: #fff; background: var(--accent); }
.sec-eye { flex: none; border: 0; background: transparent; cursor: pointer; font-size: 14px; line-height: 1; padding: 3px 4px; border-radius: 6px; }
.sec-eye:hover { background: var(--bg-soft); }
.section-body { padding: 8px; }
.global-section-modal { width: min(460px, 100%); }
.md-open-btn { flex: none; font-size: 12px; padding: 3px 10px; }

.md-overlay { z-index: 120; }
.md-editor-modal { display: flex; flex-direction: column; gap: 10px; width: min(1080px, 96vw); height: min(86vh, 780px); background: var(--panel-solid); border: 1px solid var(--border); border-radius: 18px; padding: 18px; box-shadow: var(--shadow-hover); }
.md-editor-head { display: flex; align-items: center; gap: 10px; flex: none; }
.md-editor-head b { font-size: 15px; }
.md-editor-head .btn { margin-left: auto; }
.md-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: none; }
.md-tools .md-tool { font-size: 12px; padding: 3px 9px; }
.md-count { margin-left: auto; font-size: 11.5px; color: var(--text-soft); }
.md-editor-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.md-input { width: 100%; height: 100%; min-height: 0; resize: none; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--card); color: var(--text); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 13px; line-height: 1.75; outline: none; }
.md-input:focus { border-color: var(--accent); }
.md-preview-pane { display: flex; flex-direction: column; min-height: 0; border: 1px solid var(--border); border-radius: 12px; background: var(--card); overflow: hidden; }
.md-pane-cap { flex: none; padding: 6px 12px; font-size: 11.5px; color: var(--text-soft); border-bottom: 1px solid var(--border); background: var(--bg-soft); }
.md-render { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px; font-size: 13px; }
.md-empty { font-size: 12.5px; color: var(--text-soft); }
.md-editor-foot { flex: none; display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 900px) {
  .article-modal { grid-template-columns: 1fr; max-width: 640px; height: auto; max-height: 86vh; overflow-y: auto; }
  .article-form, .article-preview { height: auto; overflow: visible; }
  .article-form { padding-right: 0; }
  .article-preview { border-left: 0; border-top: 1px solid var(--border); padding-left: 0; padding-right: 0; padding-top: 16px; }
  .md-editor-body { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
}
</style>
