<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../../api.js';
import { useAdClose } from '../../composables/useAdClose.js';
import { CATEGORY_TYPES } from '../../utils/categoryRoute.js';

// 模拟卡片广告:按 kind 伪装成对应模块的真实卡片,混入该分类网格中。
// 统一实现 site / app / media / article / book 五种外观,原有的四个分文件组件已合并至此。
const props = defineProps({
  ad: { type: Object, required: true },
  override: { type: Boolean, default: false }, // 后台实时预览
  kind: {
    type: String,
    default: 'site',
    validator: (v) => CATEGORY_TYPES.includes(v),
  },
});

const { isClosed, closeAd } = useAdClose(computed(() => (props.override ? [props.ad] : null)));

// 图片卡片广告:先预加载成功再渲染整张卡片,避免刷新时先露出空卡壳和「广告」角标
// 没有图片地址的纯文字卡片不受影响,直接显示
const imageReady = ref(false);
watch(
  () => props.ad.imageUrl,
  (url) => {
    imageReady.value = false;
    if (!url) { imageReady.value = true; return; }
    const probe = new Image();
    probe.onload = () => { if (props.ad.imageUrl === url) imageReady.value = true; };
    probe.onerror = () => { if (props.ad.imageUrl === url) imageReady.value = false; };
    probe.src = url;
  },
  { immediate: true }
);

const visible = computed(() => !isClosed(props.ad) && imageReady.value);
const fallbackChar = computed(() => (props.ad.title || props.ad.name || '广').trim().charAt(0).toUpperCase());

// 三种"封面 + 正文"外观(影视/文章/图书)共用一套模板,差异由配置驱动。
const POSTER_KINDS = {
  media: { emoji: '🎬', defaultCat: '', hasRating: true, hasType: true },
  article: { emoji: '📰', defaultCat: '文章', hasRating: false, hasType: false },
  book: { emoji: '📚', defaultCat: '图书', hasRating: false, hasType: false },
  photo: { emoji: '📷', defaultCat: '写真', hasRating: false, hasType: false },
};
const isPoster = computed(() => props.kind in POSTER_KINDS);
const poster = computed(() => POSTER_KINDS[props.kind] || POSTER_KINDS.article);

// 保留原来的伪装 class,避免依赖这些类名的外部样式/选择器失效。
const rootClass = computed(() => {
  switch (props.kind) {
    case 'app': return ['app-card', 'ad-app-card', 'ad-kind-app'];
    case 'media': return ['media-card', 'ad-media-card', 'ad-kind-poster', 'ad-kind-media'];
    case 'article': return ['article-card', 'ad-article-card', 'ad-kind-poster', 'ad-kind-article'];
    case 'book': return ['book-card', 'ad-book-card', 'ad-kind-poster', 'ad-kind-book'];
    case 'photo': return ['photo-card', 'ad-photo-card', 'ad-kind-poster', 'ad-kind-photo'];
    default: return ['card', 'ad-card', 'ad-kind-site'];
  }
});

function onCardClick(e) {
  if (props.override) return e.preventDefault();
  api.adClick(props.ad._id).catch(() => {});
  if (!props.ad.linkUrl) e.preventDefault();
}
</script>

