// 网盘卡片的服务商识别与复制文本，供详情页共用。
// APP / 影视详情页当前各自保留一份历史实现，这里先给图文详情页使用，避免第三份复制。

const NETDISK_PROVIDERS = [
  { test: /百度|baidu/i, name: '百度网盘', icon: '百', c1: '#60a5fa', c2: '#2563eb' },
  { test: /阿里|aliyun|alipan/i, name: '阿里云盘', icon: '阿', c1: '#38bdf8', c2: '#0284c7' },
  { test: /夸克|quark/i, name: '夸克网盘', icon: '夸', c1: '#a78bfa', c2: '#6d28d9' },
  { test: /迅雷|xunlei/i, name: '迅雷网盘', icon: '迅', c1: '#7dd3fc', c2: '#1d4ed8' },
  { test: /天翼|cloud\.189|189/i, name: '天翼云盘', icon: '翼', c1: '#38bdf8', c2: '#0369a1' },
  { test: /115/i, name: '115 网盘', icon: '115', c1: '#4ade80', c2: '#15803d' },
  { test: /123/i, name: '123 云盘', icon: '123', c1: '#fb923c', c2: '#ea580c' },
  { test: /pikpak/i, name: 'PikPak', icon: 'P', c1: '#c084fc', c2: '#7e22ce' },
  { test: /Google|drive\.google/i, name: 'Google Drive', icon: 'G', c1: '#34d399', c2: '#2563eb' },
  { test: /OneDrive/i, name: 'OneDrive', icon: 'O', c1: '#38bdf8', c2: '#0369a1' },
  { test: /Dropbox/i, name: 'Dropbox', icon: 'D', c1: '#60a5fa', c2: '#1d4ed8' },
];

export function netdiskMeta(link) {
  const text = `${link?.label || ''} ${link?.url || ''}`;
  return NETDISK_PROVIDERS.find((p) => p.test.test(text))
    || { name: '网盘下载', icon: '盘', c1: '#fbbf24', c2: '#ea580c' };
}

export function netdiskCopyText(link) {
  return link?.code ? `${link.url} 提取码: ${link.code}` : String(link?.url || '');
}
