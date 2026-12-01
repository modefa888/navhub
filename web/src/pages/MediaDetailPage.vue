<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, navigate, showToast, isLiked, toggleLikeLocal } from '../store.js';
import { api } from '../api.js';
import { tagColor } from '../utils/tagcolor.js';
import { marked } from 'marked';
import MediaCard from '../components/media/MediaCard.vue';
import CommentSection from '../components/comments/CommentSection.vue';
import AdZone from '../components/ads/AdZone.vue';

const props = defineProps({ media: { type: Object, required: true } });

const posterOk = ref(null);
const viewerIdx = ref(-1);
const detailsHtml = computed(() => (props.media.details ? marked.parse(props.media.details) : ''));
const shotList = computed(() => (props.media.screenshots || []).filter(Boolean));
const shotCount = computed(() => shotList.value.length);
const links = computed(() => (props.media.links || []).filter((l) => l?.url));

const liked = ref(isLiked(props.media._id));
const likeCount = ref(props.media.likes || 0);
const viewCount = ref(props.media.views || 0);
const clickCount = ref(props.media.clicks || 0);
const heat = computed(
  () => (viewCount.value || 0) + (clickCount.value || 0) * 2 + (likeCount.value || 0) * 5
);
const createdAt = computed(() => {
  const t = props.media.createdAt;
  if (!t) return '';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
});
const catPath = computed(() =>
  [props.media.category, props.media.subcategory].filter((v) => v && v !== '影视分享')
);

function hostOf(url) {
  try {
    const u = new URL(String(url).startsWith('magnet:') ? url : url);
    return u.host || u.protocol.replace(':', '').toUpperCase();
  } catch {
    return String(url || '').slice(0, 42);
  }
}

/* ===== 剧照轮播:三份克隆实现无限循环,居中放大 ===== */
const SLIDE_W = 340;
const GAP = 16;
const slides = computed(() => {
  const list = shotList.value;
  return list.length ? [...list, ...list, ...list] : [];
});
const pos = ref(0);
const noAnim = ref(false);
const viewport = ref(null);
const containerW = ref(0);
let autoTimer = null;
let ro = null;

const realIdx = computed(() =>
  shotCount.value ? ((pos.value % shotCount.value) + shotCount.value) % shotCount.value : 0
);
const trackStyle = computed(() => ({
  transform: `translateX(${(containerW.value || 0) / 2 - SLIDE_W / 2 - pos.value * (SLIDE_W + GAP)}px)`,
}));
function measure() { containerW.value = viewport.value?.clientWidth || 0; }
function jumpTo(p) {
  noAnim.value = true;
  pos.value = p;
  requestAnimationFrame(() => requestAnimationFrame(() => (noAnim.value = false)));
}
function onTrackEnd() {
  const n = shotCount.value;
  if (n <= 1) return;
  if (pos.value >= 2 * n) jumpTo(pos.value - n);
  else if (pos.value < n) jumpTo(pos.value + n);
}
function go(step) { if (shotCount.value > 1) pos.value += step; }
function goTo(i) {
  const n = shotCount.value;
  if (!n) return;
  pos.value = pos.value - realIdx.value + i;
}
function pauseAuto() { clearInterval(autoTimer); autoTimer = null; }
function resumeAuto() {
  if (autoTimer || shotCount.value <= 1 || viewerIdx.value >= 0) return;
  autoTimer = setInterval(() => go(1), 4200);
}
let dragX = 0;
let dragging = false;
const suppressClick = ref(false);
function onDragStart(e) {
  if (shotCount.value <= 1) return;
  dragging = true; dragX = e.clientX; pauseAuto();
}
function onDragEnd(e) {
  if (!dragging) return;
  dragging = false;
  const dx = e.clientX - dragX;
  if (Math.abs(dx) > 45) {
    go(dx > 0 ? -1 : 1);
    suppressClick.value = true;
    setTimeout(() => (suppressClick.value = false), 60);
  }
  resumeAuto();
}
function onSlideClick(i) {
  if (suppressClick.value) return;
  if (i === pos.value) openViewer(realIdx.value);
  else go(i > pos.value ? 1 : -1);
}
function openViewer(i) {
  if (!shotCount.value) return;
  viewerIdx.value = i;
  pauseAuto();
}
function closeViewer() { viewerIdx.value = -1; resumeAuto(); }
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

function back() { navigate('/'); }

function openLink(link) {
  if (!link?.url) return showToast('暂未提供该资源链接');
  window.open(link.url, '_blank', 'noopener');
  api.mediaClick(props.media._id).then((r) => {
    clickCount.value = r.clicks;
    const inStore = store.medias.find((m) => m._id === props.media._id);
    if (inStore) inStore.clicks = r.clicks;
  }).catch(() => {});
}

