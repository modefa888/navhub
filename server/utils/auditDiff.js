import mongoose from 'mongoose';
import Site from '../models/sites/Site.js';
import Category from '../models/sites/Category.js';
import Subcategory from '../models/sites/Subcategory.js';
import Ad from '../models/ads/Ad.js';
import App from '../models/apps/App.js';
import AppCategory from '../models/apps/AppCategory.js';
import AppSubcategory from '../models/apps/AppSubcategory.js';
import Comment from '../models/comments/Comment.js';
import CommentSettings from '../models/comments/CommentSettings.js';
import AdSettings from '../models/ads/AdSettings.js';
import Layout from '../models/system/Layout.js';
import Media from '../models/media/Media.js';
import MediaCategory from '../models/media/MediaCategory.js';
import MediaSubcategory from '../models/media/MediaSubcategory.js';
import Article from '../models/articles/Article.js';
import ArticleCategory from '../models/articles/ArticleCategory.js';
import ArticleSubcategory from '../models/articles/ArticleSubcategory.js';
import Book from '../models/books/Book.js';
import BookCategory from '../models/books/BookCategory.js';
import BookSubcategory from '../models/books/BookSubcategory.js';
import Photo from '../models/photos/Photo.js';
import PhotoCategory from '../models/photos/PhotoCategory.js';
import PhotoSubcategory from '../models/photos/PhotoSubcategory.js';
import CustomPage from '../models/customPages/CustomPage.js';

// 操作日志的「详细内容」:修改前后取快照做字段级对比,生成
// 「评论开关:开启 → 关闭 · 屏蔽词:2 个 → 3 个」这种可读说明。
// 只比较 FIELD_LABELS 里登记的业务字段,计数/时间戳/_id 不参与。

export const FIELD_LABELS = {
  site: {
    name: '名称',
    url: '网址',
    description: '简介',
    details: '详情介绍',
    icon: '图标',
    tags: '标签',
    screenshot: '截图',
    needVerify: '访问验证',
    enabled: '上线状态',
    category: '所属分类',
    subcategory: '二级分类',
    order: '排序',
  },
  category: { name: '名称', icon: '图标', image: '图片', description: '简介', order: '排序' },
  subcategory: { name: '名称', category: '所属分类', order: '排序' },
  ad: {
    name: '备注名',
    type: '类型',
    position: '展示位置',
    afterCategory: '插入位置',
    appCategory: '所属 APP 分类',
    title: '标题',
    description: '描述',
    imageUrl: '图片',
    linkUrl: '跳转链接',
    html: '代码',
    enabled: '启用',
    closable: '可关闭',
    heat: '热度',
    imageOnly: '纯图片',
    order: '排序',
  },
  app: {
    name: '名称',
    category: '分类',
    subcategory: '二级分类',
    icon: '图标',
    description: '简介',
    details: '详情介绍',
    platform: '平台',
    downloadUrl: '下载地址',
    netdiskLinks: '网盘链接',
    version: '版本',
    size: '大小',
    tags: '标签',
    screenshots: '运行截图',
    orientation: '截图方向',
    enabled: '上架',
    order: '排序',
  },
  'app-category': { name: '名称', emoji: '图标', icon: '图片', description: '简介', order: '排序' },
  'app-subcategory': { name: '名称', category: '所属分类', order: '排序' },
  comment: { author: '昵称', content: '内容', status: '状态', email: '邮箱' },
  'comment-settings': {
    enabled: '评论开关',
    hideModule: '显示评论模块',
    interval: '发布间隔',
    keywords: '屏蔽词',
    requireEmail: '必填邮箱',
    maxLength: '字数上限',
    moderation: '先审后发',
    blockLinks: '禁止链接',
    ipLimit: '单 IP 限流',
  },
  layout: { sections: '区块顺序' },
};

// 未在 FIELD_LABELS 单独登记的模块(影视 / 文章 / 图书 / 自定义页面 / 各类别)
// 用这份通用字段表做 diff,让修改日志有明细,也能保存回撤所需的旧值。
const GENERIC_FIELD_LABELS = {
  name: '名称', title: '标题', slug: '路径', description: '简介', details: '详情',
  content: '内容', markdown: '正文', blocks: '页面内容', url: '网址', link: '链接',
  linkUrl: '跳转链接', icon: '图标', emoji: '图标', image: '图片', imageUrl: '图片',
  cover: '封面', poster: '海报', screenshot: '截图', screenshots: '运行截图',
  tags: '标签', category: '所属分类', subcategory: '二级分类', order: '排序',
  enabled: '启用', status: '状态', author: '作者', source: '来源', type: '类型',
  platform: '平台', version: '版本', size: '大小', downloadUrl: '下载地址',
  netdiskLinks: '网盘链接', orientation: '截图方向', year: '年份', area: '地区',
  director: '导演', actors: '主演', rating: '评分', episode: '集数',
  episodes: '剧集', hot: '热度', heat: '热度', recommand: '推荐',
  covers: '轮播图', images: '写真图集', publishDate: '发布日期', model: '出镜人物',
  location: '拍摄地点', usePlayer: '内置播放', useGlobalSections: '全站排序',
};
// 这些字段不参与回撤:计数/时间戳由路由自己维护,写回旧值会破坏统计
const REVERT_SKIP_FIELDS = new Set([
  '_id', '__v', 'createdAt', 'updatedAt', 'views', 'clicks', 'likes', 'visited',
  'lastVisitAt', 'password', 'token',
]);

