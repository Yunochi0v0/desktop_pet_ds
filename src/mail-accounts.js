// 多邮箱账号的纯逻辑：账号 id、mail.json 迁移、增删、多账号结果合并。
// 不碰磁盘、不碰 Electron —— 主进程负责读写，测试直接调这里。
'use strict';

const crypto = require('crypto');
const mailService = require('./mail-service');

// 最多连 5 个：再多的话一次「收邮件」要串行开 5 条 IMAP，等太久也容易撞限流。
const MAX_ACCOUNTS = 5;

// 老版单账号的凭据键正好是 mail:qq，迁移后账号 id 继续叫 qq，这样不用搬密文。
const LEGACY_SECRET_KEY = 'mail:qq';
const LEGACY_ACCOUNT_ID = 'qq';

function clampDays(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 7;
  return Math.max(1, Math.min(30, Math.round(n)));
}

function secretKeyFor(id) {
  return 'mail:' + String(id || '');
}

/** 同地址重复连接时稳定落到同一个 id；地址大小写不敏感。 */
function idFor(provider, user) {
  const seed = String(provider || 'qq').toLowerCase() + '|' + String(user || '').trim().toLowerCase();
  return 'm' + crypto.createHash('sha1').update(seed).digest('hex').slice(0, 10);
}

function parseCredential(raw) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || !parsed.user || !parsed.pass) return null;
    return {
      user: String(parsed.user),
      pass: String(parsed.pass),
      provider: mailService.PROVIDERS[parsed.provider] ? parsed.provider : 'qq',
      host: String(parsed.host || ''),
    };
  } catch (err) {
    return null;
  }
}

function normalizeAccount(account, fallbackDays) {
  if (!account || !account.id) return null;
  return {
    id: String(account.id),
    user: String(account.user || '').trim(),
    provider: mailService.PROVIDERS[account.provider] ? account.provider : 'qq',
    host: String(account.host || ''),
    days: clampDays(account.days == null ? fallbackDays : account.days),
    connectedAt: Number(account.connectedAt) || 0,
    lastSyncAt: Number(account.lastSyncAt) || 0,
    lastCount: Number(account.lastCount) || 0,
    lastError: String(account.lastError || ''),
  };
}

/**
 * 把 mail.json 规整成 v2：
 *   { version:2, days, accounts:[{id,user,provider,host,days,connectedAt,lastSyncAt,lastCount,lastError}] }
 * 老版只有 { days, connectedAt, lastSyncAt, lastCount }，凭据在 secret.bin 的 mail:qq；
 * 这里把它迁成 accounts[0]，id 仍叫 qq，凭据键不用动。
 */
function migrateMeta(meta, secrets) {
  const src = meta && typeof meta === 'object' ? meta : {};
  const fallbackDays = clampDays(src.days);
  let accounts;
  if (Array.isArray(src.accounts)) {
    accounts = src.accounts.map((a) => normalizeAccount(a, fallbackDays)).filter(Boolean);
  } else {
    accounts = [];
    const legacy = parseCredential((secrets || {})[LEGACY_SECRET_KEY]);
    if (legacy) {
      accounts.push(normalizeAccount({
        id: LEGACY_ACCOUNT_ID,
        user: legacy.user,
        provider: legacy.provider,
        host: legacy.host,
        days: fallbackDays,
        connectedAt: src.connectedAt,
        lastSyncAt: src.lastSyncAt,
        lastCount: src.lastCount,
      }, fallbackDays));
    }
  }
  return { version: 2, days: fallbackDays, accounts: accounts };
}

/** 账号 + 各自凭据 → 能直接交给 mail-service 的配置；凭据丢了的账号跳过（不当成已连接）。 */
function connectedAccounts(meta, secrets) {
  const out = [];
  for (const account of (meta && meta.accounts) || []) {
    const cred = parseCredential((secrets || {})[secretKeyFor(account.id)]);
    if (!cred) continue;
    out.push(Object.assign({}, account, {
      user: cred.user,
      pass: cred.pass,
      provider: cred.provider,
      host: cred.host || account.host,
      days: clampDays(account.days),
    }));
  }
  return out;
}

