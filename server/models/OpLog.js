import mongoose from 'mongoose';

// 管理员操作日志:由 audit 中间件在每次后台写操作成功后写入
// action: create 新增 / update 修改 / delete 删除 / reorder 排序 / import 导入
//         export 导出 / review 审核 / password 改密 / login 登录
const opLogSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now, index: true },
    username: { type: String, default: '', trim: true }, // 操作人
    action: { type: String, required: true, index: true },
    target: { type: String, required: true, index: true }, // site / category / ad / app / comment ...
    label: { type: String, default: '', trim: true, maxlength: 120 }, // 操作对象名称
    detail: { type: String, default: '', trim: true, maxlength: 300 }, // 补充说明
    // 修改类操作的字段级明细:[{ field, label, from, to }],后台展开可看具体改了什么
    changes: {
      type: [
        {
          _id: false,
          field: { type: String, default: '' },
          label: { type: String, default: '' },
          from: { type: String, default: '' },
          to: { type: String, default: '' },
        },
      ],
      default: [],
    },
    method: { type: String, default: '' },
    path: { type: String, default: '' },
    status: { type: Number, default: 0 },
    ip: { type: String, default: '' },
    entityIds: { type: [String], default: [] }, // 本次新增的实体 id(可整批回撤)
    catIds: { type: [String], default: [] }, // 本次新增的分类 id(导入时用)
    reverted: { type: Boolean, default: false }, // 是否已回撤
    revertedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

opLogSchema.index({ at: -1 });
opLogSchema.index({ target: 1, at: -1 });

export default mongoose.model('OpLog', opLogSchema);