// 需要在展示前把 id 换成名称的字段
const REF_FIELDS = {
  site: { category: Category },
  subcategory: { category: Category },
  ad: { afterCategory: Category },
  'app-subcategory': { category: AppCategory },
};

// 布尔值按字段语义给出更直观的说法
const BOOL_TEXT = {
  enabled: ['开启', '关闭'],
  hideModule: ['隐藏', '显示'],
  needVerify: ['需要', '不需要'],
  closable: ['可关闭', '不可关闭'],
  imageOnly: ['纯图片', '图文'],
  moderation: ['开启', '关闭'],
  blockLinks: ['禁止', '允许'],
  requireEmail: ['必填', '选填'],
};

const ID = '([0-9a-fA-F]{24})';
// 按 id 定位的实体:扩展新模块时在这里加一行,快照 / 回撤复用同一份映射
const DOC_SOURCES = [
  { re: new RegExp(`^/api/sites/${ID}$`), target: 'site', model: Site },
  { re: new RegExp(`^/api/categories/${ID}$`), target: 'category', model: Category },
  { re: new RegExp(`^/api/subcategories/${ID}$`), target: 'subcategory', model: Subcategory },
  { re: new RegExp(`^/api/ads/${ID}$`), target: 'ad', model: Ad },
  { re: new RegExp(`^/api/apps/${ID}$`), target: 'app', model: App },
  { re: new RegExp(`^/api/app-categories/${ID}$`), target: 'app-category', model: AppCategory },
  { re: new RegExp(`^/api/app-subcategories/${ID}$`), target: 'app-subcategory', model: AppSubcategory },
  { re: new RegExp(`^/api/media/${ID}$`), target: 'media', model: Media },
  { re: new RegExp(`^/api/media-categories/${ID}$`), target: 'media-category', model: MediaCategory },
  { re: new RegExp(`^/api/media-subcategories/${ID}$`), target: 'media-subcategory', model: MediaSubcategory },
  { re: new RegExp(`^/api/articles/${ID}$`), target: 'article', model: Article },
  { re: new RegExp(`^/api/article-categories/${ID}$`), target: 'article-category', model: ArticleCategory },
  { re: new RegExp(`^/api/article-subcategories/${ID}$`), target: 'article-subcategory', model: ArticleSubcategory },
  { re: new RegExp(`^/api/books/${ID}$`), target: 'book', model: Book },
  { re: new RegExp(`^/api/book-categories/${ID}$`), target: 'book-category', model: BookCategory },
  { re: new RegExp(`^/api/book-subcategories/${ID}$`), target: 'book-subcategory', model: BookSubcategory },
  { re: new RegExp(`^/api/photos/${ID}$`), target: 'photo', model: Photo },
  { re: new RegExp(`^/api/photo-categories/${ID}$`), target: 'photo-category', model: PhotoCategory },
  { re: new RegExp(`^/api/photo-subcategories/${ID}$`), target: 'photo-subcategory', model: PhotoSubcategory },
  { re: new RegExp(`^/api/custom-pages/${ID}$`), target: 'custom-pages', model: CustomPage },
  { re: new RegExp(`^/api/comments/${ID}(?:/status)?$`), target: 'comment', model: Comment },
];

// 单例配置类:整篇文档只有一条
const SINGLETON_SOURCES = [
  {
    re: /^\/api\/comment-settings\/?$/,
    target: 'comment-settings',
    model: CommentSettings,
    filter: () => ({ key: 'default' }),
  },
  {
    re: /^\/api\/layout\/?$/,
    target: 'layout',
    model: Layout,
    filter: (req) => ({ key: String(req.body?.key || 'home') }),
  },
  {
    re: /^\/api\/ad-settings\/?$/,
    target: 'ad-settings',
    model: AdSettings,
    filter: () => ({ key: 'default' }),
  },
];

