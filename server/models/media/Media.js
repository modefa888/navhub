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
    playLinks: [
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
      },
    ],
    netdiskLinks: [
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
        code: { type: String, default: '', maxlength: 20 },        // 网盘提取码
      },
    ],
    tags: [{ type: String }],
    screenshots: [{ type: String }],                              // 剧照(多张)
    usePlayer: { type: Boolean, default: false },                 // 播放链接在详情页内置播放器直接播放
    // 详情页模块显示顺序,由后台预览卡片拖拽生成
    sectionOrder: {
      type: [String],
      default: ['hero', 'player', 'share', 'play', 'netdisk', 'details', 'shots', 'stats', 'actions', 'related', 'comments'],
    },
    // 详情页被隐藏的模块 key(统一模式下由 Layout 决定)
    hiddenSections: { type: [String], default: [] },
    // true(默认):所有影视详情页使用后台设置的统一顺序与显示设置;false:当前影视使用自己的设置
    useGlobalSections: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('Media', mediaSchema);
