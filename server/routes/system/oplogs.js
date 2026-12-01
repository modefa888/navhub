import { Router } from 'express';
import OpLog from '../../models/system/OpLog.js';
import { requireAuth } from '../../middleware/auth.js';
import { ACTION_LABEL, TARGET_META } from '../../middleware/audit.js';

const router = Router();

// 操作日志列表(管理员):分页 + 按类型/操作筛选 + 关键词搜索
router.get('/', requireAuth, async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
  const filter = {};
  if (req.query.target) filter.target = String(req.query.target);
  if (req.query.action) filter.action = String(req.query.action);
  const q = String(req.query.q || '').trim();
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ label: re }, { detail: re }, { username: re }];
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [items, total, all, today, reverted, byTarget] = await Promise.all([
    OpLog.find(filter).sort({ at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    OpLog.countDocuments(filter),
    OpLog.estimatedDocumentCount(),
    OpLog.countDocuments({ at: { $gte: todayStart } }),
    OpLog.countDocuments({ reverted: true }),
    OpLog.aggregate([{ $group: { _id: '$target', n: { $sum: 1 } } }]),
  ]);

  res.json({
    items,
    total,
    page,
    limit,
    stats: {
      all,
      today,
      reverted,
      byTarget: Object.fromEntries(byTarget.map((x) => [x._id, x.n])),
    },
    meta: { actions: ACTION_LABEL, targets: TARGET_META },
  });
});

// 清空全部操作日志
router.delete('/', requireAuth, async (_req, res) => {
  const r = await OpLog.deleteMany({});
  res.json({ message: `已清空 ${r.deletedCount || 0} 条记录`, deleted: r.deletedCount || 0 });
});

// 标记某条新增记录已回撤(实体的删除由前端按 entityIds 调用各自接口完成)
router.patch('/:id/revert', requireAuth, async (req, res) => {
  const doc = await OpLog.findByIdAndUpdate(
    req.params.id,
    { reverted: true, revertedAt: new Date() },
    { new: true }
  );
  if (!doc) return res.status(404).json({ message: '记录不存在' });
  res.json(doc);
});

export default router;
