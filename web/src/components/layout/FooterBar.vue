<script setup>
// 页脚 + 首页页脚广告位
import { store, navigate } from '../../store.js';
import AdZone from '../ads/AdZone.vue';

defineProps({ showAd: { type: Boolean, default: false } });
</script>

<template>
  <AdZone v-if="showAd" position="footer" />
  <footer class="foot">
    NavHub<span v-if="!store.loading && store.visibleSites.length"> · {{ store.visibleSites.length }} 个网站 · {{ store.categories.length }} 个分类</span>
    <span class="sep">·</span>
    <a class="admin-link" href="/settings" @click.prevent="navigate('/settings')">管理</a>
  </footer>
</template>

<style scoped>
.foot {
  margin-top: auto;
  text-align: center; color: var(--text-soft); font-size: 12.5px;
  padding: 26px 0 30px;
}
.foot .sep { margin: 0 6px; }
.admin-link { color: var(--text-soft); transition: color 0.2s; }
.admin-link:hover { color: var(--accent); }

@media (max-width: 640px) {
  .foot { padding: 18px 0 24px; font-size: 11.5px; }
}
</style>
