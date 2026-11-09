// =============================================================================
// Prompt Pet · 记忆系统（第二阶段）
//
// 采集通道的选择：
//   桌宠不参与 DSH 的对话，硬读 DOM 或会话文件都会随 DSH 更新而失效。
//   所以让模型自己写 —— 在 AGENTS 里放一段「记忆协议」，模型发现长期偏好时
//   往 .pet/memory.log 追加一行。桌宠只负责解析、去重、渲染回 AGENTS。
//
//   这样做的好处：格式简单、跨端可用（用户自己的 DSH 也会照做）、
//   不依赖 DSH 内部结构。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const persona = require('./persona');

const LOG_FILE = 'memory.log';
const JSON_FILE = 'memory.json';
const MAX_RENDER = 40;            // 摘要块里最多显示多少条
const DIGEST_MAX_BYTES = 6000;    // 摘要块预算，留出空间给人格块

const RULES = [
  '## 记忆',
  '',
  '当对方透露**长期有效**的偏好、习惯或忌讳时（不是一次性的任务细节），',
  '在回答结束后，用文件追加的方式往 `.pet/memory.log` 写一行：',
  '',
  '`- [YYYY-MM-DD] (偏好|习惯|忌讳|事实) 一句话描述`',
  '',
  '用祈使句写，例如「称呼我为阿哲」「回答不超过三句」，不要写成旁白。',
  '只记长期有效的东西。临时状态、能从上下文立刻读到的事实，不要记。',
  '每次最多一条；没有值得记的就不写。',
].join('\n');

const LINE_RE = /^[-*]\s*\[([^\]]+)\]\s*(?:[（(]\s*([^)）]{1,12})\s*[)）])?\s*(.+)$/;

function logPath(wsDir) {
  return path.join(persona.petDir(wsDir), LOG_FILE);
}

function jsonPath(wsDir) {
  return path.join(persona.petDir(wsDir), JSON_FILE);
}

function parseEntries(text) {
  const entries = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(LINE_RE);
    if (!m) continue;
    const at = m[1].trim().slice(0, 32);
    const kind = (m[2] || '事实').trim().slice(0, 8);
    const body = m[3].trim().slice(0, 300);
    if (!body) continue;
    entries.push({ at, kind, text: body });
  }
  return entries;
}

function idOf(entry) {
  return crypto.createHash('sha1')
    .update(`${entry.at}|${entry.kind}|${entry.text}`)
    .digest('hex')
    .slice(0, 10);
}

