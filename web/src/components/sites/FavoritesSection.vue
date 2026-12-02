<script setup>
import { ref, computed, nextTick } from 'vue';
import {
  store, persistFavs, showToast,
  findFavSite, addCustomFav, normalizeSiteUrl,
} from '../../store.js';
import SiteCard from './SiteCard.vue';

// 按收藏顺序(新收藏在前)取站点数据;已被管理员删除的站点自动跳过
const favSites = computed(() => {
  const kw = store.keyword.trim().toLowerCase();
  return store.favIds
    .map((id) => findFavSite(id))
    .filter(Boolean)
    .filter((s) => {
      if (!kw) return true;
      return (
        s.name.toLowerCase().includes(kw) ||
        (s.description || '').toLowerCase().includes(kw) ||
        s.url.toLowerCase().includes(kw) ||
        (s.tags || []).some((t) => t.toLowerCase().includes(kw))
      );
    });
});

/* ===== 添加收藏(纯本地):从站内已有网站里挑一个加进来 ===== */
const pickerOpen = ref(false);
const keyword = ref('');
const customName = ref('');
const inputRef = ref(null);

// 输入的内容本身是个网址 → 可以「直接收藏」,站内没有也没关系
const urlPreview = computed(() => normalizeSiteUrl(keyword.value));
const hostPreview = computed(() => {
  try { return new URL(urlPreview.value).hostname.replace(/^www\./i, ''); } catch { return ''; }
});

const hostOf = (url) => String(url || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');

// 候选:未被收藏的站内网站,按关键词过滤
const candidates = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  const rest = store.visibleSites.filter((s) => !store.favIds.includes(s._id));
  if (!kw) return rest.slice(0, 8);
  return rest
    .filter(
      (s) =>
        s.name.toLowerCase().includes(kw) ||
        s.url.toLowerCase().includes(kw) ||
        hostOf(s.url).toLowerCase().includes(kw) ||
        (s.tags || []).some((t) => t.toLowerCase().includes(kw))
    )
    .slice(0, 8);
});

async function openPicker() {
  keyword.value = '';
  customName.value = '';
  pickerOpen.value = true;
  await nextTick();
  inputRef.value?.focus?.();
}
// 直接收藏粘贴的网址(只写本地)
function addDirect() {
  const item = addCustomFav(keyword.value, customName.value);
  if (!item) return showToast('网址格式不正确,请检查后再试');
  showToast(`已添加「${item.name}」到我的收藏`);
  pickerOpen.value = false;
}
function addFav(s) {
  if (store.favIds.includes(s._id)) return showToast('已经在收藏里了');
  store.favIds.unshift(s._id);
  persistFavs();
  showToast(`已添加「${s.name}」到我的收藏`);
  pickerOpen.value = false;
}

/* ===== 拖拽排序(浏览器本地):仅重排本区收藏,新顺序立即持久化 ===== */
function reorder(draggedId, targetSite) {
  const from = store.favIds.indexOf(draggedId);
  let to = targetSite ? store.favIds.indexOf(targetSite._id) : store.favIds.length - 1;
  if (from === -1 || to === -1 || from === to) return;
  const [moved] = store.favIds.splice(from, 1);
  store.favIds.splice(to, 0, moved);
  persistFavs();
}
function onCardDrop(e, targetSite) {
  const draggedId = e.dataTransfer.getData('text/site-id');
  if (draggedId) reorder(draggedId, targetSite);
}
function onGridDrop(e) {
  const draggedId = e.dataTransfer.getData('text/site-id');
  e.currentTarget.classList.remove('drag-over');
  if (draggedId) reorder(draggedId, null);
}
</script>

