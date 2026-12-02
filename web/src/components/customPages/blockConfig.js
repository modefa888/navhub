// 自定义页面区块的前端配置：组件库、默认数据与列表摘要。
// 后端 server/utils/customPageBlocks.js 有对应的白名单与清洗，两侧 type 必须同步。

// 与后端 server/utils/customPageBlocks.js 的 AD_POSITIONS 保持同步
export const AD_POSITIONS = ['banner', 'inline', 'sidebar', 'footer', 'detail', 'detailL', 'detailR', 'appinline', 'categoryL', 'categoryR'];
// 文案与 AdminPanel.vue 的 POS_LABEL 保持一致，避免两处叫法不同
export const AD_POSITION_LABELS = {
  banner: '首页横幅', inline: '分类之间', sidebar: '侧栏', footer: '页脚上方',
  detail: '详情页通栏', detailL: '⬅️ 详情页左侧（宽屏竖幅）', detailR: '➡️ 详情页右侧（宽屏竖幅）',
  appinline: 'APP 区块之间', categoryL: '⬅️ 分类页左侧（宽屏竖幅）', categoryR: '➡️ 分类页右侧（宽屏竖幅）',
};
export const CAROUSEL_ORIENTATIONS = ['landscape', 'portrait'];

export const BLOCK_CONFIG = {
  hero: {
    label: '头部横幅',
    icon: '🖼️',
    desc: '标题、简介、封面与跳转按钮',
    defaultData: () => ({ title: '', subtitle: '', cover: '', buttonLabel: '', buttonUrl: '' }),
    summary: (d) => d?.title || '未填写标题',
  },
  markdown: {
    label: '富文本',
    icon: '📝',
    desc: 'Markdown 正文，支持标题/列表/引用',
    defaultData: () => ({ content: '' }),
    summary: (d) => (d?.content || '未填写内容').replace(/\s+/g, ' ').slice(0, 40),
  },
  links: {
    label: '链接卡片',
    icon: '🔗',
    desc: '一组可点击的链接，可写说明',
    defaultData: () => ({ items: [{ label: '', url: '', desc: '' }] }),
    summary: (d) => `${(d?.items || []).filter((x) => x?.url).length} 个链接`,
  },
  netdisk: {
    label: '网盘资源',
    icon: '📦',
    desc: '网盘链接卡片，支持提取码',
    defaultData: () => ({ items: [{ label: '百度网盘', url: '', code: '' }] }),
    summary: (d) => `${(d?.items || []).filter((x) => x?.url).length} 个网盘`,
  },
  player: {
    label: '播放器',
    icon: '▶️',
    desc: 'm3u8 / mp4 直链，页内播放或卡片展示',
    defaultData: () => ({ title: '', poster: '', hideTitle: false, items: [{ label: '在线播放', url: '' }] }),
    summary: (d) => `${(d?.items || []).filter((x) => x?.url).length} 条播放链接`,
  },
  images: {
    label: '图片画廊',
    icon: '🖼︎',
    desc: '多张图片网格展示，可写图注',
    defaultData: () => ({ columns: 3, items: [{ url: '', caption: '' }] }),
    summary: (d) => `${(d?.items || []).filter((x) => x?.url).length} 张图片`,
  },
  carousel: {
    label: '轮播图',
    icon: '🎞️',
    desc: '居中轮播，每张可写说明，支持横屏 / 竖屏',
    defaultData: () => ({
      title: '轮播图', orientation: 'landscape',
      items: [{ url: '', caption: '' }],
    }),
    summary: (d) => `${(d?.items || []).filter((x) => x?.url).length} 张轮播 · ${d?.orientation === 'portrait' ? '竖屏' : '横屏'}`,
  },
  ad: {
    label: '广告位',
    icon: '📣',
    desc: '自定义广告内容，或按广告位置挑选已有广告',
    defaultData: () => ({
      mode: 'custom', position: 'banner', adId: '',
      title: '', desc: '', image: '', buttonLabel: '', buttonUrl: '',
    }),
    summary: (d) => {
      const existing = d?.mode === 'existing' || (!d?.mode && d?.adId);
      if (existing) return `已有广告：${d?.title || (d?.position || '未选择')}`;
      return d?.title || '自定义广告';
    },
  },
  comment: {
    label: '评论模块',
    icon: '💬',
    desc: '复用公共评论区，访客可留言与回复（跟随全局评论设置）',
    defaultData: () => ({ title: '评论区' }),
    summary: (d) => d?.title || '评论区',
  },
};

export const BLOCK_TYPES = Object.keys(BLOCK_CONFIG);

let seq = 0;
export function createBlock(type) {
  const meta = BLOCK_CONFIG[type];
  if (!meta) return null;
  seq += 1;
  return {
    id: `b-${Date.now().toString(36)}-${seq}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    data: meta.defaultData(),
  };
}

export function normalizeBlocks(list) {
  return (Array.isArray(list) ? list : [])
    .filter((b) => b && BLOCK_CONFIG[b.type])
    .slice(0, 60)
    .map((b, i) => {
      const saved = b.data && typeof b.data === 'object' ? b.data : {};
      const data = { ...BLOCK_CONFIG[b.type].defaultData(), ...saved };
      // 旧版广告数据只有 adId 没有 mode，打开编辑时仍按“已存在”展示
      if (b.type === 'ad' && !saved.mode && saved.adId) data.mode = 'existing';
      return { id: String(b.id || `block-${i + 1}`), type: b.type, data };
    });
}
