import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';

import apiRoutes from './routes/index.js';
import visitRoutes from './routes/visit.js';
import { auditLog } from './middleware/audit.js';
import { distDir, publicDir, ensureUploadsDir } from './config/paths.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '8mb' }));

// 上传文件目录先于 SPA 回退挂载
const uploadsDir = ensureUploadsDir();
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

// 演示图片等 public 资源:构建时未复制进 dist,由后端直接托管
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, { maxAge: '1d', index: false }));
}

// API 路由:审计中间件先于业务路由,统一记录管理员写操作
app.use('/api', auditLog);
app.use('/api', apiRoutes);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', name: 'NavHub' }));

// 加密跳转中转:必须在 SPA 回退之前,否则 /go/... 会被前端 index.html 接管
app.use(visitRoutes);

// 生产模式:托管前端构建产物,SPA 回退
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

export default app;
