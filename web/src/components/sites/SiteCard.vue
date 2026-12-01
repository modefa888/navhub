<script setup>
import { computed, ref, watch } from 'vue';
import { store, navigate, toggleFav, isFav } from '../../store.js';

const props = defineProps({
  site: { type: Object, required: true },
  canDrag: { type: Boolean, default: false }, // 收藏区等本地排序场景:所有用户可拖
});
const emit = defineEmits(['drop-on']);

const hostname = computed(() => {
  try { return new URL(props.site.url).origin; } catch { return ''; }
});
const iconSrc = computed(() => props.site.icon || `${hostname.value}/favicon.ico`);
const fallbackChar = computed(() => (props.site.name || '?').trim().charAt(0).toUpperCase());
const isDragging = ref(false);
// 热度角标:浏览×1 + 跳转访问×2 + 点赞×5
const heat = computed(() => (props.site.views || 0) + (props.site.clicks || 0) * 2 + (props.site.likes || 0) * 5);

// 我的收藏(浏览器本地)
const fav = computed(() => isFav(props.site._id));
function toggleFavState() {
  toggleFav(props.site._id);
}

// 图标加载状态:加载中/失败时显示首字符,成功后只显示图标
const iconOk = ref(null);
watch(iconSrc, () => (iconOk.value = null));

// 点击卡片进入站内详情页,访问目标网站在详情页进行
// 本地收藏(local: 前缀)在站内没有详情,直接新标签打开
function goDetail() {
  if (props.site._local || String(props.site._id).startsWith('local:')) {
    window.open(props.site.url, '_blank', 'noopener');
    return;
  }
  navigate(`/site/${props.site._id}`);
}

// 管理员:拖拽排序(把站点 id 写入 dataTransfer)
function onDragStart(e) {
  e.dataTransfer.setData('text/site-id', props.site._id);
  e.dataTransfer.effectAllowed = 'move';
}
</script>

<template>
  <a
    class="card" :class="{ dragging: isDragging }"
    :href="site.url" target="_blank" rel="noopener"
    :draggable="canDrag || store.isAdmin"
    @click.prevent="goDetail"
    @dragstart="isDragging = true; onDragStart($event)"
    @dragend="isDragging = false"
    @dragover.prevent.stop
    @drop.stop.prevent="emit('drop-on', $event, site)"
  >
    <span class="thumb">
      <img
        v-if="hostname"
        :src="iconSrc" alt="" loading="lazy"
        @load="iconOk = true"
        @error="iconOk = false"
      />
      <span v-if="!hostname || iconOk !== true" class="fallback">{{ fallbackChar }}</span>
    </span>
    <span class="info">
      <span class="name">
        <span class="nm">{{ site.name }}</span>
        <span v-if="heat" class="clicks" title="热度 = 访问×2 + 点赞×5">🔥 {{ heat }}</span>
      </span>
      <span class="desc">{{ site.description || hostname }}</span>
    </span>
    <button
      class="fav" :class="{ on: fav }"
      :title="fav ? '取消收藏' : '收藏'"
      @click.stop.prevent="toggleFavState"
    >{{ fav ? '★' : '☆' }}</button>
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
/* 标题固定单行:超长省略号,避免撑高卡片;热度角标保持完整 */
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
/* 收藏星标:悬停卡片时出现,已收藏则常亮 */
.fav {
  position: absolute; top: 6px; right: 8px;
  display: none;
  border: none; background: transparent; cursor: pointer;
  font-size: 17px; line-height: 1; padding: 3px 5px; border-radius: 6px;
  color: var(--text-soft); transition: transform 0.15s, color 0.15s;
}
.card:hover .fav { display: block; }
.fav:hover { background: var(--accent-soft); transform: scale(1.15); color: var(--text); }
.fav.on {
  display: block;
  color: #f59e0b;
  text-shadow: 0 1px 4px rgba(245, 158, 11, 0.35);
}

/* 手机:两列卡片,收紧内边距与字号 */
@media (max-width: 640px) {
  .card { padding: 9px 10px; gap: 8px; border-radius: 12px; }
  .thumb { width: 34px; height: 34px; border-radius: 9px; }
  .thumb img { width: 20px; height: 20px; }
  .fallback { font-size: 14px; }
  .name { font-size: 13px; gap: 4px; }
  .clicks { font-size: 10px; padding: 1px 5px; border-radius: 6px; }
  .desc { font-size: 11px; }
}
</style>
