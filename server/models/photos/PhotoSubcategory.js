import { createSubcategoryModel } from '../common/categoryFactory.js';

// 写真二级分类:挂在某个写真一级分类下
export default createSubcategoryModel('PhotoSubcategory', 'PhotoCategory');
