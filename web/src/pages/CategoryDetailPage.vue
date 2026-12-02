<script setup>
import { computed, ref, watch } from 'vue';
import { store, navigate } from '../store.js';
import { categoryPath } from '../utils/categoryRoute.js';
import AdZone from '../components/ads/AdZone.vue';
import AdCard from '../components/ads/AdCard.vue';
import AdAppCard from '../components/ads/AdAppCard.vue';
import AdMediaCard from '../components/ads/AdMediaCard.vue';
import AdArticleCard from '../components/ads/AdArticleCard.vue';
import AdBookCard from '../components/ads/AdBookCard.vue';
import { isAdVisible } from '../composables/useAdClose.js';
import { slotOf } from '../utils/adSlot.js';
import { cardAdOnPage } from '../utils/cardAdScope.js';
import SiteCard from '../components/sites/SiteCard.vue';
import AppCard from '../components/apps/AppCard.vue';
import MediaCard from '../components/media/MediaCard.vue';
import ArticleCard from '../components/articles/ArticleCard.vue';
import BookCard from '../components/books/BookCard.vue';

const props = defineProps({
  type: { type: String, required: true },
  name: { type: String, required: true },
  sub: { type: String, default: '' },
});

const TYPE_META = {
  site: { label: '网站', emoji: '🌐', list: () => store.sites, cats: () => store.categories, subs: () => store.subcats },
  app: { label: 'APP 推荐', emoji: '📱', list: () => store.apps, cats: () => store.appCategories, subs: () => store.appSubcats },
  media: { label: '影视分享', emoji: '🎬', list: () => store.medias, cats: () => store.mediaCategories, subs: () => store.mediaSubcats },
  article: { label: '文章', emoji: '📰', list: () => store.articles, cats: () => store.articleCategories, subs: () => store.articleSubcats },
  book: { label: '图书', emoji: '📚', list: () => store.books, cats: () => store.bookCategories, subs: () => store.bookSubcats },
};
const meta = computed(() => TYPE_META[props.type] || TYPE_META.site);
const category = computed(() =>
  (meta.value.cats() || []).find((c) => String(c.name) === props.name) || null
);
const emoji = computed(() => category.value?.emoji || meta.value.emoji);

function categoryNameOf(item) {
  if (props.type === 'site') return String(item.category?.name || item.categoryName || '');
  return String(item.category || '');
}
const items = computed(() =>
  (meta.value.list() || []).filter((x) => categoryNameOf(x) === props.name)
);
const subOptions = computed(() => {
  const out = [];
  const catId = category.value?._id;
  (meta.value.subs() || []).forEach((s) => {
    if (catId && String(s.category) === String(catId)) out.push(s.name);
    else if (String(s.categoryName || '') === props.name) out.push(s.name);
  });
  items.value.forEach((x) => { if (x.subcategory) out.push(x.subcategory); });
  return [...new Set(out.filter(Boolean))];
});

const keyword = ref('');
watch(() => [props.type, props.name, props.sub], () => { keyword.value = ''; });
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return items.value.filter((x) => {
    if (props.sub && String(x.subcategory || '') !== props.sub) return false;
    if (!kw) return true;
    const text = [x.name, x.title, x.description, x.subcategory, ...(Array.isArray(x.tags) ? x.tags : [])]
      .filter(Boolean).join(' ').toLowerCase();
    return text.includes(kw);
  });
});

