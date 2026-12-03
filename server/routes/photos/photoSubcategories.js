import PhotoSubcategory from '../../models/photos/PhotoSubcategory.js';
import PhotoCategory from '../../models/photos/PhotoCategory.js';
import Photo from '../../models/photos/Photo.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory: PhotoSubcategory,
  Category: PhotoCategory,
  Item: Photo,
  prefix: SUBCATEGORY_CACHE_PREFIX.photo,
  parentLabel: '写真分类',
  itemCache: CACHE_PREFIX.photo,
  hasReorder: true,
});
