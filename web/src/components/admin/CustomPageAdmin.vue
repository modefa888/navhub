<script setup>
// 自定义页面管理：左侧组件库、中间拖拽画布、右侧数据填表，保存后按 /p/<slug> 访问。
import { ref, reactive, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import { marked } from 'marked';
import { showToast } from '../../store.js';
import { api } from '../../api.js';
import ConfirmDialog from '../common/ConfirmDialog.vue';
import SelectMenu from '../common/SelectMenu.vue';
import NetdiskPasswordModal from '../common/NetdiskPasswordModal.vue';
import CustomPageRenderer from '../customPages/CustomPageRenderer.vue';
import {
  BLOCK_CONFIG, BLOCK_TYPES, CAROUSEL_ORIENTATIONS, AD_POSITIONS, AD_POSITION_LABELS,
  createBlock, normalizeBlocks,
} from '../customPages/blockConfig.js';

// 弹窗内下拉选项（自定义下拉框面板需盖过 overlay 的 z-index 200）
const COLUMN_OPTIONS = [2, 3, 4].map((n) => ({ value: n, label: `${n} 列` }));
const ORIENTATION_OPTIONS = CAROUSEL_ORIENTATIONS.map((v) => ({
  value: v, label: v === 'portrait' ? '竖屏（9:16）' : '横屏（16:9）',
}));
const AD_MODE_OPTIONS = [
  { value: 'custom', label: '自定义（手动填写内容）' },
  { value: 'existing', label: '已存在（挑选投放过的广告）' },
];
const AD_POSITION_OPTIONS = AD_POSITIONS.map((v) => ({ value: v, label: AD_POSITION_LABELS[v] || v }));

const confirmRef = ref(null);
const list = ref([]);
const loading = ref(false);
const keyword = ref('');
const modalOpen = ref(false);
const previewOpen = ref(false);
// 本页面的独立网盘加密(新建未保存时弹窗会提示先保存)
const ndTargetOpen = ref(false);
function openNetdiskSettings() { ndTargetOpen.value = true; }
const saving = ref(false);
const slugTouched = ref(false);

function emptyForm() {
  return { _id: '', title: '', slug: '', description: '', enabled: true, blocks: [] };
}
const form = reactive(emptyForm());
const selectedId = ref('');
const selected = computed(() => form.blocks.find((b) => b.id === selectedId.value) || null);
// 已有广告列表（含停用项）：先选来源，再选投放位置，最后从图片卡片列表里挑具体广告
const adList = ref([]);
function adLabel(ad) { return ad?.name || ad?.title || `广告 ${String(ad?._id || '').slice(-6)}`; }
const adMode = computed({
  get: () => (selected.value?.data?.mode === 'existing' || (!selected.value?.data?.mode && selected.value?.data?.adId) ? 'existing' : 'custom'),
  set: (mode) => {
    if (!selected.value || selected.value.type !== 'ad') return;
    selected.value.data.mode = mode;
    selected.value.data.adId = ''; // 切换来源时清掉旧关联，避免残留
  },
});
const adPosition = computed({
  get: () => selected.value?.data?.position || 'banner',
  set: (position) => {
    if (!selected.value || selected.value.type !== 'ad') return;
    selected.value.data.position = position;
    selected.value.data.adId = '';
  },
});
// 按当前位置过滤已有广告（含停用项，便于挑选历史广告）
const positionAds = computed(() => {
  const position = adPosition.value;
  return adList.value.filter((a) => (a.position || 'banner') === position);
});
const filtered = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  if (!q) return list.value;
  return list.value.filter((p) => `${p.title} ${p.slug} ${p.description || ''}`.toLowerCase().includes(q));
});

async function load() {
  loading.value = true;
  try { list.value = await api.customPages(true); }
  catch (e) { showToast(e.message || '自定义页面加载失败'); }
  finally { loading.value = false; }
}
async function loadAds() {
  try { adList.value = await api.ads(true); }
  catch { adList.value = []; }
}
// 点选具体广告：记录 adId，并保存一份内容快照（广告被删除时仍能显示）
function pickAd(ad) {
  if (!selected.value || selected.value.type !== 'ad') return;
  const d = selected.value.data;
  d.mode = 'existing';
  d.position = ad.position || d.position || 'banner';
  d.adId = ad._id;
  d.title = ad.title || ad.name || '';
  d.desc = ad.description || '';
  d.image = ad.imageUrl || '';
  d.buttonUrl = ad.linkUrl || '';
  d.buttonLabel = ad.linkUrl ? '查看详情' : '';
}
function clearAd() {
  if (selected.value?.type === 'ad') selected.value.data.adId = '';
}

