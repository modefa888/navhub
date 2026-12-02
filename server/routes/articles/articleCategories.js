import ArticleCategory from '../../models/articles/ArticleCategory.js';
import ArticleSubcategory from '../../models/articles/ArticleSubcategory.js';
import Article from '../../models/articles/Article.js';
import { createCategoryRoutes } from '../common/categoryRouteFactory.js';
import { CACHE_PREFIX, CATEGORY_CACHE_PREFIX, SUBCATEGORY_CACHE_PREFIX } from '../../utils/cacheKeys.js';

export default createCategoryRoutes({
  Category: ArticleCategory,
  Subcategory: ArticleSubcategory,
  Item: Article,
  msg: {
    emptyName: '文章分类名称不能为空',
    notFound: '文章分类不存在',
    duplicate: '已存在同名文章分类',
    auditDetail: '该分类下的文章已改为未分类',
  },
  emoji: '📰',
  catCache: CATEGORY_CACHE_PREFIX.article,
  subCache: SUBCATEGORY_CACHE_PREFIX.article,
  itemCache: CACHE_PREFIX.article,
});
