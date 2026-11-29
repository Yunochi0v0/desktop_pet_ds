// =============================================================================
// Prompt Pet · 计划服务（主进程侧）
//
// 把 plan-store 的纯逻辑接到「本周文件 + 渲染层待办数组」之间：
//   · load()  取本周文件；文件空就返回空数组（由渲染层决定要不要迁移老数据）
//   · save()  三方合并后只改任务行，写盘前比对 sha
//
// 渲染层的老结构是 { id, text, completed }，文件里是 { id, text, done }；
// 转换只在这一层做，两边互不污染。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const store = require('./plan-store');

// 完成时间不写进 md（会弄脏用户能编辑的正文），单独存一份小账本。
// 图表、日记、周报都靠它知道「哪天勾掉的」。
const DONE_FILE = '.done-at.json';
const PLAN_TODOS_FILE = '.plan-todos.json';
const DONE_TTL_MS = 120 * 24 * 60 * 60 * 1000;

// 删掉的计划条目不直接消失：先写进 归档/计划/删除记录/，留 30 天能找回来。
const DELETED_KEEP_DAYS = 30;

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return fallback; }
}

function toStore(todo) {
  const t = store.normalizeTodo({
    id: todo && todo.id != null ? String(todo.id) : '',
    text: todo && todo.text,
    done: todo && todo.done != null ? todo.done : todo && todo.completed,
    createdAt: todo && todo.createdAt,
    completedAt: todo && todo.completedAt,
    dueAt: todo && todo.dueAt,
    dueHasTime: todo && todo.dueHasTime,
    priority: todo && todo.priority,
    source: todo && todo.source,
    sourceRef: todo && todo.sourceRef,
    planId: todo && todo.planId,
  });
  return t;
}

/** 文件里的条目 → 渲染层结构（兼容 completed 字段） */
function toRenderer(item) {
  return {
    id: item.id,
    text: item.text,
    completed: Boolean(item.done),
    createdAt: item.createdAt || 0,
    completedAt: item.completedAt || 0,
    dueAt: item.dueAt || 0,
    dueHasTime: Boolean(item.dueHasTime),
    priority: item.priority == null ? store.PRIORITY_DEFAULT : item.priority,
    source: item.source || 'manual',
    sourceRef: item.sourceRef || '',
    planId: item.planId || '',
  };
}

class PlanService {
  constructor(options) {
    const opts = options || {};
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.root = opts.root || '';
    this.key = '';
    this.file = '';
    this.base = [];
    this.done = null;
  }

  doneFile() {
    return this.file ? path.join(path.dirname(this.file), DONE_FILE) : '';
  }