function slugify(text) {
  return String(text || '').trim().toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
function onTitleInput() {
  if (!form._id && !slugTouched.value) form.slug = slugify(form.title);
}

function openAdd() {
  Object.assign(form, emptyForm());
  selectedId.value = '';
  slugTouched.value = false;
  modalOpen.value = true;
}
async function openEdit(page) {
  Object.assign(form, {
    _id: page._id, title: page.title || '', slug: page.slug || '',
    description: page.description || '', enabled: page.enabled !== false,
    blocks: normalizeBlocks(page.blocks),
  });
  selectedId.value = form.blocks[0]?.id || '';
  slugTouched.value = true;
  modalOpen.value = true;
}

function addBlock(type) {
  const block = createBlock(type);
  if (!block) return;
  form.blocks.push(block);
  selectedId.value = block.id;
}
function removeBlock(index) {
  const [removed] = form.blocks.splice(index, 1);
  if (removed && selectedId.value === removed.id) {
    selectedId.value = form.blocks[Math.min(index, form.blocks.length - 1)]?.id || '';
  }
}
function moveBlock(index, delta) {
  const to = index + delta;
  if (to < 0 || to >= form.blocks.length) return;
  const copy = [...form.blocks];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  form.blocks = copy;
}

// 拖拽排序：用 Pointer Events 自行实现，不依赖 HTML5 DnD 的 dataTransfer/dragover/drop
// （原生 DnD 在弹窗+滚动容器+内部按钮的组合下容易不触发 drop 或反复抖动）
const canvasRef = ref(null);
const dragIndex = ref(-1);
const dragOverIndex = ref(-1);
let dragStartY = 0;
let dragMoved = false;

function beginDrag(e, index) {
  if (e.button !== 0) return;
  // 操作按钮区域不启动拖拽，保证 ↑↓✕ 的点击正常
  if (e.target.closest('button')) return;
  dragStartY = e.clientY;
  dragMoved = false;
  dragIndex.value = index;
  dragOverIndex.value = index;
  document.body.style.userSelect = 'none';

  const onMove = (ev) => {
    if (Math.abs(ev.clientY - dragStartY) > 4) dragMoved = true;
    if (!dragMoved) return;
    const host = canvasRef.value;
    if (!host) return;
    const nodes = [...host.querySelectorAll('.cp-canvas-block')];
    let target = -1;
    for (let i = 0; i < nodes.length; i += 1) {
      const rect = nodes[i].getBoundingClientRect();
      if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) { target = i; break; }
    }
    if (target === -1 && nodes.length) {
      const first = nodes[0].getBoundingClientRect();
      const last = nodes[nodes.length - 1].getBoundingClientRect();
      if (ev.clientY < first.top) target = 0;
      else if (ev.clientY > last.bottom) target = nodes.length - 1;
    }
    if (target >= 0 && target !== dragOverIndex.value) dragOverIndex.value = target;
  };

  const onUp = () => {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    document.body.style.userSelect = '';
    const from = dragIndex.value;
    const to = dragOverIndex.value;
    dragIndex.value = -1;
    dragOverIndex.value = -1;
    if (!dragMoved || from < 0 || to < 0 || from === to) return;
    // 原地 splice，保持数组引用
    const [moved] = form.blocks.splice(from, 1);
    form.blocks.splice(to, 0, moved);
    selectedId.value = moved.id;
  };

  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
}

function addItem(block) {
  const fresh = BLOCK_CONFIG[block.type].defaultData().items?.[0];
  if (fresh && Array.isArray(block.data.items)) block.data.items.push(fresh);
}
function removeItem(block, index) {
  block.data.items.splice(index, 1);
  if (!block.data.items.length) addItem(block);
}

