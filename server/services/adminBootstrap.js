import bcrypt from 'bcryptjs';
import User from '../models/system/User.js';

// 数据库无用户时自动创建初始管理员(环境变量可覆盖)
export async function ensureAdmin() {
  const count = await User.estimatedDocumentCount();
  if (count > 0) return;
  const username = process.env.ADMIN_USERNAME || 'admin';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  await User.create({ username, passwordHash: await bcrypt.hash(password, 10) });
  console.log(`[init] 已创建初始管理员:${username}(请登录后尽快修改密码)`);
}
