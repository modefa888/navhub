import { createCategoryModel } from '../common/categoryFactory.js';

// 写真一级分类:独立于网站 / APP / 影视 / 图书分类,管理员可自定义增删改名
export default createCategoryModel('PhotoCategory', '📷');