<template>
  <a
    v-if="visible"
    class="ad-card-root"
    :class="[
      ...rootClass,
      { 'with-close': ad.closable, 'image-only': kind === 'site' && ad.imageOnly },
    ]"
    :href="ad.linkUrl || null"
    :target="ad.linkUrl ? '_blank' : null"
    rel="noopener sponsored"
    :title="ad.title || ad.name"
    @click="onCardClick"
  >
    <!-- 网站:横向小卡片 -->
    <template v-if="kind === 'site'">
      <template v-if="ad.imageOnly">
        <img v-if="ad.imageUrl && imageReady" class="cover" :src="ad.imageUrl" alt="" loading="lazy" @error="imageReady = false" />
        <span v-else class="image-fallback">广告</span>
      </template>
      <template v-else>
        <span class="thumb">
          <img v-if="ad.imageUrl && imageReady" :src="ad.imageUrl" alt="" loading="lazy" @error="imageReady = false" />
          <span v-else class="fallback">{{ fallbackChar }}</span>
        </span>
        <span class="info">
          <span class="name">
            <span class="nm">{{ ad.title || ad.name }}</span>
            <span v-if="ad.heat" class="clicks" title="热度">🔥 {{ ad.heat }}</span>
          </span>
          <span class="desc">{{ ad.description || '广告' }}</span>
        </span>
      </template>
    </template>

    <!-- APP:16:9 封面 + 图标 + 元信息 -->
    <template v-else-if="kind === 'app'">
      <div class="cover">
        <img v-if="ad.imageUrl && imageReady" :src="ad.imageUrl" alt="" loading="lazy" @error="imageReady = false" />
        <div v-else class="cover-empty"><span>📢</span></div>
      </div>
      <div class="body">
        <span class="icon">
          <img v-if="ad.imageUrl && imageReady" :src="ad.imageUrl" alt="" loading="lazy" referrerpolicy="no-referrer" @error="imageReady = false" />
          <span v-else class="fb">{{ fallbackChar }}</span>
        </span>
        <div class="meta">
          <div class="name-row">
            <b>{{ ad.title || ad.name }}</b>
            <span class="plat">推广</span>
          </div>
          <p class="desc">{{ ad.description || '广告' }}</p>
          <div class="sub">
            <span v-if="ad.appCategory" class="cat-tag">{{ ad.appCategory }}</span>
            <span v-if="ad.heat" class="heat">🔥 {{ ad.heat }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- 影视 / 文章 / 图书:封面 + 正文 -->
    <template v-else-if="isPoster">
      <div class="cover" :class="{ 'cover-empty': !ad.imageUrl || !imageReady }">
        <img v-if="ad.imageUrl && imageReady" :src="ad.imageUrl" alt="" loading="lazy" @error="imageReady = false" />
        <span v-else>{{ poster.emoji }}</span>
        <span v-if="poster.hasRating && ad.rating" class="rating">⭐ {{ ad.rating }}</span>
      </div>
      <div class="body">
        <div class="name-row">
          <b>{{ ad.title || ad.name }}</b>
          <span v-if="poster.hasType" class="type">推广</span>
        </div>
        <p class="desc">{{ ad.description || '广告' }}</p>
        <div class="sub">
          <span v-if="poster.defaultCat" class="cat-tag">{{ ad.appCategory || poster.defaultCat }}</span>
          <span v-else-if="ad.appCategory" class="cat-tag">{{ ad.appCategory }}</span>
          <span v-if="ad.heat">🔥 {{ ad.heat }}</span>
        </div>
      </div>
    </template>

    <span class="ad-mini-tag">广告</span>
    <button
      v-if="ad.closable"
      type="button"
      class="ad-card-close"
      title="关闭广告"
      aria-label="关闭广告"
      @click.prevent.stop="closeAd(ad)"
    >×</button>
  </a>
</template>

<style scoped>
.ad-card-root {
  position: relative;
  text-decoration: none;
  color: var(--text);
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.ad-card-root:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-hover);
  border-color: var(--accent-soft);
}

