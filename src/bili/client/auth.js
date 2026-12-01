'use strict';

// 登录/账号：Cookie 的收、验、存、清。窗口由主进程负责，这里只做逻辑。

const { normalizeCookies, hasLoginCookies } = require('./credentials');

const LOGIN_URL = 'https://passport.bilibili.com/login';
const NAV_URL = 'https://api.bilibili.com/x/web-interface/nav';

function extractLoginCookies(input) {
  const list = Array.isArray(input) ? input : [];
  const out = {};
  for (const item of list) {
    if (!item || !item.name) continue;
    if (!/bilibili\.com$/i.test(String(item.domain || ''))) continue;
    out[String(item.name)] = String(item.value == null ? '' : item.value);
  }
  return normalizeCookies(out);
}

function accountFromNav(data) {
  const src = data && typeof data === 'object' ? data : {};
  return {
    mid: String(src.mid || ''),
    name: String(src.uname || ''),
    avatar: String(src.face || ''),
    level: Number(src.level) || 0,
  };
}

function createAuthClient(options) {
  const opts = options || {};
  const http = opts.http;
  const store = opts.store;
  if (!http) throw new Error('http-required');
  if (!store) throw new Error('credential-store-required');

  function status() {
    const saved = store.read();
    if (!saved.ok) {
      return { loggedIn: false, error: saved.error, account: null };
    }
    return {
      loggedIn: true,
      error: '',
      account: saved.account || null,
      savedAt: saved.savedAt || 0,
    };
  }

  async function refreshAccount() {
    const saved = store.read();
    if (!saved.ok) return { ok: false, error: saved.error };
    try {
      const data = await http.nav();
      if (!data || data.isLogin !== true) {
        return { ok: false, error: 'not-logged-in' };
      }
      const account = accountFromNav(data);
      store.write({ cookies: saved.cookies, account });
      return { ok: true, account, wbi: data.wbi_img || null };
    } catch (err) {
      if (err && err.name === 'BiliAuthError') {
        return { ok: false, error: 'login-expired' };
      }
      return { ok: false, error: err && err.message ? err.message : 'nav-failed' };
    }
  }

  async function login(cookies) {
    const normalized = normalizeCookies(cookies);
    if (!hasLoginCookies(normalized)) return { ok: false, error: 'missing-cookies' };
    const written = store.write({ cookies: normalized, account: null });
    if (!written.ok) return written;
    const checked = await refreshAccount();
    if (!checked.ok) {
      store.clear();
      return { ok: false, error: checked.error || 'login-check-failed' };
    }
    return { ok: true, account: checked.account };
  }

  function logout() {
    const cleared = store.clear();
    return { ok: cleared.ok !== false };
  }

  return { status, refreshAccount, login, logout, extractLoginCookies, accountFromNav };
}

module.exports = {
  LOGIN_URL,
  NAV_URL,
  extractLoginCookies,
  accountFromNav,
  createAuthClient,
};
