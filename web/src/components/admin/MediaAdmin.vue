<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { store, showToast } from '../../store.js';
import { api } from '../../api.js';
import {
  normalizeSections as normalizeSectionsBase,
  normalizeHiddenSections as normalizeHiddenBase,
  sameSectionOrder,
  sameHiddenSections as sameHiddenBase,
} from '../../utils/sectionOrder.js';
import { marked } from 'marked';
import SelectMenu from '../common/SelectMenu.vue';
import TagInput from '../common/TagInput.vue';
import ConfirmDialog from '../common/ConfirmDialog.vue';
import NetdiskPasswordModal from '../common/NetdiskPasswordModal.vue';
import MediaCard from '../media/MediaCard.vue';

// 管理面板「影视」页:影视条目 CRUD(分类目录在「分类」页维护,与 APP 一致)
const confirmRef = ref(null);
const list = ref([]);
const loaded = ref(false);
const err = ref('');
const filter = ref('');       // 分类/二级分类:sub:<一级>|<二级>
const filterType = ref('');   // 影视类型
const filterStatus = ref(''); // 连载状态,__none__ 表示未设置
const filterEnabled = ref(''); // yes / no
const keyword = ref('');
const modalOpen = ref(false);
const uploading = ref(false);
const parsing = ref(false);
// 预填用户常用的视频详情接口;改 ids 后可再次一键解析
const parseUrl = ref('https://www.hongniuzy2.com/api.php/provide/vod/?ac=detail&ids=201345');

// 详情页可排序模块(与 MediaDetailPage 的 sectionOrder 保持一致)
const SECTION_OPTIONS = [
  { key: 'hero', label: '海报信息', icon: '🖼️' },
  { key: 'player', label: '在线播放', icon: '▶️' },
  { key: 'share', label: '分享资源', icon: '🔗' },
  { key: 'play', label: '播放链接', icon: '📺' },
  { key: 'netdisk', label: '网盘资源', icon: '📦' },
  { key: 'details', label: '影视详情', icon: '📝' },
  { key: 'shots', label: '精彩剧照', icon: '🎞️' },
  { key: 'stats', label: '数据统计', icon: '📊' },
  { key: 'actions', label: '操作按钮', icon: '⚡' },
  { key: 'related', label: '相关推荐', icon: '🧩' },
  { key: 'comments', label: '评论区', icon: '💬' },
];
// 影视后台沿用 append 补齐策略，函数由 utils/sectionOrder.js 统一提供。
// 局部包装必须绑定 SECTION_OPTIONS：公共 utils 的第二参数是有效 key 列表，不传会得到空数组。
const normalizeSections = (order) => normalizeSectionsBase(order, SECTION_OPTIONS);
const normalizeHiddenSections = (value) => normalizeHiddenBase(value, SECTION_OPTIONS);
const sameHiddenSections = (a, b) => sameHiddenBase(a, b, SECTION_OPTIONS);
function sectionLabel(key) {
  return SECTION_OPTIONS.find((s) => s.key === key)?.label || key;
}
function sectionIcon(key) {
  return SECTION_OPTIONS.find((s) => s.key === key)?.icon || '•';
}

