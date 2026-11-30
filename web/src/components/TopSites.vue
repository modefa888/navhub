<script setup>
import { store } from '../store.js';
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
</style>
