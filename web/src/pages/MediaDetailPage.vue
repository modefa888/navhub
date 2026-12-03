<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import { store, navigate, showToast, isLiked, toggleLikeLocal } from '../store.js';
import { api } from '../api.js';
import { tagColor } from '../utils/tagcolor.js';
import { categoryPath } from '../utils/categoryRoute.js';
import { DETAIL_SECTIONS, normalizeSections, normalizeHiddenSections } from '../utils/sectionOrder.js';
import { marked } from 'marked';
import MediaCard from '../components/media/MediaCard.vue';
import MediaPlayer from '../components/media/MediaPlayer.vue';
import CommentSection from '../components/comments/CommentSection.vue';
import AdZone from '../components/ads/AdZone.vue';
import NetdiskGate from '../components/common/NetdiskGate.vue';

const props = defineProps({ media: { type: Object, required: true } });

const posterOk = ref(null);
const viewerIdx = ref(-1);
// 状态标签:不同状态用不同彩色文字,避免和分类/评分一样灰底黑字
const statusStyle = computed(() => {
  const s = String(props.media.status || '');
  if (/连载|更新|未完/.test(s)) return { '--st-c1': '#10b981', '--st-bg': 'rgba(16, 185, 129, 0.12)' };
  if (/完结|完本|已完/.test(s)) return { '--st-c1': '#8b5cf6', '--st-bg': 'rgba(139, 92, 246, 0.12)' };
  if (/热门|推荐|独家/.test(s)) return { '--st-c1': '#f97316', '--st-bg': 'rgba(249, 115, 22, 0.12)' };
  return { '--st-c1': '#0ea5e9', '--st-bg': 'rgba(14, 165, 233, 0.12)' };
});

// 详情页模块顺序:后台拖拽保存的 sectionOrder,兼容旧数据并自动补齐新模块
const orderedSections = computed(() => normalizeSections(props.media.sectionOrder, DETAIL_SECTIONS.media));
// 后台设置的隐藏模块:统一/独立模式由接口返回生效的 hiddenSections
const hiddenSections = computed(() => new Set(
  normalizeHiddenSections(props.media.hiddenSections, DETAIL_SECTIONS.media)
));
const visibleSections = computed(() => orderedSections.value.filter((key) => !hiddenSections.value.has(key)));
// 详情页广告只渲染一次:优先放在相关推荐前;相关推荐被隐藏时放在最后一个可见模块
const adAnchor = computed(() =>
  visibleSections.value.includes('related')
    ? 'related'
    : visibleSections.value[visibleSections.value.length - 1]
);
const detailsHtml = computed(() => (props.media.details ? marked.parse(props.media.details) : ''));
const shotList = computed(() => (props.media.screenshots || []).filter(Boolean));
const shotCount = computed(() => shotList.value.length);
const brokenShots = ref({});   // 加载失败的图片不再显示破图占位
const markShotBroken = (src) => { if (src) brokenShots.value[src] = true; };
const links = computed(() => (props.media.links || []).filter((l) => l?.url));   // 分享链接
const playLinks = computed(() => (props.media.playLinks || []).filter((l) => l?.url)); // 直接播放链接
const netdiskLinks = computed(() => (props.media.netdiskLinks || []).filter((l) => l?.url)); // 网盘链接(公开接口不带地址)
const netdiskCount = computed(() => Math.max(Number(props.media.netdiskCount || 0), netdiskLinks.value.length));
// 播放源只来自「直接当前页面播放」模块;分享链接即使勾选 usePlayer 也不会被复用
const playerSources = computed(() => playLinks.value);
// 两个播放按钮共用同一文案:取「在线播放」第一条的标题,与下方列表/播放器保持一致
const playButtonText = computed(() => playerSources.value.length
  ? `▶ ${playerSources.value[0].label || '立即播放'}`
  : (links.value.length || netdiskCount.value ? '▶ 查看资源' : '暂无资源链接'));
const inlinePlayer = computed(() => Boolean(props.media.usePlayer) && playerSources.value.length > 0);
const playerRef = ref(null);

