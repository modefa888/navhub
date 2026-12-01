import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const configDir = path.dirname(fileURLToPath(import.meta.url));

export const serverDir = path.resolve(configDir, '..');
export const projectRoot = path.resolve(serverDir, '..');
export const uploadsDir = path.join(serverDir, 'uploads');
export const distDir = path.join(projectRoot, 'web', 'dist');
export const publicDir = path.join(projectRoot, 'web', 'public');

// 截图等上传目录要先于 SPA 回退创建并挂载
export function ensureUploadsDir() {
  fs.mkdirSync(uploadsDir, { recursive: true });
  return uploadsDir;
}
