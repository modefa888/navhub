// 访客环境解析:把请求头里的 UA 拆成「设备 / 系统 / 浏览器」,并归一化真实 IP。
// 供评论后台展示「谁用什么设备从哪个 IP 发的」,全部离线解析,不依赖第三方。

const BOT_RE = /bot|spider|crawler|slurp|curl|wget|python-requests|headlesschrome|phantomjs|monitor|preview/i;

// 顺序敏感:内置浏览器(微信/钉钉等)要排在 Chrome/Safari 前面,否则会被内核 UA 抢先匹配
const BROWSER_RULES = [
  { key: 'wecom', name: '企业微信', re: /wxwork\/([\d.]+)/i, keepMinor: true },
  { key: 'wechat', name: '微信', re: /MicroMessenger\/([\d.]+)/i, keepMinor: true },
  { key: 'dingtalk', name: '钉钉', re: /DingTalk\/([\d.]+)/i, keepMinor: true },
  { key: 'alipay', name: '支付宝', re: /AlipayClient\/([\d.]+)/i, keepMinor: true },
  { key: 'weibo', name: '微博', re: /Weibo/i, noVer: true },
  { key: 'douyin', name: '抖音', re: /aweme|BytedanceWebview|Douyin/i, noVer: true },
  { key: 'qqbrowser', name: 'QQ 浏览器', re: /(?:MQQBrowser|QQBrowser)\/([\d.]+)/i, keepMinor: true },
  { key: 'uc', name: 'UC 浏览器', re: /UCBrowser\/([\d.]+)/i, keepMinor: true },
  { key: '360', name: '360 浏览器', re: /QihooBrowser|QHBrowser|360SE|360EE/i, noVer: true },
  { key: 'sogou', name: '搜狗浏览器', re: /MetaSr|SogouMobileBrowser/i, noVer: true },
  { key: 'edge', name: 'Edge', re: /(?:Edg|EdgA|EdgiOS)\/([\d.]+)/i },
  { key: 'opera', name: 'Opera', re: /(?:OPR|Opera[ /])\/([\d.]+)/i },
  { key: 'samsung', name: '三星浏览器', re: /SamsungBrowser\/([\d.]+)/i },
  { key: 'firefox', name: 'Firefox', re: /(?:Firefox|FxiOS)\/([\d.]+)/i },
  { key: 'chrome', name: 'Chrome', re: /(?:Chrome|CriOS|Chromium)\/([\d.]+)/i },
  { key: 'safari', name: 'Safari', re: /Version\/([\d.]+).*Safari/i },
  { key: 'ie', name: 'IE', re: /(?:MSIE |Trident\/.*rv:)([\d.]+)/i },
];

// 只保留主版本号,展示更清爽(如 "Chrome 131")
const major = (v = '') => String(v).replace(/_/g, '.').split('.')[0] || '';
// 内置浏览器版本差异有意义(微信 8.0 / 8.1),保留两位
const shortVer = (v = '') => String(v).replace(/_/g, '.').split('.').slice(0, 2).join('.');

function matchBrowser(ua) {
  for (const rule of BROWSER_RULES) {
    const m = ua.match(rule.re);
    if (!m) continue;
    const raw = m[1] || '';
    const ver = rule.noVer ? '' : (rule.keepMinor ? shortVer(raw) : major(raw));
    return { name: rule.name, version: ver, key: rule.key };
  }
  return { name: '', version: '', key: 'unknown' };
}

function matchOs(ua) {
  if (/HarmonyOS|OpenHarmony/i.test(ua)) return '鸿蒙';
  if (/Windows Phone/i.test(ua)) return 'Windows Phone';
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
  if (/Windows NT 6\.3/i.test(ua)) return 'Windows 8.1';
  if (/Windows NT 6\.2/i.test(ua)) return 'Windows 8';
  if (/Windows NT 6\.1/i.test(ua)) return 'Windows 7';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    const m = ua.match(/OS (\d+)[._](\d+)/);
    return m ? `iOS ${m[1]}.${m[2]}` : 'iOS';
  }
  if (/Android/i.test(ua)) {
    const m = ua.match(/Android\s?([\d.]+)/);
    return m ? `Android ${major(m[1])}` : 'Android';
  }
  if (/Mac OS X/i.test(ua)) {
    const m = ua.match(/Mac OS X (\d+)[._](\d+)/);
    return m ? `macOS ${m[1]}.${m[2]}` : 'macOS';
  }
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Ubuntu/i.test(ua)) return 'Ubuntu';
  if (/Linux/i.test(ua)) return 'Linux';
  return '';
}

