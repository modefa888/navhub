// 卡片广告在网站网格中的随机插入位置:一次页面会话内保持稳定,避免重渲染时卡片乱跳
const slots = new Map();

export function slotOf(id) {
  if (!slots.has(id)) slots.set(id, Math.random());
  return slots.get(id);
}
