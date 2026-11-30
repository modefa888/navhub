import mongoose from 'mongoose';

// 公共评论区:网站(site)和 APP(app)共用,通过 targetType + targetId 关联目标
const commentSchema = new mongoose.Schema(
  {
    targetType: { type: String, required: true, enum: ['site', 'app'], index: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    author: { type: String, required: true, trim: true, maxlength: 24, default: '匿名访客' },
    email: { type: String, default: '', trim: true, maxlength: 120 },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    parentId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    replyTo: { type: String, default: '', trim: true, maxlength: 24 },
    likes: { type: Number, default: 0, min: 0 },
    visitorId: { type: String, required: true, trim: true, maxlength: 64, index: true },
    ip: { type: String, default: '', trim: true, maxlength: 64 },
    // approved = 正常展示,pending = 待管理员审核(开启审核后新评论默认 pending)
    status: { type: String, enum: ['approved', 'pending'], default: 'approved', index: true },
    isAdmin: { type: Boolean, default: false },
  },
  { timestamps: true }
);

commentSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
commentSchema.index({ parentId: 1, createdAt: 1 });

export default mongoose.model('Comment', commentSchema);
