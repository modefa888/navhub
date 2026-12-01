import mongoose from 'mongoose';

// 文章二级分类:挂在某个文章一级分类下
const articleSubcategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'ArticleCategory', required: true, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

articleSubcategorySchema.index({ category: 1, name: 1 }, { unique: true });

export default mongoose.model('ArticleSubcategory', articleSubcategorySchema);
