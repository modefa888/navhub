<script setup>
import { computed } from 'vue';
import { store } from '../../store.js';
import { api } from '../../api.js';
import AdHtmlBox from './AdHtmlBox.vue';
import { useAdClose } from '../../composables/useAdClose.js';
import { watchAdImages, adImageReady, markAdImage, slotAdVisible } from '../../composables/useSlotAdVisibility.js';

const props = defineProps({
  position: { type: String, required: true }, // banner | inline | sidebar | footer | detail
  afterCat: { type: String, default: '' },    // 仅 inline 用:显示在该分类区块之后
  override: { type: Array, default: null },   // 预览模式:直接传入广告数据,忽略 store 与搜索状态
  keepOnSearch: { type: Boolean, default: false }, // 兼容旧调用(广告位已不再随搜索隐藏)
});

// 当前位置的广告列表;override 优先(管理后台实时预览用)
// inline:显示指定了本分类的广告;未指定分类或分类已被删除的旧数据,回退到第一个分类之后
const list = computed(() => {
  if (props.override) return props.override.filter((a) => a.type !== 'card' && a.type !== 'appcard');
  // 模拟卡片广告由 CategorySection / AppSection 渲染进对应网格,不占用独立广告位
  const ads = store.ads.filter((a) => a.position === props.position && a.type !== 'card' && a.type !== 'appcard');
  if (props.position !== 'inline') return ads;
  const firstCat = store.categories[0]?._id || '';
  return ads.filter((a) => {
    const target = (a.afterCategory && store.categories.some((c) => c._id === a.afterCategory))
      ? a.afterCategory
      : firstCat;
    return target === props.afterCat;
  });
});

// 图片广告先预加载:成功后再渲染整条广告,避免刷新时图片还没回来就先露出「广告」角标和空壳
// 预加载状态与可见性判断由共享模块提供,外层容器(分类页竖幅)据此决定是否预留空列
watchAdImages(() => list.value);
const imageReady = adImageReady;
function onImgLoad(ad) { markAdImage(ad, true); }
function onImgError(ad) { markAdImage(ad, false); }

// 关闭按钮 / 1 小时失效逻辑由共享模块提供
const { isClosed, closeAd } = useAdClose(computed(() => props.override));

// 内容为空(如图片加载失败)时不留空壳
// 全部广告被关闭/内容为空时,整个广告位不渲染,避免留下空白间距
const visibleList = computed(() => list.value.filter((ad) => slotAdVisible(ad, isClosed)));

// 点击计数(fire-and-forget,不阻塞跳转)
function trackClick(ad) {
  api.adClick(ad._id).catch(() => {});
}
// 独立广告位可指定宽高;0 表示按广告位自适应(后台默认会提示卡片尺寸 232×210)
function adSizeStyle(ad) {
  return {
    '--ad-w': ad.width ? `${ad.width}px` : '',
    '--ad-h': ad.height ? `${ad.height}px` : '',
  };
}
</script>

