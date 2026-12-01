<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, navigate, showToast, isLiked, toggleLikeLocal } from '../store.js';
import { api } from '../api.js';
import { tagColor } from '../utils/tagcolor.js';
import { categoryPath } from '../utils/categoryRoute.js';
import { marked } from 'marked';
import AppCard from '../components/apps/AppCard.vue';
import CommentSection from '../components/comments/CommentSection.vue';
import AdZone from '../components/ads/AdZone.vue';

const props = defineProps({ app: { type: Object, required: true } });

const shotList = computed(() => (props.app.screenshots || []).filter(Boolean));
const shotCount = computed(() => shotList.value.length);
const netdiskLinks = computed(() => (props.app.netdiskLinks || []).filter((l) => l?.url));
const brokenShots = ref({});   // 加载失败的图片不再显示破图占位
const markShotBroken = (src) => { if (src) brokenShots.value[src] = true; };
const detailsHtml = computed(() => (props.app.details ? marked.parse(props.app.details) : ''));
const iconOk = ref(null);
const viewerIdx = ref(-1);   // 大图查看器:>=0 表示打开

// 统计:与网站详情页同一套口径(热度 = 浏览 + 下载×2 + 点赞×5)
const liked = ref(isLiked(props.app._id));
const likeCount = ref(props.app.likes || 0);
const viewCount = ref(props.app.views || 0);
const clickCount = ref(props.app.clicks || 0);
const heat = computed(
  () => (viewCount.value || 0) + (clickCount.value || 0) * 2 + (likeCount.value || 0) * 5
);
// 全站热度排名(与网站详情页同口径:并列取先收录者)
const rank = computed(() => {
  const sorted = [...store.apps]
    .map((a) => ({ id: a._id, h: (a.views || 0) + (a.clicks || 0) * 2 + (a.likes || 0) * 5 }))
    .filter((x) => x.h > 0)
    .sort((a, b) => b.h - a.h);
  const idx = sorted.findIndex((x) => x.id === props.app._id);
  return idx === -1 ? 0 : idx + 1;
});
const createdAt = computed(() => {
  const t = props.app.createdAt;
  if (!t) return '';
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
});

const PLATFORM = {
  android: { label: 'Android', icon: '🤖' },
  ios: { label: 'iOS', icon: '🍎' },
  both: { label: 'Android / iOS', icon: '📱' },
};
const platform = computed(() => PLATFORM[props.app.platform] || PLATFORM.android);
// 详情页模块顺序:后台拖拽保存的 sectionOrder,兼容旧数据并按默认相对位置补齐新模块
const DETAIL_SECTIONS = ['hero', 'details', 'netdisk', 'shots', 'stats', 'actions', 'related', 'comments'];
const orderedSections = computed(() => {
  const valid = new Set(DETAIL_SECTIONS);
  const out = [];
  (Array.isArray(props.app.sectionOrder) ? props.app.sectionOrder : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  DETAIL_SECTIONS.forEach((key, idx) => {
    if (out.includes(key)) return;
    let at = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      const found = out.indexOf(DETAIL_SECTIONS[i]);
      if (found >= 0) { at = found + 1; break; }
    }
    if (at < 0) at = Math.min(idx, out.length);
    out.splice(at, 0, key);
  });
  return out;
});
// 后台设置的隐藏模块:统一/独立模式由接口返回生效的 hiddenSections
const hiddenSections = computed(() => new Set(
  (Array.isArray(props.app.hiddenSections) ? props.app.hiddenSections : [])
    .filter((key) => DETAIL_SECTIONS.includes(key))
));
const visibleSections = computed(() => orderedSections.value.filter((key) => !hiddenSections.value.has(key)));
// 详情页广告只渲染一次:优先放在相关推荐前;相关推荐被隐藏时放在最后一个可见模块
const adAnchor = computed(() =>
  visibleSections.value.includes('related')
    ? 'related'
    : visibleSections.value[visibleSections.value.length - 1]
);