async function doLike() {
  try {
    const r = liked.value
      ? await api.mediaUnlike(props.media._id)
      : await api.mediaLike(props.media._id);
    toggleLikeLocal(props.media._id);
    liked.value = !liked.value;
    likeCount.value = r.likes;
    const inStore = store.medias.find((m) => m._id === props.media._id);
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

// 同类推荐:优先同二级 → 同一级 → 其它影视
const sameSub = computed(() => {
  const m = props.media;
  if (!m.category || !m.subcategory) return [];
  return store.medias.filter((x) => x._id !== m._id && x.category === m.category && x.subcategory === m.subcategory);
});
const sameCat = computed(() => {
  const m = props.media;
  if (!m.category) return [];
  return store.medias.filter(
    (x) => x._id !== m._id && x.category === m.category && !sameSub.value.some((y) => y._id === x._id)
  );
});
const related = computed(() => {
  const m = props.media;
  const others = store.medias.filter(
    (x) => x._id !== m._id && !sameSub.value.some((y) => y._id === x._id) && !sameCat.value.some((y) => y._id === x._id)
  );
  return [...sameSub.value, ...sameCat.value, ...others].slice(0, 4);
});
const relatedTitle = computed(() => {
  if (sameSub.value.length) return '同类型影视推荐';
  if (sameCat.value.length) return '同分类影视推荐';
  return '更多影视分享';
});

function resetCarousel() {
  pos.value = shotCount.value || 0;
  nextTick(measure);
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', measure);
  if (window.ResizeObserver) {
    ro = new ResizeObserver(measure);
    if (viewport.value) ro.observe(viewport.value);
  }
  nextTick(() => { measure(); resetCarousel(); resumeAuto(); });
  api.mediaView(props.media._id).then((r) => { viewCount.value = r.views; }).catch(() => {});
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', measure);
  ro?.disconnect();
  pauseAuto();
});
watch(() => props.media._id, () => {
  posterOk.value = null;
  viewerIdx.value = -1;
  liked.value = isLiked(props.media._id);
  likeCount.value = props.media.likes || 0;
  viewCount.value = props.media.views || 0;
  clickCount.value = props.media.clicks || 0;
  nextTick(resetCarousel);
});
</script>

<template>
  <div class="detail-wrap">
    <aside class="side-ad"><AdZone position="detailL" keep-on-search /></aside>
    <div class="media-detail">
      <div class="nav-row">
        <button class="back-btn" @click="back">
          <svg class="arrow" viewBox="0 0 24 24" width="16" height="16">
            <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          返回
        </button>
        <span class="crumb">影视分享</span>
        <template v-for="p in catPath" :key="p">
          <span class="crumb-sep">/</span>
          <span class="cat-chip sub">📁 {{ p }}</span>
        </template>
      </div>

      <!-- 影视信息卡:海报 + 基本信息 + 主要操作 -->
      <div class="hero">
        <div class="poster">
          <img v-if="media.poster && posterOk !== false" :src="media.poster" :alt="`${media.name} 海报`"
            referrerpolicy="no-referrer" @load="posterOk = true" @error="posterOk = false" />
          <span v-else class="fb">{{ (media.name || '?').charAt(0).toUpperCase() }}</span>
        </div>
        <div class="info">
          <div class="title-row">
            <h1>{{ media.name }}</h1>
            <span v-if="media.type" class="badge">{{ media.type }}</span>
            <span v-if="media.rating" class="badge rating">⭐ {{ media.rating }}</span>
            <span v-if="media.status" class="badge status">{{ media.status }}</span>
          </div>
          <p class="desc">{{ media.description || '暂无简介' }}</p>
          <div class="meta">
            <span v-if="media.subcategory" class="tag cat">📁 {{ media.subcategory }}</span>
            <span v-else-if="media.category" class="tag cat">📂 {{ media.category }}</span>
            <span v-if="media.year" class="tag">📅 {{ media.year }}</span>
            <span v-if="media.region" class="tag">📍 {{ media.region }}</span>
            <span v-if="media.duration" class="tag">⏱ {{ media.duration }}</span>
            <span v-for="t in media.tags || []" :key="t" class="tag app-tag"
              :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
              :title="`标签:${t}`">{{ t }}</span>
          </div>
          <div class="credits">
            <span v-if="media.director"><b>导演</b>{{ media.director }}</span>
            <span v-if="media.cast"><b>主演</b>{{ media.cast }}</span>
          </div>
        </div>
        <button class="primary-cta" :disabled="!links.length" @click="openLink(links[0])">
          {{ links.length ? `▶ ${links[0].label || '立即播放'}` : '暂无分享链接' }}
        </button>
      </div>

      <!-- 分享资源 -->
      <section class="links-block">
        <header class="sec-head"><h2>分享资源</h2><span class="count">{{ links.length }} 个链接</span></header>
        <div v-if="links.length" class="links">
          <button v-for="(l, i) in links" :key="i" class="link-item" @click="openLink(l)">
            <span class="link-ic">{{ /下载|网盘|pan/i.test(l.label) ? '⬇' : '▶' }}</span>
            <span class="link-text"><b>{{ l.label || '在线播放' }}</b><i>{{ hostOf(l.url) }}</i></span>
            <span class="link-go">↗</span>
          </button>
        </div>
        <div v-else class="empty-shots">管理员还没有添加分享链接</div>
      </section>

      <!-- Markdown 详情 -->
      <section v-if="detailsHtml" class="details-block">
        <header class="sec-head"><h2>影视详情</h2><span class="md-badge">Markdown</span></header>
        <div class="md-body" v-html="detailsHtml"></div>
      </section>

      <!-- 剧照轮播 -->
      <section v-if="shotCount" class="shots-block">
        <header class="sec-head">
          <h2>精彩剧照</h2>
          <span class="count">{{ realIdx + 1 }} / {{ shotCount }}</span>
          <div class="arrows">
            <button class="arrow-btn" title="上一张" @click="go(-1)">‹</button>
            <button class="arrow-btn" title="下一张" @click="go(1)">›</button>
          </div>
        </header>
        <div ref="viewport" class="carousel" @mouseenter="pauseAuto" @mouseleave="resumeAuto"
          @pointerdown="onDragStart" @pointerup="onDragEnd" @pointercancel="onDragEnd">
          <div class="track" :class="{ 'no-anim': noAnim }" :style="trackStyle" @transitionend.self="onTrackEnd">
            <figure v-for="(src, i) in slides" :key="i" class="slide" :class="{ active: i === pos }"
              :style="{ width: SLIDE_W + 'px' }" @click="onSlideClick(i)">
              <img :src="src" :alt="`${media.name} 剧照 ${(i % shotCount) + 1}`" loading="lazy" draggable="false" />
            </figure>
          </div>
        </div>
        <div v-if="shotCount > 1" class="dots">
          <button v-for="(s, i) in shotList" :key="'d' + i" class="dot" :class="{ on: i === realIdx }"
            :title="`第 ${i + 1} 张`" @click="goTo(i)" />
        </div>
      </section>

      <div class="stats">
        <div class="stat heat"><b>🔥 {{ heat }}</b><span>热度</span></div>
        <div class="stat"><b>👁 {{ viewCount }}</b><span>详情浏览</span></div>
        <div class="stat"><b>▶ {{ clickCount }}</b><span>资源点击</span></div>
        <div class="stat"><b>❤️ {{ likeCount }}</b><span>获得点赞</span></div>
        <div v-if="createdAt" class="stat"><b>📅 {{ createdAt }}</b><span>收录时间</span></div>
      </div>

      <div class="actions">
        <button class="btn primary" :disabled="!links.length" @click="openLink(links[0])">
          {{ links.length ? '▶ 立即播放' : '暂无分享链接' }}
        </button>
        <button class="btn like" :class="{ liked }" @click="doLike">
          {{ liked ? '❤️ 已点赞' : '🤍 点赞' }}
        </button>
        <button class="btn" @click="copyLink">📋 复制链接</button>
      </div>

      <AdZone position="detail" keep-on-search />

      <section v-if="related.length" class="related">
        <h2>{{ relatedTitle }}</h2>
        <div class="grid"><MediaCard v-for="m in related" :key="m._id" :media="m" /></div>
      </section>

      <CommentSection target-type="media" :target-id="media._id" />

      <!-- 大图查看器 -->
      <div v-if="viewerIdx >= 0" class="viewer" @click.self="closeViewer">
        <button class="v-close" title="关闭(Esc)" @click="closeViewer">✕</button>
        <button v-if="shotCount > 1" class="v-nav prev" title="上一张" @click.stop="stepViewer(-1)">‹</button>
        <img class="v-img" :src="shotList[viewerIdx]" :alt="`${media.name} 剧照`" />
        <button v-if="shotCount > 1" class="v-nav next" title="下一张" @click.stop="stepViewer(1)">›</button>
        <span class="v-count">{{ viewerIdx + 1 }} / {{ shotCount }}</span>
      </div>
    </div>
    <aside class="side-ad"><AdZone position="detailR" keep-on-search /></aside>
  </div>
</template>

<style scoped>
.detail-wrap { display: flex; justify-content: center; gap: 20px; width: 100%; }
.side-ad {
  display: flex; align-items: flex-start; justify-content: center;
  flex: 0 1 180px; max-width: 180px; min-width: 0; align-self: stretch;
}
.side-ad :deep(.ad-zone) {
  position: sticky; top: 86px; width: 100%; max-width: 180px;
  display: flex; flex-direction: column; gap: 10px;
}
@media (max-width: 900px) {
  .detail-wrap { flex-wrap: wrap; gap: 12px; }
  .media-detail { order: -1; flex: 1 1 100%; }
  .side-ad { flex: 1 1 calc(50% - 6px); max-width: none; align-self: auto; }
  .side-ad :deep(.ad-zone) { position: static; }
}
.media-detail { width: 100%; max-width: 900px; margin: 0 auto; padding: 20px 22px 40px; }
.nav-row { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.back-btn {
  display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px 6px 8px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 13px; cursor: pointer; transition: all 0.2s;
}
.back-btn:hover { border-color: var(--accent); color: var(--accent); }
.crumb, .crumb-sep { font-size: 12.5px; color: var(--text-soft); }
.crumb-sep { opacity: 0.7; }
.cat-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 999px;
  border: 1px solid transparent; background: var(--accent-soft); color: var(--accent);
  font-size: 13px; font-weight: 500;
}
.cat-chip.sub { color: var(--text-soft); background: var(--bg-soft); border-color: var(--border); }

.hero {
  display: flex; align-items: flex-start; gap: 18px; padding: 18px; border-radius: 18px;
  background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.poster {
  flex: none; width: 120px; height: 170px; border-radius: 14px; overflow: hidden;
  background: var(--accent-soft); display: flex; align-items: center; justify-content: center;
  box-shadow: var(--shadow);
}
.poster img { width: 100%; height: 100%; object-fit: cover; display: block; }
.poster .fb { font-size: 40px; font-weight: 700; color: var(--accent); }
.info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
h1 { margin: 0; font-size: 23px; }
.badge {
  font-size: 11.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 8px; padding: 3px 8px;
}
.badge.rating { color: #d97706; background: rgba(217, 119, 6, 0.12); }
.badge.status { color: var(--text-soft); background: var(--bg-soft); }
.desc { margin: 0; font-size: 13.5px; color: var(--text-soft); line-height: 1.65; }
.meta { display: flex; flex-wrap: wrap; gap: 6px; }
.tag { font-size: 11.5px; color: var(--text-soft); background: var(--bg-soft); border-radius: 8px; padding: 3px 8px; }
.tag.cat { color: var(--accent); background: var(--accent-soft); }
.credits { display: flex; flex-direction: column; gap: 3px; font-size: 12.5px; color: var(--text-soft); }
.credits b { display: inline-block; min-width: 34px; margin-right: 8px; color: var(--text); font-weight: 600; }
.primary-cta {
  flex: none; align-self: center; padding: 11px 18px; border: none; border-radius: 12px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #fff;
  font-size: 14px; font-weight: 600; cursor: pointer; transition: opacity 0.2s;
}
.primary-cta:hover { opacity: 0.9; }
.primary-cta:disabled { background: var(--bg-soft); color: var(--text-soft); cursor: not-allowed; }

.links-block {
  margin-top: 18px; padding: 18px 20px; border-radius: 18px; border: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--card)), var(--card));
  box-shadow: var(--shadow);
}
.sec-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.sec-head h2 { margin: 0; font-size: 16px; }
.count { font-size: 12px; color: var(--text-soft); }
.links { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.link-item {
  display: flex; align-items: center; gap: 10px; text-align: left; padding: 10px 12px;
  border-radius: 12px; border: 1px solid var(--border); background: var(--panel-solid);
  color: var(--text); cursor: pointer; transition: all 0.18s;
}
.link-item:hover { border-color: var(--accent); background: var(--accent-soft); }
.link-ic {
  flex: none; width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center;
  color: #fff; background: linear-gradient(135deg, var(--accent), var(--accent-2)); font-size: 14px;
}
.link-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.link-text b { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.link-text i { font-size: 11px; color: var(--text-soft); font-style: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.link-go { color: var(--text-soft); }

.details-block {
  margin-top: 18px; padding: 18px 22px; border-radius: 18px; border: 1px solid var(--border);
  background: var(--card); box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.md-badge { font-size: 11px; padding: 2px 8px; border-radius: 6px; background: var(--accent-soft); color: var(--accent); }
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
  margin: 10px 0; padding: 8px 14px; border-left: 3px solid var(--accent); border-radius: 0 10px 10px 0;
  background: var(--accent-soft); color: var(--text-soft);
}
.details-block :deep(.md-body ul) { margin: 8px 0; padding-left: 22px; }
.details-block :deep(.md-body li) { margin: 4px 0; }
.details-block :deep(.md-body li::marker) { color: var(--accent); }
.details-block :deep(.md-body code) {
  padding: 2px 6px; border-radius: 6px; background: var(--bg-soft); color: var(--accent); font-size: 12.5px;
}
.details-block :deep(.md-body a) { color: var(--accent); text-decoration: underline; }
.details-block :deep(.md-body hr) { border: 0; border-top: 1px solid var(--border); margin: 14px 0; }
.details-block :deep(.md-body strong) { color: var(--accent); }

.shots-block { margin-top: 22px; }
.arrows { margin-left: auto; display: flex; gap: 6px; }
.arrow-btn {
  width: 30px; height: 30px; border-radius: 50%; cursor: pointer; border: 1px solid var(--border);
  background: var(--panel-solid); color: var(--text); font-size: 17px; line-height: 1;
  display: flex; align-items: center; justify-content: center; transition: all 0.18s;
}
.arrow-btn:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
.carousel {
  position: relative; overflow: hidden; padding: 8px 0 10px; cursor: grab; touch-action: pan-y;
  user-select: none; border-radius: 18px;
  background: radial-gradient(120% 80% at 50% 0%, var(--accent-soft), transparent 70%);
}
.carousel:active { cursor: grabbing; }
.track { display: flex; gap: 16px; align-items: center; will-change: transform;
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1); }
.track.no-anim { transition: none; }
.slide {
  flex: none; margin: 0; overflow: hidden; border-radius: 18px; border: 1px solid var(--border);
  background: var(--bg-soft); opacity: 0.42; transform: scale(0.86);
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.5s, border-color 0.3s, box-shadow 0.3s;
  cursor: pointer;
}
.slide img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
.slide.active { opacity: 1; transform: scale(1); border-color: var(--accent); box-shadow: var(--shadow-hover); cursor: zoom-in; }
.dots { display: flex; justify-content: center; gap: 6px; margin-top: 6px; }
.dot { width: 7px; height: 7px; padding: 0; border-radius: 50%; border: none; background: var(--border); cursor: pointer; transition: all 0.2s; }
.dot.on { background: var(--accent); width: 20px; border-radius: 999px; }
.empty-shots {
  margin-top: 8px; padding: 22px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}

.stats { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px; }
.stat {
  flex: 1 1 128px; min-width: 112px; display: flex; flex-direction: column; gap: 3px; padding: 12px 14px;
  border-radius: 14px; background: var(--card); border: 1px solid var(--border);
}
.stat b { font-size: 15px; font-weight: 600; }
.stat span { font-size: 11.5px; color: var(--text-soft); }
.stat.heat { border-color: var(--accent-soft); background: var(--accent-soft); }
.stat.heat b { color: var(--accent); }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
.actions .btn { padding: 9px 16px; }
.btn.like { color: var(--text-soft); }
.btn.like.liked { color: #ef4444; border-color: #ef4444; background: rgba(239, 68, 68, 0.08); }
.related { margin-top: 30px; }
.related h2 { margin: 0 0 12px; font-size: 17px; }
.grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }

.viewer {
  position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 23, 0.86); backdrop-filter: blur(6px);
}
.v-img { max-width: min(92vw, 760px); max-height: 86vh; border-radius: 14px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.v-close {
  position: absolute; top: 18px; right: 20px; width: 34px; height: 34px; border-radius: 50%; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.25); background: rgba(255, 255, 255, 0.12); color: #fff; font-size: 15px;
}
.v-nav {
  position: absolute; top: 50%; transform: translateY(-50%); width: 42px; height: 60px; border-radius: 12px;
  cursor: pointer; border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.1);
  color: #fff; font-size: 26px; line-height: 1;
}
.v-nav.prev { left: 18px; }
.v-nav.next { right: 18px; }
.v-nav:hover, .v-close:hover { background: rgba(255, 255, 255, 0.22); }
.v-count { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); font-size: 12.5px; color: rgba(255, 255, 255, 0.85); }

@media (max-width: 720px) {
  .media-detail { padding: 14px 14px 30px; }
  .hero { flex-wrap: wrap; }
  .poster { width: 96px; height: 138px; }
  .primary-cta { width: 100%; }
}
</style>
