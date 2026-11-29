// =============================================================================
// Prompt Pet · 记忆文件
//
// 只存「她整理过的结论」，不存聊天原文：
//   记忆/对话/YYYY-MM-DD.md   一天的对话摘要（100—200 字，模型压缩）
//   记忆/关于我.md            长期画像（人可改）
//
// 文件是第一手记忆，localStorage 里的 episodes 只是参与召回的索引；
// 两者都不进计划文件，待办坏了不该影响记忆。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const store = require('./plan-store');

const DIGEST_START = '<!-- pet:digest:start -->';
const DIGEST_END = '<!-- pet:digest:end -->';
const DIGEST_MAX = 600;

function memoryDir(root) {
  return path.join(root, '记忆');
}

function digestFile(root, day) {
  return path.join(memoryDir(root), '对话', String(day) + '.md');
}

/** 只取自动块里的正文；没有块就把整篇当正文 */
function extractDigest(text) {
  const raw = String(text || '');
  const s = raw.indexOf(DIGEST_START);
  const e = raw.indexOf(DIGEST_END);
  if (s >= 0 && e > s) return raw.slice(s + DIGEST_START.length, e).trim();
  return raw.trim();
}

function readDigest(day, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const file = digestFile(root, day);
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return { ok: true, day: String(day), exists: false, text: '', file: file };
  }
  return { ok: true, day: String(day), exists: true, text: extractDigest(text), file: file };
}

function writeDigest(day, text, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const file = digestFile(root, day);
  const body = String(text || '').trim().slice(0, DIGEST_MAX);
  const content = '# ' + day + ' 对话摘要\n\n' + DIGEST_START + '\n' + body + '\n' + DIGEST_END + '\n';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    return { ok: false, code: 'io', file: file };
  }
  return { ok: true, day: String(day), text: body, file: file };
}

/** 最近的对话摘要（按日期倒序，供「记忆」页列出） */
function listDigests(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const limit = opts.limit || 30;
  const dir = path.join(memoryDir(root), '对话');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return [];
  }
  return names
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.md$/.test(n))
    .sort()
    .reverse()
    .slice(0, limit)
    .map((n) => ({ day: n.replace(/\.md$/, ''), name: n }));
}

function deleteDigest(day, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    fs.unlinkSync(digestFile(root, day));
  } catch (err) {
    if (err && err.code !== 'ENOENT') return { ok: false, code: 'io' };
  }
  return { ok: true };
}

function clearDigests(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const dir = path.join(memoryDir(root), '对话');
  let removed = 0;
  try {
    fs.readdirSync(dir).forEach((name) => {
      if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) return;
      try {
        fs.unlinkSync(path.join(dir, name));
        removed += 1;
      } catch (err) {
        /* 单个删不掉就跳过 */
      }
    });
  } catch (err) {
    return { ok: true, removed: 0 };
  }
  return { ok: true, removed: removed };
}

function profileFile(root) {
  return path.join(memoryDir(root), '关于我.md');
}

function readProfile(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    return { ok: true, text: fs.readFileSync(profileFile(root), 'utf8').trim().slice(0, 600) };
  } catch (err) {
    return { ok: true, text: '' };
  }
}

function writeProfile(text, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const file = profileFile(root);
  const body = String(text || '').trim().slice(0, 600);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, body ? body + '\n' : '', 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    return { ok: false, code: 'io' };
  }
  return { ok: true, text: body };
}

module.exports = {
  readDigest,
  writeDigest,
  deleteDigest,
  clearDigests,
  listDigests,
  extractDigest,
  digestFile,
  readProfile,
  writeProfile,
  profileFile,
};