async function save() {
  if (saving.value) return;
  const title = form.title.trim();
  const slug = slugify(form.slug);
  if (!title) return showToast('请填写页面标题');
  if (!/^[a-z0-9][a-z0-9-_]*$/.test(slug)) return showToast('页面路径只能用英文字母、数字、-、_，且以字母或数字开头');
  saving.value = true;
  const payload = {
    title, slug, description: form.description.trim(), enabled: form.enabled,
    blocks: form.blocks.map((b) => ({ id: b.id, type: b.type, data: JSON.parse(JSON.stringify(b.data || {})) })),
  };
  try {
    let saved;
    if (form._id) {
      saved = await api.updateCustomPage(form._id, payload);
      const i = list.value.findIndex((p) => p._id === saved._id);
      if (i !== -1) list.value[i] = saved;
    } else {
      saved = await api.createCustomPage(payload);
      list.value.push(saved);
    }
    modalOpen.value = false;
    previewOpen.value = false;
    showToast('页面已保存');
  } catch (e) {
    showToast(e.message || '保存失败');
  } finally { saving.value = false; }
}

async function toggleEnabled(page) {
  try {
    const updated = await api.updateCustomPage(page._id, { enabled: page.enabled === false });
    const i = list.value.findIndex((p) => p._id === updated._id);
    if (i !== -1) list.value[i] = updated;
    showToast(updated.enabled ? '已上线' : '已停用');
  } catch (e) { showToast(e.message); }
}

async function remove(page) {
  if (!(await confirmRef.value.confirm({
    title: '删除自定义页面',
    message: `确定删除「${page.title}」吗?该操作不可恢复。`,
    confirmText: '删除', danger: true,
  }))) return;
  try {
    await api.deleteCustomPage(page._id, true);
    list.value = list.value.filter((p) => p._id !== page._id);
    showToast('已删除');
  } catch (e) { showToast(e.message); }
}

async function copyUrl(page) {
  const url = `${location.origin}/p/${page.slug}`;
  try { await navigator.clipboard.writeText(url); showToast('页面链接已复制'); }
  catch { showToast(`页面链接: ${url}`); }
}
function visit(page) { window.open(`/p/${page.slug}`, '_blank', 'noopener,noreferrer'); }

/* ===== 悬浮 Markdown 编辑器（参考「文字」模块） ===== */
const mdModalOpen = ref(false);
const mdDraft = ref('');
const mdTextarea = ref(null);
const mdDraftHtml = computed(() => (String(mdDraft.value || '').trim() ? marked.parse(mdDraft.value) : ''));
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
  if (!selected.value || selected.value.type !== 'markdown') return;
  mdDraft.value = selected.value.data.content || '';
  mdModalOpen.value = true;
  nextTick(() => mdTextarea.value?.focus());
}
function applyMdEditor() {
  if (selected.value?.type === 'markdown') selected.value.data.content = mdDraft.value;
  mdModalOpen.value = false;
  showToast('已写入正文，记得点「保存页面」');
}
function onMdKeydown(e) {
  if (e.key === 'Escape') { e.preventDefault(); mdModalOpen.value = false; return; }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); applyMdEditor(); }
}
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
watch(mdModalOpen, (open) => {
  if (open) window.addEventListener('keydown', onMdKeydown);
  else window.removeEventListener('keydown', onMdKeydown);
});
watch(modalOpen, (open) => { if (!open) mdModalOpen.value = false; });
onBeforeUnmount(() => window.removeEventListener('keydown', onMdKeydown));

onMounted(() => { load(); loadAds(); });
defineExpose({ load });
</script>

