import mongoose from 'mongoose';
import { MODEL_DEFAULT_SECTION_ORDER } from '../../utils/sectionOrder.js';

// APP 推荐:名称、图标、简介、平台、下载地址、运行截图(多张)
const appSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // APP 自己的分类(自由文本,可在后台自定义;与网站分类互不影响)
    category: { type: String, default: '', maxlength: 30 },
    subcategory: { type: String, default: '', maxlength: 30 }, // APP 二级分类(挂在上面的分类下)
    icon: { type: String, default: '' },
    description: { type: String, default: '', maxlength: 500 },
    details: { type: String, default: '', maxlength: 10000 }, // Markdown 详情介绍
    platform: { type: String, default: 'android' }, // android | ios | both
    downloadUrl: { type: String, default: '' },
    // 网盘资源:与下载地址独立,详情卡片可显示服务商图标与提取码
    netdiskLinks: [
      {
        label: { type: String, default: '网盘下载' },
        url: { type: String, default: '' },
        code: { type: String, default: '' },
      },
    ],
    version: { type: String, default: '', maxlength: 30 },
    size: { type: String, default: '', maxlength: 30 },
    tags: [{ type: String }],
    screenshots: [{ type: String }], // 运行截图(多张,详情页横向滚动查看)
    orientation: { type: String, default: 'portrait' }, // 截图方向:portrait 竖屏 / landscape 横屏
    // 详情页模块顺序:后台拖拽保存,旧数据缺少时自动按默认顺序补齐
    sectionOrder: { type: [String], default: () => [...MODEL_DEFAULT_SECTION_ORDER.app] },
    // 详情页被隐藏的模块 key(统一模式下由 Layout 决定)
    hiddenSections: { type: [String], default: () => [] },
    // true(默认):所有 APP 详情页使用后台设置的统一顺序与显示设置;false:当前 APP 使用自己的设置
    useGlobalSections: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('App', appSchema);
