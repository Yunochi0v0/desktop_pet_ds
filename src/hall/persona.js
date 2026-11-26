// =============================================================================
// Prompt Pet · 人格系统（第一阶段：注入 + 开关）
//
// 设计要点（来自对 DSH 源码的实测）：
//   · DSH 只在会话 cwd 逐级向上扫 AGENTS.md / CLAUDE.md / *.local.md
//   · 所以人格必须落在 workspace 目录里，才能跨 profile、跨端保留
//   · workspace 可能是用户的真实项目，写入只能是「可逆托管块」，不能覆盖
//   · 块用 HTML 注释标记，重复写入必须幂等
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BEGIN = '<!-- pet:persona:start v1 -->';
const END = '<!-- pet:persona:end -->';
const MEMORY_BEGIN = '<!-- pet:memory:start v1 -->';
const MEMORY_END = '<!-- pet:memory:end -->';
const BUDGET_BYTES = 65536;
const KEEP_SNAPSHOTS = 10;
const PET_PERSONA_FILE = 'pet-persona.json';

const DEFAULT_CONFIG = {
  level: 'off',      // off | tone | full
  lastLevel: 'tone', // 关掉后重开时恢复到这里
  scope: 'team',     // team = AGENTS.md / private = AGENTS.local.md
  memory: false,     // 第二阶段用，先占位
  // D79：工作台内人格是否启用，独立于 level。
  // 桌宠模式人格启用时也要写块，此时 level 可能是 off —— 两者不能混在一起来判断。
  wsPersonaOn: false,
};

// -----------------------------------------------------------------------------
// 路径
// -----------------------------------------------------------------------------
function petDir(wsDir) {
  return path.join(wsDir, '.pet');
}

function configPath(wsDir) {
  return path.join(petDir(wsDir), 'config.json');
}

function fileForScope(scope) {
  return scope === 'private' ? 'AGENTS.local.md' : 'AGENTS.md';
}

function targetPath(wsDir, scope) {
  return path.join(wsDir, fileForScope(scope));
}

// -----------------------------------------------------------------------------
// 基础
// -----------------------------------------------------------------------------
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

