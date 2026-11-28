// =============================================================================
// Prompt Pet · DSH 会话仓（主进程）
//
// 之前的做法是抓 DSH 页面 DOM，只能拿到「当前打开的那 40 条」，
// 而且是 innerText —— 表格退化成逐行文字、公式变成一列碎片。
//
// 这一层直接读 DSH 自己的会话日志：
//   ~/.dsh/sessions/<cwd 编码>/<session-id>/session.v4.jsonl.zstd
// 用 zlib 的 zstd 解压（Electron 的 Node 24 自带），得到完整事件流，
// 于是 AI 的原始 markdown、思考、工具调用、图片附件都能原样还原。
//
// 约束：
//   · 只读 ~/.dsh；除归档/删除外不写（那两个走 workspace.json，先备份）；
//   · 大文件解析一次约 100—300ms，按 mtime 缓存最近几个会话；
//   · 不引第三方依赖，zstd 走 node:zlib。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const zstdDecompress = promisify(zlib.zstdDecompress);

const DETAIL_CACHE_MAX = 4;
const TEXT_LIMIT = 240000;
const TOOL_LIMIT = 6000;
const SESSION_MARK = 'session.v4.jsonl.zstd';

const cache = new Map();

function dshHome() {
  return process.env.DSH_HOME ? path.resolve(process.env.DSH_HOME) : path.join(os.homedir(), '.dsh');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// 工作区注册表：路径 → 标题，以及归档/置顶集合。
function readRegistry() {
  const file = path.join(dshHome(), 'storages', 'workspace.json');
  const doc = readJson(file) || {};
  const global = doc.global || {};
  const table = (doc.tables && doc.tables.workspaces) || {};
  const byPath = new Map();
  const workspaces = [];
  for (const [id, w] of Object.entries(table)) {
    if (!w || !w.path) continue;
    let title = String(w.title || '').trim();
    if (!title || title === 'default-workspace') title = '默认工作区';
    const rec = { id, title, path: w.path, sessions: Array.isArray(w.sessionIds) ? w.sessionIds : [] };
    workspaces.push(rec);
    byPath.set(path.resolve(w.path), rec);
  }
  return {
    file,
    doc,
    workspaces,
    defaultId: global.defaultWorkspaceId || '',
    archived: new Set(global.archivedSessionIds || []),
    pinned: new Set(global.pinnedSessionIds || []),
    byPath,
  };
}

// projcache 里每个会话一份小 JSON，带标题、目录、token 统计 —— 列表用它，不必解压日志。
function readCacheRecords() {
  const dir = path.join(dshHome(), 'storages', 'session_projcache', 'sessions');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const file = path.join(dir, name);
    const doc = readJson(file);
    if (!doc || !doc.record) continue;
    // 空会话没有 identity.createdAt，用文件时间判断「刚建的」
    let mtime = 0;
    try {
      mtime = fs.statSync(file).mtimeMs;
    } catch {
      mtime = 0;
    }
    out.push({ id: name.replace(/\.json$/, ''), record: doc.record, mtime });
  }
  return out;
}

function statsOf(record) {
  const rows = (record && record.rows) || {};
  const val = (k) => (rows[k] ? rows[k].val : null);
  const totals = (val('tokenUsage') || {}).totals || {};
  const ctx = val('contextPressure') || {};
  const activity = val('workingActivity') || {};
  const boundary = val('turnBoundary') || {};
  const model = (val('modelSelection') || {}).pending || {};
  const input = Number(totals.uncachedInputTokens) || 0;
  const output = Number(totals.outputTokens) || 0;
  const cacheRead = Number(totals.cacheReadTokens) || 0;
  const cacheWrite = Number(totals.cacheWriteTokens) || 0;
  const cachedPool = input + cacheRead;
  return {
    turns: Number(boundary.lastTurn) || 0,
    tools: Number(activity.toolCount) || 0,
    tokPerSec: Number(activity.tokBuf) > 0 && activity.tokWindowStart
      ? Math.round((Number(activity.tokBuf) * 1000) / Math.max(1000, Date.now() - activity.tokWindowStart))
      : 0,
    tokens: {
      input,
      output,
      cacheRead,
      cacheWrite,
      total: input + output + cacheRead + cacheWrite,
    },
    cacheHit: cachedPool > 0 ? Math.round((cacheRead / cachedPool) * 100) : 0,
    context: {
      used: Number(ctx.surfaceTokens) || 0,
      window: Number(ctx.contextWindow) || 0,
    },
    model: model.model || activity.model || '',
    provider: model.provider || '',
    phase: activity.phase || 'idle',
  };
}

