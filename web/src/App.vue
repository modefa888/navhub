<script setup>
import { ref, onMounted, watch, nextTick } from 'vue';
import { store, applyTheme, toggleTheme, loadData, navigate } from './store.js';
import SearchBar from './components/SearchBar.vue';
import Sidebar from './components/Sidebar.vue';
import CategorySection from './components/CategorySection.vue';
import TopSites from './components/TopSites.vue';
import FavoritesSection from './components/FavoritesSection.vue';
import AdZone from './components/AdZone.vue';
import SettingsPage from './components/SettingsPage.vue';
import SiteDetail from './components/SiteDetail.vue';
import HomeSkeleton from './components/HomeSkeleton.vue';
import DetailSkeleton from './components/DetailSkeleton.vue';
import ErrorState from './components/ErrorState.vue';
import { api } from './api.js';
import { computed } from 'vue';

applyTheme();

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

// 主页管理员的「添加网站」:跳到设置页并自动打开添加表单
function onAddSite(category) {
  navigate(`/settings?add=${category._id}`);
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

/* ===== History 路由:/site/<id> 详情页,/settings 设置页 ===== */
const route = ref(location.pathname + location.search);
window.addEventListener('popstate', () => (route.value = location.pathname + location.search));
const pathOnly = computed(() => route.value.split('?')[0]);

onMounted(async () => {
  await attemptLoad();
  await checkToken();
  watchSections();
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
</script>

<template>
  <div class="app-shell" :class="{ 'settings-mode': pathOnly === '/settings' }">
  <header v-if="pathOnly !== '/settings'" class="topbar">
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
      v-for="cat in store.categories" :key="cat._id" class="chip"
      :class="{ active: store.activeCategoryId === cat._id }"
      @click="jumpTo(cat._id)"
    >
      {{ cat.icon }} {{ cat.name }}
    </button>
  </div>

  <!-- 加载骨架屏:详情页直达时用详情骨架,主页用主页骨架 -->
  <DetailSkeleton v-if="pathOnly.startsWith('/site/') && store.loading && !detailSite" />

  <SiteDetail v-else-if="detailSite" :site="detailSite" />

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
        <template v-for="cat in store.categories" :key="cat._id">
          <CategorySection
            :category="cat" :data-cat-id="cat._id"
            class="section" @add="onAddSite"
          />
          <AdZone v-if="catHasMatch(cat._id)" position="inline" :after-cat="cat._id" />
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
    position: sticky; top: 58px; z-index: 40;
    background: var(--panel); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .chip {
    flex: none; border: 1px solid var(--border); background: var(--panel-solid);
    border-radius: 999px; padding: 6px 13px; font-size: 13px; color: var(--text); cursor: pointer;
  }
  .chip.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
}
</style>