// 网盘卡片:按名称/地址识别服务商,显示不同图标与主题色
const NETDISK_PROVIDERS = [
  { test: /百度|baidu/i, name: '百度网盘', icon: '百', c1: '#60a5fa', c2: '#2563eb' },
  { test: /阿里|aliyun|alipan/i, name: '阿里云盘', icon: '阿', c1: '#38bdf8', c2: '#0284c7' },
  { test: /夸克|quark/i, name: '夸克网盘', icon: '夸', c1: '#a78bfa', c2: '#6d28d9' },
  { test: /迅雷|xunlei/i, name: '迅雷网盘', icon: '迅', c1: '#7dd3fc', c2: '#1d4ed8' },
  { test: /天翼|cloud\.189|189/i, name: '天翼云盘', icon: '翼', c1: '#38bdf8', c2: '#0369a1' },
  { test: /115/i, name: '115 网盘', icon: '115', c1: '#4ade80', c2: '#15803d' },
  { test: /123/i, name: '123 云盘', icon: '123', c1: '#fb923c', c2: '#ea580c' },
  { test: /pikpak/i, name: 'PikPak', icon: 'P', c1: '#c084fc', c2: '#7e22ce' },
  { test: /Google|drive\.google/i, name: 'Google Drive', icon: 'G', c1: '#34d399', c2: '#2563eb' },
  { test: /OneDrive/i, name: 'OneDrive', icon: 'O', c1: '#38bdf8', c2: '#0369a1' },
  { test: /Dropbox/i, name: 'Dropbox', icon: 'D', c1: '#60a5fa', c2: '#1d4ed8' },
];
function netdiskMeta(link) {
  const text = `${link?.label || ''} ${link?.url || ''}`;
  return NETDISK_PROVIDERS.find((p) => p.test.test(text))
    || { name: '网盘下载', icon: '盘', c1: '#fbbf24', c2: '#ea580c' };
}

/* ===== 轮播:游标单调前进 + 按需追加克隆,看完一轮继续同方向滚动 ===== */
// 截图方向:竖屏窄一点,横屏(游戏/桌面端截图)更宽
const isLandscape = computed(() => props.app.orientation === 'landscape');
const SLIDE_W = computed(() => (isLandscape.value ? 340 : 214));
const GAP = 16;
const clones = ref(3);          // 克隆份数,随游标前进而追加,保证右侧始终有内容
const cursor = ref(0);          // 当前居中卡片索引,单调前进,不倒带
let autoTimer = null;

const slides = computed(() => {
  const list = shotList.value;
  if (!list.length) return [];
  const out = [];
  for (let c = 0; c < clones.value; c += 1) out.push(...list);
  return out;
});
const realIdx = computed(() =>
  shotCount.value ? ((cursor.value % shotCount.value) + shotCount.value) % shotCount.value : 0
);
// 用 CSS 百分比定位当前项到正中,不依赖容器宽度测量;
// cursor 只增不减,transform 单调左移,不会出现滚回第一张的倒带
const trackStyle = computed(() => ({
  transform: `translateX(calc(50% - ${SLIDE_W.value / 2 + cursor.value * (SLIDE_W.value + GAP)}px))`,
}));
// 游标后面至少保留一份完整克隆,不够就追加(不删前面的,保证 cursor 索引有效)
function ensureRoom() {
  const n = shotCount.value;
  if (!n) return;
  while (cursor.value + n >= slides.value.length) clones.value += 1;
}
function go(step) {
  const n = shotCount.value;
  if (n <= 1) return;
  const next = cursor.value + step;
  if (next < 0) return;          // 开头不再往前退,避免索引越界
  cursor.value = next;
  ensureRoom();
}
function goTo(i) {
  const n = shotCount.value;
  if (!n) return;
  cursor.value = Math.max(0, cursor.value - realIdx.value + i);
  ensureRoom();
}
function pauseAuto() {
  clearInterval(autoTimer);
  autoTimer = null;
}
function resumeAuto() {
  if (autoTimer || shotCount.value <= 1 || viewerIdx.value >= 0) return;
  autoTimer = setInterval(() => go(1), 4200);
}

// 拖拽/滑动手势
let dragX = 0;
let dragging = false;
const suppressClick = ref(false);
function onDragStart(e) {
  if (shotCount.value <= 1) return;
  dragging = true;
  dragX = e.clientX;
  pauseAuto();
}
function onDragEnd(e) {
  if (!dragging) return;
  dragging = false;
  const dx = e.clientX - dragX;
  if (Math.abs(dx) > 45) {
    go(dx > 0 ? -1 : 1);
    suppressClick.value = true; // 拖动结束后不要顺带触发点击
    setTimeout(() => (suppressClick.value = false), 60);
  }
  resumeAuto();
}
function onSlideClick(i) {
  if (suppressClick.value) return;
  if (i === cursor.value) openViewer(realIdx.value);
  else go(i > cursor.value ? 1 : -1);
}

