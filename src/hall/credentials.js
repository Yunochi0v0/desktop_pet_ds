// =============================================================================
// DSH 凭证读写
//
// DSH 把凭证放在 $DSH_HOME/.credentials.yaml（默认 ~/.dsh/.credentials.yaml）：
//   refs:
//     DEEPSEEK_API_KEY: sk-...
//   records:
//     deepseek-account-platform/default:
//       kind: grant
//       ...
//
// 这里只做行级最小改动：备份原文件，然后只替换/插入 DEEPSEEK_API_KEY，
// 不重新序列化整个 YAML，避免破坏账号登录的 grant 记录。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ACCOUNT_KEY = 'deepseek-account-platform/default';
const DEVICE_KEY = 'deepseek-account-platform/device';
const DEFAULT_ISSUER = 'https://platform.deepseek.com';

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function hasApiKey(raw) {
  return /^\s*DEEPSEEK_API_KEY:[ \t]*\S+/m.test(raw);
}

function hasAccountGrant(raw) {
  return /^\s*deepseek-account-platform\/default:/m.test(raw);
}

/** 有 API Key 或账号登录凭证，都算可用 */
function hasUsableCredentials(file) {
  const raw = readText(file);
  return hasApiKey(raw) || hasAccountGrant(raw);
}

function backup(file) {
  const dir = path.dirname(file);
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(backupDir, `credentials-${stamp}.yaml`);
  fs.copyFileSync(file, target);
  try {
    fs.chmodSync(target, 0o600);
  } catch {}
  return target;
}

/**
 * 把 API Key 写入凭证文件，返回 { raw, backupPath }
 * 格式不对会抛错，调用方负责提示用户。
 */
function writeApiKey(file, key) {
  const clean = String(key || '').trim();
  if (!/^sk-[A-Za-z0-9_-]{16,}$/.test(clean)) {
    throw new Error('API Key 格式不对，应该以 sk- 开头');
  }

  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let raw = readText(file);
  let backupPath = '';

  if (raw.trim()) {
    backupPath = backup(file);
  }

  if (!raw.trim()) {
    raw = 'version: 1\nrecords:\nrefs:\n  DEEPSEEK_API_KEY: ' + clean + '\n';
  } else if (/^\s*DEEPSEEK_API_KEY:/m.test(raw)) {
    raw = raw.replace(
      /^(\s*)DEEPSEEK_API_KEY:.*$/m,
      (_m, indent) => indent + 'DEEPSEEK_API_KEY: ' + clean,
    );
  } else if (/^refs:[ \t]*$/m.test(raw)) {
    raw = raw.replace(/^refs:[ \t]*$/m, 'refs:\n  DEEPSEEK_API_KEY: ' + clean);
  } else {
    raw = raw.replace(/\s*$/, '\nrefs:\n  DEEPSEEK_API_KEY: ' + clean + '\n');
  }

  fs.writeFileSync(file, raw, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}

  return { raw, backupPath };
}

// -----------------------------------------------------------------------------
// 账号登录（grant）
//
// records 是嵌套结构，不能像 refs 那样整行替换。这里按块删改：
// 找到 `  deepseek-account-platform/default:` 到下一个同级键之间的所有行，
// 整块替换掉。device 记录中的 id 会保留，它代表这台机器的登录设备身份。
// -----------------------------------------------------------------------------

function indentOf(line) {
  const matched = /^ */.exec(line);
  return matched ? matched[0].length : 0;
}

/** 定位 `indent` 缩进的 `key:` 块，返回 [start, end) */
function blockRange(lines, indent, key) {
  const head = ' '.repeat(indent) + key + ':';
  const start = lines.indexOf(head);
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length) {
    const line = lines[end];
    if (!line.trim()) {
      end += 1;
      continue;
    }
    if (indentOf(line) <= indent) break;
    end += 1;
  }
  return [start, end];
}

/** 定位顶层 `name:` 段，返回 [start, end) */
function sectionRange(lines, name) {
  const start = lines.indexOf(name + ':');
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length) {
    const line = lines[end];
    if (!line.trim()) {
      end += 1;
      continue;
    }
    if (indentOf(line) === 0) break;
    end += 1;
  }
  return [start, end];
}

