<script setup>
import { computed } from 'vue';
import { store, homeSections, showToast } from '../../store.js';
import { api } from '../../api.js';
import AdZone from '../ads/AdZone.vue';

// 侧栏与首页区块顺序一致:网站分类 + APP 分类 + 影视分类混排
const items = computed(() =>
  homeSections.value.map((s) => {
    if (s.type === 'cat') {
      return {
        key: `cat:${s.cat._id}`, jumpId: s.cat._id, icon: s.cat.icon,
        img: s.cat.image || '', name: s.cat.name, count: s.cat.siteCount || 0,
        cat: s.cat, isApp: false, isMedia: false,
      };
    }
    const isMedia = s.type === 'mediacat';
    const isArticle = s.type === 'articlecat';
    const isBook = s.type === 'bookcat';
    const isPhoto = s.type === 'photocat';
    return {
      key: s.key,
      jumpId: s.key,
      icon: s.meta.emoji || (isMedia ? '🎬' : isArticle ? '📰' : isBook ? '📚' : isPhoto ? '📷' : '📱'),
      img: s.meta.icon || '',
      name: s.name,
      count: isMedia
        ? store.medias.filter((m) => m.category === s.name).length
        : isArticle
          ? store.articles.filter((a) => a.category === s.name).length
          : isBook
            ? store.books.filter((b) => b.category === s.name).length
            : isPhoto
              ? store.photos.filter((p) => p.category === s.name).length
              : store.apps.filter((a) => (a.category || 'APP 推荐') === s.name).length,
      cat: null,
      isApp: !isMedia && !isArticle && !isBook && !isPhoto,
      isMedia,
      isArticle,
      isBook,
      isPhoto,
    };
  })
);

function jump(id) {
  store.activeCategoryId = id;
  const el = document.getElementById(`cat-${id}`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 我的收藏:滚动到收藏区块(空收藏时区块本身有「＋ 添加网站」入口)
function jumpFav() {
  store.activeCategoryId = 'favorites';
  document.getElementById('cat-favorites')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 管理员:拖拽排序分类
let dragId = '';
function onDragStart(e, cat) {
  dragId = cat._id;
  e.dataTransfer.effectAllowed = 'move';
}
function onDrop(e, target) {
  e.preventDefault();
  // 只有网站分类之间可以拖拽换位(APP 分类请在管理面板里混排)
  if (!target.cat || !dragId || dragId === target.cat._id) {
    dragId = '';
    return;
  }
  const list = [...store.categories];
  const from = list.findIndex((c) => c._id === dragId);
  const to = list.findIndex((c) => c._id === target.cat._id);
  if (from < 0 || to < 0) {
    dragId = '';
    return;
  }
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  store.categories = list;
  api.reorderCategories(list.map((c, i) => ({ _id: c._id, order: i })))
    .then(() => showToast('分类顺序已保存'))
    .catch((err) => showToast(err.message));
  dragId = '';
}
</script>

<template>
  <aside class="sidebar">
    <nav class="cats">
      <button
        class="cat" :class="{ active: store.activeCategoryId === 'favorites' }"
        title="我的收藏(浏览器本地)"
        @click="jumpFav"
      >
        <span class="ic">🌟</span>
        <span class="nm">我的收藏</span>
        <span class="cnt" v-if="store.favIds.length">{{ store.favIds.length }}</span>
      </button>
      <button
        v-for="it in items"
        :key="it.key"
        class="cat"
        :class="{ active: store.activeCategoryId === it.jumpId, app: it.isApp, media: it.isMedia }"
        :draggable="store.isAdmin && !it.isApp && !it.isMedia && !it.isArticle && !it.isBook"
        @click="jump(it.jumpId)"
        @dragstart="!it.isApp && !it.isMedia && !it.isArticle && !it.isBook && onDragStart($event, it.cat)"
        @dragover.prevent
        @drop="onDrop($event, it)"
        :title="it.isApp
          ? `${it.name}(APP 分类)· 点击跳到 APP 区块`
          : (it.isMedia
            ? `${it.name}(影视分类)· 点击跳到影视区块`
            : (it.isArticle
              ? `${it.name}(文章分类)· 点击跳到文章区块`
              : (it.isBook
                ? `${it.name}(图书分类)· 点击跳到图书区块`
                : (store.isAdmin ? '点击跳转,拖拽可排序' : (it.cat?.description || '')))))"
      >
        <span class="ic">
          <img v-if="it.img" :src="it.img" alt="" class="ic-img" referrerpolicy="no-referrer" />
          <template v-else>{{ it.icon }}</template>
        </span>
        <span class="nm">{{ it.name }}</span>
        <span class="cnt">{{ it.count }}</span>
      </button>
    </nav>
    <AdZone position="sidebar" />
  </aside>
</template>

<style scoped>
.sidebar {
  position: sticky; top: 86px; align-self: flex-start;
  width: 190px; flex: none; max-height: calc(100vh - 110px); overflow-y: auto;
}
.cats { display: flex; flex-direction: column; gap: 4px; }
.cat {
  /* 统一字重,避免 active 切换时文本宽度变化造成抖动 */
  display: flex; align-items: center; gap: 9px;
  width: 100%; padding: 9px 12px; border: none; border-radius: 11px;
  background: transparent; color: var(--text); font-size: 14px; font-weight: 500; cursor: pointer;
  text-align: left; transition: background 0.15s;
}
.cat:hover { background: var(--accent-soft); }
.cat.active {
  background: var(--accent-soft); color: var(--accent);
}
.ic {
  width: 20px; flex: none; text-align: center;
  display: inline-flex; align-items: center; justify-content: center;
}
.ic-img { width: 16px; height: 16px; border-radius: 4px; object-fit: cover; display: block; }
.nm { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cnt {
  font-size: 11px; color: var(--text-soft);
  background: var(--bg-soft); border-radius: 8px; padding: 1px 7px;
}

@media (max-width: 880px) {
  .sidebar { display: none; }
}
</style>
