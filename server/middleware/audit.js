import OpLog from '../models/system/OpLog.js';
import { snapshotBefore, describeUpdate, describeCreate, describeDelete } from '../utils/auditDiff.js';

// 后台写操作审计:请求成功后把「谁 / 什么时候 / 对什么做了什么」写入 OpLog,
// 供管理面板「记录」页统一展示。以管理员令牌识别操作人,游客接口不记录。

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// 前台互动 / 无需审计的接口
const SKIP_PATHS = [
  /^\/api\/sites\/[^/]+\/(view|click|like)$/,
  /^\/api\/sites\/upload-screenshot$/,
  /^\/api\/apps\/[^/]+\/(view|click|like)$/,
  /^\/api\/media\/[^/]+\/(view|click|like)$/,
  /^\/api\/articles\/[^/]+\/(view|click|like)$/,
  /^\/api\/books\/[^/]+\/(view|click|like)$/,
  /^\/api\/photos\/[^/]+\/(view|click|like)$/,
  /^\/api\/ads\/[^/]+\/click$/,
  /^\/api\/comments(\/[^/]+\/like)?$/,
  /^\/api\/netdisk\/unlock$/,
  // 密码配置请求体含明文密码,不写入操作日志
  /^\/api\/netdisk\/access$/,
  /^\/api\/netdisk-settings$/,
  /^\/api\/captcha/,
  /^\/api\/oplogs/,
  /^\/api\/auth\/login$/,
];

// 资源 -> 展示信息
const RESOURCES = {
  sites: { key: 'site', label: '网站', icon: '🌐' },
  categories: { key: 'category', label: '分类', icon: '📂' },
  subcategories: { key: 'subcategory', label: '二级分类', icon: '🏷️' },
  ads: { key: 'ad', label: '广告', icon: '📢' },
  'ad-settings': { key: 'ad-settings', label: '广告设置', icon: '🎛️' },
  apps: { key: 'app', label: 'APP', icon: '📱' },
  'app-categories': { key: 'app-category', label: 'APP 分类', icon: '🗂️' },
  'app-subcategories': { key: 'app-subcategory', label: 'APP 二级分类', icon: '🏷️' },
  media: { key: 'media', label: '影视分享', icon: '🎬' },
  'media-categories': { key: 'media-category', label: '影视分类', icon: '🎞️' },
  'media-subcategories': { key: 'media-subcategory', label: '影视二级分类', icon: '🏷️' },
  articles: { key: 'article', label: '文章', icon: '📰' },
  'article-categories': { key: 'article-category', label: '文章分类', icon: '🗃️' },
  'article-subcategories': { key: 'article-subcategory', label: '文章二级分类', icon: '🏷️' },
  books: { key: 'book', label: '图书', icon: '📚' },
  'book-categories': { key: 'book-category', label: '图书分类', icon: '📚' },
  'book-subcategories': { key: 'book-subcategory', label: '图书二级分类', icon: '🏷️' },
  photos: { key: 'photo', label: '写真', icon: '📷' },
  'photo-categories': { key: 'photo-category', label: '写真分类', icon: '📷' },
  'photo-subcategories': { key: 'photo-subcategory', label: '写真二级分类', icon: '🏷️' },
  'custom-pages': { key: 'custom-pages', label: '自定义页面', icon: '📄' },
  comments: { key: 'comment', label: '评论', icon: '💬' },
  import: { key: 'import', label: '数据导入', icon: '📥' },
  layout: { key: 'layout', label: '首页布局', icon: '🧩' },
  'comment-settings': { key: 'comment-settings', label: '评论设置', icon: '⚙️' },
  'netdisk-settings': { key: 'netdisk-settings', label: '网盘设置', icon: '📦' },
  auth: { key: 'auth', label: '账号', icon: '🔑' },
  'wap-stats': { key: 'wap-stats', label: 'WAP 统计', icon: '📊' },
  imagebed: { key: 'imagebed', label: '图床', icon: '🖼️' },
};

function resolveTarget(pathname) {
  const seg = (pathname.match(/^\/api\/([^/]+)/) || [])[1] || '';
  return RESOURCES[seg] || { key: seg || 'other', label: seg || '其它', icon: '•' };
}

function resolveAction(method, pathname) {
  if (pathname.startsWith('/api/import/export/')) return 'export';
  if (pathname.startsWith('/api/import/')) return 'import';
  if (/\/reorder$/.test(pathname)) return 'reorder';
  if (pathname === '/api/auth/password') return 'password';
  if (/^\/api\/comments\/[^/]+\/status$/.test(pathname)) return 'review';
  if (method === 'POST') return 'create';
  if (method === 'PUT' || method === 'PATCH') return 'update';
  if (method === 'DELETE') return 'delete';
  return '';
}

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function defaultDetail(action, body, payload) {
  if (action === 'export') return `导出 ${payload?.count ?? 0} 条数据`;
  if (action === 'import') return clip(payload?.message, 200);
  if (action === 'reorder') {
    const n = Array.isArray(body?.items) ? body.items.length : 0;
    return `调整 ${n} 项顺序`;
  }
  if (action === 'password') return '修改登录密码';
  if (action === 'review') return body?.status === 'approved' ? '审核通过' : '标记为待审';
  if (action === 'create') {
    return clip(body?.url || body?.linkUrl || body?.downloadUrl || payload?.url || payload?.linkUrl || '', 200);
  }
  return '';
}

