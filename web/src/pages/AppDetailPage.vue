<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, navigate, showToast, isLiked, toggleLikeLocal } from '../store.js';
import { api } from '../api.js';
import { tagColor } from '../utils/tagcolor.js';
import { marked } from 'marked';
import AppCard from '../components/apps/AppCard.vue';
import CommentSection from '../components/comments/CommentSection.vue';
import AdZone from '../components/ads/AdZone.vue';

const props = defineProps({ app: { type: Object, required: true } });

const shotList = computed(() => (props.app.screenshots || []).filter(Boolean));
const shotCount = computed(() => shotList.value.length);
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
// 面包屑里的二级分类(一级「APP 推荐」已作为固定前缀,避免重复)
const catPath = computed(() => {
  const c = props.app.category && props.app.category !== 'APP 推荐' ? props.app.category : '';
  return [c, props.app.subcategory || ''].filter(Boolean);
});

/* ===== 轮播:三份克隆实现无限循环,居中放大 + 两侧预览 ===== */
// 截图方向:竖屏窄一点,横屏(游戏/桌面端截图)更宽
const isLandscape = computed(() => props.app.orientation === 'landscape');
const SLIDE_W = computed(() => (isLandscape.value ? 340 : 214));
const GAP = 16;
const slides = computed(() => {
  const list = shotList.value;
  return list.length ? [...list, ...list, ...list] : [];
});
const pos = ref(0);            // 在 slides 中的下标
const noAnim = ref(false);     // 循环跳回时临时关闭过渡
const viewport = ref(null);
const containerW = ref(0);
let autoTimer = null;
let ro = null;

const realIdx = computed(() => (shotCount.value ? ((pos.value % shotCount.value) + shotCount.value) % shotCount.value : 0));
const trackStyle = computed(() => {
  const w = containerW.value || 0;
  const offset = w / 2 - SLIDE_W.value / 2 - pos.value * (SLIDE_W.value + GAP);
  return { transform: `translateX(${offset}px)` };
});

