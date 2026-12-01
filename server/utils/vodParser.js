// 视频 CMS 详情接口解析:把第三方 JSON 转成影视表单可直接使用的一组字段
// 目前只放行用户指定的 hongniuzy2 域名,避免被当成任意 URL 抓取代理

const ALLOWED_HOSTS = new Set(['www.hongniuzy2.com', 'hongniuzy2.com']);
const KNOWN_SUBS = ['科幻', '剧情', '动画', '国产剧', '日剧', '美剧', '自然', '人文'];

function text(v, max = 500) {
  return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}
function splitList(v) {
  return String(v ?? '')
    .split(/[,，、#]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}
function uniq(list) {
  return [...new Set(list.filter(Boolean))];
}

export function parseVodSourceUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) throw new Error('请填写视频接口地址');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('视频接口地址格式不正确');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('仅支持 http/https 接口地址');
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) throw new Error('仅支持 hongniuzy2.com 的视频接口');
  if (!url.pathname.startsWith('/api.php/provide/vod')) throw new Error('不是有效的视频详情接口');
  if (String(url.searchParams.get('ac') || '').toLowerCase() !== 'detail') throw new Error('接口参数 ac 必须为 detail');
  if (!url.searchParams.get('ids')?.trim()) throw new Error('视频接口缺少 ids 参数');
  return url.toString();
}

function guessType(item) {
  const raw = [item.type_name, item.vod_class, item.vod_tag].filter(Boolean).join(',');
  if (/记录|纪录|自然|人文|documentary/i.test(raw)) return { type: '纪录片', category: '纪录片' };
  if (/动漫|动画/i.test(raw)) return { type: '动漫', category: '热门电影', sub: '动画' };
  if (/综艺/i.test(raw)) return { type: '综艺', category: '剧集追更' };
  if (/剧|连续剧|国产|内地|日剧|美剧|韩剧/i.test(raw)) return { type: '电视剧', category: '剧集追更' };
  return { type: '电影', category: '热门电影' };
}

function guessSubcategory(item, category) {
  const words = [...splitList(item.vod_class), ...splitList(item.vod_tag), text(item.type_name, 30)];
  if (category === '纪录片') return words.find((w) => /自然|人文/.test(w)) || '';
  if (category === '热门电影') return words.find((w) => KNOWN_SUBS.includes(w)) || '';
  return words.find((w) => KNOWN_SUBS.includes(w)) || words.find((w) => /剧$/.test(w)) || '';
}

function parsePlayLinks(item) {
  const names = String(item.vod_play_from || '').split('$$$').map((s) => s.trim()).filter(Boolean);
  const blocks = String(item.vod_play_url || '').split('$$$').filter(Boolean);
  const groups = blocks.map((block, i) => {
    const lines = block.split('#').map((line) => {
      const at = line.indexOf('$');
      const label = at >= 0 ? line.slice(0, at) : '';
      const url = at >= 0 ? line.slice(at + 1) : line;
      return { label: text(label, 30), url: text(url, 500) };
    }).filter((x) => /^https?:\/\//i.test(x.url));
    return { name: names[i] || `线路${i + 1}`, lines };
  }).filter((g) => g.lines.length);

  const preferred = groups.find((g) => /m3u8/i.test(g.name) || g.lines.some((l) => /\.m3u8(?:[?#]|$)/i.test(l.url))) || groups[0];
  return (preferred?.lines || []).slice(0, 8).map((l) => ({
    label: l.label || '在线播放',
    url: l.url,
  }));
}

function parseScreenshots(item) {
  const raw = item.vod_pic_screenshot;
  if (Array.isArray(raw)) return raw.map((s) => text(s, 500)).filter(Boolean).slice(0, 12);
  return splitList(raw).map((s) => text(s, 500)).filter((s) => /^https?:\/\//i.test(s)).slice(0, 12);
}

export function normalizeVodItem(item) {
  const kind = guessType(item);
  const parsedPlayLinks = parsePlayLinks(item);
  const category = kind.category;
  const subcategory = kind.sub || guessSubcategory(item, category);
  const keywords = uniq([
    text(item.type_name, 12),
    ...splitList(item.vod_tag),
    ...splitList(item.vod_class),
  ]).filter((w) => w.length <= 12 && !/^(中国大陆|内地剧)$/.test(w)).slice(0, 8);

  const score = Number(item.vod_score || item.vod_douban_score || 0);
  const content = text(item.vod_content, 10000);
  const blurb = text(item.vod_blurb, 300);
  const isMovie = kind.type === '电影' || kind.type === '动漫';
  const status = isMovie || Number(item.vod_isend) === 1 ? '已完结' : '连载中';

  return {
    name: text(item.vod_name, 80),
    category,
    subcategory,
    type: kind.type,
    year: text(item.vod_year, 20),
    region: text(item.vod_area || item.vod_lang, 30),
    director: text(item.vod_director, 120),
    cast: text(item.vod_actor, 300),
    rating: score > 0 ? String(score) : '',
    duration: text(item.vod_duration, 30) || (!isMovie ? text(item.vod_remarks, 30) : ''),
    status,
    poster: text(item.vod_pic || item.vod_pic_thumb, 500),
    backdrop: text(item.vod_pic_slide || item.vod_pic, 500),
    description: blurb || content.slice(0, 300),
    details: content,
    // 解析到的 m3u8 直链只属于「直接当前页面播放」模块;
    // 分享链接 / 网盘链接由管理员独立填写,解析结果绝不写入,避免三类链接共用
    links: [],
    playLinks: parsedPlayLinks,
    usePlayer: true,
    screenshots: parseScreenshots(item),
    tags: keywords,
    enabled: true,
    sourceId: String(item.vod_id || ''),
    sourceName: text(item.type_name, 30),
  };
}
