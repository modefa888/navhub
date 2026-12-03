<script setup>
// 移动端分类 chips:点击后由外层锁定高亮并平滑滚动到对应区块
import { store, homeSections } from '../../store.js';

defineProps({ activeId: { type: String, default: '' } });
const emit = defineEmits(['jump']);

function sectionKey(s) {
  return s.type === 'cat' ? s.cat._id : `${s.type}:${s.name}`;
}
function sectionIcon(s) {
  if (s.type === 'cat') return `${s.cat.icon} `;
  return `${s.meta?.emoji || (s.type === 'mediacat' ? '🎬' : s.type === 'articlecat' ? '📰' : s.type === 'bookcat' ? '📚' : s.type === 'photocat' ? '📷' : '📱')} `;
}
</script>

<template>
  <div class="chips">
    <button
      class="chip"
      :class="{ active: activeId === 'favorites' }"
      title="我的收藏"
      @click="emit('jump', 'favorites')"
    >🌟 我的收藏</button>
    <button
      v-for="s in homeSections" :key="s.key" class="chip"
      :class="{ active: activeId === sectionKey(s) }"
      @click="emit('jump', sectionKey(s))"
    >
      <img
        v-if="s.type === 'cat' && s.cat.image" :src="s.cat.image" alt=""
        class="chip-ic" referrerpolicy="no-referrer"
      />
      <template v-else-if="s.type !== 'cat' && s.meta.icon">
        <img :src="s.meta.icon" alt="" class="chip-ic" referrerpolicy="no-referrer" />
      </template>
      <template v-else>{{ sectionIcon(s) }}</template>
      {{ s.type === 'cat' ? s.cat.name : s.name }}
    </button>
  </div>
</template>

<style scoped>
.chips { display: none; }

@media (max-width: 880px) {
  .chips {
    display: flex; gap: 8px; overflow-x: auto; padding: 10px 14px;
    position: sticky; top: var(--topbar-h, 58px); z-index: 40;
    background: var(--panel); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
  }
  .chip {
    flex: none; border: 1px solid var(--border); background: var(--panel-solid);
    border-radius: 999px; padding: 6px 13px; font-size: 13px; color: var(--text); cursor: pointer;
  }
  .chip-ic { width: 14px; height: 14px; object-fit: contain; vertical-align: -2px; margin-right: 4px; }
  .chip.active { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
}
@media (max-width: 640px) {
  .chips {
    padding: 8px 12px; gap: 6px;
    scrollbar-width: none;
  }
  .chips::-webkit-scrollbar { display: none; }
  .chip { padding: 5px 11px; font-size: 12.5px; }
}
</style>
