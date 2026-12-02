import mongoose from 'mongoose';
import { CATEGORY_TYPES } from '../../utils/categoryTypes.js';

// 访问统计:记录所有设备(手机/平板/桌面)的浏览、点击、点赞埋点
// 用于管理面板「WAP」模块统计全端流量,机器人已在上游过滤。
// deviceKey: mobile=手机, tablet=平板, desktop=电脑(来自 clientInfo.describeClient)
const wapStatSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: [...CATEGORY_TYPES, 'home'], required: true, index: true }, // 埋点来源:网站 / APP / 影视 / 文章 / 图书 / 首页
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true }, // 站点或 APP 的 id(首页无具体目标,为 null)
    targetName: { type: String, default: '', trim: true, maxlength: 60 }, // 冗余存名称,方便聚合展示
    action: { type: String, enum: ['view', 'click', 'like', 'visit'], required: true, index: true }, // 浏览 / 点击 / 点赞 / 首页访问
    device: { type: String, default: '', trim: true, maxlength: 20 }, // 手机 / 平板 / 电脑
    deviceKey: { type: String, default: '', trim: true, maxlength: 20 }, // mobile / tablet / desktop
    os: { type: String, default: '', trim: true, maxlength: 40 }, // iOS / Android / 鸿蒙…
    browser: { type: String, default: '', trim: true, maxlength: 40 }, // 微信 / Safari / Chrome…
    ip: { type: String, default: '', trim: true, maxlength: 64 }, // 访客 IP(用于地区统计去重)
    province: { type: String, default: '', trim: true, maxlength: 40 }, // IP 归属省份(异步解析,可能为空)
    at: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true, versionKey: false }
);

wapStatSchema.index({ at: -1 });
wapStatSchema.index({ action: 1, at: -1 });
wapStatSchema.index({ deviceKey: 1 });
wapStatSchema.index({ targetId: 1, at: -1 });
wapStatSchema.index({ province: 1 });

export default mongoose.model('WapStat', wapStatSchema);
