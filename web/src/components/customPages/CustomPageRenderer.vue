<script setup>
// 自定义页面渲染器：按后台保存的区块顺序，把公共组件拼成一个页面。
import { computed } from 'vue';
import { marked } from 'marked';
import MediaPlayer from '../media/MediaPlayer.vue';
import NetdiskLinks from '../common/NetdiskLinks.vue';
import NetdiskGate from '../common/NetdiskGate.vue';
import CommentSection from '../comments/CommentSection.vue';
import Carousel from './Carousel.vue';
import { store } from '../../store.js';
import { api } from '../../api.js';

const props = defineProps({
  blocks: { type: Array, default: () => [] },
  page: { type: Object, default: () => ({}) },
});

const safeBlocks = computed(() => (Array.isArray(props.blocks) ? props.blocks : []).filter((b) => b?.type));

const itemsOf = (block) => (Array.isArray(block?.data?.items) ? block.data.items.filter((x) => x?.url) : []);
// 公开页面的网盘区块只带数量,真实链接由密码闸门向后端取
const netdiskCountOf = (block) => Math.max(Number(block?.data?.netdiskCount || 0), itemsOf(block).length);
const imageColumns = (block) => [2, 3, 4].includes(Number(block?.data?.columns)) ? Number(block.data.columns) : 3;
const carouselOrientation = (block) => (block?.data?.orientation === 'portrait' ? 'portrait' : 'landscape');
// 选中已有广告时优先用广告实时数据（广告改动会同步）；广告下架/删除则回退到保存时的快照
function adView(block) {
  const d = block?.data || {};
  // 自定义区块不关联已有广告；旧数据只有 adId 时仍按“已存在”处理
  const useExisting = d.mode === 'existing' || (!d.mode && d.adId);
  const ad = useExisting && d.adId ? store.ads.find((a) => a._id === d.adId) : null;
  if (ad) {
    return {
      title: ad.title || ad.name || d.title || '',
      desc: ad.description || d.desc || '',
      image: ad.imageUrl || d.image || '',
      buttonUrl: ad.linkUrl || d.buttonUrl || '',
      buttonLabel: d.buttonLabel || (ad.linkUrl ? '查看详情' : ''),
      // 旧进程保存时可能丢掉 position，这里从广告本身补回来，保证展示位置正确
      position: d.position || ad.position || 'banner',
      adId: ad._id,
    };
  }
  return { ...d, adId: '', position: d.position || 'banner' };
}
const adHasContent = (block) => {
  const d = adView(block);
  return Boolean(d.title || d.desc || d.image || d.buttonUrl);
};
function adOpen(block) {
  const d = adView(block);
  if (!d.buttonUrl) return;
  openLink(d.buttonUrl);
  if (d.adId) api.adClick(d.adId).catch(() => {});
}

function renderMd(content) {
  return content ? marked.parse(String(content)) : '';
}
function openLink(url) {
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}
function hostOf(url) {
  try { return new URL(String(url)).host; } catch { return String(url || '').slice(0, 42); }
}
</script>

