import { createSubcategoryModel } from '../common/categoryFactory.js';

// 文章二级分类:挂在某个文章一级分类下
export default createSubcategoryModel('ArticleSubcategory', 'ArticleCategory');
