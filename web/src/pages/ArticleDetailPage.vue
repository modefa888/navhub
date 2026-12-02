<script setup>
import ContentDetailPage from './ContentDetailPage.vue';

defineProps({ article: { type: Object, required: true } });
</script>

<template>
  <ContentDetailPage kind="article" :item="article" />
</template>
