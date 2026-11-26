// =============================================================================
// DSH 账号授权（OAuth2 授权码 + PKCE）
//
// 流程（与 DSH 官方实现一致）：
//   1. 本地起 http://127.0.0.1:<随机端口>/oauth/callback
//   2. POST https://platform.deepseek.com/auth-api/v0/dsh/auth_init
//   3. 打开浏览器完成授权，平台重定向回本地回调
//   4. POST .../auth_exchange 用 code + verifier 换 token
//
// 这里不写凭证，只把 token 交回调用方，落盘和重启由大厅主进程决定。
// =============================================================================

'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');

const PLATFORM_ORIGIN = 'https://platform.deepseek.com';
const CALLBACK_PATH = '/oauth/callback';
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

const APP_VERSION = (() => {
  try {
    return require('../../package.json').version;
  } catch {
    return '0.0.0';
  }
})();

/**
 * 平台要求每一个 /auth-api/v0/dsh/* 请求都带客户端身份头。
 *
 * 2026-11 实测：`auth_exchange` 缺 `x-client-platform` 会直接返回
 *   HTTP 422 {"detail":[{"loc":"header.x-client-platform"}]}
 * 补齐之后同样的请求（假 code）就变成 200 + biz_msg=INVALID_CODE，
 * 说明 422 是「缺头」而不是「code 无效」。
 *
 * 取值照抄 DSH 官方实现（dsh-deepseek-account）：
 *   桌面端 desktop-win / desktop-mac，网页端 web；bundle-id 故意留空。
 */
function clientHeaders(platform, version, locale) {
  const name = String(platform || '');
  const isDesktop = /^(win32|darwin)$/i.test(name);
  const wireLocale = String(locale || '').toLowerCase().startsWith('zh') ? 'zh_CN' : 'en_US';
  return {
    'x-client-bundle-id': '',
    'x-client-platform': isDesktop ? (name === 'win32' ? 'desktop-win' : 'desktop-mac') : 'web',
    'x-client-version': String(version || APP_VERSION),
    'x-client-locale': wireLocale,
    // 平台要的是「相对 UTC 的秒数」，JS 的 getTimezoneOffset() 是反的分钟数
    'x-client-timezone-offset': String(-new Date().getTimezoneOffset() * 60),
  };
}

/**
 * 把平台的错误响应翻译成能看懂的句子。
 * 以前的实现只写 `平台返回 HTTP 422`，把 body 丢了 ——
 * 用户和我们都只能对着一个数字猜，实际上 body 里写清楚了缺哪个字段。
 */
function describeHttpError(status, raw) {
  let detail = '';
  try {
    const payload = JSON.parse(String(raw || ''));
    if (Array.isArray(payload.detail)) {
      detail = payload.detail
        .map((item) => (item && item.loc ? String(item.loc) : JSON.stringify(item)))
        .filter(Boolean)
        .join('、');
    } else if (payload.detail) {
      detail = String(payload.detail);
    } else if (payload.message) {
      detail = String(payload.message);
    } else if (payload.msg) {
      detail = String(payload.msg);
    }
  } catch {
    detail = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  }
  return detail ? `平台返回 HTTP ${status}（${detail}）` : `平台返回 HTTP ${status}`;
}

/**
 * 把登录过程中的底层错误翻译成用户能处理的话。
 *
 * Windows 上最常见的两类：公司代理/防火墙让 fetch 直接 `fetch failed`，
 * 或系统时间偏差导致 TLS 握手失败。原样抛出去用户只会看到
 * 「登录失败」，然后退回填 DSH 地址。
 */
function explainLoginError(message) {
  const raw = String(message || '').trim() || '登录失败';
  if (/fetch failed|network|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ECONNRESET/i.test(raw)) {
    return '连不上 platform.deepseek.com（网络/代理/防火墙）。可点「复制登录链接」到浏览器里手动完成，或检查代理设置后重试。';
  }
  if (/certificate|CERT_|self.signed|unable to verify/i.test(raw)) {
    return '平台证书校验失败（常见于公司代理或系统时间不准）。请校准系统时间，或换一个网络后重试。';
  }
  return raw;
}

let running = null;

