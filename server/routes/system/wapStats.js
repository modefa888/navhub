import { Router } from 'express';
import mongoose from 'mongoose';
import WapStat from '../../models/system/WapStat.js';
import { requireAuth } from '../../middleware/auth.js';
import { trackWap } from '../../utils/wapTrack.js';

const router = Router();

// 首页访问埋点(公开):每次打开首页时前端上报一次,记录设备/系统/浏览器/IP
router.post('/visit', async (req, res) => {
  trackWap({ kind: 'home', targetName: '首页', action: 'visit', ua: req.headers['user-agent'], req });
  res.json({ ok: true });
});

// 访问数据统计(管理员):按维度聚合全端流量(桌面 + 移动)
// 返回:总览、按设备、按系统、按浏览器、按动作、按站点 Top、近 N 天趋势、桌面/移动分端汇总
router.get('/', requireAuth, async (_req, res) => {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [total, today, byDevice, byOs, byBrowser, byAction, byKind, byTarget, daily, desktop, mobile, home, byProvince, byProvinceDetail] = await Promise.all([
    WapStat.countDocuments(),
    WapStat.countDocuments({ at: { $gte: todayStart } }),
    WapStat.aggregate([{ $group: { _id: '$deviceKey', n: { $sum: 1 } } }]),
    WapStat.aggregate([{ $group: { _id: '$os', n: { $sum: 1 } } }]),
    WapStat.aggregate([{ $group: { _id: '$browser', n: { $sum: 1 } } }]),
    WapStat.aggregate([{ $group: { _id: '$action', n: { $sum: 1 } } }]),
    // 按内容模块聚合(网站/APP/影视/文章/首页)
    WapStat.aggregate([{ $group: { _id: '$kind', n: { $sum: 1 } } }]),
    // Top 目标(排除首页,首页 targetId 为 null 且单独统计)
    WapStat.aggregate([
      { $match: { kind: { $ne: 'home' } } },
      { $group: { _id: { id: '$targetId', name: '$targetName', kind: '$kind' }, n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
    // 近 14 天按天聚合(同时收集设备/系统/浏览器/动作,供趋势柱悬停提示)
    WapStat.aggregate([
      { $match: { at: { $gte: new Date(Date.now() - 14 * 24 * 3600 * 1000) } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$at' },
          },
          n: { $sum: 1 },
          devices: { $push: '$device' },
          oss: { $push: '$os' },
          browsers: { $push: '$browser' },
          actions: { $push: '$action' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    // 桌面端(电脑)汇总
    WapStat.countDocuments({ deviceKey: 'desktop' }),
    // 移动端(手机+平板)汇总
    WapStat.countDocuments({ deviceKey: { $in: ['mobile', 'tablet'] } }),
    // 首页访问量
    WapStat.countDocuments({ kind: 'home' }),
    // 按省份统计唯一用户数(去重 IP,内网/未知 IP 归入「未知」)
    WapStat.aggregate([
      { $match: { ip: { $ne: '' } } },
      { $group: { _id: '$province', ips: { $addToSet: '$ip' } } },
      { $project: { n: { $size: '$ips' } } },
    ]),
    // 按省份统计设备/系统/浏览器/动作构成(用于地图悬停提示)
    WapStat.aggregate([
      { $match: { ip: { $ne: '' } } },
      {
        $group: {
          _id: '$province',
          ips: { $addToSet: '$ip' },
          devices: { $push: '$device' },
          oss: { $push: '$os' },
          browsers: { $push: '$browser' },
          actions: { $push: '$action' },
        },
      },
      {
        $project: {
          n: { $size: '$ips' },
          devices: 1,
          oss: 1,
          browsers: 1,
          actions: 1,
        },
      },
    ]),
  ]);

  const pick = (list) =>
    Object.fromEntries((list || []).map((x) => [x._id || '未知', x.n]));

  // 省份统计:空省份(内网/未解析)归入「未知」
  const provinceMap = pick(byProvince);
  if (provinceMap[''] !== undefined) {
    provinceMap['未知'] = (provinceMap['未知'] || 0) + provinceMap[''];
    delete provinceMap[''];
  }

  // 统计数组元素分布,降序返回 [{ name, n }]
  const tally = (arr) => {
    const m = {};
    for (const v of arr || []) {
      const k = v && String(v).trim() ? String(v).trim() : '未知';
      m[k] = (m[k] || 0) + 1;
    }
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => ({ name, n }));
  };

  // 省份详细构成(唯一用户数 + 设备/系统/浏览器/动作 TOP),供地图悬停提示
  const provinceDetail = {};
  for (const row of byProvinceDetail || []) {
    const key = (row._id && row._id.trim()) || '未知';
    provinceDetail[key] = {
      n: row.n || 0,
      devices: tally(row.devices),
      oss: tally(row.oss),
      browsers: tally(row.browsers),
      actions: tally(row.actions),
    };
  }

  // 每天的详细构成(设备/系统/浏览器/动作),供趋势图悬停提示复用地图提示样式
  const trendDetail = {};
  for (const row of daily || []) {
    const key = (row._id && row._id.trim()) || '未知';
    trendDetail[key] = {
      n: row.n || 0,
      devices: tally(row.devices),
      oss: tally(row.oss),
      browsers: tally(row.browsers),
      actions: tally(row.actions),
    };
  }

  // 补齐近 14 天为连续日期序列(无数据的天补 0)
  const dailyMap = pick(daily);
  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 3600 * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    trend.push({ date: key, n: dailyMap[key] || 0 });
  }

  res.json({
    total,
    today,
    desktop, // 桌面端访问量
    mobile, // 移动端访问量(手机+平板)
    home, // 首页访问量
    byDevice: pick(byDevice),
    byOs: pick(byOs),
    byBrowser: pick(byBrowser),
    byAction: pick(byAction),
    byKind: pick(byKind), // 各内容模块访问量
    byProvince: provinceMap, // 各省唯一用户数(按 IP 去重)
    byProvinceDetail: provinceDetail, // 各省详细构成(设备/系统/浏览器/动作),供地图悬停
    topTargets: byTarget.map((x) => ({
      id: x._id.id,
      name: x._id.name,
      kind: x._id.kind,
      n: x.n,
    })),
    trend,
    trendDetail, // 每日访问构成(设备/系统/浏览器/动作),供趋势柱悬停提示
  });
});

// 单个网站/APP 的访问地区分布(管理员):按 targetId 聚合省份分布 + 设备/系统/浏览器/行为构成
router.get('/target/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  if (!id || id.length !== 24) {
    return res.status(400).json({ message: '无效的目标 ID' });
  }
  let targetId;
  try {
    targetId = new mongoose.Types.ObjectId(id);
  } catch {
    return res.status(400).json({ message: '无效的目标 ID' });
  }

  const match = { kind: { $ne: 'home' }, targetId };

  const [byProvince, detail, byProvinceDetail, total] = await Promise.all([
    WapStat.aggregate([
      { $match: { ...match, ip: { $ne: '' } } },
      { $group: { _id: '$province', ips: { $addToSet: '$ip' } } },
      { $project: { n: { $size: '$ips' } } },
    ]),
    WapStat.aggregate([
      { $match: { ...match, ip: { $ne: '' } } },
      {
        $group: {
          _id: null,
          ips: { $addToSet: '$ip' },
          devices: { $push: '$device' },
          oss: { $push: '$os' },
          browsers: { $push: '$browser' },
          actions: { $push: '$action' },
        },
      },
      {
        $project: {
          n: { $size: '$ips' },
          devices: 1,
          oss: 1,
          browsers: 1,
          actions: 1,
        },
      },
    ]),
    // 按省份拆分设备/系统/浏览器/行为构成(用于站点详情弹窗地图悬停信息列表)
    WapStat.aggregate([
      { $match: { ...match, ip: { $ne: '' } } },
      {
        $group: {
          _id: '$province',
          ips: { $addToSet: '$ip' },
          devices: { $push: '$device' },
          oss: { $push: '$os' },
          browsers: { $push: '$browser' },
          actions: { $push: '$action' },
        },
      },
      {
        $project: {
          n: { $size: '$ips' },
          devices: 1,
          oss: 1,
          browsers: 1,
          actions: 1,
        },
      },
    ]),
    WapStat.countDocuments(match),
  ]);

  const tally = (arr) => {
    const m = {};
    for (const v of arr || []) {
      const k = v && String(v).trim() ? String(v).trim() : '未知';
      m[k] = (m[k] || 0) + 1;
    }
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => ({ name, n }));
  };

  // 省份唯一用户数,空省份归入「未知」
  const provinceMap = {};
  for (const row of byProvince) {
    const key = (row._id && row._id.trim()) || '未知';
    provinceMap[key] = (provinceMap[key] || 0) + (row.n || 0);
  }

  const d = detail[0] || { n: 0, devices: [], oss: [], browsers: [], actions: [] };

  // 按省份拆分的详细构成,供站点详情弹窗地图悬停信息列表
  const provinceDetail = {};
  for (const row of byProvinceDetail || []) {
    const key = (row._id && row._id.trim()) || '未知';
    provinceDetail[key] = {
      n: row.n || 0,
      devices: tally(row.devices),
      oss: tally(row.oss),
      browsers: tally(row.browsers),
      actions: tally(row.actions),
    };
  }

  res.json({
    total,
    byProvince: provinceMap,
    byProvinceDetail: provinceDetail,
    detail: {
      n: d.n || 0,
      devices: tally(d.devices),
      oss: tally(d.oss),
      browsers: tally(d.browsers),
      actions: tally(d.actions),
    },
  });
});

// 清空访问统计(管理员)
router.delete('/', requireAuth, async (_req, res) => {
  const r = await WapStat.deleteMany({});
  res.json({ message: `已清空 ${r.deletedCount || 0} 条访问统计`, deleted: r.deletedCount || 0 });
});

export default router;
