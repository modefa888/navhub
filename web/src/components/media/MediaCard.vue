<script setup>
import { ref, computed, watch } from 'vue';
import { navigate } from '../../store.js';

// 影视卡片:首页影视区块与详情页「同类推荐」共用
const props = defineProps({ media: { type: Object, required: true } });
const badCover = ref(false);

const cover = computed(() => props.media.backdrop || props.media.poster || '');
const isPoster = computed(() => !props.media.backdrop && Boolean(props.media.poster));
const cat = computed(() => props.media.subcategory || props.media.category || '影视分享');
watch(cover, () => { badCover.value = false; });

function go() {
  navigate(`/media/${props.media._id}`);
}
</script>

<template>
  <article class="media-card" :title="media.name" @click="go">
    <div class="cover" :class="{ poster: isPoster, 'cover-empty': !cover || badCover }">
      <img v-if="cover && !badCover" :src="cover" :alt="`${media.name} 海报`"
        loading="lazy" draggable="false" @error="badCover = true" />
      <span v-else>🎬</span>
      <span v-if="media.rating" class="rating">⭐ {{ media.rating }}</span>
      <span v-if="media.status" class="status">{{ media.status }}</span>
    </div>

    <div class="body">
      <div class="name-row">
        <b>{{ media.name }}</b>
        <span class="type">{{ media.type || '影视' }}</span>
      </div>
      <p class="desc">{{ media.description || '暂无简介' }}</p>
      <div class="sub">
        <span class="cat-tag">{{ cat }}</span>
        <span v-if="media.year">{{ media.year }}</span>
        <span v-if="media.region">{{ media.region }}</span>
        <span v-if="media.clicks">▶ {{ media.clicks }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.media-card {
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.media-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); border-color: var(--accent-soft); }
.cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--bg-soft);
}
.cover.poster { background: var(--accent-soft); }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover.poster img { object-fit: contain; padding: 8px 0; }
.cover-empty { display: flex; align-items: center; justify-content: center; font-size: 28px; color: var(--text-soft); }
.rating {
  position: absolute; right: 8px; top: 8px; font-size: 11.5px; line-height: 1;
  padding: 4px 7px; border-radius: 999px; color: #fff; background: rgba(2, 6, 23, 0.6); backdrop-filter: blur(4px);
}
.status {
  position: absolute; left: 8px; bottom: 8px; font-size: 11px; line-height: 1;
  padding: 4px 7px; border-radius: 999px; color: #fff; background: rgba(2, 6, 23, 0.55); backdrop-filter: blur(4px);
}
.body { padding: 11px 12px 13px; min-width: 0; }
.name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name-row b { min-width: 0; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.type {
  flex: none; font-size: 10.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 6px; padding: 2px 5px;
}
.desc {
  margin: 5px 0 7px; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.cat-tag { font-size: 10.5px; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 2px 6px; }
</style>
