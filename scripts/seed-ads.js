import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import Ad from '../server/models/ads/Ad.js';
import Category from '../server/models/sites/Category.js';

// 演示广告:按 name 幂等写入,重复执行只更新不重复新增
const DEMO_ADS = [
  {
    name: 'Demo-模拟卡片-常用推荐',
    type: 'card',
    position: 'inline',
    category: '常用推荐',
    title: '站点监控助手',
    description: '7×24 小时可用性检测',
    imageUrl: '/demo-card.svg',
    linkUrl: 'https://example.com',
    heat: 256,
    closable: true,
  },
  {
    name: 'Demo-模拟卡片-开发工具',
    type: 'card',
    position: 'inline',
    category: '开发工具',
    title: '代码片段库',
    description: '常用代码片段速查',
    imageUrl: '',
    linkUrl: 'https://example.com',
    heat: 128,
    closable: true,
  },
  {
    name: 'Demo-模拟卡片-AI 工具',
    type: 'card',
    position: 'inline',
    category: 'AI 工具',
    title: 'AI 绘图工作台',
    description: '一句话生成插画海报',
    imageUrl: '/demo-card.svg',
    linkUrl: 'https://example.com',
    heat: 88,
    closable: true,
  },
  {
    name: 'Demo-纯图片卡片',
    type: 'card',
    position: 'inline',
    category: '设计创意',
    title: '纯图片广告 Demo',
    imageUrl: '/demo-card-image.svg',
    linkUrl: 'https://example.com',
    imageOnly: true,
    closable: true,
  },
  {
    name: 'Demo-文字广告-可关闭',
    type: 'text',
    position: 'inline',
    category: '常用推荐',
    title: '限时活动 · 点击了解',
    description: '这是一条可关闭的演示广告,关闭后 1 小时自动恢复',
    linkUrl: 'https://example.com',
    closable: true,
  },
];

await connectDB();

const categories = await Category.find().lean();
const catId = (name) => categories.find((c) => c.name === name)?._id || null;
let maxOrder = (await Ad.findOne().sort({ order: -1 }))?.order ?? -1;

for (const item of DEMO_ADS) {
  const afterCategory = item.category ? catId(item.category) : null;
  if (item.category && !afterCategory) {
    console.warn(`[demo-ads] 未找到分类「${item.category}」,跳过 ${item.name}`);
    continue;
  }
  const data = {
    name: item.name,
    type: item.type,
    position: item.position,
    afterCategory,
    title: item.title || '',
    description: item.description || '',
    imageUrl: item.imageUrl || '',
    linkUrl: item.linkUrl || '',
    html: item.html || '',
    enabled: true,
    closable: item.closable === true,
    heat: item.heat || 0,
    imageOnly: item.imageOnly === true,
  };
  const exists = await Ad.findOne({ name: item.name }).lean();
  if (!exists) data.order = ++maxOrder;
  await Ad.updateOne({ name: item.name }, { $set: data }, { upsert: true });
  console.log(`[demo-ads] ${exists ? '更新' : '新增'}: ${item.name}`);
}

console.log('[demo-ads] 完成');
await mongoose.disconnect();
