import mongoose from 'mongoose';
import { CATEGORY_TYPES } from '../../utils/categoryTypes.js';

// 公共评论区:网站(site)、APP(app)和影视分享(media)共用,通过 targetType + targetId 关联目标
const commentSchema = new mongoose.Schema(
  {
    targetType: { type: String, required: true, enum: [...CATEGORY_TYPES], index: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    author: { type: String, required: true, trim: true, maxlength: 24, default: '匿名访客' },
    email: { type: String, default: '', trim: true, maxlength: 120 },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    parentId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    replyTo: { type: String, default: '', trim: true, maxlength: 24 },
    likes: { type: Number, default: 0, min: 0 },
    visitorId: { type: String, required: true, trim: true, maxlength: 64, index: true },
    ip: { type: String, default: '', trim: true, maxlength: 64 },
    // 访客环境(发布时由请求头解析入库,后台评论页展示)
    ipGeo: { type: String, default: '', trim: true, maxlength: 120 },
    ua: { type: String, default: '', trim: true, maxlength: 512 },
    device: { type: String, default: '', trim: true, maxlength: 20 },
    deviceKey: { type: String, default: '', trim: true, maxlength: 20 },
    os: { type: String, default: '', trim: true, maxlength: 40 },
    browser: { type: String, default: '', trim: true, maxlength: 60 },
    referer: { type: String, default: '', trim: true, maxlength: 300 },
    screen: { type: String, default: '', trim: true, maxlength: 24 },
    lang: { type: String, default: '', trim: true, maxlength: 40 },
    // approved = 正常展示,pending = 待管理员审核(开启审核后新评论默认 pending),hidden = 管理员隐藏
    status: { type: String, enum: ['approved', 'pending', 'hidden'], default: 'approved', index: true },
    hiddenAt: { type: Date, default: null },
    // 被隐藏 / 待审的评论重新放出来时留痕,后台显示「已恢复显示」
    restoredAt: { type: Date, default: null },
    restoredBy: { type: String, default: '', trim: true, maxlength: 40 },
    isAdmin: { type: Boolean, default: false },
  },
  { timestamps: true }
);

commentSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
commentSchema.index({ parentId: 1, createdAt: 1 });

export default mongoose.model('Comment', commentSchema);
