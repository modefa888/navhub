<script setup>
import { ref, computed } from 'vue';
import { store } from '../../store.js';
import AppCard from './AppCard.vue';
import AdCard from '../ads/AdCard.vue';
import { isAdVisible } from '../../composables/useAdClose.js';
import { slotOf } from '../../utils/adSlot.js';
import { cardAdOnPage } from '../../utils/cardAdScope.js';

// 首页 APP 区:每个 APP 一级分类一个区块(区块先后顺序由分类页混排决定)
const props = defineProps({
  catName: { type: String, required: true },  // APP 一级分类名
  meta: { type: Object, default: () => ({}) }, // 分类目录信息(emoji / 图标 / 描述)
});

const activeSub = ref(''); // 选中的二级分类

const apps = computed(() => store.apps.filter((a) => (a.category || 'APP 推荐') === props.catName));

// APP 模拟卡片广告:混入本分类的 APP 网格;未指定分类或分类已删除的旧数据回退到第一个 APP 分类
const appCatNames = computed(() => {
  const set = new Set(store.appCategories.map((c) => c.name));
  store.apps.forEach((a) => { if (a.category) set.add(a.category); });
  return [...set];
});
const firstAppCat = computed(() => appCatNames.value[0] || 'APP 推荐');
const cardAds = computed(() =>
  store.ads
    .filter((a) => a.type === 'appcard' && a.position === 'appinline' && isAdVisible(a) && cardAdOnPage(a, 'home'))
    .filter((a) => {
      // 目标分类必须是真实存在的 APP 分类:影视/文章等其它分类页复用了 appcard 类型,
      // 不能让它们在首页回退到第一个 APP 分类而错误显示
      if (a.appCategory && !appCatNames.value.includes(a.appCategory)) return false;
      const target = a.appCategory || firstAppCat.value;
      return target === props.catName;
    })
);

// APP 卡片与广告卡片合并为一个列表,广告按随机位置插入
const gridItems = computed(() => {
  const arr = list.value.map((a) => ({ kind: 'app', data: a, key: 'a-' + a._id }));
  cardAds.value.forEach((ad, i) => {
    const at = Math.min(arr.length, Math.floor(slotOf(ad._id) * (arr.length + 1)) + i);
    arr.splice(at, 0, { kind: 'ad', data: ad, key: 'ad-' + ad._id });
  });
  return arr;
});

const show = computed(() => !store.keyword.trim() && (apps.value.length > 0 || cardAds.value.length > 0));

// 二级分类 chips:按分类目录里的排序号排列(后台可调整)
const cats = computed(() => {
  const list = [...new Set(apps.value.map((a) => a.subcategory).filter(Boolean))];
  const catId = String(props.meta?._id || '');
  const order = new Map(
    store.appSubcats
      .filter((s) => String(s.category?._id || s.category) === catId)
      .map((s, i) => [s.name, s.order ?? i])
  );
  return list.sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999));
});

const list = computed(() =>
  activeSub.value ? apps.value.filter((a) => a.subcategory === activeSub.value) : apps.value
);
</script>

<template>
  <section
    v-if="show" class="section app-section"
    :id="`cat-appcat:${catName}`" :data-cat-id="`appcat:${catName}`"
  >
    <!-- 一级:区块标题 -->
    <header class="head">
      <span class="ic">
        <img v-if="meta.icon" :src="meta.icon" alt="" class="ic-img" referrerpolicy="no-referrer" />
        <template v-else>{{ meta.emoji || '📱' }}</template>
      </span>
      <h2>{{ catName }}</h2>
      <span class="desc">{{ apps.length }} 个应用 · 支持多张运行截图预览</span>
    </header>

    <!-- 二级:APP 分类筛选 -->
    <div v-if="cats.length" class="chips-row">
      <button class="chip" :class="{ on: !activeSub }" @click="activeSub = ''">全部</button>
      <button
        v-for="c in cats" :key="c" class="chip" :class="{ on: activeSub === c }"
        @click="activeSub = activeSub === c ? '' : c"
      >{{ c }}</button>
    </div>

    <div v-if="gridItems.length" class="app-grid">
      <template v-for="it in gridItems" :key="it.key">
        <AppCard v-if="it.kind === 'app'" :app="it.data" />
        <AdCard v-else :ad="it.data" kind="app" />
      </template>
    </div>
    <div v-else class="empty">「{{ activeSub || '全部' }}」下还没有 APP</div>
  </section>
</template>

<style scoped>
.section { margin-bottom: 34px; }
.head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.ic { font-size: 20px; display: inline-flex; align-items: center; }
.ic-img { width: 20px; height: 20px; border-radius: 5px; object-fit: cover; display: block; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }

@media (max-width: 640px) {
  .head { gap: 8px; margin-bottom: 10px; align-items: center; }
  .ic { font-size: 17px; }
  h2 { font-size: 16px; white-space: nowrap; }
  .desc {
    font-size: 11.5px; min-width: 0;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
}

/* 二级分类 chips */
.chips-row { display: flex; flex-wrap: wrap; gap: 8px; margin: -4px 0 14px; }
.chip {
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text-soft);
  border-radius: 999px; padding: 5px 12px; font-size: 12.5px; cursor: pointer;
  transition: all 0.15s;
}
.chip:hover { color: var(--accent); border-color: var(--accent-soft); }
.chip.on { color: #fff; border-color: transparent; background: linear-gradient(135deg, var(--accent), var(--accent-2)); }

.app-grid {
  display: grid; gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
}
.empty {
  padding: 22px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}
</style>
