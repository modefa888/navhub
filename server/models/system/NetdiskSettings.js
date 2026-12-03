import mongoose from 'mongoose';

// 已弃用的全局网盘设置单例(key=default),仅保留兼容旧数据。
// 当前前台校验走 NetdiskAccess(type:id) 的条目级密码,本模型不再参与解锁。
const netdiskSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    enabled: { type: Boolean, default: false },   // 是否启用密码保护(且有密码时才生效)
    password: { type: String, default: '' },      // 明文保存,与项目登录密码策略一致;接口不会回传
    hint: { type: String, default: '' },          // 可选提示文字,公开展示
  },
  { timestamps: true }
);

export default mongoose.model('NetdiskSettings', netdiskSettingsSchema);
