// 网站访问跳转令牌:AES-256-GCM 加密,URL 中看不到目标地址,也无法篡改。
// 密钥优先用 VISIT_TOKEN_SECRET,未配置时复用 JWT_SECRET(单项目部署足够)。
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const VISIT_TOKEN_TTL = 5 * 60 * 1000; // 签发后 5 分钟内有效(链接可复制重复打开)

const secret = process.env.VISIT_TOKEN_SECRET || process.env.JWT_SECRET || 'navhub-visit-token-secret';
const key = createHash('sha256').update(String(secret)).digest(); // 32 字节 AES key

// 生成一次性加密令牌:iv(12) + authTag(16) + 密文,base64url 输出
export function createVisitToken(siteId) {
  const iv = randomBytes(12);
  const payload = JSON.stringify({
    sid: String(siteId),
    exp: Date.now() + VISIT_TOKEN_TTL,
    nonce: randomBytes(8).toString('hex'),
  });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

// 解密并校验有效期;任何异常(篡改/过期/格式错误)都返回 null
export function readVisitToken(token) {
  try {
    const buf = Buffer.from(String(token || ''), 'base64url');
    if (buf.length < 29) return null; // 12 + 16 + 至少 1 字节密文
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const plain = Buffer.concat([
      decipher.update(buf.subarray(28)),
      decipher.final(),
    ]).toString('utf8');
    const payload = JSON.parse(plain);
    if (!payload.sid || !payload.nonce || !payload.exp || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