/* ===== 大图查看 ===== */
function openViewer(i) {
  if (!shotCount.value) return;
  viewerIdx.value = i;
  pauseAuto();
}
function closeViewer() {
  viewerIdx.value = -1;
  resumeAuto();
}
function stepViewer(d) {
  const n = shotCount.value;
  if (!n) return;
  viewerIdx.value = (viewerIdx.value + d + n) % n;
}
function onKey(e) {
  if (viewerIdx.value >= 0) {
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowRight') stepViewer(1);
    else if (e.key === 'ArrowLeft') stepViewer(-1);
    return;
  }
  if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
}

function back() {
  navigate('/');
}
function goCategory(sub = '') {
  if (props.app.category) navigate(categoryPath('app', props.app.category, sub));
}

function trackResourceClick() {
  api.appClick(props.app._id).then((r) => {
    clickCount.value = r.clicks;
    const inStore = store.apps.find((a) => a._id === props.app._id);
    if (inStore) inStore.clicks = r.clicks;
  }).catch(() => {});
}
function download() {
  if (!props.app.downloadUrl) return showToast('暂未提供下载地址');
  window.open(props.app.downloadUrl, '_blank', 'noopener');
  trackResourceClick();
}
function openNetdisk(link) {
  if (!link?.url) return showToast('暂未提供该网盘链接');
  window.open(link.url, '_blank', 'noopener');
  trackResourceClick();
}
async function copyNetdisk(link) {
  if (!link?.url) return showToast('暂未提供该网盘链接');
  const text = link.code ? `${link.url} 提取码: ${link.code}` : link.url;
  try {
    await navigator.clipboard.writeText(text);
    showToast(link.code ? '链接和提取码已复制' : '链接已复制');
  } catch {
    showToast(`请手动复制: ${text}`);
  }
  trackResourceClick();
}

// 点赞:本地去重,同一浏览器只计一次
async function doLike() {
  try {
    const r = liked.value
      ? await api.appUnlike(props.app._id)
      : await api.appLike(props.app._id);
    toggleLikeLocal(props.app._id);
    liked.value = !liked.value;
    likeCount.value = r.likes;
    const inStore = store.apps.find((a) => a._id === props.app._id);
    if (inStore) inStore.likes = r.likes;
    showToast(liked.value ? '已点赞 ❤️' : '已取消点赞');
  } catch (e) {
    showToast(e.status === 404 ? '点赞接口未生效,请重启 Node 服务后再试' : e.message);
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(location.href);
    showToast('链接已复制');
  } catch {
    showToast('复制失败,请手动复制地址栏链接');
  }
}

// 同类推荐:优先同一级 + 同二级,其次同一级,最后其它 APP
const sameSubApps = computed(() => {
  const a = props.app;
  if (!a.category || !a.subcategory) return [];
  return store.apps.filter(
    (x) => x._id !== a._id && x.category === a.category && x.subcategory === a.subcategory
  );
});
const sameCatApps = computed(() => {
  const a = props.app;
  if (!a.category) return [];
  return store.apps.filter(
    (x) => x._id !== a._id && x.category === a.category && !sameSubApps.value.some((y) => y._id === x._id)
  );
});
const related = computed(() => {
  const a = props.app;
  const others = store.apps.filter(
    (x) => x._id !== a._id && !sameSubApps.value.some((y) => y._id === x._id) && !sameCatApps.value.some((y) => y._id === x._id)
  );
  return [...sameSubApps.value, ...sameCatApps.value, ...others].slice(0, 4);
});
const relatedTitle = computed(() => {
  if (sameSubApps.value.length) return '同二级分类推荐';
  if (sameCatApps.value.length) return '同类型 APP 推荐';
  return '更多 APP 推荐';
});

function resetCarousel() {
  clones.value = 3;
  cursor.value = shotCount.value || 0;   // 从第二份克隆开始,左侧留一组可回看
  ensureRoom();
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  nextTick(() => { resetCarousel(); resumeAuto(); });
  api.appView(props.app._id)
    .then((r) => { viewCount.value = r.views; })
    .catch(() => {});
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  pauseAuto();
});

watch(
  () => props.app._id,
  () => {
    iconOk.value = null;
    viewerIdx.value = -1;
    liked.value = isLiked(props.app._id);
    likeCount.value = props.app.likes || 0;
    viewCount.value = props.app.views || 0;
    clickCount.value = props.app.clicks || 0;
    nextTick(resetCarousel);
  }
);
</script>

