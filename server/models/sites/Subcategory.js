import { createSubcategoryModel } from '../common/categoryFactory.js';

// 二级分类:挂在某个一级分类下,名称可自定义(与站点上的 subcategory 文本对应)
export default createSubcategoryModel('Subcategory', 'Category');
