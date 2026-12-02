<script setup>
// 广告后台「页面骨架预览」用的单条广告渲染器:
// 复用真实广告组件,按类型/目标模块渲染,override=true 表示后台预览(不计数、不隐藏)。
import AdZone from './AdZone.vue';
import AdCard from './AdCard.vue';
import AdAppCard from './AdAppCard.vue';
import AdMediaCard from './AdMediaCard.vue';
import AdArticleCard from './AdArticleCard.vue';
import AdBookCard from './AdBookCard.vue';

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
  <AdMediaCard v-else-if="ad.type === 'appcard' && cardKind === 'media'" :ad="ad" override />
  <AdArticleCard v-else-if="ad.type === 'appcard' && cardKind === 'article'" :ad="ad" override />
  <AdBookCard v-else-if="ad.type === 'appcard' && cardKind === 'book'" :ad="ad" override />
  <AdAppCard v-else-if="ad.type === 'appcard'" :ad="ad" override />
  <AdCard v-else :ad="ad" override />
</template>