  readDone() {
    if (this.done) return this.done;
    const file = this.doneFile();
    let map = {};
    if (file) {
      try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (raw && typeof raw === 'object') map = raw;
      } catch (err) {
        map = {};
      }
    }
    this.done = map;
    return map;
  }

  writeDone(map) {
    const file = this.doneFile();
    if (!file) return;
    const cutoff = this.now() - DONE_TTL_MS;
    const kept = {};
    Object.keys(map).forEach((id) => {
      const ts = Number(map[id]);
      if (Number.isFinite(ts) && ts >= cutoff) kept[id] = ts;
    });
    try {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(kept), 'utf8');
      fs.renameSync(tmp, file);
    } catch (err) {
      // 小账本写不进去不影响主流程
    }
    this.done = kept;
  }

  /** 文件里只有 [x]，补上「哪天勾的」；手写勾掉的按第一次看到的时间算 */
  applyDone(items) {
    const map = this.readDone();
    let dirty = false;
    items.forEach((item) => {
      if (!item.done) return;
      if (item.completedAt) {
        map[item.id] = item.completedAt;
        dirty = true;
        return;
      }
      const ts = Number(map[item.id]);
      if (ts) {
        item.completedAt = ts;
        return;
      }
      item.completedAt = this.now();
      map[item.id] = item.completedAt;
      dirty = true;
    });
    if (dirty) this.writeDone(map);
    return items;
  }

  /** 清掉「已经取消勾选 / 已经删除」的完成时间，避免同 id 复用时拿到旧时间 */
  pruneDone(items, extraIds) {
    const map = this.readDone();
    const keep = new Set();
    (Array.isArray(items) ? items : []).forEach((it) => {
      if (it && it.done && it.id != null) keep.add(String(it.id));
    });
    let dirty = false;
    Object.keys(map).forEach((id) => {
      if (keep.has(id)) return;
      // 只清理当前这份列表里明确未完成的，以及本次删掉的；别的周的历史保留
      const listed = (Array.isArray(items) ? items : []).some((it) => it && String(it.id) === id);
      const removed = (Array.isArray(extraIds) ? extraIds : []).some((x) => String(x) === id);
      if (!listed && !removed) return;
      delete map[id];
      dirty = true;
    });
    if (dirty) this.writeDone(map);
  }

  /** 本周文件；不存在就建模板 */
  load() {
    const week = store.openWeek(null, this.now(), this.root || undefined);
    this.key = week.key;
    this.file = week.file;
    this.done = null;
    this.base = this.applyDone(week.items);
    this.pruneDone(this.base, []);
    this.planIds = this.readPlanIds();
    for (const it of this.base) if (this.planIds.has(it.id)) it.source = 'plan';
    this.cleanupDeleted();

    // 上周没做完的：只读出来给界面问一句，不自动挪、也不改上周文件。
    const carry = [];
    try {
      const prevKey = store.isoWeekKey(new Date(this.now() - 7 * 24 * 3600 * 1000));
      const prevFile = path.join(week.paths.plans, prevKey + '.md');
      const prev = store.readPlan(prevFile);
      if (!prev.missing) {
        prev.items.filter((it) => !it.done).slice(0, 20).forEach((it) => {
          carry.push({
            text: it.text,
            priority: it.priority == null ? store.PRIORITY_DEFAULT : it.priority,
            dueAt: it.dueAt || 0,
            dueHasTime: Boolean(it.dueHasTime),
          });
        });
      }
    } catch (err) {
      /* 上周文件读不到就不提这一句 */
    }

    return {
      ok: true,
      weekKey: week.key,
      file: week.file,
      dir: week.paths.root,
      created: week.created,
      items: this.base.map(toRenderer),
      carry: carry,
    };
  }

  /**
   * @param {Array} todos 渲染层的完整待办数组
   * @param {Array<string>} deletes 本次删除的 id
   * @returns {{ok:boolean, code?:string, items?:Array, conflicts?:Array, file?:string, weekKey?:string}}
   */
  save(todos, deletes) {
    if (!this.file) this.load();

    const disk = store.readPlan(this.file);
    const diskText = disk.missing ? store.newPlanText(this.key, this.now()) : disk.text;
    const diskSha = disk.missing ? store.sha1('') : disk.sha;

    const local = (Array.isArray(todos) ? todos : []).map(toStore).filter((t) => t.text);
    const merged = store.merge3(this.base, local, disk.items);

    const wanted = new Set(merged.items.map((it) => it.id));
    const gone = disk.items.filter((it) => !wanted.has(it.id)).map((it) => it.id);
    for (const id of Array.isArray(deletes) ? deletes : []) {
      const key = String(id);
      if (!wanted.has(key)) gone.push(key);
    }

    // 只回写「渲染层真正改过的」和「渲染层新建的」行：
    // 别处手写/别的窗口加进文件的条目原样留着，不被重新排版（否则会被补上 !1）。
    const baseById = new Map(this.base.map((it) => [it.id, it]));
    const localById = new Map(local.map((it) => [it.id, it]));
    const upserts = merged.items.filter((it) => {
      const mine = localById.get(it.id);
      if (!mine) return false;
      const before = baseById.get(it.id);
      return !before || !store.sameItem(before, mine);
    });

    const goneSet = new Set(gone);
    const goneItems = this.base.filter((it) => goneSet.has(it.id));
    const nextText = store.applyChanges(diskText, { upserts: upserts, deletes: gone });
    const wrote = store.writePlan(this.file, nextText, diskSha);
    if (!wrote.ok) return { ok: false, code: wrote.code || 'io', file: this.file };

    // 只有确实写进文件了才记删除记录；写盘失败（比如冲突）不能留下「已删」假象
    if (gone.length) this.archiveDeleted(goneItems);

    this.applyDone(merged.items);
    this.pruneDone(merged.items, gone);
    this.base = merged.items;
    const keep = new Set();
    const localById2 = new Map(local.map((it) => [it.id, it]));
    for (const it of merged.items) {
      const mine = localById2.get(it.id);
      const wasPlan = (mine && mine.source === 'plan') || (this.planIds && this.planIds.has(it.id));
      if (wasPlan && wanted.has(it.id)) keep.add(it.id);
    }
    this.planIds = keep;
    this.writePlanIds(keep);
    return {
      ok: true,
      file: this.file,
      weekKey: this.key,
      items: merged.items.map(toRenderer),
      conflicts: merged.conflicts,
    };
  }

  writePlanIds(ids) {
    if (!this.file) return;
    try {
      const dir = path.dirname(this.file);
      const tmp = path.join(dir, PLAN_TODOS_FILE + '.tmp');
      fs.writeFileSync(tmp, JSON.stringify([...ids]), 'utf8');
      fs.renameSync(tmp, path.join(dir, PLAN_TODOS_FILE));
    } catch (err) {
      // 小账本写不进去不影响主流程
    }
  }

  readPlanIds() {
    if (!this.file) return new Set();
    const raw = readJson(path.join(path.dirname(this.file), PLAN_TODOS_FILE), []);
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  }

  /** 删除记录文件：归档/计划/删除记录/YYYY-MM-DD.md */
  deletedFile(now) {
    const day = new Date(now).toLocaleDateString('sv-SE');
    const root = this.root || store.planRoot();
    return path.join(root, '归档', '计划', '删除记录', day + '.md');
  }

  /**
   * 一键清空本周未完成：先把每一条写进删除归档（30 天内可翻），再从文件里删掉。
   * 已完成的条目不碰。
   */
  clearPending() {
    this.ensure();
    const pending = this.base.filter((it) => !it.done);
    if (!pending.length) return { ok: true, count: 0 };
    const ids = pending.map((it) => it.id).filter(Boolean);
    const text = fs.readFileSync(this.file, 'utf8');
    const nextText = store.applyChanges(text, { upserts: [], deletes: ids });
    const wrote = store.writePlan(this.file, nextText, store.sha1(text));
    if (!wrote.ok) return { ok: false, code: wrote.code || 'io', count: 0 };
    // 写成功了才记删除归档，避免冲突时留下「已删」的假记录
    this.archiveDeleted(pending);
    this.base = this.base.filter((it) => it.done);
    const goneSet = new Set(ids.map(String));
    this.planIds = new Set([...(this.planIds || [])].filter((id) => !goneSet.has(String(id))));
    this.writePlanIds(this.planIds);
    this.pruneDone(this.base, ids);
    return { ok: true, count: ids.length };
  }

  archiveDeleted(items) {
    if (!Array.isArray(items) || !items.length) return;
    const now = this.now();
    const file = this.deletedFile(now);
    const lines = items
      .filter((it) => it && it.text)
      .map((it) => {
        const due = it.dueAt ? '（原截止 ' + store.formatDue(it.dueAt, it.dueHasTime) + '）' : '';
        return '- ' + it.text + due;
      });
    if (!lines.length) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\n*$/, '\n') : '# ' + path.basename(file, '.md') + ' 删掉的计划\n';
      fs.writeFileSync(file, old + lines.join('\n') + '\n', 'utf8');
    } catch (err) {
      // 归档写不进去不挡删除
    }
  }

  /** 删除记录只留 30 天 */
  cleanupDeleted() {
    const root = this.root || store.planRoot();
    const dir = path.join(root, '归档', '计划', '删除记录');
    const cutoff = this.now() - DELETED_KEEP_DAYS * 86400000;
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      return;
    }
    for (const name of names) {
      if (!/^\d{4}-\d{2}-\d{2}\.md$/.test(name)) continue;
      const file = path.join(dir, name);
      try {
        if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
      } catch (err) {
        /* 单个删不掉就跳过 */
      }
    }
  }

  current() {
    if (!this.file) this.load();
    return {
      file: this.file,
      weekKey: this.key,
      dir: this.root || store.planRoot(),
      items: this.base.map(toRenderer),
    };
  }

  /** 需要建目录时用 */
  ensure() {
    return store.ensureDirs(this.root || undefined);
  }
}

module.exports = { PlanService, toStore, toRenderer };
