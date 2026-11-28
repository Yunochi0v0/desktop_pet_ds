// =============================================================================
// Prompt Pet - P0-4 文件存储层（userData/state.json）
//
// 为什么要搬出 localStorage（PRODUCT_REVIEW A3 / DECISIONS D24）：
//   file:// 页面的 localStorage 跟着 Chromium 缓存走 —— 清一次缓存，
//   聊天记录、好感度、她记得的事全没了。而「她记得你」正是这个产品的卖点。
//
// 设计要点：
//   ① **同步读**：渲染进程里的读取散落在几十处，改 async 会引出一堆竞态；
//      preload 在启动时把整个文件读进内存，之后 getItem 就是查表；
//   ② **攒着写**：写入先记在内存，120ms 内合并成一次落盘（拖拽时位置每秒写几次，
//      不合并会把磁盘写爆）；
//   ③ **一次性迁移**：构造时把 localStorage 里现有的键搬到文件里，
//      之后 localStorage 只作为「降级备份」，不再作为事实来源；
//   ④ **墓碑**：用户删掉的键记进 removed，否则下次读取又会从 localStorage
//      把旧值捞回来 —— 删除就永远删不掉。
//
// 这个模块不 require('electron')：依赖从外面注入，所以能在 node:test 里直接测。
// =============================================================================

'use strict';

/** 文件里最多留多少个键 —— 防御性上限，正常项目也就 20 来个 */
const MAX_KEYS = 400;

/**
 * @param {{
 *   load: () => object|null,          // 同步读整个存档（preload 里是 sendSync）
 *   save: (payload: object) => void,  // 异步落盘（主进程合并写）
 *   native?: Storage|null,            // localStorage：迁移来源 + 降级备份
 *   skipKeys?: string[]               // 不迁移的键（密钥走 safeStorage，不能进明文文件）
 *   now?: () => number
 * }} options
 */