<template>
  <div class="custom-page-admin">
    <ConfirmDialog ref="confirmRef" />
    <div class="cp-toolbar">
      <input v-model="keyword" class="input" type="search" placeholder="搜索标题 / 路径 / 简介" aria-label="搜索自定义页面" />
      <span class="hint">拖拽左侧组件到画布，选中后填写数据</span>
      <button class="btn" @click="load">↻ 刷新</button>
      <button class="btn primary" @click="openAdd">＋ 创建页面</button>
    </div>

    <div v-if="loading" class="cp-empty">加载中…</div>
    <div v-else-if="!filtered.length" class="cp-empty">
      {{ keyword ? '没有匹配的页面' : '还没有自定义页面，点击右上角「创建页面」开始拖拽编排。' }}
    </div>
    <div v-else class="cp-list">
      <div v-for="(p, i) in filtered" :key="p._id" class="cp-row">
        <span class="cp-index">{{ i + 1 }}</span>
        <div class="cp-main">
          <b>{{ p.title }}</b>
          <code>/p/{{ p.slug }}</code>
          <small v-if="p.description">{{ p.description }}</small>
        </div>
        <span class="cp-meta">{{ (p.blocks || []).length }} 个模块 · 👁 {{ p.views || 0 }}</span>
        <span class="cp-status" :class="{ off: p.enabled === false }">{{ p.enabled === false ? '已停用' : '已上线' }}</span>
        <div class="cp-ops">
          <button class="btn small" @click="visit(p)">访问</button>
          <button class="btn small" @click="copyUrl(p)">复制链接</button>
          <button class="btn small" @click="openEdit(p)">编辑</button>
          <button class="btn small" @click="toggleEnabled(p)">{{ p.enabled === false ? '上线' : '停用' }}</button>
          <button class="btn small danger" @click="remove(p)">删除</button>
        </div>
      </div>
    </div>

    <!-- 编辑器 -->
    <div v-if="modalOpen" class="overlay">
      <div class="cp-modal">
        <header class="cp-modal-head">
          <b>{{ form._id ? '编辑页面' : '创建页面' }}</b>
          <button class="btn small" @click="modalOpen = false">✕</button>
        </header>
        <div class="cp-meta-form">
          <div class="field"><label>页面标题</label><input v-model="form.title" class="input" maxlength="120" placeholder="例如：我的读书清单" @input="onTitleInput" /></div>
          <div class="field"><label>页面路径</label><input v-model="form.slug" class="input" maxlength="80" placeholder="my-reading-list" @input="slugTouched = true" /></div>
          <div class="field"><label>简介</label><input v-model="form.description" class="input" maxlength="500" placeholder="可选，用于未设置头部横幅时的说明" /></div>
          <label class="cp-enable"><input type="checkbox" v-model="form.enabled" /> 上线显示</label>
          <button type="button" class="btn small" title="为本页面单独设置网盘访问密码"
            @click="openNetdiskSettings">🔒 本页网盘加密</button>
        </div>
        <p class="hint cp-path-hint">访问地址：<code>/p/{{ slugify(form.slug) || 'your-slug' }}</code>（保存后生效）</p>

        <div class="cp-builder">
          <!-- 组件库 -->
          <aside class="cp-palette">
            <h4>组件库</h4>
            <button v-for="(meta, type) in BLOCK_CONFIG" :key="type" class="cp-palette-item"
              :title="meta.desc" @click="addBlock(type)">
              <span>{{ meta.icon }}</span><b>{{ meta.label }}</b>
            </button>
          </aside>

          <!-- 画布 -->
          <section class="cp-canvas" ref="canvasRef">
            <div class="cp-canvas-head">
              <b>页面结构（{{ form.blocks.length }}）</b>
              <button class="btn small" :disabled="!form.blocks.length" @click="previewOpen = true">👁 预览</button>
            </div>
            <div v-if="!form.blocks.length" class="cp-canvas-empty">从左侧点击组件，添加到这里</div>
            <div v-for="(block, i) in form.blocks" :key="block.id" class="cp-canvas-block"
              :class="{ selected: selectedId === block.id, dragging: dragIndex === i, over: dragOverIndex === i && dragIndex !== i && dragIndex >= 0 }"
              @pointerdown="beginDrag($event, i)" @click="selectedId = block.id">
              <span class="cp-drag" title="按住拖动排序">⠿</span>
              <span class="cp-block-icon">{{ BLOCK_CONFIG[block.type].icon }}</span>
              <span class="cp-block-text">
                <b>{{ BLOCK_CONFIG[block.type].label }}</b>
                <small>{{ BLOCK_CONFIG[block.type].summary(block.data) }}</small>
              </span>
              <span class="cp-block-ops">
                <button title="上移" :disabled="i === 0" @click.stop="moveBlock(i, -1)">↑</button>
                <button title="下移" :disabled="i === form.blocks.length - 1" @click.stop="moveBlock(i, 1)">↓</button>
                <button title="删除" @click.stop="removeBlock(i)">✕</button>
              </span>
            </div>
          </section>

          <!-- 数据填写 -->
          <aside class="cp-inspector">
            <div v-if="selected" class="cp-inspector-head">
              <h4>{{ BLOCK_CONFIG[selected.type].icon }} {{ BLOCK_CONFIG[selected.type].label }} · 数据</h4>
              <button v-if="selected.type === 'markdown'" type="button" class="btn small" @click="openMdEditor">✎ 编辑器</button>
            </div>
            <h4 v-else>选中模块后填写数据</h4>
            <template v-if="selected">
              <template v-if="selected.type === 'hero'">
                <div class="field"><label>标题</label><input v-model="selected.data.title" class="input" maxlength="120" /></div>
                <div class="field"><label>副标题</label><textarea v-model="selected.data.subtitle" class="input" rows="3" maxlength="500"></textarea></div>
                <div class="field"><label>封面地址</label><input v-model="selected.data.cover" class="input" placeholder="https://… 或 /images/…" /></div>
                <div class="field"><label>按钮文字</label><input v-model="selected.data.buttonLabel" class="input" maxlength="30" /></div>
                <div class="field"><label>按钮链接</label><input v-model="selected.data.buttonUrl" class="input" placeholder="https://…" /></div>
              </template>
              <template v-else-if="selected.type === 'markdown'">
                <div class="field"><label>Markdown 内容</label><textarea v-model="selected.data.content" class="input" rows="14" maxlength="10000" placeholder="## 标题&#10;正文内容…"></textarea></div>
              </template>
              <template v-else-if="selected.type === 'ad'">
                <div class="field">
                  <label>广告来源</label>
                  <SelectMenu v-model="adMode" :options="AD_MODE_OPTIONS" :z-index="300" />
                </div>
                <template v-if="adMode === 'custom'">
                  <div class="field"><label>广告标题</label><input v-model="selected.data.title" class="input" maxlength="120" /></div>
                  <div class="field"><label>描述说明</label><textarea v-model="selected.data.desc" class="input" rows="3" maxlength="300"></textarea></div>
                  <div class="field"><label>图片地址</label><input v-model="selected.data.image" class="input" placeholder="https://… 或 /images/…" /></div>
                  <div class="field"><label>按钮文字</label><input v-model="selected.data.buttonLabel" class="input" maxlength="30" /></div>
                  <div class="field"><label>按钮链接</label><input v-model="selected.data.buttonUrl" class="input" placeholder="https://… 或 /path" /></div>
                </template>
                <template v-else>
                  <div class="field">
                    <label>广告位置</label>
                    <SelectMenu v-model="adPosition" :options="AD_POSITION_OPTIONS" :z-index="300" />
                    <small class="hint">按投放位置筛选下面可挑选的广告</small>
                  </div>
                  <div class="field">
                    <label>可选择的广告（{{ positionAds.length }}）</label>
                    <div class="cp-ad-list">
                      <button v-for="ad in positionAds" :key="ad._id" class="cp-ad-option"
                        :class="{ active: selected.data.adId === ad._id }" @click="pickAd(ad)">
                        <img v-if="ad.imageUrl" :src="ad.imageUrl" alt="" />
                        <span v-else class="cp-ad-fb">{{ ad.icon || '📢' }}</span>
                        <span class="cp-ad-meta">
                          <b>{{ adLabel(ad) }}</b>
                          <small>{{ ad.title || ad.description || '—' }} · {{ ad.enabled === false ? '已停用' : '投放中' }}</small>
                        </span>
                        <span v-if="selected.data.adId === ad._id" class="cp-ad-check">✓</span>
                      </button>
                      <div v-if="!positionAds.length" class="hint" style="padding: 10px 2px">该位置暂无广告，可先在「广告」标签创建</div>
                    </div>
                    <button v-if="selected.data.adId" class="btn small" style="margin-top: 6px" @click="clearAd">✕ 取消选择</button>
                    <small class="hint">选中后页面优先显示广告实时内容；广告后续修改会同步到页面</small>
                  </div>
                </template>
              </template>
              <template v-else-if="selected.type === 'comment'">
                <div class="field"><label>模块标题</label><input v-model="selected.data.title" class="input" maxlength="60" /></div>
                <small class="hint">复用公共评论区，评论设置（开关、审核、验证码等）在「评论」标签统一配置。</small>
              </template>
              <template v-else-if="selected.type === 'carousel'">
                <div class="field"><label>模块标题</label><input v-model="selected.data.title" class="input" maxlength="120" /></div>
                <div class="field">
                  <label>显示方式</label>
                  <SelectMenu v-model="selected.data.orientation" :options="ORIENTATION_OPTIONS" :z-index="300" />
                  <small class="hint">横屏按 16:9、竖屏按 9:16 展示，切换后预览即时生效</small>
                </div>
                <div class="cp-items-head">
                  <b>轮播图片</b>
                  <button class="btn small" @click="addItem(selected)">＋ 添加</button>
                </div>
                <div v-for="(item, j) in selected.data.items" :key="j" class="cp-item">
                  <input v-model="item.url" class="input" placeholder="图片地址" />
                  <input v-model="item.caption" class="input" placeholder="自定义说明（可选）" maxlength="120" />
                  <button class="btn small danger" @click="removeItem(selected, j)">✕</button>
                </div>
              </template>
              <template v-else>
                <template v-if="selected.type === 'player'">
                  <div class="field"><label>模块标题</label><input v-model="selected.data.title" class="input" maxlength="120" /></div>
                  <div class="field"><label>封面地址</label><input v-model="selected.data.poster" class="input" /></div>
                  <label class="cp-enable"><input type="checkbox" v-model="selected.data.hideTitle" /> 隐藏播放器标题</label>
                </template>
                <template v-if="selected.type === 'images'">
                  <div class="field">
                    <label>每行图片数</label>
                    <SelectMenu v-model="selected.data.columns" :options="COLUMN_OPTIONS" :z-index="300" />
                  </div>
                </template>
                <div class="cp-items-head">
                  <b>{{ selected.type === 'links' ? '链接' : selected.type === 'netdisk' ? '网盘' : selected.type === 'player' ? '播放链接' : '图片' }}</b>
                  <button class="btn small" @click="addItem(selected)">＋ 添加</button>
                </div>
                <div v-for="(item, j) in selected.data.items" :key="j" class="cp-item">
                  <template v-if="selected.type === 'links'">
                    <input v-model="item.label" class="input" placeholder="名称" maxlength="60" />
                    <input v-model="item.url" class="input" placeholder="https://…" />
                    <input v-model="item.desc" class="input" placeholder="说明（可选）" maxlength="200" />
                  </template>
                  <template v-else-if="selected.type === 'netdisk'">
                    <input v-model="item.label" class="input" placeholder="百度网盘 / 夸克网盘" maxlength="30" />
                    <input v-model="item.url" class="input" placeholder="https://pan.baidu.com/s/…" />
                    <input v-model="item.code" class="input" placeholder="提取码" maxlength="20" />
                  </template>
                  <template v-else-if="selected.type === 'player'">
                    <input v-model="item.label" class="input" placeholder="线路名称" maxlength="60" />
                    <input v-model="item.url" class="input" placeholder="https://…/index.m3u8" />
                  </template>
                  <template v-else>
                    <input v-model="item.url" class="input" placeholder="图片地址" />
                    <input v-model="item.caption" class="input" placeholder="图注（可选）" maxlength="120" />
                  </template>
                  <button class="btn small danger" @click="removeItem(selected, j)">✕</button>
                </div>
              </template>
            </template>
          </aside>
        </div>

        <footer class="cp-modal-foot">
          <button class="btn" @click="modalOpen = false">取消</button>
          <button class="btn primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存页面' }}</button>
        </footer>
      </div>
    </div>

    <!-- 实时预览 -->
    <div v-if="previewOpen" class="overlay">
      <div class="cp-preview-modal">
        <header class="cp-modal-head">
          <b>预览：{{ form.title || '未命名页面' }}</b>
          <button class="btn small" @click="previewOpen = false">✕</button>
        </header>
        <div class="cp-preview-body">
          <CustomPageRenderer :blocks="form.blocks" :page="form" />
        </div>
      </div>
    </div>

    <!-- 悬浮 Markdown 编辑器 -->
    <Teleport to="body">
      <div v-if="mdModalOpen" class="overlay md-overlay">
        <div class="md-editor-modal">
          <header class="md-editor-head">
            <b>编辑模块正文</b>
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
              <div v-else class="md-render md-empty">左侧输入 Markdown，这里实时预览</div>
            </div>
          </div>
          <footer class="md-editor-foot">
            <button type="button" class="btn" @click="mdModalOpen = false">取消</button>
            <button type="button" class="btn primary" @click="applyMdEditor">应用</button>
          </footer>
        </div>
      </div>
    </Teleport>

    <!-- 本页面独立网盘加密 -->
    <NetdiskPasswordModal v-if="ndTargetOpen" type="page" :id="form._id" :title="form.title"
      @close="ndTargetOpen = false" @saved="ndTargetOpen = false" />
  </div>
