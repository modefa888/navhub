<script setup>
// 详情页骨架屏:导航 + Hero + 详情介绍 + 截图 + 统计 + 操作 + 推荐 + 评论区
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

    <!-- Markdown 详情介绍 -->
    <div class="skel-block">
      <div class="skel skel-line" style="width: 132px; height: 20px" />
      <div class="skel skel-line" style="width: 100%" />
      <div class="skel skel-line" style="width: 88%" />
      <div class="skel skel-line" style="width: 64%" />
    </div>

    <!-- 截图 -->
    <div class="skel skel-shot" />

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

    <!-- 评论区 -->
    <div class="skel-comments">
      <div class="row" style="align-items: center">
        <div class="skel" style="width: 34px; height: 34px; border-radius: 10px" />
        <div class="skel skel-line" style="width: 110px; height: 18px" />
        <div class="skel skel-line" style="width: 76px; height: 20px; margin-left: auto; border-radius: 8px" />
      </div>
      <div class="skel" style="height: 108px; border-radius: 14px; margin: 4px 0 6px" />
      <div v-for="i in 2" :key="i" class="skel-comment">
        <div class="skel skel-avatar" />
        <div class="skel-comment-body">
          <div class="skel skel-line" style="width: 90px" />
          <div class="skel skel-line" style="width: 86%" />
          <div class="skel skel-line" style="width: 52%" />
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
.skel-block {
  padding: 18px 22px; margin-bottom: 16px;
  border-radius: 18px; background: var(--card); border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 12px;
}
.skel-shot { height: 320px; border-radius: 16px; margin-bottom: 20px; }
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
.skel-comments {
  margin-top: 26px; padding: 22px;
  border-radius: 20px; background: var(--card); border: 1px solid var(--border);
  display: flex; flex-direction: column; gap: 12px;
}
.skel-comment { display: flex; gap: 12px; padding-top: 14px; border-top: 1px solid var(--border); }
.skel-avatar { width: 38px; height: 38px; border-radius: 12px; flex: none; }
.skel-comment-body { flex: 1; display: flex; flex-direction: column; gap: 9px; }

@media (max-width: 640px) {
  .hero { flex-direction: column; text-align: center; }
  .skel-shot { height: 220px; }
  .skel-comments { padding: 16px; }
}
</style>
