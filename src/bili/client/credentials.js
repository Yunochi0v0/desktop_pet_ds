'use strict';

// B 站登录凭据：只存主进程可解密的密文，文件权限 0600。
// codec 由 Electron safeStorage 注入；单测用假的加解密器。

const fs = require('node:fs');
const path = require('node:path');

const COOKIE_NAMES = Object.freeze([
  'SESSDATA',
  'bili_jct',
  'DedeUserID',
  'DedeUserID__ckMd5',
  'sid',
]);

function cookieObject(input) {
  if (Array.isArray(input)) {
    const out = {};
    for (const item of input) {
      if (!item || !item.name) continue;
      out[String(item.name)] = String(item.value == null ? '' : item.value);
    }
    return out;
  }
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const [key, value] of Object.entries(src)) {
    if (value == null) continue;
    out[String(key)] = String(value);
  }
  return out;
}

function normalizeCookies(input) {
  const raw = cookieObject(input);
  const out = {};
  for (const name of COOKIE_NAMES) {
    if (raw[name]) out[name] = raw[name];
  }
  return out;
}

function hasLoginCookies(input) {
  const cookies = normalizeCookies(input);
  return Boolean(cookies.SESSDATA && cookies.bili_jct && cookies.DedeUserID);
}

function cookieHeader(input) {
  const cookies = normalizeCookies(input);
  return Object.entries(cookies)
    .map(([key, value]) => `${key}=${value}`)
    .join('; ');
}

function createCredentialStore(options) {
  const opts = options || {};
  const file = opts.file;
  if (!file) throw new Error('credentials-file-required');
  const codec = opts.codec;
  if (!codec || typeof codec.encrypt !== 'function' || typeof codec.decrypt !== 'function') {
    throw new Error('credentials-codec-required');
  }
  const fileSystem = opts.fs || fs;

  function available() {
    try {
      return typeof codec.available === 'function' ? Boolean(codec.available()) : true;
    } catch (err) {
      return false;
    }
  }

  function read() {
    if (!available()) return { ok: false, error: 'encryption-unavailable' };
    let buf;
    try {
      buf = fileSystem.readFileSync(file);
    } catch (err) {
      if (err && err.code === 'ENOENT') return { ok: false, error: 'not-logged-in' };
      return { ok: false, error: 'read-failed' };
    }
    try {
      const text = codec.decrypt(buf);
      const data = JSON.parse(String(text));
      const cookies = normalizeCookies(data.cookies);
      if (!hasLoginCookies(cookies)) return { ok: false, error: 'invalid-credentials' };
      return {
        ok: true,
        cookies,
        account: data.account && typeof data.account === 'object' ? data.account : null,
        savedAt: Number(data.savedAt) || 0,
      };
    } catch (err) {
      return { ok: false, error: 'decrypt-failed' };
    }
  }

  function write(input) {
    if (!available()) return { ok: false, error: 'encryption-unavailable' };
    const src = input || {};
    const cookies = normalizeCookies(src.cookies);
    if (!hasLoginCookies(cookies)) return { ok: false, error: 'invalid-credentials' };
    const data = {
      version: 1,
      cookies,
      account: src.account && typeof src.account === 'object' ? src.account : null,
      savedAt: Date.now(),
    };
    let encrypted;
    try {
      encrypted = codec.encrypt(JSON.stringify(data));
    } catch (err) {
      return { ok: false, error: 'encrypt-failed' };
    }
    const dir = path.dirname(file);
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    try {
      fileSystem.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fileSystem.writeFileSync(tmp, encrypted, { mode: 0o600 });
      fileSystem.renameSync(tmp, file);
      try {
        fileSystem.chmodSync(file, 0o600);
      } catch (err) {
        /* Windows 没有 chmod，忽略 */
      }
      return { ok: true, account: data.account, savedAt: data.savedAt };
    } catch (err) {
      try {
        fileSystem.unlinkSync(tmp);
      } catch (cleanupErr) {
        /* 临时文件可能没建出来 */
      }
      return { ok: false, error: 'write-failed' };
    }
  }

  function clear() {
    try {
      fileSystem.unlinkSync(file);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') return { ok: false, error: 'clear-failed' };
    }
    return { ok: true };
  }

  return { file, read, write, clear, available };
}

module.exports = {
  COOKIE_NAMES,
  cookieObject,
  normalizeCookies,
  hasLoginCookies,
  cookieHeader,
  createCredentialStore,
};
