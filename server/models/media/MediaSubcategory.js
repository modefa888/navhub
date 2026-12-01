import mongoose from 'mongoose';

// 影视二级分类:挂在某个影视一级分类下
const mediaSubcategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaCategory', required: true, index: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

mediaSubcategorySchema.index({ category: 1, name: 1 }, { unique: true });

export default mongoose.model('MediaSubcategory', mediaSubcategorySchema);
