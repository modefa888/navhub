<script setup>
// 按 slug 访问自定义页面：/p/<slug>
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { api } from '../api.js';
import { navigate } from '../store.js';
import CustomPageRenderer from '../components/customPages/CustomPageRenderer.vue';

const props = defineProps({ slug: { type: String, required: true } });
const page = ref(null);
const loading = ref(true);
const error = ref('');
const hasHero = computed(() => (page.value?.blocks || []).some((b) => b?.type === 'hero'));

const originalTitle = typeof document === 'undefined' ? '' : document.title;
let requestSeq = 0;

async function load() {
  const seq = ++requestSeq;
  loading.value = true;
  error.value = '';
  page.value = null;
  try {
    const data = await api.customPageBySlug(props.slug);
    if (seq === requestSeq) page.value = data;
  } catch (e) {
    if (seq === requestSeq) error.value = e.status === 404 ? '页面不存在或已下线' : (e.message || '页面加载失败');
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

watch(() => props.slug, load, { immediate: true });
watch(page, (p) => {
  if (typeof document === 'undefined') return;
  document.title = p ? `${p.title} · NavHub` : originalTitle;
});
onBeforeUnmount(() => {
  requestSeq += 1;
  if (typeof document !== 'undefined') document.title = originalTitle;
});
</script>

<template>
  <div class="custom-page-view">
    <div v-if="loading" class="cp-state">
      <div class="cp-spinner"></div>
      <p>页面加载中…</p>
    </div>
    <div v-else-if="error" class="cp-state">
      <span class="cp-state-icon">🔍</span>
      <h2>{{ error }}</h2>
      <p>这个自定义页面可能已被删除或暂时下线。</p>
      <button class="btn primary" @click="navigate('/')">返回首页</button>
    </div>
    <template v-else-if="page">
      <p v-if="page.description && !hasHero" class="cp-desc">{{ page.description }}</p>
      <CustomPageRenderer :blocks="page.blocks" :page="page" />
    </template>
  </div>
</template>

<style scoped>
.custom-page-view { flex: 1; min-height: 60vh; }
.cp-desc { max-width: 1080px; margin: 18px auto 0; padding: 0 18px; font-size: 13.5px; color: var(--text-soft); }
.cp-state {
  min-height: 55vh; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 10px; text-align: center; color: var(--text-soft);
}
.cp-state h2 { margin: 0; color: var(--text); font-size: 19px; }
.cp-state p { margin: 0; font-size: 13px; }
.cp-state-icon { font-size: 42px; }
.cp-spinner {
  width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--border);
  border-top-color: var(--accent); animation: cp-spin 0.8s linear infinite;
}
@keyframes cp-spin { to { transform: rotate(360deg); } }
.btn { cursor: pointer; padding: 8px 16px; border-radius: 10px; font-size: 13px; border: 1px solid var(--border); background: var(--card); color: var(--text); }
.btn.primary { border-color: var(--accent); background: var(--accent); color: #fff; margin-top: 8px; }
</style>