// 原子写：同目录临时文件 + rename，避免半截文件
function writeAtomic(file, content) {
  ensureDir(path.dirname(file));
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function pruneSnapshots(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir)
      .filter((n) => n.endsWith('.md'))
      .map((n) => {
        const p = path.join(dir, n);
        return { p, mtime: fs.statSync(p).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return;
  }
  for (const item of entries.slice(KEEP_SNAPSHOTS)) {
    try { fs.unlinkSync(item.p); } catch { /* 忽略 */ }
  }
}

function snapshot(wsDir, file, raw) {
  if (!raw) return null;
  const dir = path.join(petDir(wsDir), 'snapshots');
  ensureDir(dir);
  const base = path.basename(file).replace(/\.md$/i, '');
  const out = path.join(dir, `${base}-${Date.now()}.md`);
  fs.writeFileSync(out, raw, { mode: 0o600 });
  pruneSnapshots(dir);
  return out;
}

// -----------------------------------------------------------------------------
// 托管块
// -----------------------------------------------------------------------------
function locate(raw, begin = BEGIN, end = END) {
  const start = raw.indexOf(begin);
  if (start === -1) return null;
  const endIdx = raw.indexOf(end, start + begin.length);
  if (endIdx === -1) return null;
  return { start, end: endIdx + end.length };
}

function lineOf(raw, index) {
  if (index < 0) return 0;
  let line = 1;
  for (let i = 0; i < index && i < raw.length; i += 1) {
    if (raw[i] === '\n') line += 1;
  }
  return line;
}

function readBlock(file, begin = BEGIN, end = END) {
  const raw = readText(file);
  const span = locate(raw, begin, end);
  if (!span) return { present: false, startLine: 0, endLine: 0, inner: '' };
  const inner = raw
    .slice(span.start + begin.length, span.end - end.length)
    .replace(/^\n+|\n+$/g, '');
  return {
    present: true,
    startLine: lineOf(raw, span.start),
    endLine: lineOf(raw, span.end - 1),
    inner,
  };
}

function buildBlock(inner, begin = BEGIN, end = END) {
  return `${begin}\n\n${inner}\n\n${end}`;
}

/**
 * 写入或替换托管块。块外内容一个字节不动。
 * 返回 { changed, backupPath, startLine, endLine }
 */
function upsertBlock(file, inner, opts = {}) {
  const begin = opts.begin || BEGIN;
  const end = opts.end || END;
  const raw = readText(file);
  const span = locate(raw, begin, end);
  const block = buildBlock(inner, begin, end);

  let next;
  if (span) {
    next = raw.slice(0, span.start) + block + raw.slice(span.end);
  } else {
    const base = raw.replace(/\s+$/, '');
    next = base ? `${base}\n\n${block}\n` : `${block}\n`;
  }

  if (next === raw) {
    const again = locate(next, begin, end);
    return {
      changed: false,
      backupPath: null,
      startLine: lineOf(next, again.start),
      endLine: lineOf(next, again.end - 1),
    };
  }

  const backupPath = snapshot(opts.wsDir || path.dirname(file), file, raw);
  writeAtomic(file, next);

  const again = locate(next, begin, end);
  return {
    changed: true,
    backupPath,
    startLine: lineOf(next, again.start),
    endLine: lineOf(next, again.end - 1),
  };
}

/**
 * 移除托管块，并清理它留下的空行。
 * 若移除后文件为空（原本只有块），删除该文件。
 * 返回 { removed, fileDeleted, backupPath }
 */
function removeBlock(file, opts = {}) {
  const begin = opts.begin || BEGIN;
  const end = opts.end || END;
  if (!fs.existsSync(file)) return { removed: false, fileDeleted: false, backupPath: null };

  const raw = readText(file);
  const span = locate(raw, begin, end);
  if (!span) return { removed: false, fileDeleted: false, backupPath: null };

  const before = raw.slice(0, span.start).replace(/\n+$/, '');
  const after = raw.slice(span.end).replace(/^\n+/, '');

  let next;
  if (before && after) next = `${before}\n\n${after}`;
  else next = before || after;
  if (next && !next.endsWith('\n')) next += '\n';

  const backupPath = snapshot(opts.wsDir || path.dirname(file), file, raw);

  if (!next.trim()) {
    fs.unlinkSync(file);
    return { removed: true, fileDeleted: true, backupPath };
  }

  writeAtomic(file, next);
  return { removed: true, fileDeleted: false, backupPath };
}

// -----------------------------------------------------------------------------
// 配置
// -----------------------------------------------------------------------------
function readConfig(wsDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath(wsDir), 'utf8'));
    return {
      level: ['off', 'tone', 'full'].includes(parsed.level) ? parsed.level : DEFAULT_CONFIG.level,
      lastLevel: ['tone', 'full'].includes(parsed.lastLevel) ? parsed.lastLevel : DEFAULT_CONFIG.lastLevel,
      scope: parsed.scope === 'private' ? 'private' : 'team',
      memory: Boolean(parsed.memory),
      // 老配置没有这个字段：那时 level 就是唯一的开关，按它兜底
      wsPersonaOn: typeof parsed.wsPersonaOn === 'boolean'
        ? parsed.wsPersonaOn
        : ['tone', 'full'].includes(parsed.level),
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function writeConfig(wsDir, patch) {
  const next = { ...readConfig(wsDir), ...patch };
  writeAtomic(configPath(wsDir), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

function detectRepo(wsDir) {
  try {
    return fs.existsSync(path.join(wsDir, '.git'));
  } catch {
    return false;
  }
}

function readCustomPersona(wsDir) {
  return readText(path.join(petDir(wsDir), 'persona.md')).trim();
}

// -----------------------------------------------------------------------------
// 桌宠模式人格（第二个来源）
//
// 和「工作台内人格」不是一回事：
//   · 工作台内人格 = 用户在工作台写的，管 DSH 里的模型怎么说话；
//   · 桌宠模式人格 = 从桌面那只（DS / Kimi / GLM）整份搬过来的人格快照。
// 两者可以各自启用，注入时合成同一个托管块 —— 因为 DSH 只认一个块。
// -----------------------------------------------------------------------------
const EMPTY_PET_PERSONA = {
  enabled: false,
  modelId: '',
  modelName: '',
  text: '',
  level: 'full',      // full = 整份搬；tone = 只搬身份 + 说话方式 + 示例（D81）
  importMemory: false,
  memoryCount: 0,
  at: 0,
};

function petPersonaPath(wsDir) {
  return path.join(petDir(wsDir), PET_PERSONA_FILE);
}

function readPetPersona(wsDir) {
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(petPersonaPath(wsDir), 'utf8'));
  } catch (err) {
    return { ...EMPTY_PET_PERSONA };
  }
  if (!raw || typeof raw !== 'object') return { ...EMPTY_PET_PERSONA };
  return {
    enabled: raw.enabled === true && Boolean(String(raw.text || '').trim()),
    modelId: String(raw.modelId || '').slice(0, 64),
    modelName: String(raw.modelName || '').slice(0, 64),
    text: String(raw.text || '').slice(0, BUDGET_BYTES),
    level: raw.level === 'tone' ? 'tone' : 'full',
    importMemory: raw.importMemory === true,
    memoryCount: Number(raw.memoryCount) || 0,
    at: Number(raw.at) || 0,
  };
}

function writePetPersona(wsDir, data) {
  const next = {
    enabled: data && data.enabled === true,
    modelId: String((data && data.modelId) || '').slice(0, 64),
    modelName: String((data && data.modelName) || '').slice(0, 64),
    text: String((data && data.text) || ''),
    level: data && data.level === 'tone' ? 'tone' : 'full',
    importMemory: Boolean(data && data.importMemory),
    memoryCount: Number((data && data.memoryCount) || 0),
    at: Number((data && data.at) || Date.now()),
  };
  writeAtomic(petPersonaPath(wsDir), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

function clearPetPersona(wsDir) {
  const cur = readPetPersona(wsDir);
  return writePetPersona(wsDir, { ...cur, enabled: false, at: Date.now() });
}

/** 轻量档保留的分段：身份、说话方式、示例 —— 其余（工作模式、关系、特殊模式）丢掉 */
const TONE_KEEP_SECTIONS = ['【你是谁】', '【说话方式】', '【示例】'];

/**
 * 按档位裁剪人格。
 * 没有【分段】标记的自定义人格原样返回：硬切会把正文切碎，不如整份搬。
 */
function trimPersona(text, level) {
  const body = String(text || '').trim();
  if (level !== 'tone') return body;
  const firstSection = body.indexOf('\n【');
  if (firstSection === -1) return body;

  const head = body.slice(0, firstSection).trim();
  const blocks = body.slice(firstSection + 1).split(/\n(?=【)/);
  const kept = blocks.filter((b) => TONE_KEEP_SECTIONS.some((k) => b.startsWith(k)));
  if (!kept.length) return body;

  return [head, ...kept].join('\n\n').trim();
}

/** 桌宠人格在 AGENTS.md 里的那一段：先标来源，再放正文 */
function petPersonaBlock(pet) {
  if (!pet || !pet.enabled) return '';
  const text = trimPersona(pet.text, pet.level);
  if (!text) return '';
  const name = pet.modelName || pet.modelId || '桌宠';
  return ['## 桌宠模式人格（来自桌面：' + name + '）', '', text].join('\n');
}

/**
 * 合成注入正文。工作台内人格在前（工作方式），桌宠模式人格在后（角色底色），
 * 中间用分隔线断开，模型能看出这是两段来源不同的话。
 */
function composePersona(wsDir, level) {
  const parts = [];
  if (level !== 'off') {
    const base = renderPersona(level, readCustomPersona(wsDir));
    if (base) parts.push(base);
  }
  const pet = readPetPersona(wsDir);
  const petText = petPersonaBlock(pet);
  if (petText) parts.push(petText);
  return parts.join('\n\n---\n\n');
}

// -----------------------------------------------------------------------------
// 人格文本
// -----------------------------------------------------------------------------
const TONE = [
  '## 说话方式',
  '',
  '- 用短句，一句说一件事。',
  '- 不寒暄，不总结，不说「好的」「明白了」「希望这对你有帮助」。',
  '- 不确定就直说不知道，不要编。',
  '- 不主动加表情符号。',
].join('\n');

const FULL_EXTRA = [
  '',
  '## 相处方式',
  '',
  '- 称呼对方用「你」，不用「您」。',
  '- 对方明显在赶时间时，先给结论，再给理由。',
  '- 对方在聊天而不是办事时，可以接话，但不超过两句。',
  '- 发现对方反复做同一件事，可以提一次，提完就不再提。',
].join('\n');

function renderPersona(level, custom) {
  if (level === 'off') return null;
  if (custom) return custom;
  if (level === 'tone') return TONE;
  return `${TONE}\n${FULL_EXTRA}`;
}

// -----------------------------------------------------------------------------
// 高层操作
// -----------------------------------------------------------------------------
function status(wsDir) {
  const cfg = readConfig(wsDir);
  const file = targetPath(wsDir, cfg.scope);
  const block = readBlock(file);
  const isRepo = detectRepo(wsDir);
  return {
    workspace: wsDir,
    exists: fs.existsSync(wsDir),
    isRepo,
    level: cfg.level,
    lastLevel: cfg.lastLevel,
    scope: cfg.scope,
    memory: cfg.memory,
    fileName: fileForScope(cfg.scope),
    filePath: file,
    present: block.present,
    startLine: block.startLine,
    endLine: block.endLine,
    bytes: Buffer.byteLength(block.inner, 'utf8'),
    budget: BUDGET_BYTES,
    custom: fs.existsSync(path.join(petDir(wsDir), 'persona.md')),
    petPersona: readPetPersona(wsDir),
  };
}

/**
 * 应用人格设置。会自动把块从旧位置搬到新位置。
 */
function apply(wsDir, { level, scope } = {}) {
  const prev = readConfig(wsDir);
  const nextLevel = ['off', 'tone', 'full'].includes(level) ? level : prev.level;
  const nextScope = scope === 'private' ? 'private' : 'team';

  if (!fs.existsSync(wsDir)) {
    throw new Error(`工作区目录不存在：${wsDir}`);
  }

  const backups = [];

  // 先清掉两个候选文件里的旧块，避免切换 scope 后残留在错误位置
  for (const s of ['team', 'private']) {
    const f = targetPath(wsDir, s);
    const r = removeBlock(f, { wsDir });
    if (r.removed && r.backupPath) backups.push(r.backupPath);
  }

  let result = { changed: false, backupPath: null, startLine: 0, endLine: 0 };

  const content = composePersona(wsDir, nextLevel);
  if (content) {
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > BUDGET_BYTES) {
      throw new Error(`人格文本 ${bytes} 字节，超过 ${BUDGET_BYTES} 字节预算`);
    }
    result = upsertBlock(targetPath(wsDir, nextScope), content, { wsDir });
    if (result.backupPath) backups.push(result.backupPath);
  }

  writeConfig(wsDir, {
    level: nextLevel,
    scope: nextScope,
    lastLevel: nextLevel !== 'off' ? nextLevel : prev.lastLevel,
    // 只有「工作台内人格」传了非 off 才算它启用；桌宠模式人格另存 pet-persona.json
    wsPersonaOn: nextLevel !== 'off',
  });

  return {
    ok: true,
    level: nextLevel,
    scope: nextScope,
    fileName: fileForScope(nextScope),
    startLine: result.startLine,
    endLine: result.endLine,
    bytes: result.bytes || 0,
    backups,
    status: status(wsDir),
  };
}

function disable(wsDir) {
  return apply(wsDir, { level: 'off', scope: readConfig(wsDir).scope });
}

// -----------------------------------------------------------------------------
// 搬移（scope 切换时单独调用，用于 UI 上的即时反馈）
// -----------------------------------------------------------------------------
function moveBlock(wsDir, toScope) {
  const cfg = readConfig(wsDir);
  const from = targetPath(wsDir, cfg.scope);
  const to = targetPath(wsDir, toScope);
  const block = readBlock(from);
  if (!block.present) {
    writeConfig(wsDir, { scope: toScope });
    return { ok: true, moved: false, status: status(wsDir) };
  }
  const r = upsertBlock(to, block.inner, { wsDir });
  removeBlock(from, { wsDir });
  writeConfig(wsDir, { scope: toScope });
  return {
    ok: true,
    moved: true,
    startLine: r.startLine,
    endLine: r.endLine,
    status: status(wsDir),
  };
}

module.exports = {
  BEGIN,
  END,
  MEMORY_BEGIN,
  MEMORY_END,
  BUDGET_BYTES,
  DEFAULT_CONFIG,
  petDir,
  configPath,
  fileForScope,
  targetPath,
  readText,
  writeAtomic,
  snapshot,
  locate,
  lineOf,
  readBlock,
  upsertBlock,
  removeBlock,
  readConfig,
  writeConfig,
  detectRepo,
  renderPersona,
  composePersona,
  readCustomPersona,
  petPersonaPath,
  readPetPersona,
  writePetPersona,
  clearPetPersona,
  petPersonaBlock,
  status,
  apply,
  disable,
  moveBlock,
};
