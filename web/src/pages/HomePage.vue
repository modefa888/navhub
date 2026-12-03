<script setup>
// 首页:侧栏 + 收藏/常用 + 网站分类 / APP 分类 / 影视分类混排
import { computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, homeSections } from '../store.js';
import Sidebar from '../components/layout/Sidebar.vue';
import AdZone from '../components/ads/AdZone.vue';
import { suppressHighlight } from '../composables/useCategoryJump.js';
import FavoritesSection from '../components/sites/FavoritesSection.vue';
import TopSites from '../components/sites/TopSites.vue';
import CategorySection from '../components/sites/CategorySection.vue';
import AppSection from '../components/apps/AppSection.vue';
import MediaSection from '../components/media/MediaSection.vue';
import ArticleSection from '../components/articles/ArticleSection.vue';
import BookSection from '../components/books/BookSection.vue';
import PhotoSection from '../components/photos/PhotoSection.vue';

// APP/影视/文章/图书卡片区块前只放一个独立广告位(appinline 里的 image/text/html),
// 避免在每个分类区块里重复渲染同一条广告。
const hasCardSection = computed(() =>
  homeSections.value.some((s) => s.type === 'appcat' || s.type === 'mediacat' || s.type === 'articlecat' || s.type === 'bookcat' || s.type === 'photocat')
);

// 搜索时该分类是否还有匹配网站(用于决定「分类之间」广告位是否显示,避免广告悬空)
function catHasMatch(catId) {
  const kw = store.keyword.trim().toLowerCase();
  if (!kw) return true;
  return store.visibleSites.some((s) => {
    if ((s.category?._id || s.category) !== catId) return false;
    return (
      s.name.toLowerCase().includes(kw) ||
      (s.description || '').toLowerCase().includes(kw) ||
      s.url.toLowerCase().includes(kw) ||
      (s.tags || []).some((t) => t.toLowerCase().includes(kw))
    );
  });
}

// 滚动时高亮当前分类:取最靠近视口顶部的可见区块,判定更稳定
// 收藏区块随本地收藏增删而挂载/卸载,需重新观察
let sectionObserver = null;
function watchSections() {
  if (!sectionObserver) {
    sectionObserver = new IntersectionObserver(
      (entries) => {
        if (suppressHighlight.value) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.target.getBoundingClientRect().top - b.target.getBoundingClientRect().top);
        if (visible.length) store.activeCategoryId = visible[0].target.dataset.catId;
      },
      { rootMargin: '-72px 0px -55% 0px' }
    );
  } else {
    sectionObserver.disconnect();
  }
  document.querySelectorAll('.section[data-cat-id]').forEach((el) => sectionObserver.observe(el));
}

watch(() => store.favIds.length, () => nextTick(watchSections));
onMounted(() => nextTick(watchSections));
onBeforeUnmount(() => sectionObserver?.disconnect());
</script>

<template>
  <main class="layout">
    <Sidebar />
    <div class="content">
      <AdZone position="banner" />
      <FavoritesSection />
      <TopSites />
      <!-- APP/影视/文章卡片区块前的独立广告位(图片/文字/HTML),appcard 仍混进各分类网格 -->
      <AdZone v-if="hasCardSection" position="appinline" />
      <!-- 网站分类与各 APP / 影视分类按后台混排顺序渲染 -->
      <template v-for="s in homeSections" :key="s.key">
        <AppSection v-if="s.type === 'appcat'" :cat-name="s.name" :meta="s.meta" />
        <MediaSection v-else-if="s.type === 'mediacat'" :cat-name="s.name" :meta="s.meta" />
        <ArticleSection v-else-if="s.type === 'articlecat'" :cat-name="s.name" :meta="s.meta" />
        <BookSection v-else-if="s.type === 'bookcat'" :cat-name="s.name" :meta="s.meta" />
        <PhotoSection v-else-if="s.type === 'photocat'" :cat-name="s.name" :meta="s.meta" />
        <template v-else>
          <CategorySection
            :category="s.cat" :data-cat-id="s.cat._id"
            class="section"
          />
          <AdZone v-if="catHasMatch(s.cat._id)" position="inline" :after-cat="s.cat._id" />
        </template>
      </template>
      <div v-if="!store.categories.length" class="empty">
        还没有分类,登录管理员后开始创建吧
      </div>
    </div>
  </main>
</template>

<style scoped>
.layout {
  display: flex; gap: 22px; align-items: flex-start;
  width: 100%; max-width: 1280px; margin: 0 auto; padding: 20px 22px;
}
.content { flex: 1; min-width: 0; }

@media (max-width: 880px) {
  .layout { padding: 16px 14px; }
}
@media (max-width: 640px) {
  .layout { padding: 12px 12px 4px; }
}
</style>
