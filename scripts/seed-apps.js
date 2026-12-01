/**
 * 生成 6 个「APP 推荐」演示数据(不同平台),并生成本地 SVG 图标 / 运行截图。
 *
 *   node scripts/seed-apps.js          # 插入或更新演示数据
 *   node scripts/seed-apps.js --clean  # 删除演示数据
 *
 * 图标与截图写入 web/public/demo-apps/,构建后由 /demo-apps/xxx.svg 访问。
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import App from '../server/models/apps/App.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'web/public/demo-apps');

const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/* ===== 演示 APP 定义(平台各不相同) ===== */
const DEMOS = [
  {
    slug: 'yunji', subcategory: '效率', category: 'APP 推荐', name: '云记笔记', platform: 'android', version: '3.2.1', size: '28MB',
    color: ['#6366f1', '#a78bfa'], cover: '☁️',
    description: '支持 Markdown、双向链接与云端同步的轻量笔记工具,写长文也不卡。',
    details: [
      '## ✨ 应用介绍',
      '> 云端同步的轻量笔记工具,随时记录灵感, anywhere, anytime.',
      '',
      '### 核心特性',
      '- **Markdown 写作**:标题、列表、代码块、表格所见即所得',
      '- **双向链接**:用 `[[笔记名]]` 串联知识网络',
      '- **云端同步**:多设备实时同步,离线也能写',
      '- **专注模式**:隐藏干扰,沉浸写作',
      '',
      '### 适合谁',
      '学生、研究者、内容创作者,以及任何想认真记录的人。',
      '',
      '---',
      '*让每一条灵感都有归宿。*',
    ].join('\n'),
    tags: ['效率', '笔记'],
    downloadUrl: 'https://play.google.com/store',
  },
  {
    slug: 'mashang', subcategory: '财务', category: 'APP 推荐', name: '码上记账', platform: 'android', version: '2.0.8', size: '18MB',
    color: ['#10b981', '#34d399'], cover: '💰',
    description: '三秒记一笔,自动生成月度收支图表,支持多账本与账目导出。',
    details: [
      '## 💰 三秒记一笔',
      '> 记账不该是负担,而是看清生活的窗口。',
      '',
      '### 亮点',
      '- **极速录入**:常用分类置顶,一次点击完成',
      '- **可视化报表**:饼图 + 趋势线看懂每月收支',
      '- **多账本**:日常、旅行、报销分开管理',
      '- **数据导出**:一键 CSV,永不锁定你的数据',
      '',
      '### 隐私承诺',
      '所有账目默认本地存储,不上传云端,**隐私由你掌控**。',
    ].join('\n'),
    tags: ['财务', '生活'],
    downloadUrl: 'https://play.google.com/store',
  },
  {
    slug: 'fanqie', subcategory: '效率', category: 'APP 推荐', name: '番茄专注', platform: 'ios', version: '1.8.0', size: '36MB',
    color: ['#ef4444', '#f97316'], cover: '🍅',
    description: '番茄工作法 + 白噪音,专注统计一目了然,帮你在 25 分钟里只做一件事。',
    details: [
      '## 🍅 专注 25 分钟',
      '> 一次只做一件事,是最高级的效率。',
      '',
      '### 功能',
      '- **番茄钟**:25/5 经典节奏,可自定义时长',
      '- **白噪音**:雨声、咖啡馆、森林 3 种场景',
      '- **统计**:每日专注时长与连续打卡',
      '- **浅色/深色**:跟随系统自动切换',
      '',
      '### 小贴士',
      '开启`勿扰模式`,把手机翻面,效果更好。',
    ].join('\n'),
    tags: ['效率', '专注'],
    downloadUrl: 'https://apps.apple.com',
  },
  {
    slug: 'qingtu', subcategory: '摄影', category: 'APP 推荐', name: '轻图修图', platform: 'ios', version: '4.1.3', size: '96MB',
    color: ['#f59e0b', '#fbbf24'], cover: '🖼️',
    description: '一键调色、人像修饰与批量导出,手机端也能修出通透大片。',
    details: [
      '## 🖼️ 口袋暗房',
      '> 不需要懂调色,也能修出通透感。',
      '',
      '### 能力',
      '- **AI 调色**:一键匹配胶片风格',
      '- **人像修饰**:磨皮、美白、眼神光自然不假面',
      '- **批量导出**:保持风格统一,最多 20 张',
      '- **无损编辑**:每一步都可回退',
      '',
      '### 效果',
      '凌晨的街灯、午后的海面、窗边的侧脸——**一键就有电影感**。',
    ].join('\n'),
    tags: ['摄影', '修图'],
    downloadUrl: 'https://apps.apple.com',
  },
  {
    slug: 'navhub', subcategory: '工具', category: 'APP 推荐', name: 'NavHub 客户端', platform: 'both', version: '1.0.0', size: '12MB',
    color: ['#0ea5e9', '#6366f1'], cover: 'N',
    description: '把 NavHub 导航站装进手机:分类浏览、站内搜索、离线收藏一应俱全。',
    details: [
      '## 🚀 把导航站装进口袋',
      '> 收藏的网站,触手可及。',
      '',
      '### 功能',
      '- **分类浏览**:网站与 APP 推荐统一呈现',
      '- **站内搜索**:关键词 + 标签快速定位',
      '- **离线收藏**:本地保存,断网也能看',
      '- **深色模式**:与网页版主题同步',
      '',
      '### 开源',
      '项目完全开源,欢迎在 [GitHub](https://github.com/modefa888/navhub) 点亮 ⭐。',
    ].join('\n'),
    tags: ['工具', '导航'],
    downloadUrl: 'https://github.com/modefa888/navhub',
  },
  {
    slug: 'tingfeng', subcategory: '影音', category: 'APP 推荐', name: '听风音乐', platform: 'both', version: '5.6.2', size: '64MB',
    color: ['#8b5cf6', '#ec4899'], cover: '🎵',
    description: '极简本地音乐播放器,支持歌词滚动、均衡器与睡眠定时。',
    details: [
      '## 🎵 听风音乐',
      '> 把注意力还给音乐本身。',
      '',
      '### 特色',
      '- **歌词滚动**:逐字同步,支持外挂歌词',
      '- **均衡器**:流行、摇滚、古典等 8 种预设',
      '- **睡眠定时**:15/30/60 分钟自动停止',
      '- **本地优先**:不联网也能播放全部歌曲',
      '',
      '### 设计哲学',
      '零广告、零推荐、零打扰。**你的音乐,你做主**。',
    ].join('\n'),
    tags: ['音乐', '播放器'],
    downloadUrl: 'https://example.com/download',
  },
];

