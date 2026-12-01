'use strict';

// B 站 HTTP 客户端：只允许 https 的三个域，串行请求，cookie 由调用方注入。
// 这一层不依赖 Electron，单测注入 fetchImpl 就能跑。

const { encWbi, toQuery } = require('./wbi');

const ALLOWED_HOSTS = Object.freeze([
  'api.bilibili.com',
  'passport.bilibili.com',
  'www.bilibili.com',
  // 字幕 JSON 不在 api 域；只放字幕 CDN，不放任意 hdslb。
  'aisubtitle.hdslb.com',
  // 弹幕 XML：只放 comment 域，仍然只允许 https。
  'comment.bilibili.com',
  // B 站视频分镜雪碧图；不跟随跳转，只允许这个 CDN。
  'bimp.hdslb.com',
]);
const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

class BiliHttpError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'BiliHttpError';
    Object.assign(this, details || {});
  }
}

class BiliAuthError extends BiliHttpError {
  constructor(message, details) {
    super(message, { ...(details || {}), code: -101 });
    this.name = 'BiliAuthError';
  }
}

class BiliRiskError extends BiliHttpError {
  constructor(message, details) {
    super(message, { ...(details || {}), code: -412 });
    this.name = 'BiliRiskError';
  }
}

function assertAllowedUrl(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch (err) {
    throw new BiliHttpError('invalid-url', { code: 'invalid-url' });
  }
  if (url.protocol !== 'https:') throw new BiliHttpError('https-only', { code: 'https-only' });
  if (!ALLOWED_HOSTS.includes(url.hostname)) {
    throw new BiliHttpError('host-not-allowed', { code: 'host-not-allowed', host: url.hostname });
  }
  return url;
}

function parseJson(text, status) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new BiliHttpError('invalid-json', { code: 'invalid-json', status });
  }
}