function readDeviceId(raw) {
  const lines = String(raw || '').split('\n');
  const range = blockRange(lines, 2, DEVICE_KEY);
  if (!range) return '';
  for (let i = range[0]; i < range[1]; i += 1) {
    const matched = /^\s*id:\s*(\S+)\s*$/.exec(lines[i]);
    if (matched) return matched[1];
  }
  return '';
}

/**
 * 写入账号授权记录（grant）。
 * 已存在的 device id 会沿用；有旧文件时先备份。
 */
function writeAccountGrant(file, { token, issuer = DEFAULT_ISSUER, deviceId } = {}) {
  const clean = String(token || '').trim();
  if (!/^[\x21-\x7e]{8,}$/.test(clean)) throw new Error('账号令牌无效');
  const iss = String(issuer || DEFAULT_ISSUER).trim();
  if (!/^https?:\/\/[^\s]+$/.test(iss)) throw new Error('issuer 无效');

  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const before = readText(file);
  const backupPath = before.trim() ? backup(file) : '';

  const lines = before.trim()
    ? before.replace(/\s+$/, '').split('\n')
    : ['version: 1', 'records:', 'refs:'];

  const id = String(deviceId || '').trim() || readDeviceId(before) || crypto.randomUUID();

  // 先清掉旧的 account / device 块，避免重复键
  for (const key of [ACCOUNT_KEY, DEVICE_KEY]) {
    let range = blockRange(lines, 2, key);
    while (range) {
      lines.splice(range[0], range[1] - range[0]);
      range = blockRange(lines, 2, key);
    }
  }

  let section = sectionRange(lines, 'records');
  if (!section) {
    const refsAt = lines.indexOf('refs:');
    const at = refsAt >= 0 ? refsAt : lines.length;
    lines.splice(at, 0, 'records:');
    section = [at, at + 1];
  }

  const block = [
    '  ' + DEVICE_KEY + ':',
    '    kind: grant',
    '    payload:',
    '      id: ' + id,
    '  ' + ACCOUNT_KEY + ':',
    '    kind: grant',
    '    payload:',
    '      version: 1',
    '      token: ' + clean,
    '      issuer: ' + iss,
  ];

  // 插到 records 段末尾，去掉尾部空行
  let at = section[1];
  while (at > section[0] + 1 && !lines[at - 1].trim()) at -= 1;
  lines.splice(at, 0, ...block);

  const out = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '') + '\n';
  fs.writeFileSync(file, out, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}

  return { raw: out, backupPath, deviceId: id };
}

// -----------------------------------------------------------------------------
// 删除闲置的 API Key
//
// 账号登录（grant）存在时，DSH 会优先用 grant，refs 里的 API Key 不再被调用。
// 此时它只是本机上一份多余的明文凭证，应该让用户有机会删掉。
// -----------------------------------------------------------------------------

function removeApiKey(file) {
  const before = readText(file);
  if (!before.trim()) return { removed: false, backupPath: '' };

  const lines = before.split('\n');
  const at = lines.findIndex((line) => /^\s*DEEPSEEK_API_KEY[ \t]*:/.test(line));
  if (at < 0) return { removed: false, backupPath: '' };

  const backupPath = backup(file);
  lines.splice(at, 1);

  const out = lines.join('\n').replace(/\s*$/, '') + '\n';
  fs.writeFileSync(file, out, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}

  return { removed: true, backupPath };
}

// -----------------------------------------------------------------------------
// 退出账号
//
// 只删 account grant，保留 device id（下次登录复用同一台设备身份）
// 和 refs 里的 API Key —— 用户手动填的 key 不是账号登录的一部分。
// -----------------------------------------------------------------------------

function removeAccountGrant(file) {
  const before = readText(file);
  if (!before.trim()) return { removed: false, backupPath: '' };

  const lines = before.split('\n');
  const range = blockRange(lines, 2, ACCOUNT_KEY);
  if (!range) return { removed: false, backupPath: '' };

  const backupPath = backup(file);
  lines.splice(range[0], range[1] - range[0]);

  const out = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '') + '\n';
  fs.writeFileSync(file, out, { mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {}

  return { removed: true, backupPath };
}

module.exports = {
  readText,
  hasApiKey,
  hasAccountGrant,
  hasUsableCredentials,
  writeApiKey,
  readDeviceId,
  writeAccountGrant,
  removeApiKey,
  removeAccountGrant,
};
