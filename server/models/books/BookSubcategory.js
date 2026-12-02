import { createSubcategoryModel } from '../common/categoryFactory.js';

// 图书二级分类:挂在某个图书一级分类下
export default createSubcategoryModel('BookSubcategory', 'BookCategory');