function createHttpClient(options) {
  const opts = options || {};
  const fetchImpl = opts.fetchImpl || global.fetch;
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || 15000);
  const cookieProvider = typeof opts.cookieProvider === 'function' ? opts.cookieProvider : () => '';
  const userAgent = opts.userAgent || DEFAULT_UA;
  const onRisk = typeof opts.onRisk === 'function' ? opts.onRisk : () => {};

  let queue = Promise.resolve();
  let wbiCache = null; // { keys, expiresAt }

  function enqueue(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  async function rawRequest(input) {
    const src = input || {};
    const url = assertAllowedUrl(src.url);
    const method = String(src.method || 'GET').toUpperCase();
    const query = src.query && typeof src.query === 'object' ? src.query : null;
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value == null) continue;
        url.searchParams.set(key, String(value));
      }
    }

    const headers = {
      'User-Agent': userAgent,
      Referer: 'https://www.bilibili.com/',
      Accept: 'application/json, text/plain, */*',
      ...(src.headers || {}),
    };
    const cookie = await cookieProvider();
    if (cookie) headers.Cookie = cookie;
    let body;
    if (src.json != null) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(src.json);
    } else if (src.body != null) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = typeof src.body === 'string' ? src.body : new URLSearchParams(src.body).toString();
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), Math.max(1000, Number(src.timeoutMs) || timeoutMs))
      : null;
    let response;
    let text = '';
    let bytes = null;
    try {
      response = await fetchImpl(url.toString(), {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: controller ? controller.signal : undefined,
      });
      if (src.bytes) bytes = Buffer.from(await response.arrayBuffer());
      else text = await response.text();
    } catch (err) {
      const aborted = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
      throw new BiliHttpError(aborted ? 'request-timeout' : 'network-error', {
        code: aborted ? 'request-timeout' : 'network-error',
        cause: err,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (src.allowEmpty && !String(text || '').trim()) return {};
    // 弹幕是 XML，不是 JSON：text:true 时跳过 parseJson，但仍要检查 HTTP 状态。
    if (src.text) {
      if (response.status >= 300 && response.status < 400) {
        throw new BiliHttpError('redirect-not-allowed', { code: 'redirect-not-allowed', status: response.status });
      }
      if (!response.ok) {
        throw new BiliHttpError(`http-${response.status}`, { code: `http-${response.status}`, status: response.status });
      }
      return text;
    }
    if (src.bytes) {
      if (response.status >= 300 && response.status < 400) {
        throw new BiliHttpError('redirect-not-allowed', { code: 'redirect-not-allowed', status: response.status });
      }
      if (!response.ok) {
        throw new BiliHttpError(`http-${response.status}`, { code: `http-${response.status}`, status: response.status });
      }
      return bytes || Buffer.alloc(0);
    }
    if (response.status >= 300 && response.status < 400) {
      throw new BiliHttpError('redirect-not-allowed', { code: 'redirect-not-allowed', status: response.status });
    }
    const json = parseJson(text, response.status);
    const code = Number(json && json.code);
    // nav 未登录时也会返回 -101，但仍带 wbi_img；只有业务请求才把 -101 当登录失效。
    if (code === -101 && !src.allowAuthFailure) {
      throw new BiliAuthError('登录已失效，需要重新登录', { status: response.status });
    }
    if (code === -101 && src.allowAuthFailure) return json;
    if (code === -412) {
      onRisk(json);
      throw new BiliRiskError('请求被 B 站风控拦下（-412）', { status: response.status });
    }
    if (response.status === 412) {
      onRisk(json);
      throw new BiliRiskError('请求被 B 站风控拦下（HTTP 412）', { status: response.status });
    }
    if (!response.ok) {
      throw new BiliHttpError(`http-${response.status}`, { code: code || `http-${response.status}`, status: response.status });
    }
    if (json && typeof json.code === 'number' && code !== 0) {
      throw new BiliHttpError(json.message || `bili-code-${code}`, {
        code,
        status: response.status,
        data: json.data,
      });
    }
    return json;
  }

  /** nav 同时用于取 wbi_img 和验证登录；不要走签名，避免递归。 */
  async function navRaw() {
    const json = await rawRequest({
      url: 'https://api.bilibili.com/x/web-interface/nav',
      allowAuthFailure: true,
    });
    return json.data || json;
  }

  /** 对外 nav 也走队列，避免和业务请求并发打接口。 */
  function nav() {
    return enqueue(() => navRaw());
  }

  async function wbiKeys(force) {
    if (!force && wbiCache && wbiCache.expiresAt > now()) return wbiCache.keys;
    // 这里只能走 navRaw：调用方（request）已经在队列里，再入队会自锁。
    const data = await navRaw();
    const img = data && data.wbi_img ? data.wbi_img.img_url : '';
    const sub = data && data.wbi_img ? data.wbi_img.sub_url : '';
    if (!img || !sub) throw new BiliHttpError('wbi-keys-missing', { code: 'wbi-keys-missing' });
    const keys = { imgKey: img, subKey: sub };
    wbiCache = { keys, expiresAt: now() + 60 * 60 * 1000 };
    return keys;
  }

  function request(input) {
    // 签名与发送必须在同一个队列任务里：否则并发请求会先并行拉两次 nav，
    // 既破坏“串行”约定，也更容易触发风控。
    const src = { ...(input || {}), query: { ...((input && input.query) || {}) } };
    return enqueue(async () => {
      if (src.signed) {
        const keys = await wbiKeys(Boolean(src.forceWbi));
        src.query = encWbi(src.query, keys, Math.round(now() / 1000));
      }
      return rawRequest(src);
    });
  }

  function resetWbi() {
    wbiCache = null;
  }

  return { request, nav, wbiKeys, resetWbi, assertAllowedUrl, _raw: rawRequest };
}

module.exports = {
  ALLOWED_HOSTS,
  DEFAULT_UA,
  BiliHttpError,
  BiliAuthError,
  BiliRiskError,
  assertAllowedUrl,
  createHttpClient,
  parseJson,
};
