<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { store, showToast } from '../../store.js';
import { api } from '../../api.js';
import { marked } from 'marked';
import SelectMenu from '../common/SelectMenu.vue';
import TagInput from '../common/TagInput.vue';
import ConfirmDialog from '../common/ConfirmDialog.vue';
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

const emptyForm = () => ({
  _id: '', name: '', category: '', subcategory: '', poster: '', backdrop: '',
  description: '', details: '', year: '', region: '', type: '电影',
  director: '', cast: '', rating: '', duration: '', status: '已完结',
  links: [{ label: '在线播放', url: '' }], tags: '', screenshots: [], enabled: true,
});
const form = reactive(emptyForm());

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
    ].join(' ').toLowerCase();
    if (!hay.includes(searchText.value)) return false;
  }
  return true;
}));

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

function openAdd() {
  Object.assign(form, emptyForm());
  form.category = filterCat.value || store.mediaCategories[0]?.name || '';
  form.subcategory = filterSub.value || '';
  modalOpen.value = true;
}
function openEdit(m) {
  Object.assign(form, emptyForm(), {
    _id: m._id, name: m.name, category: m.category || '', subcategory: m.subcategory || '',
    poster: m.poster || '', backdrop: m.backdrop || '', description: m.description || '',
    details: m.details || '', year: m.year || '', region: m.region || '',
    type: m.type || '电影', director: m.director || '', cast: m.cast || '',
    rating: m.rating || '', duration: m.duration || '', status: m.status || '',
    links: (m.links || []).length
      ? m.links.map((l) => ({ label: l.label || '在线播放', url: l.url || '' }))
      : [{ label: '在线播放', url: '' }],
    tags: (m.tags || []).join(', '),
    screenshots: [...(m.screenshots || [])],
    enabled: m.enabled !== false,
  });
  modalOpen.value = true;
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
  if (!form.links.some((l) => l.url.trim())) return showToast('至少填写一个分享链接');
  const payload = {
    name: form.name.trim(), category: form.category, subcategory: form.subcategory,
    poster: form.poster.trim(), backdrop: form.backdrop.trim(),
    description: form.description, details: form.details,
    year: form.year, region: form.region, type: form.type,
    director: form.director, cast: form.cast, rating: form.rating,
    duration: form.duration, status: form.status,
    links: form.links.map((l) => ({ label: l.label.trim() || '在线播放', url: l.url.trim() })).filter((l) => l.url),
    tags: splitTags(form.tags), screenshots: [...form.screenshots], enabled: form.enabled,
  };
  try {
    if (form._id) {
      const updated = await api.updateMedia(form._id, payload);
      const i = list.value.findIndex((m) => m._id === updated._id);
      if (i !== -1) list.value[i] = updated;
    } else {
      const created = await api.createMedia(payload);
      list.value.push(created);
    }
    await ensureCategory(form.category, form.subcategory);
    modalOpen.value = false;
    showToast('已保存');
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

// 用上/下按钮调整首页顺序(后端 /api/media/reorder)
async function move(m, step) {
  // 只交换当前筛选结果中相邻的两项,避免被隐藏的条目"插队"
  const visible = filtered.value;
  const vi = visible.findIndex((x) => x._id === m._id);
  const target = visible[vi + step];
  if (vi < 0 || !target) return;
  const arr = [...list.value];
  const i = arr.findIndex((x) => x._id === m._id);
  const j = arr.findIndex((x) => x._id === target._id);
  if (i < 0 || j < 0) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  arr.forEach((x, idx) => (x.order = idx));
  list.value = arr;
  try {
    await api.reorderMedias(arr.map((x, idx) => ({ _id: x._id, order: idx })));
    await refreshStore();
  } catch (e) { showToast(e.message); await load(); }
}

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
function addLink() { form.links.push({ label: '网盘下载', url: '' }); }
function removeLink(i) { form.links.splice(i, 1); if (!form.links.length) addLink(); }

const preview = computed(() => ({
  _id: form._id || 'pv-media', name: form.name || '影视名称',
  category: form.category, subcategory: form.subcategory,
  poster: form.poster.trim(), backdrop: form.backdrop.trim(),
  description: form.description, type: form.type, year: form.year, region: form.region,
  rating: form.rating, status: form.status, tags: splitTags(form.tags), clicks: 0,
}));
const previewDetails = computed(() => (String(form.details || '').trim() ? marked.parse(form.details) : ''));

onMounted(load);
defineExpose({ load });
</script>

<template>
  <div class="media-admin">
    <div class="media-toolbar">
      <div class="pane-head bar-head">
        <input v-model="keyword" class="input media-search" type="search"
          aria-label="搜索影视" placeholder="搜索名称 / 导演 / 主演 / 标签 / 简介" />
        <span class="hint bar-hint">分类在「分类 → 影视分类」里维护;支持海报、剧照与多分享链接</span>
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
      <div class="list">
        <div v-for="(m, i) in filtered" :key="m._id" class="item media-row">
          <span class="mini-thumb">
            <img v-if="m.poster || m.backdrop" :src="m.poster || m.backdrop" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="fb">🎬</span>
          </span>
          <div class="meta">
            <b>{{ m.name }}</b>
            <span class="url">
              <em class="app-cat">{{ m.subcategory || m.category || '未分类' }}</em>
              · {{ m.type || '影视' }}<template v-if="m.year"> · {{ m.year }}</template>
              · {{ (m.links || []).length }} 个链接 · {{ (m.screenshots || []).length }} 张剧照
            </span>
          </div>
          <div class="order-ops">
            <button class="btn small" title="上移" :disabled="i === 0" @click="move(m, -1)">↑</button>
            <button class="btn small" title="下移" :disabled="i === filtered.length - 1" @click="move(m, 1)">↓</button>
          </div>
          <button class="btn small" :class="{ 'toggle-on': m.enabled, 'toggle-off': !m.enabled }" @click="toggleEnabled(m)">
            {{ m.enabled ? '已上线' : '已停用' }}
          </button>
          <div class="ops">
            <button class="btn small" @click="openEdit(m)">编辑</button>
            <button class="btn small danger" @click="remove(m)">删除</button>
          </div>
        </div>
        <div v-if="err" class="empty">无法加载影视数据:{{ err }}<br /><span class="hint">如果是刚更新代码,请重启 Node 服务后再试</span></div>
        <div v-else-if="!filtered.length" class="empty">
          {{ hasFilters ? '没有匹配的影视分享,试试调整关键词或筛选条件' : '还没有影视分享,点击右上角按钮添加' }}
        </div>
      </div>
    </div>

    <ConfirmDialog ref="confirmRef" />

    <!-- 影视表单:左侧填写 + 右侧实时预览 -->
    <div v-if="modalOpen" class="overlay">
      <div class="modal media-modal">
        <div class="media-form">
          <h3>{{ form._id ? '编辑影视分享' : '添加影视分享' }}</h3>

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
            <label>详情介绍(Markdown,可选)</label>
            <textarea v-model="form.details" class="input" rows="5" maxlength="10000" placeholder="支持 Markdown:## 标题、- 列表、> 引用、**粗体**" />
          </div>

          <div class="field">
            <div class="label-row"><label>分享链接</label><button type="button" class="btn small" @click="addLink">＋ 添加链接</button></div>
            <div v-for="(l, i) in form.links" :key="i" class="row link-row">
              <input v-model="l.label" class="input label-input" maxlength="30" placeholder="在线播放 / 网盘下载" />
              <input v-model="l.url" class="input" placeholder="https://… / magnet:…" />
              <button type="button" class="btn small danger" title="移除" @click="removeLink(i)">✕</button>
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
            <div class="pv-cap">详情页信息</div>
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
            <template v-if="previewDetails">
              <div class="pv-cap">影视详情(Markdown)</div>
              <div class="pv-md md-doc" v-html="previewDetails"></div>
            </template>
            <template v-if="form.screenshots.length">
              <div class="pv-cap">剧照({{ form.screenshots.length }} 张)</div>
              <div class="pv-shot"><img :src="form.screenshots[0]" alt="剧照" referrerpolicy="no-referrer" /></div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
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
}
.item:hover { border-color: var(--accent-soft); }
.meta { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.meta b { font-size: 14px; flex: none; }
.url { font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.app-cat { font-style: normal; color: var(--accent); }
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
.order-ops { display: flex; gap: 4px; }

.row { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
.icon-row .input { flex: 1; min-width: 0; }
.icon-preview {
  position: relative; flex: none; width: 40px; height: 40px; border-radius: 10px;
  background: var(--accent-soft); overflow: hidden; display: flex; align-items: center; justify-content: center;
}
.icon-preview img { width: 24px; height: 24px; object-fit: contain; }
.icon-preview .ph { font-size: 16px; opacity: 0.6; }
.label-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
.label-row label { margin-bottom: 0; }
.link-row { gap: 6px; margin-bottom: 6px; }
.label-input { flex: 0 0 130px; }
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
  .order-ops { display: none; }
  .label-input { flex: 0 0 100px; }
  .meta { flex-direction: column; align-items: flex-start; gap: 2px; }
  .url { max-width: 100%; }
}
</style>
