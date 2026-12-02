<script setup>
// 自定义页面轮播模块：居中卡片 + 左右箭头 + 圆点 + 拖拽，支持每张图自定义说明与竖屏/横屏。
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  title: { type: String, default: '轮播图' },
  orientation: { type: String, default: 'landscape' }, // landscape(16:9) / portrait(9:16)
  items: { type: Array, default: () => [] },
});

const list = computed(() => (Array.isArray(props.items) ? props.items.filter((x) => x?.url) : []));
const count = computed(() => list.value.length);
const landscape = computed(() => props.orientation !== 'portrait');
const slideW = computed(() => (landscape.value ? 340 : 210));
const GAP = 16;

// 游标单调前进 + 按需追加克隆，滚到末尾继续同方向，不会倒带。
const clones = ref(3);
const cursor = ref(0);
const slides = computed(() => {
  const out = [];
  for (let c = 0; c < clones.value; c += 1) out.push(...list.value);
  return out;
});
const active = computed(() => (count.value ? ((cursor.value % count.value) + count.value) % count.value : 0));
const trackStyle = computed(() => ({
  transform: `translateX(calc(50% - ${slideW.value / 2 + cursor.value * (slideW.value + GAP)}px))`,
}));

function ensureRoom() {
  const n = count.value;
  if (!n) return;
  while (cursor.value + n >= slides.value.length) clones.value += 1;
}
function go(step) {
  const n = count.value;
  if (n <= 1) return;
  const next = cursor.value + step;
  if (next < 0) return;
  cursor.value = next;
  ensureRoom();
}
function goTo(i) {
  if (!count.value) return;
  cursor.value = Math.max(0, cursor.value - active.value + i);
  ensureRoom();
}

// 自动轮播：悬停、查看大图时暂停。
let timer = null;
function pause() {
  if (timer) { clearInterval(timer); timer = null; }
}
function resume() {
  if (timer || count.value <= 1 || viewer.value >= 0) return;
  timer = setInterval(() => go(1), 4200);
}

// 指针拖拽切换（与后台编排器的拖拽互不干扰）。
let dragX = 0;
let dragging = false;
const suppressClick = ref(false);
function onDown(e) {
  if (count.value <= 1) return;
  dragging = true;
  dragX = e.clientX;
  pause();
}
function onUp(e) {
  if (!dragging) return;
  dragging = false;
  const dx = e.clientX - dragX;
  if (Math.abs(dx) > 45) {
    go(dx > 0 ? -1 : 1);
    suppressClick.value = true;
    setTimeout(() => (suppressClick.value = false), 60);
  }
  resume();
}
function onSlideClick(i) {
  if (suppressClick.value) return;
  if (i === cursor.value) openViewer(active.value);
  else go(i > cursor.value ? 1 : -1);
}

// 点击查看大图，支持键盘左右/Esc。
const viewer = ref(-1);
const viewerItem = computed(() => (viewer.value >= 0 ? list.value[viewer.value] : null));
const broken = ref({});
function markBroken(url) { broken.value[url] = true; }
function onKey(e) {
  if (viewer.value < 0) return;
  if (e.key === 'Escape') closeViewer();
  else if (e.key === 'ArrowRight') stepViewer(1);
  else if (e.key === 'ArrowLeft') stepViewer(-1);
}
function openViewer(i) {
  if (!count.value) return;
  viewer.value = i;
  pause();
  document.addEventListener('keydown', onKey);
}
function closeViewer() {
  viewer.value = -1;
  document.removeEventListener('keydown', onKey);
  resume();
}
function stepViewer(d) {
  const n = count.value;
  if (!n) return;
  viewer.value = (viewer.value + d + n) % n;
}
watch(count, () => {
  cursor.value = 0;
  clones.value = 3;
  pause();
  resume();
}, { immediate: true });
onBeforeUnmount(() => {
  pause();
  document.removeEventListener('keydown', onKey);
});
</script>

<template>
  <section v-if="count" class="cw-block">
    <header class="cw-head">
      <h2>{{ title || '轮播图' }}</h2>
      <span class="cw-count">{{ active + 1 }} / {{ count }}</span>
      <div class="cw-arrows">
        <button title="上一张" @click="go(-1)">‹</button>
        <button title="下一张" @click="go(1)">›</button>
      </div>
    </header>

    <div class="cw-carousel" :class="{ portrait: !landscape }"
      @mouseenter="pause" @mouseleave="resume"
      @pointerdown="onDown" @pointerup="onUp" @pointercancel="onUp">
      <div class="cw-track" :style="trackStyle">
        <figure v-for="(it, i) in slides" :key="i" class="cw-slide"
          :class="{ active: i === cursor, landscape: landscape }"
          :style="{ width: slideW + 'px' }" @click="onSlideClick(i)">
          <img v-if="!broken[it.url]" :src="it.url" :alt="it.caption || `图片 ${(i % count) + 1}`"
            loading="lazy" draggable="false" @error="markBroken(it.url)" />
          <span v-else class="cw-fb">🖼</span>
          <figcaption v-if="it.caption">{{ it.caption }}</figcaption>
        </figure>
      </div>
    </div>

    <div v-if="count > 1" class="cw-dots">
      <button v-for="(it, i) in list" :key="i" class="cw-dot"
        :class="{ on: i === active }" :title="`第 ${i + 1} 张${it.caption ? '：' + it.caption : ''}`"
        @click="goTo(i)" />
    </div>

    <Teleport to="body">
      <div v-if="viewerItem" class="cw-viewer" @click.self="closeViewer">
        <button class="cw-vnav prev" title="上一张" @click="stepViewer(-1)">‹</button>
        <div class="cw-vbody">
          <img :src="viewerItem.url" :alt="viewerItem.caption || ''" />
          <p v-if="viewerItem.caption">{{ viewerItem.caption }}</p>
        </div>
        <button class="cw-vnav next" title="下一张" @click="stepViewer(1)">›</button>
        <button class="cw-vclose" title="关闭" @click="closeViewer">✕</button>
        <span class="cw-vcount">{{ viewer + 1 }} / {{ count }}</span>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.cw-block { margin-bottom: 20px; }
