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

const MAIL_START = '<!-- pet:mail:start -->';
const MAIL_END = '<!-- pet:mail:end -->';

function mailFile(root, day) {
  return path.join(memoryDir(root), '邮件', String(day) + '.md');
}

/** 只取邮件块里的行（去掉标记与空行）。 */
function readMailDrafts(day, options) {
  const opts = options || {};
  let raw = '';
  try {
    raw = fs.readFileSync(mailFile(opts.root, day), 'utf8');
  } catch (err) {
    return [];
  }
  const s = raw.indexOf(MAIL_START);
  const e = raw.indexOf(MAIL_END);
  const body = s >= 0 && e > s ? raw.slice(s + MAIL_START.length, e) : '';
  return body
    .split('\n')
    .map((line) => line.replace(/^-\s*/, '').trim())
    .filter(Boolean);
}

/** 把今天新收下的邮件草稿追加进「邮件」文件（去重、上限 20 行）。 */
function appendMailDrafts(day, items, options) {
  const opts = options || {};
  const root = opts.root;
  const file = mailFile(root, day);
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    raw = '';
  }

  const s = raw.indexOf(MAIL_START);
  const e = raw.indexOf(MAIL_END);
  let lines = [];
  if (s >= 0 && e > s) {
    lines = raw
      .slice(s + MAIL_START.length, e)
      .split('\n')
      .map((line) => line.replace(/^-\s*/, '').trim())
      .filter(Boolean);
  }
  const seen = new Set(lines.map((l) => l.toLowerCase()));
  for (const item of items || []) {
    const title = String((item && item.title) || '').trim().slice(0, 80);
    if (!title) continue;
    const from = String((item && item.from) || '').trim().slice(0, 40);
    const line = from ? title + '（' + from + '）' : title;
    if (seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    lines.push(line);
  }
  lines = lines.slice(-20);

  const block = MAIL_START + '\n' + lines.map((l) => '- ' + l).join('\n') + '\n' + MAIL_END;
  const before = s >= 0 && e > s ? raw.slice(0, s).trimEnd() : raw.trimEnd();
  const after = s >= 0 && e > s ? raw.slice(e + MAIL_END.length).replace(/^\n+/, '') : '';
  let text = (before ? before + '\n\n' : '') + block;
  if (after) text += '\n\n' + after;
  text = '# ' + day + ' 的邮件\n\n' + text.replace(/^# .*\n\n/, '') + '\n';

  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, file: file, count: lines.length };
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

/** 上一次「自动」写进 关于我.md 的内容；和文件比，就知道人有没有手改过 */
function autoFile(root) {
  return path.join(memoryDir(root), '.profile-auto');
}

function readProfileAuto(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    return fs.readFileSync(autoFile(root), 'utf8').trim().slice(0, 300);
  } catch (err) {
    return '';
  }
}

function writeProfileAuto(text, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const file = autoFile(root);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, String(text || '').trim().slice(0, 300), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, code: 'io' };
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
  mailFile,
  readMailDrafts,
  appendMailDrafts,
  readProfile,
  readProfileAuto,
  writeProfile,
  writeProfileAuto,
  profileFile,
};