<template>
  <div class="detail-wrap">
    <!-- 详情页左右广告位:宽屏时显示在内容两侧,sticky 跟随滚动;窄屏自动隐藏 -->
    <aside class="side-ad"><AdZone position="detailL" keep-on-search /></aside>
    <div class="app-detail">
    <div class="nav-row">
      <button class="back-btn" @click="back">
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16">
          <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回
      </button>
      <!-- 面包屑:APP 推荐 / 二级分类(效率、财务…) -->
      <span class="crumb">APP 推荐</span>
      <template v-if="app.category">
        <span class="crumb-sep">/</span>
        <button class="crumb-pill" @click="goCategory()">📱 {{ app.category }}</button>
      </template>
      <template v-if="app.subcategory">
        <span class="crumb-sep">/</span>
        <button class="crumb-pill" @click="goCategory(app.subcategory)">📁 {{ app.subcategory }}</button>
      </template>
    </div>

    <!-- 详情页模块:顺序由后台拖拽保存的 sectionOrder 决定 -->
    <template v-for="section in visibleSections" :key="section">
    <div v-if="section === 'hero'" class="hero">
      <span class="icon">
        <img
          v-if="app.icon && iconOk !== false" :src="app.icon" alt=""
          referrerpolicy="no-referrer" @load="iconOk = true" @error="iconOk = false"
        />
        <span v-else class="fb">{{ (app.name || '?').charAt(0).toUpperCase() }}</span>
      </span>
      <div class="info">
        <div class="title-row">
          <h1>{{ app.name }}</h1>
          <span class="plat">{{ platform.icon }} {{ platform.label }}</span>
        </div>
        <p class="desc">{{ app.description || '暂无简介' }}</p>
        <div class="meta">
          <span v-if="app.subcategory" class="tag app-cat">📁 {{ app.subcategory }}</span>
          <span v-else-if="app.category" class="tag app-cat">📂 {{ app.category }}</span>
          <span v-if="app.version" class="tag">版本 {{ app.version }}</span>
          <span v-if="app.size" class="tag">大小 {{ app.size }}</span>
          <span v-if="clickCount" class="tag">🔥 {{ clickCount }} 次下载</span>
          <span
            v-for="t in app.tags || []" :key="t" class="tag app-tag"
            :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
            :title="`标签:${t}`"
          >{{ t }}</span>
        </div>
      </div>
      <button class="dl-btn" :disabled="!app.downloadUrl" @click="download">
        {{ app.downloadUrl ? '⬇ 下载安装' : '暂无下载地址' }}
      </button>
    </div>

    <!-- Markdown 详情介绍 -->
    <section v-if="section === 'details' && detailsHtml" class="details-block">
      <header class="sec-head">
        <h2>应用详情</h2>
        <span class="md-badge">Markdown</span>
      </header>
      <div class="md-body" v-html="detailsHtml"></div>
    </section>

    <!-- 网盘资源:一行一个卡片,按服务商区分图标,地址默认隐藏 -->
    <section v-if="section === 'netdisk' && netdiskLinks.length" class="netdisk-block">
      <header class="sec-head">
        <h2>网盘资源</h2><span class="count">{{ netdiskLinks.length }} 个网盘</span>
        <span class="sec-tip">点击卡片新窗口打开 · 复制按钮可复制完整链接</span>
      </header>
      <div class="netdisk-list">
        <div v-for="(l, i) in netdiskLinks" :key="i" class="netdisk-row"
          :style="{ '--dk-c1': netdiskMeta(l).c1, '--dk-c2': netdiskMeta(l).c2 }">
          <button class="netdisk-open" @click="openNetdisk(l)">
            <span class="dk-icon">{{ netdiskMeta(l).icon }}</span>
            <span class="dk-body">
              <b>{{ l.label || netdiskMeta(l).name }}</b>
              <small>{{ netdiskMeta(l).name }} · 点击打开</small>
            </span>
            <span v-if="l.code" class="dk-code">提取码 {{ l.code }}</span>
            <span class="dk-go">↗</span>
          </button>
          <button class="dk-copy" :title="l.code ? '复制网盘链接和提取码' : '复制网盘链接'"
            @click="copyNetdisk(l)">📋 复制</button>
        </div>
      </div>
    </section>

    <!-- 运行截图轮播 -->
    <section v-if="section === 'shots' && shotCount" class="shots-block">
      <header class="sec-head">
        <h2>运行截图</h2>
        <span class="count">{{ realIdx + 1 }} / {{ shotCount }}</span>
        <div class="arrows">
          <button class="arrow-btn" title="上一张" @click="go(-1)">‹</button>
          <button class="arrow-btn" title="下一张" @click="go(1)">›</button>
        </div>
      </header>

      <div
        class="carousel"
        @mouseenter="pauseAuto" @mouseleave="resumeAuto"
        @pointerdown="onDragStart" @pointerup="onDragEnd" @pointercancel="onDragEnd"
      >
        <div class="track" :style="trackStyle">
          <figure
            v-for="(src, i) in slides" :key="i"
            class="slide" :class="{ active: i === cursor, landscape: isLandscape }"
            :style="{ width: SLIDE_W + 'px' }"
            @click="onSlideClick(i)"
          >
            <img v-if="!brokenShots[src]" :src="src" :alt="`${app.name} 截图 ${(i % shotCount) + 1}`"
              loading="lazy" draggable="false" @error="markShotBroken(src)" />
            <span v-else class="shot-fb">🖼</span>
          </figure>
        </div>
      </div>

      <div v-if="shotCount > 1" class="dots">
        <button
          v-for="(s, i) in shotList" :key="'d' + i" class="dot"
          :class="{ on: i === realIdx }" :title="`第 ${i + 1} 张`"
          @click="goTo(i)"
        />
      </div>
    </section>
    <div v-else-if="section === 'shots'" class="empty-shots">开发者还没有上传运行截图</div>

    <!-- 统计区:与网站详情页同一套口径 -->
    <div v-if="section === 'stats'" class="stats">
      <div class="stat heat">
        <b>🔥 {{ heat }}</b>
        <span>热度<em v-if="rank">(全站第 {{ rank }})</em></span>
      </div>
      <div class="stat">
        <b>👁 {{ viewCount }}</b>
        <span>详情浏览</span>
      </div>
      <div class="stat">
        <b>🚀 {{ clickCount }}</b>
        <span>下载次数</span>
      </div>
      <div class="stat">
        <b>❤️ {{ likeCount }}</b>
        <span>获得点赞</span>
      </div>
      <div v-if="createdAt" class="stat">
        <b>📅 {{ createdAt }}</b>
        <span>收录时间</span>
      </div>
    </div>

    <div v-if="section === 'actions'" class="actions">
      <button class="btn primary" :disabled="!app.downloadUrl" @click="download">
        {{ app.downloadUrl ? '🚀 下载安装' : '暂无下载地址' }}
      </button>
      <button class="btn like" :class="{ liked }" @click="doLike">
        {{ liked ? '❤️ 已点赞' : '🤍 点赞' }}
      </button>
      <button class="btn" @click="copyLink">📋 复制链接</button>
    </div>

    <!-- 详情页广告位:每个页面只渲染一次,固定在相关推荐上方 -->
    <AdZone v-if="section === adAnchor" position="detail" keep-on-search />

    <!-- 同类型 APP 推荐 -->
    <section v-if="section === 'related' && related.length" class="related">
      <h2>{{ relatedTitle }}</h2>
      <div class="grid">
        <AppCard v-for="a in related" :key="a._id" :app="a" />
      </div>
    </section>

    <CommentSection v-if="section === 'comments'" target-type="app" :target-id="app._id" />
    </template>

    <!-- 大图查看器 -->
    <div v-if="viewerIdx >= 0" class="viewer" @click.self="closeViewer">
      <button class="v-close" title="关闭(Esc)" @click="closeViewer">✕</button>
      <button v-if="shotCount > 1" class="v-nav prev" title="上一张" @click.stop="stepViewer(-1)">‹</button>
      <img v-if="!brokenShots[shotList[viewerIdx]]" class="v-img" :src="shotList[viewerIdx]"
        :alt="`${app.name} 截图`" @error="markShotBroken(shotList[viewerIdx])" />
      <span v-else class="v-fb">🖼 图片加载失败</span>
      <button v-if="shotCount > 1" class="v-nav next" title="下一张" @click.stop="stepViewer(1)">›</button>
      <span class="v-count">{{ viewerIdx + 1 }} / {{ shotCount }}</span>
    </div>
    </div>
    <aside class="side-ad"><AdZone position="detailR" keep-on-search /></aside>
  </div>