/**
 * 新增或更新一个账号。同一个地址（账号 id 或地址+服务商相同）就复用旧 id，
 * 这样老账号 qq 不会因为重新连接变成第二条。超过上限返回 code:'limit'。
 */
function upsertAccount(meta, input) {
  const src = meta && typeof meta === 'object' ? meta : {};
  const accounts = Array.isArray(src.accounts) ? src.accounts.slice() : [];
  const fallbackDays = clampDays(src.days);
  // 新账号可以不给 id，用「服务商 + 地址」算一个稳定的；老版迁移来的 qq 账号会走下面的同地址分支保住旧 id。
  const withId = Object.assign({}, input, { id: (input && input.id) || idFor(input && input.provider, input && input.user) });
  const candidate = normalizeAccount(withId, fallbackDays);
  if (!candidate || !candidate.user) return { ok: false, code: 'address', meta: src };
  const lower = candidate.user.toLowerCase();
  const sameAddress = accounts.find((a) => String(a.user || '').toLowerCase() === lower && a.provider === candidate.provider);
  const index = accounts.findIndex((a) => a.id === candidate.id || (sameAddress && a.id === sameAddress.id));
  if (index >= 0) {
    const prev = accounts[index];
    candidate.id = prev.id;
    candidate.connectedAt = prev.connectedAt || candidate.connectedAt || Date.now();
    candidate.lastSyncAt = prev.lastSyncAt || 0;
    candidate.lastCount = prev.lastCount || 0;
    accounts[index] = candidate;
  } else {
    if (accounts.length >= MAX_ACCOUNTS) return { ok: false, code: 'limit', meta: src };
    if (!candidate.connectedAt) candidate.connectedAt = Date.now();
    accounts.push(candidate);
  }
  return {
    ok: true,
    account: candidate,
    meta: Object.assign({}, src, { version: 2, days: fallbackDays, accounts: accounts }),
  };
}

/** 删除一个账号；返回剩下的 meta 与是否真删掉了。 */
function removeAccount(meta, id) {
  const src = meta && typeof meta === 'object' ? meta : {};
  const accounts = Array.isArray(src.accounts) ? src.accounts : [];
  const rest = accounts.filter((a) => a.id !== id);
  return {
    removed: rest.length !== accounts.length,
    meta: Object.assign({}, src, { version: 2, days: clampDays(src.days), accounts: rest }),
  };
}

/** 状态页要的公开字段：不把授权码带出去。 */
function publicView(account) {
  const masked = mailService.maskAddress(account.user);
  return {
    id: account.id,
    addressMasked: masked,
    provider: account.provider,
    providerLabel: mailService.providerLabel(account.provider),
    host: account.host || '',
    days: clampDays(account.days),
    connectedAt: Number(account.connectedAt) || 0,
    lastSyncAt: Number(account.lastSyncAt) || 0,
    lastCount: Number(account.lastCount) || 0,
    lastError: String(account.lastError || ''),
  };
}

/**
 * 把多个账号的抓取结果合在一起：每条邮件带上来源账号（掩码地址），按时间倒序，限总数。
 * results: [{ account:{id,user}, ok, messages }]
 */
function mergeFetched(results, cap) {
  const out = [];
  for (const result of results || []) {
    if (!result || !result.ok || !Array.isArray(result.messages)) continue;
    const accountId = result.account && result.account.id ? String(result.account.id) : '';
    const accountLabel = result.account ? mailService.maskAddress(result.account.user) : '';
    for (const message of result.messages) {
      if (!message) continue;
      out.push(Object.assign({}, message, { accountId: accountId, accountLabel: accountLabel }));
    }
  }
  out.sort((a, b) => {
    const ta = Date.parse(a.date) || 0;
    const tb = Date.parse(b.date) || 0;
    return tb - ta;
  });
  return out.slice(0, Math.max(1, Number(cap) || 30));
}

module.exports = {
  MAX_ACCOUNTS,
  LEGACY_SECRET_KEY,
  LEGACY_ACCOUNT_ID,
  clampDays,
  secretKeyFor,
  idFor,
  parseCredential,
  migrateMeta,
  connectedAccounts,
  upsertAccount,
  removeAccount,
  publicView,
  mergeFetched,
};
