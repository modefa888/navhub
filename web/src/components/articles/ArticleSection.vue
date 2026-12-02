<script setup>
import ContentSection from '../content/ContentSection.vue';

defineProps({
  catName: { type: String, required: true },
  meta: { type: Object, default: () => ({}) },
});
</script>

<template>
  <ContentSection kind="article" :cat-name="catName" :meta="meta" />
</template>
