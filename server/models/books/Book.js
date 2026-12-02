import mongoose from 'mongoose';

// 图书:标题、封面、作者/来源、发布日期、摘要、Markdown 正文、参考链接与标签
// 分类名存文本(与 APP / 影视一致),分类目录在 BookCategory / BookSubcategory 中单独维护
const BOOK_SECTIONS = ['hero', 'toc', 'details', 'player', 'links', 'stats', 'actions', 'related', 'comments'];

const bookSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },       // 图书标题
    category: { type: String, default: '', maxlength: 30 },
    subcategory: { type: String, default: '', maxlength: 30 },
    cover: { type: String, default: '', maxlength: 500 },                     // 主封面(首页卡片 / 详情页头部)
    covers: { type: [String], default: () => [] },                            // 封面轮播图(详情页头部)
    author: { type: String, default: '', maxlength: 60 },                     // 作者
    translator: { type: String, default: '', maxlength: 60 },                 // 译者
    publisher: { type: String, default: '', maxlength: 120 },                 // 出版社
    source: { type: String, default: '', maxlength: 120 },                    // 来源 / 购买渠道
    publishDate: { type: String, default: '', maxlength: 30 },                // 出版日期(文本,便于自由填写)
    isbn: { type: String, default: '', maxlength: 30 },                       // ISBN
    description: { type: String, default: '', maxlength: 500 },               // 摘要
    details: { type: String, default: '', maxlength: 10000 },                 // Markdown 正文
    // 播放链接与参考链接相互独立;usePlayer=true 时详情页直接内嵌播放器
    playLinks: [
      {
        label: { type: String, default: '在线播放', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
      },
    ],
    usePlayer: { type: Boolean, default: false },
    links: [
      {
        label: { type: String, default: '', maxlength: 30 },
        url: { type: String, default: '', maxlength: 500 },
      },
    ],
    tags: [{ type: String }],
    // 详情页模块显示顺序,由后台预览卡片拖拽生成
    sectionOrder: { type: [String], default: () => [...BOOK_SECTIONS] },
    hiddenSections: { type: [String], default: () => [] },
    useGlobalSections: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    views: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const BOOK_DETAIL_SECTIONS = BOOK_SECTIONS;
export default mongoose.model('Book', bookSchema);