function listSessions() {
  const reg = readRegistry();
  const out = [];
  for (const { id, record, mtime } of readCacheRecords()) {
    const rows = record.rows || {};
    const val = (k) => (rows[k] ? rows[k].val : null);
    const meta = val('sessionListMetadata') || {};
    // 从没问过话的空会话不进列表，否则几十条占位会淹掉真会话。
    // 刚点「+」建出来的那条由渲染层按 active 补一行，不在这里放宽（DSH 启动会重写 mtime）。
    if (meta.blank) continue;
    // 子智能体（Lead 派出去的 Coder / Tester）也会写进 projcache，但它们不是用户开的会话。
    // DSH 给主会话的 id 是 `session-<uuid>`，子会话直接是裸 uuid —— 按这个前缀过滤。
    if (!String(id).startsWith('session-')) continue;

    const cwd = val('workingDirectory') || (record.identity && record.identity.cwd) || '';
    const ws = cwd ? reg.byPath.get(path.resolve(cwd)) : null;
    // 只列 DSH 工作区注册表里有的目录：不在表里的目录在侧边栏里没有入口
    if (!ws) continue;

    out.push({
      id,
      title: String(val('title') || '').trim() || '未命名会话',
      cwd,
      at: Number(meta.lastPromptAt) || Number(record.identity && record.identity.createdAt) || 0,
      createdAt: Number(record.identity && record.identity.createdAt) || 0,
      workspaceId: ws.id,
      workspaceTitle: ws.title,
      archived: reg.archived.has(id),
      pinned: reg.pinned.has(id),
      stats: statsOf(record),
    });
  }
  out.sort((a, b) => (b.at || 0) - (a.at || 0));
  return { ok: true, sessions: out.slice(0, 400), workspaces: reg.workspaces.map((w) => ({ id: w.id, title: w.title })) };
}

// session-id → 日志目录。DSH 把 cwd 编码进上级目录名，逐个目录找一个就够。
function sessionFile(id) {
  const root = path.join(dshHome(), 'sessions');
  let dirs = [];
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return null;
  }
  for (const dir of dirs) {
    const file = path.join(root, dir, id, SESSION_MARK);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

function clip(text, limit) {
  const s = String(text || '');
  if (s.length <= limit) return { text: s, clipped: false };
  return { text: s.slice(0, limit), clipped: true };
}

// DSH 会把自己的运行时上下文塞成 user/message：AGENTS.md 的 system-reminder、
// 以及每轮的「Time sampled while preparing turn …」。这些在 DSH 自己的界面里不显示。
const isReminder = (text) =>
  /^\s*<system-reminder>/.test(text) ||
  /^Time sampled while preparing turn \d+, step \d+:/.test(text) ||
  /^Browser time zone for this request:/.test(text);

function toolArgSummary(name, raw) {
  let args = raw;
  if (typeof raw === 'string') {
    try {
      args = JSON.parse(raw);
    } catch {
      args = { raw };
    }
  }
  if (!args || typeof args !== 'object') return '';
  const nice = args.description || args.file_path || args.path || args.command || args.query || '';
  const s = String(nice || '').replace(/\s+/g, ' ').trim();
  return s.length > 160 ? s.slice(0, 160) + '…' : s;
}

// 把事件流折叠成「对话块」：
//   user     —— 用户这一问（含图片）
//   text     —— AI 的回答正文（原始 markdown，交给渲染层排版）
//   thought  —— AI 的思考
//   tool     —— 工具调用 + 结果
function parseEvents(lines) {
  const messages = [];
  const calls = new Map();
  let title = '';
  let turns = 0;
  let steps = 0;
  let toolCalls = 0;

  for (const line of lines) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    const data = ev.data || {};

    if (ev.type === 'session/title') {
      if (data.title) title = String(data.title);
      continue;
    }
    if (ev.type === 'turn/start') {
      turns += 1;
      continue;
    }
    if (ev.type === 'step/start') {
      steps += 1;
      continue;
    }

    if (ev.type === 'user/message') {
      const content = Array.isArray(data.content) ? data.content : [];
      const texts = [];
      const images = [];
      for (const part of content) {
        if (part && part.type === 'text' && part.text) {
          if (isReminder(part.text)) continue;
          texts.push(String(part.text));
        } else if (part && part.type === 'image' && part.attachment) {
          images.push({
            id: String(part.attachment.attachmentId || '').replace(/^sha256:/, ''),
            mediaType: part.attachment.mediaType || '',
            name: part.attachment.name || '',
            width: part.attachment.width || 0,
            height: part.attachment.height || 0,
          });
        }
      }
      const text = texts.join('\n\n').trim();
      if (!text && !images.length) continue;
      messages.push({
        kind: 'user',
        text: clip(text, TEXT_LIMIT).text,
        images,
        at: Number(ev.time) || 0,
      });
      continue;
    }

    if (ev.type === 'assistant/message') {
      const content = (data.message && data.message.content) || [];
      for (const part of content) {
        if (!part) continue;
        if (part.type === 'reasoning' && part.text) {
          messages.push({ kind: 'thought', text: clip(part.text, TEXT_LIMIT).text, at: Number(ev.time) || 0 });
        } else if (part.type === 'tool-call') {
          toolCalls += 1;
          const id = String(part.id || '');
          calls.set(id, {
            kind: 'tool',
            id,
            name: String(part.name || 'tool'),
            summary: toolArgSummary(part.name, part.arguments),
            args: clip(typeof part.arguments === 'string' ? part.arguments : JSON.stringify(part.arguments, null, 2), TOOL_LIMIT),
            result: null,
            at: Number(ev.time) || 0,
          });
          messages.push(calls.get(id));
        } else if (part.type === 'text' && part.text) {
          messages.push({ kind: 'text', text: clip(part.text, TEXT_LIMIT).text, at: Number(ev.time) || 0 });
        }
      }
      continue;
    }

    if (ev.type === 'tool/result') {
      const msg = data.message || {};
      const id = String(data.toolCallId || msg.toolCallId || '');
      const call = calls.get(id);
      if (!call) continue;
      const parts = Array.isArray(msg.content) ? msg.content : [];
      const texts = parts.filter((p) => p && p.type === 'text' && p.text).map((p) => p.text);
      const images = parts.filter((p) => p && p.type === 'image').length;
      const body = texts.join('\n').trim();
      call.result = {
        text: clip(body, TOOL_LIMIT).text,
        clipped: body.length > TOOL_LIMIT,
        images,
        failed: Boolean(data.isError || msg.isError),
      };
      continue;
    }
  }

  return { title, messages, counters: { turns, steps, toolCalls } };
}

