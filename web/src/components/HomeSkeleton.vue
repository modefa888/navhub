<script setup>
// 主页骨架屏:模拟侧栏 + 热门区 + 多个分类区块的卡片网格,规模接近真实页面
const SIDEBAR = [86, 64, 72, 58, 70, 62, 68]; // 侧栏条宽度百分比
// 区块:热门区(3 卡)+ 三个分类区块(各 8 卡)+ 底部收尾区块(4 卡)
const SECTIONS = [
  { key: 'hot', cards: 3 },
  { key: 'c1', cards: 8 },
  { key: 'c2', cards: 8 },
  { key: 'c3', cards: 8 },
  { key: 'c4', cards: 4 },
];
</script>

<template>
  <div class="layout">
    <aside class="side">
      <div v-for="(w, i) in SIDEBAR" :key="i" class="skel side-item" :style="{ width: w + '%' }" />
    </aside>
    <div class="content">
      <div v-for="sec in SECTIONS" :key="sec.key" class="block">
        <div class="skel skel-title" :class="{ 'section-gap': sec.key !== 'hot' }" />
        <div class="grid">
          <div v-for="i in sec.cards" :key="i" class="skel-card">
            <div class="skel skel-icon" />
            <div class="lines">
              <div class="skel skel-line" :style="{ width: 45 + ((i * 17) % 30) + '%' }" />
              <div class="skel skel-line" :style="{ width: 30 + ((i * 13) % 25) + '%' }" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: flex; gap: 22px; align-items: flex-start;
  max-width: 1280px; margin: 0 auto; padding: 20px 22px;
  width: 100%;
}
.side {
  position: sticky; top: 86px; align-self: flex-start;
  width: 190px; flex: none;
  display: flex; flex-direction: column; gap: 14px;
}
.side-item { height: 38px; border-radius: 11px; }
.content { flex: 1; min-width: 0; }
.block { margin-bottom: 34px; }
.section-gap { margin-top: 6px; }

.grid {
  display: grid; gap: 14px;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
}
.skel-card {
  display: flex; align-items: center; gap: 12px;
  padding: 13px 14px; border-radius: 14px;
  background: var(--card); border: 1px solid var(--border);
}
.lines { flex: 1; display: flex; flex-direction: column; gap: 8px; }

@media (max-width: 880px) {
  .side { display: none; }
  .layout { padding: 16px 14px; }
}
</style>