<template>
  <!-- 广告位不再随搜索隐藏:输入关键词筛选站内结果时同样展示广告 -->
  <div v-if="visibleList.length" class="ad-zone" :class="'adp-' + position">
    <template v-for="ad in visibleList" :key="ad._id">
      <div
        class="ad-item-wrap"
        :class="{ 'has-close': ad.closable, 'is-image': ad.type === 'image', sized: ad.width || ad.height }"
        :style="adSizeStyle(ad)"
      >
        <!-- 图片 Banner -->
        <a
          v-if="ad.type === 'image' && ad.imageUrl && imageReady(ad)"
          class="ad-item ad-img" :href="ad.linkUrl || null"
          target="_blank" rel="noopener sponsored" :title="ad.title || ad.name"
          @click="trackClick(ad)"
        >
          <img :src="ad.imageUrl" :alt="ad.title || ad.name" loading="lazy" @load="onImgLoad(ad)" @error="onImgError(ad)" />
          <span class="ad-tag">广告</span>
        </a>

        <!-- 文字/链接卡片 -->
        <a
          v-else-if="ad.type === 'text' && ad.title"
          class="ad-item ad-text" :href="ad.linkUrl || null"
          target="_blank" rel="noopener sponsored" :title="ad.title"
          @click="trackClick(ad)"
        >
          <span class="ad-ico">{{ ad.icon || '📢' }}</span>
          <span class="ad-body">
            <b>{{ ad.title }}</b>
            <i v-if="ad.description">{{ ad.description }}</i>
          </span>
          <span class="ad-go">→</span>
          <span class="ad-tag">广告</span>
        </a>

        <!-- 自定义 HTML/JS 代码 -->
        <div v-else-if="ad.type === 'html'" class="ad-item ad-html-wrap" @click="trackClick(ad)">
          <AdHtmlBox :code="ad.html" />
          <span class="ad-tag">广告</span>
        </div>

        <!-- 可关闭广告:右上角关闭图标 -->
        <button
          v-if="ad.closable"
          type="button"
          class="ad-close"
          title="关闭广告"
          :aria-label="'关闭广告：' + (ad.title || ad.name)"
          @click="closeAd(ad)"
        >×</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ad-zone { display: flex; flex-direction: column; gap: 10px; }
/* 与首页区块节奏保持一致 */
.ad-zone.adp-banner, .ad-zone.adp-inline, .ad-zone.adp-appinline { margin-bottom: 34px; }
.ad-zone.adp-footer { margin: 0 0 16px; }
.ad-zone.adp-sidebar { margin-top: 14px; }
.ad-zone.adp-detail { margin: 10px 0 12px; }

.ad-item { position: relative; display: block; }
/* 自定义尺寸:宽度限制为卡片宽,高度裁切为卡片高,避免图片横幅铺满整列 */
.ad-item-wrap.sized { max-width: var(--ad-w, none); }
.ad-item-wrap.sized .ad-img img {
  height: var(--ad-h, auto); object-fit: cover;
}
.ad-item-wrap.sized .ad-text,
.ad-item-wrap.sized .ad-html-wrap {
  height: var(--ad-h, auto); box-sizing: border-box; overflow: hidden;
}

/* 可关闭广告:右上角关闭图标 */
.ad-item-wrap { position: relative; }
.ad-item-wrap.has-close .ad-text { padding-right: 40px; }
.ad-close {
  position: absolute; top: 7px; right: 7px; z-index: 2;
  width: 22px; height: 22px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); border-radius: 50%;
  background: color-mix(in srgb, var(--panel-solid) 82%, transparent);
  color: var(--text-soft); font-size: 16px; line-height: 1; cursor: pointer;
  /* 默认隐藏,鼠标划过广告或键盘聚焦时才出现 */
  opacity: 0;
  transition: opacity 0.15s, color 0.15s, background 0.15s, border-color 0.15s;
}
.ad-item-wrap:hover .ad-close,
.ad-close:focus-visible { opacity: 1; }
.ad-close:hover { color: var(--text); background: var(--panel-solid); border-color: var(--accent); }
/* 触屏没有 hover:常显,否则用户找不到关闭入口 */
@media (hover: none) {
  .ad-close { opacity: 1; }
}

/* 图片 Banner:宽度撑满,圆角卡片 */
.ad-img img {
  display: block; width: 100%; height: auto;
  border-radius: 14px; border: 1px solid var(--border);
  background: var(--card);
}

