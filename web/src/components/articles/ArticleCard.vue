<script setup>
import { ref, computed, watch } from 'vue';
import { navigate } from '../../store.js';

// 文章卡片:首页文章区块与详情页「相关推荐」共用
const props = defineProps({ article: { type: Object, required: true } });
const badCover = ref(false);

const cover = computed(() => props.article.cover || '');
const cat = computed(() => props.article.subcategory || props.article.category || '文章');
watch(cover, () => { badCover.value = false; });

function go() {
  navigate(`/article/${props.article._id}`);
}
</script>

<template>
  <article class="article-card" :title="article.name" @click="go">
    <div class="cover" :class="{ 'cover-empty': !cover || badCover }">
      <img v-if="cover && !badCover" :src="cover" :alt="`${article.name} 封面`"
        loading="lazy" draggable="false" @error="badCover = true" />
      <span v-else>📰</span>
    </div>

    <div class="body">
      <div class="name-row">
        <b>{{ article.name }}</b>
      </div>
      <p class="desc">{{ article.description || '暂无摘要' }}</p>
      <div class="sub">
        <span class="cat-tag">{{ cat }}</span>
        <span v-if="article.author">{{ article.author }}</span>
        <span v-if="article.publishDate">{{ article.publishDate }}</span>
        <span v-if="article.views">👁 {{ article.views }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.article-card {
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.article-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); border-color: var(--accent-soft); }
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
