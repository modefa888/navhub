<script setup>
import { ref, computed, watch } from 'vue';
import { navigate } from '../../store.js';

// 写真卡片:首页写真区块与详情页「相关推荐」共用
const props = defineProps({ photo: { type: Object, required: true } });
const badCover = ref(false);

const cover = computed(() => (Array.isArray(props.photo.images) && props.photo.images[0])
  || (Array.isArray(props.photo.covers) && props.photo.covers[0]) || props.photo.cover || '');
const cat = computed(() => props.photo.subcategory || props.photo.category || '写真');
const count = computed(() => (props.photo.images || []).length);
watch(cover, () => { badCover.value = false; });

function go() {
  navigate(`/photo/${props.photo._id}`);
}
</script>

<template>
  <article class="photo-card" :title="photo.name" @click="go">
    <div class="cover" :class="{ 'cover-empty': !cover || badCover }">
      <img v-if="cover && !badCover" :src="cover" :alt="`${photo.name} 封面`"
        loading="lazy" draggable="false" @error="badCover = true" />
      <span v-else>📷</span>
      <i v-if="count" class="count">{{ count }} 张</i>
    </div>

    <div class="body">
      <div class="name-row">
        <b>{{ photo.name }}</b>
      </div>
      <p class="desc">{{ photo.description || '暂无简介' }}</p>
      <div class="sub">
        <span class="cat-tag">{{ cat }}</span>
        <span v-if="photo.location">📍 {{ photo.location }}</span>
        <span v-if="photo.author">{{ photo.author }}</span>
        <span v-if="photo.views">👁 {{ photo.views }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.photo-card {
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.photo-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); border-color: var(--accent-soft); }
.cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--bg-soft);
}
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-empty { display: flex; align-items: center; justify-content: center; font-size: 28px; color: var(--text-soft); background: var(--accent-soft); }
.count {
  position: absolute; right: 8px; bottom: 8px; font-style: normal; font-size: 10.5px;
  padding: 2px 7px; border-radius: 999px; color: #fff; background: rgba(0, 0, 0, 0.55);
}
.body { padding: 11px 12px 13px; min-width: 0; }
.name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name-row b { min-width: 0; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.desc {
  margin: 5px 0 7px; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.cat-tag { font-size: 10.5px; color: var(--accent); background: var(--accent-soft); border-radius: 6px; padding: 2px 6px; }
</style>
