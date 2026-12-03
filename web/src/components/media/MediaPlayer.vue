<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import Hls from 'hls.js';
import { api } from '../../api.js';

// 影视详情页内置播放器:支持 m3u8(HLS)/mp4 等直链,非直链由详情页资源卡片打开
const props = defineProps({
  links: { type: Array, default: () => [] },
  poster: { type: String, default: '' },
  title: { type: String, default: '' },
  hideTitle: { type: Boolean, default: false }, // 文章播放模块:只显示当前播放链接的名称
  mediaId: { type: String, default: '' },
});
const emit = defineEmits(['open-link']);

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const videoEl = ref(null);
const wrapEl = ref(null);
const activeIdx = ref(0);
const playing = ref(false);
const loading = ref(false);
const waiting = ref(false);
const muted = ref(false);
const volume = ref(0.8);
const rate = ref(1);
const current = ref(0);
const duration = ref(0);
const buffered = ref(0);
const errorMsg = ref('');
const isFullscreen = ref(false);
const speedOpen = ref(false);
const rotation = ref(0);       // 画面旋转角度:0 / 90 / 180 / 270
const manualSeek = ref(false); // 手动点进度条时抑制等待态,避免卡顿错觉

let hls = null;
let tracked = new Set();
let frag = 0;
let errored = false;
let manualSeekTimer = null;

function isPlayable(url) {
  const s = String(url || '').trim().toLowerCase();
  return /\.m3u8(\?|$)/.test(s) || /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|$)/.test(s) || s.startsWith('blob:');
}
const playable = computed(() =>
  props.links
    .map((l, i) => ({ ...l, origin: i, ok: isPlayable(l?.url) }))
    .filter((l) => l.ok && l.url)
);
const activeLink = computed(() => playable.value[activeIdx.value] || null);
const canPlay = computed(() => Boolean(activeLink.value));
const progress = computed(() => (duration.value ? Math.min(100, (current.value / duration.value) * 100) : 0));
const bufferPct = computed(() => (duration.value ? Math.min(100, (buffered.value / duration.value) * 100) : 0));
const videoClass = computed(() => `rot-${rotation.value}`);
const posterOk = ref(true);

function fmt(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${p(h)}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

function teardown() {
  if (hls) { hls.destroy(); hls = null; }
  clearTimeout(manualSeekTimer);
  manualSeek.value = false;
  const v = videoEl.value;
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  playing.value = false;
  waiting.value = false;
  loading.value = false;
  current.value = 0;
  duration.value = 0;
  buffered.value = 0;
}

function trackOnce(link) {
  if (!props.mediaId || !link?.url || tracked.has(link.url)) return;
  tracked.add(link.url);
  api.mediaClick(props.mediaId).then((r) => {
    // 交给详情页同步计数;失败不影响播放
    if (r && typeof r.clicks === 'number') emit('open-link', { tracked: r.clicks });
  }).catch(() => {});
}

function loadSource(autoPlay = true) {
  const v = videoEl.value;
  const link = activeLink.value;
  if (!v || !link) return;
  if (hls) { hls.destroy(); hls = null; }
  errored = false;
  errorMsg.value = '';
  waiting.value = false;
  clearTimeout(manualSeekTimer);
  manualSeek.value = false;
  v.pause();
  current.value = 0;
  duration.value = 0;
  buffered.value = 0;
  loading.value = true;
  const url = link.url;

  const start = () => {
    loading.value = false;
    if (!autoPlay) return;
    v.play().catch(() => { /* 浏览器可能拦截自动播放,用户点播放按钮即可 */ });
    trackOnce(link);
  };

  if (/\.m3u8(\?|$)/i.test(url)) {
    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
        backBufferLength: 60,
        manifestLoadingMaxRetry: 2,
        levelLoadingMaxRetry: 2,
        fragLoadingMaxRetry: 2,
      });
      hls.loadSource(url);
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, start);
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data?.fatal) {
          loading.value = false;
          waiting.value = false;
          errored = true;
          hls?.destroy();
          hls = null;
          errorMsg.value = data.type === 'networkError'
            ? '线路加载失败,可能是跨域或网络限制'
            : '播放出错,请尝试切换线路';
        }
      });
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari 原生 HLS
      v.src = url;
      v.addEventListener('loadedmetadata', start, { once: true });
      v.load();
    } else {
      loading.value = false;
      errored = true;
      errorMsg.value = '当前浏览器不支持 HLS 播放';
    }
  } else {
    v.src = url;
    v.addEventListener('loadeddata', start, { once: true });
    v.addEventListener('error', () => {
      loading.value = false;
      errored = true;
      errorMsg.value = '视频加载失败,请检查链接或切换线路';
    }, { once: true });
    v.load();
  }
}

