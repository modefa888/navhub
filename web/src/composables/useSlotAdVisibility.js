import { reactive, watch } from 'vue';
import { store } from '../store.js';
import { isAdVisible } from './useAdClose.js';

// 图片广告预加载状态单例: id -> { url, status: 'loading' | 'loaded' | 'broken' }
// 独立广告位组件与外层容器(如分类页左右竖幅)共用这份状态:
//   1. 同一张图只探测一次,不会重复发请求;
//   2. 组件是否渲染、外层是否预留空列,判断口径完全一致。
const imgState = reactive({});

export function ensureAdImage(ad) {
  if (ad?.type !== 'image' || !ad.imageUrl) return;
  const id = ad._id;
  const url = ad.imageUrl;
  // 同一条广告换了图片地址时重新探测;地址没变则复用结果
  if (imgState[id]?.url === url) return;
  imgState[id] = { url, status: 'loading' };
  const probe = new Image();
  probe.onload = () => { if (imgState[id]?.url === url) imgState[id].status = 'loaded'; };
  probe.onerror = () => { if (imgState[id]?.url === url) imgState[id].status = 'broken'; };
  probe.src = url;
}

// 监听一批广告(支持 getter/ref),自动预加载其中的图片广告
export function watchAdImages(getAds) {
  return watch(getAds, (ads) => ads.forEach(ensureAdImage), { immediate: true });
}

export function adImageReady(ad) {
  return imgState[ad?._id]?.status === 'loaded';
}

// 真实 <img> 的 load/error 事件回写状态(预加载已成功时通常不会走到这里)
export function markAdImage(ad, ok) {
  if (imgState[ad?._id]?.url === ad.imageUrl) {
    imgState[ad._id].status = ok ? 'loaded' : 'broken';
  }
}

// 独立广告位单条可见性:图片加载成功才显示,文字/HTML 有内容即显示,被关闭的不显示
// closed 是"是否已关闭"谓词(与 useAdClose 的 isClosed 同义);默认用前台全局关闭状态
const defaultClosed = (ad) => !isAdVisible(ad);
export function slotAdVisible(ad, closed = defaultClosed) {
  if (!ad || closed(ad)) return false;
  if (ad.type === 'image') return !!ad.imageUrl && adImageReady(ad);
  if (ad.type === 'text') return !!ad.title;
  return ad.type === 'html';
}

// 某个独立广告位当前真正可见的广告(不含 card/appcard 模拟卡片)
export function visibleSlotAds(position, closed = defaultClosed) {
  return store.ads
    .filter((a) => a.position === position && a.type !== 'card' && a.type !== 'appcard')
    .filter((a) => slotAdVisible(a, closed));
}
