<script setup>
import { computed } from 'vue';
import { store, persistFavs } from '../store.js';
import SiteCard from './SiteCard.vue';

// 按收藏顺序(新收藏在前)取站点数据;已被管理员删除的站点自动跳过
const favSites = computed(() => {
  const kw = store.keyword.trim().toLowerCase();
  return store.favIds
    .map((id) => store.sites.find((s) => s._id === id))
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
  <!-- 有收藏才显示;搜索时只显示匹配的收藏,无匹配则隐藏区块 -->
  <section v-if="favSites.length" id="cat-favorites" class="section" data-cat-id="favorites">
    <header class="head">
      <span class="ic">🌟</span>
      <h2>我的收藏</h2>
      <span class="desc">浏览器本地保存,仅本机可见 · 拖拽卡片可排序</span>
    </header>
    <div
      v-if="favSites.length" class="grid"
      @dragover.prevent="$event.currentTarget.classList.add('drag-over')"
      @dragleave="$event.currentTarget.classList.remove('drag-over')"
      @drop="onGridDrop"
    >
      <SiteCard v-for="s in favSites" :key="s._id" :site="s" can-drag @drop-on="(e, t) => onCardDrop(e, t)" />
    </div>
  </section>
</template>

<style scoped>
.section { margin-bottom: 34px; scroll-margin-top: 88px; }
.head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.ic { font-size: 20px; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }
</style>