/* ===== SVG 生成 ===== */
function svgWrap(inner, extra = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="720" viewBox="0 0 360 720" ${extra}>${inner}</svg>`;
}

function iconSvg(app) {
  const [c1, c2] = app.color;
  const ch = app.cover.length > 2 ? (app.name || '?').charAt(0) : app.cover;
  const isEmoji = /\p{Emoji}/u.test(app.cover) && app.cover.length <= 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
  </linearGradient></defs>
  <rect width="192" height="192" rx="44" fill="url(#g)"/>
  <text x="96" y="128" font-size="${isEmoji ? 92 : 100}" text-anchor="middle"
        font-family="PingFang SC, Microsoft YaHei, Arial" font-weight="700"
        fill="#fff">${isEmoji ? ch : esc(ch)}</text>
</svg>`;
}

// 公共外壳:状态栏 + 顶部标题 + 底部 tab
function phoneShell(app, title, body, headerH = 150) {
  const [c1, c2] = app.color;
  return svgWrap(`
  <defs>
    <linearGradient id="hd" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="360" height="720" fill="#f5f6fa"/>
  <path d="M0 0h360v${headerH + 24}c-60 26-120 26-180 0S60 ${headerH + 24} 0 ${headerH + 24}Z" fill="url(#hd)"/>
  <text x="24" y="42" font-size="13" fill="#ffffff" opacity="0.85" font-family="Arial">9:41</text>
  <text x="308" y="42" font-size="13" fill="#ffffff" opacity="0.85" font-family="Arial">100%</text>
  <text x="24" y="${headerH - 26}" font-size="22" font-weight="700" fill="#fff"
        font-family="PingFang SC, Microsoft YaHei, Arial">${esc(title)}</text>
  ${body}
  <rect x="0" y="660" width="360" height="60" fill="#ffffff"/>
  <line x1="0" y1="660" x2="360" y2="660" stroke="#e5e7eb"/>
  ${[60, 150, 240, 310].map((x, i) => `
    <rect x="${x}" y="678" width="22" height="16" rx="5" fill="${i === 0 ? c1 : '#9ca3af'}" opacity="${i === 0 ? 1 : 0.45}"/>`).join('')}
  `);
}