const liked = ref(isLiked(props.media._id));
const likeCount = ref(props.media.likes || 0);
const viewCount = ref(props.media.views || 0);
const clickCount = ref(props.media.clicks || 0);
const heat = computed(
  () => (viewCount.value || 0) + (clickCount.value || 0) * 2 + (likeCount.value || 0) * 5
);
// 全站热度排名(与网站详情页同口径:并列取先收录者)
const rank = computed(() => {
  const sorted = [...store.medias]
    .map((m) => ({ id: m._id, h: (m.views || 0) + (m.clicks || 0) * 2 + (m.likes || 0) * 5 }))
    .filter((x) => x.h > 0)
    .sort((a, b) => b.h - a.h);
  const idx = sorted.findIndex((x) => x.id === props.media._id);
  return idx === -1 ? 0 : idx + 1;
});
const createdAt = computed(() => {
  const t = props.media.createdAt;
  if (!t) return '';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
});
function hostOf(url) {
  try {
    const u = new URL(String(url).startsWith('magnet:') ? url : url);
    return u.host || u.protocol.replace(':', '').toUpperCase();
  } catch {
    return String(url || '').slice(0, 42);
  }
}

// 网盘卡片:根据名称/地址识别服务商,显示不同图标与主题色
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

/* ===== 剧照轮播:游标单调前进 + 按需追加克隆,永不回跳到第一张 ===== */
const SLIDE_W = 340;
const GAP = 16;
const clones = ref(3);                   // 克隆份数,随游标前进而追加,保证右侧始终有内容
const cursor = ref(0);                   // 当前居中卡片在 slides 中的索引,单调前进,从不重置
let autoTimer = null;

