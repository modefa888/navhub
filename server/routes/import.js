import { Router } from 'express';
import * as cheerio from 'cheerio';
import Category from '../models/Category.js';
import Site from '../models/Site.js';
import { requireAuth } from '../middleware/auth.js';
import { cacheClear } from '../utils/cache.js';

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
 * 每个 <A> 取最近一级 <H3> 文件夹作为分类名,无文件夹的归入「导入书签」。
 */
function parseBookmarks(html) {
  const $ = cheerio.load(html);
  const groups = new Map(); // 分类名 -> [{name,url}]
  $('a[href]').each((_i, el) => {
    const url = normalizeUrl($(el).attr('href'));
    const name = ($(el).text() || '').trim().slice(0, 60);
    if (!url || !name) return;
    const folder =
      $(el).parents('dl').first().prevAll('h3').first().text().trim().slice(0, 30) || '导入书签';
    if (!groups.has(folder)) groups.set(folder, []);
    const list = groups.get(folder);
    if (list.length >= MAX_SITES_PER_CATEGORY) return;
    if (!list.some((s) => s.url === url)) list.push({ name, url });
  });
  return [...groups.entries()].slice(0, MAX_CATEGORIES).map(([name, sites]) => ({ name, sites }));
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

  for (const { name, sites } of groups) {
    let categoryId = existingCategories.get(name);
    if (!categoryId) {
      const created = await Category.create({ name, icon: '📂', order: ++maxOrder });
      categoryId = created._id;
      existingCategories.set(name, categoryId);
      addedCategories++;
    }
    let order = (await Site.findOne({ category: categoryId }).sort({ order: -1 }))?.order ?? -1;
    for (const s of sites) {
      if (existingUrls.has(s.url)) {
        skipped++;
        continue;
      }
      await Site.create({
        name: s.name,
        url: s.url,
        category: categoryId,
        order: ++order,
        icon: '',
      });
      existingUrls.add(s.url);
      addedSites++;
    }
  }

  cacheClear('sites:');
  cacheClear('categories:');
  res.json({
    message: `导入完成:新增 ${addedCategories} 个分类、${addedSites} 个网站,跳过重复 ${skipped} 条`,
    addedCategories,
    addedSites,
    skipped,
  });
});

export default router;