.cw-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.cw-head h2 { margin: 0; font-size: 16px; }
.cw-count { font-size: 12px; color: var(--text-soft); }
.cw-arrows { margin-left: auto; display: flex; gap: 6px; }
.cw-arrows button {
  width: 30px; height: 30px; border-radius: 50%; cursor: pointer;
  border: 1px solid var(--border); background: var(--panel-solid); color: var(--text);
  font-size: 17px; line-height: 1; display: flex; align-items: center; justify-content: center;
  transition: border-color 0.18s, color 0.18s, background 0.18s;
}
.cw-arrows button:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }

.cw-carousel {
  position: relative; overflow: hidden; padding: 8px 0 10px;
  cursor: grab; touch-action: pan-y; user-select: none; border-radius: 18px;
  background: radial-gradient(120% 80% at 50% 0%, var(--accent-soft), transparent 70%);
}
.cw-carousel:active { cursor: grabbing; }
.cw-track {
  display: flex; gap: 16px; align-items: center; will-change: transform;
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
}
.cw-slide {
  flex: none; position: relative; margin: 0; overflow: hidden; border-radius: 18px;
  border: 1px solid var(--border); background: var(--bg-soft);
  opacity: 0.42; transform: scale(0.86);
  transition: transform 0.5s cubic-bezier(0.22, 0.61, 0.36, 1), opacity 0.5s, border-color 0.3s, box-shadow 0.3s;
  cursor: pointer;
}
.cw-slide img { display: block; width: 100%; aspect-ratio: 9 / 16; object-fit: cover; }
.cw-slide.landscape img { aspect-ratio: 16 / 9; }
.cw-slide.active {
  opacity: 1; transform: scale(1);
  border-color: var(--accent); box-shadow: var(--shadow-hover); cursor: zoom-in;
}
.cw-slide figcaption {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 16px 10px 8px;
  font-size: 12px; line-height: 1.4; text-align: center; color: #fff;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.cw-fb {
  display: flex; align-items: center; justify-content: center;
  width: 100%; aspect-ratio: 16 / 9; font-size: 30px; color: var(--text-soft);
  background: var(--bg-soft);
}
.portrait .cw-fb { aspect-ratio: 9 / 16; }

.cw-dots { display: flex; justify-content: center; gap: 6px; margin-top: 6px; }
.cw-dot {
  width: 7px; height: 7px; padding: 0; border-radius: 50%;
  border: none; background: var(--border); cursor: pointer; transition: all 0.2s;
}
.cw-dot.on { background: var(--accent); width: 20px; border-radius: 999px; }

/* 大图查看：Teleport 到 body，层级高于管理端预览弹窗 */
.cw-viewer {
  position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, 0.86); padding: 48px 72px;
}
.cw-vbody { display: flex; flex-direction: column; align-items: center; gap: 12px; max-width: 100%; max-height: 100%; }
.cw-vbody img { max-width: 100%; max-height: calc(100vh - 150px); object-fit: contain; border-radius: 12px; }
.cw-vbody p { margin: 0; color: #fff; font-size: 14px; text-align: center; }
.cw-vnav {
  position: absolute; top: 50%; transform: translateY(-50%);
  width: 44px; height: 44px; border-radius: 50%; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.4); background: rgba(255, 255, 255, 0.1); color: #fff;
  font-size: 24px; line-height: 1; display: flex; align-items: center; justify-content: center;
}
.cw-vnav:hover { background: rgba(255, 255, 255, 0.24); }
.cw-vnav.prev { left: 16px; }
.cw-vnav.next { right: 16px; }
.cw-vclose {
  position: absolute; top: 18px; right: 22px; width: 36px; height: 36px; border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.4); background: rgba(255, 255, 255, 0.1); color: #fff;
  font-size: 14px; cursor: pointer;
}
.cw-vcount { position: absolute; bottom: 20px; color: rgba(255, 255, 255, 0.8); font-size: 13px; }

@media (max-width: 640px) {
  .cw-viewer { padding: 48px 12px; }
  .cw-vnav { width: 36px; height: 36px; }
  .cw-vnav.prev { left: 6px; }
  .cw-vnav.next { right: 6px; }
}
</style>
