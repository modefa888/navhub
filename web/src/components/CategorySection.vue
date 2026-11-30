<script setup>
import { computed } from 'vue';
import { store, showToast } from '../store.js';
import { api } from '../api.js';
import SiteCard from './SiteCard.vue';
import AdCard from './AdCard.vue';
import { isAdVisible } from '../composables/useAdClose.js';
import { slotOf } from '../utils/adSlot.js';

const props = defineProps({ category: { type: Object, required: true } });
defineEmits(['add']);

// 管理员:在分类内拖拽排序网站。targetSite 为空表示放到末尾
function reorder(draggedId, targetSite) {
  const catList = store.sites.filter((s) => (s.category?._id || s.category) === props.category._id);
  const from = catList.findIndex((s) => s._id === draggedId);
  if (from === -1) {
    showToast('暂不支持跨分类拖拽,请在管理面板中修改分类');
    return;
  }
  let to = targetSite ? catList.findIndex((s) => s._id === targetSite._id) : catList.length - 1;
  if (to === -1) to = catList.length - 1;
  if (from === to) return;
  const [moved] = catList.splice(from, 1);
  catList.splice(to, 0, moved);
  // 更新全局数据并持久化顺序
  store.sites = [
    ...store.sites.filter((s) => (s.category?._id || s.category) !== props.category._id),
    ...catList.map((s, i) => ({ ...s, order: i })),
  ];
  api.reorderSites(catList.map((s, i) => ({ _id: s._id, order: i })))
    .then(() => showToast('顺序已保存'))
    .catch((err) => showToast(err.message));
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

const list = computed(() => {
  const kw = store.keyword.trim().toLowerCase();
  const catId = props.category._id;
  return store.sites.filter((s) => {
    if ((s.category?._id || s.category) !== catId) return false;
    if (!kw) return true;
    return (
      s.name.toLowerCase().includes(kw) ||
      (s.description || '').toLowerCase().includes(kw) ||
      s.url.toLowerCase().includes(kw) ||
      (s.tags || []).some((t) => t.toLowerCase().includes(kw))
    );
  });
});

// 模拟卡片广告:混入本分类的网站网格;搜索时只要本分类还有匹配结果就照常混入,已关闭的不再占位
const cardAds = computed(() => {
  if (store.keyword.trim() && !list.value.length) return [];
  return store.ads.filter((a) => a.type === 'card' && a.afterCategory === props.category._id && isAdVisible(a));
});

// 网站卡片与广告卡片合并为一个列表,广告按随机位置插入(不再固定排在末尾)
const cardItems = computed(() => {
  const items = list.value.map((site) => ({ kind: 'site', data: site, key: 's-' + site._id }));
  const count = items.length;
  cardAds.value.forEach((ad, i) => {
    const at = Math.min(items.length, Math.floor(slotOf(ad._id) * (count + 1)) + i);
    items.splice(at, 0, { kind: 'ad', data: ad, key: 'a-' + ad._id });
  });
  return items;
});
</script>

<template>
  <!-- 搜索时隐藏无匹配的区块 -->
  <section v-if="cardItems.length || !store.keyword.trim()" :id="`cat-${category._id}`" class="section">
    <header class="head">
      <span class="ic">{{ category.icon }}</span>
      <h2>{{ category.name }}</h2>
      <span class="desc">{{ category.description }}</span>
      <button v-if="store.isAdmin" class="btn small add" @click="$emit('add', category)">＋ 添加网站</button>
    </header>
    <div
      v-if="cardItems.length" class="grid"
      @dragover.prevent="$event.currentTarget.classList.add('drag-over')"
      @dragleave="$event.currentTarget.classList.remove('drag-over')"
      @drop="onGridDrop"
    >
      <template v-for="item in cardItems" :key="item.key">
        <SiteCard v-if="item.kind === 'site'" :site="item.data" @drop-on="(e, t) => onCardDrop(e, t)" />
        <AdCard v-else :ad="item.data" />
      </template>
    </div>
    <div v-else class="empty">{{ store.keyword ? '该分类下无匹配网站' : '还没有网站,快去添加吧' }}</div>
  </section>
</template>

<style scoped>
.section { margin-bottom: 34px; scroll-margin-top: 88px; }
.head {
  display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px;
}
.ic { font-size: 20px; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }
.add { margin-left: auto; }
</style>
