<script setup>
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { store, showToast } from '../../store.js';
import { visitSite } from '../../utils/visitSite.js';

// 「本站」= 搜索收藏在本站里的网站;其余项为外部搜索引擎
const ENGINES = [
  { key: 'site', name: '本站' },
  { key: 'baidu', name: '百度', tpl: 'https://www.baidu.com/s?wd=' },
  { key: 'bing', name: '必应', tpl: 'https://www.bing.com/search?q=' },
  { key: 'google', name: 'Google', tpl: 'https://www.google.com/search?q=' },
  { key: 'github', name: 'GitHub', tpl: 'https://github.com/search?q=' },
];

const engine = ref(ENGINES[0]);
// 移动端下拉框开关(自定义样式,替代原生 select 的默认蓝底列表)
const engineOpen = ref(false);
const engineDdRef = ref(null);
function pickEngine(eng) {
  engine.value = eng;
  engineOpen.value = false;
}
const inputEl = ref(null);
const rootEl = ref(null);
// 初始 readonly 阻止浏览器密码管理器自动填充,聚焦后解除
const searchReadonly = ref(true);

const kwLower = computed(() => store.keyword.trim().toLowerCase());

/* ===== 本站搜索:按名称/网址/标签/描述打分排序,最多 8 条 ===== */
const results = computed(() => {
  const kw = kwLower.value;
  if (!kw) return [];
  const hits = [];
  for (const s of store.visibleSites) {
    const name = (s.name || '').toLowerCase();
    const url = (s.url || '').toLowerCase();
    const desc = (s.description || '').toLowerCase();
    const tags = (s.tags || []).map((t) => String(t).toLowerCase());
    let score = -1;
    if (name.startsWith(kw)) score = 0;
    else if (name.includes(kw)) score = 1;
    else if (tags.some((t) => t.includes(kw))) score = 2;
    else if (url.includes(kw)) score = 3;
    else if (desc.includes(kw)) score = 4;
    if (score >= 0) hits.push({ s, score });
  }
  hits.sort((a, b) => a.score - b.score || (b.s.clicks || 0) - (a.s.clicks || 0));
  return hits.slice(0, 8).map((x) => x.s);
});

const onSiteMode = computed(() => engine.value.key === 'site');
const panelOpen = ref(false);
const panelVisible = computed(() => onSiteMode.value && panelOpen.value && !!kwLower.value);
const activeIndex = ref(-1);
const iconBad = reactive({});

watch(results, () => {
  activeIndex.value = results.value.length ? 0 : -1;
});

function hostOf(s) {
  try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch { return s.url; }
}
function iconOf(s) {
  if (s.icon) return s.icon;
  try { return new URL(s.url).origin + '/favicon.ico'; } catch { return ''; }
}

function openSite(s) {
  panelOpen.value = false;
  // 本站结果同样走后端加密地址 + 302,不再直接打开 s.url
  visitSite(s).then((r) => {
    if (!r) return showToast('新标签被浏览器拦截,请允许弹出窗口后重试');
    const inStore = store.sites.find((item) => item._id === s._id);
    if (inStore) {
      inStore.clicks = r.clicks;
      inStore.lastClickedAt = r.lastClickedAt || new Date().toISOString();
    }
  }).catch((e) => showToast(e.message || '跳转失败,请重试'));
}

/* ===== 输入 & 快捷键 ===== */
function onInput(e) {
  store.keyword = e.target.value;
  panelOpen.value = true;
}

function onEnter() {
  const kw = store.keyword.trim();
  if (!kw) return;
  if (onSiteMode.value) {
    const hit = results.value[activeIndex.value] || results.value[0];
    if (hit) return openSite(hit);
    // 本站没有匹配时回退到百度,避免回车毫无反应
    window.open('https://www.baidu.com/s?wd=' + encodeURIComponent(kw), '_blank', 'noopener');
    return;
  }
  window.open(engine.value.tpl + encodeURIComponent(kw), '_blank', 'noopener');
}

function moveActive(step) {
  if (!results.value.length) return;
  const n = results.value.length;
  activeIndex.value = (activeIndex.value + step + n) % n;
}

function onKeydown(e) {
  if (e.key === 'ArrowDown' && panelVisible.value) {
    e.preventDefault();
    moveActive(1);
    return;
  }
  if (e.key === 'ArrowUp' && panelVisible.value) {
    e.preventDefault();
    moveActive(-1);
    return;
  }
  if (e.key === 'Escape' && panelVisible.value) {
    e.preventDefault();
    panelOpen.value = false;
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    panelOpen.value = false;
    onEnter();
  }
}

function onGlobalKey(e) {
  if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    inputEl.value?.focus();
  }
}

