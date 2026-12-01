import mongoose from 'mongoose';

const siteSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    url: { type: String, required: true, trim: true, maxlength: 500 },
    description: { type: String, default: '', maxlength: 200 },
    details: { type: String, default: '', maxlength: 10000 }, // Markdown 详情介绍
    icon: { type: String, default: '' }, // 图标 URL,为空时前端用首字母回退
    tags: { type: [String], default: [] }, // 标签,详情页展示并参与搜索,最多 8 个
    screenshot: { type: String, default: '', maxlength: 500 }, // 截图 URL,为空时详情页用截图服务自动生成
    needVerify: { type: Boolean, default: false }, // 该站有访问验证(如 Cloudflare):详情页显示「需自行查看」,跳过延迟检测与自动截图
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    subcategory: { type: String, default: '', maxlength: 30 }, // 二级分类(自由文本,同一级分类下自定义)
    order: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    views: { type: Number, default: 0 }, // 详情页浏览量
    likes: { type: Number, default: 0 },
    lastClickedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

siteSchema.index({ category: 1, order: 1 });

export default mongoose.model('Site', siteSchema);
