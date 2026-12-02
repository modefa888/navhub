import mongoose from 'mongoose';

// 图书二级分类:挂在某个图书一级分类下
const bookSubcategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'BookCategory', required: true, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

bookSubcategorySchema.index({ category: 1, name: 1 }, { unique: true });

export default mongoose.model('BookSubcategory', bookSubcategorySchema);
