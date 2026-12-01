import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { connectDB } from './db.js';
import User from './models/User.js';
import authRoutes from './routes/auth.js';
import categoryRoutes from './routes/categories.js';
import subcategoryRoutes from './routes/subcategories.js';
import siteRoutes from './routes/sites.js';
import adRoutes from './routes/ads.js';
import appRoutes from './routes/apps.js';
import appCategoryRoutes from './routes/appCategories.js';
import appSubcategoryRoutes from './routes/appSubcategories.js';
import mediaRoutes from './routes/media.js';
import mediaCategoryRoutes from './routes/mediaCategories.js';
import mediaSubcategoryRoutes from './routes/mediaSubcategories.js';
import importRoutes from './routes/import.js';
import layoutRoutes from './routes/layout.js';
import commentRoutes from './routes/comments.js';
import captchaRoutes from './routes/captcha.js';
import commentSettingsRoutes from './routes/commentSettings.js';
import opLogRoutes from './routes/oplogs.js';
import wapStatsRoutes from './routes/wapStats.js';
import { auditLog } from './middleware/audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors());
app.use(express.json({ limit: '8mb' }));

// 数据库无用户时,自动创建初始管理员
async function ensureAdmin() {
  const count = await User.estimatedDocumentCount();
  if (count > 0) return;
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  await User.create({ username, passwordHash: await bcrypt.hash(password, 10) });
  console.log(`[init] 已创建初始管理员:${username}(请登录后尽快修改密码)`);
}

// 截图等上传文件目录(server/uploads),先于 SPA 回退挂载
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

// API 路由
app.use('/api', auditLog); // 后台操作审计:先于业务路由挂载,统一记录管理员写操作
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/subcategories', subcategoryRoutes);
app.use('/api/sites', siteRoutes);
app.use('/api/ads', adRoutes);
app.use('/api/apps', appRoutes);
app.use('/api/app-categories', appCategoryRoutes);
app.use('/api/app-subcategories', appSubcategoryRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/media-categories', mediaCategoryRoutes);
app.use('/api/media-subcategories', mediaSubcategoryRoutes);
app.use('/api/import', importRoutes);
app.use('/api/layout', layoutRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/captcha', captchaRoutes);
app.use('/api/comment-settings', commentSettingsRoutes);
app.use('/api/oplogs', opLogRoutes);
app.use('/api/wap-stats', wapStatsRoutes);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', name: 'NavHub' }));

// 生产模式:托管前端构建产物,SPA 回退
const distDir = path.join(__dirname, '../web/dist');
if (fs.existsSync(distDir)) {
  // index.html 不缓存(保证发新版后浏览器立即生效),带 hash 的静态资源可长缓存
  app.use(express.static(distDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) =>
    res.send('NavHub 后端运行中。前端请先执行:cd web && npm install && npm run build')
  );
}

// 统一错误处理
app.use((err, _req, res, _next) => {
  console.error('[error]', err.message);
  res.status(err.status || 500).json({ message: err.message || '服务器内部错误' });
});

const PORT = process.env.PORT || 8300;

// Atlas 跨境断线时,驱动可能在后台重连过程中抛出网络超时异常;
// 兜底记录日志并保持进程存活,由 mongoose 自动重连恢复
process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));
process.on('uncaughtException', (err) => console.error('[uncaughtException]', err));

await connectDB();
await ensureAdmin();
const server = app.listen(PORT, () => {
  console.log(`[navhub] 服务已启动: http://localhost:${PORT}`);
});
server.on('error', (err) => {
  console.error('[listen] 端口监听出错:', err.message);
});

// 自愈守卫:网络剧烈抖动后若端口意外停止监听,定期恢复(进程仍存活但对外无响应的场景)
setInterval(() => {
  if (!server.listening) {
    console.warn('[guard] 端口未在监听,尝试恢复…');
    server.listen(PORT);
  }
}, 10000);
