<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../../api.js';
import { useAdClose } from '../../composables/useAdClose.js';

// 文章模拟卡片广告:外观与 ArticleCard 一致,混入文章分类网格中
const props = defineProps({
  ad: { type: Object, required: true },
  override: { type: Boolean, default: false }, // 后台实时预览
});

const { isClosed, closeAd } = useAdClose(computed(() => (props.override ? [props.ad] : null)));
const visible = computed(() => !isClosed(props.ad));

const imageOk = ref(!!props.ad.imageUrl);
watch(() => props.ad.imageUrl, (v) => { imageOk.value = !!v; });

function onCardClick(e) {
  if (props.override) return e.preventDefault();
  api.adClick(props.ad._id).catch(() => {});
  if (!props.ad.linkUrl) e.preventDefault();
}
</script>

<template>
  <a
    v-if="visible"
    class="article-card ad-article-card" :class="{ 'with-close': ad.closable }"
    :href="ad.linkUrl || null"
    :target="ad.linkUrl ? '_blank' : null"
    rel="noopener sponsored"
    :title="ad.title || ad.name"
    @click="onCardClick"
  >
    <div class="cover" :class="{ 'cover-empty': !ad.imageUrl || !imageOk }">
      <img v-if="ad.imageUrl && imageOk" :src="ad.imageUrl" alt="" loading="lazy" @error="imageOk = false" />
      <span v-else>📰</span>
    </div>

    <div class="body">
      <div class="name-row">
        <b>{{ ad.title || ad.name }}</b>
      </div>
      <p class="desc">{{ ad.description || '广告' }}</p>
      <div class="sub">
        <span class="cat-tag">{{ ad.appCategory || '文章' }}</span>
        <span v-if="ad.heat">🔥 {{ ad.heat }}</span>
      </div>
    </div>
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
.article-card {
  position: relative;
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  text-decoration: none; color: var(--text);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.article-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); border-color: var(--accent-soft); }
.cover { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--bg-soft); }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-empty { display: flex; align-items: center; justify-content: center; font-size: 28px; color: var(--text-soft); background: var(--accent-soft); }
.body { padding: 11px 12px 13px; min-width: 0; }
.name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name-row b { min-width: 0; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.desc {
  margin: 5px 0 7px; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.cat-tag { font-size: 10.5px; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 2px 6px; }
.ad-mini-tag {
  position: absolute; right: 9px; bottom: 4px; z-index: 1;
  font-size: 10px; line-height: 1; color: var(--text-soft); opacity: 0.7; pointer-events: none;
}
.ad-card-close {
  position: absolute; top: 5px; right: 7px; z-index: 2;
  width: 18px; height: 18px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); border-radius: 50%;
  background: var(--card); color: var(--text-soft);
  font-size: 13px; line-height: 1; cursor: pointer;
  opacity: 0; transition: opacity 0.15s, color 0.15s, border-color 0.15s;
}
.ad-article-card:hover .ad-card-close, .ad-card-close:focus-visible { opacity: 1; }
.ad-card-close:hover { color: var(--text); border-color: var(--accent); }
@media (hover: none) { .ad-card-close { opacity: 1; } }
</style>
