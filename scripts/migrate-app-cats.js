/**
 * 一次性迁移:把 APP 分类整理成「一级 = APP 推荐,二级 = 效率 / 财务 / 摄影 …」
 *
 *   node scripts/migrate-app-cats.js
 *
 * 做法:新建一级分类「APP 推荐」,把原来的一级分类降级为它的二级分类,
 * 同时把 APP 的 category 统一改为「APP 推荐」、subcategory 改为原来的分类名。
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import App from '../server/models/apps/App.js';
import AppCategory from '../server/models/apps/AppCategory.js';
import AppSubcategory from '../server/models/apps/AppSubcategory.js';

const PARENT = 'APP 推荐';

async function main() {
  await connectDB();

  let parent = await AppCategory.findOne({ name: PARENT });
  if (!parent) {
    parent = await AppCategory.create({ name: PARENT, order: -1 });
    console.log(`已创建一级分类「${PARENT}」`);
  }

  const cats = await AppCategory.find({ name: { $ne: PARENT } }).sort({ order: 1 });
  let order = 0;
  for (const cat of cats) {
    // 原一级分类 → 变成「APP 推荐」的二级分类
    const exists = await AppSubcategory.findOne({ category: parent._id, name: cat.name });
    if (!exists) {
      await AppSubcategory.create({ name: cat.name, category: parent._id, order: order++ });
    }
    // APP 数据:category → APP 推荐,subcategory → 原来的分类名
    const r = await App.updateMany(
      { category: cat.name },
      { $set: { category: PARENT, subcategory: cat.name } }
    );
    console.log(`  · ${cat.name} → 二级分类,迁移 ${r.modifiedCount} 个 APP`);
    // 清掉旧的一级分类与其旧二级
    await AppSubcategory.deleteMany({ category: cat._id });
    await AppCategory.deleteOne({ _id: cat._id });
  }

  // 兜底:category 为空或仍是旧值的 APP
  const r2 = await App.updateMany(
    { category: { $in: ['', null] } },
    { $set: { category: PARENT } }
  );
  if (r2.modifiedCount) console.log(`  · 补齐 ${r2.modifiedCount} 个未分类 APP → ${PARENT}`);

  const total = await App.countDocuments();
  const subs = await AppSubcategory.find({ category: parent._id }).sort({ order: 1 });
  console.log(`\n完成:一级「${PARENT}」下有 ${subs.length} 个二级分类(${subs.map((s) => s.name).join(' / ')}),共 ${total} 个 APP`);
  console.log('记得重启/刷新后端缓存,并重新构建前端');
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('执行失败:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