function dedupe(entries) {
  const seen = new Set();
  const out = [];
  for (const e of entries) {
    const key = `${e.at}|${e.kind}|${e.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: idOf(e), at: e.at, kind: e.kind, text: e.text });
  }
  return out;
}

function readEntries(wsDir) {
  const entries = dedupe(parseEntries(persona.readText(logPath(wsDir))));
  entries.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return entries;
}

function renderBlock(entries) {
  const head = [
    RULES,
    '',
    '### 已经记下的（这些是对方的长期偏好，回答时按这些来）',
    '',
  ];
  const body = entries.length
    ? entries.slice(0, MAX_RENDER).map((e) => `- ${e.at} · ${e.kind} · ${e.text}`)
    : ['（还没有）'];

  const lines = [...head, ...body];
  const limit = DIGEST_MAX_BYTES - 200;

  // 超预算时从最旧的开始丢（列表末尾），保留最新的
  while (Buffer.byteLength(lines.join('\n'), 'utf8') > limit && lines.length > head.length + 1) {
    lines.pop();
  }

  return lines.join('\n');
}

/**
 * 从 memory.log 解析 → 写 memory.json → 重渲染 AGENTS 里的摘要块。
 * 只在 memory 开关打开时才写块；关掉时不动已有块（由 disable 负责移除）。
 */
function sync(wsDir) {
  const entries = readEntries(wsDir);
  const cfg = persona.readConfig(wsDir);

  // 没开记忆、也没有条目时什么都不做，避免无端创建 .pet/
  if (!cfg.memory && !entries.length) {
    return { count: 0, entries: [], block: null };
  }

  // 只在内容变化时写，否则每 60 秒的定时同步都会改文件时间
  let prev = null;
  try { prev = JSON.parse(persona.readText(jsonPath(wsDir))); } catch { /* 忽略 */ }
  const same = prev
    && Array.isArray(prev.entries)
    && JSON.stringify(prev.entries) === JSON.stringify(entries);

  if (!same) {
    persona.writeAtomic(jsonPath(wsDir), `${JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    }, null, 2)}\n`);
  }

  let block = null;

  // 人格关着的时候记忆没有载体，不写块（但开关状态保留，重开人格就恢复）
  if (cfg.memory && cfg.level !== 'off') {
    block = persona.upsertBlock(
      persona.targetPath(wsDir, cfg.scope),
      renderBlock(entries),
      { wsDir, begin: persona.MEMORY_BEGIN, end: persona.MEMORY_END },
    );
  }

  return { count: entries.length, entries, block };
}

/**
 * 人格换文件时，记忆块要跟着搬。
 * 先清掉两个候选文件里的旧块，再按当前 scope 重写。
 */
function relocate(wsDir) {
  for (const s of ['team', 'private']) {
    persona.removeBlock(
      persona.targetPath(wsDir, s),
      { wsDir, begin: persona.MEMORY_BEGIN, end: persona.MEMORY_END },
    );
  }
  return sync(wsDir);
}

function enable(wsDir, scope) {
  const cfg = persona.readConfig(wsDir);
  const nextScope = scope === 'private' ? 'private' : (scope || cfg.scope);
  persona.writeConfig(wsDir, { memory: true, scope: nextScope });
  return sync(wsDir);
}

function disable(wsDir) {
  const cfg = persona.readConfig(wsDir);
  const r = persona.removeBlock(
    persona.targetPath(wsDir, cfg.scope),
    { wsDir, begin: persona.MEMORY_BEGIN, end: persona.MEMORY_END },
  );
  persona.writeConfig(wsDir, { memory: false });
  return { ok: true, removed: r.removed, fileDeleted: r.fileDeleted, status: status(wsDir) };
}

function clear(wsDir) {
  try { fs.unlinkSync(logPath(wsDir)); } catch { /* 忽略 */ }
  try { fs.unlinkSync(jsonPath(wsDir)); } catch { /* 忽略 */ }
  const cfg = persona.readConfig(wsDir);
  persona.removeBlock(
    persona.targetPath(wsDir, cfg.scope),
    { wsDir, begin: persona.MEMORY_BEGIN, end: persona.MEMORY_END },
  );
  return status(wsDir);
}

function append(wsDir, line) {
  const dir = persona.petDir(wsDir);
  fs.mkdirSync(dir, { recursive: true });
  const clean = String(line || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { ok: false, message: '空内容' };
  fs.appendFileSync(logPath(wsDir), `- ${clean}\n`, { mode: 0o600 });
  return sync(wsDir);
}

/**
 * 忘掉单条记忆。
 *
 * log 里除了条目还可能有注释和空行，只删「解析出的 id 与目标一致」的那一行，
 * 其余原样保留；删完重新 sync，AGENTS 里的摘要块会一起更新。
 */
function removeEntry(wsDir, id) {
  const target = String(id || '').trim();
  if (!target) return { ok: false, message: '没有指定条目' };

  const file = logPath(wsDir);
  let raw = '';
  try {
    raw = persona.readText(file);
  } catch {
    raw = '';
  }
  if (!raw) return { ok: false, message: '还没有记忆' };

  const kept = [];
  let removed = 0;
  let removedText = '';

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      kept.push(line);
      continue;
    }
    const parsed = parseEntries(trimmed);
    if (parsed.length && idOf(parsed[0]) === target) {
      removed += 1;
      if (!removedText) removedText = trimmed;
      continue;
    }
    kept.push(line);
  }

  if (!removed) return { ok: false, message: '这条已经不在日志里了' };

  // 去掉末尾多余空行，避免每次删完文件多长一截
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  persona.writeAtomic(file, `${kept.join('\n')}\n`);
  sync(wsDir);

  return { ok: true, removed, removedText, memory: status(wsDir) };
}

/**
 * 编辑单条：保留原来的日期和类型，只替换正文。
 */
function updateEntry(wsDir, id, text) {
  const target = String(id || '').trim();
  const body = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!target) return { ok: false, message: '没有指定条目' };
  if (!body) return { ok: false, message: '内容不能为空' };

  const file = logPath(wsDir);
  let raw = '';
  try {
    raw = persona.readText(file);
  } catch {
    raw = '';
  }
  if (!raw) return { ok: false, message: '还没有记忆' };

  const kept = [];
  let updated = 0;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      kept.push(line);
      continue;
    }
    const parsed = parseEntries(trimmed);
    if (parsed.length && idOf(parsed[0]) === target) {
      const e = parsed[0];
      kept.push(`- [${e.at}] (${e.kind}) ${body}`);
      updated += 1;
      continue;
    }
    kept.push(line);
  }

  if (!updated) return { ok: false, message: '这条已经不在日志里了' };

  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  persona.writeAtomic(file, `${kept.join('\n')}\n`);
  sync(wsDir);

  return { ok: true, updated, memory: status(wsDir) };
}

/**
 * 导入记忆：接受字符串行或 { at, kind, text }，按日期+类型+正文去重。
 * 只追加，不覆盖已有条目。
 */
function importEntries(wsDir, entries) {
  const list = Array.isArray(entries) ? entries : [];
  const existing = new Set(readEntries(wsDir).map((e) => `${e.at}|${e.kind}|${e.text}`));
  const lines = [];
  let added = 0;

  for (const item of list) {
    let at = '';
    let kind = '事实';
    let text = '';

    if (typeof item === 'string') {
      const parsed = parseEntries(item.startsWith('-') ? item : `- ${item}`);
      if (!parsed.length) continue;
      ({ at, kind, text } = parsed[0]);
    } else if (item && typeof item === 'object') {
      at = String(item.at || new Date().toISOString().slice(0, 10)).slice(0, 32);
      kind = String(item.kind || '事实').slice(0, 8);
      text = String(item.text || '').trim().slice(0, 300);
    } else {
      continue;
    }

    if (!text) continue;
    const key = `${at}|${kind}|${text}`;
    if (existing.has(key)) continue;
    existing.add(key);
    lines.push(`- [${at}] (${kind}) ${text}`);
    added += 1;
    if (added >= 200) break;
  }

  if (!lines.length) return { ok: true, added: 0, memory: status(wsDir) };

  const dir = persona.petDir(wsDir);
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(logPath(wsDir), `${lines.join('\n')}\n`, { mode: 0o600 });
  sync(wsDir);

  return { ok: true, added, memory: status(wsDir) };
}

/** 导出用：只给条目，不带 AGENTS 块和路径。 */
function exportEntries(wsDir) {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: readEntries(wsDir).map((e) => ({ at: e.at, kind: e.kind, text: e.text })),
  };
}

function status(wsDir) {
  const cfg = persona.readConfig(wsDir);
  const entries = readEntries(wsDir);
  const block = persona.readBlock(
    persona.targetPath(wsDir, cfg.scope),
    persona.MEMORY_BEGIN,
    persona.MEMORY_END,
  );
  return {
    workspace: wsDir,
    memory: cfg.memory,
    count: entries.length,
    entries,
    present: block.present,
    startLine: block.startLine,
    endLine: block.endLine,
    bytes: Buffer.byteLength(block.inner, 'utf8'),
    logPath: logPath(wsDir),
  };
}

module.exports = {
  LOG_FILE,
  JSON_FILE,
  RULES,
  MAX_RENDER,
  DIGEST_MAX_BYTES,
  logPath,
  jsonPath,
  parseEntries,
  dedupe,
  readEntries,
  renderBlock,
  sync,
  relocate,
  enable,
  disable,
  clear,
  append,
  removeEntry,
  updateEntry,
  importEntries,
  exportEntries,
  status,
};
