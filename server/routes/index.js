import { Router } from 'express';

import authRoutes from './system/auth.js';
import categoryRoutes from './sites/categories.js';
import subcategoryRoutes from './sites/subcategories.js';
import siteRoutes from './sites/sites.js';
import adRoutes from './ads/ads.js';
import appRoutes from './apps/apps.js';
import appCategoryRoutes from './apps/appCategories.js';
import appSubcategoryRoutes from './apps/appSubcategories.js';
import mediaRoutes from './media/media.js';
import mediaCategoryRoutes from './media/mediaCategories.js';
import mediaSubcategoryRoutes from './media/mediaSubcategories.js';
import importRoutes from './system/import.js';
import layoutRoutes from './system/layout.js';
import commentRoutes from './comments/comments.js';
import captchaRoutes from './comments/captcha.js';
import commentSettingsRoutes from './comments/commentSettings.js';
import opLogRoutes from './system/oplogs.js';
import wapStatsRoutes from './system/wapStats.js';

// 所有业务路由统一挂在 /api 下,路径与拆分前保持一致
const router = Router();
router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/subcategories', subcategoryRoutes);
router.use('/sites', siteRoutes);
router.use('/ads', adRoutes);
router.use('/apps', appRoutes);
router.use('/app-categories', appCategoryRoutes);
router.use('/app-subcategories', appSubcategoryRoutes);
router.use('/media', mediaRoutes);
router.use('/media-categories', mediaCategoryRoutes);
router.use('/media-subcategories', mediaSubcategoryRoutes);
router.use('/import', importRoutes);
router.use('/layout', layoutRoutes);
router.use('/comments', commentRoutes);
router.use('/captcha', captchaRoutes);
router.use('/comment-settings', commentSettingsRoutes);
router.use('/oplogs', opLogRoutes);
router.use('/wap-stats', wapStatsRoutes);

export default router;
