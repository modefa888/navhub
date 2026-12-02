import mongoose from 'mongoose';

// 评论全局设置:单例文档(key 固定为 default)
const commentSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    enabled: { type: Boolean, default: true },        // 评论总开关
    hideModule: { type: Boolean, default: false },    // 前台完全隐藏评论区模块(含标题),与 enabled 独立
    interval: { type: Number, default: 0, min: 0, max: 3600 }, // 同一访客发布间隔(秒),0 不限制
    keywords: { type: [String], default: [] },        // 屏蔽关键词,命中则拒绝发布
    requireEmail: { type: Boolean, default: false },  // 是否必须填写邮箱
    maxLength: { type: Number, default: 200, min: 20, max: 2000 }, // 单条评论最大字数
    moderation: { type: Boolean, default: false },    // 新评论是否需要管理员审核后展示
    blockLinks: { type: Boolean, default: true },     // 是否禁止评论包含网址/链接
    ipLimit: { type: Number, default: 0, min: 0, max: 100 }, // 单 IP 每小时最多评论数,0 不限制
  },
  { timestamps: true }
);

export default mongoose.model('CommentSettings', commentSettingsSchema);
