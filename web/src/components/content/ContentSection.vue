<script setup>
import { computed, ref } from 'vue';
import { store } from '../../store.js';
import AdCard from '../ads/AdCard.vue';
import { isAdVisible } from '../../composables/useAdClose.js';
import { slotOf } from '../../utils/adSlot.js';
import { cardAdOnPage } from '../../utils/cardAdScope.js';
import { CONTENT_KINDS } from './contentConfig.js';

// 首页内容区:文章与图书结构完全相同,差异(数据集合/卡片/文案/class)由配置注入。
const props = defineProps({
  kind: { type: String, required: true },
  catName: { type: String, required: true },
  meta: { type: Object, default: () => ({}) },
});
const cfg = CONTENT_KINDS[props.kind];
const activeSub = ref('');

const items = computed(() => store[cfg.storeKey].filter((a) => (a.category || '') === props.catName));

// 模拟卡片广告:与 APP/影视共用 appcard + appinline,appCategory 指向本模块分类名。
// 只让目标确实是本模块分类的广告进入本区块,避免其它模块的卡片串进来。
const catNames = computed(() => {
  const set = new Set(store[cfg.catKey].map((c) => c.name));
  store[cfg.storeKey].forEach((a) => { if (a.category) set.add(a.category); });
  return [...set];
});
const cardAds = computed(() =>
  store.ads
    .filter((a) => a.type === 'appcard' && a.position === 'appinline' && isAdVisible(a) && cardAdOnPage(a, 'home'))
    .filter((a) => a.appCategory && catNames.value.includes(a.appCategory) && a.appCategory === props.catName)
);

// 内容卡片 + 广告卡片合并,按稳定随机位置插入
const list = computed(() =>
  activeSub.value ? items.value.filter((a) => a.subcategory === activeSub.value) : items.value
);
const gridItems = computed(() => {
  const arr = list.value.map((a) => ({ kind: 'content', data: a, key: 'a-' + a._id }));
  cardAds.value.forEach((ad, i) => {
    const at = Math.min(arr.length, Math.floor(slotOf(ad._id) * (arr.length + 1)) + i);
    arr.splice(at, 0, { kind: 'ad', data: ad, key: 'ad-' + ad._id });
  });
  return arr;
});

const show = computed(() => !store.keyword.trim() && (items.value.length > 0 || cardAds.value.length > 0));

const cats = computed(() => {
  const names = [...new Set(items.value.map((a) => a.subcategory).filter(Boolean))];
  const catId = String(props.meta?._id || '');
  const order = new Map(
    store[cfg.subKey]
      .filter((s) => String(s.category?._id || s.category) === catId)
      .map((s, i) => [s.name, s.order ?? i])
  );
  return names.sort((a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999));
});
</script>

<template>
  <section v-if="show" class="section" :class="cfg.sectionClass"
    :id="`cat-${cfg.sectionType}:${catName}`" :data-cat-id="`${cfg.sectionType}:${catName}`">
    <header class="head">
      <span class="ic">
        <img v-if="meta.icon" :src="meta.icon" alt="" class="ic-img" referrerpolicy="no-referrer" />
        <template v-else>{{ meta.emoji || cfg.emoji }}</template>
      </span>
      <h2>{{ catName }}</h2>
      <span class="desc">{{ items.length }} 篇{{ cfg.label }} · 点击阅读全文</span>
    </header>

    <div v-if="cats.length" class="chips-row">
      <button class="chip" :class="{ on: !activeSub }" @click="activeSub = ''">全部</button>
      <button
        v-for="c in cats" :key="c" class="chip" :class="{ on: activeSub === c }"
        @click="activeSub = activeSub === c ? '' : c"
      >{{ c }}</button>
    </div>

    <div v-if="gridItems.length" class="content-grid" :class="cfg.gridClass">
      <template v-for="it in gridItems" :key="it.key">
        <component :is="cfg.Card" v-if="it.kind === 'content'" v-bind="{ [cfg.cardProp]: it.data }" />
        <AdCard v-else :ad="it.data" :kind="cfg.kind" />
      </template>
    </div>
    <div v-else class="empty">「{{ activeSub || '全部' }}」下还没有{{ cfg.label }}</div>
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
.content-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }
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
