import mongoose from 'mongoose';
import { CUSTOM_PAGE_BLOCK_TYPES } from '../../utils/customPageBlocks.js';

// 自定义页面：由后台拖拽区块拼装，按 slug 对外访问。
// data 用 Mixed 保存，写入前由 server/utils/customPageBlocks.js 按 type 严格清洗。

const blockSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 60 },
    type: { type: String, required: true, enum: CUSTOM_PAGE_BLOCK_TYPES },
    data: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { _id: false }
);

const customPageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 80, index: true },
    description: { type: String, default: '', maxlength: 500 },
    blocks: { type: [blockSchema], default: () => [] },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export default mongoose.model('CustomPage', customPageSchema);
