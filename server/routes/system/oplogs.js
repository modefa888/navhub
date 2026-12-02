import { Router } from 'express';
import mongoose from 'mongoose';
import OpLog from '../../models/system/OpLog.js';
import { requireAuth } from '../../middleware/auth.js';
import { ACTION_LABEL, TARGET_META } from '../../middleware/audit.js';
import { REVERT_SOURCES } from '../../utils/auditDiff.js';
import { cacheClear } from '../../utils/cache.js';

const router = Router();

// 操作日志列表(管理员):分页 + 按类型/操作筛选 + 关键词搜索
router.get('/', requireAuth, async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 100);
  const filter = {};
  if (req.query.target) filter.target = String(req.query.target);
  if (req.query.action) filter.action = String(req.query.action);
  // 按天查看:传 YYYY-MM-DD,按服务端本地时区的自然日过滤
  const day = String(req.query.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (day) {
    const start = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), 0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    filter.at = { $gte: start, $lt: end };
  }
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

// 按天统计(近 N 天),给记录页顶部的「按天统计」卡片用
router.get('/daily', requireAuth, async (req, res) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 31);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  // 日历需要判断任意一天有没有记录,多取半年的日期集合(不返回明细)
  const historyStart = new Date(start);
  historyStart.setDate(historyStart.getDate() - 179);

  const rows = await OpLog.aggregate([
    { $match: { at: { $gte: historyStart } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: 'Asia/Shanghai' } },
        n: { $sum: 1 },
      },
    },
  ]);
  const counts = new Map(rows.map((r) => [r._id, r.n]));
  const p = (n) => String(n).padStart(2, '0');
  const items = [];
  const cursor = new Date(start);
  for (let i = 0; i < days; i++) {
    const key = `${cursor.getFullYear()}-${p(cursor.getMonth() + 1)}-${p(cursor.getDate())}`;
    items.push({ date: key, count: counts.get(key) || 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  res.json({
    items,
    days,
    total: items.reduce((sum, x) => sum + x.count, 0),
    activeDates: [...counts.keys()].sort(),
  });
});

// 清空全部操作日志
router.delete('/', requireAuth, async (_req, res) => {
  const r = await OpLog.deleteMany({});
  res.json({ message: `已清空 ${r.deletedCount || 0} 条记录`, deleted: r.deletedCount || 0 });
});

// 回撤一条记录:
// - 新增 / 导入:实体的删除由前端按 entityIds 调用各自接口完成,这里只做标记
// - 修改 / 审核:日志里存了 revertFields,由服务端把旧值写回后再标记
router.patch('/:id/revert', requireAuth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: '记录 id 无效' });
  const doc = await OpLog.findById(req.params.id);
  if (!doc) return res.status(404).json({ message: '记录不存在' });
  if (doc.reverted) return res.status(409).json({ message: '这条记录已经回撤过了' });

  const isUpdate = doc.action === 'update' || doc.action === 'review';
  const fields = doc.revertFields && typeof doc.revertFields === 'object' ? doc.revertFields : {};
  if (isUpdate && !Object.keys(fields).length) {
    return res.status(422).json({ message: '这条旧记录没有保存修改前的原始值,无法自动回撤' });
  }

  if (isUpdate) {
    const source = REVERT_SOURCES[doc.target];
    if (!source) return res.status(422).json({ message: `暂不支持回撤 ${doc.target} 的修改` });
    let filter = source.filter;
    if (!filter) {
      const id = doc.entityIds?.[0];
      if (!id || !mongoose.isValidObjectId(id)) {
        return res.status(422).json({ message: '这条记录缺少可定位的实体,无法回撤' });
      }
      filter = { _id: id };
    }
    try {
      const r = await source.model.updateOne(filter, { $set: fields });
      if (!r.matchedCount) return res.status(404).json({ message: '要回撤的实体已不存在' });
    } catch (e) {
      return res.status(500).json({ message: `还原失败: ${e.message}` });
    }
    // 回撤低频操作,直接清全部缓存,避免漏掉某个模块的前缀
    cacheClear();
  }

  doc.reverted = true;
  doc.revertedAt = new Date();
  await doc.save();
  res.json({
    ...doc.toObject(),
    restoredFields: isUpdate ? Object.keys(fields) : [],
  });
});

export default router;