</template>

<style scoped>
/* 详情页布局:与文章详情页一致 —— 整体居中,左右广告列 sticky 跟随,窄屏隐藏 */
.detail-wrap { display: flex; gap: 16px; align-items: flex-start; max-width: 1280px; margin: 0 auto; padding: 18px 22px; width: 100%; }
.app-detail { flex: 1; min-width: 0; }
.side-ad { flex: 0 0 180px; position: sticky; top: 88px; }
/* 竖幅广告最高不超过视口一半,超出裁剪不变形 */
.side-ad :deep(.ad-img img) { max-height: 50vh; object-fit: cover; }
@media (max-width: 900px) {
  .side-ad { display: none; }
}
.app-detail { padding: 8px 0 40px; }
.nav-row { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.back-btn {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 12px 6px 8px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 13px; cursor: pointer; transition: all 0.2s;
}
.back-btn:hover { border-color: var(--accent); color: var(--accent); }
.crumb { font-size: 12.5px; color: var(--text-soft); }
.crumb-sep { font-size: 12.5px; color: var(--text-soft); opacity: 0.7; }
.cat-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 12px; border-radius: 999px;
  border: 1px solid transparent; background: var(--accent-soft); color: var(--accent);
  font-size: 13px; font-weight: 500;
}

.hero {
  display: flex; align-items: flex-start; gap: 16px;
  padding: 18px; border-radius: 18px;
  background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow);
  backdrop-filter: blur(8px);
}
.icon {
  flex: none; width: 72px; height: 72px; border-radius: 18px; overflow: hidden;
  background: var(--accent-soft); display: flex; align-items: center; justify-content: center;
}
.icon img { width: 48px; height: 48px; object-fit: contain; }
.icon .fb { font-size: 28px; font-weight: 700; color: var(--accent); }
.info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
h1 { margin: 0; font-size: 22px; }
.plat {
  font-size: 11.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 8px; padding: 3px 7px;
}
.desc { margin: 0; font-size: 13.5px; color: var(--text-soft); line-height: 1.6; }
.meta { display: flex; flex-wrap: wrap; gap: 6px; }
.tag {
  font-size: 11.5px; color: var(--text-soft); background: var(--bg-soft);
  border-radius: 8px; padding: 3px 8px;
}
.tag.app-cat { color: var(--accent); background: var(--accent-soft); }
.tag.app-sub { color: var(--text-soft); background: var(--bg-soft); border: 1px dashed var(--accent-soft); }
.cat-chip.sub { color: var(--text-soft); background: var(--bg-soft); border-color: var(--border); }
.dl-btn {
  flex: none; align-self: center;
  padding: 10px 18px; border: none; border-radius: 12px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
  transition: opacity 0.2s;
}
.dl-btn:hover { opacity: 0.9; }
.dl-btn:disabled { background: var(--bg-soft); color: var(--text-soft); cursor: not-allowed; }

