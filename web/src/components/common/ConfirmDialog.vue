<script setup>
// 自定义二次确认弹窗:confirm(opts) 返回 Promise,true=确认
import { reactive, onMounted, onBeforeUnmount } from 'vue';

const state = reactive({
  open: false,
  title: '确认操作',
  message: '',
  confirmText: '确定',
  danger: false,
});
let resolver = null;

function confirm(opts = {}) {
  Object.assign(state, { title: '确认操作', message: '', confirmText: '确定', danger: false, ...opts, open: true });
  return new Promise((resolve) => { resolver = resolve; });
}
function done(result) {
  state.open = false;
  resolver?.(result);
  resolver = null;
}
function onKey(e) {
  if (e.key === 'Escape' && state.open) done(false);
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));

defineExpose({ confirm });
</script>

<template>
  <div v-if="state.open" class="overlay" @click.self="done(false)">
    <div class="cbox">
      <span class="cicon">{{ state.danger ? '⚠️' : '❓' }}</span>
      <h3>{{ state.title }}</h3>
      <p class="cmsg">{{ state.message }}</p>
      <div class="cactions">
        <button class="btn" @click="done(false)">取消</button>
        <button class="btn" :class="state.danger ? 'cdanger' : 'primary'" @click="done(true)">
          {{ state.confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cbox {
  width: min(380px, 92vw); padding: 28px 24px;
  border-radius: 18px; background: var(--panel-solid);
  border: 1px solid var(--border); box-shadow: var(--shadow-hover);
  text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
}
.cicon {
  width: 60px; height: 60px; border-radius: 50%;
  background: var(--accent-soft);
  display: flex; align-items: center; justify-content: center;
  font-size: 28px;
}
h3 { margin: 0; font-size: 17px; }
.cmsg { margin: 0; color: var(--text-soft); font-size: 13.5px; line-height: 1.7; word-break: break-all; }
.cactions { display: flex; gap: 10px; margin-top: 8px; width: 100%; }
.cactions .btn { flex: 1; justify-content: center; }
.cdanger { background: var(--danger); color: #fff; border: none; }
.cdanger:hover { background: var(--danger); border-color: var(--danger); color: #fff; opacity: 0.9; }
</style>