// 变体 1:列表页
function shotList(app) {
  const [c1] = app.color;
  const rows = Array.from({ length: 6 }, (_, k) => {
    const y = 178 + k * 74;
    return `<g>
      <rect x="20" y="${y}" width="320" height="62" rx="16" fill="#ffffff"/>
      <rect x="34" y="${y + 15}" width="32" height="32" rx="10" fill="${c1}" opacity="0.18"/>
      <text x="50" y="${y + 37}" font-size="15" text-anchor="middle" fill="${c1}"
            font-family="Arial">${k + 1}</text>
      <rect x="76" y="${y + 17}" width="${140 + (k % 3) * 22}" height="10" rx="5" fill="#1f2937" opacity="0.72"/>
      <rect x="76" y="${y + 35}" width="${90 + (k % 2) * 30}" height="8" rx="4" fill="#1f2937" opacity="0.3"/>
      <rect x="288" y="${y + 22}" width="34" height="18" rx="9" fill="${c1}" opacity="0.16"/>
    </g>`;
  }).join('');
  return phoneShell(app, app.name, `
    <rect x="20" y="96" width="320" height="40" rx="20" fill="#ffffff" opacity="0.9"/>
    <text x="52" y="121" font-size="13" fill="#9ca3af" font-family="Arial">搜索…</text>
    ${rows}`);
}

// 变体 2:卡片网格
function shotGrid(app) {
  const [c1, c2] = app.color;
  const cards = Array.from({ length: 6 }, (_, k) => {
    const col = k % 2;
    const row = Math.floor(k / 2);
    const x = 20 + col * 165;
    const y = 180 + row * 148;
    const fill = k % 3 === 0 ? 'url(#cardG)' : '#ffffff';
    return `<g>
      <rect x="${x}" y="${y}" width="155" height="134" rx="18" fill="${fill}"/>
      <rect x="${x + 16}" y="${y + 16}" width="40" height="40" rx="12" fill="${c1}" opacity="${k % 3 === 0 ? 0.9 : 0.18}"/>
      <rect x="${x + 16}" y="${y + 68}" width="${90 - (k % 2) * 18}" height="10" rx="5" fill="${k % 3 === 0 ? '#fff' : '#1f2937'}" opacity="${k % 3 === 0 ? 0.9 : 0.7}"/>
      <rect x="${x + 16}" y="${y + 88}" width="${110 - (k % 3) * 16}" height="8" rx="4" fill="${k % 3 === 0 ? '#fff' : '#1f2937'}" opacity="0.35"/>
      <rect x="${x + 16}" y="${y + 106}" width="52" height="16" rx="8" fill="${k % 3 === 0 ? '#fff' : c2}" opacity="${k % 3 === 0 ? 0.35 : 0.2}"/>
    </g>`;
  }).join('');
  return phoneShell(app, `${app.name} · 发现`, `
    <defs><linearGradient id="cardG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient></defs>
    <g>${cards}</g>`);
}

