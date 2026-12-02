/**
 * 图书演示数据(分类目录 + 二级分类 + 图书条目 + 本地封面)
 *
 *   npm run seed:books           # 写入/更新演示数据
 *   npm run seed:books:clean     # 清除本脚本生成的演示数据
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import Book from '../server/models/books/Book.js';
import BookCategory from '../server/models/books/BookCategory.js';
import BookSubcategory from '../server/models/books/BookSubcategory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'web/public/demo-books');
const CLEAN = process.argv.includes('--clean');

const CATS = [
  { name: '文学小说', emoji: '📖', description: '值得反复阅读的虚构世界', subs: ['长篇', '短篇', '经典'] },
  { name: '人文社科', emoji: '🏛️', description: '理解社会、历史与思想的另一扇窗', subs: ['历史', '心理', '哲学'] },
  { name: '科技成长', emoji: '🚀', description: '技术趋势与自我提升', subs: ['编程', '科普', '效率'] },
];

const DEMOS = [
  {
    slug: 'starfall', name: '星轨余晖', category: '文学小说', subcategory: '长篇',
    author: '林澈', translator: '', publisher: '远山出版社', publishDate: '2025-06', isbn: '978-7-0000-0001-1',
    colors: ['#4f46e5', '#0ea5e9'], emoji: '🚀',
    description: '一场关于星际远航与归途的温柔想象。',
    details: '## 内容简介\n> 当最后一批星际移民启程，领航员在星图之外发现了一段被抹去的信号。\n\n### 推荐理由\n- **想象力**:深空航行与细腻情感交织\n- **主题**:关于告别与重逢的温柔答案\n',
    tags: ['科幻', '治愈'], links: [{ label: '豆瓣读书', url: 'https://book.douban.com/' }],
    netdiskLinks: [{ label: '百度网盘', url: 'https://pan.baidu.com/s/1demo', code: '8n4k' }],
  },
  {
    slug: 'longriver', name: '长河无声', category: '文学小说', subcategory: '经典',
    author: '沈川', translator: '', publisher: '江城文艺出版社', publishDate: '2023-09', isbn: '978-7-0000-0002-8',
    colors: ['#0f766e', '#84cc16'], emoji: '🌊',
    description: '一座小镇、一条大河，三代人的选择与沉默。',
    details: '## 简介\n以四季为章节，讲述沿河小镇三代人的日常与离散。\n\n### 获奖\n- 年度华语长篇十佳\n',
    tags: ['乡土', '家庭'], links: [{ label: '豆瓣读书', url: 'https://book.douban.com/' }],
  },
  {
    slug: 'cloudcat', name: '云上猫旅店', category: '文学小说', subcategory: '短篇',
    author: '苏禾', translator: '周岸', publisher: '青空书店', publishDate: '2024-03', isbn: '978-7-0000-0003-5',
    colors: ['#f59e0b', '#ec4899'], emoji: '🐈',
    description: '在云层之上的小旅店，每一只猫都带着一个故事。',
    details: '## 关于\n十二个独立短篇，手绘质感与温柔叙事。\n\n### 适合\n- 睡前阅读\n- 想被治愈的午后\n',
    tags: ['治愈', '奇幻'], links: [],
  },
  {
    slug: 'citylight', name: '夜城来信', category: '人文社科', subcategory: '心理',
    author: '程越', translator: '', publisher: '新知出版社', publishDate: '2026-01', isbn: '978-7-0000-0004-2',
    colors: ['#7c3aed', '#db2777'], emoji: '🌃',
    description: '一封迟到十年的信，把四个陌生人重新拉回同一座城市。',
    details: '## 主题\n城市、记忆与人与人之间迟到的理解。\n\n> 适合在安静的夜晚慢慢读。',
    tags: ['都市', '群像'], links: [],
  },
  {
    slug: 'blueplanet', name: '蓝色星球', category: '人文社科', subcategory: '历史',
    author: 'James Reed', translator: '安宁', publisher: '海风出版', publishDate: '2024-11', isbn: '978-7-0000-0005-9',
    colors: ['#0369a1', '#22d3ee'], emoji: '🐋',
    description: '从潮间带到万米海沟，重新认识这颗蓝色星球。',
    details: '## 目录\n1. 潮汐之间\n2. 珊瑚之城\n3. 深海微光\n4. 鲸的航线\n',
    tags: ['自然', '科普'], links: [],
  },
  {
    slug: 'smallsteps', name: '微小步骤', category: '科技成长', subcategory: '效率',
    author: '许眠', translator: '', publisher: '未来文库', publishDate: '2025-12', isbn: '978-7-0000-0006-6',
    colors: ['#16a34a', '#facc15'], emoji: '🌱',
    description: '用每天一点点的改变，累积成想要的生活。',
    details: '## 核心方法\n- 把目标拆到今天能做的一步\n- 记录比计划更重要\n- 允许自己慢一点\n',
    tags: ['成长', '习惯'], links: [],
  },
];

function svgCover(d, variant = 0) {
  const [c1, c2] = d.colors;
  const [x1, y1, x2, y2] = [['0', '0', '1', '1'], ['0', '0', '0', '1'], ['1', '0', '0', '0']][variant % 3];
  const label = ['图书封面', '内容抢先看', '收藏推荐'][variant % 3];
  const emojiX = [52, 400, 52][variant % 3];
  const emojiY = [180, 220, 300][variant % 3];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
<defs><linearGradient id="g" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<rect width="600" height="840" fill="url(#g)"/><rect x="26" y="26" width="548" height="788" rx="14" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="3"/>
<circle cx="440" cy="240" r="150" fill="#fff" opacity=".12"/><circle cx="130" cy="640" r="190" fill="#fff" opacity=".08"/>
<text x="${emojiX}" y="${emojiY}" font-size="130" fill="#fff" opacity=".92">${d.emoji}</text>
<text x="52" y="660" font-size="58" font-weight="700" fill="#fff">${d.name}</text>
<text x="52" y="722" font-size="26" fill="#fff" opacity=".82">${d.author} · ${d.publisher}</text>
<text x="52" y="770" font-size="19" fill="#fff" opacity=".6">NavHub · ${label}</text></svg>`;
}

function writeAssets() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const d of DEMOS) {
    for (let i = 0; i < 3; i++) {
      const name = i === 0 ? `${d.slug}.svg` : `${d.slug}-${i + 1}.svg`;
      fs.writeFileSync(path.join(OUT_DIR, name), svgCover(d, i));
    }
  }
}

async function seed() {
  await connectDB();
  writeAssets();
  let maxCat = (await BookCategory.findOne().sort({ order: -1 }))?.order ?? -1;
  for (const c of CATS) {
    let cat = await BookCategory.findOne({ name: c.name });
    if (!cat) cat = await BookCategory.create({ name: c.name, emoji: c.emoji, description: c.description, order: ++maxCat });
    for (const sub of c.subs) {
      if (!await BookSubcategory.findOne({ category: cat._id, name: sub })) {
        const maxSub = (await BookSubcategory.findOne({ category: cat._id }).sort({ order: -1 }))?.order ?? -1;
        await BookSubcategory.create({ name: sub, category: cat._id, order: maxSub + 1 });
      }
    }
  }
  for (const d of DEMOS) {
    const payload = {
      name: d.name, category: d.category, subcategory: d.subcategory,
      author: d.author, translator: d.translator, publisher: d.publisher,
      publishDate: d.publishDate, isbn: d.isbn,
      cover: `/demo-books/${d.slug}.svg`,
      covers: [0, 1, 2].map((i) => `/demo-books/${i === 0 ? d.slug : `${d.slug}-${i + 1}`}.svg`),
      description: d.description, details: d.details, tags: d.tags, links: d.links,
      ...(d.netdiskLinks ? { netdiskLinks: d.netdiskLinks } : {}),
      enabled: true,
    };
    const exists = await Book.findOne({ name: d.name, category: d.category });
    if (exists) await Book.updateOne({ _id: exists._id }, { $set: payload });
    else {
      const max = (await Book.findOne().sort({ order: -1 }))?.order ?? -1;
      await Book.create({ ...payload, order: max + 1 });
    }
  }
  console.log(`[seed-books] 已写入 ${CATS.length} 个分类 / ${DEMOS.length} 本图书`);
}

async function clean() {
  await connectDB();
  await Book.deleteMany({ name: { $in: DEMOS.map((d) => d.name) } });
  await BookCategory.deleteMany({ name: { $in: CATS.map((c) => c.name) } });
  await BookSubcategory.deleteMany({});
  console.log('[seed-books] 演示数据已清除');
  if (fs.existsSync(OUT_DIR)) fs.rmSync(OUT_DIR, { recursive: true, force: true });
}

try {
  if (CLEAN) await clean();
  else await seed();
} finally {
  await mongoose.disconnect();
}