function base64url(buffer) {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function escapeHtml(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resultPage(ok, title, message) {
  const mark = ok ? '✓' : '!';
  const color = ok ? '#5eead4' : '#fca5a5';
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b111b;color:#e8edf5;font:15px/1.65 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif">
<div style="text-align:center;max-width:360px;padding:36px">
<div style="font-size:32px;margin-bottom:14px;color:${color}">${mark}</div>
<p style="margin:0 0 8px;font-weight:600;letter-spacing:.2px">${escapeHtml(title)}</p>
<p style="margin:0;font-size:13px;color:#8fa3bd">${escapeHtml(message)}</p>
</div></body></html>`;
}

async function platformCall(method, body, signal, headers = {}) {
  const response = await fetch(`${PLATFORM_ORIGIN}/auth-api/v0/dsh/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...clientHeaders(process.platform, APP_VERSION, body && body.locale),
      ...headers,
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw new Error(describeHttpError(response.status, raw));
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error('平台返回了无法解析的内容');
  }

  if (payload.code !== 0) throw new Error(`平台拒绝了请求（code ${payload.code}）`);
  const data = payload.data;
  if (!data || data.biz_code !== 0) {
    const biz = data ? data.biz_code : '?';
    throw new Error(`平台返回错误（biz_code ${biz}）`);
  }
  return data.biz_data;
}

function listen() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

/**
 * 走完授权流程，返回 { token, issuer, deviceId }。
 * openExternal 由调用方注入（主进程传 shell.openExternal）。
 */
async function authorize({ deviceId, locale = 'zh_CN', loginSource = 'web', openExternal, onStatus } = {}) {
  if (running) throw new Error('登录已经开始了');

  const notify = typeof onStatus === 'function' ? onStatus : () => {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('等待授权超时，请重试')), LOGIN_TIMEOUT_MS);

  const { verifier, challenge } = createPkce();
  const state = base64url(crypto.randomBytes(16));
  const id = String(deviceId || '').trim() || crypto.randomUUID();
  // 两次平台调用共用同一组身份头；locale 用调用方传进来的界面语言
  const headers = clientHeaders(process.platform, APP_VERSION, locale);

  const { server, port } = await listen();
  running = { controller, server };

  const aborted = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => {
      reject(controller.signal.reason || new Error('已取消'));
    }, { once: true });
  });

  // 回调页要等 token 换完才有资格说「成功」。
  // 旧实现在 resolve(code) 之前就 return 了成功页，exchange 失败时浏览器照样显示
  // 「登录成功」—— 用户看到的就是「说成功了，但根本没连上」。
  let pendingResponse = null;
  let pageClosed = false;
  const closePage = (ok, title, message) => {
    if (pageClosed || !pendingResponse) return;
    pageClosed = true;
    try {
      pendingResponse.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' })
        .end(resultPage(ok, title, message));
    } catch {
      /* 页面已经被用户关掉 */
    }
    pendingResponse = null;
  };

  try {
    const redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`;

    const codeReady = new Promise((resolve, reject) => {
      server.on('request', (request, response) => {
        let url;
        try {
          url = new URL(request.url || '/', `http://127.0.0.1:${port}`);
        } catch {
          response.writeHead(400).end();
          return;
        }

        if (url.pathname !== CALLBACK_PATH) {
          response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
          return;
        }

        if (url.searchParams.get('state') !== state) {
          response.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
            .end(resultPage(false, '授权失败', '请求校验不通过，请回到桌宠重试。'));
          reject(new Error('回调校验失败，请重试'));
          return;
        }

        const code = url.searchParams.get('code');
        if (!code) {
          response.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
            .end(resultPage(false, '授权失败', '没有拿到授权码，请回到桌宠重试。'));
          reject(new Error('没有拿到授权码，请重试'));
          return;
        }

        // 先只把 code 交出去，页面挂着等 exchange 的结果
        pendingResponse = response;
        resolve(code);
      });
    });

    notify({ phase: 'initializing' });

    const init = await platformCall('auth_init', {
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      redirect_uri: redirectUri,
      locale,
      login_source: loginSource,
    }, controller.signal, headers);

    const authorizeUrl = init && init.authorize_url;
    if (!authorizeUrl) throw new Error('平台没有返回授权地址');

    notify({ phase: 'waiting', authorizeUrl, expiresIn: init.expires_in });
    // Windows 上 shell.openExternal 偶尔会被安全软件拦掉。
    // 拦掉了**不要中断登录**：链接已经在上一行推给界面了，
    // 用户可以点「复制登录链接」自己粘到浏览器里继续。
    // 以前这里直接 throw，用户就只剩「填 DSH 地址」一条路（11-21 的 Windows 反馈）。
    if (typeof openExternal === 'function') {
      try {
        await openExternal(authorizeUrl);
      } catch (err) {
        // 完整地址可能很长，日志里留一份（state 打码）
        console.error('[登录] 自动打开浏览器失败：'
          + authorizeUrl.replace(/state=[^&]+/, 'state=***')
          + ' — ' + ((err && err.message) || '系统拒绝'));
        notify({ phase: 'waiting', authorizeUrl, expiresIn: init.expires_in, browserFailed: true });
      }
    }

    const code = await Promise.race([codeReady, aborted]);

    notify({ phase: 'exchanging' });

    const exchanged = await platformCall('auth_exchange', {
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      device_id: id,
      device_model: `${process.platform}-${process.arch}`,
      os_version: `${os.type()} ${os.release()}`,
    }, controller.signal, headers);

    if (!exchanged || !exchanged.token) throw new Error('平台没有返回账号令牌');

    notify({ phase: 'done' });
    closePage(true, '登录成功', '可以关闭这个页面了，桌宠会自动继续。');
    return { token: exchanged.token, issuer: PLATFORM_ORIGIN, deviceId: id };
  } catch (err) {
    // 走到这里说明 token 没换成：页面必须说失败，不能继续挂着「成功」
    closePage(false, '登录没有完成', (err && err.message) || '请回到桌宠重试');
    throw err;
  } finally {
    clearTimeout(timer);
    running = null;
    try {
      server.close();
    } catch {}
  }
}

function cancel() {
  if (!running) return false;
  running.controller.abort(new Error('已取消登录'));
  return true;
}

module.exports = {
  authorize,
  cancel,
  clientHeaders,
  describeHttpError,
  explainLoginError,
  PLATFORM_ORIGIN,
};
