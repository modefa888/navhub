import BookSubcategory from '../../models/books/BookSubcategory.js';
import BookCategory from '../../models/books/BookCategory.js';
import Book from '../../models/books/Book.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory: BookSubcategory,
  Category: BookCategory,
  Item: Book,
  prefix: SUBCATEGORY_CACHE_PREFIX.book,
  parentLabel: '图书分类',
  itemCache: CACHE_PREFIX.book,
  hasReorder: true,
});
