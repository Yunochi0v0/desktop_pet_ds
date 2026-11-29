// =============================================================================
// Prompt Pet · 计划文件（待办 A 的存储层）
//
// 设计见 docs/PLAN_TODO_MEMORY.md §3：
//   · 一份周文件 = 一个 ISO 周，路径 <根>/计划/2026-W48.md；
//   · md 只认「任务行」，其余行原样保留（人的批注、空行、标题都不动）；
//   · 写前比对 sha：文件被别人改过就报 conflict，由上层重读合并，绝不覆盖；
//   · 老数据 { id, text, completed } 由 normalizeTodo 迁移成新结构。
//
// 这一层不碰 DOM、不碰 Electron，主进程与 node:test 都能直接 require。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

/** 单条任务上限：md 是给人看的，太长会把一页撑爆 */
const TODO_MAX_LEN = 200;

/** 四象限：0 重要且紧急 / 1 重要不紧急 / 2 不重要但紧急 / 3 都不占 */
const PRIORITY_DEFAULT = 1;

/** 周文件里认的三种尾部标记 */
const ID_RE = /\s+\^([0-9a-zA-Z-]{1,16})\s*$/;
const DUE_RE = /\s+@(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\s*$/;
const PRIO_RE = /\s+!([0-3])\s*$/;

const TASK_RE = /^(\s*)- \[([ xX])\]\s+(.+?)\s*$/;
const META_RE = /^<!--\s*pet:plan\b([^>]*)-->\s*$/;

const PLAN_ROOT_ENV = 'PET_PLAN_DIR';

// -----------------------------------------------------------------------------
// 时间
// -----------------------------------------------------------------------------

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

/** 本地日期：2026-11-29 */
function dayKey(ts) {
  const d = ts instanceof Date ? ts : new Date(Number(ts) || Date.now());
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

/**
 * ISO 周键：2026-W48。
 * 用 ISO 8601 而不是「这周的第几天」：跨年那周不会变成 2027-W00。
 */
function isoWeekKey(ts) {
  const d = ts instanceof Date ? new Date(ts.getTime()) : new Date(Number(ts) || Date.now());
  d.setHours(0, 0, 0, 0);
  // 移到本周四：ISO 周归属看周四在哪一年
  const weekday = (d.getDay() + 6) % 7; // 周一 = 0
  d.setDate(d.getDate() - weekday + 3);
  const year = d.getFullYear();

  const firstThu = new Date(year, 0, 4);
  const fw = (firstThu.getDay() + 6) % 7;
  firstThu.setDate(firstThu.getDate() - fw + 3);

  const week = 1 + Math.round((d.getTime() - firstThu.getTime()) / (7 * 24 * 3600 * 1000));
  return year + '-W' + pad2(week);
}

/** 周键 → 本周一 00:00 */
function weekStart(key) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(key || ''));
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);

  const firstThu = new Date(year, 0, 4);
  const fw = (firstThu.getDay() + 6) % 7;
  firstThu.setDate(firstThu.getDate() - fw + 3);

  const monday = new Date(firstThu.getTime());
  monday.setDate(firstThu.getDate() - 3 + (week - 1) * 7);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