function select(index) {
  // 参数始终是原始 links 的下标;非直链返回 false,由调用方决定外链打开
  const mapped = playable.value.findIndex((p) => p.origin === index);
  if (mapped < 0) return false;
  activeIdx.value = mapped;
  nextTick(() => loadSource(true));
  return true;
}
// 详情页「立即播放」用:播放第一条可在线播放的线路
function playFirst() {
  if (!playable.value.length) return false;
  return select(playable.value[0].origin);
}
defineExpose({ select, playFirst });

function togglePlay() {
  const v = videoEl.value;
  if (!v || !canPlay.value) return;
  if (errored) { loadSource(true); return; }
  if (v.paused) {
    v.play().then(() => trackOnce(activeLink.value)).catch(() => {});
  } else {
    v.pause();
  }
}
function seekTo(target) {
  const v = videoEl.value;
  if (!v || !Number.isFinite(v.duration)) return;
  const t = Math.min(Math.max(0, target), v.duration);
  // 先更新进度显示,再跳转;手动 seek 期间不显示等待 spinner
  manualSeek.value = true;
  current.value = t;
  try {
    if (typeof v.fastSeek === 'function') v.fastSeek(t);
    else v.currentTime = t;
  } catch {
    v.currentTime = t;
  }
  clearTimeout(manualSeekTimer);
  manualSeekTimer = setTimeout(() => { manualSeek.value = false; }, 1200);
}
function seek(step) {
  const v = videoEl.value;
  if (v) seekTo((Number.isFinite(v.currentTime) ? v.currentTime : 0) + step);
}
function onProgress(e) {
  const v = videoEl.value;
  if (!v || !v.duration) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  seekTo(ratio * v.duration);
}
function rotate() {
  rotation.value = (rotation.value + 90) % 360;
}
function onVolume(e) {
  const v = videoEl.value;
  if (!v) return;
  volume.value = Number(e.target.value);
  v.volume = volume.value;
  v.muted = volume.value === 0;
  muted.value = v.muted;
}
function toggleMute() {
  const v = videoEl.value;
  if (!v) return;
  v.muted = !v.muted;
  muted.value = v.muted;
}
function setRate(r) {
  rate.value = r;
  speedOpen.value = false;
  if (videoEl.value) videoEl.value.playbackRate = r;
}
function toggleFullscreen() {
  const el = wrapEl.value;
  if (!el) return;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else el.requestFullscreen?.();
}
function onTimeUpdate() {
  const v = videoEl.value;
  if (!v) return;
  // 手动 seek 时保持目标进度,等 seeked 再同步真实时间,避免进度条回跳
  if (!manualSeek.value) current.value = v.currentTime;
  if (v.buffered?.length) {
    buffered.value = v.buffered.end(v.buffered.length - 1);
  }
}
function onMeta() { if (videoEl.value) duration.value = videoEl.value.duration || 0; }
function onPlay() { playing.value = true; waiting.value = false; }
function onPause() { playing.value = false; }
function onWaiting() { if (!manualSeek.value) waiting.value = true; }
function onPlaying() { waiting.value = false; }
function onSeeked() {
  clearTimeout(manualSeekTimer);
  manualSeek.value = false;
  waiting.value = false;
  if (videoEl.value) current.value = videoEl.value.currentTime;
}
function onEnded() { playing.value = false; }
function onFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement && document.fullscreenElement === wrapEl.value);
}
function onKey(e) {
  if (!wrapEl.value || !wrapEl.value.contains(document.activeElement)) return;
  if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); seek(5); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(-5); }
  else if (e.key === 'f') toggleFullscreen();
}

watch(() => props.links, () => {
  tracked = new Set();
  activeIdx.value = 0;
  teardown();
  if (playable.value.length) nextTick(() => loadSource(false));
});
onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  window.addEventListener('keydown', onKey);
  nextTick(() => { if (playable.value.length) loadSource(false); });
});
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  window.removeEventListener('keydown', onKey);
  clearTimeout(manualSeekTimer);
  teardown();
});
</script>

