import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    icon: { type: String, default: '📁', maxlength: 16 }, // emoji 图标
    image: { type: String, default: '', maxlength: 500 }, // 图片图标 URL(填了优先显示图片)
    description: { type: String, default: '', maxlength: 100 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

categorySchema.index({ order: 1 });

export default mongoose.model('Category', categorySchema);
