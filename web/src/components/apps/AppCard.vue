<script setup>
import { ref, computed, watch } from 'vue';
import { navigate } from '../../store.js';

// APP 卡片:首页「APP 推荐」与详情页「同类推荐」共用
const props = defineProps({ app: { type: Object, required: true } });
const badIcon = ref(false);
const badCover = ref(false);

const PLATFORM = {
  android: { label: 'Android', icon: '🤖' },
  ios: { label: 'iOS', icon: '🍎' },
  both: { label: '通用', icon: '📱' },
};
const platform = computed(() => PLATFORM[props.app.platform] || PLATFORM.android);
const cover = computed(() => (props.app.screenshots || [])[0] || '');
const shotCount = computed(() => (props.app.screenshots || []).length);
const version = computed(() => String(props.app.version || '').replace(/^v/i, ''));
watch(cover, () => { badCover.value = false; });

function go() {
  navigate(`/app/${props.app._id}`);
}
</script>

<template>
  <article class="app-card" :title="app.name" @click="go">
    <div class="cover" :class="{ 'cover-empty': !cover || badCover }">
      <img v-if="cover && !badCover" :src="cover" :alt="`${app.name} 运行截图`"
        loading="lazy" draggable="false" @error="badCover = true" />
      <span v-else>📱</span>
      <span v-if="shotCount > 1" class="shots-count">{{ shotCount }} 张</span>
    </div>

    <div class="body">
      <span class="icon">
        <img
          v-if="app.icon && !badIcon" :src="app.icon" alt="" loading="lazy" draggable="false"
          referrerpolicy="no-referrer" @error="badIcon = true"
        />
        <span v-else class="fb">{{ (app.name || '?').charAt(0).toUpperCase() }}</span>
      </span>
      <div class="meta">
        <div class="name-row">
          <b>{{ app.name }}</b>
          <span class="plat">{{ platform.icon }} {{ platform.label }}</span>
        </div>
        <p class="desc">{{ app.description || '暂无简介' }}</p>
        <div class="sub">
          <span v-if="app.subcategory || app.category" class="cat-tag">
            {{ app.subcategory || app.category }}
          </span>
          <span v-if="version">v{{ version }}</span>
          <span v-if="app.size">{{ app.size }}</span>
          <span v-if="app.clicks">🔥 {{ app.clicks }}</span>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.app-card {
  display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--border); border-radius: 14px;
  overflow: hidden; cursor: pointer; backdrop-filter: blur(8px);
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.app-card:hover {
  transform: translateY(-3px);
  box-shadow: var(--shadow-hover); border-color: var(--accent-soft);
}
.cover {
  position: relative; aspect-ratio: 16 / 9; overflow: hidden;
  background: var(--bg-soft); display: flex; align-items: center; justify-content: center;
}
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-empty { color: var(--text-soft); font-size: 26px; }
.shots-count {
  position: absolute; right: 8px; bottom: 8px;
  font-size: 11px; line-height: 1; padding: 4px 7px; border-radius: 999px;
  color: #fff; background: rgba(2, 6, 23, 0.55); backdrop-filter: blur(4px);
}
.body { display: flex; gap: 10px; padding: 11px 12px 13px; }
.icon {
  flex: none; width: 38px; height: 38px; border-radius: 10px; overflow: hidden;
  background: var(--accent-soft); display: flex; align-items: center; justify-content: center;
}
.icon img { width: 24px; height: 24px; object-fit: contain; }
.icon .fb { font-size: 15px; font-weight: 700; color: var(--accent); }
.meta { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.name-row b {
  min-width: 0; font-size: 14.5px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.plat {
  flex: none; font-size: 10.5px; color: var(--accent);
  background: var(--accent-soft); border-radius: 6px; padding: 2px 5px;
}
.desc {
  margin: 0; font-size: 12.5px; color: var(--text-soft); line-height: 1.45;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical;
  overflow: hidden;
}
/* 分类名/版本/体积/热度可能同时出现,允许折行,单个长分类名省略 */
.sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 11.5px; color: var(--text-soft); }
.cat-tag {
  max-width: 100%; font-size: 10.5px; color: var(--accent); background: var(--accent-soft);
  border-radius: 6px; padding: 2px 6px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
</style>
