import ArticleSubcategory from '../../models/articles/ArticleSubcategory.js';
import ArticleCategory from '../../models/articles/ArticleCategory.js';
import Article from '../../models/articles/Article.js';
import { createSubcategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createSubcategoryRoutes({
  Subcategory: ArticleSubcategory,
  Category: ArticleCategory,
  Item: Article,
  prefix: SUBCATEGORY_CACHE_PREFIX.article,
  parentLabel: '文章分类',
  itemCache: CACHE_PREFIX.article,
  hasReorder: true,
});
