<script setup>
// 广告后台「页面骨架预览」用的单条广告渲染器:
// 复用真实广告组件,按类型/目标模块渲染,override=true 表示后台预览(不计数、不隐藏)。
import AdZone from './AdZone.vue';
import AdCard from './AdCard.vue';

const props = defineProps({
  ad: { type: Object, required: true },
  position: { type: String, default: 'banner' },
  cardKind: { type: String, default: 'app' }, // app | media | article | site
});
</script>

<template>
  <AdZone
    v-if="ad.type !== 'card' && ad.type !== 'appcard'"
    :override="[ad]" :position="position"
  />
  <AdCard v-else :ad="ad" :kind="ad.type === 'appcard' ? cardKind : 'site'" override />
</template>
