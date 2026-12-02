import mongoose from 'mongoose';

// 每个图床独立的代理配置与最近一次可用性测试结果
const imageBedConfigSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true, unique: true, index: true },
    proxy: { type: String, default: '', trim: true, maxlength: 300 },
    // 需要密钥的图床(如 ImgBB)用,存管理后台配置的 API Key
    apiKey: { type: String, default: '', trim: true, maxlength: 300 },
    // null = 未测试;false = 最近一次测试失败(列表置灰)
    available: { type: Boolean, default: null },
    testedAt: { type: Date, default: null },
    lastError: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model('ImageBedConfig', imageBedConfigSchema);
