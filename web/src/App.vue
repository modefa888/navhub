<script setup>
// 应用外壳:只负责路由分发、顶栏/移动端分类 chips、加载状态与页脚
import { ref, computed, watch, nextTick, onMounted } from 'vue';
import { store, applyTheme, toggleTheme, loadData, navigate, replaceRoute } from './store.js';
import { api } from './api.js';
import { jumpToCategory } from './composables/useCategoryJump.js';
import TopBar from './components/layout/TopBar.vue';
import MobileChips from './components/layout/MobileChips.vue';
import FooterBar from './components/layout/FooterBar.vue';
import HomeSkeleton from './components/common/HomeSkeleton.vue';
import DetailSkeleton from './components/common/DetailSkeleton.vue';
import ErrorState from './components/common/ErrorState.vue';
import HomePage from './pages/HomePage.vue';
import SettingsPage from './pages/SettingsPage.vue';
import SiteDetailPage from './pages/SiteDetailPage.vue';
import AppDetailPage from './pages/AppDetailPage.vue';
import MediaDetailPage from './pages/MediaDetailPage.vue';
import ArticleDetailPage from './pages/ArticleDetailPage.vue';
import BookDetailPage from './pages/BookDetailPage.vue';
import PhotoDetailPage from './pages/PhotoDetailPage.vue';
import CategoryDetailPage from './pages/CategoryDetailPage.vue';
import CustomPageView from './pages/CustomPageView.vue';
import { parseCategoryRoute } from './utils/categoryRoute.js';

applyTheme();

// 顶栏高度:移动端分类 chips 吸顶要贴在顶栏下方(顶栏 1~2 行高度会变,不能写死)
const topbarH = ref(0);

function scrollTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 顶栏 Logo:详情页回主页,主页则平滑滚动到顶部
function onBrandClick() {
  if (pathOnly.value === '/') scrollTop();
  else {
    navigate('/');
    window.scrollTo({ top: 0 });
  }
}

// 校验已有令牌,失败则清除
async function checkToken() {
  if (!store.token) return;
  try {
    const me = await api.me();
    store.username = me.username;
  } catch {
    store.token = '';
  }
}

