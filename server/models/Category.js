import mongoose from 'mongoose';

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30 },
    icon: { type: String, default: '📁', maxlength: 16 }, // emoji 图标
    description: { type: String, default: '', maxlength: 100 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

categorySchema.index({ order: 1 });

export default mongoose.model('Category', categorySchema);
