import mongoose from 'mongoose';

// APP 二级分类:挂在某个 APP 一级分类下
const appSubcategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'AppCategory', required: true, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

appSubcategorySchema.index({ category: 1, name: 1 }, { unique: true });

export default mongoose.model('AppSubcategory', appSubcategorySchema);
