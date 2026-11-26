// =============================================================================
// Prompt Pet · 工作区列表
//
// DSH 把用户加过的文件夹记在 ~/.dsh/storages/workspace.json 里：
//
//   { "tables": { "workspaces": { "<id>": { "path": "...", "title": "..." } } } }
//
// 人格只能落在一个目录，把这份列表读出来是为了让人看清「写的是哪一个」，
// 以及机器上还有哪些别的。解析单独放这里，不依赖 electron，方便单测。
//
// 「看板」部分（最后活跃、git、会话数）全部是可失败的可选项：
// 读不到就留空，界面降级显示，绝不因为版本变化把整个列表拖垮。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const GIT_TIMEOUT_MS = 1200;

/**
 * 从已解析的 workspace.json 内容里取出工作区。
 * 结构不认识就返回空数组——窗口宁可少显示，也不要因为版本变化崩掉。
 */
function parseTable(raw) {
  const table = raw && raw.tables && raw.tables.workspaces;
  if (!table || typeof table !== 'object') return [];

  return Object.keys(table)
    .map((id) => {
      const item = table[id];
      if (!item || typeof item !== 'object') return null;
      const p = typeof item.path === 'string' ? item.path.trim() : '';
      if (!p) return null;
      const title = typeof item.title === 'string' && item.title.trim()
        ? item.title.trim()
        : (path.basename(p) || p);
      return { id, path: p, title };
    })
    .filter(Boolean);
}

function readTable(file) {
  try {
    return parseTable(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return [];
  }
}

/**
 * 读取工作区并标注目录是否还在。按标题排序，列表稳定。
 */
function list(file) {
  return readTable(file)
    .map((w) => ({ ...w, exists: fs.existsSync(w.path) }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

// -----------------------------------------------------------------------------
// DSH 会话目录
//
// ~/.dsh/sessions 下每个工作区一个目录，名字是路径的转义：
//   /Users/me/Desktop/桌宠  →  --Users-me-Desktop-~684C~5BA0--
// 非 [A-Za-z0-9._-] 的字符按 UTF-16 码位写成 ~HEX（4 位大写）：
// 桌宠 → ~684C~5BA0
// 这是 DSH 内部格式，变了就返回 null，界面只少一个数字。
// -----------------------------------------------------------------------------
function encodeSegment(segment) {
  let out = '';
  for (const ch of segment) {
    if (/[A-Za-z0-9._-]/.test(ch)) {
      out += ch;
    } else {
      // 实测格式是「~ + 4 位大写 HEX」，没有结尾的 ~：桌宠 → ~684C~5BA0
      out += `~${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return out;
}

function sessionKey(dir) {
  // 只做字符串归一化，**不要** path.resolve：
  //   resolve 是平台相关的，Windows 上会把 /Users/... 变成 C:\Users\...
  //   同一个工作区在两台机器上就会算出两个不同的 key，会话数永远读成 0。
  const abs = String(dir).replace(/\\/g, '/').replace(/\/+$/, '') || '/';
  const body = abs.replace(/^\/+/, '').split('/').map(encodeSegment).join('-');
  return `--${body}--`;
}

function countSessions(sessionRoot, dir) {
  try {
    const at = path.join(sessionRoot, sessionKey(dir));
    return fs.readdirSync(at).filter((n) => n.startsWith('session-')).length;
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// git
// -----------------------------------------------------------------------------
function readGit(dir) {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', dir, 'log', '-1', '--format=%ct%n%s'],
      { timeout: GIT_TIMEOUT_MS, windowsHide: true },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const [ts, subject] = String(stdout || '').split('\n');
        const at = Number(ts);
        resolve({
          at: Number.isFinite(at) ? at * 1000 : 0,
          subject: String(subject || '').trim().slice(0, 120),
        });
      }
    );
  });
}

/**
 * 给看板补信息。永不抛错：
 *   { mtime, isRepo, lastCommitAt, lastCommitSubject, sessions }
 */
async function inspect(dir, { sessionRoot } = {}) {
  const out = {
    mtime: 0,
    isRepo: false,
    lastCommitAt: 0,
    lastCommitSubject: '',
    sessions: sessionRoot ? countSessions(sessionRoot, dir) : null,
  };

  try {
    const st = fs.statSync(dir);
    if (st.isDirectory()) out.mtime = st.mtimeMs;
    else return out;
  } catch {
    return out;
  }

  out.isRepo = fs.existsSync(path.join(dir, '.git'));
  if (!out.isRepo) return out;

  const commit = await readGit(dir);
  if (commit) {
    out.lastCommitAt = commit.at;
    out.lastCommitSubject = commit.subject;
  }
  return out;
}

/**
 * 把一个文件夹登记成 DSH 工作区（= DSH 侧栏的「添加工作区」）。
 *
 * 直接改 ~/.dsh/storages/workspace.json：DSH 侧栏和工作台会话列表都读这一份，
 * 写进去之后工作台立刻能看到新分组；DSH 侧栏要它自己重读才会出现。
 * 已登记过的路径不重复添加，直接返回原来的 id。
 *
 * 返回：{ ok:true, id, title, existed } 或 { ok:false, message }。
 */
function add(file, dir, options = {}) {
  const raw = String(dir || '').trim();
  if (!raw) return { ok: false, message: '没有选择文件夹' };
  let st = null;
  try {
    st = fs.statSync(raw);
  } catch {
    return { ok: false, message: '这个文件夹不存在或没有权限' };
  }
  if (!st.isDirectory()) return { ok: false, message: '选中的不是文件夹' };

  const target = path.resolve(raw);
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    data = null;
  }
  if (!data || typeof data !== 'object') {
    data = {
      unit: { name: 'workspace', version: 2 },
      global: { initialized: true, workspaceIds: [], archivedSessionIds: [] },
      tables: { workspaces: {} },
    };
  }
  if (!data.tables || typeof data.tables !== 'object') data.tables = {};
  if (!data.tables.workspaces || typeof data.tables.workspaces !== 'object') {
    data.tables.workspaces = {};
  }
  if (!data.global || typeof data.global !== 'object') data.global = {};
  if (!Array.isArray(data.global.workspaceIds)) data.global.workspaceIds = [];
  if (!Array.isArray(data.global.archivedSessionIds)) data.global.archivedSessionIds = [];

  const table = data.tables.workspaces;
  for (const [id, item] of Object.entries(table)) {
    if (item && typeof item.path === 'string' && path.resolve(item.path) === target) {
      return { ok: true, id, title: item.title || path.basename(target), existed: true };
    }
  }

  const id = options.id || require('node:crypto').randomUUID();
  const title = path.basename(target) || target;
  table[id] = {
    path: target,
    title,
    sessionIds: [],
    createdAt: new Date().toISOString(),
  };
  if (!data.global.workspaceIds.includes(id)) data.global.workspaceIds.push(id);

  // 先写临时文件再 rename：中途崩了也不会留下半截 JSON
  const tmp = file + '.tmp';
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* 清不掉临时文件也不影响主流程 */
    }
    return { ok: false, message: '写入失败：' + (err && err.message) };
  }
  return { ok: true, id, title, existed: false };
}

module.exports = {
  parseTable,
  add,
  readTable,
  list,
  encodeSegment,
  sessionKey,
  countSessions,
  inspect,
};
