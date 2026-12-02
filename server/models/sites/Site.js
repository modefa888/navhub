import mongoose from 'mongoose';
import { MODEL_DEFAULT_SECTION_ORDER } from '../../utils/sectionOrder.js';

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
    enabled: { type: Boolean, default: true }, // 上线/停用:false 时前台不展示(后台仍可管理)
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    subcategory: { type: String, default: '', maxlength: 30 }, // 二级分类(自由文本,同一级分类下自定义)
    // 详情页模块顺序:后台拖拽保存,旧数据缺少时自动按默认顺序补齐
    sectionOrder: { type: [String], default: () => [...MODEL_DEFAULT_SECTION_ORDER.site] },
    // 详情页被隐藏的模块 key(统一模式下由 Layout 决定)
    hiddenSections: { type: [String], default: () => [] },
    // true(默认):所有网站详情页使用后台设置的统一顺序与显示设置;false:当前网站使用自己的设置
    useGlobalSections: { type: Boolean, default: true },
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
