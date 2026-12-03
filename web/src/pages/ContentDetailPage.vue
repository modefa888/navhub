<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { store, navigate, showToast, isLiked, toggleLikeLocal } from '../store.js';
import { api } from '../api.js';
import { tagColor } from '../utils/tagcolor.js';
import { categoryPath } from '../utils/categoryRoute.js';
import NetdiskLinks from '../components/common/NetdiskLinks.vue';
import NetdiskGate from '../components/common/NetdiskGate.vue';
import { marked } from 'marked';
import MediaPlayer from '../components/media/MediaPlayer.vue';
import CommentSection from '../components/comments/CommentSection.vue';
import AdZone from '../components/ads/AdZone.vue';
import { CONTENT_KINDS } from '../components/content/contentConfig.js';
import { DETAIL_SECTIONS, normalizeSections, normalizeHiddenSections } from '../utils/sectionOrder.js';

// 文章与图书详情页同构,差异(封面轮播/专属字段/文案/接口)由配置注入。
const props = defineProps({
  kind: { type: String, required: true },
  item: { type: Object, required: true },
});
const cfg = CONTENT_KINDS[props.kind];

// 封面轮播:图书使用后台上传的 covers,兼容旧数据只有 cover 的情况;文章只有单图
const coverOk = ref(null);
const carouselCovers = computed(() => {
  const list = Array.isArray(props.item.covers) ? [...props.item.covers].filter(Boolean) : [];
  if (props.item.cover && !list.includes(props.item.cover)) list.unshift(props.item.cover);
  return list.slice(0, 12);
});
const activeCover = ref(0);
const coverErrors = reactive({});
let carouselTimer = null;
function goCover(i) {
  if (!carouselCovers.value.length) return;
  activeCover.value = (i + carouselCovers.value.length) % carouselCovers.value.length;
}
function stopCarousel() {
  if (carouselTimer) clearInterval(carouselTimer);
  carouselTimer = null;
}
function startCarousel() {
  stopCarousel();
  if (!cfg.carousel || carouselCovers.value.length <= 1) return;
  carouselTimer = setInterval(() => goCover(activeCover.value + 1), 4200);
}

// 详情页模块顺序:后台拖拽保存的 sectionOrder,兼容旧数据并自动补齐新模块
const orderedSections = computed(() => normalizeSections(props.item.sectionOrder, DETAIL_SECTIONS[props.kind]));
const hiddenSections = computed(() => new Set(
  normalizeHiddenSections(props.item.hiddenSections, DETAIL_SECTIONS[props.kind])
));
const visibleSections = computed(() => orderedSections.value.filter((key) => !hiddenSections.value.has(key)));
// 详情页广告只渲染一次:优先放在相关推荐前;相关推荐被隐藏时放在最后一个可见模块
const adAnchor = computed(() =>
  visibleSections.value.includes('related')
    ? 'related'
    : visibleSections.value[visibleSections.value.length - 1]
);

