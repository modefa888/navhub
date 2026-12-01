<script setup>
import { store } from '../../store.js';
import SiteCard from './SiteCard.vue';
</script>

<template>
  <section v-if="!store.keyword && store.topSites.length" class="section">
    <header class="head">
      <span class="ic">🔥</span>
      <h2>热门访问</h2>
      <span class="desc">按点击量自动生成</span>
    </header>
    <div class="grid">
      <SiteCard v-for="s in store.topSites" :key="s._id" :site="s" />
    </div>
  </section>
</template>

<style scoped>
.section { margin-bottom: 34px; }
.head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 14px; }
.ic { font-size: 20px; }
h2 { margin: 0; font-size: 18px; }
.desc { font-size: 13px; color: var(--text-soft); }

@media (max-width: 640px) {
  .head { gap: 8px; margin-bottom: 10px; align-items: center; }
  .ic { font-size: 17px; }
  h2 { font-size: 16px; white-space: nowrap; }
  .desc {
    font-size: 11.5px; min-width: 0;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
}
</style>
