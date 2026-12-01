<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { store, showToast, navigate } from '../store.js';
import { api } from '../api.js';
import { isLiked, toggleLikeLocal } from '../store.js';
import { tagColor } from '../utils/tagcolor.js';
import { categoryPath } from '../utils/categoryRoute.js';
import { marked } from 'marked';
import SiteCard from '../components/sites/SiteCard.vue';
import AdZone from '../components/ads/AdZone.vue';
import CommentSection from '../components/comments/CommentSection.vue';

const props = defineProps({ site: { type: Object, required: true } });

// 每次打开详情页(含从一张详情直接跳到另一张):重置状态 + 记浏览量 + 自动检测延迟
function resetDetailState() {
  likeCount.value = props.site.likes || 0;
  clickCount.value = props.site.clicks || 0;
  viewCount.value = props.site.views || 0;
  liked.value = isLiked(props.site._id);
  iconOk.value = null;
  shotOk.value = null;
  shotTimedOut.value = false;
  shotLoading.value = true;
  armShotTimeout();
  ping.value = null;
}
function loadDetailStats() {
  api.view(props.site._id).then((r) => {
    viewCount.value = r.views;
    const inStore = store.sites.find((s) => s._id === props.site._id);
    if (inStore) inStore.views = r.views;
  }).catch(() => {});
  if (!props.site.needVerify) checkPing();
}
onMounted(() => {
  loadDetailStats();
});

const hostname = computed(() => {
  try { return new URL(props.site.url).hostname; } catch { return props.site.url; }
});
const iconSrc = computed(() => props.site.icon || `https://${hostname.value}/favicon.ico`);
// 图标加载状态:加载中/失败时显示首字符,成功后只显示图标
const iconOk = ref(null);
watch(iconSrc, () => (iconOk.value = null));
const category = computed(() =>
  store.categories.find((c) => c._id === (props.site.category?._id || props.site.category))
);
const detailsHtml = computed(() => (props.site.details ? marked.parse(props.site.details) : ''));

// 详情页模块顺序:后台拖拽保存的 sectionOrder,兼容旧数据并自动补齐新模块
const DETAIL_SECTIONS = ['hero', 'details', 'shot', 'stats', 'actions', 'related', 'comments'];
const orderedSections = computed(() => {
  const valid = new Set(DETAIL_SECTIONS);
  const out = [];
  (Array.isArray(props.site.sectionOrder) ? props.site.sectionOrder : []).forEach((key) => {
    if (valid.has(key) && !out.includes(key)) out.push(key);
  });
  DETAIL_SECTIONS.forEach((key) => { if (!out.includes(key)) out.push(key); });
  return out;
});
// 后台设置的隐藏模块:统一/独立模式由接口返回生效的 hiddenSections
const hiddenSections = computed(() => new Set(
  (Array.isArray(props.site.hiddenSections) ? props.site.hiddenSections : [])
    .filter((key) => DETAIL_SECTIONS.includes(key))
));
const visibleSections = computed(() => orderedSections.value.filter((key) => !hiddenSections.value.has(key)));
// 详情页广告只渲染一次:优先放在相关推荐前;相关推荐被隐藏时放在最后一个可见模块
const adAnchor = computed(() =>
  visibleSections.value.includes('related')
    ? 'related'
    : visibleSections.value[visibleSections.value.length - 1]
);

// ===== 热度体系:浏览×1 + 跳转访问×2 + 点赞×5,与后端 /top 口径一致 =====
const likeCount = ref(props.site.likes || 0);
const clickCount = ref(props.site.clicks || 0);
const viewCount = ref(props.site.views || 0);
const liked = ref(isLiked(props.site._id));
const heat = computed(() => viewCount.value + clickCount.value * 2 + likeCount.value * 5);

// 全站热度排名(并列热度取先收录者,排名相同)
const rank = computed(() => {
  const sorted = [...store.sites]
    .map((s) => ({ id: s._id, h: (s.views || 0) + (s.clicks || 0) * 2 + (s.likes || 0) * 5 }))
    .filter((x) => x.h > 0)
    .sort((a, b) => b.h - a.h);
  const idx = sorted.findIndex((x) => x.id === props.site._id);
  return idx === -1 ? 0 : idx + 1;
});

const createdAt = computed(() =>
  props.site.createdAt ? new Date(props.site.createdAt).toLocaleDateString('zh-CN') : ''
);