/* ===== Markdown 详情介绍 ===== */
.details-block {
  margin-top: 18px; padding: 18px 22px;
  border-radius: 18px; border: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--card)), var(--card));
  box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.details-block .sec-head { margin-bottom: 10px; }
.md-badge {
  font-size: 11px; padding: 2px 8px; border-radius: 6px;
  background: var(--accent-soft); color: var(--accent);
}
.details-block :deep(.md-body) { font-size: 13.5px; line-height: 1.8; color: var(--text); }
.details-block :deep(.md-body > :first-child) { margin-top: 0; }
.details-block :deep(.md-body > :last-child) { margin-bottom: 0; }
.details-block :deep(.md-body h2) {
  font-size: 18px; margin: 18px 0 8px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  -webkit-background-clip: text; background-clip: text; color: transparent;
}
.details-block :deep(.md-body h3) { font-size: 15px; margin: 14px 0 6px; color: var(--accent); }
.details-block :deep(.md-body p) { margin: 8px 0; }
.details-block :deep(.md-body blockquote) {
  margin: 10px 0; padding: 8px 14px;
  border-left: 3px solid var(--accent); border-radius: 0 10px 10px 0;
  background: var(--accent-soft); color: var(--text-soft);
}
.details-block :deep(.md-body ul) { margin: 8px 0; padding-left: 22px; }
.details-block :deep(.md-body li) { margin: 4px 0; }
.details-block :deep(.md-body li::marker) { color: var(--accent); }
.details-block :deep(.md-body code) {
  padding: 2px 6px; border-radius: 6px;
  background: var(--bg-soft); color: var(--accent); font-size: 12.5px;
}
.details-block :deep(.md-body pre) { background: var(--bg-soft); padding: 12px; border-radius: 10px; overflow: auto; }
.details-block :deep(.md-body a) { color: var(--accent); text-decoration: underline; }
.details-block :deep(.md-body hr) { border: 0; border-top: 1px solid var(--border); margin: 14px 0; }
.details-block :deep(.md-body strong) { color: var(--accent); }
.details-block :deep(.md-body em) { color: var(--text-soft); }
.details-block :deep(.md-body table) { width: 100%; border-collapse: collapse; }
.details-block :deep(.md-body th, .md-body td) { border: 1px solid var(--border); padding: 6px 10px; }