function goHome() { navigate('/'); }
function goSub(sub) {
  navigate(categoryPath(props.type, props.name, sub));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 分类页左右竖幅广告位(仅在后台配置了对应广告时才占位)
const hasLeftAd = computed(() => store.ads.some((a) => a.position === 'categoryL'));
const hasRightAd = computed(() => store.ads.some((a) => a.position === 'categoryR'));

// 混入卡片网格的模拟卡片广告(与首页同一批 card/appcard 数据):
//   网站分类: card 类型 + afterCategory 指向该分类
//   APP / 影视 / 文章分类: appcard 类型 + appCategory 为分类名(外观按本页类型渲染)
const cardAds = computed(() => {
  if (keyword.value.trim() && !filtered.value.length) return [];
  return store.ads.filter((a) => {
    if (a.type !== 'card' && a.type !== 'appcard') return false;
    if (!isAdVisible(a)) return false;
    // 归属过滤:默认首页卡片只在首页、分类页卡片只在分类页;共用开启时忽略归属
    if (!cardAdOnPage(a, 'category')) return false;
    if (props.type === 'site') {
      return a.type === 'card' && String(a.afterCategory || '') === String(category.value?._id || '');
    }
    return a.type === 'appcard' && String(a.appCategory || '') === props.name;
  });
});
// 真实条目 + 模拟卡片按稳定随机位置混合,避免重渲染时广告卡乱跳
const cardItems = computed(() => {
  const arr = filtered.value.map((x) => ({ kind: 'item', data: x, key: 'i-' + x._id }));
  const ads = cardAds.value;
  ads.forEach((ad, i) => {
    const at = Math.min(arr.length, Math.floor(slotOf(ad._id) * (arr.length + 1)) + i);
    arr.splice(at, 0, { kind: 'ad', data: ad, key: 'a-' + ad._id });
  });
  return arr;
});
</script>

<template>
  <div class="category-wrap">
    <aside v-if="hasLeftAd" class="side-ad"><AdZone position="categoryL" keep-on-search /></aside>
    <div class="category-page">
    <div class="nav-row">
      <button class="back-btn" @click="goHome">
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16">
          <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回
      </button>
      <span class="crumb">{{ meta.label }}</span>
      <span class="crumb-sep">/</span>
      <span class="crumb strong">{{ emoji }} {{ name }}</span>
      <template v-if="sub">
        <span class="crumb-sep">/</span>
        <span class="crumb strong">📁 {{ sub }}</span>
      </template>
    </div>

    <section class="cat-hero">
      <div class="cat-icon">{{ emoji }}</div>
      <div class="cat-info">
        <h1>{{ name }}</h1>
        <p>{{ category?.description || `浏览「${name}」下的全部${meta.label}` }}</p>
      </div>
      <span class="count">{{ filtered.length }} 个</span>
    </section>

    <div class="filter-bar">
      <div class="sub-pills">
        <button class="sub-pill" :class="{ active: !sub }" @click="goSub('')">全部</button>
        <button v-for="s in subOptions" :key="s" class="sub-pill" :class="{ active: sub === s }" @click="goSub(s)">{{ s }}</button>
      </div>
      <input v-model="keyword" class="search" type="search" placeholder="搜索本分类…" />
    </div>

    <div v-if="cardItems.length" class="card-grid" :class="`grid-${type}`">
      <template v-for="it in cardItems" :key="it.key">
        <AdCard v-if="it.kind === 'ad' && type === 'site'" :ad="it.data" />
        <AdAppCard v-else-if="it.kind === 'ad' && type === 'app'" :ad="it.data" />
        <AdMediaCard v-else-if="it.kind === 'ad' && type === 'media'" :ad="it.data" />
        <AdBookCard v-else-if="it.kind === 'ad' && type === 'book'" :ad="it.data" />
        <AdArticleCard v-else-if="it.kind === 'ad'" :ad="it.data" />
        <SiteCard v-else-if="type === 'site'" :site="it.data" />
        <AppCard v-else-if="type === 'app'" :app="it.data" />
        <MediaCard v-else-if="type === 'media'" :media="it.data" />
        <ArticleCard v-else-if="type === 'article'" :article="it.data" />
        <BookCard v-else :book="it.data" />
      </template>
    </div>
    <div v-else class="empty">
      <span>📭</span>
      <h2>这里还没有内容</h2>
      <p>{{ sub ? `「${name} · ${sub}」暂时没有条目` : `「${name}」分类暂时没有条目` }}</p>
      <button class="btn primary" @click="goHome">返回首页</button>
    </div>
    </div>
    <aside v-if="hasRightAd" class="side-ad"><AdZone position="categoryR" keep-on-search /></aside>
  </div>
</template>

<style scoped>
/* 左右竖幅广告位 + 内容区;内容区宽度与首页 content 一致(1024px),整体居中 */
.category-wrap {
  display: flex; gap: 16px; align-items: flex-start; justify-content: center;
  width: 100%; max-width: 1460px; margin: 0 auto; padding: 20px 22px 48px;
}
.side-ad { flex: 0 0 180px; position: sticky; top: 88px; }
/* 竖幅广告限制高度,避免长图撑满整屏(超出部分裁剪,不变形) */
.side-ad :deep(.ad-img img) { max-height: 50vh; object-fit: cover; }
.category-page { flex: 1; min-width: 0; max-width: 1024px; }
.nav-row { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
.back-btn {
  display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
  border: 1px solid var(--border); background: var(--card); color: var(--text);
  border-radius: 999px; padding: 5px 12px; font-size: 12.5px;
}
.back-btn:hover { border-color: var(--accent); color: var(--accent); }
.arrow { display: block; }
.crumb { font-size: 12.5px; color: var(--text-soft); }
.crumb.strong { color: var(--text); font-weight: 600; }
.crumb-sep { color: var(--border); }

.cat-hero {
  display: flex; align-items: center; gap: 16px; padding: 20px; margin-bottom: 16px;
  border: 1px solid var(--border); border-radius: 18px; background: var(--card);
}
.cat-icon {
  flex: 0 0 60px; width: 60px; height: 60px; border-radius: 16px;
  display: flex; align-items: center; justify-content: center; font-size: 30px;
  background: var(--accent-soft);
}
.cat-info { flex: 1; min-width: 0; }
.cat-info h1 { margin: 0 0 4px; font-size: 21px; }
.cat-info p { margin: 0; font-size: 13px; color: var(--text-soft); }
.count { font-size: 13px; color: var(--accent); background: var(--accent-soft); padding: 5px 12px; border-radius: 999px; }

.filter-bar { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; flex-wrap: wrap; }
.sub-pills { display: flex; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 0; }
.sub-pill {
  cursor: pointer; font-size: 12.5px; padding: 6px 14px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--card); color: var(--text-soft);
}
.sub-pill:hover { border-color: var(--accent); color: var(--accent); }
.sub-pill.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); font-weight: 600; }
.search {
  width: 220px; max-width: 100%; padding: 8px 12px; font-size: 13px;
  border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--text);
  outline: none;
}
.search:focus { border-color: var(--accent); }

