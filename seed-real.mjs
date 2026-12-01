import mongoose from 'mongoose';

const targets = JSON.parse((await import('fs')).readFileSync('/tmp/real-targets.json', 'utf8'));

// 每个目标分配的访问量(头部站点多,尾部少)
const visitCounts = [
  185, 168, 152, 140, 128, 118, 108, 98, 90, 82, 74, 66, 58, 50, 44, // 15 个站点
  96, 88, 78, 70, 62, 54, 46, 38, 30, // 9 个 APP
];

// 省份池(带权重,发达地区多)
const PROVINCE_POOL = [
  ['广东省', 12], ['江苏省', 10], ['浙江省', 9], ['山东省', 8], ['北京市', 8],
  ['上海市', 8], ['四川省', 7], ['湖北省', 6], ['河南省', 6], ['福建省', 6],
  ['湖南省', 5], ['安徽省', 5], ['河北省', 5], ['陕西省', 4], ['重庆市', 4],
  ['辽宁省', 4], ['江西省', 3], ['广西壮族自治区', 3], ['云南省', 3], ['山西省', 3],
  ['天津市', 3], ['黑龙江省', 2], ['吉林省', 2], ['贵州省', 2], ['内蒙古自治区', 2],
  ['甘肃省', 1], ['新疆维吾尔自治区', 1], ['海南省', 1], ['宁夏回族自治区', 1],
  ['青海省', 1], ['西藏自治区', 1], ['台湾省', 1], ['香港特别行政区', 1], ['澳门特别行政区', 1],
];
const TOTAL_WEIGHT = PROVINCE_POOL.reduce((s, [, w]) => s + w, 0);

const OS_LIST = [
  ['Windows 10/11', 'Chrome 131', 'desktop', '电脑'],
  ['Windows 10/11', 'Edge 131', 'desktop', '电脑'],
  ['macOS 15.1', 'Safari 18', 'desktop', '电脑'],
  ['macOS 15.1', 'Chrome 131', 'desktop', '电脑'],
  ['iOS 18.5', 'Safari 18', 'mobile', '手机'],
  ['iOS 18.5', '微信 8.0', 'mobile', '手机'],
  ['Android 15', 'Chrome 131', 'mobile', '手机'],
  ['Android 15', '微信 8.0', 'mobile', '手机'],
  ['鸿蒙', '华为浏览器', 'mobile', '手机'],
];
const ACTION_LIST = ['view', 'click', 'like'];

function rand(n) { return Math.floor(Math.random() * n); }
function pickProvince() {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const [name, w] of PROVINCE_POOL) { r -= w; if (r <= 0) return name; }
  return '广东省';
}

const docs = [];
let ipCounter = 1000;

for (let ti = 0; ti < targets.sites.length && ti < 15; ti++) {
  const site = targets.sites[ti];
  const visits = visitCounts[ti];
  const userCount = Math.max(3, Math.round(visits * 0.55)); // 唯一用户数(约访问量的55%)
  for (let u = 0; u < userCount; u++) {
    ipCounter++;
    const ip = `198.18.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
    const province = pickProvince();
    const acts = 1 + rand(2);
    for (let a = 0; a < acts; a++) {
      const [os, browser, deviceKey, device] = OS_LIST[rand(OS_LIST.length)];
      const action = ACTION_LIST[rand(ACTION_LIST.length)];
      docs.push({
        kind: 'site', targetId: new mongoose.Types.ObjectId(site.id), targetName: site.name,
        action, device, deviceKey, os, browser, ip, province,
        at: new Date(Date.now() - rand(13 * 24 * 3600 * 1000)),
      });
    }
  }
}
for (let ai = 0; ai < targets.apps.length; ai++) {
  const app = targets.apps[ai];
  const visits = visitCounts[15 + ai];
  const userCount = Math.max(3, Math.round(visits * 0.55));
  for (let u = 0; u < userCount; u++) {
    ipCounter++;
    const ip = `198.18.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
    const province = pickProvince();
    const acts = 1 + rand(2);
    for (let a = 0; a < acts; a++) {
      const [os, browser, deviceKey, device] = OS_LIST[rand(OS_LIST.length)];
      const action = ACTION_LIST[rand(ACTION_LIST.length)];
      docs.push({
        kind: 'app', targetId: new mongoose.Types.ObjectId(app.id), targetName: app.name,
        action, device, deviceKey, os, browser, ip, province,
        at: new Date(Date.now() - rand(13 * 24 * 3600 * 1000)),
      });
    }
  }
}

// 加少量首页访问(内网IP,无省份)
for (let i = 0; i < 20; i++) {
  docs.push({
    kind: 'home', targetId: null, targetName: '首页', action: 'visit',
    device: '电脑', deviceKey: 'desktop', os: 'Windows 10/11', browser: 'Chrome 131',
    ip: '127.0.0.1', province: '', at: new Date(Date.now() - rand(6 * 24 * 3600 * 1000)),
  });
}

console.log('生成记录:', docs.length, '条 | 站点 15 个 + APP 9 个');

await mongoose.connect('mongodb://mongodb:xsrfmxHxsEPMR5jP@127.0.0.1:27017/navhub?authSource=admin');
const WapStat = mongoose.model('WapStat', new mongoose.Schema({}, { strict: false }), 'wapstats');
await WapStat.deleteMany({}); // 清空旧数据(含示例站点)
await WapStat.insertMany(docs);
console.log('已写入', docs.length, '条');
await mongoose.disconnect();
