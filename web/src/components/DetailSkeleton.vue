<script setup>
// 详情页骨架屏:hero + 统计卡片 + 同分类推荐网格
</script>

<template>
  <div class="detail">
    <div class="row" style="margin-bottom: 18px">
      <div class="skel" style="width: 92px; height: 36px; border-radius: 999px" />
      <div class="skel" style="width: 120px; height: 36px; border-radius: 999px" />
    </div>

    <!-- hero -->
    <div class="hero">
      <div class="skel" style="width: 76px; height: 76px; border-radius: 20px; flex: none" />
      <div class="hero-lines">
        <div class="skel skel-line" style="width: 30%; height: 22px" />
        <div class="skel skel-line" style="width: 45%" />
        <div class="row"><div class="skel skel-line" style="width: 90px; height: 20px; border-radius: 9px" /><div class="skel skel-line" style="width: 120px; height: 20px; border-radius: 9px" /></div>
      </div>
    </div>

    <!-- 统计卡片 -->
    <div class="stats">
      <div v-for="i in 5" :key="i" class="skel" style="height: 66px; border-radius: 14px" />
    </div>

    <!-- 按钮 -->
    <div class="row" style="margin-bottom: 34px">
      <div class="skel" style="width: 130px; height: 40px; border-radius: 10px" />
      <div class="skel" style="width: 100px; height: 40px; border-radius: 10px" />
      <div class="skel" style="width: 110px; height: 40px; border-radius: 10px" />
    </div>

    <!-- 推荐网格 -->
    <div class="skel skel-title" />
    <div class="grid">
      <div v-for="i in 4" :key="i" class="skel-card">
        <div class="skel skel-icon" />
        <div class="lines">
          <div class="skel skel-line" style="width: 55%" />
          <div class="skel skel-line" style="width: 38%" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail { width: 100%; max-width: 960px; margin: 0 auto; padding: 26px 22px 40px; }
.hero {
  display: flex; gap: 20px; align-items: center;
  padding: 26px; border-radius: 20px;
  background: var(--card); border: 1px solid var(--border);
  margin-bottom: 16px;
}
.hero-lines { flex: 1; display: flex; flex-direction: column; gap: 12px; }
.row { display: flex; gap: 8px; }
.stats {
  display: grid; gap: 12px; margin-bottom: 20px;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
}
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

@media (max-width: 640px) {
  .hero { flex-direction: column; text-align: center; }
}
</style>