/** 周键 → { start, end }，end 是周日 23:59:59 */
function weekRange(key) {
  const start = weekStart(key);
  if (!start) return null;
  const end = new Date(start.getTime());
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

/** 时间戳 → `2026-11-29` 或 `2026-11-29 15:00` */
function formatDue(dueAt, hasTime) {
  const at = Number(dueAt);
  if (!Number.isFinite(at) || at <= 0) return '';
  const d = new Date(at);
  const day = dayKey(d);
  if (!hasTime) return day;
  return day + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

/** `2026-11-29 15:00` → { at, hasTime }；无效返回 null */
function parseDue(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(String(raw || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (!Number.isFinite(d.getTime())) return null;
  if (dayKey(d) !== m[1] + '-' + m[2] + '-' + m[3]) return null; // 2 月 31 日这种
  if (m[4] != null) {
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    d.setHours(hour, minute, 0, 0);
    return { at: d.getTime(), hasTime: true };
  }
  return { at: d.getTime(), hasTime: false };
}

// -----------------------------------------------------------------------------
// id
// -----------------------------------------------------------------------------

/** 6 位十六进制：手写行按「文本 + 行号」生成，重复解析结果一致，合并才对得上 */
function shortId(text, salt) {
  const h = crypto.createHash('sha1').update(String(text) + '\u0000' + String(salt || '')).digest('hex');
  return h.slice(0, 6);
}

// -----------------------------------------------------------------------------
// 任务行
// -----------------------------------------------------------------------------

/** 把一条任务渲染成一行 md */
function renderLine(item) {
  const done = item.done ? 'x' : ' ';
  let line = '- [' + done + '] ' + String(item.text || '').trim();
  const due = formatDue(item.dueAt, item.dueHasTime);
  if (due) line += ' @' + due;
  line += ' !' + (Number.isInteger(item.priority) ? item.priority : PRIORITY_DEFAULT);
  line += ' ^' + String(item.id || shortId(item.text)).slice(0, 16);
  return line;
}

/**
 * 解析一行任务。
 * 尾部标记从右往左剥：允许 `^id !2 @2026-12-01` 这种任意顺序。
 */
function parseTaskLine(raw, salt) {
  const m = TASK_RE.exec(String(raw || ''));
  if (!m) return null;

  let rest = m[3];
  let id = '';
  let due = '';
  let priority = null;

  for (let guard = 0; guard < 4; guard += 1) {
    let hit = ID_RE.exec(rest);
    if (hit && !id) {
      id = hit[1];
      rest = rest.slice(0, hit.index).trimEnd();
      continue;
    }
    hit = DUE_RE.exec(rest);
    if (hit && !due) {
      due = hit[1] + (hit[2] ? ' ' + hit[2] : '');
      rest = rest.slice(0, hit.index).trimEnd();
      continue;
    }
    hit = PRIO_RE.exec(rest);
    if (hit && priority == null) {
      priority = Number(hit[1]);
      rest = rest.slice(0, hit.index).trimEnd();
      continue;
    }
    break;
  }

  const text = rest.trim().slice(0, TODO_MAX_LEN);
  const parsedDue = due ? parseDue(due) : null;
  if (!id) id = shortId(text, salt);

  return {
    id: id,
    text: text,
    done: m[2].toLowerCase() === 'x',
    dueAt: parsedDue ? parsedDue.at : 0,
    dueHasTime: parsedDue ? parsedDue.hasTime : false,
    priority: priority == null ? PRIORITY_DEFAULT : priority,
  };
}

/**
 * 解析一整份文件。
 * @returns {{text:string, meta:object, items:Array, segments:Array}}
 *   segments 里 task 段带 item，其余是 other 段，写回时按原样拼接。
 */
function parsePlan(text) {
  const src = String(text == null ? '' : text);
  const segments = [];
  const items = [];
  let meta = {};

  const lines = src.split('\n');
  /** 同文本出现多次时用出现序号做盐：既稳定，又不会把两条并成一条 */
  const seenText = new Map();
  lines.forEach((line, index) => {
    const metaHit = META_RE.exec(line);
    if (metaHit) {
      for (const part of metaHit[1].trim().split(/\s+/)) {
        const kv = /^([\w-]+)=(.+)$/.exec(part);
        if (kv) meta[kv[1]] = kv[2];
      }
    }

    let item = null;
    if (TASK_RE.test(line)) {
      const probe = parseTaskLine(line, 0);
      if (probe) {
        const n = seenText.get(probe.text) || 0;
        seenText.set(probe.text, n + 1);
        item = parseTaskLine(line, n || '');
      }
    }
    if (item) {
      segments.push({ kind: 'task', raw: line, item });
      items.push(item);
    } else {
      segments.push({ kind: 'other', raw: line });
    }
  });

  return { text: src, meta: meta, items: items, segments: segments };
}

/**
 * 按 id 应用改动，返回新文本。
 * 只重写被改的任务行；新任务追加到末尾；删除只删那一行。
 */
function applyChanges(text, changes) {
  const opts = changes || {};
  const upserts = new Map();
  for (const it of opts.upserts || []) upserts.set(String(it.id), it);
  const deletes = new Set((opts.deletes || []).map(String));

  const parsed = parsePlan(text);
  const out = [];
  const seen = new Set();

  for (const seg of parsed.segments) {
    if (seg.kind !== 'task') {
      out.push(seg.raw);
      continue;
    }
    const id = seg.item.id;
    if (deletes.has(id)) continue;
    if (upserts.has(id)) {
      // 同一个 id 在文件里出现多次时只保留一行，避免改一条、另一条还是旧内容
      if (!seen.has(id)) {
        out.push(renderLine(upserts.get(id)));
        seen.add(id);
      }
      continue;
    }
    out.push(seg.raw);
    seen.add(id);
  }

  const appended = [];
  for (const [id, item] of upserts) {
    if (seen.has(id)) continue;
    appended.push(renderLine(item));
  }

  if (appended.length) {
    // 新任务跟在最后一个非空行后面，文件末尾原有的空行留着
    let tail = out.length;
    while (tail > 0 && out[tail - 1].trim() === '') tail -= 1;
    out.splice(tail, 0, ...appended);
  }

  let next = out.join('\n');
  next = updateStat(next);
  return next;
}

/** 元信息行的 stat=a/b 跟着任务数走；没有元信息行就不加 */
function updateStat(text) {
  const parsed = parsePlan(text);
  if (!parsed.meta || !Object.prototype.hasOwnProperty.call(parsed.meta, 'stat')) return text;
  const total = parsed.items.length;
  const done = parsed.items.filter((it) => it.done).length;
  return String(text).replace(/(<!--\s*pet:plan\b[^>]*?stat=)\d+\/\d+/, '$1' + done + '/' + total);
}

// -----------------------------------------------------------------------------
// 三方合并
// -----------------------------------------------------------------------------

function sameItem(a, b) {
  if (!a || !b) return false;
  return (
    a.text === b.text &&
    a.done === b.done &&
    a.dueAt === b.dueAt &&
    a.dueHasTime === b.dueHasTime &&
    a.priority === b.priority
  );
}

/**
 * base = 上次读到/写下的快照，local = 内存里的，remote = 磁盘上现在的。
 * 只有一边改过就取那一边；两边都改且不一样 → 冲突，先保 local 并报出来。
 *
 * @returns {{items:Array, conflicts:string[]}}
 */
function merge3(base, local, remote) {
  const byId = (list) => {
    const map = new Map();
    for (const it of list || []) map.set(String(it.id), it);
    return map;
  };
  const b0 = byId(base);
  const l0 = byId(local);
  const r0 = byId(remote);

  const ids = new Set([...b0.keys(), ...l0.keys(), ...r0.keys()]);
  const items = [];
  const conflicts = [];

  for (const id of ids) {
    const b = b0.get(id) || null;
    const l = l0.get(id) || null;
    const r = r0.get(id) || null;

    if (!b) {
      // 新出现的：local 有就留 local，否则用 remote
      const pick = l || r;
      if (pick) items.push(pick);
      continue;
    }

    if (!l && !r) continue; // 两边都删了

    const lChanged = !l || !sameItem(b, l);
    const rChanged = !r || !sameItem(b, r);

    if (!lChanged) {
      if (r) items.push(r); // 只有磁盘变了
      continue;
    }
    if (!rChanged) {
      if (l) items.push(l); // 只有内存变了
      continue;
    }
    if (l && r && sameItem(l, r)) {
      items.push(l);
      continue;
    }
    // 两边都改：内存删了、磁盘改了 → 保留磁盘那一条（删除不能吞掉别人的编辑）
    if (!l && r) {
      items.push(r);
      conflicts.push(id);
      continue;
    }
    // 其他情况留 local，报冲突让上层提示「文件被改过」
    if (l) items.push(l);
    conflicts.push(id);
  }

  return { items: items, conflicts: conflicts };
}

// -----------------------------------------------------------------------------
// 老数据迁移
// -----------------------------------------------------------------------------

/** 老 { id, text, completed } → 新结构；已经是新结构就只补默认值 */
function normalizeTodo(raw, now) {
  const at = typeof now === 'number' ? now : Date.now();
  const src = raw && typeof raw === 'object' ? raw : {};
  const text = String(src.text == null ? '' : src.text).trim().slice(0, TODO_MAX_LEN);
  const done = src.done != null ? Boolean(src.done) : Boolean(src.completed);
  const dueAt = Number(src.dueAt);
  const priority = Number.isInteger(src.priority) && src.priority >= 0 && src.priority <= 3 ? src.priority : PRIORITY_DEFAULT;

  return {
    id: String(src.id == null || src.id === '' ? shortId(text, at) : src.id),
    text: text,
    done: done,
    createdAt: Number(src.createdAt) > 0 ? Number(src.createdAt) : at,
    completedAt: done && Number(src.completedAt) > 0 ? Number(src.completedAt) : done ? at : 0,
    dueAt: Number.isFinite(dueAt) && dueAt > 0 ? dueAt : 0,
    dueHasTime: Boolean(src.dueHasTime),
    priority: priority,
    source: typeof src.source === 'string' ? src.source : 'manual',
    sourceRef: typeof src.sourceRef === 'string' ? src.sourceRef : '',
    planId: typeof src.planId === 'string' ? src.planId : '',
  };
}

/** 批量迁移；id 冲突的后一条顺延加后缀，避免两条并成一条 */
function normalizeTodos(list, now) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const todo = normalizeTodo(raw, now);
    let id = todo.id;
    let n = 1;
    while (seen.has(id)) {
      id = todo.id + '-' + n;
      n += 1;
    }
    todo.id = id;
    seen.add(id);
    out.push(todo);
  }
  return out;
}

// -----------------------------------------------------------------------------
// 文件
// -----------------------------------------------------------------------------

/** 计划根目录：测试用 PET_PLAN_DIR 覆盖，正常走 ~/Documents/PromptPet */
function planRoot() {
  const custom = process.env[PLAN_ROOT_ENV];
  if (custom) return path.resolve(custom);
  return path.join(os.homedir(), 'Documents', 'PromptPet');
}

function planPaths(root) {
  const base = root || planRoot();
  return {
    root: base,
    plans: path.join(base, '计划'),
    journal: path.join(base, '日记'),
    archive: path.join(base, '归档'),
    memory: path.join(base, '记忆'),
  };
}

function ensureDirs(root) {
  const paths = planPaths(root);
  for (const dir of [paths.root, paths.plans, paths.journal, paths.archive, paths.memory]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return paths;
}

function sha1(text) {
  return crypto.createHash('sha1').update(text, 'utf8').digest('hex');
}

/** 周文件新模板 */
function newPlanText(key, now) {
  const range = weekRange(key);
  const start = range ? dayKey(range.start) : dayKey(now);
  const end = range ? dayKey(range.end) : dayKey(now);
  const monday = range ? range.start : new Date(now);
  const weekNo = Number(String(key).slice(-2));
  return [
    '# ' + start.slice(0, 4) + ' 第 ' + weekNo + ' 周（' + start + ' ~ ' + end + '）',
    '<!-- pet:plan v1 period=week start=' + start + ' stat=0/0 -->',
    '',
    '## 本周',
    '',
  ].join('\n');
}

/**
 * 读一份周文件；不存在返回空文本。
 * @returns {{ok:boolean, text:string, sha:string, items:Array, meta:object, missing?:boolean}}
 */
function readPlan(file) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const parsed = parsePlan('');
      return { ok: true, text: '', sha: sha1(''), items: parsed.items, meta: parsed.meta, missing: true };
    }
    throw err;
  }
  const parsed = parsePlan(text);
  return { ok: true, text: text, sha: sha1(text), items: parsed.items, meta: parsed.meta, missing: false };
}

