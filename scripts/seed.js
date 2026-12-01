import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from '../server/config/db.js';
import User from '../server/models/system/User.js';
import Category from '../server/models/sites/Category.js';
import Site from '../server/models/sites/Site.js';

const DATA = [
  {
    name: '常用推荐',
    icon: '⭐',
    description: '每天都会用到的网站',
    sites: [
      ['百度', 'https://www.baidu.com', '搜索引擎'],
      ['哔哩哔哩', 'https://www.bilibili.com', '弹幕视频网站'],
      ['知乎', 'https://www.zhihu.com', '问答社区'],
      ['淘宝', 'https://www.taobao.com', '网上购物'],
      ['京东', 'https://www.jd.com', '网上购物'],
      ['微博', 'https://weibo.com', '社交媒体'],
      ['小红书', 'https://www.xiaohongshu.com', '生活方式社区'],
      ['12306', 'https://www.12306.cn', '铁路购票'],
    ],
  },
  {
    name: '开发工具',
    icon: '💻',
    description: '程序员必备',
    sites: [
      ['GitHub', 'https://github.com', '全球最大代码托管平台'],
      ['Gitee', 'https://gitee.com', '国内代码托管平台'],
      ['npm', 'https://www.npmjs.com', 'Node.js 包管理'],
      ['V2EX', 'https://v2ex.com', '创意工作者社区'],
      ['掘金', 'https://juejin.cn', '开发者技术社区'],
      ['LeetCode', 'https://leetcode.cn', '算法刷题'],
      ['CodePen', 'https://codepen.io', '前端代码 playground'],
      ['Can I use', 'https://caniuse.com', '浏览器兼容性查询'],
    ],
  },
  {
    name: 'AI 工具',
    icon: '🤖',
    description: '大模型与 AI 应用',
    sites: [
      ['ChatGPT', 'https://chatgpt.com', 'OpenAI 对话助手'],
      ['Claude', 'https://claude.ai', 'Anthropic 对话助手'],
      ['DeepSeek', 'https://chat.deepseek.com', '深度求索大模型'],
      ['Kimi', 'https://kimi.moonshot.cn', '月之暗面长文本助手'],
      ['通义千问', 'https://tongyi.aliyun.com', '阿里大模型'],
      ['豆包', 'https://www.doubao.com', '字节跳动 AI 助手'],
      ['Hugging Face', 'https://huggingface.co', 'AI 模型社区'],
    ],
  },
  {
    name: '设计创意',
    icon: '🎨',
    description: '设计与灵感',
    sites: [
      ['Figma', 'https://www.figma.com', '在线 UI 设计'],
      ['Dribbble', 'https://dribbble.com', '设计师作品社区'],
      ['Canva 可画', 'https://www.canva.cn', '在线平面设计'],
      ['站酷', 'https://www.zcool.com.cn', '设计师社区'],
      ['iconfont', 'https://www.iconfont.cn', '阿里巴巴图标库'],
      ['Unsplash', 'https://unsplash.com', '免费高清图库'],
      ['Coolors', 'https://coolors.co', '配色工具'],
    ],
  },
  {
    name: '学习文档',
    icon: '📚',
    description: '教程与官方文档',
    sites: [
      ['MDN Web Docs', 'https://developer.mozilla.org/zh-CN/', 'Web 技术权威文档'],
      ['菜鸟教程', 'https://www.runoob.com', '编程入门教程'],
      ['Vue 官方文档', 'https://cn.vuejs.org', 'Vue.js 中文文档'],
      ['React 官方文档', 'https://zh-hans.react.dev', 'React 中文文档'],
      ['Node.js', 'https://nodejs.org/zh-cn', 'Node.js 官网'],
      ['MongoDB', 'https://www.mongodb.com/docs/', 'MongoDB 文档'],
      ['Stack Overflow', 'https://stackoverflow.com', '程序员问答'],
    ],
  },
  {
    name: '影音娱乐',
    icon: '🎬',
    description: '放松一下',
    sites: [
      ['网易云音乐', 'https://music.163.com', '在线音乐'],
      ['QQ音乐', 'https://y.qq.com', '在线音乐'],
      ['腾讯视频', 'https://v.qq.com', '在线视频'],
      ['爱奇艺', 'https://www.iqiyi.com', '在线视频'],
      ['优酷', 'https://www.youku.com', '在线视频'],
      ['YouTube', 'https://www.youtube.com', '全球视频平台'],
    ],
  },
  {
    name: '办公协作',
    icon: '🧰',
    description: '效率与协作工具',
    sites: [
      ['腾讯文档', 'https://docs.qq.com', '在线文档协作'],
      ['金山文档', 'https://www.kdocs.cn', '在线文档协作'],
      ['飞书', 'https://www.feishu.cn', '字节协作平台'],
      ['钉钉', 'https://www.dingtalk.com', '阿里协作平台'],
      ['石墨文档', 'https://shimo.im', '在线文档'],
      ['ProcessOn', 'https://www.processon.com', '在线流程图'],
      ['Notion', 'https://www.notion.com', '笔记与知识库'],
    ],
  },
];

const isForce = process.argv.includes('--force');

await connectDB();

const siteCount = await Site.estimatedDocumentCount();
if (siteCount > 0 && !isForce) {
  console.log(`[seed] 数据库已有 ${siteCount} 个网站,跳过初始化。如需重置请加 --force 参数。`);
  await mongoose.disconnect();
  process.exit(0);
}
if (isForce) {
  await Promise.all([Site.deleteMany(), Category.deleteMany()]);
  console.log('[seed] 已清空旧数据(--force)');
}

// 管理员
if ((await User.estimatedDocumentCount()) === 0) {
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  await User.create({ username, passwordHash: await bcrypt.hash(password, 10) });
  console.log(`[seed] 已创建管理员:${username} / ${password}(请尽快修改)`);
}

// 分类与网站
let order = 0;
for (const group of DATA) {
  const category = await Category.create({
    name: group.name,
    icon: group.icon,
    description: group.description,
    order: order++,
  });
  await Site.insertMany(
    group.sites.map(([name, url, description], i) => ({
      name,
      url,
      description,
      category: category._id,
      order: i,
    }))
  );
  console.log(`[seed] 分类「${group.name}」:${group.sites.length} 个网站`);
}

console.log('[seed] 初始化完成');
await mongoose.disconnect();
