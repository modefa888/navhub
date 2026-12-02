import { createSubcategoryModel } from '../common/categoryFactory.js';

// 影视二级分类:挂在某个影视一级分类下
export default createSubcategoryModel('MediaSubcategory', 'MediaCategory');
