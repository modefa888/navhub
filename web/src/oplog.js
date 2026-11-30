// 管理面板「添加记录」:记录每次新增操作,支持一键回撤(数据仅存本机 localStorage)
import { ref } from 'vue';

const KEY = 'navhub_add_log';
const MAX = 100;

function read() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export const oplog = ref(read());

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(oplog.value));
  } catch {
    /* 隐私模式/存储已满时忽略 */
  }
}

/**
 * 新增一条记录
 * entry: { kind: 'site'|'cat'|'ad'|'import', label, detail, ids?: [站点/广告 id], catIds?: [分类 id] }
 */
export function pushLog(entry) {
  const rec = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ts: Date.now(),
    undone: false,
    ids: [],
    catIds: [],
    ...entry,
  };
  oplog.value = [rec, ...oplog.value].slice(0, MAX);
  persist();
  return rec;
}

// 标记为已回撤(保留记录,方便查看历史)
export function markUndone(id) {
  oplog.value = oplog.value.map((r) => (r.id === id ? { ...r, undone: true, undoneAt: Date.now() } : r));
  persist();
}

export function clearLog() {
  oplog.value = [];
  persist();
}
