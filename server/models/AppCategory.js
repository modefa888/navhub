import mongoose from 'mongoose';

// APP 分类:与网站分类完全独立,管理员可自定义增删改名
const appCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 30, unique: true },
    emoji: { type: String, default: '📱', maxlength: 8 },   // emoji 图标(与网站分类一致)
    icon: { type: String, default: '', maxlength: 500 },     // 图片图标 URL(填了优先显示图片)
    description: { type: String, default: '', maxlength: 100 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('AppCategory', appCategorySchema);
