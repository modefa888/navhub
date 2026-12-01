/**
 * 按站点名/网址关键词,给现有网站批量填充「二级分类」示例值。
 *
 *   node scripts/seed-subcats.js          # 只填充为空的二级分类
 *   node scripts/seed-subcats.js --clear  # 清空所有二级分类
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import Site from '../server/models/sites/Site.js';
import Subcategory from '../server/models/sites/Subcategory.js';

// 关键词 → 二级分类
const RULES = [
  [/github|gitee|gitlab|bitbucket|codeberg/i, '代码托管'],
  [/npm|pypi|maven|composer|包管理/i, '包管理'],
  [/leetcode|算法|刷题|codewars/i, '算法刷题'],
  [/codesandbox|codepen|stackblitz|playground|can\s?i\s?use|caniuse/i, '前端工具'],
  [/chatgpt|claude|kimi|文心|通义|deepseek|对话|chat/i, '对话助手'],
  [/绘画|图像|midjourney|stable\s?diffusion|draw|图片生成/i, '图像生成'],
  [/figma|canva|设计|color|icon|字体/i, '设计素材'],
  [/notion|语雀|飞书|文档|笔记|markdown/i, '效率文档'],
  [/bilibili|youtube|视频|影视|音乐|网易云/i, '影音娱乐'],
  [/淘宝|京东|购物|亚马逊|amazon/i, '网上购物'],
];

const clear = process.argv.includes('--clear');

async function main() {
  await connectDB();

  if (clear) {
    const r = await Site.updateMany({}, { $set: { subcategory: '' } });
    const d = await Subcategory.deleteMany({});
    console.log(`已清空 ${r.modifiedCount} 条站点二级分类、${d.deletedCount} 条二级分类目录`);
    await mongoose.disconnect();
    return;
  }

  const sites = await Site.find().select('name url subcategory');
  let updated = 0;
  for (const s of sites) {
    if (s.subcategory) continue;
    const hay = `${s.name || ''} ${s.url || ''}`;
    const hit = RULES.find(([re]) => re.test(hay));
    if (!hit) continue;
    s.subcategory = hit[1];
    await s.save();
    updated++;
  }
  console.log(`已为 ${updated} 个网站填充二级分类(共 ${sites.length} 个)`);

  // 同步到「二级分类目录」,这样后台「分类」页能直接看到并可管理
  const used = await Site.find({ subcategory: { $exists: true, $ne: '' } }).select('category subcategory');
  const seen = new Set();
  let added = 0;
  for (const s of used) {
    if (!s.subcategory) continue;
    const key = `${s.category}|${s.subcategory}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const exists = await Subcategory.findOne({ category: s.category, name: s.subcategory });
    if (exists) continue;
    await Subcategory.create({ name: s.subcategory, category: s.category, order: added });
    added++;
  }
  console.log(`二级分类目录新增 ${added} 条(共 ${seen.size} 个不同二级分类)`);
  console.log('提示:后台「分类」页可增删改名;改动后需刷新或在后台做一次操作以清缓存');
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('执行失败:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
