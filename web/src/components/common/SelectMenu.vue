<script setup>
// 自定义下拉框:面板 Teleport 到 body(fixed 定位),不受弹窗 overflow 裁剪
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] }, // [{ value, label }]
  placeholder: { type: String, default: '请选择' },
  zIndex: { type: Number, default: 150 }, // 在高层级弹窗内使用时调高面板层级
});
const emit = defineEmits(['update:modelValue']);

const open = ref(false);
const upward = ref(false);
const rootEl = ref(null);
const panelEl = ref(null);
const panelStyle = ref({});

const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
// shortLabel:按钮上显示的文案(下拉项里可以用更短的 label)
const display = computed(() => selected.value?.shortLabel ?? selected.value?.label ?? props.placeholder);

// 依据触发器位置定位面板:下方空间不足时向上展开
function updatePosition() {
  const r = rootEl.value?.getBoundingClientRect();
  if (!r) return;
  const up = window.innerHeight - r.bottom < 280 && r.top > 280;
  upward.value = up;
  const st = { left: r.left + 'px', width: r.width + 'px' };
  if (up) st.bottom = window.innerHeight - r.top + 6 + 'px';
  else st.top = r.bottom + 6 + 'px';
  panelStyle.value = st;
}
function toggle() {
  if (!open.value) {
    updatePosition(); // 先定位再显示,避免闪跳
    open.value = true;
  } else {
    open.value = false;
  }
}
function choose(o) {
  emit('update:modelValue', o.value);
  open.value = false;
}
function onDocClick(e) {
  if (rootEl.value?.contains(e.target) || panelEl.value?.contains(e.target)) return;
  open.value = false;
}
function onKey(e) {
  if (e.key === 'Escape') open.value = false;
}
// 任意容器滚动/窗口缩放时关闭面板(面板自身滚动选项除外)
function onScroll(e) {
  if (panelEl.value && panelEl.value.contains(e.target)) return;
  if (open.value) open.value = false;
}
function onResize() {
  if (open.value) open.value = false;
}
onMounted(() => {
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', onResize);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('scroll', onScroll, true);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <div ref="rootEl" class="sm">
    <button type="button" class="sm-trigger" :class="{ open }" @click="toggle">
      <span class="sm-label" :class="{ ph: !selected }">{{ display }}</span>
      <svg class="sm-arrow" viewBox="0 0 24 24" width="14" height="14">
        <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <Teleport to="body">
      <transition name="sm-pop">
        <div v-if="open" ref="panelEl" class="sm-panel" :class="{ up: upward }" :style="{ ...panelStyle, zIndex }">
          <button v-for="o in options" :key="o.value" type="button" class="sm-opt"
            :class="{ active: o.value === modelValue, 'sm-sub': o.sub }" @click="choose(o)">
            <span class="sm-opt-label">
              <span v-if="o.sub" class="sm-branch">└</span>{{ o.label }}
            </span>
            <span v-if="o.value === modelValue" class="sm-check">✓</span>
          </button>
          <div v-if="!options.length" class="sm-empty">暂无选项</div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<style scoped>
.sm { position: relative; width: 100%; }
.sm-trigger {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 9px 12px; border-radius: 10px;
  border: 1px solid var(--border); background: var(--panel-solid);
  color: var(--text); font-size: 14px; cursor: pointer;
  transition: border-color 0.2s;
}
.sm-trigger:hover, .sm-trigger.open { border-color: var(--accent); }
.sm-label.ph { color: var(--text-soft); }
.sm-arrow { flex: none; color: var(--text-soft); transition: transform 0.2s; }
.sm-trigger.open .sm-arrow { transform: rotate(180deg); }
</style>

<!-- 面板 Teleport 到 body,不能 scoped(否则样式选择器带 scope id 但元素在组件树外) -->
<style>
.sm-panel {
  position: fixed;
  background: var(--panel-solid); border: 1px solid var(--border);
  border-radius: 12px; box-shadow: var(--shadow-hover);
  padding: 6px; max-height: 280px; overflow-y: auto;
  z-index: 150;
}
.sm-panel.up { transform-origin: bottom center; }
.sm-panel:not(.up) { transform-origin: top center; }
.sm-opt {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  padding: 8px 12px; border: none; border-radius: 8px;
  background: transparent; color: var(--text); font-size: 14px;
  cursor: pointer; text-align: left; transition: background 0.15s;
}
.sm-opt:hover { background: var(--accent-soft); }
.sm-opt.active { color: var(--accent); font-weight: 600; background: var(--accent-soft); }
/* 二级选项:缩进显示,与一级分类区分 */
.sm-opt.sm-sub { padding-left: 26px; font-size: 13px; color: var(--text-soft); }
.sm-opt.sm-sub.active { color: var(--accent); }
.sm-opt-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sm-branch { margin-right: 6px; opacity: 0.5; }
.sm-check { font-size: 12px; flex: none; }
.sm-empty { padding: 14px; text-align: center; color: var(--text-soft); font-size: 13px; }

.sm-pop-enter-active, .sm-pop-leave-active { transition: opacity 0.15s, transform 0.15s; }
.sm-pop-enter-from, .sm-pop-leave-to { opacity: 0; transform: translateY(-6px) scale(0.98); }
.sm-panel.up.sm-pop-enter-from, .sm-panel.up.sm-pop-leave-to { transform: translateY(6px) scale(0.98); }
</style>