// 正文渲染 + 目录提取:从渲染结果里取标题,避免把代码块里的 # 注释误当目录项
const body = computed(() => {
  const html = props.item.details ? marked.parse(props.item.details) : '';
  if (!html || typeof DOMParser === 'undefined') return { html: html || '', toc: [] };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const toc = [];
  doc.querySelectorAll('h1, h2, h3, h4').forEach((el, i) => {
    const id = `${cfg.kind}-sec-${i + 1}`;
    el.setAttribute('id', id);
    toc.push({
      id,
      level: Number(el.tagName.slice(1)),
      text: (el.textContent || '').trim() || `第 ${i + 1} 节`,
    });
  });
  return { html: doc.body.innerHTML, toc };
});
const detailsHtml = computed(() => body.value.html);
const toc = computed(() => body.value.toc);
const activeTocId = ref('');
function jumpToToc(id) {
  const el = document.getElementById(id);
  if (!el) return;
  activeTocId.value = id;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function syncActiveToc() {
  const list = toc.value;
  if (!list.length) return;
  let current = list[0].id;
  for (const item of list) {
    const el = document.getElementById(item.id);
    if (el && el.getBoundingClientRect().top <= 130) current = item.id;
  }
  activeTocId.value = current;
}
// 播放模块:播放链接与参考链接独立;开启 usePlayer 时直接内嵌播放器
const playLinks = computed(() => (props.item.playLinks || []).filter((l) => l?.url));
const inlinePlayer = computed(() => Boolean(props.item.usePlayer) && playLinks.value.length > 0);
// 网盘资源：图书 / 写真配置启用；提取码与链接一起展示，点击卡片计入点击数
const netdiskLinks = computed(() => (props.item.netdiskLinks || []).filter((l) => l?.url));
// 公开接口只返回数量;后台/旧缓存仍可能有完整 links,取二者较大值
const netdiskCount = computed(() => Math.max(Number(props.item.netdiskCount || 0), netdiskLinks.value.length));
const links = computed(() => (props.item.links || []).filter((l) => l?.url));
const tags = computed(() => (props.item.tags || []).filter(Boolean));

// 写真图集:九宫格 + 点击看大图,左右方向键切换
const galleryImages = computed(() => Array.isArray(props.item.images) ? props.item.images.filter(Boolean) : []);
const lightboxOpen = ref(false);
const lightboxIndex = ref(0);
function openImage(i) {
  if (!galleryImages.value.length) return;
  lightboxIndex.value = i;
  lightboxOpen.value = true;
  trackClick();
}
function stepImage(delta) {
  const n = galleryImages.value.length;
  if (!n) return;
  lightboxIndex.value = (lightboxIndex.value + delta + n) % n;
}
function onLightboxKey(e) {
  if (!lightboxOpen.value) return;
  if (e.key === 'Escape') lightboxOpen.value = false;
  else if (e.key === 'ArrowLeft') stepImage(-1);
  else if (e.key === 'ArrowRight') stepImage(1);
}

const liked = ref(isLiked(props.item._id));
const likeCount = ref(props.item.likes || 0);
const viewCount = ref(props.item.views || 0);
const clickCount = ref(props.item.clicks || 0);
const heat = computed(
  () => (viewCount.value || 0) + (clickCount.value || 0) * 2 + (likeCount.value || 0) * 5
);
// 全站热度排名(与网站详情页同口径:并列取先收录者)
const rank = computed(() => {
  const sorted = [...store[cfg.storeKey]]
    .map((a) => ({ id: a._id, h: (a.views || 0) + (a.clicks || 0) * 2 + (a.likes || 0) * 5 }))
    .filter((x) => x.h > 0)
    .sort((a, b) => b.h - a.h);
  const idx = sorted.findIndex((x) => x.id === props.item._id);
  return idx === -1 ? 0 : idx + 1;
});
const createdAt = computed(() => {
  const t = props.item.createdAt;
  if (!t) return '';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
});

function back() { navigate('/'); }
function goCategory(sub = '') {
  if (props.item.category) navigate(categoryPath(cfg.kind, props.item.category, sub));
}

async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function hostOf(url) {
  try {
    const u = new URL(String(url));
    return u.host || u.protocol.replace(':', '').toUpperCase();
  } catch {
    return String(url || '').slice(0, 42);
  }
}

async function trackClick() {
  try {
    const r = await api[cfg.api.click](props.item._id);
    clickCount.value = r.clicks;
    const inStore = store[cfg.storeKey].find((a) => a._id === props.item._id);
    if (inStore) inStore.clicks = r.clicks;
  } catch { /* 点击计数失败不影响跳转 */ }
}

async function openLink(link) {
  window.open(link.url, '_blank', 'noopener,noreferrer');
  await trackClick();
}

async function doLike() {
  try {
    const r = liked.value
      ? await api[cfg.api.unlike](props.item._id)
      : await api[cfg.api.like](props.item._id);
    toggleLikeLocal(props.item._id);
    liked.value = !liked.value;
    likeCount.value = r.likes;
    const inStore = store[cfg.storeKey].find((a) => a._id === props.item._id);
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

// 相关推荐:优先同二级 → 同一级 → 其它同类
const sameSub = computed(() => {
  const a = props.item;
  if (!a.category || !a.subcategory) return [];
  return store[cfg.storeKey].filter((x) => x._id !== a._id && x.category === a.category && x.subcategory === a.subcategory);
});
const sameCat = computed(() => {
  const a = props.item;
  if (!a.category) return [];
  return store[cfg.storeKey].filter(
    (x) => x._id !== a._id && x.category === a.category && !sameSub.value.some((y) => y._id === x._id)
  );
});
const related = computed(() => {
  const a = props.item;
  const others = store[cfg.storeKey].filter(
    (x) => x._id !== a._id && !sameSub.value.some((y) => y._id === x._id) && !sameCat.value.some((y) => y._id === x._id)
  );
  return [...sameSub.value, ...sameCat.value, ...others].slice(0, 4);
});
const relatedTitle = computed(() => {
  if (sameSub.value.length) return cfg.relatedTitles[0];
  if (sameCat.value.length) return cfg.relatedTitles[1];
  return cfg.relatedTitles[2];
});

function resetState() {
  activeCover.value = 0;
  Object.keys(coverErrors).forEach((k) => delete coverErrors[k]);
  startCarousel();
  coverOk.value = null;
  liked.value = isLiked(props.item._id);
  likeCount.value = props.item.likes || 0;
  viewCount.value = props.item.views || 0;
  clickCount.value = props.item.clicks || 0;
}

onMounted(() => {
  resetState();
  api[cfg.api.view](props.item._id).then((r) => { viewCount.value = r.views; }).catch(() => {});
  window.addEventListener('scroll', syncActiveToc, { passive: true });
  window.addEventListener('keydown', onLightboxKey);
  requestAnimationFrame(syncActiveToc);
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', syncActiveToc);
  window.removeEventListener('keydown', onLightboxKey);
  stopCarousel();
});
watch(() => props.item._id, () => {
  resetState();
  activeTocId.value = '';
  api[cfg.api.view](props.item._id).then((r) => { viewCount.value = r.views; }).catch(() => {});
  requestAnimationFrame(syncActiveToc);
});
</script>

<template>
  <div class="detail-wrap">
    <aside class="left-rail">
      <!-- 目录固定在左侧广告上方,不随页面滚动 -->
      <section v-if="visibleSections.includes('toc') && toc.length" class="toc-block">
        <h2 class="sec-title">📑 {{ cfg.sectionLabels.toc }}</h2>
        <nav class="toc-list">
          <button
            v-for="item in toc" :key="item.id"
            class="toc-item" :class="[`toc-lv${item.level}`, { active: activeTocId === item.id }]"
            :title="item.text" @click="jumpToToc(item.id)"
          >{{ item.text }}</button>
        </nav>
      </section>
      <div class="side-ad"><AdZone position="detailL" keep-on-search /></div>
    </aside>
    <div class="content-detail" :class="cfg.detailClass">
      <div class="nav-row">
        <button class="back-btn" @click="back">
          <svg class="arrow" viewBox="0 0 24 24" width="16" height="16">
            <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          返回
        </button>
        <span class="crumb">{{ cfg.label }}</span>
        <template v-if="item.category">
          <span class="crumb-sep">/</span>
          <button class="crumb-pill" @click="goCategory()">{{ cfg.emoji }} {{ item.category }}</button>
        </template>
        <template v-if="item.subcategory">
          <span class="crumb-sep">/</span>
          <button class="crumb-pill" @click="goCategory(item.subcategory)">📁 {{ item.subcategory }}</button>
        </template>
      </div>

      <template v-for="section in visibleSections" :key="section">
        <!-- 头部 -->
        <div v-if="section === 'hero'" class="hero">
          <template v-if="cfg.carousel">
            <div v-if="carouselCovers.length" class="hero-cover carousel"
              @mouseenter="stopCarousel" @mouseleave="startCarousel">
              <img v-if="!coverErrors[activeCover]" :key="carouselCovers[activeCover]"
                :src="carouselCovers[activeCover]" :alt="`${item.name} 封面 ${activeCover + 1}`"
                @error="coverErrors[activeCover] = true" />
              <span v-else class="empty-ph">{{ cfg.emoji }}</span>
              <template v-if="carouselCovers.length > 1">
                <button type="button" class="carousel-arrow prev" aria-label="上一张" @click.stop="goCover(activeCover - 1)">‹</button>
                <button type="button" class="carousel-arrow next" aria-label="下一张" @click.stop="goCover(activeCover + 1)">›</button>
                <div class="carousel-dots">
                  <button v-for="(_, i) in carouselCovers" :key="i" type="button"
                    :class="{ on: i === activeCover }" :aria-label="`第 ${i + 1} 张`" @click.stop="goCover(i)" />
                </div>
                <span class="carousel-count">{{ activeCover + 1 }} / {{ carouselCovers.length }}</span>
              </template>
            </div>
            <div v-else class="hero-cover empty"><span>{{ cfg.emoji }}</span></div>
          </template>
          <div v-else-if="item.cover" class="hero-cover" :class="{ empty: coverOk === false }">
            <img v-if="coverOk !== false" :src="item.cover" :alt="`${item.name} 封面`"
              @error="coverOk = false" @load="coverOk = true" />
            <span v-else>{{ cfg.emoji }}</span>
          </div>
          <div class="hero-info">
            <h1>{{ item.name }}</h1>
            <p v-if="item.description" class="lead">{{ item.description }}</p>
            <div v-if="cfg.extraFields" class="byline">
              <span v-if="item.category" class="cat-chip">{{ item.category }}</span>
              <span v-if="item.subcategory" class="cat-chip sub">{{ item.subcategory }}</span>
              <span v-if="item.author">✍️ {{ item.author }}</span>
              <span v-if="item.translator">🔤 {{ item.translator }} 译</span>
              <span v-if="item.publisher">🏢 {{ item.publisher }}</span>
              <span v-if="item.publishDate">🗓 {{ item.publishDate }}</span>
              <span v-if="item.isbn">ISBN {{ item.isbn }}</span>
              <span v-if="item.source">📌 {{ item.source }}</span>
            </div>
            <div v-else class="byline">
              <span v-if="item.category" class="cat-chip">{{ item.category }}</span>
              <span v-if="item.subcategory" class="cat-chip sub">{{ item.subcategory }}</span>
              <span v-if="item.author">✍️ {{ item.author }}</span>
              <span v-if="item.source">📌 {{ item.source }}</span>
              <span v-if="item.publishDate">🗓 {{ item.publishDate }}</span>
              <span v-if="cfg.gallery && item.model">👤 {{ item.model }}</span>
              <span v-if="cfg.gallery && item.location">📍 {{ item.location }}</span>
              <span v-if="cfg.gallery && galleryImages.length">🖼️ {{ galleryImages.length }} 张</span>
            </div>
            <div v-if="tags.length" class="tags">
              <span v-for="t in tags" :key="t" class="tag" :style="{ '--tag-c': tagColor(t) }">{{ t }}</span>
            </div>
          </div>
        </div>

        <!-- 正文 -->
        <section v-if="section === 'details' && detailsHtml" class="details-block">
          <h2 class="sec-title">📖 正文</h2>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="md-body" v-html="detailsHtml"></div>
        </section>

        <!-- 写真图集:瀑布流,保留原图比例,点击看大图 -->
        <section v-if="cfg.gallery && section === 'gallery' && galleryImages.length" class="gallery-block">
          <h2 class="sec-title">🖼️ 写真图集 <span class="gallery-count">{{ galleryImages.length }} 张</span></h2>
          <div class="gallery-grid">
            <button v-for="(url, i) in galleryImages" :key="url + i" type="button" class="gallery-item" @click="openImage(i)">
              <img :src="url" :alt="`${item.name} 写真 ${i + 1}`" loading="lazy" referrerpolicy="no-referrer" />
              <span class="gallery-no">{{ i + 1 }}</span>
            </button>
          </div>
        </section>

        <!-- 播放模块 -->
        <section v-if="section === 'player' && playLinks.length" class="player-block">
          <h2 class="sec-title">▶️ 在线播放</h2>
          <MediaPlayer
            v-if="inlinePlayer"
            :links="playLinks"
            :poster="item.cover || ''"
            :title="item.name"
            hide-title
          />
          <div v-else class="links">
            <button v-for="(l, i) in playLinks" :key="'p' + i" class="link-card" @click="openLink(l)">
              <span class="link-label">{{ l.label || '在线播放' }}</span>
              <span class="link-host">{{ hostOf(l.url) }}</span>
              <span class="link-go">↗</span>
            </button>
          </div>
        </section>

        <!-- 网盘资源：图书/写真启用，卡片展示复用公共组件 -->
        <section v-if="cfg.netdisk && section === 'netdisk' && netdiskCount" class="netdisk-block">
          <h2 class="sec-title">📦 网盘资源 <span class="netdisk-count">{{ netdiskCount }} 个网盘</span></h2>
          <NetdiskGate :type="kind" :id="item._id" :count="netdiskCount" :fallback-links="netdiskLinks">
            <template #default="{ links: diskLinks }">
              <NetdiskLinks :links="diskLinks" :on-action="trackClick" />
            </template>
          </NetdiskGate>
        </section>

        <!-- 参考链接 / 写真下载地址 -->
        <section v-if="section === 'links' && links.length" class="links-block">
          <h2 class="sec-title">🔗 {{ cfg.linksLabel || '参考链接' }}</h2>
          <div class="links">
            <button v-for="(l, i) in links" :key="i" class="link-card" @click="openLink(l)">
              <span class="link-label">{{ l.label || cfg.linkDefaultLabel || '参考链接' }}</span>
              <span class="link-host">{{ hostOf(l.url) }}</span>
              <span class="link-go">↗</span>
            </button>
          </div>
        </section>

        <!-- 数据统计 -->
        <div v-if="section === 'stats'" class="stats">
          <div class="stat heat"><b>🔥 {{ heat }}</b><span>热度<em v-if="rank">(全站第 {{ rank }})</em></span></div>
          <div class="stat"><b>👁 {{ viewCount }}</b><span>浏览</span></div>
          <div class="stat"><b>▶ {{ clickCount }}</b><span>点击</span></div>
          <div class="stat"><b>❤️ {{ likeCount }}</b><span>点赞</span></div>
          <div class="stat date-stat"><b>📅 {{ createdAt || '—' }}</b><span>收录</span></div>
        </div>

        <!-- 操作按钮 -->
        <div v-if="section === 'actions'" class="actions">
          <button class="btn" :class="{ liked }" @click="doLike">{{ liked ? '❤️ 已点赞' : '🤍 点赞' }}</button>
          <button class="btn" @click="copyLink">📋 复制链接</button>
        </div>

        <AdZone v-if="section === adAnchor" position="detail" keep-on-search />

        <!-- 相关推荐 -->
        <section v-if="section === 'related' && related.length" class="related">
          <h2 class="sec-title">🧩 {{ relatedTitle }}</h2>
          <div class="grid">
            <component :is="cfg.Card" v-for="a in related" :key="a._id" v-bind="{ [cfg.cardProp]: a }" />
          </div>
        </section>

        <!-- 评论区 -->
        <section v-if="section === 'comments'" class="comments-block">
          <CommentSection :target-type="cfg.kind" :target-id="item._id" />
        </section>
      </template>
    </div>
    <aside class="side-ad"><AdZone position="detailR" keep-on-search /></aside>

    <!-- 写真大图预览:Teleport 到 body,避免被详情页容器裁切 -->
    <Teleport to="body">
      <div v-if="lightboxOpen" style="position:fixed;inset:0;z-index:9999;background:rgba(5,8,18,.95);display:flex;align-items:center;justify-content:center;gap:18px"
        @click.self="lightboxOpen = false">
        <button type="button" aria-label="关闭" style="position:absolute;top:18px;right:22px;width:38px;height:38px;border:1px solid rgba(255,255,255,.35);border-radius:10px;background:rgba(255,255,255,.12);color:#fff;font-size:18px;cursor:pointer" @click="lightboxOpen = false">✕</button>
        <button v-if="galleryImages.length > 1" type="button" aria-label="上一张" style="flex:none;width:42px;height:42px;border:1px solid rgba(255,255,255,.3);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:24px;cursor:pointer" @click="stepImage(-1)">‹</button>
        <img :src="galleryImages[lightboxIndex]" :alt="`${item.name} 写真 ${lightboxIndex + 1}`"
          style="max-width:88vw;max-height:86vh;object-fit:contain;border-radius:6px" />
        <button v-if="galleryImages.length > 1" type="button" aria-label="下一张" style="flex:none;width:42px;height:42px;border:1px solid rgba(255,255,255,.3);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;font-size:24px;cursor:pointer" @click="stepImage(1)">›</button>
        <span style="position:absolute;bottom:20px;left:50%;transform:translateX(-50%);color:#cbd5e1;font-size:13px">{{ lightboxIndex + 1 }} / {{ galleryImages.length }}</span>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.detail-wrap { display: flex; gap: 16px; align-items: flex-start; max-width: 1280px; margin: 0 auto; padding: 18px 22px; }
.content-detail { flex: 1; min-width: 0; }
.side-ad { flex: 0 0 180px; position: sticky; top: 88px; }
/* 竖幅广告最高不超过视口一半,超出裁剪不变形 */
.side-ad :deep(.ad-img img) { max-height: 50vh; object-fit: cover; }
.left-rail { flex: 0 0 180px; position: sticky; top: 88px; align-self: flex-start; display: flex; flex-direction: column; gap: 12px; }
.left-rail .side-ad { position: static; flex: none; }
.sec-title { font-size: 16px; margin: 0 0 12px; }
.gallery-block { margin: 16px 0 20px; }
.gallery-count { font-size: 11.5px; font-weight: 500; color: var(--text-soft); margin-left: 6px; }
/* 瀑布流:CSS 多列,保留每张图的原始比例,与其他模块卡片同一套边框/悬停样式 */
.gallery-grid { column-count: 4; column-gap: 12px; }
.gallery-item {
  display: block; width: 100%; margin: 0 0 12px; padding: 0;
  border: 1px solid var(--border); border-radius: 12px; overflow: hidden;
  background: var(--card); cursor: zoom-in; position: relative;
  break-inside: avoid; -webkit-column-break-inside: avoid; page-break-inside: avoid;
  transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s;
}
.gallery-item:hover { transform: translateY(-2px); border-color: var(--accent); box-shadow: var(--shadow-hover); }
.gallery-item img { width: 100%; height: auto; display: block; }
.gallery-no {
  position: absolute; left: 8px; bottom: 8px; padding: 2px 7px; border-radius: 999px;
  background: rgba(6, 10, 20, 0.62); color: #fff; font-size: 11px;
  opacity: 0; transition: opacity 0.18s;
}
.gallery-item:hover .gallery-no { opacity: 1; }
@media (max-width: 1100px) { .gallery-grid { column-count: 3; } }
@media (max-width: 720px) { .gallery-grid { column-count: 2; column-gap: 8px; } }

.nav-row { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
.back-btn {
  display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
  border: 1px solid var(--border); background: var(--card); color: var(--text);
  border-radius: 999px; padding: 5px 12px; font-size: 12.5px;
}
.back-btn:hover { border-color: var(--accent); color: var(--accent); }
.arrow { display: block; }
.crumb { font-size: 12.5px; color: var(--text-soft); }
.crumb-sep { color: var(--border); }

.hero {
  display: flex; gap: 18px; padding: 18px; margin-bottom: 18px;
  background: var(--card); border: 1px solid var(--border); border-radius: 18px;
}
.hero-cover { flex: 0 0 240px; width: 240px; height: 150px; border-radius: 12px; overflow: hidden; background: var(--bg-soft); }
.hero-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.hero-cover.empty { display: flex; align-items: center; justify-content: center; font-size: 40px; background: var(--accent-soft); }
.hero-cover.carousel { position: relative; }
.hero-cover .empty-ph { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; font-size: 40px; background: var(--accent-soft); }
.carousel-arrow {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 26px; height: 34px; border: 0; border-radius: 8px;
  background: rgba(0, 0, 0, 0.35); color: #fff; font-size: 22px; line-height: 1;
  cursor: pointer; opacity: 0; transition: opacity 0.15s, background 0.15s;
}
.carousel-arrow.prev { left: 6px; }
.carousel-arrow.next { right: 6px; }
.hero-cover.carousel:hover .carousel-arrow, .carousel-arrow:focus-visible { opacity: 1; }
.carousel-arrow:hover { background: rgba(0, 0, 0, 0.6); }
.carousel-dots { position: absolute; left: 0; right: 0; bottom: 7px; display: flex; justify-content: center; gap: 5px; }
.carousel-dots button { width: 6px; height: 6px; padding: 0; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.55); cursor: pointer; }
.carousel-dots button.on { width: 14px; border-radius: 6px; background: #fff; }
.carousel-count { position: absolute; top: 6px; right: 7px; font-size: 10.5px; color: #fff; background: rgba(0, 0, 0, 0.42); padding: 2px 6px; border-radius: 6px; }
@media (hover: none) { .carousel-arrow { opacity: 1; } }
.hero-info { flex: 1; min-width: 0; }
.hero-info h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.35; }
.lead { margin: 0 0 10px; font-size: 13.5px; color: var(--text-soft); line-height: 1.6; }
.byline { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 12px; color: var(--text-soft); }
.cat-chip { font-size: 11px; padding: 3px 8px; border-radius: 6px; color: var(--accent); background: var(--accent-soft); }
.cat-chip.sub { color: var(--text-soft); background: var(--bg-soft); }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.tag { font-size: 11px; padding: 3px 8px; border-radius: 999px; color: var(--tag-c); border: 1px solid var(--tag-c); }

.details-block, .toc-block, .links-block, .comments-block, .player-block {
  padding: 18px; margin-bottom: 18px;
  background: var(--card); border: 1px solid var(--border); border-radius: 16px;
}
/* Markdown 正文排版 */
.md-body { font-size: 14.5px; line-height: 1.85; color: var(--text); overflow-wrap: anywhere; }
.md-body :deep(h1), .md-body :deep(h2), .md-body :deep(h3), .md-body :deep(h4) { margin: 20px 0 8px; color: var(--accent); line-height: 1.4; scroll-margin-top: 92px; }
.md-body :deep(h1) { font-size: 1.4em; }
.md-body :deep(h2) { font-size: 1.25em; }
.md-body :deep(h3) { font-size: 1.1em; }
.md-body :deep(p) { margin: 10px 0; }
.md-body :deep(ul), .md-body :deep(ol) { margin: 10px 0; padding-left: 24px; }
.md-body :deep(li) { margin: 4px 0; }
.md-body :deep(blockquote) {
  margin: 12px 0; padding: 8px 14px; border-left: 3px solid var(--accent);
  background: var(--accent-soft); border-radius: 0 8px 8px 0;
}
.md-body :deep(code) { padding: 2px 6px; border-radius: 5px; background: var(--bg-soft); color: var(--accent); font-size: 0.92em; }
.md-body :deep(pre) { background: var(--bg-soft); padding: 12px; border-radius: 10px; overflow: auto; }
.md-body :deep(pre code) { background: none; padding: 0; }
.md-body :deep(a) { color: var(--accent); text-decoration: underline; }
.md-body :deep(img) { max-width: 100%; border-radius: 10px; display: block; margin: 12px 0; }
.md-body :deep(hr) { border: 0; border-top: 1px solid var(--border); margin: 16px 0; }
.md-body :deep(table) { width: 100%; border-collapse: collapse; margin: 12px 0; }
.md-body :deep(th), .md-body :deep(td) { border: 1px solid var(--border); padding: 6px 10px; }

/* 目录:固定在左侧广告上方(180px 窄栏),不随页面滚动 */
.toc-block { padding: 12px 10px; margin-bottom: 0; border-radius: 14px; }
.toc-block .sec-title { font-size: 13.5px; margin-bottom: 8px; }
.toc-list { display: flex; flex-direction: column; gap: 2px; max-height: 46vh; overflow-y: auto; }
.toc-item {
  text-align: left; cursor: pointer; border: 0; border-left: 2px solid transparent;
  background: transparent; color: var(--text-soft); font-size: 12px; line-height: 1.55;
  padding: 4px 6px; border-radius: 0 7px 7px 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.toc-item:hover { color: var(--accent); background: var(--bg-soft); }
.toc-item.active { color: var(--accent); background: var(--accent-soft); border-left-color: var(--accent); font-weight: 600; }
.toc-item.toc-lv1 { padding-left: 6px; font-weight: 600; }
.toc-item.toc-lv2 { padding-left: 14px; }
.toc-item.toc-lv3 { padding-left: 22px; font-size: 11.5px; }
.toc-item.toc-lv4 { padding-left: 30px; font-size: 11.5px; }

.links { display: flex; flex-direction: column; gap: 8px; }
.link-card {
  display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; cursor: pointer;
  padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px;
  background: var(--bg-soft); color: var(--text); transition: border-color 0.15s, transform 0.15s;
}
.link-card:hover { border-color: var(--accent); transform: translateX(2px); }
/* 链接名/域名可长可短:各自收缩并单行省略,不把箭头挤出卡片 */
.link-label { flex: 0 1 auto; min-width: 0; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.link-host { flex: 0 1 auto; min-width: 0; font-size: 11.5px; color: var(--text-soft); margin-left: auto; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.link-go { flex: none; color: var(--accent); font-size: 14px; }

/* 网盘资源外层卡片；行内卡片样式在 common/NetdiskLinks.vue */
.netdisk-block {
  padding: 18px; margin-bottom: 18px; border-radius: 16px;
  border: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, #f59e0b 7%, var(--card)), var(--card));
}
.netdisk-count { font-size: 11.5px; font-weight: 400; color: var(--text-soft); margin-left: 6px; }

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
.btn {
  cursor: pointer; padding: 8px 16px; border-radius: 10px; font-size: 13px;
  border: 1px solid var(--border); background: var(--card); color: var(--text);
}
.btn:hover { border-color: var(--accent); color: var(--accent); }
.btn.liked { color: #e11d48; border-color: #e11d48; }

.related { margin-bottom: 18px; }
.grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fill, minmax(232px, 1fr)); }

@media (max-width: 900px) {
  .side-ad { display: none; }
  .left-rail { order: -1; flex: 1 1 100%; position: static; }
  .toc-list { max-height: none; }
  .hero { flex-direction: column; }
  .hero-cover { flex: none; width: 100%; height: auto; aspect-ratio: 16 / 9; }
}
@media (max-width: 640px) {
  .detail-wrap { padding: 12px 12px 4px; }
  .hero { padding: 14px; gap: 12px; }
  .hero-info h1 { font-size: 18px; }
}
</style>