/* ===== 网盘资源:一行一个,图标与配色跟随网盘类型,地址默认隐藏 ===== */
.netdisk-block {
  margin-top: 18px; padding: 18px 22px; border-radius: 18px;
  border: 1px solid var(--border); box-shadow: var(--shadow); backdrop-filter: blur(8px);
  background: linear-gradient(135deg, color-mix(in srgb, #f59e0b 7%, var(--card)), var(--card));
}
.netdisk-list { display: flex; flex-direction: column; gap: 10px; }
.netdisk-row {
  display: flex; align-items: stretch; gap: 8px; padding: 8px; border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--dk-c1) 26%, var(--border));
  background: linear-gradient(135deg, color-mix(in srgb, var(--dk-c1) 7%, var(--panel-solid)), var(--panel-solid));
  transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s;
}
.netdisk-row:hover {
  transform: translateY(-2px); border-color: var(--dk-c1);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--dk-c1) 16%, transparent);
}
.netdisk-open {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 6px 8px;
  border: 0; background: transparent; color: var(--text); text-align: left; cursor: pointer;
}
.dk-icon {
  flex: none; width: 46px; height: 46px; border-radius: 13px; display: flex;
  align-items: center; justify-content: center; color: #fff; font-size: 16px; font-weight: 800;
  letter-spacing: -0.4px; background: linear-gradient(135deg, var(--dk-c1), var(--dk-c2));
  box-shadow: 0 8px 18px color-mix(in srgb, var(--dk-c1) 30%, transparent);
}
.dk-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dk-body b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dk-body small { font-size: 11px; color: var(--text-soft); }
.dk-code {
  flex: none; padding: 5px 9px; border-radius: 9px; white-space: nowrap; font-size: 11px; font-weight: 600;
  color: var(--dk-c2); border: 1px dashed var(--dk-c1);
  background: color-mix(in srgb, var(--dk-c1) 12%, transparent);
}
.dk-go {
  flex: none; width: 28px; height: 28px; border-radius: 8px; display: flex;
  align-items: center; justify-content: center; font-size: 14px;
  color: var(--text-soft); background: var(--bg-soft);
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.netdisk-row:hover .dk-go { background: var(--dk-c1); color: #fff; transform: translate(2px, -2px); }
.dk-copy {
  flex: none; align-self: stretch; min-width: 78px; display: flex; align-items: center;
  justify-content: center; gap: 5px; padding: 0 12px; border: 0; border-radius: 12px;
  color: #fff; font-size: 12px; font-weight: 600; cursor: pointer;
  background: linear-gradient(135deg, var(--dk-c1), var(--dk-c2));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dk-c1) 24%, transparent);
  transition: filter 0.18s, transform 0.18s;
}
.dk-copy:hover { filter: brightness(1.08); transform: translateY(-1px); }

/* ===== 截图轮播 ===== */
.shots-block { margin-top: 22px; }
.sec-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.sec-head h2 { margin: 0; font-size: 16px; }
.count { font-size: 12px; color: var(--text-soft); }
.sec-tip { margin-left: auto; font-size: 11px; color: var(--text-soft); }
.arrows { margin-left: auto; display: flex; gap: 6px; }
.arrow-btn {
  width: 30px; height: 30px; border-radius: 50%; cursor: pointer;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 17px; line-height: 1; display: flex; align-items: center; justify-content: center;
  transition: all 0.18s;
}
.arrow-btn:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }

