import mongoose from 'mongoose';
import { DETAIL_SECTIONS, MODEL_DEFAULT_SECTION_ORDER } from '../../utils/sectionOrder.js';

// 写真/图片:标题、封面、瀑布流图集、拍摄信息、简介、Markdown 详情、网盘 / 下载地址与标签
// 分类名存文本(与 APP / 影视 / 图书一致),分类目录在 PhotoCategory / PhotoSubcategory 中单独维护

const photoSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },       // 写真标题
    category: { type: String, default: '', maxlength: 30 },
    subcategory: { type: String, default: '', maxlength: 30 },
    cover: { type: String, default: '', maxlength: 500 },                     // 主封面(首页卡片 / 详情页头部)
    covers: { type: [String], default: () => [] },                            // 头部轮播图
    images: { type: [String], default: () => [] },                            // 写真图集(详情页瀑布流)
    author: { type: String, default: '', maxlength: 60 },                     // 摄影师 / 作者
    model: { type: String, default: '', maxlength: 60 },                      // 出镜人物
    location: { type: String, default: '', maxlength: 120 },                  // 拍摄地点
    source: { type: String, default: '', maxlength: 120 },                    // 来源 / 发布渠道
    publishDate: { type: String, default: '', maxlength: 30 },                // 发布日期(文本,便于自由填写)
    description: { type: String, default: '', maxlength: 500 },               // 摘要
    details: { type: String, default: '', maxlength: 10000 },                 // Markdown 正文
    netdiskLinks: [                                                            // 网盘资源(含提取码)
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
        code: { type: String, default: '', maxlength: 20 },
      },
    ],
    links: [                                                                   // 下载地址
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
      },
    ],
    tags: [{ type: String }],
    // 详情页模块显示顺序,由后台预览卡片拖拽生成
    sectionOrder: { type: [String], default: () => [...MODEL_DEFAULT_SECTION_ORDER.photo] },
    hiddenSections: { type: [String], default: () => [] },
    useGlobalSections: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const PHOTO_DETAIL_SECTIONS = DETAIL_SECTIONS.photo;
export default mongoose.model('Photo', photoSchema);