// ===== 网站延迟检测(ping):浏览器直接实测,反映访客自身网络环境 =====
// 探测降级链:no-cors fetch → favicon 图片探测 → 裸域重试
// (部分站点响应带 CORP 防护头会拦截 fetch,但 favicon 图片往往仍可加载)
// 标记了「有访问验证」的站点不自动探测 —— 反正会被验证墙拦截,显示「需自行查看」引导用户访问
const ping = ref(null); // { ok, ms }
const pinging = ref(false);
let pingCtl = null;

async function measureFetch(url, timeout = 5000) {
  const started = performance.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    await fetch(url, { mode: 'no-cors', cache: 'no-store', redirect: 'follow', signal: ctl.signal });
    return Math.round(performance.now() - started);
  } catch {
    return -1;
  } finally {
    clearTimeout(timer);
    ctl.abort();
  }
}
function measureImg(url, timeout = 3500) {
  return new Promise((resolve) => {
    const started = performance.now();
    const img = new Image();
    const timer = setTimeout(() => {
      img.src = '';
      resolve(-1);
    }, timeout);
    img.onload = () => {
      clearTimeout(timer);
      resolve(Math.round(performance.now() - started));
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(-1);
    };
    img.src = url + (url.includes('?') ? '&' : '?') + '_ping=' + Date.now();
  });
}
async function checkPing() {
  if (pinging.value) return;
  pinging.value = true;
  ping.value = null;
  const target = /^(https?:\/\/)/i.test(props.site.url) ? props.site.url : `https://${props.site.url}`;

  let ms = await measureFetch(target);
  if (ms < 0) {
    try {
      ms = await measureImg(new URL(target).origin + '/favicon.ico');
    } catch { ms = -1; }
  }
  if (ms < 0) {
    const bare = target.replace(/^(https:\/\/)www\./i, '$1');
    if (bare !== target) {
      ms = await measureFetch(bare);
      if (ms < 0) {
        try {
          ms = await measureImg(new URL(bare).origin + '/favicon.ico');
        } catch { ms = -1; }
      }
    }
  }

  ping.value = ms >= 0 ? { ok: true, ms } : { ok: false, ms: null };
  pinging.value = false;
}
const pingText = computed(() => {
  if (needVerify.value) return '🔒 需自行查看';
  if (!ping.value || pinging.value) return '检测中…';
  return ping.value.ok ? `${ping.value.ms}ms` : '不可达';
});
const pingCls = computed(() => {
  if (needVerify.value) return 'verify';
  if (!ping.value || pinging.value) return 'loading';
  if (!ping.value.ok) return 'bad';
  return ping.value.ms < 200 ? 'good' : ping.value.ms < 800 ? 'mid' : 'bad';
});

// 从一张详情直接跳到另一张时组件不重挂载,手动重置状态并重新统计/检测
watch(() => props.site._id, (id, old) => {
  if (id && id !== old) {
    resetDetailState();
    loadDetailStats();
  }
});

// 有访问验证的站点:不跑探测、不用自动截图
const needVerify = computed(() => props.site.needVerify === true);

// ===== 网站截图:未配置时用免费截图服务自动生成,加载失败自动隐藏 =====
// mShots 对部分站点会长时间挂起(onload/onerror 都不触发),15 秒超时收起并显示提示卡,点击卡片可重试
const shotOk = ref(null);
const shotLoading = ref(true); // 切换站点时显示科技感加载效果,避免残留上一个站的封面
const shotTimedOut = ref(false);
const shotBust = ref(0); // 重试时追加时间戳参数,绕过缓存重新请求
let shotTimer = null;
const shotSrc = computed(() => {
  let src = props.site.screenshot;
  if (!src) {
    try {
      const href = new URL(/^(https?:\/\/)/i.test(props.site.url) ? props.site.url : `https://${props.site.url}`).href;
      src = 'https://s.wordpress.com/mshots/v1/' + encodeURIComponent(href) + '?w=1280';
    } catch {
      return '';
    }
  }
  return shotBust.value ? src + (src.includes('?') ? '&' : '?') + 'r=' + shotBust.value : src;
});
function armShotTimeout() {
  clearTimeout(shotTimer);
  shotTimer = setTimeout(() => {
    if (shotLoading.value) {
      shotLoading.value = false;
      shotTimedOut.value = true;
    }
  }, 15000);
}
function retryShot() {
  shotTimedOut.value = false;
  shotBust.value++;
}
watch(shotSrc, () => {
  shotOk.value = null;
  shotLoading.value = true;
  armShotTimeout();
});
const lastVisited = computed(() => {
  if (!props.site.lastClickedAt) return '';
  return formatRelative(props.site.lastClickedAt);
});