<template>
  <div class="custom-page-renderer">
    <section v-for="(block, i) in safeBlocks" :key="block.id || i" class="cp-block" :class="`cp-${block.type}`">
      <!-- 头部横幅 -->
      <template v-if="block.type === 'hero'">
        <div class="cp-hero">
          <div v-if="block.data?.cover" class="cp-hero-cover">
            <img :src="block.data.cover" :alt="block.data.title || '封面'" />
          </div>
          <div class="cp-hero-body">
            <h1 v-if="block.data?.title">{{ block.data.title }}</h1>
            <p v-if="block.data?.subtitle">{{ block.data.subtitle }}</p>
            <button v-if="block.data?.buttonUrl && block.data?.buttonLabel"
              class="cp-hero-btn" @click="openLink(block.data.buttonUrl)">
              {{ block.data.buttonLabel }} ↗
            </button>
          </div>
        </div>
      </template>

      <!-- Markdown 富文本 -->
      <template v-else-if="block.type === 'markdown' && block.data?.content">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="cp-md" v-html="renderMd(block.data.content)"></div>
      </template>

      <!-- 链接卡片 -->
      <template v-else-if="block.type === 'links' && itemsOf(block).length">
        <h2 class="cp-title">🔗 链接</h2>
        <div class="cp-links">
          <button v-for="(l, j) in itemsOf(block)" :key="j" class="cp-link" @click="openLink(l.url)">
            <span class="cp-link-label">{{ l.label || '链接' }}</span>
            <small v-if="l.desc">{{ l.desc }}</small>
            <span class="cp-link-host">{{ hostOf(l.url) }}</span>
            <span class="cp-link-go">↗</span>
          </button>
        </div>
      </template>

      <!-- 网盘资源 -->
      <template v-else-if="block.type === 'netdisk' && netdiskCountOf(block)">
        <h2 class="cp-title">📦 网盘资源 <small class="cp-netdisk-count">{{ netdiskCountOf(block) }} 个网盘</small></h2>
        <div class="cp-panel">
          <NetdiskGate type="page" :id="page._id" :count="netdiskCountOf(block)" :fallback-links="itemsOf(block)">
            <template #default="{ links: diskLinks }">
              <NetdiskLinks :links="diskLinks" />
            </template>
          </NetdiskGate>
        </div>
      </template>

      <!-- 播放器 -->
      <template v-else-if="block.type === 'player' && itemsOf(block).length">
        <h2 v-if="block.data?.title && block.data?.hideTitle !== true" class="cp-title">▶️ {{ block.data.title }}</h2>
        <div class="cp-panel">
          <MediaPlayer
            :links="itemsOf(block)"
            :poster="block.data?.poster || ''"
            :title="block.data?.title || page.title || ''"
            hide-title
          />
        </div>
      </template>

      <!-- 图片画廊 -->
      <template v-else-if="block.type === 'images' && itemsOf(block).length">
        <h2 class="cp-title">🖼️ 图片</h2>
        <div class="cp-gallery" :style="{ '--cp-cols': imageColumns(block) }">
          <button v-for="(img, j) in itemsOf(block)" :key="j" class="cp-image" @click="openLink(img.url)">
            <img :src="img.url" :alt="img.caption || `图片 ${j + 1}`" loading="lazy" />
            <span v-if="img.caption">{{ img.caption }}</span>
          </button>
        </div>
      </template>

      <!-- 轮播图：自定义说明 + 横屏 / 竖屏 -->
      <template v-else-if="block.type === 'carousel' && itemsOf(block).length">
        <Carousel
          :title="block.data?.title || '轮播图'"
          :orientation="carouselOrientation(block)"
          :items="itemsOf(block)"
        />
      </template>

      <!-- 广告位：选用已有广告时用其实时数据，否则显示填入的快照 -->
      <template v-else-if="block.type === 'ad' && adHasContent(block)">
        <div class="cp-ad-custom">
          <div v-if="adView(block).image" class="cp-ad-img">
            <img :src="adView(block).image" :alt="adView(block).title || '广告图片'" loading="lazy" />
          </div>
          <div class="cp-ad-body">
            <span class="cp-ad-badge">广告</span>
            <h3 v-if="adView(block).title">{{ adView(block).title }}</h3>
            <p v-if="adView(block).desc">{{ adView(block).desc }}</p>
            <button v-if="adView(block).buttonUrl && adView(block).buttonLabel"
              @click="adOpen(block)">{{ adView(block).buttonLabel }} ↗</button>
          </div>
        </div>
      </template>
      <!-- 评论区：复用公共评论组件，按页面 id 关联；预览时页面尚未保存则不渲染 -->
      <template v-else-if="block.type === 'comment'">
        <div v-if="page?._id" class="cp-comments">
          <h2 v-if="block.data?.title" class="cp-title">💬 {{ block.data.title }}</h2>
          <CommentSection target-type="customPage" :target-id="page._id" />
        </div>
        <div v-else class="cp-hint">保存页面后即可在这里显示评论区</div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.custom-page-renderer { max-width: 1080px; margin: 0 auto; padding: 22px 18px 40px; }
.cp-block { margin-bottom: 20px; }
.cp-block:empty { display: none; }
.cp-title { font-size: 17px; margin: 0 0 12px; }
.cp-netdisk-count { font-size: 12px; font-weight: 400; color: var(--text-soft); margin-left: 6px; }
.cp-comments { padding: 18px; border-radius: 16px; border: 1px solid var(--border); background: var(--card); }
.cp-hint { padding: 18px; font-size: 13px; color: var(--text-soft); text-align: center; border: 1px dashed var(--border); border-radius: 16px; }
.cp-panel {
  padding: 18px; border-radius: 16px; border: 1px solid var(--border); background: var(--card);
}

.cp-hero {
  display: flex; gap: 18px; align-items: center; padding: 22px;
  border-radius: 18px; border: 1px solid var(--border);
  background: linear-gradient(120deg, var(--accent-soft), var(--card));
}
.cp-hero-cover { flex: 0 0 220px; width: 220px; height: 140px; border-radius: 12px; overflow: hidden; background: var(--bg-soft); }
.cp-hero-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cp-hero-body { flex: 1; min-width: 0; }
.cp-hero-body h1 { margin: 0 0 8px; font-size: 26px; line-height: 1.3; }
.cp-hero-body p { margin: 0 0 14px; font-size: 14px; color: var(--text-soft); line-height: 1.7; }
.cp-hero-btn {
  cursor: pointer; padding: 8px 16px; border: 0; border-radius: 10px;
  color: #fff; font-size: 13px; font-weight: 600; background: var(--accent);
}

