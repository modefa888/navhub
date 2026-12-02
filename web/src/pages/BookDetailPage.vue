<script setup>
import ContentDetailPage from './ContentDetailPage.vue';

defineProps({ book: { type: Object, required: true } });
</script>

<template>
  <ContentDetailPage kind="book" :item="book" />
</template>
