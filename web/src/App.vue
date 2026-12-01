<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, homeSections, applyTheme, toggleTheme, loadData, navigate } from './store.js';
import SearchBar from './components/SearchBar.vue';
import Sidebar from './components/Sidebar.vue';
import CategorySection from './components/CategorySection.vue';
import TopSites from './components/TopSites.vue';
import FavoritesSection from './components/FavoritesSection.vue';
import AdZone from './components/AdZone.vue';
import SettingsPage from './components/SettingsPage.vue';
import SiteDetail from './components/SiteDetail.vue';
import AppSection from './components/AppSection.vue';
import AppDetail from './components/AppDetail.vue';
import MediaSection from './components/MediaSection.vue';
import MediaDetail from './components/MediaDetail.vue';
import HomeSkeleton from './components/HomeSkeleton.vue';
import DetailSkeleton from './components/DetailSkeleton.vue';
import ErrorState from './components/ErrorState.vue';
import { api } from './api.js';
import { computed } from 'vue';

applyTheme();

// 顶栏实际高度:移动端分类 chips 吸顶要贴在顶栏下方(顶栏 1~2 行高度会变,不能写死)
const topbarEl = ref(null);
const topbarH = ref(0);
let topbarRO;
watch(topbarEl, (el) => {
  topbarRO?.disconnect();
  topbarRO = null;
  if (!el) {
    topbarH.value = 0;
    return;
  }
  topbarH.value = el.offsetHeight;
  topbarRO = new ResizeObserver(() => { topbarH.value = el.offsetHeight; });
  topbarRO.observe(el);
}, { immediate: true });
onBeforeUnmount(() => topbarRO?.disconnect());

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

