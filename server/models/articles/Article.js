import mongoose from 'mongoose';

// 文章:标题、封面、作者/来源、发布日期、摘要、Markdown 正文、参考链接与标签
// 分类名存文本(与 APP / 影视一致),分类目录在 ArticleCategory / ArticleSubcategory 中单独维护
const ARTICLE_SECTIONS = ['hero', 'toc', 'details', 'player', 'links', 'stats', 'actions', 'related', 'comments'];

const articleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },       // 文章标题
    category: { type: String, default: '', maxlength: 30 },
    subcategory: { type: String, default: '', maxlength: 30 },
    cover: { type: String, default: '', maxlength: 500 },                     // 封面图(首页卡片 / 详情页头部)
    author: { type: String, default: '', maxlength: 60 },                     // 作者
    source: { type: String, default: '', maxlength: 120 },                    // 来源
    publishDate: { type: String, default: '', maxlength: 30 },                // 发布日期(文本,便于自由填写)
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
    sectionOrder: { type: [String], default: () => [...ARTICLE_SECTIONS] },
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

export const ARTICLE_DETAIL_SECTIONS = ARTICLE_SECTIONS;
export default mongoose.model('Article', articleSchema);
