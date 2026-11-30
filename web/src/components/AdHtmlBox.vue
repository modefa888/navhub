<script setup>
import { ref, watch, onMounted } from 'vue';

// 自定义 HTML/JS 广告容器:写入 innerHTML 后重建 script 节点,使 AdSense 等脚本得以执行
const props = defineProps({ code: { type: String, default: '' } });
const box = ref(null);

function render() {
  const el = box.value;
  if (!el) return;
  el.innerHTML = props.code || '';
  el.querySelectorAll('script').forEach((old) => {
    const s = document.createElement('script');
    for (const attr of old.attributes) s.setAttribute(attr.name, attr.value);
    s.textContent = old.textContent;
    old.replaceWith(s);
  });
}
onMounted(render);
watch(() => props.code, render);
</script>

<template>
  <div ref="box"></div>
</template>
