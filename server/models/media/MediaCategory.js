import mongoose from 'mongoose';

// 影视一级分类:独立于网站 / APP 分类,管理员可自定义增删改名
const mediaCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30, unique: true },
    emoji: { type: String, default: '🎬', maxlength: 8 },
    icon: { type: String, default: '', maxlength: 500 },
    description: { type: String, default: '', maxlength: 100 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('MediaCategory', mediaCategorySchema);