/* 网站外观:横向一行 */
.ad-kind-site { display: flex; align-items: center; gap: 12px; padding: 13px 14px; }
.ad-kind-site .thumb {
  position: relative; flex: none;
  width: 42px; height: 42px; border-radius: 11px;
  background: var(--accent-soft);
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.ad-kind-site .thumb img { width: 26px; height: 26px; object-fit: contain; }
.ad-kind-site .fallback {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 17px; color: var(--accent);
}
.ad-kind-site .info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.ad-kind-site .name { font-size: 14.5px; font-weight: 600; display: flex; align-items: center; gap: 6px; min-width: 0; }
.ad-kind-site .nm { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ad-kind-site .clicks {
  flex: none;
  font-size: 11px; font-weight: 500; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 8px; padding: 1px 7px;
}
.ad-kind-site .desc {
  font-size: 12.5px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* 纯图片卡片:图片铺满整个格子,高度与普通网站卡片一致 */
.ad-kind-site.image-only { padding: 0; overflow: hidden; }
.ad-kind-site.image-only .cover { display: block; width: 100%; height: 68px; object-fit: cover; }
.ad-kind-site.image-only .image-fallback {
  display: flex; align-items: center; justify-content: center;
  width: 100%; height: 68px;
  background: var(--accent-soft); color: var(--accent); font-weight: 600;
}

/* APP 外观:纵向封面卡片 */
.ad-kind-app { display: flex; flex-direction: column; overflow: hidden; }
.ad-kind-app .cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden;
  background: var(--bg-soft); display: flex; align-items: center; justify-content: center;
}
.ad-kind-app .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ad-kind-app .cover-empty { color: var(--text-soft); font-size: 26px; }
.ad-kind-app .body { display: flex; gap: 10px; padding: 11px 12px 13px; }
.ad-kind-app .icon {
  flex: none; width: 38px; height: 38px; border-radius: 10px; overflow: hidden;
  background: var(--accent-soft); display: flex; align-items: center; justify-content: center;
}
.ad-kind-app .icon img { width: 24px; height: 24px; object-fit: contain; }
.ad-kind-app .icon .fb { font-size: 15px; font-weight: 700; color: var(--accent); }
.ad-kind-app .meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.ad-kind-app .name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ad-kind-app .name-row b {
  min-width: 0; font-size: 14.5px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ad-kind-app .plat {
  flex: none; font-size: 10.5px; color: var(--accent);
  background: var(--accent-soft); border-radius: 6px; padding: 2px 5px;
}
.ad-kind-app .desc {
  margin: 0; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden;
}
/* 与 APP 卡片一致:分类名+热度同时出现时允许折行,长分类名省略 */
.ad-kind-app .sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.ad-kind-app .cat-tag {
  max-width: 100%; font-size: 10.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 6px; padding: 2px 6px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ad-kind-app .heat { flex: none; }

/* 影视 / 文章 / 图书外观:纵向封面卡片 */
.ad-kind-poster { display: flex; flex-direction: column; overflow: hidden; }
.ad-kind-poster .cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--bg-soft);
}
.ad-kind-poster .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ad-kind-poster .cover-empty {
  display: flex; align-items: center; justify-content: center;
  font-size: 28px; color: var(--text-soft); background: var(--accent-soft);
}
.ad-kind-poster .rating {
  position: absolute; right: 8px; top: 8px; font-size: 11.5px; line-height: 1;
  padding: 4px 7px; border-radius: 999px; color: #fff; background: rgba(2, 6, 23, 0.6); backdrop-filter: blur(4px);
}
.ad-kind-poster .body { padding: 11px 12px 13px; min-width: 0; }
.ad-kind-poster .name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.ad-kind-poster .name-row b { min-width: 0; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ad-kind-poster .type { flex: none; font-size: 10.5px; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 2px 5px; }
.ad-kind-poster .desc {
  margin: 5px 0 7px; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.ad-kind-poster .sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.ad-kind-poster .cat-tag { font-size: 10.5px; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 2px 6px; }

/* 广告标识与关闭按钮(所有外观共用) */
.ad-mini-tag {
  position: absolute; right: 9px; bottom: 4px; z-index: 1;
  font-size: 10px; line-height: 1; color: var(--text-soft); opacity: 0.7;
  pointer-events: none;
}
.ad-card-close {
  position: absolute; top: 5px; right: 7px; z-index: 2;
  width: 18px; height: 18px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); border-radius: 50%;
  background: var(--card); color: var(--text-soft);
  font-size: 13px; line-height: 1; cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s, color 0.15s, border-color 0.15s;
}
.ad-card-root:hover .ad-card-close, .ad-card-close:focus-visible { opacity: 1; }
.ad-card-close:hover { color: var(--text); border-color: var(--accent); }
/* 触屏没有 hover:常显,否则用户找不到关闭入口 */
@media (hover: none) {
  .ad-card-close { opacity: 1; }
}
</style>