/* 四类卡片网格与首页对应区块完全一致 */
.card-grid { display: grid; gap: 14px; }
.grid-site { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); }
.grid-app, .grid-media, .grid-article, .grid-book { grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }
.empty {
  padding: 70px 20px; text-align: center; border: 1px dashed var(--border);
  border-radius: 18px; background: var(--card);
}
.empty span { font-size: 40px; }
.empty h2 { margin: 10px 0 6px; font-size: 17px; }
.empty p { margin: 0 0 18px; font-size: 13px; color: var(--text-soft); }
.btn {
  cursor: pointer; padding: 9px 18px; border-radius: 10px; font-size: 13px;
  border: 1px solid var(--border); background: var(--card); color: var(--text);
}
.btn.primary { color: #fff; background: var(--accent); border-color: var(--accent); }

@media (max-width: 1100px) {
  .side-ad { display: none; }
  .category-wrap { max-width: 1068px; }
}
@media (max-width: 880px) {
  .category-wrap { padding: 16px 14px 32px; }
}
@media (max-width: 640px) {
  .category-wrap { padding: 12px 12px 32px; }
  .grid-site { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cat-hero { padding: 14px; gap: 12px; }
  .cat-icon { flex-basis: 48px; width: 48px; height: 48px; font-size: 24px; }
  .cat-info h1 { font-size: 18px; }
  .search { width: 100%; }
}
</style>