/* ===== History 路由:/site|app|media/<id> 详情页,/settings 设置页 ===== */
const route = ref(location.pathname + location.search);
window.addEventListener('popstate', () => (route.value = location.pathname + location.search));
const pathOnly = computed(() => route.value.split('?')[0]);
// 详情页链接但找不到对应内容:显示友好提示,不再静默回退到首页
const isDetailRoute = computed(() => /^\/(site|app|media|movie|article|book|photo|category)\//.test(pathOnly.value));

// 分类路由但分类名无效(如脏 URL /category/app/[object PointerEvent]):直接回首页,不展示空分类页
watch(
  () => route.value,
  (r) => {
    if (/^\/category\//.test(r) && !parseCategoryRoute(r)) replaceRoute('/');
  },
  { immediate: true }
);

// 详情页/设置页切换时由 script 自己控制滚动位置,禁用浏览器自动恢复
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// 首页滚动位置持久化:刷新页面后也能回到原来的位置
const HOME_SCROLL_KEY = 'navhub_home_scroll';
function saveHomeScroll() {
  try {
    sessionStorage.setItem(HOME_SCROLL_KEY, String(Math.round(window.scrollY || 0)));
  } catch { /* 隐私模式忽略 */ }
}
function readHomeScroll() {
  try {
    return Number(sessionStorage.getItem(HOME_SCROLL_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}
// 滚动时节流记录(只记首页)
let saveScrollTimer = null;
window.addEventListener(
  'scroll',
  () => {
    if (pathOnly.value !== '/') return;
    clearTimeout(saveScrollTimer);
    saveScrollTimer = setTimeout(saveHomeScroll, 120);
  },
  { passive: true }
);

// 滚动策略:
//   · 进入详情页 / 设置页 → 从顶部开始显示
//   · 回到首页 → 恢复到离开时的浏览位置(不再强行拽回顶部)
let homeScrollY = 0;
watch(pathOnly, (to, from) => {
  // watcher 在 DOM 更新前触发,此时 scrollY 还是上一页的位置
  if (from === '/') {
    homeScrollY = window.scrollY || 0;
    saveHomeScroll();
  }
  nextTick(() => {
    const top = to === '/' ? homeScrollY : 0;
    window.scrollTo({ top, left: 0, behavior: 'auto' });
    // 浏览器可能在 popstate 后异步恢复滚动,再补一次保证稳妥
    requestAnimationFrame(() => window.scrollTo({ top, left: 0, behavior: 'auto' }));
  });
});

// 首屏(含刷新)恢复首页滚动位置:等数据渲染出足够高度后再滚,否则会滚不到位
function restoreScrollOnLoad() {
  if (pathOnly.value !== '/') return;
  const y = readHomeScroll();
  if (!y) return;
  const apply = () => window.scrollTo({ top: y, left: 0, behavior: 'auto' });
  nextTick(() => {
    requestAnimationFrame(() => {
      apply();
      // 图片/懒加载会让内容高度继续变化,再补两次
      setTimeout(apply, 150);
      setTimeout(apply, 500);
    });
  });
}

onMounted(async () => {
  await attemptLoad();
  await checkToken();
  restoreScrollOnLoad();
  // 首页访问埋点:打开首页(/ 或根路径)时上报一次,计入「WAP」访问统计
  if (pathOnly.value === '/' || pathOnly.value === '') {
    api.homeVisit().catch(() => {});
  }
});

/* ===== 加载失败自动重试(跨境网络抖动场景),最多 3 次,间隔 5 秒 ===== */
const retryCountdown = ref(0);
let autoRetries = 0;
let retryTimer = null;
async function attemptLoad() {
  clearInterval(retryTimer);
  retryCountdown.value = 0;
  await loadData();
  if (store.error && autoRetries < 3) {
    autoRetries++;
    retryCountdown.value = 5;
    retryTimer = setInterval(() => {
      retryCountdown.value--;
      if (retryCountdown.value <= 0) attemptLoad();
    }, 1000);
  }
}
function manualRetry() {
  autoRetries = 0;
  attemptLoad();
}

// 当前路径对应的详情对象(未加载完成或找不到时为 null)
const detailSite = computed(() => {
  const m = route.value.match(/^\/site\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.visibleSites.find((s) => s._id === m[1]) || null;
});
const detailApp = computed(() => {
  const m = route.value.match(/^\/app\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.apps.find((a) => a._id === m[1]) || null;
});
const detailMedia = computed(() => {
  // /movie/<id> 为旧别名,继续兼容
  const m = route.value.match(/^\/(?:media|movie)\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.medias.find((x) => x._id === m[1]) || null;
});
const detailArticle = computed(() => {
  const m = route.value.match(/^\/article\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.articles.find((x) => x._id === m[1]) || null;
});
const detailBook = computed(() => {
  const m = route.value.match(/^\/book\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.books.find((x) => x._id === m[1]) || null;
});
const detailPhoto = computed(() => {
  const m = route.value.match(/^\/photo\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.photos.find((x) => x._id === m[1]) || null;
});
// 自定义页面：/p/<slug>，由页面组件自己按 slug 拉取数据
const customPageSlug = computed(() => {
  const m = pathOnly.value.match(/^\/p\/([^/]+)$/);
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return ''; }
});
const categoryRoute = computed(() => parseCategoryRoute(route.value));
const categoryLoading = computed(() => {
  const c = categoryRoute.value;
  if (!c) return false;
  if (c.type === 'app') return store.appsLoading;
  if (c.type === 'media') return store.mediasLoading;
  if (c.type === 'article') return store.articlesLoading;
  if (c.type === 'book') return store.booksLoading;
  if (c.type === 'photo') return store.photosLoading;
  return store.loading;
});
</script>

<template>
  <div
    class="app-shell" :class="{ 'settings-mode': pathOnly === '/settings' }"
    :style="{ '--topbar-h': topbarH + 'px' }"
  >
    <TopBar
      v-if="pathOnly !== '/settings'"
      @height="topbarH = $event"
      @brand="onBrandClick"
    />
    <MobileChips
      v-if="pathOnly !== '/settings'"
      :active-id="store.activeCategoryId"
      @jump="jumpToCategory"
    />

    <!-- 直达详情页时先显示详情骨架,主页用主页骨架 -->
    <DetailSkeleton
      v-if="(store.loading && pathOnly.startsWith('/site/') && !detailSite)
        || (pathOnly.startsWith('/app/') && store.appsLoading && !detailApp)
        || (/^\/(media|movie)\//.test(pathOnly) && store.mediasLoading && !detailMedia)
        || (pathOnly.startsWith('/article/') && store.articlesLoading && !detailArticle)
        || (pathOnly.startsWith('/book/') && store.booksLoading && !detailBook)
        || (pathOnly.startsWith('/photo/') && store.photosLoading && !detailPhoto)
        || categoryLoading"
    />
    <SiteDetailPage v-else-if="detailSite" :site="detailSite" />
    <AppDetailPage v-else-if="detailApp" :app="detailApp" />
    <MediaDetailPage v-else-if="detailMedia" :media="detailMedia" />
    <ArticleDetailPage v-else-if="detailArticle" :article="detailArticle" />
    <BookDetailPage v-else-if="detailBook" :book="detailBook" />
    <PhotoDetailPage v-else-if="detailPhoto" :photo="detailPhoto" />
    <CategoryDetailPage v-else-if="categoryRoute" :type="categoryRoute.type" :name="categoryRoute.name" :sub="categoryRoute.sub" />
    <CustomPageView v-else-if="customPageSlug" :slug="customPageSlug" />
    <SettingsPage v-else-if="pathOnly === '/settings'" :route-path="route" />
    <HomeSkeleton v-else-if="store.loading" class="flex-fill" />
    <ErrorState v-else-if="store.error" class="flex-fill" :countdown="retryCountdown" @retry="manualRetry" />
    <div v-else-if="isDetailRoute" class="missing-detail flex-fill">
      <div class="missing-card">
        <span class="missing-icon">🔍</span>
        <h2>内容不存在或已下线</h2>
        <p>这个链接对应的内容没有找到，可能已被删除。</p>
        <button class="btn primary" @click="navigate('/')">返回首页</button>
      </div>
    </div>
    <HomePage v-else />

    <FooterBar :show-ad="pathOnly === '/'" />

    <div v-if="store.toast" class="toast">{{ store.toast }}</div>
  </div>
</template>

<style scoped>
/* 应用外壳:内容不足一屏时页脚贴底 */
.app-shell { min-height: 100vh; display: flex; flex-direction: column; }
/* 设置页:锁定一屏高度,管理面板内部滚动,页面本身不出现滚动条 */
.app-shell.settings-mode { height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; }
.flex-fill { flex: 1; }
.missing-detail { display: flex; align-items: center; justify-content: center; padding: 60px 20px; }
.missing-card {
  width: min(400px, 100%); padding: 34px 28px; border-radius: 20px;
  background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow);
  text-align: center;
}
.missing-icon { font-size: 34px; }
.missing-card h2 { margin: 10px 0 6px; font-size: 18px; }
.missing-card p { margin: 0 0 18px; font-size: 13px; color: var(--text-soft); }
</style>
