/**
 * 自定义页面演示数据（可选）
 *   npm run seed:pages                     # 写入/更新 /p/demo-page
 *   npm run seed:pages -- --slug <slug>    # 给已有页面按现有模块填充演示数据（保留 id/顺序，不改标题）
 *   npm run seed:pages:clean               # 删除 /p/demo-page
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import CustomPage from '../server/models/customPages/CustomPage.js';
import { cleanCustomPageBlocks } from '../server/utils/customPageBlocks.js';

const CLEAN = process.argv.includes('--clean');
const slugIdx = process.argv.indexOf('--slug');
const SLUG = slugIdx !== -1 && process.argv[slugIdx + 1] ? process.argv[slugIdx + 1] : 'demo-page';

// 每种模块的演示数据（函数返回值，避免共享引用）
const DEMO_DATA = {
  hero: () => ({
    title: '欢迎来到 NavHub 自定义页面',
    subtitle: '这个页面完全由组件库拖拽拼装而成：顶部横幅、富文本、链接卡片、网盘资源和播放器可自由组合。',
    cover: '/demo-books/starfall.svg',
    buttonLabel: '返回导航首页',
    buttonUrl: '/',
  }),
  markdown: () => ({
    content: [
      '## 这是一个演示页面',
      '',
      '页面由 **管理面板 → 页面** 的可视化编排器生成：',
      '',
      '- 左侧组件库：点击即可添加模块',
      '- 中间画布：拖动模块调整顺序',
      '- 右侧表单：为每个模块填写自己的数据',
      '',
      '> 保存后访问 `/p/ceshiyemian` 即可看到效果。所有模块数据都可以在后台随时修改。',
    ].join('\n'),
  }),
  links: () => ({
    items: [
      { label: '导航首页', url: '/', desc: '站内相对链接示例' },
      { label: 'MDN Web Docs', url: 'https://developer.mozilla.org/', desc: '外部链接示例' },
      { label: '豆瓣读书', url: 'https://book.douban.com/', desc: '另一条外部链接' },
    ],
  }),
  netdisk: () => ({
    items: [
      { label: '夸克网盘', url: 'https://pan.quark.cn/s/abcd1234', code: 'demo' },
      { label: '百度网盘', url: 'https://pan.baidu.com/s/1demo12345678', code: '8n4k' },
    ],
  }),
  player: () => ({
    title: '演示播放器',
    poster: '/demo-media/starfall-poster.svg',
    hideTitle: false,
    items: [
      { label: 'HLS 测试线路', url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
      { label: 'MP4 备用线路', url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4' },
    ],
  }),
  images: () => ({
    columns: 3,
    items: [
      { url: '/demo-books/starfall.svg', caption: '星轨余晖' },
      { url: '/demo-books/longriver.svg', caption: '长河无声' },
      { url: '/demo-books/cloudcat.svg', caption: '云上猫旅店' },
    ],
  }),
  carousel: (orientation = 'landscape') => ({
    title: orientation === 'portrait' ? '竖屏截图' : '运行截图',
    orientation,
    items: [
      { url: '/demo-books/starfall.svg', caption: '星轨余晖 · 首页展示' },
      { url: '/demo-books/longriver.svg', caption: '长河无声 · 详情页面' },
      { url: '/demo-books/cloudcat.svg', caption: '云上猫旅店 · 设置面板' },
    ],
  }),
  ad: () => ({
    mode: 'custom',
    position: 'banner',
    adId: '',
    title: 'NavHub 精选资源',
    desc: '这里的广告内容可直接在页面模块里填写：标题、说明、图片和跳转按钮，无需先在「广告」标签投放。',
    image: '/demo-books/cloudcat.svg',
    buttonLabel: '了解更多',
    buttonUrl: '/',
  }),
  comment: () => ({ title: '说点什么吧' }),
};

const DEMO = {
  title: '自定义页面示例',
  slug: 'demo-page',
  description: '由组件库拖拽拼装、各模块独立填数据生成的演示页。',
  enabled: true,
  blocks: [
    { id: 'demo-hero', type: 'hero', data: DEMO_DATA.hero() },
    { id: 'demo-md', type: 'markdown', data: DEMO_DATA.markdown() },
    { id: 'demo-links', type: 'links', data: DEMO_DATA.links() },
    { id: 'demo-netdisk', type: 'netdisk', data: DEMO_DATA.netdisk() },
    { id: 'demo-images', type: 'images', data: DEMO_DATA.images() },
    { id: 'demo-carousel', type: 'carousel', data: DEMO_DATA.carousel() },
  ],
};

async function fillExisting(slug) {
  const page = await CustomPage.findOne({ slug });
  if (!page) throw new Error(`未找到页面 /p/${slug}，请先在后台创建`);
  let carouselSeen = 0; // 多个轮播模块时，第一个横屏、其余竖屏，便于演示两种显示方式
  const blocks = (page.blocks || []).map((b, i) => ({
    id: b.id || `block-${i + 1}`,
    type: b.type,
    data: b.type === 'carousel'
      ? DEMO_DATA.carousel(carouselSeen++ === 0 ? 'landscape' : 'portrait')
      : (DEMO_DATA[b.type] ? DEMO_DATA[b.type]() : {}),
  }));
  const cleaned = cleanCustomPageBlocks(blocks);
  await CustomPage.updateOne({ _id: page._id }, { $set: { blocks: cleaned } });
  console.log(`[seed:pages] 已为 /p/${slug} 填充 ${cleaned.length} 个模块的演示数据`);
}

async function main() {
  await connectDB();
  if (CLEAN) {
    await CustomPage.deleteOne({ slug: SLUG });
    console.log(`[seed:pages] 已删除演示页面 /p/${SLUG}`);
  } else if (SLUG !== 'demo-page') {
    await fillExisting(SLUG);
  } else {
    const payload = { ...DEMO, blocks: cleanCustomPageBlocks(DEMO.blocks) };
    const existing = await CustomPage.findOne({ slug: SLUG });
    if (existing) await CustomPage.updateOne({ _id: existing._id }, { $set: payload });
    else {
      const max = (await CustomPage.findOne().sort({ order: -1 }))?.order ?? -1;
      await CustomPage.create({ ...payload, order: max + 1 });
    }
    console.log(`[seed:pages] 已写入演示页面 /p/${SLUG}`);
  }
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('[seed:pages] 失败:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