// 回撤时按 target 找模型;单例按固定 key 定位(与快照源保持一致)
export const REVERT_SOURCES = Object.fromEntries([
  ...DOC_SOURCES.map((s) => [s.target, { model: s.model }]),
  ['comment-settings', { model: CommentSettings, filter: { key: 'default' } }],
  ['ad-settings', { model: AdSettings, filter: { key: 'default' } }],
  ['layout', { model: Layout, filter: { key: 'home' } }],
]);

// 取修改前的快照:必须在业务路由执行前调用,否则拿到的已经是新值
export async function snapshotBefore(req) {
  const pathname = (req.originalUrl || req.url || '').split('?')[0];
  for (const src of SINGLETON_SOURCES) {
    if (!src.re.test(pathname)) continue;
    const doc = await src.model.findOne(src.filter(req)).lean();
    return { target: src.target, doc };
  }
  for (const src of DOC_SOURCES) {
    const m = pathname.match(src.re);
    if (!m) continue;
    if (!mongoose.isValidObjectId(m[1])) return null;
    const doc = await src.model.findById(m[1]).lean();
    return { target: src.target, doc };
  }
  return null;
}

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

function normalize(v) {
  if (isEmpty(v)) return '';
  if (Array.isArray(v)) return v.map(normalize).join('\u0001');
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object' && v._bsontype === 'ObjectId') return String(v);
  if (v && typeof v === 'object') {
    // 对象数组(如自定义页面区块)不能只 String,否则内容不同但数量相同会被判成没变化
    return JSON.stringify(Object.keys(v).sort().map((k) => [k, normalize(v[k])]));
  }
  return String(v);
}

const same = (a, b) => normalize(a) === normalize(b);

