# NavHub

前后端一体的个人导航网站,参考 WebStack、gethomepage、Homarr 等优秀导航项目的设计,Node.js + Express + MongoDB + Vue 3 实现。

![技术栈](https://img.shields.io/badge/Node.js%20%2B%20Express%20%2B%20Vue3%20%2B%20MongoDB-navhub-6366f1)

## 功能特性

- **分类管理**:emoji 图标分类,侧边栏点击跳转、拖拽排序
- **网站卡片**:自动回退 favicon → 首字母图标,点击量角标
- **全局搜索**:站内实时过滤 + 百度 / 必应 / Google / GitHub 引擎跳转,按 `/` 快捷聚焦
- **常用推荐**:按点击量自动生成热门网站区
- **暗色模式**:CSS 变量双主题,跟随系统 + 手动切换,持久化
- **拖拽排序**:管理员模式分类侧栏与卡片均支持拖拽
- **自动获取信息**:添加网站时一键抓取标题、描述、favicon(兼容 gbk 编码)
- **APP 推荐**:首页独立区块展示精选应用,支持上传多张运行截图,详情页横向滚动 / 大图查看
- **影视分享**:首页按影视分类展示卡片,详情页提供海报、演职员、Markdown 详情、剧照轮播与多个分享链接;后台可维护影视分类及条目
- **操作记录**:新增网站 / 分类 / 广告 / APP 自动留痕,可一键回撤(删除当次新增)
- **书签导入**:浏览器导出的书签 HTML 解析预览 → 勾选 → 确认后入库,自动去重
- **管理后台**:JWT 单管理员登录,访客只读;修改密码
- **响应式**:桌面侧栏 / 移动端分类 chips 自适应

## 目录结构

```
navhub/
├── server/               # Express 后端
│   ├── index.js          # 入口:API + 托管前端构建产物
│   ├── db.js             # MongoDB 连接
│   ├── models/           # User / Category / Site
│   ├── routes/           # auth / categories / sites / import
│   ├── middleware/auth.js# JWT 校验
│   └── utils/meta.js     # 网站元信息抓取
├── scripts/seed.js       # 初始数据(管理员 + 7 个分类 + 50+ 网站)
└── web/                  # Vue 3 + Vite 前端
    └── src/              # 组件、全局主题、API 封装
```

## 快速开始

```bash
# 1. 配置环境变量
cp .env.example .env       # 填入 MongoDB Atlas 连接串(用户名/密码)与 JWT_SECRET

# 2. 安装依赖并构建前端
npm run setup              # = npm install + cd web && npm run build

# 3. 初始化示例数据(可选)
npm run seed
npm run seed:media      # 可选:影视分类 + 6 条演示影视(清理:npm run seed:media:clean)

# 4. 启动
npm start                  # http://localhost:8300
```

开发模式:`npm run dev`(后端热重载)+ `npm run web:dev`(前端 Vite,已配置 /api 代理)。

## 默认账号

- 用户名:`admin`
- 密码:`admin123`(初始化时自动创建,请登录后在「管理面板 → 账号」修改)

## API 一览

| 方法 | 路径 | 说明 | 权限 |
|---|---|---|---|
| POST | `/api/auth/login` | 登录 | 公开 |
| PUT | `/api/auth/password` | 修改密码 | 管理员 |
| GET | `/api/categories` | 分类列表(含网站数) | 公开 |
| POST/PUT/DELETE | `/api/categories[/:id]` | 分类 CRUD | 管理员 |
| PUT | `/api/categories/reorder` | 分类排序 | 管理员 |
| GET | `/api/sites?q=&categoryId=` | 网站列表/搜索 | 公开 |
| GET | `/api/sites/top` | 点击量 Top | 公开 |
| POST | `/api/sites/:id/click` | 记录点击 | 公开 |
| POST/PUT/DELETE | `/api/sites[/:id]` | 网站 CRUD | 管理员 |
| PUT | `/api/sites/reorder` | 网站排序 | 管理员 |
| GET | `/api/sites/fetch-meta?url=` | 抓取标题/描述/图标 | 管理员 |
| POST | `/api/import/bookmarks` | 书签 HTML 导入 | 管理员 |

## 设计参考

- [WebStack 网址导航](https://github.com/WebStackPage/WebStackPage.github.io)
- [gethomepage/homepage](https://github.com/gethomepage/homepage)
- [Homarr](https://github.com/homarr-labs/homarr)
- [Dashy](https://github.com/Lissy93/dashy)
- [Awesome-Homepage 项目合集](https://github.com/ZhaoUncle/Awesome-Homepage)
