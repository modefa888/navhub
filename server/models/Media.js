import mongoose from 'mongoose';

// 影视分享:海报、年份/地区/类型、演职员、简介、分享链接与剧照(多张)
const mediaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // 分类名存文本(与 APP 一致),分类目录在 MediaCategory / MediaSubcategory 中单独维护
    category: { type: String, default: '', maxlength: 30 },
    subcategory: { type: String, default: '', maxlength: 30 },
    poster: { type: String, default: '', maxlength: 500 },        // 竖版海报(详情页左侧)
    backdrop: { type: String, default: '', maxlength: 500 },      // 横版剧照/封面(首页卡片)
    description: { type: String, default: '', maxlength: 500 },
    details: { type: String, default: '', maxlength: 10000 },     // Markdown 详情
    year: { type: String, default: '', maxlength: 20 },
    region: { type: String, default: '', maxlength: 30 },
    type: { type: String, default: '电影', maxlength: 20 },        // 电影 / 电视剧 / 综艺 / 动漫 / 纪录片
    director: { type: String, default: '', maxlength: 120 },
    cast: { type: String, default: '', maxlength: 300 },
    rating: { type: String, default: '', maxlength: 10 },          // 评分,如 8.9
    duration: { type: String, default: '', maxlength: 30 },        // 片长 / 集数
    status: { type: String, default: '', maxlength: 20 },          // 已完结 / 连载中
    links: [
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
      },
    ],
    tags: [{ type: String }],
    screenshots: [{ type: String }],                              // 剧照(多张)
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('Media', mediaSchema);
