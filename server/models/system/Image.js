import mongoose from 'mongoose';

// 图床上传记录:只存直链与元信息,图片本体由所选服务商或本地 uploads 目录保存
const imageSchema = new mongoose.Schema(
  {
    name: { type: String, default: '', trim: true, maxlength: 200 },
    url: { type: String, required: true, trim: true },
    provider: { type: String, required: true, index: true }, // catbox / litterbox / local / imgbb
    size: { type: Number, default: 0 },
    mime: { type: String, default: '' },
    expiresAt: { type: Date, default: null }, // 临时图床的过期时间
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false }
);

imageSchema.index({ createdAt: -1 });
imageSchema.index({ provider: 1, createdAt: -1 });

export default mongoose.model('Image', imageSchema);
