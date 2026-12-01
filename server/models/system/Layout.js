import mongoose from 'mongoose';

// 首页区块顺序:把网站分类与 APP 推荐放在同一个序列里排序
// sections 元素: "cat:<分类id>" 或 "app"
const layoutSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    sections: { type: [String], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('Layout', layoutSchema);
