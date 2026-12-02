<script setup>
// 网盘卡片公共展示：按服务商显示图标/配色、提取码、打开与复制。
// 图文详情页与自定义页面共用，避免再复制一份样式。
import { netdiskMeta, netdiskCopyText } from '../../utils/netdisk.js';
import { showToast } from '../../store.js';

const props = defineProps({
  links: { type: Array, default: () => [] },
  // 可选：打开/复制后回调（详情页用它累计点击数）
  onAction: { type: Function, default: null },
});

function open(link) {
  if (!link?.url) return;
  window.open(link.url, '_blank', 'noopener,noreferrer');
  if (props.onAction) props.onAction(link);
}

async function copy(link) {
  if (!link?.url) return;
  const text = netdiskCopyText(link);
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch { ok = false; }
  }
  showToast(ok ? (link.code ? '链接和提取码已复制' : '链接已复制') : `请手动复制: ${text}`);
  if (props.onAction) props.onAction(link);
}
</script>

<template>
  <div class="netdisk-list">
    <div v-for="(l, i) in links" :key="i" class="netdisk-row"
      :style="{ '--dk-c1': netdiskMeta(l).c1, '--dk-c2': netdiskMeta(l).c2 }">
      <button class="netdisk-open" @click="open(l)">
        <span class="dk-icon">{{ netdiskMeta(l).icon }}</span>
        <span class="dk-body">
          <b>{{ l.label || netdiskMeta(l).name }}</b>
          <small>{{ netdiskMeta(l).name }} · 点击打开</small>
        </span>
        <span v-if="l.code" class="dk-code">提取码 {{ l.code }}</span>
        <span class="dk-go">↗</span>
      </button>
      <button class="dk-copy" :title="l.code ? '复制网盘链接和提取码' : '复制网盘链接'"
        @click="copy(l)">📋 复制</button>
    </div>
  </div>
</template>

<style scoped>
.netdisk-list { display: flex; flex-direction: column; gap: 10px; }
.netdisk-row {
  display: flex; align-items: stretch; gap: 8px; padding: 8px; border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--dk-c1) 26%, var(--border));
  background: linear-gradient(135deg, color-mix(in srgb, var(--dk-c1) 7%, var(--panel-solid)), var(--panel-solid));
  transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s;
}
.netdisk-row:hover {
  transform: translateY(-2px); border-color: var(--dk-c1);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--dk-c1) 16%, transparent);
}
.netdisk-open {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 6px 8px;
  border: 0; background: transparent; color: var(--text); text-align: left; cursor: pointer;
}
.dk-icon {
  flex: none; width: 46px; height: 46px; border-radius: 13px; display: flex;
  align-items: center; justify-content: center; color: #fff; font-size: 16px; font-weight: 800;
  letter-spacing: -0.4px; background: linear-gradient(135deg, var(--dk-c1), var(--dk-c2));
  box-shadow: 0 8px 18px color-mix(in srgb, var(--dk-c1) 30%, transparent);
}
.dk-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dk-body b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dk-body small { font-size: 11px; color: var(--text-soft); }
.dk-code {
  flex: none; padding: 5px 9px; border-radius: 9px; white-space: nowrap; font-size: 11px; font-weight: 600;
  color: var(--dk-c2); border: 1px dashed var(--dk-c1);
  background: color-mix(in srgb, var(--dk-c1) 12%, transparent);
}
.dk-go {
  flex: none; width: 28px; height: 28px; border-radius: 8px; display: flex;
  align-items: center; justify-content: center; font-size: 14px;
  color: var(--text-soft); background: var(--bg-soft);
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.netdisk-row:hover .dk-go { background: var(--dk-c1); color: #fff; transform: translate(2px, -2px); }
.dk-copy {
  flex: none; align-self: stretch; min-width: 78px; display: flex; align-items: center;
  justify-content: center; gap: 5px; padding: 0 12px; border: 0; border-radius: 12px;
  color: #fff; font-size: 12px; font-weight: 600; cursor: pointer;
  background: linear-gradient(135deg, var(--dk-c1), var(--dk-c2));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--dk-c1) 24%, transparent);
  transition: filter 0.18s, transform 0.18s;
}
.dk-copy:hover { filter: brightness(1.08); transform: translateY(-1px); }

@media (max-width: 640px) {
  .netdisk-row { flex-wrap: wrap; }
  .netdisk-open { flex-basis: 100%; }
  .dk-copy { width: 100%; min-height: 36px; }
}
</style>
