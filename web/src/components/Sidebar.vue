<script setup>
import { store, showToast } from '../store.js';
import { api } from '../api.js';
import AdZone from './AdZone.vue';

function jump(id) {
  store.activeCategoryId = id;
  const el = document.getElementById(`cat-${id}`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 我的收藏:有区块则滚动定位;否则提示怎么收藏
function jumpFav() {
  store.activeCategoryId = 'favorites';
  const el = document.getElementById('cat-favorites');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    showToast('还没有收藏:把鼠标放到网站卡片上,点右上角 ☆ 即可收藏');
  }
}

// 管理员:拖拽排序分类
let dragId = '';
function onDragStart(e, cat) {
  dragId = cat._id;
  e.dataTransfer.effectAllowed = 'move';
}
function onDrop(e, target) {
  e.preventDefault();
  if (!dragId || dragId === target._id) return;
  const list = [...store.categories];
  const from = list.findIndex((c) => c._id === dragId);
  const to = list.findIndex((c) => c._id === target._id);
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  store.categories = list;
  api.reorderCategories(list.map((c, i) => ({ _id: c._id, order: i })))
    .then(() => showToast('分类顺序已保存'))
    .catch((err) => showToast(err.message));
  dragId = '';
}
</script>

<template>
  <aside class="sidebar">
    <nav class="cats">
      <button
        class="cat" :class="{ active: store.activeCategoryId === 'favorites' }"
        title="我的收藏(浏览器本地)"
        @click="jumpFav"
      >
        <span class="ic">🌟</span>
        <span class="nm">我的收藏</span>
        <span class="cnt" v-if="store.favIds.length">{{ store.favIds.length }}</span>
      </button>
      <button
        v-for="cat in store.categories"
        :key="cat._id"
        class="cat"
        :class="{ active: store.activeCategoryId === cat._id }"
        :draggable="store.isAdmin"
        @click="jump(cat._id)"
        @dragstart="onDragStart($event, cat)"
        @dragover.prevent
        @drop="onDrop($event, cat)"
        :title="store.isAdmin ? '点击跳转,拖拽可排序' : cat.description"
      >
        <span class="ic">{{ cat.icon }}</span>
        <span class="nm">{{ cat.name }}</span>
        <span class="cnt">{{ cat.siteCount }}</span>
      </button>
    </nav>
    <AdZone position="sidebar" />
  </aside>
</template>

<style scoped>
.sidebar {
  position: sticky; top: 86px; align-self: flex-start;
  width: 190px; flex: none; max-height: calc(100vh - 110px); overflow-y: auto;
}
.cats { display: flex; flex-direction: column; gap: 4px; }
.cat {
  /* 统一字重,避免 active 切换时文本宽度变化造成抖动 */
  display: flex; align-items: center; gap: 9px;
  width: 100%; padding: 9px 12px; border: none; border-radius: 11px;
  background: transparent; color: var(--text); font-size: 14px; font-weight: 500; cursor: pointer;
  text-align: left; transition: background 0.15s;
}
.cat:hover { background: var(--accent-soft); }
.cat.active {
  background: var(--accent-soft); color: var(--accent);
}
.ic { width: 20px; text-align: center; }
.nm { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cnt {
  font-size: 11px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 8px; padding: 1px 7px;
}

@media (max-width: 880px) {
  .sidebar { display: none; }
}
</style>
