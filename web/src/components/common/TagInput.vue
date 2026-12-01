<script setup>
import { ref, computed } from 'vue';
import { tagColor } from '../../utils/tagcolor.js';

// 标签输入组件:chips + 输入框,回车/分隔符提交,× 移除,支持粘贴批量导入
// v-model 为逗号连接的标签字符串,与网站表单的存储格式一致
const props = defineProps({
  modelValue: { type: String, default: '' },
  max: { type: Number, default: 8 },
  maxlength: { type: Number, default: 20 },
  placeholder: { type: String, default: '输入标签后回车' },
});
const emit = defineEmits(['update:modelValue']);

const text = ref('');
const inputEl = ref(null);

const chips = computed(() =>
  String(props.modelValue || '')
    .split(/[,,、;；\s]+/)
    .map((t) => t.trim().slice(0, props.maxlength))
    .filter(Boolean)
    .slice(0, props.max)
);

function commit() {
  const parts = text.value
    .split(/[,,、;；\s]+/)
    .map((t) => t.trim().slice(0, props.maxlength))
    .filter(Boolean);
  text.value = '';
  if (!parts.length) return;
  const list = chips.value.slice();
  let changed = false;
  for (const p of parts) {
    if (list.includes(p)) continue;
    if (list.length >= props.max) break;
    list.push(p);
    changed = true;
  }
  if (changed) emit('update:modelValue', list.join(', '));
}
function remove(i) {
  const list = chips.value.slice();
  if (i < 0 || i >= list.length) return;
  list.splice(i, 1);
  emit('update:modelValue', list.join(', '));
}
function onKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    commit();
  } else if (e.key === 'Backspace' && !text.value && chips.value.length) {
    remove(chips.value.length - 1); // 空输入按退格删除最后一个标签
  }
}
// 打了逗号/顿号等分隔符立即提交
function onInput() {
  if (/[,,、;；]/.test(text.value)) commit();
}
// 粘贴整串(可含分隔符)批量导入
function onPaste(e) {
  const t = e.clipboardData?.getData('text') || '';
  if (!t) return;
  e.preventDefault();
  text.value = t;
  commit();
}
function focusInput() {
  inputEl.value?.focus();
}
</script>

<template>
  <div class="taginput" @click="focusInput">
    <span
      v-for="(c, i) in chips" :key="c + '-' + i" class="chip"
      :style="{
        color: tagColor(c),
        background: `color-mix(in srgb, ${tagColor(c)} 13%, transparent)`,
        borderColor: `color-mix(in srgb, ${tagColor(c)} 30%, transparent)`,
      }"
    >
      {{ c }}
      <button type="button" class="x" title="移除" @click.stop="remove(i)">×</button>
    </span>
    <input
      ref="inputEl" v-model="text" class="ti-input" type="text"
      :placeholder="chips.length ? '' : placeholder" :maxlength="maxlength"
      @keydown="onKeydown" @input="onInput" @paste="onPaste" @blur="commit"
    />
    <span v-if="chips.length" class="ti-count">{{ chips.length }}/{{ max }}</span>
  </div>
</template>

<style scoped>
.taginput {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
  min-height: 40px; padding: 6px 8px;
  border: 1px solid var(--border); border-radius: 10px;
  background: var(--panel-solid); cursor: text;
  transition: border-color 0.2s;
}
.taginput:focus-within { border-color: var(--accent); }
.chip {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 12.5px; line-height: 1.4;
  padding: 3px 4px 3px 9px; border-radius: 8px;
  border: 1px solid transparent; white-space: nowrap;
}
.chip .x {
  border: none; background: transparent; cursor: pointer;
  font-size: 13px; line-height: 1; padding: 0 3px;
  opacity: 0.6; border-radius: 4px;
}
.chip .x:hover { opacity: 1; }
.ti-input {
  flex: 1; min-width: 90px; padding: 4px 2px;
  border: none; outline: none; background: transparent;
  font-size: 14px; color: var(--text);
}
.ti-input::placeholder { color: var(--text-soft); opacity: 0.7; }
.ti-count { flex: none; font-size: 11px; color: var(--text-soft); }
</style>