/**
 * 原子写；sha 对不上就不写。
 * @returns {{ok:boolean, code?:string, sha?:string}}
 */
function writePlan(file, text, expectedSha) {
  try {
    if (expectedSha != null) {
      const current = fs.existsSync(file) ? sha1(fs.readFileSync(file, 'utf8')) : sha1('');
      if (current !== expectedSha) return { ok: false, code: 'conflict' };
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
    return { ok: true, sha: sha1(text) };
  } catch (err) {
    console.warn('[Plan] 写入失败：' + err.message);
    return { ok: false, code: 'io' };
  }
}

/** 取（或建）本周文件；返回 { file, text, sha, items, created } */
function openWeek(key, now, root) {
  const paths = ensureDirs(root);
  const k = key || isoWeekKey(now);
  const file = path.join(paths.plans, k + '.md');
  const read = readPlan(file);
  if (read.missing) {
    const text = newPlanText(k, now);
    const wrote = writePlan(file, text, sha1(''));
    return { file: file, text: text, sha: wrote.sha, items: [], key: k, created: true, paths: paths };
  }
  return {
    file: file,
    text: read.text,
    sha: read.sha,
    items: read.items,
    key: k,
    created: false,
    paths: paths,
  };
}

module.exports = {
  TODO_MAX_LEN,
  PRIORITY_DEFAULT,
  PLAN_ROOT_ENV,
  dayKey,
  isoWeekKey,
  weekStart,
  weekRange,
  formatDue,
  parseDue,
  shortId,
  renderLine,
  parseTaskLine,
  parsePlan,
  applyChanges,
  updateStat,
  sameItem,
  merge3,
  normalizeTodo,
  normalizeTodos,
  planRoot,
  planPaths,
  ensureDirs,
  sha1,
  newPlanText,
  readPlan,
  writePlan,
  openWeek,
};