</template>

<style scoped>
.custom-page-admin { padding: 4px 2px; }
.cp-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.cp-toolbar .input { flex: 1; min-width: 220px; }
.hint { font-size: 11.5px; color: var(--text-soft); }
.btn { cursor: pointer; padding: 7px 13px; border-radius: 9px; border: 1px solid var(--border); background: var(--card); color: var(--text); font-size: 12.5px; }
.btn.primary { border-color: var(--accent); background: var(--accent); color: #fff; }
.btn.danger { color: #e11d48; border-color: #e11d48; }
.btn.small { padding: 4px 9px; font-size: 11.5px; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.input { width: 100%; padding: 7px 10px; border: 1px solid var(--border); border-radius: 9px; background: var(--card); color: var(--text); font-size: 12.5px; }
.field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 9px; }
.field label { font-size: 12px; color: var(--text-soft); }
.field textarea { resize: vertical; }
.cp-enable { display: flex; align-items: center; gap: 7px; font-size: 12.5px; cursor: pointer; }
.cp-ad-list { display: flex; flex-direction: column; gap: 6px; max-height: 260px; overflow: auto; padding: 2px; }
.cp-ad-option {
  display: flex; align-items: center; gap: 9px; width: 100%; padding: 6px 8px;
  border: 1px solid var(--border); border-radius: 10px; background: var(--card);
  color: var(--text); cursor: pointer; text-align: left;
}
.cp-ad-option:hover { border-color: var(--accent); }
.cp-ad-option.active { border-color: var(--accent); background: var(--accent-soft); }
.cp-ad-option img, .cp-ad-fb {
  flex: none; width: 54px; height: 34px; border-radius: 6px; object-fit: cover; background: var(--bg-soft);
}
.cp-ad-fb { display: flex; align-items: center; justify-content: center; font-size: 17px; }
.cp-ad-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cp-ad-meta b { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-ad-meta small { font-size: 10.5px; color: var(--text-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-ad-check { flex: none; color: var(--accent); font-weight: 700; }

.cp-empty { padding: 30px; text-align: center; color: var(--text-soft); font-size: 13px; border: 1px dashed var(--border); border-radius: 14px; }
.cp-list { display: flex; flex-direction: column; gap: 8px; }
.cp-row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--card); }
.cp-index { flex: 0 0 24px; color: var(--text-soft); font-size: 12px; }
.cp-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.cp-main b { font-size: 13.5px; }
.cp-main code, .cp-path-hint code { font-size: 11px; color: var(--accent); }
.cp-main small { font-size: 11.5px; color: var(--text-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-meta { font-size: 11.5px; color: var(--text-soft); white-space: nowrap; }
.cp-status { font-size: 11px; padding: 3px 8px; border-radius: 999px; color: var(--accent); background: var(--accent-soft); white-space: nowrap; }
.cp-status.off { color: var(--text-soft); background: var(--bg-soft); }
.cp-ops { display: flex; gap: 5px; flex-wrap: wrap; justify-content: flex-end; }

.overlay { position: fixed; inset: 0; z-index: 200; background: rgba(15, 23, 42, 0.52); display: flex; align-items: center; justify-content: center; padding: 18px; }
.cp-modal { width: min(1240px, 98vw); height: min(880px, 94vh); max-height: 94vh; overflow: hidden; display: flex; flex-direction: column; border-radius: 18px; background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow); }
.cp-modal-head { display: flex; align-items: center; justify-content: space-between; padding: 13px 18px; border-bottom: 1px solid var(--border); }
.cp-modal-head b { font-size: 15px; }
.cp-meta-form { display: grid; grid-template-columns: 1.2fr 1fr 1.4fr auto; gap: 12px; align-items: start; padding: 14px 18px 4px; }
.cp-path-hint { padding: 0 18px 10px; }
.cp-builder { flex: 1; min-height: 0; display: grid; grid-template-columns: 150px minmax(280px, 1fr) minmax(320px, 1.1fr); gap: 12px; padding: 0 18px 12px; }
.cp-palette, .cp-canvas, .cp-inspector { min-height: 0; overflow: auto; border: 1px solid var(--border); border-radius: 14px; background: var(--bg-soft); padding: 12px; }
.cp-palette h4, .cp-inspector h4 { margin: 0 0 10px; font-size: 12.5px; color: var(--text-soft); }
.cp-inspector-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cp-inspector-head h4 { margin: 0 0 10px; }
.cp-inspector-head .btn { flex: none; margin-bottom: 6px; }
.cp-palette-item { width: 100%; display: flex; align-items: center; gap: 8px; padding: 8px 10px; margin-bottom: 6px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--text); cursor: pointer; text-align: left; font-size: 12px; }
.cp-palette-item:hover { border-color: var(--accent); color: var(--accent); }
.cp-palette-item span { font-size: 16px; }
.cp-canvas-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; font-size: 12.5px; }
.cp-canvas-empty { padding: 28px 10px; text-align: center; font-size: 12px; color: var(--text-soft); border: 1px dashed var(--border); border-radius: 10px; }
.cp-canvas-block { display: flex; align-items: center; gap: 8px; padding: 9px 10px; margin-bottom: 7px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); cursor: grab; user-select: none; touch-action: none; }
.cp-canvas-block:active { cursor: grabbing; }
.cp-canvas-block.selected { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.cp-canvas-block.dragging { opacity: 0.45; }
/* 高亮不改位置：位移会让鼠标下方目标反复切换，造成抖动/卡顿 */
.cp-canvas-block.over { border-color: var(--accent); background: var(--accent-soft); }
.cp-drag { color: var(--text-soft); font-size: 15px; line-height: 1; }
.cp-block-icon { font-size: 16px; }
.cp-block-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cp-block-text b { font-size: 12.5px; }
.cp-block-text small { font-size: 11px; color: var(--text-soft); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cp-block-ops { display: flex; gap: 3px; }
.cp-block-ops button { width: 23px; height: 23px; border: 1px solid var(--border); border-radius: 6px; background: var(--card); color: var(--text); cursor: pointer; font-size: 11px; }
.cp-block-ops button:disabled { opacity: 0.4; cursor: not-allowed; }
.cp-items-head { display: flex; align-items: center; justify-content: space-between; margin: 12px 0 8px; font-size: 12px; }
.cp-item { display: flex; flex-direction: column; gap: 5px; padding: 8px; margin-bottom: 7px; border: 1px solid var(--border); border-radius: 10px; background: var(--card); }
.cp-item .btn { align-self: flex-start; }
.cp-modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 1px solid var(--border); }

.cp-preview-modal { width: min(1160px, 98vw); height: min(880px, 94vh); max-height: 94vh; overflow: hidden; display: flex; flex-direction: column; border-radius: 18px; background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow); }
.cp-preview-body { overflow: auto; padding: 4px 0; }

/* 悬浮 Markdown 编辑器（盖过页面编辑弹窗的 overlay z-index 200） */
.md-overlay { z-index: 400; }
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
.md-render { flex: 1; min-height: 0; overflow: auto; padding: 12px 14px; font-size: 13px; line-height: 1.75; }
.md-render :deep(h1), .md-render :deep(h2) { font-size: 1.15em; margin: 12px 0 6px; color: var(--accent); }
.md-render :deep(h3) { font-size: 1.05em; margin: 10px 0 5px; color: var(--accent); }
.md-render :deep(p) { margin: 6px 0; }
.md-render :deep(ul), .md-render :deep(ol) { margin: 6px 0; padding-left: 20px; }
.md-render :deep(blockquote) { margin: 8px 0; padding: 4px 10px; border-left: 3px solid var(--accent); background: var(--bg-soft); }
.md-render :deep(code) { background: var(--bg-soft); padding: 1px 4px; border-radius: 4px; }
.md-render :deep(img) { max-width: 100%; border-radius: 8px; }
.md-render :deep(a) { color: var(--accent); text-decoration: underline; }
.md-empty { font-size: 12.5px; color: var(--text-soft); }
.md-editor-foot { flex: none; display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 900px) {
  .md-editor-body { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
}

@media (max-width: 1000px) {
  .cp-meta-form { grid-template-columns: 1fr 1fr; }
  .cp-builder { grid-template-columns: 130px 1fr; }
  .cp-inspector { grid-column: 1 / -1; max-height: 34vh; }
}
@media (max-width: 640px) {
  .cp-row { flex-wrap: wrap; }
  .cp-ops { width: 100%; justify-content: flex-start; }
  .cp-meta-form { grid-template-columns: 1fr; }
  .cp-builder { grid-template-columns: 1fr; }
  .cp-inspector { grid-column: auto; }
}
</style>
