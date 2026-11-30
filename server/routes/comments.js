import { Router } from 'express';
import mongoose from 'mongoose';
import Comment from '../models/Comment.js';
import Site from '../models/Site.js';
import App from '../models/App.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import { consumeCaptchaToken } from './captcha.js';
import { getCommentSettings, canPost, markPosted, canPostByIp, markPostedByIp } from './commentSettings.js';

const router = Router();

const TARGET_MODELS = { site: Site, app: App };
const cleanText = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

// withAdmin=true 时额外返回邮箱 / IP / 审核状态(仅管理端)
function toDto(doc, replies = [], withAdmin = false) {
  return {
    _id: String(doc._id),
    targetType: doc.targetType,
    targetId: String(doc.targetId),
    author: doc.author,
    content: doc.content,
    parentId: doc.parentId ? String(doc.parentId) : null,
    replyTo: doc.replyTo || '',
    likes: doc.likes || 0,
    isAdmin: Boolean(doc.isAdmin),
    likedByMe: false,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    replies,
    ...(withAdmin ? {
      email: doc.email || '',
      ip: doc.ip || '',
      status: doc.status || 'approved',
    } : {}),
  };
}

// 评论列表(公开):按目标返回两层结构(顶层评论 + 回复)
router.get('/', async (req, res) => {
  const { targetType, targetId } = req.query;
  if (!TARGET_MODELS[targetType] || !mongoose.isValidObjectId(targetId)) {
    return res.status(400).json({ message: '参数错误' });
  }
  const exists = await TARGET_MODELS[targetType].exists({ _id: targetId });
  if (!exists) return res.status(404).json({ message: '目标不存在' });

  const docs = await Comment.find({ targetType, targetId, status: { $ne: 'pending' } })
    .sort({ createdAt: 1 })
    .lean();
  const byId = new Map(docs.map((d) => [String(d._id), toDto(d)]));
  const roots = [];
  for (const d of docs) {
    const item = byId.get(String(d._id));
    const parentId = d.parentId ? String(d.parentId) : '';
    if (parentId && byId.has(parentId)) byId.get(parentId).replies.push(item);
    else roots.push(item);
  }
  roots.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(roots);
});

// 管理端:全部评论列表(含所属网站/APP 名称)
router.get('/all', requireAuth, async (_req, res) => {
  const docs = await Comment.find().sort({ createdAt: -1 }).lean();
  const siteIds = [...new Set(docs.filter((d) => d.targetType === 'site').map((d) => String(d.targetId)))];
  const appIds = [...new Set(docs.filter((d) => d.targetType === 'app').map((d) => String(d.targetId)))];
  const [sites, apps] = await Promise.all([
    siteIds.length ? Site.find({ _id: { $in: siteIds } }).select('name').lean() : [],
    appIds.length ? App.find({ _id: { $in: appIds } }).select('name').lean() : [],
  ]);
  const names = new Map([
    ...sites.map((s) => [`site:${s._id}`, s.name]),
    ...apps.map((a) => [`app:${a._id}`, a.name]),
  ]);
  res.json(docs.map((d) => ({
    ...toDto(d, [], true),
    targetName: names.get(`${d.targetType}:${d.targetId}`) || '已删除',
  })));
});