async function readDetail(id) {
  const file = sessionFile(id);
  if (!file) return { ok: false, error: 'session-log-missing', id };
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return { ok: false, error: 'session-log-missing', id };
  }

  const hit = cache.get(id);
  if (hit && hit.mtime === stat.mtimeMs && hit.size === stat.size) {
    return hit.data;
  }

  let parsed;
  try {
    const buf = await zstdDecompress(fs.readFileSync(file));
    const lines = buf.toString('utf8').split('\n');
    parsed = parseEvents(lines);
  } catch (err) {
    return { ok: false, error: 'session-log-unreadable', detail: String(err && err.message), id };
  }

  const reg = readRegistry();
  const rec = readCacheRecords().find((r) => r.id === id);
  const rows = (rec && rec.record.rows) || {};
  const val = (k) => (rows[k] ? rows[k].val : null);
  const cwd = val('workingDirectory') || ((rec && rec.record.identity && rec.record.identity.cwd) || '');
  const ws = cwd ? reg.byPath.get(path.resolve(cwd)) : null;

  const data = {
    ok: true,
    id,
    title: parsed.title || String(val('title') || '').trim() || '未命名会话',
    cwd,
    workspaceId: ws ? ws.id : '',
    workspaceTitle: ws ? ws.title : '',
    archived: reg.archived.has(id),
    messages: parsed.messages,
    counters: parsed.counters,
    stats: rec ? statsOf(rec.record) : null,
  };

  cache.set(id, { mtime: stat.mtimeMs, size: stat.size, data });
  while (cache.size > DETAIL_CACHE_MAX) {
    cache.delete(cache.keys().next().value);
  }
  return data;
}

// 附件是内容寻址存储：<hex 前两位>/<hex>
/**
 * 读会话级的子智能体模型授权（subagent/model-selection-policy）。
 *
 * 这条策略只在会话**第一次被 agent 打开**时由 DSH 写入，
 * 而且要求插件里那个总开关当时是开的。所以：
 *   · 打开开关之前建的会话，永远没有；
 *   · 有也是当时那一份，后来加了模型不会补。
 * 拿不到就返回空数组，由调用方决定怎么说。
 */
function readSessionPolicy(id) {
  const file = sessionFile(String(id || ''));
  if (!file) return { ok: false, error: 'session-log-missing' };
  let text;
  try {
    text = zlib.zstdDecompressSync(fs.readFileSync(file)).toString('utf8');
  } catch (err) {
    return { ok: false, error: 'session-log-unreadable', detail: String(err && err.message) };
  }
  for (const line of text.split('\n')) {
    if (!line) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (ev.type !== 'subagent/model-selection-policy') continue;
    const list = (ev.data && ev.data.allowedModels) || [];
    return {
      ok: true,
      routes: list
        .map((r) => ({ provider: String(r.provider || ''), model: String(r.model || '') }))
        .filter((r) => r.provider && r.model),
    };
  }
  return { ok: true, routes: [] };
}

