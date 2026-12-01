import WapStat from '../models/system/WapStat.js';
import { describeClient, clientIp, lookupIpRegion } from './clientInfo.js';

// 访问埋点工具:记录所有设备的浏览、点击、点赞、首页访问(手机/平板/桌面),机器人排除
// 由 site/app 的 view/click/like 接口及首页 visit 接口在计数后调用(异步,失败不影响主流程)

export function trackWap({ kind, targetId = null, targetName = '', action, ua = '', req = null }) {
  try {
    const env = describeClient(ua);
    if (env.deviceKey === 'bot' || env.deviceKey === 'unknown') return; // 机器人/无 UA 不记入统计
    const ip = req ? clientIp(req) : '';
    WapStat.create({
      kind,
      targetId: targetId || null,
      targetName: String(targetName || '').slice(0, 60),
      action,
      device: env.device,
      deviceKey: env.deviceKey,
      os: env.os,
      browser: env.browser,
      ip,
    }).then((doc) => {
      // 异步解析 IP 归属省份(内网 IP 或解析失败则留空,不影响主流程)
      if (!ip) return;
      lookupIpRegion(ip).then((region) => {
        if (region?.province) {
          WapStat.updateOne({ _id: doc._id }, { $set: { province: region.province } }).catch(() => {});
        }
      }).catch(() => {});
    }).catch((err) => console.warn('[wap] 写入访问埋点失败:', err.message));
  } catch {
    /* 埋点失败静默忽略 */
  }
}
