import mongoose from 'mongoose';

// 分类模型工厂:A2(一级分类)与 A3(二级分类)的同构实现收敛于此。
// 注意:网站(site)的一级分类字段结构不同(用 icon 存 emoji、image 存图片 URL,
// 且 name 无 unique、带 order 索引),保留在 models/sites/Category.js,不纳入本工厂。
// 其余四模块(app/media/article/book)的一级分类 + 五模块的二级分类均由此生成。

const { ObjectId } = mongoose.Schema.Types;

/**
 * 生成一级分类模型
 * @param {string} modelName Mongoose 模型名(保持与合并前一致,如 'AppCategory')
 * @param {string} emoji 默认 emoji 图标
 */
export function createCategoryModel(modelName, emoji) {
  const schema = new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 30, unique: true },
      emoji: { type: String, default: emoji, maxlength: 8 },
      icon: { type: String, default: '', maxlength: 500 }, // 图片图标 URL(填了优先显示图片)
      description: { type: String, default: '', maxlength: 100 },
      order: { type: Number, default: 0 },
    },
    { timestamps: true }
  );
  return mongoose.model(modelName, schema);
}

/**
 * 生成二级分类模型(挂在某个一级分类下)
 * @param {string} modelName Mongoose 模型名(如 'AppSubcategory')
 * @param {string} parentRef 父级一级分类模型名(如 'AppCategory')
 */
export function createSubcategoryModel(modelName, parentRef) {
  const schema = new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true, maxlength: 30 },
      category: { type: ObjectId, ref: parentRef, required: true, index: true },
      order: { type: Number, default: 0 },
    },
    { timestamps: true }
  );
  schema.index({ category: 1, name: 1 }, { unique: true });
  return mongoose.model(modelName, schema);
}