<template>
  <div ref="wrapEl" class="media-player" :class="{ fullscreen: isFullscreen, paused: !playing }" tabindex="0">
    <div class="stage">
      <video
        ref="videoEl"
        playsinline
        webkit-playsinline
        preload="metadata"
        :class="videoClass"
        :poster="poster || null"
        @click="togglePlay"
        @timeupdate="onTimeUpdate"
        @loadedmetadata="onMeta"
        @durationchange="onMeta"
        @progress="onTimeUpdate"
        @seeked="onSeeked"
        @play="onPlay"
        @pause="onPause"
        @waiting="onWaiting"
        @playing="onPlaying"
        @ended="onEnded"
      />

      <div v-if="canPlay" class="player-top">
        <span v-if="!hideTitle" class="top-title">{{ title || '在线播放' }}</span>
        <span v-if="!hideTitle" class="top-ep">{{ activeLink?.label || '第01集' }}</span>
        <span v-else class="top-ep solo">{{ activeLink?.label || '在线播放' }}</span>
      </div>

      <div v-if="!canPlay" class="cover error-cover">
        <b>暂无可在线播放的直链</b>
        <span>可点下方资源卡片打开</span>
      </div>
      <div v-else-if="errored" class="cover error-cover">
        <b>⚠️ {{ errorMsg }}</b>
        <div class="cover-ops">
          <button class="pv-btn" @click="loadSource(true)">重试</button>
        </div>
      </div>
      <div v-else-if="!playing && current === 0" class="cover start-cover" @click="togglePlay">
        <span class="start-glow" />
        <button class="big-play" title="播放" tabindex="-1">▶</button>
        <div class="start-meta">
          <b>{{ hideTitle ? (activeLink?.label || '点击播放') : (title || '点击播放') }}</b>
          <span>{{ hideTitle ? '点击播放' : `${activeLink?.label || '开始观看'} · 点击播放` }}</span>
        </div>
      </div>
      <div v-if="loading || waiting" class="spinner" aria-label="加载中" />

      <div v-if="canPlay" class="controls">
        <div class="bar" @click="onProgress">
          <div class="bar-buffered" :style="{ width: bufferPct + '%' }" />
          <div class="bar-played" :style="{ width: progress + '%' }" />
          <i class="bar-knob" :style="{ left: progress + '%' }" />
        </div>
        <div class="ctrl-row">
          <button class="cbtn" :title="playing ? '暂停' : '播放'" @click="togglePlay">{{ playing ? '⏸' : '▶' }}</button>
          <button class="cbtn seek" title="后退 5 秒" @click="seek(-5)">⏪<small>5</small></button>
          <button class="cbtn seek" title="快进 5 秒" @click="seek(5)">⏩<small>5</small></button>
          <span class="time">{{ fmt(current) }} / {{ fmt(duration) }}</span>
          <button class="cbtn" :title="muted ? '取消静音' : '静音'" @click="toggleMute">{{ muted || volume === 0 ? '🔇' : '🔊' }}</button>
          <input class="vol" type="range" min="0" max="1" step="0.05" :value="volume" title="音量" @input="onVolume" />
          <div class="speed-wrap">
            <button class="cbtn rate" title="倍速" @click="speedOpen = !speedOpen">{{ rate }}x</button>
            <div v-if="speedOpen" class="speed-menu">
              <button v-for="r in RATES" :key="r" :class="{ on: r === rate }" @click="setRate(r)">{{ r }}x</button>
            </div>
          </div>
          <button class="cbtn rotate" :title="`旋转画面(${rotation}°)`" @click="rotate">⟳</button>
          <button class="cbtn" :title="isFullscreen ? '退出全屏' : '全屏'" @click="toggleFullscreen">{{ isFullscreen ? '⤡' : '⛶' }}</button>
        </div>
      </div>
    </div>

    <div v-if="playable.length > 1" class="episodes">
      <div class="ep-head">
        <span class="ep-label">选集 / 线路</span>
        <span class="ep-count">{{ playable.length }} 集</span>
      </div>
      <div class="ep-list">
        <button
          v-for="(l, i) in playable" :key="l.origin"
          class="ep" :class="{ on: i === activeIdx }"
          :title="l.url"
          @click="select(l.origin)"
        >{{ l.label || `第${i + 1}集` }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.media-player {
  border-radius: 18px; overflow: hidden; border: 1px solid var(--border);
  background: var(--card); box-shadow: var(--shadow); outline: none;
}
.media-player.fullscreen {
  border-radius: 0; display: flex; flex-direction: column; justify-content: center;
  height: 100%; background: #050812;
}
.stage {
  position: relative; width: auto; margin: 8px; border-radius: 12px; overflow: hidden;
  aspect-ratio: 16 / 9; background: #050812;
}
.fullscreen .stage { flex: 1; min-height: 0; margin: 0; border-radius: 0; aspect-ratio: auto; }
video {
  position: absolute; inset: 0; margin: auto; display: block; object-fit: contain; background: #050812;
  width: 100%; height: 100%;
  transition: transform 0.25s ease, width 0.25s ease, height 0.25s ease;
}
/* 旋转 90/270 时缩小布局盒,旋转后正好占满舞台高度并居中留黑边 */
video.rot-90, video.rot-270 { width: 56.25%; height: 56.25%; }
video.rot-90 { transform: rotate(90deg); }
video.rot-180 { transform: rotate(180deg); }
video.rot-270 { transform: rotate(270deg); }

/* 顶部信息条:标题 / 当前集,不干扰播放区域 */
.player-top {
  position: absolute; z-index: 4; top: 0; left: 0; right: 0;
  display: flex; align-items: center; gap: 8px; padding: 14px 14px 34px;
  background: linear-gradient(rgba(2, 5, 14, 0.76), transparent);
  color: #fff; opacity: 0; transition: opacity 0.2s; pointer-events: none;
}
.media-player:hover .player-top, .media-player:focus-within .player-top, .paused .player-top { opacity: 1; }
.top-title { font-size: 12.5px; font-weight: 600; max-width: 58%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.top-ep { font-size: 11px; padding: 3px 8px; border-radius: 999px; background: rgba(255, 255, 255, 0.16); white-space: nowrap; }
.top-ep.solo { font-size: 12.5px; font-weight: 600; max-width: 80%; overflow: hidden; text-overflow: ellipsis; }
.cover {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: #e8edf7; text-align: center; padding: 18px;
  background: linear-gradient(160deg, rgba(11, 16, 32, 0.72), rgba(5, 8, 18, 0.94));
}
.start-cover { cursor: pointer; }
.start-glow {
  position: absolute; width: 210px; height: 210px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, color-mix(in srgb, var(--accent, #6c7bff) 38%, transparent), transparent 68%);
  filter: blur(6px);
}
.big-play {
  position: relative; z-index: 1; width: 74px; height: 74px; border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.55);
  background: linear-gradient(135deg, var(--accent, #6c7bff), var(--accent-2, #9a7bff));
  color: #fff; font-size: 26px; cursor: pointer;
  display: flex; align-items: center; justify-content: center; padding-left: 5px;
  box-shadow: 0 12px 32px color-mix(in srgb, var(--accent, #6c7bff) 38%, transparent);
  transition: transform 0.2s, box-shadow 0.2s;
}
.big-play::before {
  content: ''; position: absolute; inset: -7px; border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.24);
}
.start-cover:hover .big-play { transform: scale(1.07); box-shadow: 0 16px 40px color-mix(in srgb, var(--accent, #6c7bff) 52%, transparent); }
.start-meta {
  position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; gap: 4px;
  padding: 10px 18px; border-radius: 12px; background: rgba(5, 8, 18, 0.46); backdrop-filter: blur(6px);
}
.cover b { font-size: 15px; }
.start-meta b { font-size: 15px; }
.start-meta span { font-size: 11.5px; color: #aab4c8; }
.cover span { font-size: 12px; color: #aab4c8; }
.cover-ops { display: flex; gap: 8px; }
.pv-btn {
  padding: 6px 14px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(255, 255, 255, 0.12); color: #fff; font-size: 12px; cursor: pointer;
}
.pv-btn:hover { background: rgba(255, 255, 255, 0.24); }
.spinner {
  position: absolute; top: 50%; left: 50%; width: 34px; height: 34px; margin: -17px 0 0 -17px;
  border: 3px solid rgba(255, 255, 255, 0.22); border-top-color: #fff; border-radius: 50%;
  animation: spin 0.8s linear infinite; pointer-events: none;
}
@keyframes spin { to { transform: rotate(360deg); } }
.controls {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 26px 14px 10px;
  background: linear-gradient(transparent, rgba(2, 5, 14, 0.92));
  opacity: 0; transition: opacity 0.2s;
}
.media-player:hover .controls, .media-player:focus-within .controls, .paused .controls { opacity: 1; }
.bar { position: relative; height: 6px; border-radius: 6px; background: rgba(255, 255, 255, 0.22); cursor: pointer; margin-bottom: 10px; }
.bar::before { content: ''; position: absolute; left: 0; right: 0; top: -9px; bottom: -9px; }
.bar-buffered, .bar-played { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 6px; pointer-events: none; }
.bar-buffered { background: rgba(255, 255, 255, 0.28); }
.bar-played { background: linear-gradient(90deg, var(--accent, #6c7bff), var(--accent-2, #9a7bff)); }
.bar-knob {
  position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%;
  background: #fff; pointer-events: none; transition: transform 0.15s;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent, #6c7bff) 35%, transparent);
}
.bar:hover .bar-knob { transform: scale(1.2); }
.ctrl-row { display: flex; align-items: center; gap: 6px; color: #eef2fb; }
.cbtn {
  flex: none; min-width: 30px; height: 30px; padding: 0 5px; border: none; border-radius: 8px;
  background: transparent; color: #eef2fb; font-size: 14px; cursor: pointer;
}
.cbtn:hover { background: rgba(255, 255, 255, 0.18); }
.cbtn.seek { position: relative; font-size: 15px; line-height: 1; }
.cbtn.seek small {
  position: absolute; right: 1px; bottom: 2px; font-size: 8px; font-weight: 700;
  color: #fff; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.cbtn.rotate { font-size: 17px; }
.time { font-size: 11.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.vol { width: 68px; accent-color: var(--accent, #6c7bff); }
.speed-wrap { position: relative; margin-left: auto; }
.cbtn.rate { font-size: 12px; font-weight: 600; }
.speed-menu {
  position: absolute; right: 0; bottom: 32px; z-index: 5; display: flex; flex-direction: column;
  padding: 4px; border-radius: 8px; background: rgba(10, 14, 28, 0.96); border: 1px solid rgba(255, 255, 255, 0.18);
}
.speed-menu button { padding: 5px 12px; border: none; border-radius: 5px; background: transparent; color: #eef2fb; font-size: 12px; cursor: pointer; white-space: nowrap; }
.speed-menu button:hover, .speed-menu button.on { background: var(--accent, #6c7bff); color: #fff; }
.episodes { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px 14px; background: var(--card); }
.ep-head { display: flex; align-items: center; gap: 8px; }
.ep-label { font-size: 12px; font-weight: 600; color: var(--text-soft); }
.ep-count {
  font-size: 10.5px; padding: 2px 8px; border-radius: 999px;
  color: var(--accent); background: var(--accent-soft);
}
.ep-list { display: flex; flex-wrap: wrap; gap: 7px; min-width: 0; max-height: 104px; overflow: auto; padding-right: 2px; }
.ep-list::-webkit-scrollbar { width: 5px; height: 5px; }
.ep-list::-webkit-scrollbar-thumb { border-radius: 5px; background: var(--border); }
.ep {
  padding: 6px 12px; border-radius: 9px; border: 1px solid var(--border); background: var(--bg-soft);
  color: var(--text); font-size: 12px; cursor: pointer; max-width: 160px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: border-color 0.18s, background 0.18s, transform 0.18s, box-shadow 0.18s;
}
.ep:hover { border-color: var(--accent); transform: translateY(-1px); }
.ep.on {
  color: #fff; border-color: transparent;
  background: linear-gradient(135deg, var(--accent, #6c7bff), var(--accent-2, #9a7bff));
  box-shadow: 0 4px 12px color-mix(in srgb, var(--accent, #6c7bff) 30%, transparent);
}
@media (max-width: 640px) {
  .vol { display: none; }
  .player-top { padding: 10px 10px 26px; }
  .cbtn.seek { min-width: 25px; padding: 0 2px; }
  .ep-list { max-height: 88px; }
  .ep { max-width: 38vw; }
}
</style>