// 点击分类跳转:锁定高亮,避免平滑滚动过程中 IntersectionObserver 来回切换造成抖动
let suppressHighlight = false;
function jumpTo(catId) {
  store.activeCategoryId = catId;
  suppressHighlight = true;
  document.getElementById(`cat-${catId}`)?.scrollIntoView({ behavior: 'smooth' });
  clearTimeout(suppressHighlight._t);
  suppressHighlight._t = setTimeout(() => (suppressHighlight = false), 900);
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

// 搜索时该分类是否还有匹配网站(用于决定「分类之间」广告位是否显示,避免广告悬空)
function catHasMatch(catId) {
  const kw = store.keyword.trim().toLowerCase();
  if (!kw) return true;
  return store.sites.some((s) => {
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
let sectionIO = null;
function watchSections() {
  if (!sectionIO) {
    sectionIO = new IntersectionObserver(
      (entries) => {
        if (suppressHighlight) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.target.getBoundingClientRect().top - b.target.getBoundingClientRect().top);
        if (visible.length) store.activeCategoryId = visible[0].target.dataset.catId;
      },
      { rootMargin: '-72px 0px -55% 0px' }
    );
  } else {
    sectionIO.disconnect();
  }
  document.querySelectorAll('.section[data-cat-id]').forEach((el) => sectionIO.observe(el));
}
watch(() => store.favIds.length, () => nextTick(watchSections));

/* ===== History 路由:/site|app|media/<id> 详情页,/settings 设置页 ===== */
const route = ref(location.pathname + location.search);
window.addEventListener('popstate', () => (route.value = location.pathname + location.search));
const pathOnly = computed(() => route.value.split('?')[0]);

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
  watchSections();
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

// 当前路径对应的详情网站(未加载完成或找不到时为 null)
const detailSite = computed(() => {
  const m = route.value.match(/^\/site\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.sites.find((s) => s._id === m[1]) || null;
});

// 当前路径对应的 APP 详情(未加载完成或找不到时为 null)
const detailApp = computed(() => {
  const m = route.value.match(/^\/app\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.apps.find((a) => a._id === m[1]) || null;
});

// 当前路径对应的影视分享详情(/movie/<id> 作为别名兼容)
const detailMedia = computed(() => {
  const m = route.value.match(/^\/(?:media|movie)\/([a-f0-9]{24})$/i);
  if (!m) return null;
  return store.medias.find((x) => x._id === m[1]) || null;
});

// 首页区块(网站分类 / APP 分类 / 影视分类)在移动端 chips 里的 key 与图标
function sectionKey(s) {
  return s.type === 'cat' ? s.cat._id : `${s.type}:${s.name}`;
}
function sectionIcon(s) {
  if (s.type === 'cat') return `${s.cat.icon} `;
  return `${s.meta?.emoji || (s.type === 'mediacat' ? '🎬' : '📱')} `;
}
</script>

<template>
  <div
    class="app-shell" :class="{ 'settings-mode': pathOnly === '/settings' }"
    :style="{ '--topbar-h': topbarH + 'px' }"
  >
  <header v-if="pathOnly !== '/settings'" ref="topbarEl" class="topbar">
    <div class="brand" @click="onBrandClick">
      <span class="logo">N</span>
      <span class="title">NavHub</span>
    </div>
    <SearchBar class="searchbar" />
    <div class="tools">
      <button class="btn icon" :title="store.theme === 'dark' ? '切换亮色' : '切换暗色'" @click="toggleTheme">
        {{ store.theme === 'dark' ? '☀️' : '🌙' }}
      </button>
    </div>
  </header>

  <!-- 移动端分类 chips -->
  <div v-if="pathOnly !== '/settings'" class="chips">
    <button
      class="chip"
      :class="{ active: store.activeCategoryId === 'favorites' }"
      title="我的收藏"
      @click="jumpTo('favorites')"
    >🌟 我的收藏</button>
    <button
      v-for="s in homeSections" :key="s.key"       class="chip"
      :class="{ active: store.activeCategoryId === sectionKey(s) }"
      @click="jumpTo(sectionKey(s))"
    >
      <img
        v-if="s.type === 'cat' && s.cat.image" :src="s.cat.image" alt=""
        class="chip-ic" referrerpolicy="no-referrer"
      />
      <template v-else-if="s.type !== 'cat' && s.meta.icon">
        <img :src="s.meta.icon" alt="" class="chip-ic" referrerpolicy="no-referrer" />
      </template>
      <template v-else>{{ sectionIcon(s) }}</template>
      {{ s.type === 'cat' ? s.cat.name : s.name }}
    </button>
  </div>

  <!-- 加载骨架屏:详情页直达时用详情骨架,主页用主页骨架 -->
  <DetailSkeleton
    v-if="(store.loading && pathOnly.startsWith('/site/') && !detailSite)
      || (pathOnly.startsWith('/app/') && store.appsLoading && !detailApp)
      || (/^\/(media|movie)\//.test(pathOnly) && store.mediasLoading && !detailMedia)"
  />

  <SiteDetail v-else-if="detailSite" :site="detailSite" />

  <AppDetail v-else-if="detailApp" :app="detailApp" />

  <MediaDetail v-else-if="detailMedia" :media="detailMedia" />

  <!-- 设置页:登录 + 管理面板 -->
  <SettingsPage v-else-if="pathOnly === '/settings'" :route-path="route" />

  <HomeSkeleton v-else-if="store.loading" class="flex-fill" />

  <!-- 加载失败:友好错误卡片 + 自动重试 -->
  <ErrorState v-else-if="store.error" class="flex-fill" :countdown="retryCountdown" @retry="manualRetry" />

  <main v-else class="layout">
    <Sidebar />
    <div class="content">
      <template v-if="!store.error">
        <AdZone position="banner" />
        <FavoritesSection />
        <TopSites />
        <!-- 网站分类与各 APP 分类按后台分类列表的混排顺序渲染 -->
        <template v-for="s in homeSections" :key="s.key">
          <AppSection v-if="s.type === 'appcat'" :cat-name="s.name" :meta="s.meta" />
          <MediaSection v-else-if="s.type === 'mediacat'" :cat-name="s.name" :meta="s.meta" />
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
      </template>
    </div>
  </main>

  <!-- 页脚上方广告位(仅首页) -->
  <AdZone v-if="pathOnly === '/'" position="footer" />

  <footer class="foot">
    NavHub<span v-if="!store.loading && store.sites.length"> · {{ store.sites.length }} 个网站 · {{ store.categories.length }} 个分类</span>
    <span class="sep">·</span>
    <a class="admin-link" href="/settings" @click.prevent="navigate('/settings')">管理</a>
  </footer>

  <!-- Toast -->
  <div v-if="store.toast" class="toast">{{ store.toast }}</div>
  </div>
</template>

<style scoped>
/* 应用外壳:内容不足一屏时页脚贴底 */
.app-shell { min-height: 100vh; display: flex; flex-direction: column; }
/* 设置页:锁定一屏高度,管理面板内部滚动,页面本身不出现滚动条 */
.app-shell.settings-mode { height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; }
.flex-fill { flex: 1; }
.topbar {
  position: sticky; top: 0; z-index: 50;
  display: flex; align-items: center; gap: 18px;
  padding: 12px 22px;
  background: var(--panel); backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.brand { display: flex; align-items: center; gap: 10px; cursor: pointer; flex: none; }
.logo {
  width: 34px; height: 34px; border-radius: 10px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-weight: 800; font-size: 18px;
  display: flex; align-items: center; justify-content: center;
}
.title { font-weight: 800; font-size: 18px; letter-spacing: 0.5px; }
.searchbar { flex: 1; }
.tools { display: flex; gap: 8px; flex: none; }

.chips { display: none; }

.layout {
  display: flex; gap: 22px; align-items: flex-start;
  width: 100%; max-width: 1280px; margin: 0 auto; padding: 20px 22px;
}
.content { flex: 1; min-width: 0; }

.foot {
  margin-top: auto;
  text-align: center; color: var(--text-soft); font-size: 12.5px;
  padding: 26px 0 30px;
}
.foot .sep { margin: 0 6px; }
.admin-link { color: var(--text-soft); transition: color 0.2s; }
.admin-link:hover { color: var(--accent); }

@media (max-width: 880px) {
  .topbar { flex-wrap: wrap; gap: 10px; }
  .searchbar { order: 3; flex-basis: 100%; }
  .layout { padding: 16px 14px; }
  .chips {
    display: flex; gap: 8px; overflow-x: auto; padding: 10px 14px;
    position: sticky; top: var(--topbar-h, 58px); z-index: 40;
    background: var(--panel); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .chip {
    flex: none; border: 1px solid var(--border); background: var(--panel-solid);
    border-radius: 999px; padding: 6px 13px; font-size: 13px; color: var(--text); cursor: pointer;
  }
  .chip-ic { width: 14px; height: 14px; object-fit: contain; vertical-align: -2px; margin-right: 4px; }
  .chip.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
}

/* 窄屏手机:收紧顶栏 / 分类 chips 不再吸顶(顶栏两行高度不固定,吸顶会盖住搜索框) */
@media (max-width: 640px) {
  .topbar { padding: 10px 12px; gap: 8px; }
  .logo { width: 30px; height: 30px; border-radius: 9px; font-size: 16px; }
  .title { font-size: 16px; }
  .layout { padding: 12px 12px 4px; }
  .chips {
    padding: 8px 12px; gap: 6px;
    scrollbar-width: none;
  }
  .chips::-webkit-scrollbar { display: none; }
  .chip { padding: 5px 11px; font-size: 12.5px; }
  .foot { padding: 18px 0 24px; font-size: 11.5px; }
}
</style>
