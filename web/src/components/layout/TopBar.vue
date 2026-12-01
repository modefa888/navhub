<script setup>
// 顶部栏:Logo + 全局搜索 + 主题切换;高度变化通知外层,供移动端 chips 吸顶定位
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { store, toggleTheme } from '../../store.js';
import SearchBar from '../common/SearchBar.vue';

const emit = defineEmits(['brand', 'height']);
const root = ref(null);
let observer = null;

function reportHeight() {
  if (root.value) emit('height', root.value.offsetHeight);
}

onMounted(() => {
  reportHeight();
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    observer = new ResizeObserver(reportHeight);
    observer.observe(root.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <header ref="root" class="topbar">
    <div class="brand" @click="emit('brand')">
      <span class="logo">N</span>
      <span class="title">NavHub</span>
    </div>
    <SearchBar class="searchbar" />
    <div class="tools">
      <button
        class="btn icon"
        :title="store.theme === 'dark' ? '切换亮色' : '切换暗色'"
        @click="toggleTheme"
      >
        {{ store.theme === 'dark' ? '☀️' : '🌙' }}
      </button>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: sticky; top: 0; z-index: 50;
  display: flex; align-items: center; gap: 18px;
  padding: 12px 22px;
  background: var(--panel); backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.brand { display: flex; align-items: center; gap: 10px; cursor: pointer; flex: none; }
.logo {
  width: 34px; height: 34px; border-radius: 10px;
  background: linear-gradient(135deg, var(--accent), var(--accent-2));
  color: #fff; font-weight: 800; font-size: 18px;
  display: flex; align-items: center; justify-content: center;
}
.title { font-weight: 800; font-size: 18px; letter-spacing: 0.5px; }
.searchbar { flex: 1; }
.tools { display: flex; gap: 8px; flex: none; }

@media (max-width: 880px) {
  .topbar { flex-wrap: wrap; gap: 10px; }
  .searchbar { order: 3; flex-basis: 100%; }
}
@media (max-width: 640px) {
  .topbar { padding: 10px 12px; gap: 8px; }
  .logo { width: 30px; height: 30px; border-radius: 9px; font-size: 16px; }
  .title { font-size: 16px; }
}
</style>