function matchDevice(ua) {
  if (BOT_RE.test(ua)) return { key: 'bot', label: '机器人' };
  if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return { key: 'tablet', label: '平板' };
  }
  if (/Mobi|iPhone|iPod|Windows Phone|BlackBerry|Opera Mini|Android.*Mobile/i.test(ua)) {
    return { key: 'mobile', label: '手机' };
  }
  return { key: 'desktop', label: '电脑' };
}

// 解析 UA 为可存库 / 可展示的结构
export function describeClient(uaRaw = '') {
  const ua = String(uaRaw || '').slice(0, 500);
  if (!ua) return { ua: '', device: '', deviceKey: 'unknown', os: '', browser: '' };
  const device = matchDevice(ua);
  const os = matchOs(ua);
  const browser = matchBrowser(ua);
  return {
    ua,
    device: device.label,
    deviceKey: device.key,
    os,
    browser: browser.name ? `${browser.name}${browser.version ? ` ${browser.version}` : ''}` : '',
    browserKey: browser.key,
  };
}

// 真实 IP:优先反向代理头,去掉 IPv6 映射前缀
export function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = xff || req.headers['x-real-ip'] || req.ip || '';
  return String(raw).replace(/^::ffff:/i, '').slice(0, 64);
}

// 内网 / 本机地址:不查归属地(查了也是空)
export function isPrivateIp(ip = '') {
  const v = String(ip).trim();
  if (!v) return true;
  if (v === '::1' || v === 'localhost' || v.startsWith('127.') || v.startsWith('fe80:') || v.startsWith('fc') || v.startsWith('fd')) {
    return true;
  }
  const m = v.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // 运营商级 NAT
  return false;
}

// IP 归属地:尽力而为,失败就静默返回空(不影响评论发布)
const geoCache = new Map();

// 免费接口的运营商字段是英文,常见几家转成中文,其余不展示避免杂乱
const ISP_MAP = [
  [/China Telecom|CHINANET/i, '电信'],
  [/China Unicom|CNCGROUP/i, '联通'],
  [/China Mobile|CMNET/i, '移动'],
  [/CERNET/i, '教育网'],
  [/Alibaba|Aliyun/i, '阿里云'],
  [/Tencent/i, '腾讯云'],
  [/Huawei/i, '华为云'],
  [/Cloudflare/i, 'Cloudflare'],
  [/Google/i, 'Google'],
];
const ispLabel = (isp = '') => (ISP_MAP.find(([re]) => re.test(isp)) || [])[1] || '';

export async function lookupIpGeo(ip = '') {
  if (process.env.COMMENT_IP_GEO === 'off' || process.env.COMMENT_IP_GEO === '0') return '';
  if (!ip || isPrivateIp(ip)) return '';
  if (geoCache.has(ip)) return geoCache.get(ip);
  let text = '';
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName,city,isp`;
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    const d = await r.json();
    if (d?.status === 'success') {
      const area = [...new Set([d.country, d.regionName, d.city].filter(Boolean))];
      text = area.join(' ').slice(0, 80);
      const isp = ispLabel(d.isp);
      if (isp) text = `${text}${text ? ' · ' : ''}${isp}`;
    }
  } catch {
    return ''; // 查询失败不缓存,下次评论再试
  }
  if (text) {
    if (geoCache.size > 500) geoCache.clear();
    geoCache.set(ip, text);
  }
  return text;
}

// 省份解析缓存(与 geoCache 分开,key 相同避免重复查询)
const regionCache = new Map();

// 解析 IP 归属省份:返回 { country, province },失败返回 null
// 用于「地区分布」地图统计。regionName 对中国大陆是省/直辖市,对港澳台是地区名。
export async function lookupIpRegion(ip = '') {
  if (process.env.COMMENT_IP_GEO === 'off' || process.env.COMMENT_IP_GEO === '0') return null;
  if (!ip || isPrivateIp(ip)) return null;
  if (regionCache.has(ip)) return regionCache.get(ip);
  let result = null;
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(ip)}?lang=zh-CN&fields=status,country,regionName`;
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    const d = await r.json();
    if (d?.status === 'success') {
      result = { country: d.country || '', province: d.regionName || '' };
    }
  } catch {
    return null; // 查询失败不缓存
  }
  if (result) {
    if (regionCache.size > 5000) regionCache.clear();
    regionCache.set(ip, result);
  }
  return result;
}

export default { describeClient, clientIp, isPrivateIp, lookupIpGeo, lookupIpRegion };
