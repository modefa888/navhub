import AppCategory from '../../models/apps/AppCategory.js';
import AppSubcategory from '../../models/apps/AppSubcategory.js';
import App from '../../models/apps/App.js';
import Layout from '../../models/system/Layout.js';
import { createCategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createCategoryRoutes({
  Category: AppCategory,
  Subcategory: AppSubcategory,
  Item: App,
  msg: {
    emptyName: 'APP 分类名称不能为空',
    notFound: 'APP 分类不存在',
    duplicate: '已存在同名 APP 分类',
    auditDetail: '该分类下的 APP 已改为未分类',
  },
  emoji: '📱',
  catCache: CATEGORY_CACHE_PREFIX.app,
  subCache: SUBCATEGORY_CACHE_PREFIX.app,
  itemCache: CACHE_PREFIX.app,
  extraCreateCaches: [CACHE_PREFIX.app],
  layoutPrefix: 'appcat:',
  Layout,
});
