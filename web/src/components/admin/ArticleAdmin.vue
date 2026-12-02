<script setup>
import { ref } from 'vue';
import ContentAdmin from '../content/ContentAdmin.vue';

// AdminPanel 通过 ref 调用 load(),这里转发到通用组件实例
const innerRef = ref(null);
defineExpose({ load: () => innerRef.value?.load() });
</script>

<template>
  <ContentAdmin ref="innerRef" kind="article" />
</template>
