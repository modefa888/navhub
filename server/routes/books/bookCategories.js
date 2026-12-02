import BookCategory from '../../models/books/BookCategory.js';
import BookSubcategory from '../../models/books/BookSubcategory.js';
import Book from '../../models/books/Book.js';
import { createCategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createCategoryRoutes({
  Category: BookCategory,
  Subcategory: BookSubcategory,
  Item: Book,
  msg: {
    emptyName: '图书分类名称不能为空',
    notFound: '图书分类不存在',
    duplicate: '已存在同名图书分类',
    auditDetail: '该分类下的图书已改为未分类',
  },
  emoji: '📚',
  catCache: CATEGORY_CACHE_PREFIX.book,
  subCache: SUBCATEGORY_CACHE_PREFIX.book,
  itemCache: CACHE_PREFIX.book,
});