function formatRelative(d) {
  const diff = Date.now() - new Date(d).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(d).toLocaleDateString('zh-CN');
}

// 同分类推荐(排除自身)
const related = computed(() =>
  store.sites.filter(
    (s) =>
      s._id !== props.site._id &&
      (s.category?._id || s.category) === (props.site.category?._id || props.site.category)
  ).slice(0, 8)
);

// 详情页「返回」固定回主页(而不是退回历史记录),同时回到顶部
const back = () => {
  navigate('/');
  window.scrollTo({ top: 0 });
};
function goCategoryDetail(sub = '') {
  if (category.value?.name) navigate(categoryPath('site', category.value.name, sub));
}
onBeforeUnmount(() => clearTimeout(shotTimer));

// 点击分类标签:回主页并定位到该分类
function goCategory() {
  if (!category.value) return;
  store.activeCategoryId = category.value._id;
  navigate('/');
  setTimeout(() => {
    document.getElementById(`cat-${category.value._id}`)?.scrollIntoView({ behavior: 'smooth' });
  }, 80);
}

// 访问网站:新窗口打开 + 记录点击/最近访问
function visit() {
  window.open(props.site.url, '_blank', 'noopener');
  api.click(props.site._id).then((r) => {
    clickCount.value = r.clicks;
    const inStore = store.sites.find((s) => s._id === props.site._id);
    if (inStore) {
      inStore.clicks = r.clicks;
      inStore.lastClickedAt = new Date().toISOString();
    }
  }).catch(() => {});
}

// 点赞 / 取消点赞(localStorage 去重,同一浏览器只计一次)
async function doLike() {
  try {
    const r = liked.value ? await api.unlike(props.site._id) : await api.like(props.site._id);
    toggleLikeLocal(props.site._id);
    liked.value = !liked.value;
    likeCount.value = r.likes;
    const inStore = store.sites.find((s) => s._id === props.site._id);
    if (inStore) inStore.likes = r.likes;
    showToast(liked.value ? '已点赞 ❤️' : '已取消点赞');
  } catch (e) {
    showToast(e.message);
  }
}

function onShotLoad() {
  clearTimeout(shotTimer);
  shotLoading.value = false;
}
function onShotError() {
  clearTimeout(shotTimer);
  shotOk.value = false;
  shotLoading.value = false;
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(props.site.url);
    showToast('链接已复制');
  } catch {
    showToast('复制失败,请手动复制');
  }
}
</script>

