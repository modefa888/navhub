<script setup>
// 数据加载失败的友好错误卡片:图标 + 中文说明 + 手动/自动重试
import { store } from '../../store.js';

defineProps({ countdown: { type: Number, default: 0 } });
defineEmits(['retry']);
</script>

<template>
  <div class="error-view">
    <div class="error-card">
      <span class="icon">🔌</span>
      <h2>数据加载失败</h2>
      <p class="msg">{{ store.error }}</p>
      <button class="btn primary retry" @click="$emit('retry')">🔄 立即重试</button>
      <p v-if="countdown > 0" class="auto">
        <span class="dot"></span>{{ countdown }} 秒后自动重试
      </p>
    </div>
  </div>
</template>

<style scoped>
.error-view { flex: 1; display: flex; align-items: center; justify-content: center; padding: 40px 20px; }
.error-card {
  width: min(400px, 100%);
  padding: 34px 28px; border-radius: 20px;
  background: var(--card); border: 1px solid var(--border);
  box-shadow: var(--shadow); backdrop-filter: blur(8px);
  text-align: center;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
}
.icon {
  width: 64px; height: 64px; border-radius: 50%;
  background: var(--accent-soft);
  display: flex; align-items: center; justify-content: center;
  font-size: 30px; margin-bottom: 4px;
}
h2 { margin: 0; font-size: 18px; }
.msg { margin: 0 0 8px; color: var(--text-soft); font-size: 13.5px; line-height: 1.7; }
.retry { padding: 9px 22px; }
.auto {
  margin: 4px 0 0; font-size: 12.5px; color: var(--text-soft);
  display: flex; align-items: center; gap: 6px;
}
.dot {
  width: 8px; height: 8px; border-radius: 50%;
  background: var(--accent);
  animation: pulse 1s ease-in-out infinite;
}
@keyframes pulse { 50% { opacity: 0.3; } }
</style>
