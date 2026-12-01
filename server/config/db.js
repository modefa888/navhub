import mongoose from 'mongoose';

const DEFAULT_URI = 'mongodb://127.0.0.1:27017/navhub';

/**
 * 连接 MongoDB:跨境访问 Atlas 网络波动较大,自动重试最多 5 次
 */
export async function connectDB() {
  const uri = process.env.MONGODB_URI || DEFAULT_URI;
  mongoose.set('strictQuery', true);

  const maxRetries = 10;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 30000,
        connectTimeoutMS: 20000,
        socketTimeoutMS: 20000, // 查询 20 秒未响应即报错,避免请求无限挂起
      });
      console.log(`[db] MongoDB 连接成功(${mongoose.connection.name})`);

      // 断线自动重连提示(mongoose 会在后台自动重连)
      mongoose.connection.on('disconnected', () => {
        console.warn('[db] 连接断开,等待自动重连…(跨境网络波动属正常现象)');
      });
      mongoose.connection.on('reconnected', () => {
        console.log('[db] 已重新连接');
      });
      mongoose.connection.on('error', (err) => {
        console.warn('[db] 连接错误(自动重连中):', err.message);
      });
      return;
    } catch (err) {
      await mongoose.disconnect().catch(() => {});
      if (attempt < maxRetries) {
        console.warn(`[db] 连接失败(第 ${attempt}/${maxRetries} 次):${err.message},5 秒后重试…`);
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      console.error('[db] MongoDB 连接失败:', err.message);
      if (/bad auth/i.test(err.message)) {
        console.error('[db] 提示:请检查 .env 中 MONGODB_URI 的用户名与密码是否正确');
      } else {
        console.error('[db] 提示:请检查 Atlas Network Access 白名单与网络状况(跨境网络可能不稳定)');
      }
      process.exit(1);
    }
  }
}
