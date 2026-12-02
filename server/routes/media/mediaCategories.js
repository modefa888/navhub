import MediaCategory from '../../models/media/MediaCategory.js';
import MediaSubcategory from '../../models/media/MediaSubcategory.js';
import Media from '../../models/media/Media.js';
import { createCategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createCategoryRoutes({
  Category: MediaCategory,
  Subcategory: MediaSubcategory,
  Item: Media,
  msg: {
    emptyName: '影视分类名称不能为空',
    notFound: '影视分类不存在',
    duplicate: '已存在同名影视分类',
    auditDetail: '该分类下的影视已改为未分类',
  },
  emoji: '🎬',
  catCache: CATEGORY_CACHE_PREFIX.media,
  subCache: SUBCATEGORY_CACHE_PREFIX.media,
  itemCache: CACHE_PREFIX.media,
});
