import PhotoCategory from '../../models/photos/PhotoCategory.js';
import PhotoSubcategory from '../../models/photos/PhotoSubcategory.js';
import Photo from '../../models/photos/Photo.js';
import { createCategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createCategoryRoutes({
  Category: PhotoCategory,
  Subcategory: PhotoSubcategory,
  Item: Photo,
  msg: {
    emptyName: '写真分类名称不能为空',
    notFound: '写真分类不存在',
    duplicate: '已存在同名写真分类',
    auditDetail: '该分类下的写真已改为未分类',
  },
  emoji: '📷',
  catCache: CATEGORY_CACHE_PREFIX.photo,
  subCache: SUBCATEGORY_CACHE_PREFIX.photo,
  itemCache: CACHE_PREFIX.photo,
});
