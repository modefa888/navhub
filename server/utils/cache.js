// 公共数据内存缓存:公共 GET 接口在 TTL 内直接返回缓存,不再查库;
// 所有后台写操作(增删改/排序/导入)按前缀精准失效,保证"改完即生效"。
// 适用场景:单进程部署。若未来多实例部署需换成共享缓存(如 Redis)。
const MAX_ENTRIES = 200; // 容量上限,防止搜索等动态 key 无限增长
const DEFAULT_TTL = 5 * 60 * 1000; // 5 分钟;计数类数据(点击/点赞)最多滞后一个 TTL

const store = new Map(); // key -> { value, expiresAt }

export function cacheGet(key) {
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

export function cacheSet(key, value, ttlMs = DEFAULT_TTL) {
  if (!store.has(key) && store.size >= MAX_ENTRIES) {
    store.delete(store.keys().next().value); // 淘汰最早写入的条目
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
}

// 清除指定前缀的缓存;不带前缀则全清
export function cacheClear(prefix = '') {
  for (const k of store.keys()) {
    if (!prefix || k.startsWith(prefix)) store.delete(k);
  }
}
