// 条目级网盘加密:每个页面/内容各自一份密码配置,互不影响。
import mongoose from 'mongoose';
import App from '../models/apps/App.js';
import Media from '../models/media/Media.js';
import Book from '../models/books/Book.js';
import Photo from '../models/photos/Photo.js';
import CustomPage from '../models/customPages/CustomPage.js';
import NetdiskAccess from '../models/system/NetdiskAccess.js';

export const NETDISK_MODELS = { app: App, media: Media, book: Book, photo: Photo, page: CustomPage };

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const netdiskKey = (type, id) => `${type}:${id}`;

export function validNetdiskTarget(type, id) {
  return Boolean(NETDISK_MODELS[type]) && mongoose.isValidObjectId(String(id || ''));
}

export async function targetExists(type, id) {
  const Model = NETDISK_MODELS[type];
  if (!Model) return false;
  return Boolean(await Model.exists({ _id: id }));
}

export async function getNetdiskAccess(type, id) {
  if (!validNetdiskTarget(type, id)) return null;
  return NetdiskAccess.findOne({ key: netdiskKey(type, id) }).lean();
}

// 公开信息:只给开关/提示/是否配置过密码,绝不回传密码本身
export function publicNetdiskAccess(doc) {
  const configured = Boolean(doc?.password);
  return {
    enabled: configured && doc.enabled !== false,
    configured,
    hint: clip(doc?.hint, 120),
  };
}

// 管理信息:带 hasPassword / rawEnabled 供后台表单回填,仍不回传明文
export function adminNetdiskAccess(doc) {
  return {
    ...publicNetdiskAccess(doc),
    hasPassword: Boolean(doc?.password),
    rawEnabled: doc?.enabled !== false,
  };
}
