import AppSubcategory from '../../models/apps/AppSubcategory.js';
import AppCategory from '../../models/apps/AppCategory.js';
import App from '../../models/apps/App.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory: AppSubcategory,
  Category: AppCategory,
  Item: App,
  prefix: SUBCATEGORY_CACHE_PREFIX.app,
  parentLabel: 'APP 分类',
  itemCache: CACHE_PREFIX.app,
  hasReorder: false,
});