/* 文字卡片:横向一行 */
.ad-text {
  display: flex; align-items: center; gap: 12px;
  padding: 13px 16px;
  border: 1px solid var(--border); border-radius: 14px;
  background: var(--card); color: var(--text);
  text-decoration: none; transition: border-color 0.15s, transform 0.15s;
}
.ad-text:hover { border-color: var(--accent); transform: translateY(-1px); }
.ad-ico { font-size: 20px; flex: none; }
.ad-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
/* 标题/描述都是后台自由文本:单行省略,避免撑高卡片或挤歪箭头 */
.ad-body b, .ad-body i { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ad-body b { font-size: 14px; }
.ad-body i { font-style: normal; font-size: 12.5px; color: var(--text-soft); }
.ad-go { flex: none; color: var(--text-soft); font-size: 15px; }

/* html 广告:容器不设框,由广告代码自带样式 */
.ad-html-wrap { min-height: 0; }

/* 「广告」角标:左下角小字,不喧宾夺主 */
.ad-tag {
  position: absolute; left: 8px; bottom: 8px; z-index: 1;
  font-size: 10px; line-height: 1; color: var(--text-soft);
  background: color-mix(in srgb, var(--panel-solid) 78%, transparent);
  border: 1px solid var(--border); border-radius: 5px;
  padding: 3px 5px; pointer-events: none;
}
/* HTML 广告:「广告」角标叠在横幅内部左上角(桌面与手机一致) */
.ad-html-wrap .ad-tag {
  position: absolute; top: 4px; left: 4px;
  right: auto; bottom: auto; margin: 0;
  padding: 2px 6px; border-radius: 999px;
  color: #fff; background: rgba(2, 6, 23, 0.42);
  border-color: transparent; backdrop-filter: blur(4px);
  z-index: 2;
}

/* 侧栏位窄容器里的文字卡片收窄内边距 */
.sidebar .ad-text { padding: 11px 13px; }

/* 手机:图片广告的「广告」角标与关闭按钮叠在图片内部顶角(半透明胶囊),不额外占行也不挡正文 */
@media (max-width: 640px) {
  .ad-zone.adp-banner, .ad-zone.adp-inline, .ad-zone.adp-appinline { margin-bottom: 22px; }
  /* 「广告」角标在左上角,关闭按钮在右上角 */
  .ad-img .ad-tag {
    top: 3px; left: 3px; right: auto; bottom: auto; margin: 0;
    padding: 0 3px; border-radius: 999px;
    font-size: 8px; line-height: 1.6;
    color: #fff; background: rgba(2, 6, 23, 0.42);
    border-color: transparent; backdrop-filter: blur(4px);
  }
  .ad-item-wrap.is-image .ad-close {
    top: 2px; right: 2px; bottom: auto;
    width: 16px; height: 16px; font-size: 11px;
    border-radius: 50%;
    background: rgba(2, 6, 23, 0.42); color: #fff;
    border-color: transparent; opacity: 1;
  }
  .ad-item-wrap.has-close .ad-text { padding-right: 38px; }
  .ad-text { padding: 11px 12px; gap: 9px; }
  .ad-body b { font-size: 13px; }
  .ad-body i { font-size: 11.5px; }

  /* HTML 广告自适应:内部 flex 横幅允许换行,图片/媒体不超出容器 */
  .ad-html-wrap { overflow: hidden; position: relative; }
  /* 「广告」角标叠进横幅内部左上角,不再单独占一行 */
  .ad-html-wrap .ad-tag {
    position: absolute; top: 4px; left: 4px;
    right: auto; bottom: auto; margin: 0;
    padding: 1px 5px; border-radius: 999px; font-size: 9px;
    color: #fff; background: rgba(2, 6, 23, 0.42);
    border-color: transparent; backdrop-filter: blur(4px);
    z-index: 2;
  }
  .ad-html-wrap :deep([style*="display:flex"]) {
    flex-wrap: wrap !important;
    row-gap: 6px;
  }
  .ad-html-wrap :deep([style*="display:flex"] > *) { max-width: 100%; }
  .ad-html-wrap :deep(img),
  .ad-html-wrap :deep(svg),
  .ad-html-wrap :deep(iframe) {
    max-width: 100% !important;
    height: auto;
  }
  .ad-zone.adp-footer { margin-bottom: 6px; }
}
</style>