<template>
  <div class="detail-wrap">
    <!-- 详情页左右广告位:宽屏时显示在内容两侧空位,sticky 跟随滚动;窄屏自动隐藏 -->
    <aside class="side-ad"><AdZone position="detailL" keep-on-search /></aside>
    <div class="detail">
    <div class="nav-row">
      <button class="back-btn" @click="back">
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16">
          <path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.2"
            stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回
      </button>
      <!-- 面包屑:一级分类 / 二级分类,与 APP 详情页样式一致 -->
      <template v-if="category">
        <span class="crumb-sep">/</span>
        <button class="crumb-pill" @click="goCategoryDetail()">🌐 {{ category.name }}</button>
      </template>
      <template v-if="site.subcategory">
        <span class="crumb-sep">/</span>
        <button class="crumb-pill" @click="goCategoryDetail(site.subcategory)">📁 {{ site.subcategory }}</button>
      </template>
    </div>

    <!-- 详情页模块:顺序由后台拖拽保存的 sectionOrder 决定 -->
    <template v-for="section in visibleSections" :key="section">
    <div v-if="section === 'hero'" class="hero">
      <span class="thumb">
        <img :src="iconSrc" alt="" @load="iconOk = true" @error="iconOk = false" />
        <span v-if="iconOk !== true" class="fallback">{{ (site.name || '?').charAt(0).toUpperCase() }}</span>
      </span>
      <div class="info">
        <div class="title-row">
          <h1>{{ site.name }}</h1>
          <button
            class="ping" :class="pingCls"
            :title="needVerify
              ? '该站点有访问验证,自动检测不可用,点击直接访问查看'
              : ping && ping.ok ? `你的网络到该网站延迟 ${ping.ms}ms,点击重新检测` : '探测失败:该站可能有访问验证(如 Cloudflare)或当前网络不可达;你自己能正常打开的话不影响使用,点击重新检测'"
            @click="needVerify ? visit() : checkPing()"
          >
            <i class="dot"></i>{{ pingText }}
          </button>
        </div>
        <p class="desc">{{ site.description || '暂无简介' }}</p>
        <div class="meta">
          <span v-if="category" class="tag">
            <img v-if="category.image" :src="category.image" alt="" class="tag-ic" referrerpolicy="no-referrer" />
            <template v-else>{{ category.icon }}</template>
            {{ category.name }}
          </span>
          <span v-if="site.subcategory" class="tag sub">{{ site.subcategory }}</span>
          <span
            v-for="t in site.tags || []" :key="t" class="tag site-tag"
            :style="{ color: tagColor(t), background: `color-mix(in srgb, ${tagColor(t)} 13%, transparent)` }"
            :title="`标签:${t}`"
          >{{ t }}</span>
          <span class="url" :title="site.url">🔗 {{ hostname }}</span>
        </div>
      </div>
    </div>

    <!-- Markdown 详情介绍 -->
    <section v-if="section === 'details' && detailsHtml" class="details-block">
      <header class="sec-head">
        <h2>网站详情</h2>
        <span class="md-badge">Markdown</span>
      </header>
      <div class="md-body" v-html="detailsHtml"></div>
    </section>

    <!-- 网站截图:有验证标记且未手动配置时,显示引导说明(访问按钮在下方操作区,不重复) -->
    <div v-if="section === 'shot' && needVerify && !site.screenshot" class="shot shot-verify">
      <div class="sv-body">
        <span class="sv-ic">🔒</span>
        <b>该站点有访问验证</b>
        <span>自动截图与延迟检测不可用,请点击下方「访问网站」自行查看</span>
      </div>
    </div>
    <!-- 截图获取超时:显示提示卡,点击重试 -->
    <div v-else-if="section === 'shot' && shotTimedOut" class="shot shot-verify shot-retry" title="点击重试" @click="retryShot">
      <div class="sv-body">
        <span class="sv-ic">🖼</span>
        <b>截图暂时无法获取</b>
        <span>可直接访问网站查看,点击此卡片重试</span>
      </div>
    </div>
    <div
      v-else-if="section === 'shot' && shotSrc && shotOk !== false"
      class="shot" :class="{ loading: shotLoading }"
      :title="shotLoading ? null : '访问网站'"
      @click="shotLoading ? undefined : visit()"
    >
      <img v-show="!shotLoading" :src="shotSrc" :alt="`${site.name} 网站截图`"
        @load="onShotLoad" @error="onShotError" />
      <div v-if="shotLoading" class="shot-loading">
        <div class="scan"></div>
        <div class="sl-info">
          <span class="sl-spinner"></span>
          <span class="sl-text">正在获取 {{ site.name }} 网站截图</span>
        </div>
      </div>
      <span v-if="!shotLoading" class="shot-tag">🖼 网站截图</span>
    </div>

    <!-- 统计区 -->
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
        <span>跳转访问</span>
      </div>
      <div class="stat">
        <b>❤️ {{ likeCount }}</b>
        <span>获得点赞</span>
      </div>
      <div v-if="createdAt" class="stat">
        <b>📅 {{ createdAt }}</b>
        <span>收录时间</span>
      </div>
      <div v-if="lastVisited" class="stat">
        <b>🕐 {{ lastVisited }}</b>
        <span>最近访问</span>
      </div>
    </div>

    <div v-if="section === 'actions'" class="actions">
      <button class="btn primary visit" @click="visit">🚀 访问网站</button>
      <button class="btn like" :class="{ liked }" @click="doLike">
        {{ liked ? '❤️ 已点赞' : '🤍 点赞' }}
      </button>
      <button class="btn" @click="copyLink">📋 复制链接</button>
    </div>

    <!-- 详情页广告位:每个页面只渲染一次,固定在相关推荐上方 -->
    <AdZone v-if="section === adAnchor" position="detail" keep-on-search />

    <section v-if="section === 'related' && related.length" class="related">
      <h2>同分类推荐</h2>
      <div class="grid">
        <SiteCard v-for="s in related" :key="s._id" :site="s" />
      </div>
    </section>

    <CommentSection v-if="section === 'comments'" target-type="site" :target-id="site._id" />
    </template>
  </div>
    <aside class="side-ad"><AdZone position="detailR" keep-on-search /></aside>
  </div>
