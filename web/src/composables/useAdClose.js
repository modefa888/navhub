import { ref, watch } from 'vue';
import { store } from '../store.js';

// 广告关闭状态:按广告 id 记录关闭时间,1 小时后自动恢复显示
const CLOSE_TTL = 60 * 60 * 1000;
const CLOSED_KEY = 'navhub:closed-ads';

function loadClosedMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) || '{}');
    // 兼容旧版数组格式:以当前时间作为关闭时间迁移
    if (Array.isArray(raw)) return Object.fromEntries(raw.map((id) => [id, Date.now()]));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

// 模块级单例:所有广告位/模拟卡片共用同一份状态,避免各自轮询
const closedMap = ref(loadClosedMap());
const now = ref(Date.now());

function persistClosed() {
  try { localStorage.setItem(CLOSED_KEY, JSON.stringify(closedMap.value)); } catch { /* 隐私模式等 */ }
}
function pruneExpired() {
  let changed = false;
  const t = Date.now();
  for (const [id, ts] of Object.entries(closedMap.value)) {
    if (!ts || t - ts >= CLOSE_TTL) { delete closedMap.value[id]; changed = true; }
  }
  if (changed) persistClosed();
}
function refreshNow() { now.value = Date.now(); pruneExpired(); }

if (typeof document !== 'undefined') {
  setInterval(refreshNow, 30 * 1000);
  document.addEventListener('visibilitychange', refreshNow);
}

// 后台取消关闭按钮或删除广告后,清理本地残留的关闭记录
watch(
  () => store.ads,
  (ads) => {
    if (!ads.length) return;
    const valid = new Set(ads.filter((a) => a.closable).map((a) => a._id));
    let changed = false;
    for (const id of Object.keys(closedMap.value)) {
      if (!valid.has(id)) { delete closedMap.value[id]; changed = true; }
    }
    if (changed) persistClosed();
  }
);

// 前台是否可显示(不考虑预览模式);被关闭且未满 1 小时则返回 false
export function isAdVisible(ad) {
  if (!ad.closable) return true;
  const ts = closedMap.value[ad._id];
  return !ts || now.value - ts >= CLOSE_TTL;
}

/**
 * @param overrideRef 后台实时预览的广告数组 ref/computed;传 null 表示前台
 * 预览模式下关闭只影响当前预览,不写入 localStorage
 */
export function useAdClose(overrideRef = null) {
  const previewClosedIds = ref([]);
  if (overrideRef) {
    watch(() => overrideRef.value?.[0]?._id, () => { previewClosedIds.value = []; });
  }
  function isClosed(ad) {
    if (!ad.closable) return false;
    if (overrideRef?.value) return previewClosedIds.value.includes(ad._id);
    return !isAdVisible(ad);
  }
  function closeAd(ad) {
    if (overrideRef?.value) {
      if (!previewClosedIds.value.includes(ad._id)) previewClosedIds.value.push(ad._id);
      return;
    }
    pruneExpired();
    closedMap.value[ad._id] = Date.now();
    now.value = Date.now();
    persistClosed();
  }
  return { isClosed, closeAd };
}
