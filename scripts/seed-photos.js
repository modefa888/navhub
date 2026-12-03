/**
 * 写真演示数据(分类目录 + 二级分类 + 写真条目 + 本地图集)
 *
 *   npm run seed:photos           # 写入/更新演示数据
 *   npm run seed:photos:clean     # 清除本脚本生成的演示数据
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import { cacheClear } from '../server/utils/cache.js';
import { CACHE_PREFIX } from '../server/utils/cacheKeys.js';
import Photo from '../server/models/photos/Photo.js';
import PhotoCategory from '../server/models/photos/PhotoCategory.js';
import PhotoSubcategory from '../server/models/photos/PhotoSubcategory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'web/public/demo-photos');
const CLEAN = process.argv.includes('--clean');

const CATS = [
  { name: '城市影像', emoji: '🌆', description: '街巷、建筑与城市的呼吸', subs: ['街拍', '夜景'] },
  { name: '自然写真', emoji: '🌿', description: '山海、森林与户外光线', subs: ['山野', '海边'] },
];

const DEMOS = [
  {
    slug: 'city-dusk', name: '暮色街角', category: '城市影像', subcategory: '街拍',
    author: '林屿', model: '阿夏', location: '上海 · 武康路', publishDate: '2026-08',
    colors: ['#6366f1', '#f97316'], emoji: '🌆',
    description: '黄昏时分，城市刚刚亮起第一盏灯。',
    details: '## 拍摄手记\n> 晚风、梧桐与旧洋楼，构成一个温柔的黄昏。\n\n### 器材\n- 35mm 定焦\n- 自然光\n',
    tags: ['街拍', '黄昏'], links: [{ label: '原图下载', url: 'https://example.com/navhub-demo/city-dusk.zip' }],
  },
  {
    slug: 'neon-night', name: '霓虹雨后', category: '城市影像', subcategory: '夜景',
    author: '林屿', model: '', location: '香港 · 中环', publishDate: '2026-07',
    colors: ['#0ea5e9', '#db2777'], emoji: '🌃',
    description: '雨后的霓虹倒影，是城市最短暂的色彩。',
    details: '## 关于\n雨停后的十分钟，光线正好。\n\n- 慢门手持\n- 反射构图\n',
    tags: ['夜景', '雨后'], links: [{ label: '原图下载', url: 'https://example.com/navhub-demo/neon-night.zip' }],
  },
  {
    slug: 'mountain-light', name: '山野晨光', category: '自然写真', subcategory: '山野',
    author: '周野', model: '小满', location: '川西 · 四姑娘山', publishDate: '2026-05',
    colors: ['#16a34a', '#facc15'], emoji: '⛰️',
    description: '在第一缕阳光里，记录山野的呼吸。',
    details: '## 路线\n从长坪沟徒步到观景台，清晨五点出发。\n\n> 高海拔的光线干净得不像话。\n',
    tags: ['山野', '日出'], links: [{ label: '原图下载', url: 'https://example.com/navhub-demo/mountain-light.zip' }],
  },
  {
    slug: 'sea-breeze', name: '海风来信', category: '自然写真', subcategory: '海边',
    author: '周野', model: '禾禾', location: '青岛 · 小麦岛', publishDate: '2026-04',
    colors: ['#0284c7', '#5eead4'], emoji: '🌊',
    description: '海风把夏天吹成一张温柔的底片。',
    details: '## 拍摄\n逆光、浅景深，以及一点盐味的风。\n\n- 胶片模拟\n- 自然光\n',
    tags: ['海边', '夏日'], links: [{ label: '原图下载', url: 'https://example.com/navhub-demo/sea-breeze.zip' }],
  },
];

// 横 / 竖 / 宽多种比例混排,让详情页图片墙能看到高低错落的效果
const SHOT_SIZES = [
  { w: 960, h: 720, label: '封面 · 横幅' },
  { w: 720, h: 1080, label: '竖幅' },
  { w: 960, h: 560, label: '宽幅' },
  { w: 840, h: 1180, label: '竖幅' },
  { w: 1080, h: 720, label: '横幅' },
  { w: 680, h: 1020, label: '竖幅' },
  { w: 960, h: 640, label: '宽幅' },
  { w: 800, h: 1200, label: '竖幅' },
];
function svgShot(d, i) {
  const [c1, c2] = d.colors;
  const { w, h, label } = SHOT_SIZES[i];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${Math.round(w * 0.75)}" cy="${Math.round(h * 0.25)}" r="${Math.round(w * 0.23)}" fill="#fff" opacity=".12"/>
<circle cx="${Math.round(w * 0.2)}" cy="${Math.round(h * 0.78)}" r="${Math.round(w * 0.27)}" fill="#fff" opacity=".08"/>
<text x="54" y="${Math.round(h * 0.42)}" font-size="${Math.round(w * 0.19)}" fill="#fff" opacity=".9">${d.emoji}</text>
<text x="54" y="${h - 88}" font-size="56" font-weight="700" fill="#fff">${d.name}</text>
<text x="56" y="${h - 42}" font-size="26" fill="#fff" opacity=".78">${d.location} · ${label}</text></svg>`;
}

function writeAssets() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const d of DEMOS) {
    for (let i = 0; i < SHOT_SIZES.length; i++) {
      fs.writeFileSync(path.join(OUT_DIR, `${d.slug}-${i + 1}.svg`), svgShot(d, i));
    }
  }
}

async function seed() {
  await connectDB();
  writeAssets();
  let maxCat = (await PhotoCategory.findOne().sort({ order: -1 }))?.order ?? -1;
  for (const c of CATS) {
    let cat = await PhotoCategory.findOne({ name: c.name });
    if (!cat) cat = await PhotoCategory.create({ name: c.name, emoji: c.emoji, description: c.description, order: ++maxCat });
    for (const sub of c.subs) {
      if (!await PhotoSubcategory.findOne({ category: cat._id, name: sub })) {
        const maxSub = (await PhotoSubcategory.findOne({ category: cat._id }).sort({ order: -1 }))?.order ?? -1;
        await PhotoSubcategory.create({ name: sub, category: cat._id, order: maxSub + 1 });
      }
    }
  }
  for (const d of DEMOS) {
    // 版本号用于绕过静态资源 1 天缓存：改尺寸后老 URL 不会立刻刷新
    const images = SHOT_SIZES.map((_, i) => `/demo-photos/${d.slug}-${i + 1}.svg?v=3`);
    const payload = {
      name: d.name, category: d.category, subcategory: d.subcategory,
      author: d.author, model: d.model, location: d.location, publishDate: d.publishDate,
      cover: images[0], covers: images, images,
      description: d.description, details: d.details, tags: d.tags,
      netdiskLinks: [{ label: '百度网盘', url: `https://pan.baidu.com/s/1navhub-${d.slug}`, code: '8888' }],
      links: d.links,
      enabled: true,
    };
    const exists = await Photo.findOne({ name: d.name, category: d.category });
    if (exists) await Photo.updateOne({ _id: exists._id }, { $set: payload });
    else {
      const max = (await Photo.findOne().sort({ order: -1 }))?.order ?? -1;
      await Photo.create({ ...payload, order: max + 1 });
    }
  }
  cacheClear(CACHE_PREFIX.photo);
  console.log(`[seed-photos] 已写入 ${CATS.length} 个分类 / ${DEMOS.length} 组写真`);
}

async function clean() {
  await connectDB();
  await Photo.deleteMany({ name: { $in: DEMOS.map((d) => d.name) } });
  await PhotoCategory.deleteMany({ name: { $in: CATS.map((c) => c.name) } });
  await PhotoSubcategory.deleteMany({});
  cacheClear(CACHE_PREFIX.photo);
  console.log('[seed-photos] 演示数据已清除');
  if (fs.existsSync(OUT_DIR)) fs.rmSync(OUT_DIR, { recursive: true, force: true });
}

try {
  if (CLEAN) await clean();
  else await seed();
} finally {
  await mongoose.disconnect();
}