function onDocClick(e) {
  if (panelOpen.value && !rootEl.value?.contains(e.target)) panelOpen.value = false;
  if (engineOpen.value && !engineDdRef.value?.contains(e.target)) engineOpen.value = false;
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey);
  document.addEventListener('click', onDocClick);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKey);
  document.removeEventListener('click', onDocClick);
});
</script>

<template>
  <div ref="rootEl" class="search">
    <div class="box">
      <span class="glass">🔍</span>
      <input
        ref="inputEl"
        class="kw"
        :readonly="searchReadonly"
        @focus="searchReadonly = false; panelOpen = true"
        :value="store.keyword"
        @input="onInput"
        @keydown="onKeydown"
        autocomplete="off"
        name="navhub-search"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        :placeholder="onSiteMode ? '搜本站网站 / 回车打开(按 / 聚焦)' : '搜索网站 / 按回车用引擎搜索(按 / 聚焦)'"
      />
      <span v-if="store.keyword && results.length" class="hint">本站 {{ results.length }} 个匹配 <template v-if="onSiteMode">↓</template></span>
      <button v-if="store.keyword" class="clear" @click="store.keyword = ''; panelOpen = false; inputEl?.focus()">×</button>
      <div class="engines">
        <button
          v-for="eng in ENGINES"
          :key="eng.key"
          class="engine"
          :class="{ active: engine.key === eng.key }"
          @click="engine = eng"
        >
          {{ eng.name }}
        </button>
      </div>
      <!-- 手机端:搜索引擎收进输入框右侧的自定义下拉框 -->
      <div ref="engineDdRef" class="engine-dd">
        <button
          type="button" class="engine-trigger" :class="{ open: engineOpen }"
          aria-haspopup="listbox" :aria-expanded="engineOpen" @click="engineOpen = !engineOpen"
        >
          <span class="engine-cur">{{ engine.name }}</span>
          <svg class="arrow" viewBox="0 0 24 24" width="12" height="12">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <transition name="dd">
          <div v-if="engineOpen" class="engine-panel" role="listbox">
            <button
              v-for="eng in ENGINES" :key="eng.key" type="button" role="option"
              class="engine-opt" :class="{ active: engine.key === eng.key }"
              :aria-selected="engine.key === eng.key" @click="pickEngine(eng)"
            >
              <span class="engine-opt-name">{{ eng.name }}</span>
              <span v-if="engine.key === eng.key" class="tick">✓</span>
            </button>
          </div>
        </transition>
      </div>
    </div>

    <!-- 本站搜索结果 -->
    <div v-if="panelVisible" class="panel">
      <template v-if="results.length">
        <button
          v-for="(s, i) in results"
          :key="s._id"
          class="prow"
          :class="{ active: i === activeIndex }"
          @mouseenter="activeIndex = i"
          @click="openSite(s)"
        >
          <span class="pico">
            <img
              v-if="iconOf(s) && !iconBad[s._id]"
              :src="iconOf(s)" alt="" loading="lazy" draggable="false"
              @error="iconBad[s._id] = true"
            />
            <span v-else class="fb">{{ (s.name || '?').charAt(0).toUpperCase() }}</span>
          </span>
          <span class="ptxt">
            <b>{{ s.name }}</b>
            <i>{{ hostOf(s) }}</i>
          </span>
          <span v-if="s.category?.name" class="pcat">
            <img v-if="s.category.image" :src="s.category.image" alt="" class="pcat-ic" referrerpolicy="no-referrer" />
            <template v-else>{{ s.category.icon }}</template>
            {{ s.category.name }}
          </span>
          <span class="pgo">↵</span>
        </button>
        <div class="pfoot">↑↓ 选择 · 回车打开 · Esc 关闭</div>
      </template>
      <div v-else class="pempty">
        本站没有匹配「{{ store.keyword.trim() }}」的网站,回车改用百度搜索
      </div>
    </div>
  </div>
</template>

