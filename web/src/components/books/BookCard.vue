<script setup>
import { ref, computed, watch } from 'vue';
import { navigate } from '../../store.js';

// 图书卡片:首页图书区块与详情页「相关推荐」共用
const props = defineProps({ book: { type: Object, required: true } });
const badCover = ref(false);

const cover = computed(() => (Array.isArray(props.book.covers) && props.book.covers[0]) || props.book.cover || '');
const cat = computed(() => props.book.subcategory || props.book.category || '图书');
watch(cover, () => { badCover.value = false; });

function go() {
  navigate(`/book/${props.book._id}`);
}
</script>

<template>
  <article class="book-card" :title="book.name" @click="go">
    <div class="cover" :class="{ 'cover-empty': !cover || badCover }">
      <img v-if="cover && !badCover" :src="cover" :alt="`${book.name} 封面`"
        loading="lazy" draggable="false" @error="badCover = true" />
      <span v-else>📚</span>
    </div>

    <div class="body">
      <div class="name-row">
        <b>{{ book.name }}</b>
      </div>
      <p class="desc">{{ book.description || '暂无摘要' }}</p>
      <div class="sub">
        <span class="cat-tag">{{ cat }}</span>
        <span v-if="book.author">{{ book.author }}</span>
        <span v-if="book.publisher">{{ book.publisher }}</span>
        <span v-if="book.publishDate">{{ book.publishDate }}</span>
        <span v-if="book.views">👁 {{ book.views }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.book-card {
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.book-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); border-color: var(--accent-soft); }
.cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: var(--bg-soft);
}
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
</style>
