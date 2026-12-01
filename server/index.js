// 服务启动入口:只负责连接数据库、初始化管理员、监听端口和进程兜底
import app from './app.js';
import { connectDB } from './config/db.js';
import { ensureAdmin } from './services/adminBootstrap.js';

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
