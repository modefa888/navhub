import mongoose from 'mongoose';
import { CATEGORY_TYPES } from '../../utils/categoryTypes.js';

// 广告位:banner=搜索框下方横幅,inline=分类区块之间,sidebar=侧栏,footer=页脚上方
// 类型:image=图片 Banner,text=文字卡片,html=自定义代码(支持 AdSense 等脚本)
const adSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 }, // 管理备注名,不对外展示
    type: { type: String, enum: ['image', 'text', 'html', 'card', 'appcard'], default: 'image' }, // card=混入网站网格,appcard=混入 APP 网格的模拟卡片
    position: { type: String, enum: ['banner', 'inline', 'sidebar', 'footer', 'detail', 'detailL', 'detailR', 'appinline', 'categoryL', 'categoryR'], default: 'banner' },
    afterCategory: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null }, // inline 专用:显示在该分类区块之后;为空时回退到第一个分类之后
    appCategory: { type: String, default: '', trim: true, maxlength: 30 }, // appcard 专用:混入哪个 APP 一级分类的网格;为空回退到第一个 APP 分类
    scope: { type: String, enum: ['home', 'category', 'shared'], default: 'home' }, // 卡片广告归属:home=仅首页网格,category=仅分类页网格,shared=两页都显示;全局共用开关开启时忽略此字段
    title: { type: String, default: '', maxlength: 40 },       // text 类型标题
    icon: { type: String, default: '📢', maxlength: 8 },        // text 类型左侧图标(emoji)
    description: { type: String, default: '', maxlength: 100 }, // text 类型描述
    imageUrl: { type: String, default: '', maxlength: 500 },   // image 类型图片地址
    linkUrl: { type: String, default: '', maxlength: 500 },    // image/text 点击跳转
    html: { type: String, default: '', maxlength: 20000 },     // html 类型代码片段
    enabled: { type: Boolean, default: true },
    startAt: { type: Date, default: null }, // 定时上线时间:为空表示不限制开始
    endAt: { type: Date, default: null },   // 定时下线时间:为空表示长期有效;到点自动下线(公开接口按时间过滤)
    closable: { type: Boolean, default: false }, // 是否在广告右上角显示关闭按钮
    heat: { type: Number, default: 0 },           // card 类型模拟热度值
    rating: { type: Number, default: 0 },         // 影视卡片模拟评分(⭐)
    width: { type: Number, default: 0 },          // 独立广告位自定义宽度(px),0=按广告位自适应
    height: { type: Number, default: 0 },         // 独立广告位自定义高度(px),0=按内容自适应
    cardStyle: { type: String, enum: ['auto', ...CATEGORY_TYPES], default: 'auto' }, // appcard 外观:auto=按目标分类推断
    imageOnly: { type: Boolean, default: false }, // card 类型:纯图片显示,不显示标题/描述
    order: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
  },
  { timestamps: true }
);

adSchema.index({ position: 1, order: 1 });

export default mongoose.model('Ad', adSchema);
