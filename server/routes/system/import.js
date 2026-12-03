import { Router } from 'express';
import * as cheerio from 'cheerio';
import Category from '../../models/sites/Category.js';
import Site from '../../models/sites/Site.js';
import App from '../../models/apps/App.js';
import Media from '../../models/media/Media.js';
import Article from '../../models/articles/Article.js';
import Book from '../../models/books/Book.js';
import Photo from '../../models/photos/Photo.js';
import CustomPage from '../../models/customPages/CustomPage.js';
import Ad from '../../models/ads/Ad.js';
import { requireAuth } from '../../middleware/auth.js';
import { auditHint } from '../../middleware/audit.js';
import { cacheClear } from '../../utils/cache.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, GLOBAL_CACHE_PREFIX } from '../../utils/cacheKeys.js';
import { cleanCustomPageBlocks } from '../../utils/customPageBlocks.js';

const router = Router();

const MAX_CATEGORIES = 60;
const MAX_SITES_PER_CATEGORY = 120;

function normalizeUrl(raw) {
  const url = (raw || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return '';
  return url.slice(0, 500);
}

/**
 * 解析浏览器导出的 Netscape 书签 HTML。
 * 每个 <A> 取最近一级 <H3> 文件夹作为分类名,无文件夹的归入「未分类」。
 * 「未分类」始终保留且排在最前,不参与分类数上限的截断。
 */
const UNCATEGORIZED = '未分类';
function parseBookmarks(html) {
  const $ = cheerio.load(html);
  const groups = new Map(); // 分类名 -> [{name,url}]
  $('a[href]').each((_i, el) => {
    const url = normalizeUrl($(el).attr('href'));
    const name = ($(el).text() || '').trim().slice(0, 60);
    if (!url || !name) return;
    const folder =
      $(el).parents('dl').first().prevAll('h3').first().text().trim().slice(0, 30) || UNCATEGORIZED;
    if (!groups.has(folder)) groups.set(folder, []);
    const list = groups.get(folder);
    if (list.length >= MAX_SITES_PER_CATEGORY) return;
    if (!list.some((s) => s.url === url)) list.push({ name, url });
  });
  const entries = [...groups.entries()].filter(([, sites]) => sites.length);
  // 未分类置顶,保证不会被 slice 掉
  const uncatIndex = entries.findIndex(([name]) => name === UNCATEGORIZED);
  if (uncatIndex > 0) entries.unshift(entries.splice(uncatIndex, 1)[0]);
  return entries.slice(0, MAX_CATEGORIES + 1).map(([name, sites]) => ({ name, sites }));
}

// 书签导入(管理员):body { html }
router.post('/bookmarks', requireAuth, async (req, res) => {
  const html = req.body?.html;
  if (!html || typeof html !== 'string') return res.status(400).json({ message: '请上传书签 HTML 文件内容' });

  const groups = parseBookmarks(html);
  const existingUrls = new Set((await Site.find().select('url')).map((s) => s.url));
  const existingCategories = new Map(
    (await Category.find().select('name')).map((c) => [c.name, c._id])
  );

  let maxOrder = (await Category.findOne().sort({ order: -1 }))?.order ?? -1;
  let addedCategories = 0;
  let addedSites = 0;
  let skipped = 0;
  const createdCategoryIds = [];
  const createdSiteIds = [];

  for (const { name, sites } of groups) {
    let categoryId = existingCategories.get(name);
    if (!categoryId) {
      const created = await Category.create({ name, icon: '📂', order: ++maxOrder });
      categoryId = created._id;
      existingCategories.set(name, categoryId);
      createdCategoryIds.push(String(categoryId));
      addedCategories++;
    }
    let order = (await Site.findOne({ category: categoryId }).sort({ order: -1 }))?.order ?? -1;
    for (const s of sites) {
      if (existingUrls.has(s.url)) {
        skipped++;
        continue;
      }
      const doc = await Site.create({
        name: s.name,
        url: s.url,
        category: categoryId,
        order: ++order,
        icon: '',
      });
      createdSiteIds.push(String(doc._id));
      existingUrls.add(s.url);
      addedSites++;
    }
  }

  cacheClear(CACHE_PREFIX.site);
  cacheClear(CATEGORY_CACHE_PREFIX.site);
  const message = `导入完成:新增 ${addedCategories} 个分类、${addedSites} 个网站,跳过重复 ${skipped} 条`;
  auditHint(res, {
    label: String(req.body?.name || '书签导入').slice(0, 80),
    detail: message,
    entityIds: createdSiteIds,
    catIds: createdCategoryIds,
  });
  res.json({
    message,
    addedCategories,
    addedSites,
    skipped,
    createdSiteIds,
    createdCategoryIds,
  });
});

/* ===== 数据备份(JSON):网站 / APP / 影视 / 文章 / 图书 / 自定义页面 / 广告 的导出与导入 ===== */

const EXPORT_MODELS = { sites: Site, apps: App, media: Media, articles: Article, books: Book, photos: Photo, customPages: CustomPage, ads: Ad };
const KIND_LABEL = { sites: '网站数据', apps: 'APP 数据', media: '影视分享数据', articles: '文章数据', books: '图书数据', photos: '写真数据', customPages: '自定义页面数据', ads: '广告数据' };
// 只保留这些字段,避免导入脏数据
const ALLOWED_FIELDS = {
  sites: ['name', 'url', 'description', 'details', 'icon', 'tags', 'screenshot', 'needVerify', 'subcategory', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'category', 'order', 'views', 'clicks', 'likes'],
  apps: ['name', 'category', 'subcategory', 'icon', 'description', 'details', 'platform', 'downloadUrl', 'netdiskLinks', 'version', 'size', 'tags', 'screenshots', 'orientation', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'order', 'enabled', 'views', 'clicks', 'likes'],
  media: ['name', 'category', 'subcategory', 'poster', 'backdrop', 'description', 'details', 'year', 'region', 'type', 'director', 'cast', 'rating', 'duration', 'status', 'links', 'playLinks', 'netdiskLinks', 'tags', 'screenshots', 'usePlayer', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'order', 'enabled', 'views', 'clicks', 'likes'],
  articles: ['name', 'category', 'subcategory', 'cover', 'author', 'source', 'publishDate', 'description', 'details', 'playLinks', 'usePlayer', 'links', 'tags', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'order', 'enabled', 'views', 'clicks', 'likes'],
  books: ['name', 'category', 'subcategory', 'cover', 'covers', 'author', 'translator', 'publisher', 'source', 'publishDate', 'isbn', 'description', 'details', 'playLinks', 'usePlayer', 'netdiskLinks', 'links', 'tags', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'order', 'enabled', 'views', 'clicks', 'likes'],
  photos: ['name', 'category', 'subcategory', 'cover', 'covers', 'images', 'author', 'model', 'location', 'source', 'publishDate', 'description', 'details', 'netdiskLinks', 'links', 'tags', 'sectionOrder', 'hiddenSections', 'useGlobalSections', 'order', 'enabled', 'views', 'clicks', 'likes'],
  customPages: ['title', 'slug', 'description', 'blocks', 'enabled', 'order', 'views'],
  ads: ['name', 'type', 'position', 'afterCategory', 'appCategory', 'scope', 'title', 'icon', 'description', 'imageUrl', 'linkUrl', 'html', 'enabled', 'startAt', 'endAt', 'closable', 'heat', 'rating', 'width', 'height', 'cardStyle', 'imageOnly', 'order', 'clicks'],
};

function pickFields(kind, doc) {
  const out = {};
  for (const key of ALLOWED_FIELDS[kind]) {
    if (doc[key] !== undefined) out[key] = doc[key];
  }
  return out;
}

// 导出(管理员):GET /api/import/export/sites|apps|ads
router.get('/export/:kind', requireAuth, async (req, res) => {
  const kind = req.params.kind;
  const Model = EXPORT_MODELS[kind];
  if (!Model) return res.status(400).json({ message: '不支持的导出类型' });
  const items = await Model.find().sort({ order: 1, createdAt: 1 }).lean();
  const payload = { kind, exportedAt: new Date().toISOString(), count: items.length, items };
  if (kind === 'sites') {
    // 附带分类目录,便于迁移到其它环境时按名称重建分类
    payload.categories = await Category.find().sort({ order: 1 }).lean();
  }
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="navhub-${kind}-${stamp}.json"`);
  res.json(payload);
});

// 导入(管理员):POST /api/import/json { kind, items, mode: 'merge'|'replace', categories? }
router.post('/json', requireAuth, async (req, res) => {
  const { kind, items, mode } = req.body || {};
  const Model = EXPORT_MODELS[kind];
  if (!Model) return res.status(400).json({ message: '不支持的导入类型' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ message: '没有可导入的数据' });
  if (items.length > 3000) return res.status(400).json({ message: '单次最多导入 3000 条,请拆分文件' });
  const replace = mode === 'replace';
  const docs = items.map((raw) => pickFields(kind, raw || {}));

  let inserted = 0;
  let skipped = 0;
  const createdIds = [];
  const createdCatIds = [];

  if (kind === 'sites') {
    if (replace) await Site.deleteMany({});
    const existingUrls = replace
      ? new Set()
      : new Set((await Site.find().select('url')).map((s) => s.url));
    // 分类解析:先按 _id(同库恢复),再按名称(跨库迁移),都没有则新建
    const cats = await Category.find();
    const catById = new Map(cats.map((c) => [String(c._id), c]));
    const catByName = new Map(cats.map((c) => [c.name, c]));
    let maxOrder = (await Category.findOne().sort({ order: -1 }))?.order ?? -1;
    const ready = [];
    for (const doc of docs) {
      const ref = doc.category || {};
      const refId = String(ref._id || ref || '');
      let categoryId = catById.get(refId)?._id || null;
      const catName = String(ref.name || '').trim().slice(0, 30);
      if (!categoryId && catName) {
        if (catByName.has(catName)) categoryId = catByName.get(catName)._id;
        else {
          const created = await Category.create({ name: catName, icon: ref.icon || '📂', order: ++maxOrder });
          categoryId = created._id;
          catByName.set(catName, created);
          catById.set(String(categoryId), created);
          createdCatIds.push(String(categoryId));
        }
      }
      doc.category = categoryId;
      if (!doc.url || existingUrls.has(doc.url)) { skipped++; continue; }
      existingUrls.add(doc.url);
      ready.push(doc);
    }
    try {
      if (ready.length) {
        const created = await Site.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
      return res.json({ message: `部分导入:新增 ${inserted} 条,跳过重复 ${skipped} 条,${docs.length - inserted - skipped} 条字段校验未通过`, inserted, skipped });
    }
    cacheClear(CACHE_PREFIX.site);
    cacheClear(CATEGORY_CACHE_PREFIX.site);
  } else if (kind === 'apps') {
    if (replace) await App.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await App.find().select('name category')).map((a) => `${a.name}|${a.category || ''}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.category || ''}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await App.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(CACHE_PREFIX.app);
  } else if (kind === 'media') {
    if (replace) await Media.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await Media.find().select('name category')).map((m) => `${m.name}|${m.category || ''}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.category || ''}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await Media.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(CACHE_PREFIX.media);
  } else if (kind === 'articles') {
    if (replace) await Article.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await Article.find().select('name category')).map((a) => `${a.name}|${a.category || ''}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.category || ''}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await Article.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(CACHE_PREFIX.article);
  } else if (kind === 'books') {
    if (replace) await Book.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await Book.find().select('name category')).map((b) => `${b.name}|${b.category || ''}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.category || ''}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await Book.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(CACHE_PREFIX.book);
  } else if (kind === 'photos') {
    if (replace) await Photo.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await Photo.find().select('name category')).map((p) => `${p.name}|${p.category || ''}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.category || ''}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await Photo.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(CACHE_PREFIX.photo);
  } else if (kind === 'customPages') {
    if (replace) await CustomPage.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await CustomPage.find().select('slug')).map((p) => p.slug));
    const ready = [];
    for (const doc of docs) {
      const slug = String(doc.slug || '')
        .trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
      if (!doc.title || !slug || existing.has(slug)) { skipped++; continue; }
      existing.add(slug);
      ready.push({ ...doc, slug, blocks: cleanCustomPageBlocks(doc.blocks) });
    }
    try {
      if (ready.length) {
        const created = await CustomPage.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(GLOBAL_CACHE_PREFIX.customPages);
  } else {
    if (replace) await Ad.deleteMany({});
    const existing = replace
      ? new Set()
      : new Set((await Ad.find().select('name type position')).map((a) => `${a.name}|${a.type}|${a.position}`));
    const ready = docs.filter((doc) => {
      const key = `${doc.name}|${doc.type}|${doc.position}`;
      if (!doc.name || existing.has(key)) { skipped++; return false; }
      existing.add(key);
      return true;
    });
    try {
      if (ready.length) {
        const created = await Ad.insertMany(ready, { ordered: false });
        createdIds.push(...created.map((d) => String(d._id)));
      }
      inserted = ready.length;
    } catch (e) {
      inserted = e.result?.insertedCount ?? inserted;
    }
    cacheClear(GLOBAL_CACHE_PREFIX.ads);
  }

  const message = `导入完成:新增 ${inserted} 条,跳过重复 ${skipped} 条${replace ? '(覆盖模式,原数据已清空)' : ''}`;
  auditHint(res, {
    label: `JSON 备份 · ${KIND_LABEL[kind] || kind}`,
    detail: message,
    entityIds: createdIds,
    catIds: createdCatIds,
  });
  res.json({ message, inserted, skipped, createdIds, createdCatIds });
});

export default router;
