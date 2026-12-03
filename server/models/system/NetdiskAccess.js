import mongoose from 'mongoose';

// 网盘访问保护:按内容条目独立配置(key = `${type}:${id}`)。
// 前台公开接口只给数量,游客输入本条目密码后才从后端取真实链接。
// 密码明文保存,与项目登录密码策略一致;任何公开接口都不会回传它。
const netdiskAccessSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    type: { type: String, required: true },                  // app / media / book / photo / page
    targetId: { type: String, required: true },
    enabled: { type: Boolean, default: false },               // 是否启用密码保护(且有密码时才生效)
    password: { type: String, default: '' },                 // 明文保存,不对外输出
    hint: { type: String, default: '' },                      // 可选提示文字,公开展示
  },
  { timestamps: true }
);

export default mongoose.model('NetdiskAccess', netdiskAccessSchema);
