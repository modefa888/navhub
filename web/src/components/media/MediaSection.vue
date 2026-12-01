<script setup>
import { computed, ref } from 'vue';
import { store } from '../../store.js';
import MediaCard from './MediaCard.vue';
import AdMediaCard from '../ads/AdMediaCard.vue';
import { isAdVisible } from '../../composables/useAdClose.js';
import { slotOf } from '../../utils/adSlot.js';
import { cardAdOnPage } from '../../utils/cardAdScope.js';

// 首页影视区:每个影视一级分类一个区块(区块顺序由后台分类页混排决定)
const props = defineProps({
  catName: { type: String, required: true },
  meta: { type: Object, default: () => ({}) },
});
const activeSub = ref('');

const medias = computed(() => store.medias.filter((m) => (m.category || '') === props.catName));

// 影视模拟卡片广告:与 APP 共用 appcard 类型 + appinline 位置,appCategory 指向影视分类名。
// 只让目标确实是影视分类的广告进入本区块,避免 APP/文章 的卡片串进来。
const mediaCatNames = computed(() => {
  const set = new Set(store.mediaCategories.map((c) => c.name));
  store.medias.forEach((m) => { if (m.category) set.add(m.category); });
  return [...set];
});
const cardAds = computed(() =>
  store.ads
    .filter((a) => a.type === 'appcard' && a.position === 'appinline' && isAdVisible(a) && cardAdOnPage(a, 'home'))
    .filter((a) => a.appCategory && mediaCatNames.value.includes(a.appCategory) && a.appCategory === props.catName)
);

// 影视卡片 + 广告卡片合并,按稳定随机位置插入
const gridItems = computed(() => {
  const arr = list.value.map((m) => ({ kind: 'media', data: m, key: 'm-' + m._id }));
  cardAds.value.forEach((ad, i) => {
    const at = Math.min(arr.length, Math.floor(slotOf(ad._id) * (arr.length + 1)) + i);
    arr.splice(at, 0, { kind: 'ad', data: ad, key: 'ad-' + ad._id });
  });
  return arr;
});

const show = computed(() => !store.keyword.trim() && (medias.value.length > 0 || cardAds.value.length > 0));

const cats = computed(() => {
  const list = [...new Set(medias.value.map((m) => m.subcategory).filter(Boolean))];
  const catId = String(props.meta?._id || '');
  const order = new Map(
    store.mediaSubcats
      .filter((s) => String(s.category?._id || s.category) === catId)
      .map((s, i) => [s.name, s.order ?? i])
  );
  return list.sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999));
});

const list = computed(() =>
  activeSub.value ? medias.value.filter((m) => m.subcategory === activeSub.value) : medias.value
);
</script>

<template>
  <section v-if="show" class="section media-section" :id="`cat-mediacat:${catName}`" :data-cat-id="`mediacat:${catName}`">
    <header class="head">
      <span class="ic">
        <img v-if="meta.icon" :src="meta.icon" alt="" class="ic-img" referrerpolicy="no-referrer" />
        <template v-else>{{ meta.emoji || '🎬' }}</template>
      </span>
      <h2>{{ catName }}</h2>
      <span class="desc">{{ medias.length }} 部影视 · 点击查看详情与分享链接</span>
    </header>

    <div v-if="cats.length" class="chips-row">
      <button class="chip" :class="{ on: !activeSub }" @click="activeSub = ''">全部</button>
      <button
        v-for="c in cats" :key="c" class="chip" :class="{ on: activeSub === c }"
        @click="activeSub = activeSub === c ? '' : c"
      >{{ c }}</button>
    </div>

    <div v-if="gridItems.length" class="media-grid">
      <template v-for="it in gridItems" :key="it.key">
        <MediaCard v-if="it.kind === 'media'" :media="it.data" />
        <AdMediaCard v-else :ad="it.data" />
      </template>
    </div>
    <div v-else class="empty">「{{ activeSub || '全部' }}」下还没有影视分享</div>
  </section>
</template>

<style scoped>
.section { margin-bottom: 34px; }
.head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.ic { font-size: 20px; display: inline-flex; align-items: center; }
.ic-img { width: 20px; height: 20px; border-radius: 5px; object-fit: cover; display: block; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }
.chips-row { display: flex; flex-wrap: wrap; gap: 8px; margin: -4px 0 14px; }
.chip {
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text-soft);
  border-radius: 999px; padding: 5px 12px; font-size: 12.5px; cursor: pointer; transition: all 0.15s;
}
.chip:hover { color: var(--accent); border-color: var(--accent-soft); }
.chip.on { color: #fff; border-color: transparent; background: linear-gradient(135deg, var(--accent), var(--accent-2)); }
.media-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }
.empty {
  padding: 22px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}
@media (max-width: 640px) {
  .head { gap: 8px; margin-bottom: 10px; align-items: center; }
  .ic { font-size: 17px; }
  h2 { font-size: 16px; white-space: nowrap; }
  .desc { font-size: 11.5px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
</style>
