import mongoose from 'mongoose';

// 广告全局设置:单例文档(key 固定为 default)
// cardShared:卡片广告是否在首页与分类页共用显示
const adSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    cardShared: { type: Boolean, default: false }, // 卡片广告共用:开启后同一归属的卡片在两个页面都显示
  },
  { timestamps: true }
);

export default mongoose.model('AdSettings', adSettingsSchema);