function measure() {
  containerW.value = viewport.value?.clientWidth || 0;
}
function jumpTo(p) {
  noAnim.value = true;
  pos.value = p;
  requestAnimationFrame(() => requestAnimationFrame(() => (noAnim.value = false)));
}
// 走到克隆区边界后,无动画跳回中间那一份,视觉上无限循环
function onTrackEnd() {
  const n = shotCount.value;
  if (n <= 1) return;
  if (pos.value >= 2 * n) jumpTo(pos.value - n);
  else if (pos.value < n) jumpTo(pos.value + n);
}
function go(step) {
  if (shotCount.value <= 1) return;
  pos.value += step;
}
function goTo(i) {
  const n = shotCount.value;
  if (!n) return;
  // 先把目标换算到当前所在的中间组附近,避免长距离飞过
  const base = pos.value - realIdx.value;
  pos.value = base + i;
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
  if (i === pos.value) openViewer(realIdx.value);
  else go(i > pos.value ? 1 : -1);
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

function download() {
  if (!props.app.downloadUrl) return showToast('暂未提供下载地址');
  window.open(props.app.downloadUrl, '_blank', 'noopener');
  api.appClick(props.app._id).then((r) => {
    clickCount.value = r.clicks;
    const inStore = store.apps.find((a) => a._id === props.app._id);
    if (inStore) inStore.clicks = r.clicks;
  }).catch(() => {});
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
  pos.value = shotCount.value ? shotCount.value : 0; // 对齐到中间那一份
  nextTick(measure);
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', measure);
  if (window.ResizeObserver) {
    ro = new ResizeObserver(measure);
    if (viewport.value) ro.observe(viewport.value);
  }
  nextTick(() => {
    measure();
    resetCarousel();
    resumeAuto();
  });
  api.appView(props.app._id)
    .then((r) => { viewCount.value = r.views; })
    .catch(() => {});
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', measure);
  ro?.disconnect();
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
      <template v-for="p in catPath" :key="p">
        <span class="crumb-sep">/</span>
        <span class="cat-chip sub">📁 {{ p }}</span>
      </template>
    </div>

    <div class="hero">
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
    <section v-if="detailsHtml" class="details-block">
      <header class="sec-head">
        <h2>应用详情</h2>
        <span class="md-badge">Markdown</span>
      </header>
      <div class="md-body" v-html="detailsHtml"></div>
    </section>

    <!-- 运行截图轮播 -->
    <section v-if="shotCount" class="shots-block">
      <header class="sec-head">
        <h2>运行截图</h2>
        <span class="count">{{ realIdx + 1 }} / {{ shotCount }}</span>
        <div class="arrows">
          <button class="arrow-btn" title="上一张" @click="go(-1)">‹</button>
          <button class="arrow-btn" title="下一张" @click="go(1)">›</button>
        </div>
      </header>

      <div
        ref="viewport" class="carousel"
        @mouseenter="pauseAuto" @mouseleave="resumeAuto"
        @pointerdown="onDragStart" @pointerup="onDragEnd" @pointercancel="onDragEnd"
      >
        <div
          class="track" :class="{ 'no-anim': noAnim }" :style="trackStyle"
          @transitionend.self="onTrackEnd"
        >
          <figure
            v-for="(src, i) in slides" :key="i"
            class="slide" :class="{ active: i === pos, landscape: isLandscape }"
            :style="{ width: SLIDE_W + 'px' }"
            @click="onSlideClick(i)"
          >
            <img :src="src" :alt="`${app.name} 截图 ${(i % shotCount) + 1}`" loading="lazy" draggable="false" />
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
    <div v-else class="empty-shots">开发者还没有上传运行截图</div>

    <!-- 统计区:与网站详情页同一套口径 -->
    <div class="stats">
      <div class="stat heat">
        <b>🔥 {{ heat }}</b>
        <span>热度</span>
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

    <div class="actions">
      <button class="btn primary" :disabled="!app.downloadUrl" @click="download">
        {{ app.downloadUrl ? '🚀 下载安装' : '暂无下载地址' }}
      </button>
      <button class="btn like" :class="{ liked }" @click="doLike">
        {{ liked ? '❤️ 已点赞' : '🤍 点赞' }}
      </button>
      <button class="btn" @click="copyLink">📋 复制链接</button>
    </div>

    <!-- 详情页广告位(后台「广告」里位置选「详情页」,与网站详情页共用) -->
    <AdZone position="detail" keep-on-search />

    <!-- 同类型 APP 推荐 -->
    <section v-if="related.length" class="related">
      <h2>{{ relatedTitle }}</h2>
      <div class="grid">
        <AppCard v-for="a in related" :key="a._id" :app="a" />
      </div>
    </section>

    <CommentSection target-type="app" :target-id="app._id" />

    <!-- 大图查看器 -->
    <div v-if="viewerIdx >= 0" class="viewer" @click.self="closeViewer">
      <button class="v-close" title="关闭(Esc)" @click="closeViewer">✕</button>
      <button v-if="shotCount > 1" class="v-nav prev" title="上一张" @click.stop="stepViewer(-1)">‹</button>
      <img class="v-img" :src="shotList[viewerIdx]" :alt="`${app.name} 截图`" />
      <button v-if="shotCount > 1" class="v-nav next" title="下一张" @click.stop="stepViewer(1)">›</button>
      <span class="v-count">{{ viewerIdx + 1 }} / {{ shotCount }}</span>
    </div>
    </div>
    <aside class="side-ad"><AdZone position="detailR" keep-on-search /></aside>
  </div>
</template>

<style scoped>
/* 详情页布局:宽屏时左右挂广告列(sticky),窄屏自动隐藏、内容居中 */
.detail-wrap { display: flex; justify-content: center; gap: 20px; width: 100%; }
.side-ad {
  display: flex; align-items: flex-start; justify-content: center;
  flex: 0 1 180px; max-width: 180px; min-width: 0; align-self: stretch;
}
.side-ad :deep(.ad-zone) {
  position: sticky; top: 86px;
  width: 100%; max-width: 180px;
  display: flex; flex-direction: column; gap: 10px;
}
@media (max-width: 900px) {
  .detail-wrap { flex-wrap: wrap; gap: 12px; }
  .app-detail { order: -1; flex: 1 1 100%; }
  .side-ad { flex: 1 1 calc(50% - 6px); max-width: none; align-self: auto; }
  .side-ad :deep(.ad-zone) { position: static; }
}
.app-detail {
  width: 100%; max-width: 900px; margin: 0 auto; padding: 20px 22px 40px;
}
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

/* ===== 截图轮播 ===== */
.shots-block { margin-top: 22px; }
.sec-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.sec-head h2 { margin: 0; font-size: 16px; }
.count { font-size: 12px; color: var(--text-soft); }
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

/* 统计区(与网站详情页一致) */
.stats { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
.stat {
  flex: 1 1 128px; min-width: 112px;
  display: flex; flex-direction: column; gap: 3px;
  padding: 12px 14px; border-radius: 14px;
  background: var(--card); border: 1px solid var(--border);
}
.stat b { font-size: 15px; font-weight: 600; }
.stat span { font-size: 11.5px; color: var(--text-soft); }
.stat.heat { border-color: var(--accent-soft); background: var(--accent-soft); }
.stat.heat b { color: var(--accent); }

.actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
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
}
</style>
