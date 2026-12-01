/**
 * 影视分享演示数据(分类目录 + 二级分类 + 影视条目 + 本地海报/剧照)
 *
 *   node scripts/seed-media.js           # 写入/更新演示数据
 *   node scripts/seed-media.js --clean   # 清除本脚本生成的演示数据
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import Media from '../server/models/media/Media.js';
import MediaCategory from '../server/models/media/MediaCategory.js';
import MediaSubcategory from '../server/models/media/MediaSubcategory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'web/public/demo-media');
const CLEAN = process.argv.includes('--clean');

const CATS = [
  { name: '热门电影', emoji: '🎬', description: '值得反复回味的院线与经典佳作', subs: ['科幻', '剧情', '动画'] },
  { name: '剧集追更', emoji: '📺', description: '近期热播与口碑剧集', subs: ['国产剧', '日剧', '美剧'] },
  { name: '纪录片', emoji: '🌍', description: '自然、人文与宇宙的另一种视角', subs: ['自然', '人文'] },
];

const DEMOS = [
  {
    slug: 'starfall', name: '星轨余晖', category: '热门电影', subcategory: '科幻', type: '电影',
    year: '2025', region: '中国', director: '林澈', cast: '陈屿 / 苏禾 / 周岸', rating: '8.7', duration: '126 分钟',
    status: '已完结', colors: ['#4f46e5', '#0ea5e9'], emoji: '🚀',
    description: '人类最后一次远航,在星轨尽头重新理解家的意义。',
    details: '## 简介\n> 当最后一批星际移民启程,领航员在星图之外发现了一段被抹去的信号。\n\n### 看点\n- **视觉**:近乎写实的深空长镜头\n- **配乐**:交响与电子音色的交汇\n- **主题**:关于告别与重逢的温柔答案\n',
    tags: ['科幻', '太空', '治愈'], links: [
      { label: '在线播放', url: 'https://example.com/watch/starfall' },
      { label: '预告片', url: 'https://example.com/trailer/starfall' },
    ],
  },
  {
    slug: 'longriver', name: '长河无声', category: '热门电影', subcategory: '剧情', type: '电影',
    year: '2023', region: '中国', director: '沈川', cast: '叶青 / 罗文', rating: '8.2', duration: '114 分钟',
    status: '已完结', colors: ['#0f766e', '#84cc16'], emoji: '🌊',
    description: '一座小镇、一条大河,三代人的选择与沉默。',
    details: '## 剧情\n以四季为章节,讲述沿河小镇三代人的日常与离散。\n\n### 获奖\n- 金椰奖最佳导演\n- 年度华语电影十佳\n',
    tags: ['剧情', '家庭', '文艺'], links: [{ label: '在线播放', url: 'https://example.com/watch/longriver' }],
  },
  {
    slug: 'cloudcat', name: '云上猫旅店', category: '热门电影', subcategory: '动画', type: '电影',
    year: '2024', region: '日本', director: ' sumire', cast: '配音:小野 / 早见', rating: '9.1', duration: '98 分钟',
    status: '已完结', colors: ['#f59e0b', '#ec4899'], emoji: '🐈',
    description: '在云层之上的小旅店,每一只猫都带着一个未说完的故事。',
    details: '## 关于\n手绘质感与温柔叙事,适合睡前观看。\n\n### 角色\n- 旅店老板:一只戴眼镜的橘猫\n- 第一位客人:迷路的风\n',
    tags: ['动画', '治愈', '奇幻'], links: [{ label: '在线播放', url: 'https://example.com/watch/cloudcat' }],
  },
  {
    slug: 'nightcity', name: '夜城来信', category: '剧集追更', subcategory: '国产剧', type: '电视剧',
    year: '2026', region: '中国', director: '程越', cast: '江遇 / 许眠 / 安宁', rating: '8.5', duration: '24 集',
    status: '连载中', colors: ['#7c3aed', '#db2777'], emoji: '🌃',
    description: '一封迟到十年的信,把四个陌生人重新拉回同一座城市。',
    details: '## 分集看点\n每周五更新两集。\n\n- 第 1 集: unseen 的来信\n- 第 2 集:旧街区的灯\n\n### 主题曲\n《夜行》— 城市与人的合唱。',
    tags: ['悬疑', '都市', '群像'], links: [{ label: '观看正片', url: 'https://example.com/watch/nightcity' }],
  },
  {
    slug: 'fourseasons', name: '四季食光', category: '剧集追更', subcategory: '日剧', type: '电视剧',
    year: '2025', region: '日本', director: '佐藤', cast: '小林 / 田中', rating: '9.0', duration: '12 集',
    status: '已完结', colors: ['#16a34a', '#facc15'], emoji: '🍱',
    description: '用一餐一饭串起四季,缓慢而确切地治愈日常。',
    details: '## 简介\n每集一道菜,每道菜背后一个人。\n\n### 适合\n- 下饭观看\n- 想放慢节奏的夜晚\n',
    tags: ['日常', '美食', '治愈'], links: [{ label: '在线播放', url: 'https://example.com/watch/fourseasons' }],
  },
  {
    slug: 'blueplanet', name: '蓝色星球:深海之下', category: '纪录片', subcategory: '自然', type: '纪录片',
    year: '2024', region: '英国', director: 'James Reed', cast: '旁白:Richard', rating: '9.6', duration: '6 集',
    status: '已完结', colors: ['#0369a1', '#22d3ee'], emoji: '🐋',
    description: '从潮间带到万米海沟,重新认识这颗蓝色星球。',
    details: '## 分集\n1. 潮汐之间\n2. 珊瑚之城\n3. 深海微光\n4. 鲸的航线\n5. 极地之夏\n6. 回到海岸\n\n> 4K HDR 拍摄,建议大屏观看。',
    tags: ['自然', '海洋', '4K'], links: [{ label: '在线播放', url: 'https://example.com/watch/blueplanet' }],
  },
];

function svgPoster(d, title, sub) {
  const [c1, c2] = d.colors;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="600" height="900" fill="url(#g)"/><circle cx="440" cy="220" r="150" fill="#fff" opacity=".12"/>
<circle cx="130" cy="620" r="210" fill="#fff" opacity=".08"/>
<text x="52" y="150" font-size="120" fill="#fff" opacity=".92">${d.emoji}</text>
<text x="52" y="700" font-size="60" font-weight="700" fill="#fff">${title}</text>
<text x="52" y="760" font-size="26" fill="#fff" opacity=".82">${sub}</text>
<text x="52" y="830" font-size="20" fill="#fff" opacity=".6">NavHub · 影视分享</text></svg>`;
}

function svgWide(d, title, sub, i = 0) {
  const [c1, c2] = d.colors;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="1280" height="720" fill="url(#g)"/><circle cx="1040" cy="120" r="220" fill="#fff" opacity=".1"/>
<circle cx="180" cy="610" r="260" fill="#fff" opacity=".08"/>
<text x="80" y="470" font-size="120" fill="#fff" opacity=".9">${d.emoji}</text>
<text x="80" y="570" font-size="64" font-weight="700" fill="#fff">${title}</text>
<text x="80" y="630" font-size="26" fill="#fff" opacity=".82">${sub}${i ? ` · 剧照 ${i}` : ''}</text></svg>`;
}

function writeAssets() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const d of DEMOS) {
    fs.writeFileSync(path.join(OUT_DIR, `${d.slug}-poster.svg`), svgPoster(d, d.name, `${d.year} · ${d.region}`));
    fs.writeFileSync(path.join(OUT_DIR, `${d.slug}-backdrop.svg`), svgWide(d, d.name, d.description));
    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(path.join(OUT_DIR, `${d.slug}-still-${i}.svg`), svgWide(d, d.name, d.category, i));
    }
  }
}

async function seed() {
  await connectDB();
  writeAssets();
  let maxCat = (await MediaCategory.findOne().sort({ order: -1 }))?.order ?? -1;
  const catIds = new Map();
  for (const c of CATS) {
    let cat = await MediaCategory.findOne({ name: c.name });
    if (!cat) cat = await MediaCategory.create({ name: c.name, emoji: c.emoji, description: c.description, order: ++maxCat });
    catIds.set(c.name, cat._id);
    for (const sub of c.subs) {
      if (!await MediaSubcategory.findOne({ category: cat._id, name: sub })) {
        const maxSub = (await MediaSubcategory.findOne({ category: cat._id }).sort({ order: -1 }))?.order ?? -1;
        await MediaSubcategory.create({ name: sub, category: cat._id, order: maxSub + 1 });
      }
    }
  }
  for (const d of DEMOS) {
    const payload = {
      name: d.name, category: d.category, subcategory: d.subcategory, type: d.type,
      year: d.year, region: d.region, director: d.director, cast: d.cast,
      rating: d.rating, duration: d.duration, status: d.status,
      poster: `/demo-media/${d.slug}-poster.svg`,
      backdrop: `/demo-media/${d.slug}-backdrop.svg`,
      description: d.description, details: d.details, tags: d.tags, links: d.links,
      screenshots: [1, 2, 3].map((i) => `/demo-media/${d.slug}-still-${i}.svg`),
      enabled: true,
    };
    const exists = await Media.findOne({ name: d.name, category: d.category });
    if (exists) await Media.updateOne({ _id: exists._id }, { $set: payload });
    else {
      const max = (await Media.findOne().sort({ order: -1 }))?.order ?? -1;
      await Media.create({ ...payload, order: max + 1 });
    }
  }
  console.log(`[seed-media] 已写入 ${CATS.length} 个分类 / ${DEMOS.length} 条影视分享`);
}

async function clean() {
  await connectDB();
  await Media.deleteMany({ name: { $in: DEMOS.map((d) => d.name) } });
  await MediaCategory.deleteMany({ name: { $in: CATS.map((c) => c.name) } });
  await MediaSubcategory.deleteMany({});
  console.log('[seed-media] 演示数据已清除');
  if (fs.existsSync(OUT_DIR)) fs.rmSync(OUT_DIR, { recursive: true, force: true });
}

try {
  if (CLEAN) await clean();
  else await seed();
} finally {
  await mongoose.disconnect();
}