.carousel {
  position: relative; overflow: hidden; padding: 8px 0 10px;
  cursor: grab; touch-action: pan-y; user-select: none;
  border-radius: 18px;
  background: radial-gradient(120% 80% at 50% 0%, var(--accent-soft), transparent 70%);
}
.carousel:active { cursor: grabbing; }
.track {
  display: flex; gap: 16px; align-items: center; will-change: transform;
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.track.no-anim { transition: none; }
.slide {
  flex: none; margin: 0; overflow: hidden; border-radius: 18px;
  border: 1px solid var(--border); background: var(--bg-soft);
  opacity: 0.42; transform: scale(0.86);
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.5s, border-color 0.3s, box-shadow 0.3s;
  cursor: pointer;
}
.slide img { display: block; width: 100%; height: auto; }
.shot-fb {
  display: flex; align-items: center; justify-content: center;
  width: 100%; aspect-ratio: 16 / 9; font-size: 30px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 10px;
}
/* 横屏截图:统一 16:9 展示,避免不同分辨率高低不齐 */
.slide.landscape img { aspect-ratio: 16 / 9; object-fit: cover; }
.slide.active {
  opacity: 1; transform: scale(1);
  border-color: var(--accent); box-shadow: var(--shadow-hover);
  cursor: zoom-in;
}

.dots { display: flex; justify-content: center; gap: 6px; margin-top: 6px; }
.dot {
  width: 7px; height: 7px; padding: 0; border-radius: 50%;
  border: none; background: var(--border); cursor: pointer; transition: all 0.2s;
}
.dot.on { background: var(--accent); width: 20px; border-radius: 999px; }

.empty-shots {
  margin-top: 22px; padding: 24px; text-align: center;
  font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}

/* 统计区(与网站详情页同一套样式) */
.stats {
  display: grid; gap: 10px; margin: 16px 0 20px;
  grid-template-columns: repeat(auto-fit, minmax(122px, 1fr));
  padding: 14px;
  border-radius: 18px;
  border: 1px solid var(--border);
  background:
    linear-gradient(120deg, color-mix(in srgb, var(--accent) 10%, transparent), transparent 60%),
    color-mix(in srgb, var(--accent) 3%, var(--card));
  box-shadow: var(--shadow);
}
.stat {
  padding: 12px 14px; border-radius: 12px;
  background: color-mix(in srgb, var(--panel-solid) 62%, transparent);
  border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 5px;
  transition: transform 0.15s, border-color 0.15s, background 0.15s;
}
.stat:hover { transform: translateY(-2px); border-color: var(--accent-soft); background: var(--panel-solid); }
.stat b { font-size: 17px; display: flex; align-items: center; gap: 6px; height: 24px; line-height: 24px; }
.stat span { font-size: 12px; line-height: 16px; color: var(--text-soft); }
.stat span em { font-style: normal; color: var(--accent); }
.stat.heat {
  background: linear-gradient(135deg, var(--accent-soft), transparent), color-mix(in srgb, var(--panel-solid) 62%, transparent);
  border-color: var(--accent-soft);
}
.stat.heat b { color: var(--accent); }
.stat.heat:hover { background: linear-gradient(135deg, var(--accent-soft), transparent), var(--panel-solid); }

.actions { display: flex; gap: 12px; margin: 0 0 24px; flex-wrap: wrap; }
.actions:has(+ .ad-zone.adp-detail) { margin-bottom: 0; }
.actions .btn { padding: 9px 16px; }
.btn.like { color: var(--text-soft); }
.btn.like.liked { color: #ef4444; border-color: #ef4444; background: rgba(239, 68, 68, 0.08); }

/* 同类型推荐 */
.related { margin-top: 30px; }
.related h2 { margin: 0 0 12px; font-size: 17px; }
.grid {
  display: grid; gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(232px, 1fr));
}

/* 大图查看器 */
.viewer {
  position: fixed; inset: 0; z-index: 200;
  display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 23, 0.86); backdrop-filter: blur(6px);
}
.v-img {
  max-width: min(92vw, 560px); max-height: 86vh;
  border-radius: 14px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}
.v-fb { color: #fff; font-size: 15px; }
.v-close {
  position: absolute; top: 18px; right: 20px;
  width: 34px; height: 34px; border-radius: 50%; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.25); background: rgba(255, 255, 255, 0.12);
  color: #fff; font-size: 15px;
}
.v-nav {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 42px; height: 60px; border-radius: 12px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.1);
  color: #fff; font-size: 26px; line-height: 1;
}
.v-nav.prev { left: 18px; }
.v-nav.next { right: 18px; }
.v-nav:hover, .v-close:hover { background: rgba(255, 255, 255, 0.22); }
.v-count {
  position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%);
  font-size: 12.5px; color: rgba(255, 255, 255, 0.85);
}

@media (max-width: 720px) {
  .app-detail { padding: 14px 14px 30px; }
  .hero { flex-wrap: wrap; }
  .dl-btn { width: 100%; }
  .netdisk-block { padding: 14px; }
  .netdisk-row { flex-wrap: wrap; }
  .netdisk-open { flex-basis: 100%; }
  .dk-copy { width: 100%; padding: 8px; }
  .sec-tip { display: none; }
}
</style>