</template>

<style scoped>
/* 详情页布局:与文章详情页一致 —— 整体居中,左右广告列 sticky 跟随,窄屏隐藏 */
.detail-wrap { display: flex; gap: 16px; align-items: flex-start; max-width: 1280px; margin: 0 auto; padding: 18px 22px; width: 100%; }
.detail { flex: 1; min-width: 0; padding: 8px 0 40px; }
.side-ad { flex: 0 0 180px; position: sticky; top: 88px; }
/* 竖幅广告最高不超过视口一半,超出裁剪不变形 */
.side-ad :deep(.ad-img img) { max-height: 50vh; object-fit: cover; }
@media (max-width: 900px) {
  .side-ad { display: none; }
}

/* 导航行:返回按钮 + 分类标签(面包屑) */
.nav-row { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.back-btn {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 12px 6px 8px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 13px; cursor: pointer; transition: all 0.2s;
}
.back-btn:hover {
  color: var(--accent); border-color: var(--accent);
  box-shadow: var(--shadow);
}
.back-btn .arrow { transition: transform 0.2s; }
.back-btn:hover .arrow { transform: translateX(-3px); }

.crumb { font-size: 12.5px; color: var(--text-soft); }
.crumb-sep { font-size: 12.5px; color: var(--text-soft); opacity: 0.7; }
.cat-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 12px; border-radius: 999px;
  border: 1px solid transparent; background: var(--accent-soft); color: var(--accent);
  font-size: 13px; font-weight: 500;
}
.cat-chip.sub { color: var(--text-soft); background: var(--bg-soft); border-color: var(--border); }

