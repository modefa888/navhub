import { ref } from 'vue';
import { store } from '../store.js';

// 分类 chip 点击后短暂锁定高亮,避免平滑滚动过程中 IntersectionObserver 来回切换
export const suppressHighlight = ref(false);

let timer = null;
export function jumpToCategory(catId) {
  store.activeCategoryId = catId;
  suppressHighlight.value = true;
  document.getElementById(`cat-${catId}`)?.scrollIntoView({ behavior: 'smooth' });
  clearTimeout(timer);
  timer = setTimeout(() => {
    suppressHighlight.value = false;
  }, 900);
}
