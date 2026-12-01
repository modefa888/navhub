import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../../models/system/User.js';
import OpLog from '../../models/system/OpLog.js';
import { requireAuth } from '../../middleware/auth.js';
import { describeClient, clientIp } from '../../utils/clientInfo.js';

const router = Router();

function sign(user) {
  return jwt.sign({ id: user._id, username: user.username }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
}

// 登录
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ message: '请输入用户名和密码' });
  const user = await User.findOne({ username });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: '用户名或密码错误' });
  }
  // 登录也计入操作记录(审计中间件只记已登录的写操作,这里单独写一条)
  const client = describeClient(req.headers['user-agent'] || '');
  const env = [client.device, client.os, client.browser].filter(Boolean).join(' / ');
  OpLog.create({
    username: user.username,
    action: 'login',
    target: 'auth',
    label: user.username,
    detail: env ? `登录管理面板 · ${env}` : '登录管理面板',
    method: 'POST',
    path: '/api/auth/login',
    status: 200,
    ip: clientIp(req),
  }).catch(() => {});
  res.json({ token: sign(user), username: user.username });
});

// 当前登录信息
router.get('/me', requireAuth, (req, res) => {
  res.json({ username: req.user.username });
});

// 修改密码
router.put('/password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword) return res.status(400).json({ message: '请填写旧密码和新密码' });
  if (newPassword.length < 6) return res.status(400).json({ message: '新密码至少 6 位' });
  const user = await User.findById(req.user.id);
  if (!user || !(await bcrypt.compare(oldPassword, user.passwordHash))) {
    return res.status(400).json({ message: '旧密码错误' });
  }
  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();
  res.json({ message: '密码修改成功' });
});

export default router;