const slides = computed(() => {
  const list = shotList.value;
  if (!list.length) return [];
  const out = [];
  for (let c = 0; c < clones.value; c++) out.push(...list);
  return out;
});
const realIdx = computed(() =>
  shotCount.value ? ((cursor.value % shotCount.value) + shotCount.value) % shotCount.value : 0
);
// 用 CSS 百分比定位当前项到正中,不依赖 JS 测量容器宽度;
// cursor 只增不减,transform 单调左移,所以不会出现"滚回第一张"的倒带
const trackStyle = computed(() => ({
  transform: `translateX(calc(50% - ${SLIDE_W / 2 + cursor.value * (SLIDE_W + GAP)}px))`,
}));
// 游标后面至少保留一份完整克隆,不够就追加(不删前面的,保证 cursor 索引始终有效)
function ensureRoom() {
  const n = shotCount.value;
  if (!n) return;
  while (cursor.value + n >= slides.value.length) clones.value += 1;
}
function go(step) {
  const n = shotCount.value;
  if (n <= 1) return;
  const next = cursor.value + step;
  if (next < 0) return;                  // 开头不再往前退,避免索引越界
  cursor.value = next;
  ensureRoom();
}
function goTo(i) {
  const n = shotCount.value;
  if (!n) return;
  cursor.value = Math.max(0, cursor.value - realIdx.value + i);
  ensureRoom();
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
  if (i === cursor.value) openViewer(realIdx.value);
  else go(i > cursor.value ? 1 : -1);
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
function goCategory(sub = '') {
  if (props.media.category) navigate(categoryPath('media', props.media.category, sub));
}

function syncClicks(clicks) {
  if (typeof clicks !== 'number') return;
  clickCount.value = clicks;
  const inStore = store.medias.find((m) => m._id === props.media._id);
  if (inStore) inStore.clicks = clicks;
}
// 统一剪贴板写入:优先 navigator.clipboard,失败时回退 execCommand
async function writeClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 继续回退 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
function trackClick() {
  api.mediaClick(props.media._id).then((r) => syncClicks(r.clicks)).catch(() => {});
}
function openLink(link) {
  if (!link?.url) return showToast('暂未提供该资源链接');
  window.open(link.url, '_blank', 'noopener');
  trackClick();
}
async function copyResource(link, includeCode = false) {
  if (!link?.url) return showToast('暂未提供该资源链接');
  const text = includeCode && link.code ? `${link.url} 提取码: ${link.code}` : link.url;
  const ok = await writeClipboard(text);
  showToast(ok ? (includeCode && link.code ? '链接和提取码已复制' : '链接已复制') : `请手动复制: ${text}`);
  trackClick();
}
function onPlayerEvent(e) {
  if (e?.tracked !== undefined) return syncClicks(e.tracked);
  if (!e?.url) return;
  openLink({ url: e.url });
}
function startPlay() {
  const src = playerSources.value;
  if (!src.length) {
    showToast('请在下方查看分享 / 网盘资源');
    return;
  }
  if (inlinePlayer.value) {
    // 跳到在线播放模块,并自动播放第一条线路(右上角与底部按钮共用此逻辑)
    document.getElementById('inline-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (playerRef.value?.playFirst() === false) showToast('第一条不是可在线播放的直链,请在下方选择线路');
    return;
  }
  const i = src.findIndex((l) => /\.(m3u8|mp4|webm|ogg|ogv|mov|m4v)(\?|$)/i.test(l.url));
  openLink(src[i >= 0 ? i : 0]);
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
  const ok = await writeClipboard(location.href);
  showToast(ok ? '页面链接已复制' : '复制失败,请手动复制地址栏链接');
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
  clones.value = 3;
  cursor.value = shotCount.value || 0;   // 从第二份克隆开始,左侧留一组可回看
  ensureRoom();
}
onMounted(() => {
  window.addEventListener('keydown', onKey);
  nextTick(() => { resetCarousel(); resumeAuto(); });
  api.mediaView(props.media._id).then((r) => { viewCount.value = r.views; }).catch(() => {});
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  pauseAuto();
});
watch(() => props.media._id, () => {
  posterOk.value = null;
  viewerIdx.value = -1;
  liked.value = isLiked(props.media._id);
  likeCount.value = props.media.likes || 0;
  viewCount.value = props.media.views || 0;
  clickCount.value = props.media.clicks || 0;
  playerRef.value?.select(0);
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
        <template v-if="media.category">
          <span class="crumb-sep">/</span>
          <button class="crumb-pill" @click="goCategory()">🎬 {{ media.category }}</button>
        </template>
        <template v-if="media.subcategory">
          <span class="crumb-sep">/</span>
          <button class="crumb-pill" @click="goCategory(media.subcategory)">📁 {{ media.subcategory }}</button>
        </template>
      </div>

      <!-- 详情页模块:顺序由后台拖拽保存的 sectionOrder 决定 -->
      <template v-for="section in visibleSections" :key="section">
      <!-- 影视信息卡:海报 + 基本信息 + 主要操作 -->
      <div v-if="section === 'hero'" class="hero">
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
            <span v-if="media.status" class="badge status" :style="statusStyle">{{ media.status }}</span>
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
        <button class="primary-cta" :disabled="!playerSources.length && !links.length && !netdiskCount" @click="startPlay">
          {{ playButtonText }}
        </button>
      </div>

      <!-- 内置播放器:后台开启后直接在当前页面播放 -->
      <section v-if="section === 'player' && inlinePlayer" id="inline-player" class="player-block">
        <header class="sec-head"><h2>在线播放</h2><span class="count">内置播放器 · 支持 m3u8 / mp4</span></header>
        <MediaPlayer
          ref="playerRef"
          :links="playerSources"
          :poster="media.backdrop || media.poster || ''"
          :title="media.name"
          :media-id="media._id"
          @open-link="onPlayerEvent"
        />
      </section>

      <!-- 分享资源(点击卡片新窗口打开) -->
      <section v-if="section === 'share'" class="links-block">
        <header class="sec-head">
          <h2>分享资源</h2><span class="count">{{ links.length }} 个链接</span>
          <span class="sec-tip">点击卡片新窗口打开</span>
        </header>
        <div v-if="links.length" class="links">
          <button v-for="(l, i) in links" :key="i" class="link-card" @click="openLink(l)">
            <span class="card-ic">🔗</span>
            <span class="card-body"><b>{{ l.label || '分享链接' }}</b><i>{{ hostOf(l.url) }}</i></span>
            <span class="card-go">↗</span>
          </button>
        </div>
        <div v-else class="empty-shots">管理员还没有添加分享链接</div>
      </section>

      <!-- 未开启页内播放时,播放链接作为普通资源卡片展示 -->
      <section v-if="section === 'play' && playLinks.length && !inlinePlayer" class="links-block">
        <header class="sec-head">
          <h2>在线播放</h2><span class="count">{{ playLinks.length }} 个链接</span>
          <span class="sec-tip">点击卡片新窗口打开</span>
        </header>
        <div class="links">
          <button v-for="(l, i) in playLinks" :key="'p' + i" class="link-card" @click="openLink(l)">
            <span class="card-ic play">▶</span>
            <span class="card-body"><b>{{ l.label || '在线播放' }}</b><i>{{ hostOf(l.url) }}</i></span>
            <span class="card-go">↗</span>
          </button>
        </div>
      </section>

      <!-- 网盘资源:单列大卡片,图标按网盘类型区分,地址默认隐藏 -->
      <section v-if="section === 'netdisk' && netdiskCount" class="links-block netdisk-block">
        <header class="sec-head">
          <h2>网盘资源</h2><span class="count">{{ netdiskCount }} 个网盘</span>
          <span class="sec-tip">点击卡片新窗口打开 · 复制按钮可复制完整链接</span>
        </header>
        <NetdiskGate type="media" :id="media._id" :count="netdiskCount" :fallback-links="netdiskLinks">
          <template #default="{ links: diskLinks }">
            <div class="netdisk-list">
              <div v-for="(l, i) in diskLinks" :key="i" class="netdisk-row"
                :style="{ '--dk-c1': netdiskMeta(l).c1, '--dk-c2': netdiskMeta(l).c2 }">
                <button class="netdisk-open" @click="openLink(l)">
                  <span class="dk-icon">{{ netdiskMeta(l).icon }}</span>
                  <span class="dk-body">
                    <b>{{ l.label || netdiskMeta(l).name }}</b>
                    <small>{{ netdiskMeta(l).name }} · 点击打开</small>
                  </span>
                  <span v-if="l.code" class="dk-code">提取码 {{ l.code }}</span>
                  <span class="dk-go">↗</span>
                </button>
                <button class="dk-copy" :title="l.code ? '复制网盘链接和提取码' : '复制网盘链接'"
                  @click="copyResource(l, true)">📋 复制</button>
              </div>
            </div>
          </template>
        </NetdiskGate>
      </section>

      <!-- Markdown 详情 -->
      <section v-if="section === 'details' && detailsHtml" class="details-block">
        <header class="sec-head"><h2>影视详情</h2></header>
        <div class="md-body" v-html="detailsHtml"></div>
      </section>

      <!-- 剧照轮播 -->
      <section v-if="section === 'shots' && shotCount" class="shots-block">
        <header class="sec-head">
          <h2>精彩剧照</h2>
          <span class="count">{{ realIdx + 1 }} / {{ shotCount }}</span>
          <div class="arrows">
            <button class="arrow-btn" title="上一张" @click="go(-1)">‹</button>
            <button class="arrow-btn" title="下一张" @click="go(1)">›</button>
          </div>
        </header>
        <div class="carousel" @mouseenter="pauseAuto" @mouseleave="resumeAuto"
          @pointerdown="onDragStart" @pointerup="onDragEnd" @pointercancel="onDragEnd">
          <div class="track" :style="trackStyle">
            <figure v-for="(src, i) in slides" :key="i" class="slide" :class="{ active: i === cursor }"
              :style="{ width: SLIDE_W + 'px' }" @click="onSlideClick(i)">
              <img v-if="!brokenShots[src]" :src="src" :alt="`${media.name} 剧照 ${(i % shotCount) + 1}`"
                loading="lazy" draggable="false" @error="markShotBroken(src)" />
              <span v-else class="shot-fb">🖼</span>
            </figure>
          </div>
        </div>
        <div v-if="shotCount > 1" class="dots">
          <button v-for="(s, i) in shotList" :key="'d' + i" class="dot" :class="{ on: i === realIdx }"
            :title="`第 ${i + 1} 张`" @click="goTo(i)" />
        </div>
      </section>

      <div v-if="section === 'stats'" class="stats">
        <div class="stat heat"><b>🔥 {{ heat }}</b><span>热度<em v-if="rank">(全站第 {{ rank }})</em></span></div>
        <div class="stat"><b>👁 {{ viewCount }}</b><span>详情浏览</span></div>
        <div class="stat"><b>▶ {{ clickCount }}</b><span>资源点击</span></div>
        <div class="stat"><b>❤️ {{ likeCount }}</b><span>获得点赞</span></div>
        <div v-if="createdAt" class="stat date-stat"><b>📅 {{ createdAt }}</b><span>收录时间</span></div>
      </div>

      <div v-if="section === 'actions'" class="actions">
        <button class="btn primary"
          :disabled="!playerSources.length && !links.length && !netdiskCount" @click="startPlay">
          {{ playButtonText }}
        </button>
        <button class="btn like" :class="{ liked }" @click="doLike">
          {{ liked ? '❤️ 已点赞' : '🤍 点赞' }}
        </button>
        <button class="btn" @click="copyLink">📋 复制链接</button>
      </div>

      <!-- 详情页横幅广告:每个页面只渲染一次,固定在相关推荐上方 -->
      <AdZone v-if="section === adAnchor" position="detail" keep-on-search />

      <section v-if="section === 'related' && related.length" class="related">
        <h2>{{ relatedTitle }}</h2>
        <div class="grid"><MediaCard v-for="m in related" :key="m._id" :media="m" /></div>
      </section>

      <CommentSection v-if="section === 'comments'" target-type="media" :target-id="media._id" />
      </template>

      <!-- 大图查看器 -->
      <div v-if="viewerIdx >= 0" class="viewer" @click.self="closeViewer">
        <button class="v-close" title="关闭(Esc)" @click="closeViewer">✕</button>
        <button v-if="shotCount > 1" class="v-nav prev" title="上一张" @click.stop="stepViewer(-1)">‹</button>
        <img v-if="!brokenShots[shotList[viewerIdx]]" class="v-img" :src="shotList[viewerIdx]"
          :alt="`${media.name} 剧照`" @error="markShotBroken(shotList[viewerIdx])" />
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
.media-detail { flex: 1; min-width: 0; padding: 8px 0 40px; }
.side-ad { flex: 0 0 180px; position: sticky; top: 88px; }
/* 竖幅广告最高不超过视口一半,超出裁剪不变形 */
.side-ad :deep(.ad-img img) { max-height: 50vh; object-fit: cover; }
@media (max-width: 900px) {
  .side-ad { display: none; }
}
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
  display: inline-flex; align-items: center; line-height: 1.4;
  font-size: 11.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 8px; padding: 3px 8px;
}
.badge.rating { color: #d97706; background: rgba(217, 119, 6, 0.12); }
.badge.status {
  color: var(--st-c1, #0ea5e9); background: var(--st-bg, var(--bg-soft));
  border: 1px solid color-mix(in srgb, var(--st-c1, #0ea5e9) 28%, transparent);
  font-weight: 700; text-shadow: 0 0 12px color-mix(in srgb, var(--st-c1, #0ea5e9) 30%, transparent);
}
.desc { margin: 0; font-size: 13.5px; color: var(--text-soft); line-height: 1.65; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.tag {
  display: inline-flex; align-items: center; line-height: 1.4;
  font-size: 11.5px; color: var(--text-soft); background: var(--bg-soft); border-radius: 8px; padding: 3px 8px;
}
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

.player-block {
  margin-top: 18px; padding: 18px 20px; border-radius: 18px; border: 1px solid var(--border);
  background: var(--card); box-shadow: var(--shadow); backdrop-filter: blur(8px);
  scroll-margin-top: 88px; /* 点击播放跳转时给顶部导航留出空间 */
}
.links-block {
  margin-top: 18px; padding: 18px 20px; border-radius: 18px; border: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--card)), var(--card));
  box-shadow: var(--shadow);
}
.sec-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.sec-head h2 { margin: 0; font-size: 16px; }
.count { font-size: 12px; color: var(--text-soft); }
.sec-tip { margin-left: auto; font-size: 11px; color: var(--text-soft); }
.links { display: grid; grid-template-columns: repeat(auto-fill, minmax(238px, 1fr)); gap: 10px; }
.link-card {
  display: flex; align-items: center; gap: 10px; min-height: 72px; padding: 12px;
  text-align: left; border-radius: 14px; border: 1px solid var(--border); background: var(--panel-solid);
  color: var(--text); cursor: pointer;
  transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s, background 0.18s;
}
.link-card:hover {
  transform: translateY(-2px); border-color: var(--accent); background: var(--accent-soft);
  box-shadow: var(--shadow-hover);
}
.card-ic {
  flex: none; width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 17px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 28%, transparent);
}
.card-ic.play { background: linear-gradient(135deg, #6366f1, #8b5cf6); }
.card-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.card-body b { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card-body i { font-size: 11px; color: var(--text-soft); font-style: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card-go {
  flex: none; width: 26px; height: 26px; border-radius: 8px; display: flex; align-items: center; justify-content: center;
  font-size: 14px; color: var(--text-soft); background: var(--bg-soft);
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.link-card:hover .card-go { background: var(--accent); color: #fff; transform: translate(2px, -2px); }
/* 网盘资源:一行一个,图标/配色跟随网盘类型,地址默认隐藏 */
.netdisk-block {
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

.details-block {
  margin-top: 18px; padding: 18px 22px; border-radius: 18px; border: 1px solid var(--border);
  background: var(--card); box-shadow: var(--shadow); backdrop-filter: blur(8px);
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
.slide {
  flex: none; margin: 0; overflow: hidden; border-radius: 18px; border: 1px solid var(--border);
  background: var(--bg-soft); opacity: 0.42; transform: scale(0.86);
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.5s, border-color 0.3s, box-shadow 0.3s;
  cursor: pointer;
}
.slide img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
.shot-fb {
  display: flex; align-items: center; justify-content: center;
  width: 100%; aspect-ratio: 16 / 9; font-size: 30px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 10px;
}
.slide.active { opacity: 1; transform: scale(1); border-color: var(--accent); box-shadow: var(--shadow-hover); cursor: zoom-in; }
.dots { display: flex; justify-content: center; gap: 6px; margin-top: 6px; }
.dot { width: 7px; height: 7px; padding: 0; border-radius: 50%; border: none; background: var(--border); cursor: pointer; transition: all 0.2s; }
.dot.on { background: var(--accent); width: 20px; border-radius: 999px; }
.empty-shots {
  margin-top: 8px; padding: 22px; text-align: center; font-size: 13px; color: var(--text-soft);
  border: 1px dashed var(--border); border-radius: 14px;
}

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
.stat b { font-size: 17px; display: flex; align-items: center; gap: 6px; min-height: 24px; line-height: 24px; }
/* 日期较长且卡片较窄:缩小字号并禁止换行,避免与下方标签重叠 */
.stat.date-stat b { font-size: 14px; white-space: nowrap; }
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
.related { margin-top: 30px; }
.related h2 { margin: 0 0 12px; font-size: 17px; }
.grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }

.viewer {
  position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center;
  background: rgba(2, 6, 23, 0.86); backdrop-filter: blur(6px);
}
.v-img { max-width: min(92vw, 760px); max-height: 86vh; border-radius: 14px; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
.v-fb { color: #fff; font-size: 15px; }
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
  .player-block { scroll-margin-top: calc(var(--topbar-h, 0px) + 56px); }
  .hero { flex-wrap: wrap; }
  .poster { width: 96px; height: 138px; }
  .primary-cta { width: 100%; }
  .sec-tip { display: none; }
  .links { grid-template-columns: 1fr; }
  .link-card { min-height: 66px; padding: 10px; }
  .card-ic { width: 36px; height: 36px; font-size: 15px; }
  .card-go { width: 24px; height: 24px; font-size: 13px; }
  .netdisk-row { flex-wrap: wrap; }
  .netdisk-open { flex-basis: 100%; }
  .dk-copy { width: 100%; min-height: 38px; }
}
</style>
