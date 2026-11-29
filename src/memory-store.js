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

/** 记忆是「她对你」的记忆，按模型隔离：记忆/模型/<slug>/ */
function modelSlug(model) {
  const raw = String(model || '').trim();
  if (!raw) return '';
  const safe = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (safe) return safe;
  return 'model-' + require('node:crypto').createHash('sha1').update(raw).digest('hex').slice(0, 6);
}

function baseDir(root, model) {
  const slug = modelSlug(model);
  if (!slug) return memoryDir(root);
  return path.join(memoryDir(root), '模型', slug);
}

/**
 * 首次按模型隔离时，把旧版放在 记忆/ 根下的「对话」与「关于我」搬进
 * 当前模型的目录。只搬当前模型这一次，搬完根目录就没有它们了。
 */
function ensureModelBase(root, model) {
  const dir = baseDir(root, model);
  if (!modelSlug(model)) return dir;
  fs.mkdirSync(dir, { recursive: true });
  const legacy = memoryDir(root);
  const moves = ['关于我.md', '.profile-auto'];
  for (const name of moves) {
    const from = path.join(legacy, name);
    const to = path.join(dir, name);
    try {
      if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to);
    } catch (err) {
      /* 搬不动就留着，下次再试 */
    }
  }
  const fromDir = path.join(legacy, '对话');
  const toDir = path.join(dir, '对话');
  try {
    if (fs.existsSync(fromDir)) {
      fs.mkdirSync(toDir, { recursive: true });
      for (const name of fs.readdirSync(fromDir)) {
        if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) continue;
        const to = path.join(toDir, name);
        if (fs.existsSync(to)) continue;
        fs.renameSync(path.join(fromDir, name), to);
      }
    }
  } catch (err) {
    /* 个别文件搬不动就跳过 */
  }
  return dir;
}

function digestFile(root, day, model) {
  return path.join(ensureModelBase(root, model), '对话', String(day) + '.md');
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
  const file = digestFile(root, day, opts.model);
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
  const file = digestFile(root, day, opts.model);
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
  const dir = path.join(baseDir(root, opts.model), '对话');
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


/**
 * 每日摘要只留最近 N 天（默认 180）：再往前的结论已经在周报/月报里，
 * 留着只是让上下文和磁盘越来越重。只删按日期命名的摘要，别的文件不碰。
 */
function cleanupDigests(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const keepDays = Number(opts.keepDays) || 180;
  const now = Number(opts.now) || Date.now();
  const cutoff = new Date(now - keepDays * 86400000).toISOString().slice(0, 10);
  const dir = path.join(baseDir(root, opts.model), '对话');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return { ok: true, removed: 0 };
  }
  let removed = 0;
  names.forEach((name) => {
    if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) return;
    if (name.slice(0, 10) >= cutoff) return;
    try {
      fs.unlinkSync(path.join(dir, name));
      removed += 1;
    } catch (err) {
      /* 删不掉就下次再试 */
    }
  });
  return { ok: true, removed: removed };
}

function deleteDigest(day, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    fs.unlinkSync(digestFile(root, day, opts.model));
  } catch (err) {
    if (err && err.code !== 'ENOENT') return { ok: false, code: 'io' };
  }
  return { ok: true };
}

function clearDigests(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const dir = path.join(baseDir(root, opts.model), '对话');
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

function profileFile(root, model) {
  return path.join(ensureModelBase(root, model), '关于我.md');
}

function readProfile(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    return { ok: true, text: fs.readFileSync(profileFile(root, opts.model), 'utf8').trim().slice(0, 600) };
  } catch (err) {
    return { ok: true, text: '' };
  }
}

/** 上一次「自动」写进 关于我.md 的内容；和文件比，就知道人有没有手改过 */
function autoFile(root, model) {
  return path.join(ensureModelBase(root, model), '.profile-auto');
}

function readProfileAuto(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  try {
    return fs.readFileSync(autoFile(root, opts.model), 'utf8').trim().slice(0, 300);
  } catch (err) {
    return '';
  }
}

function writeProfileAuto(text, options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const file = autoFile(root, opts.model);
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
  const file = profileFile(root, opts.model);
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


/** 邮件记录只留最近 N 天（默认 180）；同一天的日记/摘要不在这里。 */
function cleanupMail(options) {
  const opts = options || {};
  const root = opts.root || store.planRoot();
  const keepDays = Number(opts.keepDays) || 180;
  const now = Number(opts.now) || Date.now();
  const cutoff = new Date(now - keepDays * 86400000).toISOString().slice(0, 10);
  const dir = path.join(root, '记忆', '邮件');
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (err) {
    return { ok: true, removed: 0 };
  }
  let removed = 0;
  names.forEach((name) => {
    if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) return;
    if (name.slice(0, 10) >= cutoff) return;
    try {
      fs.unlinkSync(path.join(dir, name));
      removed += 1;
    } catch (err) {
      /* 删不掉就下次再试 */
    }
  });
  return { ok: true, removed: removed };
}

module.exports = {
  readDigest,
  writeDigest,
  deleteDigest,
  clearDigests,
  listDigests,
  cleanupDigests,
  cleanupMail,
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
  baseDir,
  modelSlug,
  ensureModelBase,
};