// 发表评论 / 回复(公开,可选识别管理员)
router.post('/', optionalAuth, async (req, res) => {
  const { targetType, targetId, content, parentId, replyTo, visitorId, nickname, email, captchaToken } = req.body || {};
  if (!TARGET_MODELS[targetType] || !mongoose.isValidObjectId(targetId)) {
    return res.status(400).json({ message: '参数错误' });
  }
  const raw = String(content || '').trim();
  if (!raw) return res.status(400).json({ message: '评论内容不能为空' });
  const vid = cleanText(visitorId, 64) || 'anonymous';
  const settings = await getCommentSettings();
  if (!settings.enabled) return res.status(403).json({ message: '评论已关闭' });
  if (raw.length > settings.maxLength) {
    return res.status(400).json({ message: `评论最多 ${settings.maxLength} 字,请精简后再发布` });
  }
  const body = cleanText(content, settings.maxLength);
  const mail = cleanText(email, 120);
  if (settings.requireEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
    return res.status(400).json({ message: '请填写有效的邮箱地址' });
  }
  if (settings.blockLinks) {
    const linkRe = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|cn|net|org|io|me|cc|xyz|top|site|app)(\b|\/))/i;
    if (linkRe.test(body)) return res.status(400).json({ message: '评论中不允许包含网址链接' });
  }
  const lower = body.toLowerCase();
  if (settings.keywords.some((k) => lower.includes(String(k).toLowerCase()))) {
    return res.status(400).json({ message: '评论内容包含屏蔽关键词,请修改后再发布' });
  }
  if (!canPost(vid, settings.interval)) {
    return res.status(429).json({ message: `发布太频繁,请 ${settings.interval} 秒后再试` });
  }
  // 真实 IP:优先取反向代理头,便于按 IP 限流
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
  if (!canPostByIp(ip, settings.ipLimit)) {
    return res.status(429).json({ message: `同一网络每小时最多评论 ${settings.ipLimit} 条,请稍后再试` });
  }
  if (!consumeCaptchaToken(captchaToken)) {
    return res.status(400).json({ message: '请先完成图片验证' });
  }
  const exists = await TARGET_MODELS[targetType].exists({ _id: targetId });
  if (!exists) return res.status(404).json({ message: '目标不存在' });

  let parent = null;
  if (parentId) {
    if (!mongoose.isValidObjectId(parentId)) return res.status(400).json({ message: '回复的评论不存在' });
    parent = await Comment.findOne({ _id: parentId, targetType, targetId }).lean();
    if (!parent) return res.status(400).json({ message: '回复的评论不存在' });
  }

  const isAdmin = Boolean(req.user);
  const author = isAdmin ? cleanText(req.user?.username, 24) || '管理员' : cleanText(nickname, 24) || '匿名访客';
  // 开启审核后,访客评论先进入 pending;管理员本人发言直接通过
  const status = settings.moderation && !isAdmin ? 'pending' : 'approved';
  const doc = await Comment.create({
    targetType,
    targetId,
    content: body,
    author,
    email: mail,
    parentId: parent ? (parent.parentId || parent._id) : null,
    replyTo: parent ? cleanText(replyTo || parent.author, 24) : '',
    visitorId: vid,
    ip,
    status,
    isAdmin,
  });
  markPosted(vid);
  markPostedByIp(ip);
  res.status(201).json({ ...toDto(doc), pending: status === 'pending' });
});

// 审核:通过 / 撤回(管理员)
router.patch('/:id/status', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: '参数错误' });
  const status = req.body?.status === 'pending' ? 'pending' : 'approved';
  const doc = await Comment.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!doc) return res.status(404).json({ message: '评论不存在' });
  res.json(toDto(doc, [], true));
});

// 评论点赞 / 取消点赞(公开,前端按浏览器本地去重)
router.post('/:id/like', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: '参数错误' });
  const delta = req.body?.delta === -1 ? -1 : 1;
  const doc = await Comment.findByIdAndUpdate(
    delta > 0 ? { _id: req.params.id } : { _id: req.params.id, likes: { $gt: 0 } },
    { $inc: { likes: delta } },
    { new: true }
  );
  if (!doc) return res.status(404).json({ message: '评论不存在' });
  res.json({ likes: doc.likes });
});

// 删除评论及子回复(管理员)
router.delete('/:id', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: '参数错误' });
  const doc = await Comment.findById(req.params.id);
  if (!doc) return res.status(404).json({ message: '评论不存在' });
  await Comment.deleteMany({ $or: [{ _id: doc._id }, { parentId: doc._id }] });
  res.json({ message: '已删除' });
});

export default router;