function createStateStore(options) {
  const opts = options || {};
  const load = typeof opts.load === 'function' ? opts.load : () => null;
  const save = typeof opts.save === 'function' ? opts.save : () => {};
  const native = opts.native || null;
  const skipKeys = Array.isArray(opts.skipKeys) ? opts.skipKeys.slice() : [];
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const schedule = typeof opts.schedule === 'function' ? opts.schedule : null;

  /** @type {{data: Object<string,string>, removed: string[]}} */
  let state;
  try {
    state = normalize(load());
  } catch (err) {
    // 存档坏了（手改错 / 断电写了一半）也要能启动：从空状态起步，
    // 下次写入自然覆盖成合法文件。宁可丢一次数据，也不能让桌宠起不来。
    state = normalize(null);
  }

  let dirty = false;
  let timer = 0;
  let lastWriteAt = 0;
  let writeCount = 0;
  let migrated = 0;

  function normalize(raw) {
    const out = { data: {}, removed: [] };
    if (!raw || typeof raw !== 'object') return out;

    // 老格式（直接一个 key→value 对象）也认：升级不该让存档作废
    const source = raw && typeof raw.data === 'object' && raw.data ? raw.data : raw;
    for (const key of Object.keys(source)) {
      if (key === 'data' || key === 'removed' || key === 'version') continue;
      const value = source[key];
      if (typeof value === 'string') out.data[key] = value;
      else if (value != null) out.data[key] = String(value);
    }
    if (Array.isArray(raw.removed)) {
      out.removed = raw.removed.filter((k) => typeof k === 'string');
    }
    // 有墓碑的键不许留在 data 里（两份事实必须只有一个）
    for (const key of out.removed) delete out.data[key];
    return out;
  }

  function keysOf(storage) {
    const keys = [];
    if (!storage) return keys;
    try {
      if (typeof storage.length === 'number' && typeof storage.key === 'function') {
        for (let i = 0; i < storage.length; i += 1) {
          const k = storage.key(i);
          if (typeof k === 'string') keys.push(k);
        }
      } else if (typeof storage.snapshot === 'function') {
        return Object.keys(storage.snapshot() || {});
      }
    } catch (err) {
      /* 读不到就当没有 */
    }
    return keys;
  }

  /**
   * 一次性迁移：localStorage → 文件。
   * 已经有值的键不覆盖（文件是事实来源），有墓碑的也不复活。
   */
  function migrate() {
    if (!native) return;
    for (const key of keysOf(native)) {
      if (skipKeys.indexOf(key) !== -1) continue;
      if (state.removed.indexOf(key) !== -1) continue;
      if (Object.prototype.hasOwnProperty.call(state.data, key)) continue;
      let value = null;
      try {
        value = native.getItem(key);
      } catch (err) {
        value = null;
      }
      if (typeof value !== 'string') continue;
      state.data[key] = value;
      migrated += 1;
    }
    if (migrated) dirty = true;
  }

  function trim() {
    const keys = Object.keys(state.data);
    if (keys.length <= MAX_KEYS) return;
    // 超限时丢最早的键（按插入顺序），正常永远走不到这里。
    // 丢掉的键必须写墓碑：否则下一次 getItem 会从 localStorage 把它读回来，
    // trim 等于没做，还会把内存撑回上限。
    const drop = keys.slice(0, keys.length - MAX_KEYS);
    for (const key of drop) {
      delete state.data[key];
      if (state.removed.indexOf(key) === -1) state.removed.push(key);
      mirrorToNative(key, null);
    }
  }

  function payload() {
    return {
      version: 1,
      updatedAt: now(),
      data: Object.assign({}, state.data),
      removed: state.removed.slice()
    };
  }

  function flushNow() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (!dirty) return false;
    dirty = false;
    lastWriteAt = now();
    writeCount += 1;
    try {
      save(payload());
      return true;
    } catch (err) {
      // 落盘失败要标记回 dirty，下一次写入再试，不能当成功了
      dirty = true;
      return false;
    }
  }

  function scheduleFlush() {
    if (timer) return;
    if (schedule) {
      timer = schedule(() => {
        timer = 0;
        flushNow();
      });
      return;
    }
    if (typeof setTimeout !== 'function') {
      flushNow();
      return;
    }
    timer = setTimeout(() => {
      timer = 0;
      flushNow();
    }, 120);
  }

  function markDirty() {
    dirty = true;
    trim();
    scheduleFlush();
  }

  /** 从 localStorage 同步一份备份（降级用：文件写失败时至少还有它） */
  function mirrorToNative(key, value) {
    if (!native) return;
    try {
      if (value === null) native.removeItem(key);
      else native.setItem(key, value);
    } catch (err) {
      /* 降级备份失败不影响主流程 */
    }
  }

  migrate();
  // 迁移出来的数据必须尽快落盘：否则用户迁移完立刻退出，
  // localStorage 一被清又回到原点（这次迁移就白做了）。
  if (migrated) markDirty();

  return {
    /** 是否有可用的持久层：文件读取成功，或者至少有 localStorage */
    available: true,

    getItem(key) {
      const k = String(key);
      if (state.removed.indexOf(k) !== -1) return null;
      if (Object.prototype.hasOwnProperty.call(state.data, k)) return state.data[k];

      // 没搬过来的键（skipKeys / 迁移之后才出现的）→ 退一步问 localStorage
      if (!native) return null;
      let value = null;
      try {
        value = native.getItem(k);
      } catch (err) {
        value = null;
      }
      if (typeof value === 'string') {
        state.data[k] = value;
        markDirty();
        return value;
      }
      return null;
    },

    setItem(key, value) {
      const k = String(key);
      const text = value == null ? '' : String(value);
      state.data[k] = text;
      state.removed = state.removed.filter((x) => x !== k);
      mirrorToNative(k, text);
      markDirty();
      return true;
    },

    removeItem(key) {
      const k = String(key);
      delete state.data[k];
      if (state.removed.indexOf(k) === -1) state.removed.push(k);
      mirrorToNative(k, null);
      markDirty();
      return true;
    },

    /** 删除某个前缀下的全部键（模型被删时清理 model:<id>:*）。 */
    deletePrefix(prefix) {
      const p = String(prefix || '');
      if (!p) return 0;
      let count = 0;
      for (const key of Object.keys(state.data)) {
        if (!key.startsWith(p)) continue;
        delete state.data[key];
        if (state.removed.indexOf(key) === -1) state.removed.push(key);
        mirrorToNative(key, null);
        count += 1;
      }
      if (count) markDirty();
      return count;
    },

    /** 当前全部键值（导出 / 排查用），返回副本 */
    snapshot() {
      return Object.assign({}, state.data);
    },

    /**
     * 用一份外部数据整体替换（导入人格用）。
     * 默认只覆盖 payload 里出现的键；replace=true 时先把本地业务键清空。
     */
    replaceAll(obj, replace) {
      if (!obj || typeof obj !== 'object') return false;
      if (replace === true) {
        for (const key of Object.keys(state.data)) {
          delete state.data[key];
          if (state.removed.indexOf(key) === -1) state.removed.push(key);
        }
      }
      for (const key of Object.keys(obj)) {
        if (key === 'version' || key === 'updatedAt') continue;
        const value = obj[key];
        if (value == null) continue;
        state.data[key] = String(value);
        state.removed = state.removed.filter((x) => x !== key);
      }
      markDirty();
      return true;
    },

    /** 立刻落盘（退出前 / 导出前 / 换屏后调用） */
    flush: flushNow,

    /** 自检信息：迁移了多少、写了几次、最后写入时间 */
    stats() {
      return {
        keys: Object.keys(state.data).length,
        removed: state.removed.length,
        migrated,
        writeCount,
        lastWriteAt,
        dirty
      };
    }
  };
}

module.exports = { createStateStore, MAX_KEYS };
