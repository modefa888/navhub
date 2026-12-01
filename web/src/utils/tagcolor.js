// 标签颜色:按文本哈希稳定取色,同一标签永远同色;色板为 600 级,亮暗主题均可读
const PALETTE = ['#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#4f46e5', '#db2777', '#7c3aed'];

export function tagColor(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
