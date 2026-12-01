<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../../api.js';
import { useAdClose } from '../../composables/useAdClose.js';

// 模拟卡片广告:外观与 SiteCard 一致,混入分类网站网格中
const props = defineProps({
  ad: { type: Object, required: true },
  override: { type: Boolean, default: false }, // 后台实时预览
});

const { isClosed, closeAd } = useAdClose(computed(() => props.override ? [props.ad] : null));
const visible = computed(() => !isClosed(props.ad));

const imageOk = ref(!!props.ad.imageUrl);
watch(() => props.ad.imageUrl, (v) => { imageOk.value = !!v; });
const fallbackChar = computed(() => (props.ad.title || props.ad.name || '广').trim().charAt(0).toUpperCase());

function onCardClick(e) {
  if (props.override) return e.preventDefault();
  api.adClick(props.ad._id).catch(() => {});
  if (!props.ad.linkUrl) e.preventDefault();
}
</script>

<template>
  <a
    v-if="visible"
    class="card ad-card" :class="{ 'with-close': ad.closable, 'image-only': ad.imageOnly }"
    :href="ad.linkUrl || null"
    :target="ad.linkUrl ? '_blank' : null"
    rel="noopener sponsored"
    :title="ad.title || ad.name"
    @click="onCardClick"
  >
    <template v-if="ad.imageOnly">
      <img v-if="ad.imageUrl && imageOk" class="cover" :src="ad.imageUrl" alt="" loading="lazy" @error="imageOk = false" />
      <span v-else class="image-fallback">广告</span>
    </template>
    <template v-else>
      <span class="thumb">
        <img v-if="ad.imageUrl && imageOk" :src="ad.imageUrl" alt="" loading="lazy" @error="imageOk = false" />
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
.card {
  position: relative;
  display: flex; align-items: center; gap: 12px;
  padding: 13px 14px; border-radius: 14px;
  background: var(--card); border: 1px solid var(--border);
  backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-hover);
  border-color: var(--accent-soft);
}
.thumb {
  position: relative; flex: none;
  width: 42px; height: 42px; border-radius: 11px;
  background: var(--accent-soft);
  display: flex; align-items: center; justify-content: center; overflow: hidden;
}
.thumb img { width: 26px; height: 26px; object-fit: contain; }
.fallback {
  position: absolute; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 17px; color: var(--accent);
}
.info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.name { font-size: 14.5px; font-weight: 600; display: flex; align-items: center; gap: 6px; min-width: 0; }
.nm { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.clicks {
  flex: none;
  font-size: 11px; font-weight: 500; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 8px; padding: 1px 7px;
}
.desc {
  font-size: 12.5px; color: var(--text-soft);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
/* 纯图片卡片:图片铺满整个格子,高度与普通网站卡片一致 */
.ad-card.image-only { padding: 0; overflow: hidden; }
.ad-card.image-only .cover { display: block; width: 100%; height: 68px; object-fit: cover; }
.ad-card.image-only .image-fallback {
  display: flex; align-items: center; justify-content: center;
  width: 100%; height: 68px;
  background: var(--accent-soft); color: var(--accent); font-weight: 600;
}
/* 右下角小字标识,保持伪装效果但可辨识 */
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
  /* 默认隐藏,鼠标划过卡片或键盘聚焦时才出现 */
  opacity: 0;
  transition: opacity 0.15s, color 0.15s, border-color 0.15s;
}
.ad-card:hover .ad-card-close, .ad-card-close:focus-visible { opacity: 1; }
.ad-card-close:hover { color: var(--text); border-color: var(--accent); }
/* 触屏没有 hover:常显,否则用户找不到关闭入口 */
@media (hover: none) {
  .ad-card-close { opacity: 1; }
}
</style>