export async function auditLog(req, res, next) {
  const pathname = (req.originalUrl || req.url || '').split('?')[0];
  const method = req.method.toUpperCase();
  const isExport = method === 'GET' && pathname.startsWith('/api/import/export/');
  if (!WRITE_METHODS.has(method) && !isExport) return next();
  if (SKIP_PATHS.some((re) => re.test(pathname))) return next();
  if (req.headers['x-audit-skip'] === '1') return next();

  // 捕获响应体,用于取对象名称/新增 id
  let payload = null;
  const rawJson = res.json.bind(res);
  res.json = (body) => {
    payload = body;
    return rawJson(body);
  };

  // 修改/删除类操作先取一份旧值快照,响应结束后对比得到「哪个字段从什么改成了什么」
  let before = null;
  if (['PUT', 'PATCH', 'DELETE'].includes(method) && req.headers.authorization) {
    try {
      before = await snapshotBefore(req);
    } catch {
      before = null;
    }
  }

  res.on('finish', async () => {
    if (!req.user?.username) return; // 只记录管理员操作
    if (res.statusCode >= 400) return;

    const action = resolveAction(method, pathname);
    if (!action) return;
    const target = resolveTarget(pathname);
    const hint = res.locals.audit || {};
    const beforeDoc = before?.doc || null;

    const label = clip(hint.label ?? (payload?.name || payload?.title || payload?.author || req.body?.name || ''), 120);

    // 详细内容:路由显式给出的说明优先,其次按快照对比 / 新增内容自动生成
    let changes = [];
    let autoDetail = '';
    let revertFields = {};
    try {
      if ((action === 'update' || action === 'review') && beforeDoc && payload && typeof payload === 'object') {
        const diff = await describeUpdate(before?.target, beforeDoc, payload);
        changes = diff.changes;
        autoDetail = diff.detail;
        revertFields = diff.revertFields || {};
      } else if (action === 'create') {
        autoDetail = await describeCreate(target.key, payload?._id ? payload : { ...req.body, ...payload });
      } else if (action === 'delete') {
        autoDetail = await describeDelete(before?.target, beforeDoc, label);
        if (autoDetail && hint.detail && !autoDetail.includes(hint.detail)) {
          autoDetail = `${autoDetail} · ${hint.detail}`;
        }
      };
    } catch (err) {
      console.warn('[audit] 生成操作明细失败:', err.message);
    }
    let detail = clip(
      action === 'delete' ? autoDetail || hint.detail || '' : hint.detail ?? (autoDetail || defaultDetail(action, req.body, payload)),
      300
    );
    if (!detail && action === 'update') detail = '提交保存(未检测到字段变化)';

    // 回撤用:新增取响应里的 _id,修改取快照里的 _id;
    // 导入由路由通过 auditHint 显式给出(避免把 JSON 导入的 APP / 广告 id 误当成网站 id)
    let entityIds = hint.entityIds;
    if (!entityIds) {
      if (action === 'create' && payload?._id) entityIds = [String(payload._id)];
      else if ((action === 'update' || action === 'review') && beforeDoc?._id) entityIds = [String(beforeDoc._id)];
      else entityIds = [];
    }
    const catIds = hint.catIds || [];

    OpLog.create({
      username: req.user.username,
      action,
      target: target.key,
      label,
      detail,
      changes,
      revertFields,
      method,
      path: pathname,
      status: res.statusCode,
      ip: clip(String(req.ip || req.headers['x-forwarded-for'] || '').split(',')[0].replace(/^::ffff:/, ''), 60),
      entityIds: Array.isArray(entityIds) ? entityIds.map(String).slice(0, 3000) : [],
      catIds: Array.isArray(catIds) ? catIds.map(String).slice(0, 500) : [],
    }).catch((err) => console.warn('[audit] 写入日志失败:', err.message));
  });

  next();
}

// 供路由设置更精确的对象名/说明
export function auditHint(res, hint) {
  res.locals.audit = { ...(res.locals.audit || {}), ...hint };
}

export const ACTION_LABEL = {
  create: '新增',
  update: '修改',
  delete: '删除',
  reorder: '排序',
  import: '导入',
  export: '导出',
  review: '审核',
  password: '改密',
  login: '登录',
};

export const TARGET_META = Object.fromEntries(
  Object.values(RESOURCES).map((r) => [r.key, { label: r.label, icon: r.icon }])
);

export default auditLog;
