import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 NavHub';

function absolute(base, maybeRelative) {
  try {
    return new URL(maybeRelative, base).href;
  } catch {
    return '';
  }
}

/**
 * 抓取网站元信息:标题、描述、图标
 * 处理 utf-8 / gbk 编码,超时 8 秒
 */
export async function fetchSiteMeta(rawUrl) {
  const url = /^(https?:\/\/)/i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
    });
    const contentType = resp.headers.get('content-type') || '';
    const buf = Buffer.from(await resp.arrayBuffer());

    // 优先按 HTTP 头 / HTML meta 声明的编码解码(gbk 网站兼容)
    let html = buf.toString('utf8');
    const declared =
      contentType.match(/charset=([\w-]+)/i)?.[1] ||
      html.slice(0, 2048).match(/charset=["']?([\w-]+)/i)?.[1];
    if (declared && !/utf-?8/i.test(declared) && iconv.encodingExists(declared)) {
      html = iconv.decode(buf, declared);
    }

    const $ = cheerio.load(html);
    const title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('title').text().trim() ||
      '';
    const description =
      $('meta[property="og:description"]').attr('content')?.trim() ||
      $('meta[name="description"]').attr('content')?.trim() ||
      '';

    // 防护页检测:Cloudflare 等验证页的标题/状态码特征,命中则不回填垃圾信息
    const CHALLENGE_RE =
      /just\s*a\s*moment|attention\s*required|安全验证|请完成安全验证|人机验证|验证你(是|是否)是?真人|access\s*denied|验证码|verifying\s*you/i;
    const challenge = resp.status === 403 || resp.status === 503 || CHALLENGE_RE.test(title);

    // 图标:link rel → og:image → 域名根 favicon.ico
    const iconHref =
      $('link[rel~="apple-touch-icon"]').attr('href') ||
      $('link[rel~="icon"]').attr('href') ||
      $('link[rel="shortcut icon"]').attr('href') ||
      $('meta[property="og:image"]').attr('content') ||
      '/favicon.ico';
    const finalUrl = resp.url || url;
    let icon = iconHref.startsWith('data:') ? '' : absolute(finalUrl, iconHref);

    if (challenge) {
      return {
        title: '',
        description: '',
        icon: '',
        url: finalUrl,
        challenge: true,
        warning: '该站点有访问验证(如 Cloudflare),无法自动获取信息,请手动填写名称与图标',
      };
    }

    return { title: title.slice(0, 60), description: description.slice(0, 200), icon, url: finalUrl };
  } catch (err) {
    // 抓取失败仍给出 favicon 兜底
    const base = new URL(url);
    return {
      title: '',
      description: '',
      icon: `${base.origin}/favicon.ico`,
      url,
      warning: `抓取失败(${err.name === 'AbortError' ? '超时' : err.message}),已使用默认图标地址`,
    };
  } finally {
    clearTimeout(timer);
  }
}
