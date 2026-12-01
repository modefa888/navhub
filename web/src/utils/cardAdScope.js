// 卡片广告归属判断（只由每条广告的「卡片归属」下拉决定）：
//   home=仅首页网格,category=仅分类页网格,shared=该条卡片在首页和分类页都显示。
// 旧数据没有 scope 字段,按 'home' 处理,保持向后兼容。
export function cardAdOnPage(ad, page) {
  if (!ad) return false;
  const scope = ad.scope || 'home';
  if (scope === 'shared') return true;
  return scope === page;
}