.cp-md {
  font-size: 15px; line-height: 1.85; color: var(--text); overflow-wrap: anywhere;
  padding: 22px; border-radius: 16px; border: 1px solid var(--border); background: var(--card);
}
.cp-md :deep(h1), .cp-md :deep(h2), .cp-md :deep(h3), .cp-md :deep(h4) { margin: 20px 0 8px; color: var(--accent); line-height: 1.4; }
.cp-md :deep(p) { margin: 10px 0; }
.cp-md :deep(ul), .cp-md :deep(ol) { margin: 10px 0; padding-left: 24px; }
.cp-md :deep(li) { margin: 4px 0; }
.cp-md :deep(blockquote) { margin: 12px 0; padding: 8px 14px; border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: 0 8px 8px 0; }
.cp-md :deep(code) { padding: 2px 6px; border-radius: 5px; background: var(--bg-soft); color: var(--accent); font-size: 0.92em; }
.cp-md :deep(pre) { background: var(--bg-soft); padding: 12px; border-radius: 10px; overflow: auto; }
.cp-md :deep(a) { color: var(--accent); text-decoration: underline; }
.cp-md :deep(img) { max-width: 100%; border-radius: 10px; }

.cp-links { display: flex; flex-direction: column; gap: 10px; }
.cp-link {
  display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; cursor: pointer;
  padding: 12px 14px; border: 1px solid var(--border); border-radius: 12px;
  background: var(--card); color: var(--text); transition: border-color 0.15s, transform 0.15s;
}
.cp-link:hover { border-color: var(--accent); transform: translateX(2px); }
/* 标签/描述/域名都是后台自由文本:各自可收缩并单行省略,不挤占箭头 */
.cp-link-label { flex: 0 1 auto; min-width: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cp-link small { flex: 1 1 auto; min-width: 0; font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cp-link-host { flex: 0 1 auto; min-width: 0; margin-left: auto; font-size: 11.5px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cp-link-go { flex: none; color: var(--accent); font-size: 14px; }

.cp-ad-custom {
  display: flex; gap: 16px; align-items: center; padding: 16px;
  border-radius: 16px; border: 1px solid var(--border);
  background: linear-gradient(120deg, var(--accent-soft), var(--card));
}
.cp-ad-img { flex: 0 0 240px; width: 240px; height: 150px; border-radius: 12px; overflow: hidden; background: var(--bg-soft); }
.cp-ad-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cp-ad-body { flex: 1; min-width: 0; position: relative; padding-right: 34px; }
.cp-ad-badge {
  position: absolute; top: 0; right: 0; padding: 3px 8px; border-radius: 999px;
  font-size: 10.5px; color: var(--text-soft); border: 1px solid var(--border); background: var(--card);
}
.cp-ad-body h3 { margin: 0 0 8px; font-size: 18px; }
.cp-ad-body p { margin: 0 0 12px; font-size: 13px; line-height: 1.7; color: var(--text-soft); }
.cp-ad-body button {
  cursor: pointer; padding: 7px 15px; border: 0; border-radius: 10px;
  color: #fff; font-size: 12.5px; font-weight: 600; background: var(--accent);
}
.cp-gallery { display: grid; gap: 12px; grid-template-columns: repeat(var(--cp-cols), minmax(0, 1fr)); }
.cp-image {
  display: flex; flex-direction: column; gap: 6px; padding: 0; border: 1px solid var(--border);
  border-radius: 12px; overflow: hidden; background: var(--card); color: var(--text); cursor: pointer; text-align: left;
}
.cp-image img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; background: var(--bg-soft); }
.cp-image span { padding: 8px 10px; font-size: 12px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

@media (max-width: 640px) {
  .custom-page-renderer { padding: 14px 12px 30px; }
  .cp-hero { flex-direction: column; align-items: flex-start; padding: 16px; }
  .cp-hero-cover { flex: none; width: 100%; height: auto; aspect-ratio: 16 / 9; }
  .cp-hero-body h1 { font-size: 21px; }
  .cp-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cp-ad-custom { flex-direction: column; align-items: stretch; }
  .cp-ad-img { flex: none; width: 100%; height: auto; aspect-ratio: 16 / 9; }
}
</style>
