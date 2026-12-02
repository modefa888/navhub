// 自定义页面区块白名单与清洗（后端）。
// 前端 web/src/components/customPages/blockConfig.js 有一份对应的展示配置，两侧 type 必须同步。

export const CUSTOM_PAGE_BLOCK_TYPES = Object.freeze([
  'hero', 'markdown', 'links', 'netdisk', 'player', 'images', 'carousel', 'ad', 'comment',
]);

export const AD_POSITIONS = Object.freeze(['banner', 'inline', 'sidebar', 'footer', 'detail', 'detailL', 'detailR', 'appinline', 'categoryL', 'categoryR']);
export const CAROUSEL_ORIENTATIONS = Object.freeze(['landscape', 'portrait']);
const GENERIC_PROTOCOLS = ['http', 'https'];
const MEDIA_PROTOCOLS = ['http', 'https', 'magnet', 'ed2k', 'thunder'];

const cleanText = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanLong = (v, max = 10000) => String(v ?? '').trim().slice(0, max);

function cleanUrl(raw, protocols = GENERIC_PROTOCOLS, allowRelative = false) {
  const v = String(raw ?? '').trim().slice(0, 500);
  if (!v) return '';
  if (allowRelative && v.startsWith('/') && !v.startsWith('//')) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) {
    const protocol = v.slice(0, v.indexOf(':')).toLowerCase();
    return protocols.includes(protocol) ? v : '';
  }
  return `https://${v}`;
}

function cleanItems(list, mapper, max = 20) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list.slice(0, max)) {
    const value = mapper(item);
    if (value) out.push(value);
  }
  return out;
}

function cleanData(type, raw) {
  const d = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  switch (type) {
    case 'hero':
      return {
        title: cleanText(d.title, 120),
        subtitle: cleanText(d.subtitle, 500),
        cover: cleanUrl(d.cover, GENERIC_PROTOCOLS, true),
        buttonLabel: cleanText(d.buttonLabel, 30),
        buttonUrl: cleanUrl(d.buttonUrl, GENERIC_PROTOCOLS, true),
      };
    case 'markdown':
      return { content: cleanLong(d.content, 10000) };
    case 'links':
      return {
        items: cleanItems(d.items, (it) => {
          const url = cleanUrl(it?.url, GENERIC_PROTOCOLS, true);
          return url ? { label: cleanText(it?.label, 60) || '链接', url, desc: cleanText(it?.desc, 200) } : null;
        }),
      };
    case 'netdisk':
      return {
        items: cleanItems(d.items, (it) => {
          const url = cleanUrl(it?.url, MEDIA_PROTOCOLS, true);
          return url
            ? { label: cleanText(it?.label, 30) || '网盘下载', url, code: cleanText(it?.code, 20) }
            : null;
        }),
      };
    case 'player':
      return {
        title: cleanText(d.title, 120),
        poster: cleanUrl(d.poster, GENERIC_PROTOCOLS, true),
        hideTitle: d.hideTitle === true,
        items: cleanItems(d.items, (it) => {
          const url = cleanUrl(it?.url, MEDIA_PROTOCOLS, true);
          return url ? { label: cleanText(it?.label, 60) || '在线播放', url } : null;
        }),
      };
    case 'images': {
      const columns = Number(d.columns);
      return {
        columns: [2, 3, 4].includes(columns) ? columns : 3,
        items: cleanItems(d.items, (it) => {
          const url = cleanUrl(it?.url, GENERIC_PROTOCOLS, true);
          return url ? { url, caption: cleanText(it?.caption, 120) } : null;
        }, 30),
      };
    }
    case 'carousel':
      return {
        title: cleanText(d.title, 120),
        orientation: CAROUSEL_ORIENTATIONS.includes(d.orientation) ? d.orientation : 'landscape',
        items: cleanItems(d.items, (it) => {
          const url = cleanUrl(it?.url, GENERIC_PROTOCOLS, true);
          return url ? { url, caption: cleanText(it?.caption, 120) } : null;
        }, 30),
      };
    case 'ad': {
      const adId = cleanText(d.adId, 60);
      // 旧数据没有 mode：只要关联过广告就按“已有广告”处理，保证历史页面仍展示实时广告
      const mode = d.mode === 'custom' || d.mode === 'existing' ? d.mode : (adId ? 'existing' : 'custom');
      return {
        mode,
        position: AD_POSITIONS.includes(d.position) ? d.position : 'banner',
        adId: mode === 'existing' ? adId : '',
        title: cleanText(d.title, 120),
        desc: cleanText(d.desc, 300),
        image: cleanUrl(d.image, GENERIC_PROTOCOLS, true),
        buttonLabel: cleanText(d.buttonLabel, 30),
        buttonUrl: cleanUrl(d.buttonUrl, GENERIC_PROTOCOLS, true),
      };
    }
    case 'comment':
      return { title: cleanText(d.title, 60) || '评论区' };
    default:
      return {};
  }
}

/** 清洗整页区块：非法类型丢弃，数据按类型收敛，最多 60 块 */
export function cleanCustomPageBlocks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const [i, block] of list.slice(0, 60).entries()) {
    const type = String(block?.type || '');
    if (!CUSTOM_PAGE_BLOCK_TYPES.includes(type)) continue;
    out.push({
      id: cleanText(block.id, 60) || `block-${i + 1}`,
      type,
      data: cleanData(type, block.data),
    });
  }
  return out;
}

/** 标题/字段通用清洗，供路由复用 */
export const cleanPageText = cleanText;
