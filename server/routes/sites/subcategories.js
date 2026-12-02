import Subcategory from '../../models/sites/Subcategory.js';
import Site from '../../models/sites/Site.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory,
  Item: Site,
  prefix: SUBCATEGORY_CACHE_PREFIX.site,
  parentLabel: '一级分类',
  itemCache: CACHE_PREFIX.site,
  hasReorder: false,
  // 网站的 category 存的是父分类 ObjectId,不是分类名
  matchByParentId: true,
  auditDetail: '该二级分类下的网站已改为未分组',
});