/**
 * 这一轮派出去的队友（subagent/catalog）。
 *
 * 只取最后一条 `turn/start` 之后的，因为再往前的都是上一轮的事，
 * 那些早该结束了，中断它们没有意义（而且可能误伤用户新开的活）。
 * DSH 不写「子 Agent 结束」的日志事件，所以这里只回答「派过谁」，
 * 到底还在不在跑，得靠中断接口自己判断（它对已结束的也返回 accepted）。
 */
function readLiveChildren(id) {
  const file = sessionFile(String(id || ''));
  if (!file) return [];
  let text;
  try {
    text = zlib.zstdDecompressSync(fs.readFileSync(file)).toString('utf8');
  } catch {
    return [];
  }
  return liveChildrenFromLog(text);
}

/** 纯解析：从会话日志文本里取这一轮派出去的队友。 */
function liveChildrenFromLog(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (ev.type === 'turn/start') {
      rows.length = 0;
      continue;
    }
    if (ev.type !== 'subagent/catalog') continue;
    const d = ev.data || {};
    if (!d.childId) continue;
    rows.push({
      childId: String(d.childId),
      name: String(d.name || ''),
      label: String(d.label || ''),
      createdAt: Number(d.childCreatedAt) || 0,
    });
  }
  return rows;
}

function attachmentPath(hex) {
  const clean = String(hex || '').replace(/[^0-9a-f]/gi, '');
  if (clean.length < 4) return null;
  const file = path.join(dshHome(), 'attachments', 'v1', 'objects', clean.slice(0, 2), clean);
  return fs.existsSync(file) ? file : null;
}

function writeRegistry(doc) {
  const file = path.join(dshHome(), 'storages', 'workspace.json');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  try {
    fs.copyFileSync(file, file + '.bak-' + stamp);
  } catch {
    /* 备份失败也继续，下面用原子写兜底 */
  }
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

// 归档 = 写进 workspace.json 的 archivedSessionIds（DSH 认这个字段，重启后列表里就没了）
function archiveSession(id, on) {
  const reg = readRegistry();
  if (!reg.doc || !reg.doc.global) return { ok: false, error: 'no-registry' };
  const list = new Set(reg.doc.global.archivedSessionIds || []);
  if (on) list.add(id);
  else list.delete(id);
  reg.doc.global.archivedSessionIds = Array.from(list);
  writeRegistry(reg.doc);
  cache.delete(id);
  return { ok: true, archived: on };
}

// 删除 = 会话目录移进废纸篓（可恢复），并从工作区表里摘掉
function removeSession(id) {
  const reg = readRegistry();
  const file = sessionFile(id);
  const dir = file ? path.dirname(file) : '';
  const trash = path.join(os.homedir(), '.Trash');
  const target = path.join(trash, `${id}-${Date.now()}`);

  if (dir) {
    try {
      fs.renameSync(dir, target);
    } catch (err) {
      return { ok: false, error: 'trash-failed', detail: String(err && err.message) };
    }
  }

  // projcache 是列表的数据源，不清掉的话删完还挂在列表里
  try {
    fs.rmSync(path.join(dshHome(), 'storages', 'session_projcache', 'sessions', id + '.json'), { force: true });
  } catch {
    /* 缓存清不掉不影响主流程 */
  }
  if (!dir) {
    // 目录早就没了，只剩索引残留：也当作删除成功
    if (reg.doc && reg.doc.global) {
      reg.doc.global.archivedSessionIds = (reg.doc.global.archivedSessionIds || []).filter((x) => x !== id);
      reg.doc.global.pinnedSessionIds = (reg.doc.global.pinnedSessionIds || []).filter((x) => x !== id);
    }
    cache.delete(id);
    return { ok: true, movedTo: '', note: '仅清掉索引残留' };
  }

  if (reg.doc && reg.doc.tables && reg.doc.tables.workspaces) {
    let touched = false;
    for (const w of Object.values(reg.doc.tables.workspaces)) {
      if (!w || !Array.isArray(w.sessionIds)) continue;
      const next = w.sessionIds.filter((x) => x !== id);
      if (next.length !== w.sessionIds.length) {
        w.sessionIds = next;
        touched = true;
      }
    }
    if (reg.doc.global) {
      reg.doc.global.archivedSessionIds = (reg.doc.global.archivedSessionIds || []).filter((x) => x !== id);
      reg.doc.global.pinnedSessionIds = (reg.doc.global.pinnedSessionIds || []).filter((x) => x !== id);
    }
    if (touched) writeRegistry(reg.doc);
  }

  cache.delete(id);
  return { ok: true, movedTo: target };
}

function clearCache() {
  cache.clear();
}

module.exports = {
  dshHome,
  readRegistry,
  listSessions,
  readSessionPolicy,
  readLiveChildren,
  liveChildrenFromLog,
  readDetail,
  attachmentPath,
  archiveSession,
  removeSession,
  clearCache,
};
