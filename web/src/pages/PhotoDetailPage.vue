<script setup>
import ContentDetailPage from './ContentDetailPage.vue';

defineProps({ photo: { type: Object, required: true } });
</script>

<template>
  <ContentDetailPage kind="photo" :item="photo" />
</template>
