/**
 * 给 APP 一级分类「游戏」添加 3 个演示 APP(横屏截图)
 *
 *   node scripts/seed-game-apps.js           # 生成数据
 *   node scripts/seed-game-apps.js --clean   # 删除这 3 条演示数据
 *
 * 图标 / 横屏截图写入 web/public/demo-apps/,构建后由 /demo-apps/xxx.svg 访问。
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import App from '../server/models/apps/App.js';
import AppCategory from '../server/models/apps/AppCategory.js';
import AppSubcategory from '../server/models/apps/AppSubcategory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'web/public/demo-apps');

const PARENT = '游戏';

const DEMOS = [
  {
    slug: 'skyisle', name: '天空孤岛', subcategory: '冒险', platform: 'both',
    version: '1.4.0', size: '286MB', color: ['#38bdf8', '#6366f1'], emoji: '🏝️',
    description: '浮空群岛探索冒险,滑翔、攀爬与解谜结合,支持手柄与云端存档。',
    details: [
      '## 🏝️ 漂浮在世界之上',
      '> 云海之上,藏着一座无人抵达的孤岛。',
      '',
      '### 玩法亮点',
      '- **自由探索**:滑翔翼、攀爬钩锁穿越浮空群岛',
      '- **环境解谜**:利用风向与机关打开古代遗迹',
      '- **手绘风格**:每一帧都能当壁纸',
      '- **云端存档**:跨设备继续冒险',
      '',
      '### 系统要求',
      '推荐 4GB 内存以上,支持 **蓝牙手柄**。',
    ].join('\n'),
    tags: ['冒险', '探索', '单机'],
    downloadUrl: 'https://example.com/download/skyisle',
  },
  {
    slug: 'neonsiege', name: '霓虹围攻', subcategory: '策略', platform: 'android',
    version: '2.1.5', size: '154MB', color: ['#a855f7', '#ec4899'], emoji: '🛡️',
    description: '赛博塔防 + 即时策略,布置防线抵御机械浪潮,12 种塔与 40 波关卡。',
    details: [
      '## 🛡️ 守住最后一道防线',
      '> 霓虹之下,机械浪潮正在逼近。',
      '',
      '### 核心玩法',
      '- **12 种防御塔**:电磁、火焰、冰冻自由组合',
      '- **40 波关卡**:难度曲线逐步升级',
      '- **即时策略**:战斗中随时调整阵型',
      '- **离线收益**:挂机也能获取资源',
      '',
      '### 开发者的话',
      '这是一封写给**塔防爱好者**的情书。',
    ].join('\n'),
    tags: ['策略', '塔防', '单机'],
    downloadUrl: 'https://example.com/download/neonsiege',
  },
  {
    slug: 'racerush', name: '极速竞逐', subcategory: '竞速', platform: 'ios',
    version: '3.0.2', size: '412MB', color: ['#f59e0b', '#ef4444'], emoji: '🏎️',
    description: '拟真物理的街头竞速,生涯模式 + 在线计时赛,支持 120Hz 高刷。',
    details: [
      '## 🏎️ 引擎轰鸣,即刻出发',
      '> 真实的轮胎摩擦,真实的肾上腺素。',
      '',
      '### 赛道与模式',
      '- **生涯模式**:从街头菜鸟到赛道传奇',
      '- **在线计时赛**:与全球玩家同场竞速',
      '- **深度改装**:引擎、悬挂、轮胎自由调校',
      '- **120Hz 高刷**:丝滑流畅的视觉体验',
      '',
      '### 提示',
      '开启`陀螺仪转向`,过弯更精准。',
    ].join('\n'),
    tags: ['竞速', '多人', '3D'],
    downloadUrl: 'https://example.com/download/racerush',
  },
];

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function iconSvg(d) {
  const [c1, c2] = d.color;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
  </linearGradient></defs>
  <rect width="192" height="192" rx="44" fill="url(#g)"/>
  <text x="96" y="132" font-size="94" text-anchor="middle"
        font-family="Apple Color Emoji, Segoe UI Emoji, Arial">${d.emoji}</text>
</svg>`;
}

// 横屏截图:1280x720,模拟游戏画面(三种不同 HUD 布局)
function shotSvg(d, variant) {
  const [c1, c2] = d.color;
  const hud = {
    1: `
      <rect x="40" y="36" width="220" height="14" rx="7" fill="#0f172a" opacity="0.55"/>
      <rect x="40" y="36" width="150" height="14" rx="7" fill="${c1}"/>
      <rect x="40" y="60" width="160" height="10" rx="5" fill="#0f172a" opacity="0.35"/>
      <circle cx="1180" cy="70" r="34" fill="#ffffff" opacity="0.18"/>
      <circle cx="1180" cy="70" r="34" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="3"/>
      <path d="M1168 78l12-22 12 22z" fill="#ffffff" opacity="0.8"/>`,
    2: `
      <rect x="900" y="40" width="300" height="120" rx="18" fill="#0f172a" opacity="0.45"/>
      <rect x="920" y="62" width="190" height="12" rx="6" fill="#ffffff" opacity="0.75"/>
      <rect x="920" y="86" width="140" height="10" rx="5" fill="#ffffff" opacity="0.4"/>
      <rect x="920" y="112" width="120" height="26" rx="13" fill="${c2}"/>
      <rect x="60" y="620" width="240" height="60" rx="30" fill="#ffffff" opacity="0.16"/>`,
    3: `
      <rect x="40" y="40" width="120" height="120" rx="20" fill="#0f172a" opacity="0.45"/>
      <text x="100" y="116" font-size="46" text-anchor="middle" fill="#fff"
            font-family="Arial" font-weight="700">3</text>
      <rect x="1040" y="600" width="200" height="72" rx="36" fill="${c1}" opacity="0.85"/>
      <text x="1140" y="647" font-size="28" text-anchor="middle" fill="#fff"
            font-family="PingFang SC, Arial" font-weight="700">开始</text>`,
  }[variant];

  const scene = {
    1: `
      <circle cx="980" cy="180" r="76" fill="#ffffff" opacity="0.28"/>
      <path d="M0 520 L220 380 L420 470 L640 330 L900 460 L1100 360 L1280 470 L1280 720 L0 720Z"
            fill="#0f172a" opacity="0.28"/>
      <path d="M0 600 L260 470 L520 560 L780 430 L1040 540 L1280 460 L1280 720 L0 720Z"
            fill="#0f172a" opacity="0.45"/>
      <path d="M520 300l40 66-40 66-40-66z" fill="#ffffff" opacity="0.75"/>`,
    2: `
      ${Array.from({ length: 7 }, (_, i) => {
        const x = 120 + i * 160;
        const h = 120 + (i % 3) * 90;
        return `<rect x="${x}" y="${620 - h}" width="90" height="${h}" rx="8" fill="#0f172a" opacity="0.35"/>`;
      }).join('')}
      <circle cx="640" cy="420" r="90" fill="#ffffff" opacity="0.18"/>`,
    3: `
      <path d="M0 400 Q320 260 640 400 T1280 400 L1280 720 L0 720Z" fill="#0f172a" opacity="0.35"/>
      <rect x="380" y="470" width="520" height="26" rx="13" fill="#ffffff" opacity="0.5"/>
      <rect x="380" y="470" width="300" height="26" rx="13" fill="${c2}"/>
      <circle cx="640" cy="330" r="60" fill="#ffffff" opacity="0.22"/>`,
  }[variant];

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  ${scene}
  <text x="640" y="${variant === 3 ? 190 : 150}" font-size="54" text-anchor="middle"
        fill="#ffffff" font-family="PingFang SC, Microsoft YaHei, Arial" font-weight="700"
        opacity="0.92">${esc(d.name)}</text>
  <text x="640" y="${variant === 3 ? 236 : 196}" font-size="24" text-anchor="middle"
        fill="#ffffff" opacity="0.72" font-family="PingFang SC, Arial">${esc(d.description.slice(0, 18))}</text>
  ${hud}
</svg>`;
}

async function main() {
  const clean = process.argv.includes('--clean');
  await connectDB();

  if (clean) {
    const r = await App.deleteMany({ name: { $in: DEMOS.map((d) => d.name) } });
    console.log(`已删除 ${r.deletedCount} 条游戏演示 APP`);
    await mongoose.disconnect();
    return;
  }

  // 1) 一级分类「游戏」
  let parent = await AppCategory.findOne({ name: PARENT });
  if (!parent) {
    parent = await AppCategory.create({ name: PARENT, emoji: '🎮', order: 99 });
    console.log(`已创建一级分类「${PARENT}」`);
  }

  // 2) 二级分类目录
  const subs = [...new Set(DEMOS.map((d) => d.subcategory))];
  let order = (await AppSubcategory.findOne({ category: parent._id }).sort({ order: -1 }))?.order ?? -1;
  for (const name of subs) {
    const exists = await AppSubcategory.findOne({ category: parent._id, name });
    if (!exists) {
      await AppSubcategory.create({ name, category: parent._id, order: ++order });
      console.log(`  · 新增二级分类「${name}」`);
    }
  }

  // 3) 图标与横屏截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  let maxOrder = (await App.findOne().sort({ order: -1 }))?.order ?? -1;

  for (const d of DEMOS) {
    fs.writeFileSync(path.join(OUT_DIR, `icon-${d.slug}.svg`), iconSvg(d));
    const shots = [1, 2, 3].map((v) => {
      const file = `game-${d.slug}-${v}.svg`;
      fs.writeFileSync(path.join(OUT_DIR, file), shotSvg(d, v));
      return `/demo-apps/${file}`;
    });

    const doc = {
      name: d.name,
      category: PARENT,
      subcategory: d.subcategory,
      icon: `/demo-apps/icon-${d.slug}.svg`,
      description: d.description,
      details: d.details || '',
      platform: d.platform,
      downloadUrl: d.downloadUrl,
      version: d.version,
      size: d.size,
      tags: d.tags,
      screenshots: shots,
      orientation: 'landscape',
      enabled: true,
    };

    const exists = await App.findOne({ name: d.name });
    if (exists) {
      await App.findByIdAndUpdate(exists._id, doc);
      console.log(`  · ${d.name} (更新)`);
    } else {
      const rand = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
      await App.create({
        ...doc,
        order: ++maxOrder,
        views: rand(30, 90),
        clicks: rand(8, 30),
        likes: rand(3, 12),
      });
      console.log(`  · ${d.name} (新增)`);
    }
  }

  console.log(`\n已生成 ${DEMOS.length} 个横屏游戏演示 APP,截图目录:web/public/demo-apps`);
  console.log('记得重新构建前端:cd web && npm run build');
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('执行失败:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