const clip = (s, n) => {
  const t = String(s ?? '');
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

// 枚举值换成中文说法
const ENUM_TEXT = {
  status: { approved: '正常显示', pending: '待审核', hidden: '已隐藏' },
  platform: { android: 'Android', ios: 'iOS', both: '双平台' },
  orientation: { portrait: '竖屏', landscape: '横屏' },
};

// 数值字段带单位,读起来更清楚
const UNIT = { interval: ' 秒', maxLength: ' 字', ipLimit: ' 条/时' };

// 单个字段值的展示文本
function formatValue(v, field) {
  if (Array.isArray(v)) {
    if (!v.length) return '空';
    // 对象数组(如自定义页面区块)直接 String 会变成一串 [object Object]
    if (v.some((x) => x && typeof x === 'object')) return `${v.length} 项`;
    const text = v.map((x) => String(x)).join('、');
    return clip(text || `${v.length} 项`, 60);
  }
  if (v && typeof v === 'object') {
    if (v._bsontype === 'ObjectId') return String(v);
    if (v instanceof Date) return v.toISOString();
    return `${Object.keys(v).length} 项配置`;
  }
  if (typeof v === 'boolean') {
    const pair = BOOL_TEXT[field];
    return pair ? pair[v ? 0 : 1] : v ? '是' : '否';
  }
  if (isEmpty(v)) return '空';
  const map = ENUM_TEXT[field];
  if (map && map[String(v)]) return map[String(v)];
  if (UNIT[field] && typeof v === 'number') return `${v}${UNIT[field]}`;
  return clip(v, 60);
}

// 把变更里的外键 id 换成名称,避免日志里出现一串 ObjectId
async function resolveRefs(targetKey, raw) {
  const refs = REF_FIELDS[targetKey];
  if (!refs) return new Map();
  const cache = new Map();
  for (const [field, model] of Object.entries(refs)) {
    const ids = new Set();
    for (const item of raw) {
      if (item.field !== field) continue;
      for (const v of [item.a, item.b]) if (mongoose.isValidObjectId(v)) ids.add(String(v));
    }
    const missing = [...ids].filter((id) => !cache.has(`${model.modelName}:${id}`));
    if (!missing.length) continue;
    const docs = await model.find({ _id: { $in: missing } }).select('name').lean();
    const found = new Map(docs.map((d) => [String(d._id), d.name]));
    for (const id of missing) cache.set(`${model.modelName}:${id}`, found.get(id) || '已删除');
  }
  return cache;
}

// 首页布局的区块序列在日志里显示分类名,而不是 cat:xxxx 这种 id
async function sectionNames(list) {
  if (!Array.isArray(list)) return list;
  const ids = list
    .map((s) => String(s))
    .filter((s) => s.startsWith('cat:'))
    .map((s) => s.slice(4))
    .filter((s) => mongoose.isValidObjectId(s));
  const docs = ids.length ? await Category.find({ _id: { $in: ids } }).select('name').lean() : [];
  const map = new Map(docs.map((d) => [String(d._id), d.name]));
  return list.map((s) => {
    const text = String(s);
    if (text === 'app') return 'APP 推荐';
    if (text.startsWith('cat:')) return map.get(text.slice(4)) || '已删除分类';
    return text;
  });
}

// 对比快照,返回 { changes, detail, revertFields }
// changes: [{ field, label, from, to }];detail 是给列表行用的单行说明
// revertFields: 字段名 -> 修改前的原始值,供「修改」记录一键回撤写回
export async function describeUpdate(targetKey, before, after) {
  const labels = FIELD_LABELS[targetKey] || GENERIC_FIELD_LABELS;
  if (!before || !after) return { changes: [], detail: '', revertFields: {} };

  const raw = [];
  for (const [field, label] of Object.entries(labels)) {
    if (same(before[field], after[field])) continue;
    raw.push({ field, label, a: before[field], b: after[field] });
  }
  if (!raw.length) return { changes: [], detail: '', revertFields: {} };

  // 原始旧值必须在 layout 的名称替换前保存,否则写回的是分类名而不是 id
  const revertFields = {};
  for (const r of raw) {
    if (REVERT_SKIP_FIELDS.has(r.field) || !(r.field in before)) continue;
    const v = before[r.field];
    revertFields[r.field] = v === undefined ? null : v;
  }

  if (targetKey === 'layout') {
    for (const item of raw) {
      if (item.field !== 'sections') continue;
      item.a = await sectionNames(item.a);
      item.b = await sectionNames(item.b);
    }
  }

  const refs = await resolveRefs(targetKey, raw);
  const refModel = REF_FIELDS[targetKey];
  const name = (field, v) => {
    if (!refModel?.[field] || !mongoose.isValidObjectId(v)) return v;
    return refs.get(`${refModel[field].modelName}:${String(v)}`) || '已删除';
  };

  const changes = raw.slice(0, 12).map((r) => ({
    field: r.field,
    label: r.label,
    from: formatValue(name(r.field, r.a), r.field),
    to: formatValue(name(r.field, r.b), r.field),
  }));

  const parts = changes.map((c) => `${c.label}:${c.from} → ${c.to}`);
  if (raw.length > changes.length) parts.push(`另有 ${raw.length - changes.length} 项`);
  return { changes, detail: clip(parts.join(' · '), 300), revertFields };
}

// 新增时把填了内容的字段列出来(不显示「空 → x」)
export async function describeCreate(targetKey, doc) {
  const labels = FIELD_LABELS[targetKey];
  if (!labels || !doc) return '';
  const raw = [];
  for (const [field, label] of Object.entries(labels)) {
    if (field === 'order') continue; // 排序值是自动分配的,不展示
    const v = doc[field];
    if (isEmpty(v) || v === false) continue;
    raw.push({ field, label, a: null, b: v });
  }
  if (!raw.length) return '';
  const refs = await resolveRefs(targetKey, raw);
  const refModel = REF_FIELDS[targetKey];
  const picked = raw.slice(0, 5).map((r) => {
    let v = r.b;
    if (refModel?.[r.field] && mongoose.isValidObjectId(v)) {
      v = refs.get(`${refModel[r.field].modelName}:${String(v)}`) || '已删除';
    }
    return `${r.label}:${formatValue(v, r.field)}`;
  });
  if (raw.length > 5) picked.push(`等 ${raw.length} 项`);
  return clip(picked.join(' · '), 300);
}

// 删除时留下被删对象的可识别信息(名称与行首标题重复时不再重复展示)
export async function describeDelete(targetKey, doc, label = '') {
  if (!doc) return '';
  const bits = [];
  const name = doc.name || doc.title || '';
  if (name && String(name) !== String(label)) bits.push(name);
  if (doc.url) bits.push(doc.url);
  if (doc.linkUrl) bits.push(doc.linkUrl);
  if (doc.downloadUrl) bits.push(doc.downloadUrl);

  const refs = REF_FIELDS[targetKey] || {};
  for (const [field, model] of Object.entries(refs)) {
    if (!mongoose.isValidObjectId(doc[field])) continue;
    const ref = await model.findById(doc[field]).select('name').lean();
    if (ref?.name) bits.push(`${FIELD_LABELS[targetKey]?.[field] || '分类'} ${ref.name}`);
  }
  if (doc.subcategory) bits.push(`二级分类 ${doc.subcategory}`);
  if (Array.isArray(doc.tags) && doc.tags.length) bits.push(`标签 ${doc.tags.join('、')}`);
  if (doc.type) bits.push(`类型 ${doc.type}`);
  if (doc.position) bits.push(`位置 ${doc.position}`);
  if (doc.author) bits.push(`作者 ${doc.author}`);
  if (doc.content) bits.push(clip(doc.content, 60));
  if (doc.sections) bits.push(`${doc.sections.length} 个区块`);
  if (doc.enabled === false) bits.push('当时为停用状态');
  return clip([...new Set(bits)].filter(Boolean).join(' · '), 300);
}
