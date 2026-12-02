import MediaSubcategory from '../../models/media/MediaSubcategory.js';
import MediaCategory from '../../models/media/MediaCategory.js';
import Media from '../../models/media/Media.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory: MediaSubcategory,
  Category: MediaCategory,
  Item: Media,
  prefix: SUBCATEGORY_CACHE_PREFIX.media,
  parentLabel: '影视分类',
  itemCache: CACHE_PREFIX.media,
  hasReorder: true,
});