.hero {
  display: flex; gap: 20px; align-items: center;
  padding: 26px; border-radius: 20px;
  background: var(--card); border: 1px solid var(--border);
  box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.thumb {
  position: relative; flex: none;
  width: 76px; height: 76px; border-radius: 20px;
  background: var(--accent-soft);
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.thumb img { width: 44px; height: 44px; object-fit: contain; }
.fallback {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-weight: 800; font-size: 30px; color: var(--accent);
}
.info { min-width: 0; flex: 1; }
.title-row { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; min-width: 0; }
.title-row h1 { margin: 0; font-size: 24px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 延迟徽章:绿=快,橙=一般,红=慢/不可达;点击强制重测 */
.ping {
  flex: none;
  display: inline-flex; align-items: center; gap: 5px;
  border: none; cursor: pointer;
  font-size: 12px; font-weight: 600; line-height: 1;
  padding: 4px 10px; border-radius: 999px;
  transition: transform 0.15s;
}
.ping:hover { transform: scale(1.05); }
.ping .dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.ping.good { color: #16a34a; background: rgba(22, 163, 74, 0.12); }
.ping.mid { color: #d97706; background: rgba(217, 119, 6, 0.12); }
.ping.bad { color: #dc2626; background: rgba(220, 38, 38, 0.12); }
.ping.loading { color: var(--text-soft); background: var(--bg-soft); cursor: default; }
.ping.loading .dot { animation: ping-blink 1s ease-in-out infinite; }
@keyframes ping-blink { 50% { opacity: 0.25; } }
.desc { margin: 0 0 12px; color: var(--text-soft); font-size: 14px; line-height: 1.6; }
.meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.tag, .url {
  font-size: 12.5px; padding: 3px 10px; border-radius: 9px;
  background: var(--bg-soft); color: var(--text-soft);
}
.tag { background: var(--accent-soft); color: var(--accent); }
.tag-ic { width: 13px; height: 13px; object-fit: contain; vertical-align: -2px; margin-right: 2px; }
.tag.sub { background: var(--bg-soft); color: var(--accent); border: 1px dashed var(--accent-soft); }
.site-tag { background: var(--bg-soft); color: var(--text-soft); font-weight: 500; }

/* ===== Markdown 详情介绍 ===== */
.details-block {
  margin: 16px 0 20px; padding: 18px 22px;
  border-radius: 18px; border: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--card)), var(--card));
  box-shadow: var(--shadow); backdrop-filter: blur(8px);
}
.details-block .sec-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.details-block .sec-head h2 { margin: 0; font-size: 16px; }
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

/* 网站截图大图 */
.shot {
  position: relative; margin: 16px 0 20px;
  border-radius: 16px; overflow: hidden;
  border: 1px solid var(--border); background: var(--card);
  cursor: pointer;
}
.shot img {
  width: 100%; display: block;
  aspect-ratio: 16 / 9; object-fit: cover; object-position: top;
  transition: transform 0.25s;
}
.shot:hover img { transform: scale(1.015); }
.shot-tag {
  position: absolute; right: 10px; top: 10px;
  font-size: 11px; color: var(--text-soft);
  background: color-mix(in srgb, var(--panel-solid) 82%, transparent);
  border: 1px solid var(--border); border-radius: 6px; padding: 3px 8px;
}

/* 截图加载中:深空网格 + 扫描光束 + HUD 边框,加载完成切入真图 */
.shot.loading { cursor: default; }
.shot-loading {
  position: relative; width: 100%; aspect-ratio: 16 / 9;
  display: flex; align-items: center; justify-content: center;
  overflow: hidden;
  background:
    radial-gradient(600px 300px at 50% 0%, rgba(56, 189, 248, 0.12), transparent 70%),
    linear-gradient(160deg, #0a0f1e 0%, #0d1530 55%, #0a1128 100%);
}
.shot-loading::before {
  content: '';
  position: absolute; inset: 0;
  background-image:
    linear-gradient(rgba(56, 189, 248, 0.08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(56, 189, 248, 0.08) 1px, transparent 1px);
  background-size: 30px 30px;
  animation: sl-grid 2.4s linear infinite;
}
.shot-loading::after {
  content: '';
  position: absolute; inset: 10px;
  border: 1px solid rgba(56, 189, 248, 0.16);
  border-radius: 10px;
  pointer-events: none;
}
.shot-loading .scan {
  position: absolute; left: 0; right: 0; top: -24%;
  height: 24%;
  background: linear-gradient(180deg, transparent, rgba(56, 189, 248, 0.10) 55%, rgba(56, 189, 248, 0.30));
  filter: blur(1px);
  animation: sl-scan 2.6s ease-in-out infinite;
}
@keyframes sl-grid { to { background-position: 30px 30px; } }
@keyframes sl-scan { 0% { top: -24%; } 100% { top: 106%; } }
.sl-info {
  position: relative; z-index: 1;
  display: flex; flex-direction: column; align-items: center; gap: 12px;
}
.sl-spinner {
  width: 36px; height: 36px; border-radius: 50%;
  border: 2.5px solid rgba(56, 189, 248, 0.15);
  border-top-color: #38bdf8;
  animation: sl-spin 0.9s linear infinite;
}
@keyframes sl-spin { to { transform: rotate(360deg); } }
.sl-text { font-size: 12.5px; color: #7dd3fc; letter-spacing: 1px; }

/* 有访问验证的站点:截图位置显示引导说明 */
.shot-verify { cursor: default; padding: 26px 16px; }
.shot-verify .sv-body { display: flex; flex-direction: column; gap: 6px; align-items: center; }
.shot-verify .sv-ic { font-size: 28px; }
.shot-verify b { font-size: 15px; }
.shot-verify span { font-size: 12.5px; color: var(--text-soft); }
.shot-retry { cursor: pointer; }
.shot-retry:hover { border-color: var(--accent-soft); }
.shot-retry:hover .sv-ic { transform: scale(1.15); }
.shot-verify .sv-ic { transition: transform 0.2s; }

/* 需自行查看徽章 */
.ping.verify { color: #b45309; background: rgba(180, 83, 9, 0.12); }
.ping.verify:hover { transform: scale(1.05); }

/* 统计面板:整排统一渐变背景,内部卡片半透明分层 */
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
/* 详情页广告紧贴操作区:上下不留空白 */
.actions:has(+ .ad-zone.adp-detail) { margin-bottom: 0; }
.visit { padding: 11px 26px; font-size: 15px; }
.like.liked {
  color: #e0245e; border-color: rgba(224, 36, 94, 0.4);
  background: rgba(224, 36, 94, 0.08);
}

.related h2 { font-size: 17px; margin: 0 0 14px; }

@media (max-width: 640px) {
  .hero { flex-direction: column; text-align: center; }
  .meta { justify-content: center; }
  .actions { justify-content: center; }
}
</style>