<style scoped>
.search { position: relative; width: min(640px, 100%); margin: 0 auto; }
.box {
  display: flex; align-items: center;
  background: var(--panel); border: 1px solid var(--border);
  border-radius: 16px; padding: 4px 8px 4px 14px;
  box-shadow: var(--shadow); backdrop-filter: blur(10px);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.box:focus-within { border-color: var(--accent); box-shadow: var(--shadow-hover); }
.glass { font-size: 16px; opacity: 0.7; margin-right: 10px; }
.kw {
  flex: 1; min-width: 0; border: none; outline: none; background: transparent;
  color: var(--text); font-size: 15px; padding: 10px 0;
}
.kw::placeholder { color: var(--text-soft); }
.hint { font-size: 12px; color: var(--accent); white-space: nowrap; }
.clear {
  border: none; background: var(--bg-soft); color: var(--text-soft);
  width: 22px; height: 22px; border-radius: 50%; cursor: pointer; margin-left: 6px; flex: none;
}
.engines {
  display: flex; gap: 2px; flex: none; margin-left: 8px;
  padding-left: 10px; border-left: 1px solid var(--border);
}
.engine {
  border: none; background: transparent; color: var(--text-soft);
  font-size: 12.5px; padding: 5px 9px; border-radius: 9px; cursor: pointer;
  transition: all 0.15s; white-space: nowrap;
}
.engine:hover { color: var(--accent); background: var(--accent-soft); }
.engine.active {
  color: #fff; background: linear-gradient(135deg, var(--accent), var(--accent-2));
}

/* ===== 本站搜索结果面板 ===== */
.panel {
  position: absolute; left: 0; right: 0; top: calc(100% + 8px); z-index: 60;
  padding: 6px; border-radius: 14px;
  background: var(--panel-solid); border: 1px solid var(--border);
  box-shadow: var(--shadow-hover);
  max-height: min(60vh, 420px); overflow: auto;
}
.prow {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 8px 10px; border: none; border-radius: 10px;
  background: transparent; color: var(--text); cursor: pointer; text-align: left;
}
.prow.active, .prow:hover { background: var(--accent-soft); }
.pico {
  flex: none; width: 26px; height: 26px; border-radius: 8px; overflow: hidden;
  background: var(--bg-soft); display: flex; align-items: center; justify-content: center;
}
.pico img { width: 16px; height: 16px; object-fit: contain; }
.pico .fb { font-size: 12px; font-weight: 700; color: var(--accent); }
.ptxt { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
/* 站点名可很长:自身收缩并省略,留出后面域名和分类胶囊的位置 */
.ptxt b { font-size: 14px; flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ptxt i {
  font-style: normal; font-size: 12px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.pcat {
  flex: none; font-size: 11.5px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 999px; padding: 2px 8px; white-space: nowrap;
}
.pcat-ic { width: 12px; height: 12px; object-fit: contain; vertical-align: -2px; margin-right: 2px; }
.pgo { flex: none; color: var(--text-soft); font-size: 12px; }
.pfoot {
  padding: 6px 10px 2px; font-size: 11.5px; color: var(--text-soft);
  border-top: 1px dashed var(--border); margin-top: 4px;
}
.pempty { padding: 14px 10px; font-size: 13px; color: var(--text-soft); text-align: center; }

@media (max-width: 880px) {
  .engine { padding: 5px 7px; font-size: 12px; }
  .engines { margin-left: 6px; padding-left: 8px; }
  .hint { display: none; }
  .pcat { display: none; }
}

/* 手机:搜索引擎改成输入框右侧的自定义下拉框 */
.engine-dd { display: none; position: relative; flex: none; width: 86px; margin-left: 6px; }
.engine-trigger {
  width: 100%; height: 30px; display: flex; align-items: center; justify-content: space-between;
  gap: 3px; padding: 0 7px; border-radius: 9px;
  border: 1px solid var(--border); background: var(--bg-soft);
  color: var(--text); font-size: 12.5px; cursor: pointer;
  transition: border-color 0.15s, background 0.15s, color 0.15s;
}
.engine-trigger:hover, .engine-trigger.open {
  border-color: var(--accent); color: var(--accent); background: var(--accent-soft);
}
.engine-cur { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.engine-trigger .arrow { flex: none; transition: transform 0.2s; }
.engine-trigger.open .arrow { transform: rotate(180deg); }
.engine-panel {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 70;
  min-width: 124px; padding: 5px; border-radius: 12px;
  background: var(--panel-solid); border: 1px solid var(--border);
  box-shadow: var(--shadow-hover); backdrop-filter: blur(10px);
}
.engine-opt {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 10px; border: 0; border-radius: 8px; background: transparent;
  color: var(--text); font-size: 13px; cursor: pointer; text-align: left;
  transition: background 0.15s, color 0.15s;
}
.engine-opt:hover { background: var(--accent-soft); }
.engine-opt.active { color: var(--accent); font-weight: 600; background: var(--accent-soft); }
.engine-opt-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tick { font-size: 11px; flex: none; }
.dd-enter-active, .dd-leave-active { transition: opacity 0.14s, transform 0.14s; }
.dd-enter-from, .dd-leave-to { opacity: 0; transform: translateY(-4px); }

@media (max-width: 640px) {
  .box { padding: 4px 8px 4px 12px; border-radius: 14px; }
  .glass { margin-right: 8px; }
  .kw { flex: 1 1 90px; font-size: 14px; padding: 9px 0; }
  .clear { margin-left: 2px; }
  .engines { display: none; }
  .engine-dd { display: block; }
  .panel { max-height: 55vh; }
}
</style>