// 变体 3:详情页
function shotDetail(app) {
  const [c1, c2] = app.color;
  return phoneShell(app, '详情', `
    <rect x="20" y="170" width="320" height="150" rx="18" fill="url(#heroG)"/>
    <defs><linearGradient id="heroG" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}" stop-opacity="0.24"/>
      <stop offset="1" stop-color="${c2}" stop-opacity="0.4"/>
    </linearGradient></defs>
    <circle cx="90" cy="245" r="34" fill="${c1}" opacity="0.75"/>
    <text x="90" y="256" font-size="28" text-anchor="middle" fill="#fff"
          font-family="PingFang SC, Arial">${esc((app.name || '?').charAt(0))}</text>
    <rect x="140" y="216" width="150" height="12" rx="6" fill="#1f2937" opacity="0.7"/>
    <rect x="140" y="240" width="110" height="9" rx="4" fill="#1f2937" opacity="0.35"/>
    <rect x="140" y="262" width="70" height="20" rx="10" fill="${c1}" opacity="0.2"/>
    ${Array.from({ length: 4 }, (_, k) => `
      <rect x="20" y="${340 + k * 46}" width="${320 - k * 24}" height="12" rx="6"
            fill="#1f2937" opacity="${0.28 - k * 0.04}"/>`).join('')}
    ${Array.from({ length: 3 }, (_, k) => `
      <rect x="20" y="${530 + k * 0}" width="0" height="0"/>`).join('')}
    <rect x="20" y="540" width="320" height="52" rx="26" fill="url(#heroG)"/>
    <text x="180" y="573" font-size="15" text-anchor="middle" fill="${c1}"
          font-family="PingFang SC, Arial" font-weight="700">开始使用</text>`);
}

/* ===== 主流程 ===== */
async function main() {
  const clean = process.argv.includes('--clean');
  await connectDB();

  if (clean) {
    const names = DEMOS.map((d) => d.name);
    const r = await App.deleteMany({ name: { $in: names } });
    console.log(`已删除 ${r.deletedCount} 条演示 APP`);
    await mongoose.disconnect();
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  let order = (await App.findOne().sort({ order: -1 }))?.order ?? -1;
  const summary = [];

  for (const d of DEMOS) {
    const iconFile = `icon-${d.slug}.svg`;
    fs.writeFileSync(path.join(OUT_DIR, iconFile), iconSvg(d));

    const shots = [];
    const makers = [shotList, shotGrid, shotDetail];
    makers.forEach((mk, i) => {
      const file = `${d.slug}-${i + 1}.svg`;
      fs.writeFileSync(path.join(OUT_DIR, file), mk(d));
      shots.push(`/demo-apps/${file}`);
    });

    const doc = {
      name: d.name,
      category: d.category,
      subcategory: d.subcategory,
      icon: `/demo-apps/${iconFile}`,
      description: d.description,
      details: d.details || '',
      platform: d.platform,
      downloadUrl: d.downloadUrl,
      version: d.version,
      size: d.size,
      tags: d.tags,
      screenshots: shots,
      enabled: true,
    };

    const exists = await App.findOne({ name: d.name });
    if (exists) {
      await App.findByIdAndUpdate(exists._id, doc);
      summary.push(`${d.name} (更新)`);
    } else {
      const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
      await App.create({
        ...doc,
        order: ++order,
        views: rand(18, 60),
        clicks: rand(4, 16),
        likes: rand(2, 9),
      });
      summary.push(`${d.name} (新增)`);
    }
  }

  console.log(`\n已生成 ${DEMOS.length} 个演示 APP:`);
  summary.forEach((s) => console.log('  ·', s));
  console.log(`\n图标/截图已写入: ${path.relative(ROOT, OUT_DIR)}`);
  console.log('记得重新构建前端:cd web && npm run build');
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('执行失败:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
