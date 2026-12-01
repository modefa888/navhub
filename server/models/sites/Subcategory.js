import mongoose from 'mongoose';

// 二级分类:挂在某个一级分类下,名称可自定义(与站点上的 subcategory 文本对应)
const subcategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

subcategorySchema.index({ category: 1, name: 1 }, { unique: true });

export default mongoose.model('Subcategory', subcategorySchema);