/* ===== 影视详情页统一顺序:全站共用一份,单条影视可切换为独立排序 ===== */
const MEDIA_SECTION_LAYOUT_KEY = 'media-detail';
const globalSections = ref(normalizeSections([]));
const globalHidden = ref([]);
const globalSectionsLoaded = ref(false);
const globalModalOpen = ref(false);
const globalSaving = ref(false);
const globalDirty = ref(false);
async function loadGlobalSections(force = false) {
  if (globalSectionsLoaded.value && !force) return;
  try {
    const layout = await api.layout(MEDIA_SECTION_LAYOUT_KEY);
    globalSections.value = normalizeSections(layout?.sections);
    globalHidden.value = normalizeHiddenSections(layout?.hiddenSections);
    globalSectionsLoaded.value = true;
  } catch (e) {
    showToast(e.message || '影视统一排序加载失败,已使用默认顺序');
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
    await api.saveLayout({ key: MEDIA_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
    globalSections.value = sections;
    globalHidden.value = hidden;
    globalDirty.value = false;
    store.medias.forEach((m) => {
      if (m.useGlobalSections !== false) {
        m.sectionOrder = [...sections];
        m.hiddenSections = [...hidden];
      }
    });
    list.value.forEach((m) => {
      if (m.useGlobalSections !== false) {
        m.sectionOrder = [...sections];
        m.hiddenSections = [...hidden];
      }
    });
    if (form.useGlobalSections) {
      form.sectionOrder = [...sections];
      form.hiddenSections = [...hidden];
    }
    showToast('影视详情页统一排序已保存');
    globalModalOpen.value = false;
  } catch (e) {
    showToast(e.message || '影视统一排序保存失败');
  } finally {
    globalSaving.value = false;
  }
}
function resetGlobalSections() {
  globalSections.value = normalizeSections([]);
  globalHidden.value = [];
  globalDirty.value = false;
  showToast('已恢复影视默认排序，点击保存后生效');
}

const emptyForm = () => ({
  _id: '', name: '', category: '', subcategory: '', poster: '', backdrop: '',
  description: '', details: '', year: '', region: '', type: '电影',
  director: '', cast: '', rating: '', duration: '', status: '已完结',
  links: [{ label: '分享链接', url: '' }],
  playLinks: [{ label: '在线播放', url: '' }],
  netdiskLinks: [{ label: '百度网盘', url: '', code: '' }],
  tags: '', screenshots: [], usePlayer: false, enabled: true,
  useGlobalSections: true,
  sectionOrder: normalizeSections([]),
  customSectionOrder: normalizeSections([]),
  hiddenSections: [],
  customHiddenSections: [],
});
const emptyShareLink = () => ({ label: '分享链接', url: '' });
const emptyPlayLink = () => ({ label: '在线播放', url: '' });
const emptyNetdisk = () => ({ label: '百度网盘', url: '', code: '' });
const form = reactive(emptyForm());

/* ===== 悬浮 Markdown 编辑器(影视详情介绍,参考网站/APP 的编辑器) ===== */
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
function openMdEditor() {
  mdDraft.value = form.details || '';
  mdModalOpen.value = true;
  nextTick(() => mdTextarea.value?.focus());
}
function applyMdEditor() {
  form.details = mdDraft.value;
  mdModalOpen.value = false;
  showToast('已写入详情介绍,记得点「保存」');
}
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
// 编辑弹窗关闭时一并关闭悬浮编辑器
watch(modalOpen, (open) => {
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

const TYPE_OPTIONS = ['电影', '电视剧', '综艺', '动漫', '纪录片', '短片']
  .map((v) => ({ value: v, label: v }));
const STATUS_OPTIONS = ['已完结', '连载中', '即将上线', '']
  .map((v) => ({ value: v, label: v || '（不设置）' }));

const typeFilterOptions = [
  { value: '', label: '全部类型' },
  ...TYPE_OPTIONS,
];
const statusFilterOptions = [
  { value: '', label: '全部状态' },
  ...STATUS_OPTIONS.filter((o) => o.value),
  { value: '__none__', label: '未设置' },
];
const enabledFilterOptions = [
  { value: '', label: '全部上下架' },
  { value: 'yes', label: '已上线' },
  { value: 'no', label: '已停用' },
];

const catNames = computed(() => {
  const set = new Set(store.mediaCategories.map((c) => c.name));
  list.value.forEach((m) => { if (m.category) set.add(m.category); });
  return [...set];
});
function subNamesOf(catName) {
  if (!catName) return [];
  const cat = store.mediaCategories.find((c) => c.name === catName);
  const fromTable = cat
    ? store.mediaSubcats.filter((s) => String(s.category?._id || s.category) === String(cat._id)).map((s) => s.name)
    : [];
  const fromData = list.value.filter((m) => m.category === catName).map((m) => m.subcategory).filter(Boolean);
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

const filterCat = computed(() => {
  const v = String(filter.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|')[0] : v;
});
const filterSub = computed(() => {
  const v = String(filter.value || '');
  return v.startsWith('sub:') ? v.slice(4).split('|').slice(1).join('|') : '';
});
const filterOptions = computed(() => {
  const out = [{ value: '', label: '🎬 全部分类' }];
  catNames.value.forEach((name) => {
    out.push({ value: name, label: name });
    subNamesOf(name).forEach((s) => {
      out.push({ value: `sub:${name}|${s}`, label: s, shortLabel: `${name} / ${s}`, sub: true });
    });
  });
  return out;
});

const searchText = computed(() => String(keyword.value || '').trim().toLowerCase());
const hasFilters = computed(() => Boolean(
  searchText.value || filter.value || filterType.value || filterStatus.value || filterEnabled.value
));
function resetFilters() {
  keyword.value = '';
  filter.value = '';
  filterType.value = '';
  filterStatus.value = '';
  filterEnabled.value = '';
}

const filtered = computed(() => list.value.filter((m) => {
  if (filterCat.value && m.category !== filterCat.value) return false;
  if (filterSub.value && (m.subcategory || '') !== filterSub.value) return false;
  if (filterType.value && (m.type || '电影') !== filterType.value) return false;
  if (filterStatus.value === '__none__') {
    if (m.status) return false;
  } else if (filterStatus.value && m.status !== filterStatus.value) {
    return false;
  }
  if (filterEnabled.value === 'yes' && m.enabled === false) return false;
  if (filterEnabled.value === 'no' && m.enabled !== false) return false;
  if (searchText.value) {
    const hay = [
      m.name, m.category, m.subcategory, m.type, m.year, m.region, m.director, m.cast,
      m.rating, m.status, m.description, m.details,
      (m.tags || []).join(' '),
      (m.links || []).map((l) => `${l.label || ''} ${l.url || ''}`).join(' '),
      (m.playLinks || []).map((l) => `${l.label || ''} ${l.url || ''}`).join(' '),
      (m.netdiskLinks || []).map((l) => `${l.label || ''} ${l.url || ''} ${l.code || ''}`).join(' '),
    ].join(' ').toLowerCase();
    if (!hay.includes(searchText.value)) return false;
  }
  return true;
}));
// 按一级分类分组显示(布局对齐网站/APP 列表),目录顺序优先,补上数据里用到但目录没有的分类
const grouped = computed(() => {
  const items = filtered.value;
  const cats = store.mediaCategories;
  const names = [];
  const add = (name) => { if (!names.includes(name)) names.push(name); };
  cats.forEach((c) => { if (!filterCat.value || c.name === filterCat.value) add(c.name); });
  items.forEach((m) => add(m.category || ''));
  return names
    .map((name) => {
      const cat = cats.find((c) => c.name === name);
      return {
        key: name || '__none__',
        name: name || '未分类',
        emoji: cat?.emoji || '🎬',
        items: items.filter((m) => (m.category || '') === name),
      };
    })
    .filter((g) => g.items.length || (filterCat.value && !filterSub.value));
});

async function load() {
  try {
    list.value = await api.medias(true);
    err.value = '';
  } catch (e) {
    err.value = e.message;
    showToast(e.message);
  }
}
async function refreshStore() {
  try { store.medias = await api.medias(); } catch { /* 静默 */ }
}

async function openAdd() {
  await loadGlobalSections();
  Object.assign(form, emptyForm(), {
    useGlobalSections: true,
    sectionOrder: [...globalSections.value],
    hiddenSections: [...globalHidden.value],
    customHiddenSections: [],
  });
  globalDirty.value = false;
  form.category = filterCat.value || store.mediaCategories[0]?.name || '';
  form.subcategory = filterSub.value || '';
  modalOpen.value = true;
}
async function openEdit(m) {
  await loadGlobalSections();
  const useGlobal = m.useGlobalSections !== false;
  const custom = normalizeSections(m.customSectionOrder || m.sectionOrder);
  const customHidden = normalizeHiddenSections(m.customHiddenSections || m.hiddenSections);
  Object.assign(form, emptyForm(), {
    _id: m._id, name: m.name, category: m.category || '', subcategory: m.subcategory || '',
    poster: m.poster || '', backdrop: m.backdrop || '', description: m.description || '',
    details: m.details || '', year: m.year || '', region: m.region || '',
    type: m.type || '电影', director: m.director || '', cast: m.cast || '',
    rating: m.rating || '', duration: m.duration || '', status: m.status || '',
    links: (m.links || []).length
      ? m.links.map((l) => ({ label: l.label || '分享链接', url: l.url || '' }))
      : [emptyShareLink()],
    playLinks: (m.playLinks || []).length
      ? m.playLinks.map((l) => ({ label: l.label || '在线播放', url: l.url || '' }))
      : [emptyPlayLink()],
    netdiskLinks: (m.netdiskLinks || []).length
      ? m.netdiskLinks.map((l) => ({ label: l.label || '百度网盘', url: l.url || '', code: l.code || '' }))
      : [{ label: '百度网盘', url: '', code: '' }],
    tags: (m.tags || []).join(', '),
    screenshots: [...(m.screenshots || [])],
    usePlayer: m.usePlayer === true,
    enabled: m.enabled !== false,
    useGlobalSections: useGlobal,
    sectionOrder: useGlobal ? [...globalSections.value] : custom,
    customSectionOrder: custom,
    hiddenSections: useGlobal ? [...globalHidden.value] : customHidden,
    customHiddenSections: customHidden,
  });
  globalDirty.value = false;
  modalOpen.value = true;
}
function onSectionModeChange() {
  if (form.useGlobalSections) {
    form.customSectionOrder = normalizeSections(form.sectionOrder);
    form.customHiddenSections = normalizeHiddenSections(form.hiddenSections);
    form.sectionOrder = [...globalSections.value];
    form.hiddenSections = [...globalHidden.value];
  } else {
    form.sectionOrder = normalizeSections(form.customSectionOrder);
    form.hiddenSections = normalizeHiddenSections(form.customHiddenSections);
  }
}

// 解析结果尽量对齐后台已有分类,避免一键解析后落入未维护的分类
function pickExistingCategory(name) {
  const value = String(name || '').trim();
  if (!value) return '';
  if (store.mediaCategories.some((c) => c.name === value)) return value;
  const partial = store.mediaCategories.find((c) => value.includes(c.name) || c.name.includes(value));
  return partial?.name || value;
}
function applyParsedFields(fields) {
  // 一键解析只覆盖解析到的内容:直链只进「播放」模块;
  // 「分享链接」「网盘链接」原样保留,绝不从解析结果里回填,三者相互独立
  const id = form._id;
  const keepLinks = form.links.map((l) => ({ ...l }));
  const keepNetdisk = form.netdiskLinks.map((l) => ({ ...l }));
  const keepOrder = normalizeSections(form.sectionOrder);
  const keepUseGlobal = form.useGlobalSections !== false;
  const keepCustomOrder = normalizeSections(form.customSectionOrder);
  const keepHidden = normalizeHiddenSections(form.hiddenSections);
  const keepCustomHidden = normalizeHiddenSections(form.customHiddenSections);
  const parsed = { ...emptyForm(), ...(fields || {}) };
  parsed.category = pickExistingCategory(parsed.category);
  parsed.tags = Array.isArray(parsed.tags) ? parsed.tags.join(', ') : String(parsed.tags || '');
  const play = Array.isArray(parsed.playLinks) ? parsed.playLinks : [];
  parsed.playLinks = play.length ? play : [emptyPlayLink()];
  parsed.links = keepLinks.length ? keepLinks : [emptyShareLink()];
  parsed.netdiskLinks = keepNetdisk.length ? keepNetdisk : [emptyNetdisk()];
  parsed.screenshots = Array.isArray(parsed.screenshots) ? parsed.screenshots : [];
  parsed.sectionOrder = keepOrder;
  parsed.useGlobalSections = keepUseGlobal;
  parsed.customSectionOrder = keepCustomOrder;
  parsed.hiddenSections = keepHidden;
  parsed.customHiddenSections = keepCustomHidden;
  Object.assign(form, parsed, { _id: id });
}
async function parseVideo() {
  if (parsing.value) return;
  if (!parseUrl.value.trim()) return showToast('请填写视频接口地址');
  parsing.value = true;
  try {
    const result = await api.parseVod(parseUrl.value.trim());
    if (!result?.fields?.name) throw new Error('解析结果不完整');
    applyParsedFields(result.fields);
    showToast(`已解析「${result.fields.name}」并自动填入`);
  } catch (e) {
    showToast(e.message || '解析失败');
  } finally {
    parsing.value = false;
  }
}

function splitTags(text) {
  return [...new Set(String(text || '').split(/[,，、;；\s]+/).map((t) => t.trim().slice(0, 20)).filter(Boolean))].slice(0, 8);
}
async function ensureCategory(name, sub) {
  const catName = String(name || '').trim();
  const subName = String(sub || '').trim();
  if (!catName) return;
  let cat = store.mediaCategories.find((c) => c.name === catName);
  if (!cat) {
    try {
      cat = await api.createMediaCategory({ name: catName });
      store.mediaCategories.push(cat);
    } catch { return; }
  }
  if (!subName) return;
  const exists = store.mediaSubcats.some(
    (s) => String(s.category?._id || s.category) === String(cat._id) && s.name === subName
  );
  if (!exists) {
    try {
      const created = await api.createMediaSubcategory({ name: subName, category: cat._id });
      store.mediaSubcats.push(created);
    } catch { /* 已存在 */ }
  }
}

async function save() {
  if (!form.name.trim()) return showToast('请填写影视名称');
  if (![...form.links, ...form.playLinks, ...form.netdiskLinks].some((l) => l.url.trim())) {
    return showToast('至少填写一个链接(分享 / 播放 / 网盘)');
  }
  const playLinks = form.playLinks
    .map((l) => ({ label: l.label.trim() || '在线播放', url: l.url.trim() }))
    .filter((l) => l.url);
  const netdiskLinks = form.netdiskLinks
    .map((l) => ({ label: l.label.trim() || '网盘下载', url: l.url.trim(), code: (l.code || '').trim() }))
    .filter((l) => l.url);
  // 三类链接严格独立:同一 URL 不再同时保存在分享 / 播放 / 网盘里
  const usedUrls = new Set([...playLinks, ...netdiskLinks].map((l) => l.url));
  const links = form.links
    .map((l) => ({ label: l.label.trim() || '分享链接', url: l.url.trim() }))
    .filter((l) => l.url && !usedUrls.has(l.url));
  const removedDuplicates = links.length < form.links.filter((l) => l.url.trim()).length;
  const useGlobal = form.useGlobalSections !== false;
  const customOrder = normalizeSections(useGlobal ? form.customSectionOrder : form.sectionOrder);
  const customHidden = normalizeHiddenSections(useGlobal ? form.customHiddenSections : form.hiddenSections);
  const payload = {
    name: form.name.trim(), category: form.category, subcategory: form.subcategory,
    poster: form.poster.trim(), backdrop: form.backdrop.trim(),
    description: form.description, details: form.details,
    year: form.year, region: form.region, type: form.type,
    director: form.director, cast: form.cast, rating: form.rating,
    duration: form.duration, status: form.status,
    links, playLinks, netdiskLinks,
    tags: splitTags(form.tags), screenshots: [...form.screenshots],
    usePlayer: form.usePlayer, enabled: form.enabled,
    useGlobalSections: useGlobal,
    sectionOrder: customOrder,
    hiddenSections: customHidden,
  };
  try {
    const saved = form._id
      ? await api.updateMedia(form._id, payload)
      : await api.createMedia(payload);

    if (globalDirty.value) {
      const sections = normalizeSections(globalSections.value);
      const hidden = normalizeHiddenSections(globalHidden.value);
      await api.saveLayout({ key: MEDIA_SECTION_LAYOUT_KEY, sections, hiddenSections: hidden });
      globalSections.value = sections;
      globalHidden.value = hidden;
      globalDirty.value = false;
      store.medias.forEach((m) => {
        if (m.useGlobalSections !== false) {
          m.sectionOrder = [...sections];
          m.hiddenSections = [...hidden];
        }
      });
      list.value.forEach((m) => {
        if (m.useGlobalSections !== false) {
          m.sectionOrder = [...sections];
          m.hiddenSections = [...hidden];
        }
      });
    }

    const effective = {
      ...saved,
      useGlobalSections: saved.useGlobalSections !== false,
      customSectionOrder: normalizeSections(saved.sectionOrder),
      customHiddenSections: normalizeHiddenSections(saved.hiddenSections),
      hiddenSections: saved.useGlobalSections !== false
        ? [...globalHidden.value]
        : normalizeHiddenSections(saved.hiddenSections),
      sectionOrder: saved.useGlobalSections !== false
        ? [...globalSections.value]
        : normalizeSections(saved.sectionOrder),
    };
    if (form._id) {
      const i = list.value.findIndex((m) => m._id === effective._id);
      if (i !== -1) list.value[i] = effective;
    } else {
      list.value.push(effective);
    }
    await ensureCategory(form.category, form.subcategory);
    modalOpen.value = false;
    const modeTip = useGlobal ? '使用全站统一排序' : '当前影视独立排序';
    showToast(removedDuplicates ? `已保存(${modeTip}),并移除与其他模块重复的分享链接` : `已保存(${modeTip})`);
    await refreshStore();
  } catch (e) {
    showToast(e.status === 404 ? '影视接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

async function remove(m) {
  if (!(await confirmRef.value.confirm({
    title: '删除影视分享', message: `确定删除「${m.name}」?该操作不可恢复。`, confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteMedia(m._id);
    list.value = list.value.filter((x) => x._id !== m._id);
    showToast('已删除');
    await refreshStore();
  } catch (e) { showToast(e.message); }
}

async function toggleEnabled(m) {
  try {
    const updated = await api.updateMedia(m._id, { enabled: !m.enabled });
    const i = list.value.findIndex((x) => x._id === m._id);
    if (i !== -1) list.value[i] = updated;
    await refreshStore();
  } catch (e) { showToast(e.message); }
}

/* ===== 拖拽排序(与 APP 列表一致:指针事件 + ⋮⋮ 手柄) ===== */
const draggingId = ref('');
let dragCtx = null; // { id, startX, startY, moved }

function onRowPointerDown(e, m) {
  if (e.button !== 0) return;
  if (dragCtx) resetDrag(); // 上次松手发生在窗口外时的兜底
  if (e.target?.closest?.('button, a, input, select, textarea, [contenteditable="true"]')) return;
  // 触屏只允许从手柄拖,避免与页面滚动冲突;鼠标可按住整行(按钮除外)
  if (e.pointerType !== 'mouse' && !e.target?.closest?.('.drag-handle')) return;
  dragCtx = { id: m._id, startX: e.clientX, startY: e.clientY, moved: false };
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
  // 命中指针下方的影视行后就地换位,松手时统一提交
  const row = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-drag-id]');
  if (!row || row.dataset.dragKind !== 'media') return;
  const overId = row.dataset.dragId;
  if (overId && overId !== ctx.id) moveRow(ctx.id, overId);
}
async function onRowPointerUp() {
  const ctx = dragCtx;
  resetDrag();
  if (ctx?.moved) await saveOrder();
}
function moveRow(id, overId) {
  const dragged = list.value.find((x) => x._id === id);
  const target = list.value.find((x) => x._id === overId);
  if (!dragged || !target || (dragged.category || '') !== (target.category || '')) return; // 跨分类排序不支持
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
    await api.reorderMedias(list.value.map((x, idx) => ({ _id: x._id, order: idx })));
    showToast('顺序已保存');
    await refreshStore();
  } catch (e) {
    showToast(e.message);
    await load();
  }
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
async function uploadImage(file, target) {
  if (!file) return;
  if (!/^image\//i.test(file.type)) return showToast('请选择图片文件');
  if (file.size > 4 * 1024 * 1024) return showToast('图片不能超过 4MB');
  uploading.value = true;
  try {
    const r = await api.uploadScreenshot(await fileToDataUrl(file));
    form[target] = r.url;
    if (target === 'backdrop' && !form.poster) form.poster = r.url;
    showToast('图片已上传');
  } catch (e) { showToast(e.message); } finally { uploading.value = false; }
}
async function onPickShots(e) {
  const files = [...(e.target.files || [])];
  e.target.value = '';
  if (!files.length) return;
  uploading.value = true;
  let ok = 0;
  try {
    for (const f of files) {
      if (!/^image\//i.test(f.type) || f.size > 4 * 1024 * 1024) continue;
      const r = await api.uploadScreenshot(await fileToDataUrl(f));
      form.screenshots.push(r.url);
      ok++;
    }
    if (ok) showToast(`已上传 ${ok} 张剧照`);
  } catch (e) { showToast(e.message); } finally { uploading.value = false; }
}
function removeShot(i) { form.screenshots.splice(i, 1); }
function moveShot(i, step) {
  const j = i + step;
  const arr = form.screenshots;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}
function addLink() { form.links.push(emptyShareLink()); }
function removeLink(i) { form.links.splice(i, 1); if (!form.links.length) addLink(); }
function addPlayLink() { form.playLinks.push(emptyPlayLink()); }
function removePlayLink(i) { form.playLinks.splice(i, 1); if (!form.playLinks.length) addPlayLink(); }
function addNetdisk() { form.netdiskLinks.push(emptyNetdisk()); }
// 当前影视条目的独立网盘加密(新建未保存时弹窗会提示先保存)
const ndTargetOpen = ref(false);
function openNetdiskSettings() { ndTargetOpen.value = true; }
function removeNetdisk(i) { form.netdiskLinks.splice(i, 1); if (!form.netdiskLinks.length) addNetdisk(); }

const preview = computed(() => ({
  _id: form._id || 'pv-media', name: form.name || '影视名称',
  category: form.category, subcategory: form.subcategory,
  poster: form.poster.trim(), backdrop: form.backdrop.trim(),
  description: form.description, type: form.type, year: form.year, region: form.region,
  rating: form.rating, status: form.status, tags: splitTags(form.tags), clicks: 0,
}));
const previewDetails = computed(() => (String(form.details || '').trim() ? marked.parse(form.details) : ''));

// 详情页模块顺序:预览卡片拖拽排序,顺序随影视一起保存
const orderedSections = computed(() => normalizeSections(form.sectionOrder));
const dragKey = ref('');
const dragOverKey = ref('');
const dragScope = ref(''); // form:编辑弹窗内拖动;global:全站排序弹窗内拖动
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
  const isGlobalModal = scope === 'global';
  // 编辑弹窗里的拖动始终只改当前条目;全站顺序请在列表上的全站排序弹窗里改
  const source = isGlobalModal ? globalSections.value : orderedSections.value;
  const arr = normalizeSections(source).filter((k) => k !== from);
  const target = arr.indexOf(key);
  if (target < 0) return;
  arr.splice(target, 0, from);
  if (isGlobalModal) {
    globalSections.value = arr;
    globalDirty.value = true;
    return;
  }
  form.sectionOrder = arr;
  form.customSectionOrder = [...arr];
  form.customHiddenSections = normalizeHiddenSections(form.hiddenSections);
  // 顺序或隐藏项与全站设置不一致时,自动切换为当前影视的独立排序
  if (!sameSectionOrder(arr, normalizeSections(globalSections.value))
    || !sameHiddenSections(form.hiddenSections, globalHidden.value)) {
    form.useGlobalSections = false;
  }
}
function onSectionDragEnd() {
  dragKey.value = '';
  dragOverKey.value = '';
  dragScope.value = '';
}
// 编辑弹窗:切换当前影视的模块显示/隐藏
function toggleSectionHidden(key) {
  const arr = normalizeHiddenSections(form.hiddenSections);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  form.hiddenSections = arr;
  form.customHiddenSections = [...arr];
  if (!sameHiddenSections(arr, globalHidden.value)) form.useGlobalSections = false;
}
// 全站排序弹窗:切换所有影视的模块显示/隐藏
function toggleGlobalSectionHidden(key) {
  const arr = normalizeHiddenSections(globalHidden.value);
  const i = arr.indexOf(key);
  if (i >= 0) arr.splice(i, 1); else arr.push(key);
  globalHidden.value = arr;
  globalDirty.value = true;
}

onMounted(load);
defineExpose({ load });
</script>

<template>
  <div class="media-admin">
    <div class="media-toolbar">
      <div class="pane-head bar-head">
        <input v-model="keyword" class="input media-search" type="search"
          aria-label="搜索影视" placeholder="搜索名称 / 导演 / 主演 / 标签 / 简介" />
        <span class="hint bar-hint" title="按一级分类分组显示;同一分类内可拖拽 ⋮⋮ 调整顺序,详情页同步更新">按分类分组显示;同一分类内可拖拽 ⋮⋮ 排序</span>
        <button class="btn" @click="openGlobalModal">🧩 全站详情页排序</button>
        <button class="btn bar-add" @click="load">↻ 刷新</button>
        <button class="btn primary" @click="openAdd">＋ 添加影视</button>
      </div>
      <div class="filter-row">
        <span class="filter-label">筛选</span>
        <SelectMenu v-model="filter" class="cat-select" :options="filterOptions" placeholder="全部分类" />
        <SelectMenu v-model="filterType" :options="typeFilterOptions" placeholder="全部类型" />
        <SelectMenu v-model="filterStatus" :options="statusFilterOptions" placeholder="全部状态" />
        <SelectMenu v-model="filterEnabled" :options="enabledFilterOptions" placeholder="全部上下架" />
        <button v-if="hasFilters" class="btn small" @click="resetFilters">清除筛选</button>
        <span class="hint filter-count">显示 {{ filtered.length }} / {{ list.length }} 条</span>
      </div>
    </div>
    <div class="pane-body">
      <template v-for="group in grouped" :key="group.key">
        <div class="group-title">
          <span>{{ group.emoji }} {{ group.name }}</span>
          <span class="gc">{{ group.items.length }}</span>
        </div>
        <div class="list">
          <div v-for="m in group.items" :key="m._id" class="item media-row"
            data-drag-kind="media" :data-drag-id="m._id"
            :class="{ dragging: draggingId === m._id }"
            @pointerdown="onRowPointerDown($event, m)"
          >
            <span class="drag-handle" title="拖拽排序(同分类内)">⋮⋮</span>
            <span class="mini-thumb">
              <img v-if="m.poster || m.backdrop" :src="m.poster || m.backdrop" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <span v-else class="fb">🎬</span>
            </span>
            <div class="meta">
              <b>{{ m.name }}</b>
              <span v-if="m.subcategory" class="sub-badge">{{ m.subcategory }}</span>
              <span class="url">
                {{ m.type || '影视' }}<template v-if="m.year"> · {{ m.year }}</template>
                · 分享 {{ (m.links || []).length }} / 播放 {{ (m.playLinks || []).length }} /
                网盘 {{ (m.netdiskLinks || []).length }}<template v-if="m.usePlayer"> · ▶ 页内播放</template>
                · {{ (m.screenshots || []).length }} 张剧照
              </span>
            </div>
            <button class="btn small" :class="{ 'toggle-on': m.enabled, 'toggle-off': !m.enabled }" @click="toggleEnabled(m)">
              {{ m.enabled ? '已上线' : '已停用' }}
            </button>
            <div class="ops">
              <button class="btn small" @click="openEdit(m)">编辑</button>
              <button class="btn small danger" @click="remove(m)">删除</button>
            </div>
          </div>
          <div v-if="!group.items.length" class="empty">该分类下暂无影视</div>
        </div>
      </template>
      <div v-if="err" class="empty">无法加载影视数据:{{ err }}<br /><span class="hint">如果是刚更新代码,请重启 Node 服务后再试</span></div>
      <div v-else-if="!grouped.length" class="empty">
        {{ hasFilters ? '没有匹配的影视分享,试试调整关键词或筛选条件' : '还没有影视分享,点击右上角按钮添加' }}
      </div>
    </div>

    <ConfirmDialog ref="confirmRef" />

    <!-- 影视表单:左侧填写 + 右侧实时预览 -->
    <div v-if="modalOpen" class="overlay">
      <div class="modal media-modal">
        <div class="media-form">
          <h3>{{ form._id ? '编辑影视分享' : '添加影视分享' }}</h3>

          <div class="field parse-field">
            <label>一键解析视频接口(改 ids 可解析其他影片)</label>
            <div class="row parse-row">
              <input v-model="parseUrl" class="input" placeholder="https://www.hongniuzy2.com/api.php/provide/vod/?ac=detail&ids=201345" />
              <button class="btn small" :disabled="parsing || !parseUrl.trim()" @click="parseVideo">
                {{ parsing ? '解析中…' : '一键解析' }}
              </button>
            </div>
            <p class="hint">自动填入名称、关键字、分类、简介、海报与播放链接;分享 / 网盘链接请单独填写</p>
          </div>

          <div class="field"><label>名称</label><input v-model="form.name" class="input" maxlength="80" placeholder="影视名称" /></div>

          <div class="row">
            <div class="field" style="flex: 1; min-width: 0">
              <label>分类</label>
              <SelectMenu v-model="form.category" :options="catOptions" placeholder="选择影视分类" />
            </div>
            <div class="field" style="flex: 1; min-width: 0">
              <label>二级分类</label>
              <SelectMenu v-model="form.subcategory" :options="subOptions" :placeholder="form.category ? '选择二级分类' : '请先选择分类'" />
            </div>
          </div>
          <p class="hint" style="margin: -6px 0 2px">分类在「分类 → 影视分类」里增删改;重命名会同步已有影视</p>

          <div class="row">
            <div class="field" style="flex: 1; min-width: 0">
              <label>类型</label><SelectMenu v-model="form.type" :options="TYPE_OPTIONS" />
            </div>
            <div class="field" style="flex: 1; min-width: 0"><label>年份</label><input v-model="form.year" class="input" maxlength="20" placeholder="2026" /></div>
            <div class="field" style="flex: 1; min-width: 0"><label>地区</label><input v-model="form.region" class="input" maxlength="30" placeholder="中国" /></div>
          </div>
          <div class="row">
            <div class="field" style="flex: 1; min-width: 0"><label>评分</label><input v-model="form.rating" class="input" maxlength="10" placeholder="8.9" /></div>
            <div class="field" style="flex: 1; min-width: 0"><label>片长 / 集数</label><input v-model="form.duration" class="input" maxlength="30" placeholder="120 分钟 / 24 集" /></div>
            <div class="field" style="flex: 1; min-width: 0"><label>状态</label><SelectMenu v-model="form.status" :options="STATUS_OPTIONS" /></div>
          </div>
          <div class="row">
            <div class="field" style="flex: 1; min-width: 0"><label>导演</label><input v-model="form.director" class="input" maxlength="120" placeholder="导演姓名" /></div>
            <div class="field" style="flex: 2; min-width: 0"><label>主演</label><input v-model="form.cast" class="input" maxlength="300" placeholder="演员 A / 演员 B" /></div>
          </div>

          <div class="field">
            <label>海报 URL(竖版,留空用名称首字)</label>
            <div class="row icon-row">
              <span class="icon-preview poster-preview"><img v-if="form.poster" :src="form.poster" alt="" referrerpolicy="no-referrer" /><span v-else class="ph">🎬</span></span>
              <input v-model="form.poster" class="input" placeholder="https://…/poster.jpg" />
              <label class="btn small" :class="{ disabled: uploading }">上传<input type="file" accept="image/*" hidden :disabled="uploading" @change="uploadImage($event.target.files?.[0], 'poster')" /></label>
            </div>
          </div>
          <div class="field">
            <label>封面 URL(横版,首页卡片优先显示)</label>
            <div class="row icon-row">
              <span class="icon-preview"><img v-if="form.backdrop" :src="form.backdrop" alt="" referrerpolicy="no-referrer" /><span v-else class="ph">🖼</span></span>
              <input v-model="form.backdrop" class="input" placeholder="https://…/backdrop.jpg" />
              <label class="btn small" :class="{ disabled: uploading }">上传<input type="file" accept="image/*" hidden :disabled="uploading" @change="uploadImage($event.target.files?.[0], 'backdrop')" /></label>
            </div>
          </div>

          <div class="field"><label>简介</label><textarea v-model="form.description" class="input" maxlength="500" placeholder="一句话介绍这部影视"></textarea></div>
          <div class="field">
            <div class="label-row">
              <label>详情介绍(Markdown,可选)</label>
              <button type="button" class="btn small md-open-btn" @click="openMdEditor">✎ 编辑器</button>
            </div>
            <textarea v-model="form.details" class="input" rows="5" maxlength="10000"
              placeholder="支持 Markdown:## 标题、- 列表、> 引用、**粗体**"
              @dblclick="openMdEditor" />
            <p class="hint" style="margin: 6px 0 0">详情页「影视详情」区块会渲染这块内容;双击输入框也可打开编辑器</p>
          </div>

          <div class="field link-module">
            <div class="label-row">
              <label>① 分享链接</label>
              <button type="button" class="btn small" @click="addLink">＋ 添加链接</button>
            </div>
            <p class="hint">普通网页 / 资源页链接,点击在新窗口打开;与播放、网盘链接相互独立</p>
            <div v-for="(l, i) in form.links" :key="'s' + i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="分享链接 / 更多资源" />
              <input v-model="l.url" class="input" placeholder="https://… / magnet:…" />
              <button type="button" class="btn small danger" title="移除" @click="removeLink(i)">✕</button>
            </div>
          </div>

          <div class="field link-module">
            <div class="label-row">
              <label>② 直接当前页面播放</label>
              <button type="button" class="btn small" @click="addPlayLink">＋ 添加播放链接</button>
            </div>
            <p class="hint">仅这里的 m3u8 / mp4 直链会进入内置播放器;分享链接不会被当作播放源</p>
            <div v-for="(l, i) in form.playLinks" :key="'p' + i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="第01集 / 线路一" />
              <input v-model="l.url" class="input" placeholder="https://…/index.m3u8" />
              <button type="button" class="btn small danger" title="移除" @click="removePlayLink(i)">✕</button>
            </div>
            <label class="player-option">
              <input type="checkbox" v-model="form.usePlayer" />
              <span><b>一直直接当前页面播放</b><small>开启后仅使用上方播放链接;分享 / 网盘链接仍在下方独立展示</small></span>
            </label>
          </div>

          <div class="field link-module">
            <div class="label-row">
              <label>③ 网盘链接</label>
              <span class="nd-field-actions">
                <button type="button" class="btn small" title="为本条影视单独设置网盘访问密码" @click="openNetdiskSettings">🔒 加密设置</button>
                <button type="button" class="btn small" @click="addNetdisk">＋ 添加网盘</button>
              </span>
            </div>
            <p class="hint">百度网盘 / 夸克 / 阿里云盘等,独立展示并可带提取码</p>
            <div v-for="(l, i) in form.netdiskLinks" :key="'n' + i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="百度网盘 / 夸克网盘" />
              <input v-model="l.url" class="input" placeholder="https://pan.baidu.com/s/…" />
              <input v-model="l.code" class="input code-input" maxlength="20" placeholder="提取码" />
              <button type="button" class="btn small danger" title="移除" @click="removeNetdisk(i)">✕</button>
            </div>
          </div>

          <div class="field"><label>标签(回车添加,最多 8 个)</label><TagInput v-model="form.tags" placeholder="如: 科幻 / 治愈" /></div>

          <div class="field">
            <label>剧照(可多张,详情页轮播查看)</label>
            <div class="shot-grid">
              <div v-for="(s, i) in form.screenshots" :key="s + i" class="shot-thumb">
                <img :src="s" alt="" referrerpolicy="no-referrer" />
                <div class="shot-ops">
                  <button class="mini" title="前移" :disabled="i === 0" @click="moveShot(i, -1)">←</button>
                  <button class="mini" title="后移" :disabled="i === form.screenshots.length - 1" @click="moveShot(i, 1)">→</button>
                  <button class="mini danger" title="移除" @click="removeShot(i)">✕</button>
                </div>
              </div>
              <label class="shot-add" :class="{ disabled: uploading }">
                <span v-if="uploading">上传中…</span><span v-else>＋<br />上传剧照</span>
                <input type="file" accept="image/*" multiple hidden :disabled="uploading" @change="onPickShots" />
              </label>
            </div>
          </div>

          <label class="ad-enabled"><input type="checkbox" v-model="form.enabled" /> 在首页影视区块中展示</label>
          <div class="actions">
            <button class="btn" @click="modalOpen = false">取消</button>
            <button class="btn primary" :disabled="!form.name.trim()" @click="save">保存</button>
          </div>
        </div>

        <div class="media-preview">
          <div class="pv-label">实时预览</div>
          <div class="pv-stage">
            <div class="pv-cap">首页卡片</div>
            <div class="pv-card-box"><MediaCard :media="preview" /></div>
            <div class="pv-cap order-cap">详情页模块顺序 · 拖动卡片调整位置</div>
            <label class="nv-check section-mode">
              <input type="checkbox" v-model="form.useGlobalSections" @change="onSectionModeChange" />
              使用全站统一排序（所有影视详情页）
            </label>
            <p class="section-mode-hint">
              {{ form.useGlobalSections
              ? '当前使用全站统一顺序；在下方拖动或点 👁 隐藏模块，会改为该影视的独立设置并自动取消此勾选。'
              : '当前使用独立顺序；拖动或点 👁 只影响这一部影视，其他影视仍使用全站统一设置。' }}
            </p>
            <div class="section-sort-list">
              <div v-for="key in orderedSections" :key="key" class="section-card"
                :class="{ dragging: dragScope === 'form' && dragKey === key, 'drag-over': dragScope === 'form' && dragOverKey === key && dragKey !== key, 'is-hidden': form.hiddenSections.includes(key) }"
                draggable="true"
                @dragstart="onSectionDragStart($event, key, 'form')" @dragover="onSectionDragOver($event, key, 'form')"
                @drop="onSectionDrop($event, key, 'form')" @dragend="onSectionDragEnd">
                <div class="section-head">
                  <span class="sort-handle" title="拖动排序">⠿</span>
                  <b>{{ sectionLabel(key) }}</b>
                  <button class="sec-eye" :title="form.hiddenSections.includes(key) ? '点击显示该模块' : '点击隐藏该模块'"
                    @click.stop="toggleSectionHidden(key)">
                    {{ form.hiddenSections.includes(key) ? '🙈' : '👁' }}
                  </button>
                  <span class="section-index">{{ orderedSections.indexOf(key) + 1 }}</span>
                </div>
                <div class="section-body">
                  <template v-if="key === 'hero'">
                    <div class="pv-hero">
                      <span class="pv-poster">
                        <img v-if="preview.poster" :src="preview.poster" alt="" referrerpolicy="no-referrer" />
                        <span v-else class="pv-fb">🎬</span>
                      </span>
                      <div class="pv-info">
                        <b>{{ preview.name }}</b>
                        <i>{{ preview.description || '暂无简介' }}</i>
                        <div class="pv-meta">
                          <span class="pv-chip accent">{{ preview.type }}</span>
                          <span v-if="preview.category" class="pv-chip">{{ preview.subcategory || preview.category }}</span>
                          <span v-if="preview.year" class="pv-chip">{{ preview.year }}</span>
                          <span v-if="preview.rating" class="pv-chip">⭐ {{ preview.rating }}</span>
                          <span v-for="t in preview.tags" :key="t" class="pv-chip">{{ t }}</span>
                        </div>
                      </div>
                    </div>
                  </template>
                  <template v-else-if="key === 'player'">
                    <div class="pv-player-tag" :class="{ off: !form.usePlayer }">
                      {{ form.usePlayer ? '▶ 内置播放器' : '未开启内置播放器' }}
                    </div>
                  </template>
                  <template v-else-if="key === 'share' || key === 'play' || key === 'netdisk'">
                    <div class="pv-link-tags">
                      <span class="pv-chip">{{ key === 'share' ? '🔗' : (key === 'play' ? '▶' : '📦') }}
                        {{ sectionLabel(key) }} {{ (key === 'share' ? form.links : key === 'play' ? form.playLinks : form.netdiskLinks).filter((l) => l.url.trim()).length }} 个</span>
                    </div>
                  </template>
                  <template v-else-if="key === 'details'">
                    <div v-if="previewDetails" class="pv-md md-doc" v-html="previewDetails"></div>
                    <div v-else class="pv-empty">暂无详情内容</div>
                  </template>
                  <template v-else-if="key === 'shots'">
                    <div v-if="form.screenshots.length" class="pv-shot">
                      <img :src="form.screenshots[0]" alt="剧照" referrerpolicy="no-referrer" />
                    </div>
                    <div v-else class="pv-empty">暂无剧照</div>
                  </template>
                  <template v-else-if="key === 'actions'">
                    <div class="pv-link-tags">
                      <span class="pv-chip">▶ 播放 / 查看资源</span>
                      <span class="pv-chip">🤍 点赞</span>
                      <span class="pv-chip">📋 复制链接</span>
                    </div>
                  </template>
                  <template v-else>
                    <div class="pv-empty">{{ sectionLabel(key) }}模块</div>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 全站统一影视详情页排序 -->
  <div v-if="globalModalOpen" class="overlay">
    <div class="modal global-section-modal">
      <h3>全站影视详情页统一排序</h3>
      <p class="hint">
        拖动卡片决定所有影视详情页的模块顺序，点 👁 可隐藏/显示模块。需要单独设置的影视，可在「编辑影视」里关闭「使用全站统一排序」。
      </p>
      <div class="section-sort-list">
        <div v-for="key in globalSections" :key="key" class="section-card global-section-card"
          :class="{ dragging: dragScope === 'global' && dragKey === key, 'drag-over': dragScope === 'global' && dragOverKey === key && dragKey !== key, 'is-hidden': globalHidden.includes(key) }"
          draggable="true"
          @dragstart="onSectionDragStart($event, key, 'global')" @dragover="onSectionDragOver($event, key, 'global')"
          @drop="onSectionDrop($event, key, 'global')" @dragend="onSectionDragEnd">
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
          {{ globalSaving ? '保存中…' : '保存全站影视排序' }}
        </button>
      </div>
    </div>
  </div>

  <!-- 悬浮 Markdown 编辑器(影视详情介绍):左编辑、右预览,Teleport 到 body 避免嵌套弹窗定位问题 -->
  <Teleport to="body">
    <div v-if="mdModalOpen" class="overlay md-overlay">
      <div class="md-editor-modal">
        <header class="md-editor-head">
          <b>编辑影视详情介绍</b>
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

  <!-- 本条目独立网盘加密 -->
  <NetdiskPasswordModal v-if="ndTargetOpen" type="media" :id="form._id" :title="form.name"
    @close="ndTargetOpen = false" @saved="ndTargetOpen = false" />
</template>

<style scoped>
.media-admin { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.hint { font-size: 12.5px; color: var(--text-soft); }
.media-toolbar { flex: none; }
.bar-head { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px; }
.bar-hint { flex: 1; min-width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-add { flex: none; margin-left: auto; }
.media-search { flex: 0 0 260px; width: 260px; }
.filter-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.filter-label { flex: none; font-size: 12.5px; color: var(--text-soft); }
.filter-row :deep(.sm) { flex: 0 0 132px; width: 132px; }
.filter-row :deep(.cat-select) { flex-basis: 190px; width: 190px; }
.filter-count { flex: none; margin-left: auto; font-size: 12px; }
.pane-body { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding-right: 4px; }
.list { display: flex; flex-direction: column; gap: 6px; }
.item {
  display: flex; align-items: center; gap: 10px; padding: 8px 12px;
  border: 1px solid var(--border); border-radius: 12px; transition: border-color 0.15s;
  user-select: none;
}
.item:hover { border-color: var(--accent-soft); }
.item.dragging { opacity: 0.45; border-color: var(--accent); }
.drag-handle {
  flex: none; cursor: grab; color: var(--text-soft);
  font-size: 15px; letter-spacing: -2px; user-select: none;
  padding: 0 1px; touch-action: none;
}
.drag-handle:active { cursor: grabbing; }
.meta { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.meta b { font-size: 14px; flex: none; }
.url { font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.app-cat { font-style: normal; color: var(--accent); }
/* 分类分组标题(与网站/APP 列表一致) */
.group-title {
  display: flex; align-items: center; gap: 8px;
  font-size: 14px; font-weight: 700; color: var(--text);
  margin: 16px 0 8px; padding-bottom: 6px;
  border-bottom: 1px dashed var(--border);
}
.group-title:first-of-type { margin-top: 4px; }
.gc { font-size: 11.5px; font-weight: 500; color: var(--text-soft); background: var(--bg-soft); border-radius: 8px; padding: 1px 8px; }
.sub-badge { flex: none; font-size: 10.5px; color: var(--text-soft); background: var(--bg-soft); border: 1px solid var(--border); border-radius: 5px; padding: 1px 6px; }
.ops { display: flex; gap: 6px; flex: none; }
.toggle-on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
.toggle-off { color: var(--text-soft); }
.empty {
  padding: 26px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 12px;
}
.mini-thumb {
  flex: none; width: 34px; height: 42px; border-radius: 6px; overflow: hidden;
  background: var(--accent-soft); display: flex; align-items: center; justify-content: center; font-size: 17px;
}
.mini-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }

.row { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
.parse-row { gap: 8px; }
.parse-row .input { flex: 1; min-width: 0; }
.parse-row .btn { flex: none; }
.parse-field .hint { margin: -8px 0 0; }
.icon-row .input { flex: 1; min-width: 0; }
.icon-preview {
  position: relative; flex: none; width: 40px; height: 40px; border-radius: 10px;
  background: var(--accent-soft); overflow: hidden; display: flex; align-items: center; justify-content: center;
}
.icon-preview img { width: 24px; height: 24px; object-fit: contain; }
.icon-preview .ph { font-size: 16px; opacity: 0.6; }
.label-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
.label-row label { margin-bottom: 0; }
.nd-field-actions { display: inline-flex; align-items: center; gap: 6px; }
.link-row { gap: 6px; margin-bottom: 6px; }
.label-input { flex: 0 0 130px; }
.code-input { flex: 0 0 78px; }
.link-module { padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg-soft); }
.link-module .hint { margin: -2px 0 8px; font-size: 11.5px; }
.link-module .label-row { margin-bottom: 2px; }
.pv-link-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.player-option {
  display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; padding: 9px 11px;
  border: 1px solid var(--border); border-radius: 10px; background: var(--bg-soft); cursor: pointer;
}
.player-option input { margin-top: 2px; accent-color: var(--accent); }
.player-option span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.player-option b { font-size: 12.5px; }
.player-option small { font-size: 11.5px; color: var(--text-soft); line-height: 1.5; }
.pv-player-tag {
  padding: 8px 10px; border-radius: 9px; background: var(--accent-soft); color: var(--accent);
  font-size: 12px; font-weight: 600;
}
.poster-preview { width: 42px; height: 56px; }
.poster-preview img { width: 100%; height: 100%; object-fit: cover; }

.shot-grid { display: flex; flex-wrap: wrap; gap: 8px; }
.shot-thumb { position: relative; width: 108px; height: 68px; border-radius: 10px; overflow: hidden; border: 1px solid var(--border); background: var(--bg-soft); }
.shot-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.shot-ops { position: absolute; left: 0; right: 0; bottom: 0; display: flex; gap: 3px; padding: 3px; background: rgba(2, 6, 23, 0.6); }
.shot-ops .mini { flex: 1; border: none; border-radius: 5px; padding: 2px 0; font-size: 10.5px; color: #fff; background: rgba(255, 255, 255, 0.18); cursor: pointer; }
.shot-ops .mini.danger { background: rgba(239, 68, 68, 0.78); }
.shot-ops .mini:disabled { opacity: 0.35; cursor: not-allowed; }
.shot-add {
  width: 108px; height: 68px; flex: none; display: flex; align-items: center; justify-content: center;
  text-align: center; font-size: 12px; line-height: 1.4; color: var(--text-soft); cursor: pointer;
  border: 1px dashed var(--border); border-radius: 10px; transition: all 0.15s;
}
.shot-add:hover { border-color: var(--accent); color: var(--accent); }
.shot-add.disabled { opacity: 0.6; pointer-events: none; }

.media-modal {
  display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 20px;
  width: 100%; max-width: min(1040px, 94vw); height: min(86vh, 820px);
  overflow: hidden; align-items: stretch;
}
.media-form { min-width: 0; height: 100%; overflow: auto; padding-right: 6px; }
.media-form .actions { position: sticky; bottom: 0; z-index: 1; margin-top: 18px; padding: 10px 0 2px; background: var(--panel-solid); }
.media-preview { display: flex; flex-direction: column; gap: 10px; height: 100%; overflow: auto; padding-right: 2px; }
.pv-label { font-size: 13px; font-weight: 700; color: var(--text-soft); }
.pv-stage { border: 1px dashed var(--border); border-radius: 14px; background: var(--bg-soft); padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.pv-cap { font-size: 11.5px; color: var(--text-soft); }
.order-cap { font-weight: 600; color: var(--accent); }
.section-mode { display: flex; align-items: center; gap: 6px; margin: 2px 0; font-size: 12px; cursor: pointer; }
.section-mode-hint { margin: 0 0 8px; font-size: 11px; line-height: 1.55; color: var(--text-soft); }
.global-section-modal { width: min(460px, 100%); }
.global-section-card .section-head { padding: 10px 12px; }
.section-sort-list { display: flex; flex-direction: column; gap: 8px; }
.section-card {
  border: 1px solid var(--border); border-radius: 12px; background: var(--panel-solid);
  overflow: hidden; cursor: grab; transition: border-color 0.18s, box-shadow 0.18s, opacity 0.18s, transform 0.18s;
}
.section-card:active { cursor: grabbing; }
.section-card:hover { border-color: var(--accent); box-shadow: var(--shadow-hover); }
.section-card.dragging { opacity: 0.45; transform: scale(0.99); }
.section-card.drag-over { border-color: var(--accent); border-style: dashed; background: var(--accent-soft); }
.section-head { display: flex; align-items: center; gap: 6px; padding: 7px 9px; background: var(--accent-soft); }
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
.section-body { padding: 8px; }
.section-body .pv-md { max-height: 160px; }
.section-body .pv-player-tag.off { color: var(--text-soft); background: var(--bg-soft); }
.pv-empty { padding: 10px; border-radius: 9px; background: var(--bg-soft); color: var(--text-soft); font-size: 11.5px; }
.pv-card-box { display: flex; justify-content: center; }
.pv-card-box :deep(.media-card) { pointer-events: none; width: 100%; cursor: default; }
.pv-card-box :deep(.media-card:hover) { transform: none; box-shadow: none; border-color: var(--border); }
.pv-hero { display: flex; gap: 10px; align-items: center; padding: 10px; border-radius: 12px; background: var(--card); border: 1px solid var(--border); }
.pv-poster { width: 62px; height: 88px; border-radius: 8px; overflow: hidden; background: var(--accent-soft); display: flex; align-items: center; justify-content: center; flex: none; }
.pv-poster img { width: 100%; height: 100%; object-fit: cover; }
.pv-fb { font-size: 26px; }
.pv-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.pv-info b { font-size: 13.5px; }
.pv-info i { font-style: normal; font-size: 11.5px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pv-meta { display: flex; flex-wrap: wrap; gap: 5px; }
.pv-chip { font-size: 10.5px; padding: 2px 7px; border-radius: 7px; background: var(--bg-soft); color: var(--text-soft); white-space: nowrap; }
.pv-chip.accent { background: var(--accent-soft); color: var(--accent); }
.pv-md { font-size: 12.5px; padding: 10px 12px; border-radius: 12px; background: var(--card); border: 1px solid var(--border); max-height: 240px; overflow: auto; }
.md-doc { line-height: 1.75; color: var(--text); }
.md-doc :deep(h2) { font-size: 1.15em; margin: 12px 0 6px; color: var(--accent); }
.md-doc :deep(h3) { font-size: 1.05em; margin: 10px 0 5px; color: var(--accent); }
.md-doc :deep(p) { margin: 6px 0; }
.md-doc :deep(ul) { margin: 6px 0; padding-left: 20px; }
.md-doc :deep(li) { margin: 3px 0; }
.md-doc :deep(blockquote) { margin: 8px 0; padding: 6px 10px; border-left: 3px solid var(--accent); background: var(--accent-soft); }
.md-doc :deep(code) { padding: 1px 5px; border-radius: 5px; background: var(--bg-soft); color: var(--accent); }
.md-doc :deep(a) { color: var(--accent); text-decoration: underline; }
.md-open-btn { flex: none; font-size: 12px; padding: 3px 10px; }
/* 悬浮 Markdown 编辑器(影视) */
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
.pv-shot { border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
.pv-shot img { width: 100%; display: block; aspect-ratio: 16 / 9; object-fit: cover; }
.ad-enabled { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text); margin: 2px 0 8px; cursor: pointer; }

@media (max-width: 900px) {
  .media-modal { grid-template-columns: 1fr; overflow: auto; }
  .media-form, .media-preview { height: auto; overflow: visible; }
}
@media (max-width: 900px) {
  .media-search { flex: 1 1 220px; width: auto; }
  .filter-row :deep(.sm) { flex: 1 1 120px; }
  .filter-row :deep(.cat-select) { flex-basis: 170px; }
  .filter-count { margin-left: 0; }
}
@media (max-width: 760px) {
  .bar-hint { display: none; }
  .media-search { flex: 1 1 100%; }
  .filter-row :deep(.sm), .filter-row :deep(.cat-select) { flex: 1 1 calc(50% - 4px); width: auto; }
  .filter-count { width: 100%; }
}
@media (max-width: 720px) {
  .label-input { flex: 0 0 100px; }
  .code-input { flex: 0 0 64px; }
  .meta { flex-direction: column; align-items: flex-start; gap: 2px; }
  .url { max-width: 100%; }
}
</style>