<template>
  <!-- 搜索时只显示匹配的收藏,无匹配则隐藏区块;没收藏时也保留入口 -->
  <section
    v-if="favSites.length || !store.keyword.trim()"
    id="cat-favorites" class="section" data-cat-id="favorites"
  >
    <header class="head">
      <span class="ic">🌟</span>
      <h2>我的收藏</h2>
      <span class="desc">浏览器本地保存,仅本机可见 · 拖拽卡片可排序</span>
      <button class="btn small add" @click="openPicker">＋ 添加网站</button>
    </header>

    <div
      v-if="favSites.length" class="grid"
      @dragover.prevent="$event.currentTarget.classList.add('drag-over')"
      @dragleave="$event.currentTarget.classList.remove('drag-over')"
      @drop="onGridDrop"
    >
      <SiteCard v-for="s in favSites" :key="s._id" :site="s" can-drag @drop-on="(e, t) => onCardDrop(e, t)" />
    </div>
    <div v-else class="empty">
      还没有收藏 · 点右上角「＋ 添加网站」从站内挑一个,或把鼠标放到卡片上点 ☆
    </div>
  </section>

  <!-- 添加收藏:只写入本地,不经过后端 -->
  <div v-if="pickerOpen" class="overlay" @click.self="pickerOpen = false">
    <div class="modal fav-modal">
      <h3>添加到我的收藏</h3>
      <input
        ref="inputRef" v-model="keyword" class="input"
        placeholder="粘贴网址,或输入站名搜索,如 github.com / 知乎"
      />
      <p class="hint">收藏只保存在本浏览器,无需管理员权限;站内没有的网址也能直接收藏</p>

      <!-- 输入的是网址:直接收藏(不要求站内存在) -->
      <div v-if="urlPreview" class="direct">
        <div class="direct-row">
          <span class="thumb">＋</span>
          <span class="meta">
            <b>直接收藏 {{ hostPreview }}</b>
            <em>{{ urlPreview }}</em>
          </span>
        </div>
        <div class="direct-actions">
          <input
            v-model="customName" class="input"
            :placeholder="`名称(可选,默认「${hostPreview}」)`" maxlength="60"
            @keydown.enter.prevent="addDirect"
          />
          <button class="btn primary" @click="addDirect">添加到收藏</button>
        </div>
      </div>

      <p v-if="urlPreview && candidates.length" class="hint">或从站内已有的同名网站里选一个:</p>
      <div class="pick-list">
        <button v-for="s in candidates" :key="s._id" class="pick" @click="addFav(s)">
          <span class="thumb">
            <img v-if="s.icon" :src="s.icon" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="fb">{{ (s.name || '?').charAt(0).toUpperCase() }}</span>
          </span>
          <span class="meta">
            <b>{{ s.name }}</b>
            <em>{{ hostOf(s.url) }}</em>
          </span>
          <span class="plus">＋</span>
        </button>
        <div v-if="!candidates.length" class="empty">
          {{ store.sites.length ? '站内没有匹配的网站' : '网站列表还没加载完成' }}
        </div>
      </div>

      <div class="actions">
        <button class="btn" @click="pickerOpen = false">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.section { margin-bottom: 34px; scroll-margin-top: 88px; }
.head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.ic { font-size: 20px; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }
.add { margin-left: auto; align-self: center; }

/* 手机:说明文案太占空间,隐藏;标题与按钮保持同一行 */
@media (max-width: 640px) {
  .section { scroll-margin-top: calc(var(--topbar-h, 0px) + 56px); }
  .head { gap: 8px; margin-bottom: 10px; align-items: center; }
  .ic { font-size: 17px; }
  h2 { font-size: 16px; white-space: nowrap; }
  .desc { display: none; }
  .add { font-size: 12px; padding: 4px 9px; }
}
.empty {
  padding: 22px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}

/* 直接收藏网址 */
.direct {
  margin: 2px 0 10px; padding: 10px;
  border: 1px dashed var(--accent-soft); border-radius: 12px;
  background: var(--accent-soft);
}
.direct-row { display: flex; align-items: center; gap: 10px; }
.direct-row .meta { display: flex; flex-direction: column; min-width: 0; }
.direct-row .meta b { font-size: 13.5px; }
.direct-row .meta em {
  font-style: normal; font-size: 12px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.direct-actions { display: flex; gap: 8px; margin-top: 8px; }
.direct-actions .input { flex: 1; min-width: 0; }

/* 添加收藏弹窗 */
.fav-modal { width: 440px; max-width: 92vw; }
.fav-modal .hint { margin: 8px 0 12px; font-size: 12.5px; color: var(--text-soft); }
.pick-list {
  max-height: 320px; overflow-y: auto;
  display: flex; flex-direction: column; gap: 6px;
}
.pick {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px;
  background: var(--panel-solid); color: var(--text); cursor: pointer; text-align: left;
  transition: border-color 0.15s, background 0.15s;
}
.pick:hover { border-color: var(--accent); background: var(--accent-soft); }
.thumb {
  width: 28px; height: 28px; flex: none; border-radius: 8px; overflow: hidden;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--bg-soft); font-size: 12px; font-weight: 700;
}
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pick .meta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.pick .meta b { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pick .meta em { font-style: normal; font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.plus { flex: none; color: var(--accent); font-size: 15px; }
</style>
