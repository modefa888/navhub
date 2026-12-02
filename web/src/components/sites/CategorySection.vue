<script setup>
import { ref, computed, watch } from 'vue';
import { store, showToast } from '../../store.js';
import { api } from '../../api.js';
import SiteCard from './SiteCard.vue';
import AdCard from '../ads/AdCard.vue';
import { isAdVisible } from '../../composables/useAdClose.js';
import { slotOf } from '../../utils/adSlot.js';
import { cardAdOnPage } from '../../utils/cardAdScope.js';

const props = defineProps({ category: { type: Object, required: true } });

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

// 关键词过滤后的本站网站
const kwList = computed(() => {
  const kw = store.keyword.trim().toLowerCase();
  const catId = props.category._id;
  return store.visibleSites.filter((s) => {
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

// 二级分类:自由文本,按当前分类下的网站聚合出筛选标签
const activeSub = ref('');
const subs = computed(() => [...new Set(kwList.value.map((s) => s.subcategory).filter(Boolean))]);
const list = computed(() =>
  activeSub.value ? kwList.value.filter((s) => s.subcategory === activeSub.value) : kwList.value
);
// 切换分类/搜索后若当前二级分类已不存在,自动回到「全部」
watch([subs, () => props.category._id], () => {
  if (activeSub.value && !subs.value.includes(activeSub.value)) activeSub.value = '';
});

// 模拟卡片广告:混入本分类的网站网格;搜索时只要本分类还有匹配结果就照常混入,已关闭的不再占位
const cardAds = computed(() => {
  if (store.keyword.trim() && !list.value.length) return [];
  return store.ads.filter((a) => a.type === 'card' && a.afterCategory === props.category._id && isAdVisible(a) && cardAdOnPage(a, 'home'));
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
      <span class="ic">
        <img v-if="category.image" :src="category.image" alt="" class="ic-img" referrerpolicy="no-referrer" />
        <template v-else>{{ category.icon }}</template>
      </span>
      <h2>{{ category.name }}</h2>
      <span class="desc">{{ category.description }}</span>
    </header>

    <!-- 二级分类筛选 -->
    <div v-if="subs.length > 1" class="sub-row">
      <button class="sub-chip" :class="{ on: !activeSub }" @click="activeSub = ''">全部</button>
      <button
        v-for="c in subs" :key="c" class="sub-chip" :class="{ on: activeSub === c }"
        @click="activeSub = activeSub === c ? '' : c"
      >{{ c }}</button>
    </div>
    <div
      v-if="cardItems.length" class="grid"
      @dragover.prevent="$event.currentTarget.classList.add('drag-over')"
      @dragleave="$event.currentTarget.classList.remove('drag-over')"
      @drop="onGridDrop"
    >
      <template v-for="item in cardItems" :key="item.key">
        <SiteCard v-if="item.kind === 'site'" :site="item.data" @drop-on="(e, t) => onCardDrop(e, t)" />
        <AdCard v-else :ad="item.data" kind="site" />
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
.ic-img { width: 22px; height: 22px; object-fit: contain; vertical-align: -4px; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }

@media (max-width: 640px) {
  /* 吸顶:顶栏 + 分类 chips 的高度,跳转锚点不被遮挡 */
  .section { scroll-margin-top: calc(var(--topbar-h, 0px) + 56px); }
  .head { gap: 8px; margin-bottom: 10px; align-items: center; }
  .ic { font-size: 17px; }
  h2 { font-size: 16px; white-space: nowrap; }
  .desc {
    font-size: 11.5px; min-width: 0;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
}

/* 二级分类筛选 */
.sub-row { display: flex; flex-wrap: wrap; gap: 7px; margin: -6px 0 12px; }
.sub-chip {
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text-soft);
  border-radius: 999px; padding: 3px 10px; font-size: 12px; cursor: pointer;
  transition: all 0.15s;
}
.sub-chip:hover { color: var(--accent); border-color: var(--accent-soft); }
.sub-chip.on {
  color: #fff; border-color: transparent;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
}
</style>
