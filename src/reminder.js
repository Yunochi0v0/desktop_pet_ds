// =============================================================================
// Prompt Pet · 延时提醒（解析 + 调度）
//
// 为什么单独成文件、而不是写进 renderer.js：
//   ① 解析是一堆纯函数（中文数字、时长、钟点），放渲染进程就没法单测；
//   ② 定时必须在主进程：渲染进程在后台会被节流，锁屏一阵子回来，
//      页面的 setTimeout 会集中补发，提醒全挤在一起；
//   ③ 主进程能 showInactive 把桌宠叫出来，也能在窗口不可见时发系统通知。
//
// 这一层只做「听懂」和「记着」，不碰任何文件系统路径以外的系统能力。
// =============================================================================

'use strict';

/** 相对时间必须带「后 / 之后 / 以后」，否则「3 点」这种会被误当成提醒 */
const RELATIVE_SUFFIX_RE = /^[\s,，]*(?:之后|以后|后)/;

/** 强提醒动词：单独出现（哪怕没给时间）也值得回一句「给个时间」 */
const REMIND_VERB_STRONG_RE = /(?:提醒我|提醒一下|提醒下|叫我|通知我)/;
/** 弱提醒动词：只有和具体时间一起出现才算，避免「我记得这件事」被当成指令 */
const REMIND_VERB_WEAK_RE = /记得/;

const CN_DIGITS = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const UNIT_MS = {
  秒: 1000,
  秒钟: 1000,
  分: 60 * 1000,
  分钟: 60 * 1000,
  小时: 3600 * 1000,
  钟头: 3600 * 1000,
  天: 24 * 3600 * 1000,
};

/** 一段时长：`20分钟` / `一(个)半小时` / `半` + 单位 */
const DURATION_PART =
  '(?:(?:(?:\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十百]+)\\s*(?:个)?\\s*(?:半)?)|(?:半))\\s*(?:小时|钟头|分钟|分|秒钟|秒|天)';

/** 连续时长链：`1小时30分钟` 作为一个整体 */
const DURATION_CHAIN_RE = new RegExp(
  '(?:' + DURATION_PART + ')(?:\\s*(?:' + DURATION_PART + '))*',
  'g'
);

const DURATION_TOKEN_RE =
  /(\d+(?:\.\d+)?|[零一二两三四五六七八九十百]+)?\s*(?:个)?\s*(半)?\s*(小时|钟头|分钟|分|秒钟|秒|天)/;

const CLOCK_RE =
  /(大后天|后天|明天|今天)?\s*(上午|早上|早晨|中午|下午|傍晚|晚上|夜里|凌晨)?\s*(\d{1,2})\s*(?:[:：点时])\s*(半|\d{1,2})?\s*分?/;

const MIN_DELAY_MS = 10 * 1000;
const MAX_DELAY_MS = 7 * 24 * 3600 * 1000;
const MAX_CONTENT_LEN = 200;

// -----------------------------------------------------------------------------
// 中文数字
// -----------------------------------------------------------------------------

/**
 * 中文数字转阿拉伯数字，支持 0–999 与「半」。
 * 不计较「〇」「壹」这类写法：日常说话用不到，写了也认不出来，
 * 认不出来就交回给 AI，不会算错。
 *
 * @param {string} raw
 * @returns {number} 认不出来返回 NaN
 */
function cnToNumber(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  if (s === '半') return 0.5;

  let total = 0;
  let num = 0;
  let seen = false;

  for (const ch of s) {
    if (Object.prototype.hasOwnProperty.call(CN_DIGITS, ch)) {
      num = CN_DIGITS[ch];
      seen = true;
      continue;
    }
    if (ch === '十') {
      total += (num || 1) * 10;
      num = 0;
      seen = true;
      continue;
    }
    if (ch === '百') {
      total += (num || 1) * 100;
      num = 0;
      seen = true;
      continue;
    }
    return NaN;
  }

  if (!seen) return NaN;
  return total + num;
}

// -----------------------------------------------------------------------------
// 时长
// -----------------------------------------------------------------------------

/**
 * 把一段时长链解析成毫秒。
 * @param {string} chain 例如 `1小时30分钟`
 * @returns {number} 毫秒；解析失败返回 0
 */
function parseDurationMs(chain) {
  const s = String(chain == null ? '' : chain);
  if (!s.trim()) return 0;

  const re = new RegExp(DURATION_TOKEN_RE.source, 'g');
  let total = 0;
  let m;
  while ((m = re.exec(s))) {
    const unitMs = UNIT_MS[m[3]];
    if (!unitMs) continue;

    let amount;
    if (m[2] === '半' && !m[1]) {
      amount = 0.5;
    } else {
      const base = m[1] ? cnToNumber(m[1]) : NaN;
      if (!Number.isFinite(base)) continue;
      amount = m[2] === '半' ? base + 0.5 : base;
    }
    total += amount * unitMs;
  }
  return total;
}

/**
 * 在句子里找第一段时长，返回位置和毫秒数。
 * @param {string} text
 * @returns {{ms: number, start: number, end: number, raw: string}|null}
 */
function findDuration(text) {
  const s = String(text == null ? '' : text);
  const re = new RegExp(DURATION_CHAIN_RE.source, 'g');
  let m;
  while ((m = re.exec(s))) {
    const ms = parseDurationMs(m[0]);
    if (ms > 0) {
      return { ms, start: m.index, end: m.index + m[0].length, raw: m[0] };
    }
    if (m[0].length === 0) re.lastIndex += 1; // 理论上不会发生，防死循环
  }
  return null;
}

// -----------------------------------------------------------------------------
// 钟点
// -----------------------------------------------------------------------------

/**
 * 绝对钟点转时间戳。
 * @param {number} hour
 * @param {number} minute
 * @param {number} dayOffset 今天 0 / 明天 1 / 后天 2
 * @param {string} meridiem 上午 / 下午 / 晚上 …
 * @param {number} now
 * @returns {number}
 */
function clockToDue(hour, minute, dayOffset, meridiem, now) {
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);

  let h = hour;
  if (meridiem && /下午|傍晚|晚上|夜里/.test(meridiem) && h < 12) h += 12;
  if (meridiem && /中午/.test(meridiem) && h > 0 && h < 11) h += 12;
  if (meridiem && /凌晨/.test(meridiem) && h === 12) h = 0;

  d.setHours(h, minute, 0, 0);
  return d.getTime();
}

// -----------------------------------------------------------------------------
// 内容抽取
// -----------------------------------------------------------------------------

/** 去掉首尾标点与语气词，别让「喝水。」「喝水吧」原样存进去 */
function cleanContent(raw) {
  let s = String(raw == null ? '' : raw).trim();
  s = s.replace(/^[\s,，。.!！?？、:：;；]+/, '');
  s = s.replace(/^(?:一下|一下下)\s*/, '');
  s = s.replace(/[\s,，。.!！?？、:：;；]+$/g, '');
  s = s.replace(/(?:吧|哦|啊|呀|呢|嘛)$/u, '').trim();
  if (s.length > MAX_CONTENT_LEN) s = s.slice(0, MAX_CONTENT_LEN);
  return s;
}

/**
 * 把时间片段从句子里挖掉，剩下的就是「提醒什么」。
 * 支持「20分钟后提醒我喝水」和「提醒我喝水，20分钟后」两种语序。
 */
function extractContent(sentence, start, end) {
  const s = String(sentence == null ? '' : sentence);
  const after = s.slice(end);
  const before = s.slice(0, start);

  // ① 时间在中间/前面：「20分钟后提醒我喝水」
  const afterClean = after
    .replace(RELATIVE_SUFFIX_RE, '')
    .replace(/^[\s,，。.!！?？、:：;；]*(?:提醒我一下|提醒我|提醒一下|提醒|叫我一下|叫我|记得|通知我)?[\s,，。.!！?？、:：;；]*/u, '');
  const fromAfter = cleanContent(afterClean);
  if (fromAfter) return fromAfter;

  // ② 时间在最后：「提醒我喝水，20分钟后」
  const beforeClean = before.replace(/^(?:请|帮我|麻烦你|麻烦)\s*/u, '');
  const verb = beforeClean.match(
    /(?:提醒我一下|提醒我|提醒一下|提醒|叫我一下|叫我|记得|通知我)[\s,，。.!！?？、:：;；]*(.+)$/u
  );
  if (verb) return cleanContent(verb[1]);

  return '';
}

// -----------------------------------------------------------------------------
// 文案
// -----------------------------------------------------------------------------

/** 毫秒 → 「20 分钟」「1 小时 30 分钟」 */
function formatDelay(ms) {
  const v = Number(ms);
  if (!Number.isFinite(v) || v <= 0) return '一会儿';
  if (v < 60 * 1000) return Math.max(1, Math.round(v / 1000)) + ' 秒';

  const totalMin = Math.round(v / 60000);
  if (totalMin < 60) return totalMin + ' 分钟';

  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) return mins ? hours + ' 小时 ' + mins + ' 分钟' : hours + ' 小时';

  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? days + ' 天 ' + restHours + ' 小时' : days + ' 天';
}

/** 时间戳 → 「今天 15:30」「明天 9:00」「11月12日 9:00」 */
function formatClock(ts, now) {
  const base = now == null ? Date.now() : now;
  const d = new Date(ts);
  const today = new Date(base);
  const pad = (n) => (n < 10 ? '0' + n : String(n));
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());

  const dayStart = (x) => {
    const t = new Date(x);
    t.setHours(0, 0, 0, 0);
    return t.getTime();
  };
  const diffDays = Math.round((dayStart(ts) - dayStart(base)) / (24 * 3600 * 1000));

  if (diffDays === 0) return '今天 ' + hm;
  if (diffDays === 1) return '明天 ' + hm;
  if (diffDays === 2) return '后天 ' + hm;
  return d.getMonth() + 1 + '月' + d.getDate() + '日 ' + hm;
}

// -----------------------------------------------------------------------------
// 解析入口
// -----------------------------------------------------------------------------

const LIST_RE =
  /^(?:看看|看下|查看|说下|说一下)?\s*(?:我的|所有|全部)?\s*提醒\s*(?:列表|事项|有哪些|有什么|都有啥)?\s*[？?。!！]*$/u;
const LIST_ALT_RE = /(?:有|还)?(?:什么|哪些|几个)\s*提醒/u;
const CANCEL_ALL_RE = /(?:取消|删掉|删除|去掉|清空)\s*(?:所有|全部|都)\s*提醒/u;
const CANCEL_RE = /(?:取消|删掉|删除|去掉)\s*(?:第\s*([一二三四五六七八九十\d]+)\s*个?)?\s*提醒/u;

/**
 * 解析一句话。
 *
 * 返回值 kind：
 *   add        添加（带 text / dueAt / human / delayMs）
 *   list       查看列表
 *   cancel     取消（带 token：序号或 id；无序号时 token 为 null）
 *   cancel-all 清空
 *   ask        像提醒但缺时间/缺内容（带 reply）
 *   none       不是提醒
 *
 * @param {string} input
 * @param {number} [now]
 * @returns {object}
 */
function parse(input, now) {
  const sentence = String(input == null ? '' : input).trim();
  const base = typeof now === 'number' ? now : Date.now();
  if (!sentence) return { kind: 'none' };

  // 0) 「提醒我」是添加，不能被列表/取消的正则抢走
  const hasStrong = REMIND_VERB_STRONG_RE.test(sentence);
  const hasWeak = REMIND_VERB_WEAK_RE.test(sentence);
  const hasVerb = hasStrong || hasWeak;

  // 1) 列表 / 清空 / 取消
  if (!hasVerb && (LIST_RE.test(sentence) || LIST_ALT_RE.test(sentence))) {
    return { kind: 'list' };
  }
  if (!hasVerb && CANCEL_ALL_RE.test(sentence)) {
    return { kind: 'cancel-all' };
  }
  if (!hasVerb) {
    const cancel = sentence.match(CANCEL_RE);
    if (cancel) {
      const numRaw = cancel[1];
      const token = numRaw == null ? null : cnToNumber(numRaw);
      return { kind: 'cancel', token: Number.isFinite(token) ? token : null };
    }
  }

  // 2) 相对时间：必须带「后 / 之后 / 以后」
  const dur = findDuration(sentence);
  if (dur) {
    const tail = sentence.slice(dur.end);
    // 口语经常省掉「后」：「20 分钟提醒我喝水」也当相对时间。
    // 但只有强动词才享受这个宽容，「记得」这类弱动词仍要求和「后」同时出现。
    if ((RELATIVE_SUFFIX_RE.test(tail) || hasStrong) && hasVerb) {
      const text = extractContent(sentence, dur.start, dur.end);
      const dueAt = base + dur.ms;
      if (!text) {
        return {
          kind: 'ask',
          reply: '提醒你什么？说得具体点，比如「20 分钟后提醒我喝水」。',
        };
      }
      return {
        kind: 'add',
        mode: 'relative',
        text,
        dueAt,
        delayMs: dur.ms,
        human: formatDelay(dur.ms),
      };
    }
  }

  // 3) 绝对时间：「明天上午 9 点提醒我开会」
  const clock = sentence.match(CLOCK_RE);
  if (clock) {
    const dayWord = clock[1] || '';
    const meridiem = clock[2] || '';
    const hour = Number(clock[3]);
    const minuteRaw = clock[4];
    const minute = minuteRaw === '半' ? 30 : minuteRaw ? Number(minuteRaw) : 0;

    const dayOffset = dayWord === '明天' ? 1 : dayWord === '后天' ? 2 : dayWord === '大后天' ? 3 : 0;
    const looksLikeClock = /点|[:：时]/.test(clock[0]);
    const plausible = hour <= 24 && minute <= 59;

    if (looksLikeClock && plausible && hasVerb) {
      let dueAt = clockToDue(hour, minute, dayOffset, meridiem, base);
      // 时间已经过去、又没明确说「明天」：顺延到下一次
      if (dueAt <= base + 5000) {
        dueAt = clockToDue(hour, minute, dayOffset + 1, meridiem, base);
      }
      const cutStart = clock.index;
      const cutEnd = clock.index + clock[0].length;
      const text = extractContent(sentence, cutStart, cutEnd);
      if (!text) {
        return {
          kind: 'ask',
          reply: '提醒你什么？说得具体点，比如「明天 9 点提醒我开会」。',
        };
      }
      return {
        kind: 'add',
        mode: 'clock',
        text,
        dueAt,
        delayMs: dueAt - base,
        human: formatClock(dueAt, base),
      };
    }
  }

  // 4) 有强提醒动词但没有时间：引导一句，不猜。
  //    「记得」是弱动词：不给时间就当普通聊天，不能逢「记得」就拦。
  if (hasStrong) {
    return {
      kind: 'ask',
      reply: '要我提醒你，得给个时间：说「20 分钟后」或者「明天 9 点」。',
    };
  }

  return { kind: 'none' };
}

// -----------------------------------------------------------------------------
// 调度器
// -----------------------------------------------------------------------------

const fs = require('node:fs');
const path = require('node:path');

/**
 * 提醒调度器。
 *
 * 计时器可注入，是为了单测能用假的时钟，不用真的等 20 分钟。
 * 到期合并：同一小段时间内到点的合并成一次回调，免得连弹三条。
 */
class ReminderScheduler {
  constructor(options) {
    const opts = options || {};
    this.file = opts.file || '';
    this.onFire = typeof opts.onFire === 'function' ? opts.onFire : () => {};
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : (fn, ms) => setTimeout(fn, ms);
    this.clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : (t) => clearTimeout(t);

    this.minDelayMs = opts.minDelayMs == null ? MIN_DELAY_MS : opts.minDelayMs;
    this.maxDelayMs = opts.maxDelayMs == null ? MAX_DELAY_MS : opts.maxDelayMs;
    this.maxItems = opts.maxItems == null ? 20 : opts.maxItems;
    this.missedGraceMs = opts.missedGraceMs == null ? 24 * 3600 * 1000 : opts.missedGraceMs;
    this.flushDelayMs = opts.flushDelayMs == null ? 250 : opts.flushDelayMs;

    /** @type {Array<{id:string,text:string,dueAt:number,createdAt:number}>} */
    this.items = [];
    this.timers = new Map();
    this.pending = [];
    this.flushTimer = 0;
    this.stopped = false;
  }

  // ---------------------------------------------------------------- 持久化

  load() {
    this.items = [];
    if (!this.file) return { loaded: 0, fired: [] };

    let raw = null;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch (err) {
      if (err && err.code !== 'ENOENT') console.warn('[Reminder] 读取失败：' + err.message);
      return { loaded: 0, fired: [] };
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      console.warn('[Reminder] 存档不是合法 JSON，已忽略');
      return { loaded: 0, fired: [] };
    }

    const list = Array.isArray(parsed && parsed.items) ? parsed.items : [];
    const now = this.now();
    const expired = [];

    for (const it of list) {
      if (!it || typeof it !== 'object') continue;
      const dueAt = Number(it.dueAt);
      const text = String(it.text == null ? '' : it.text).trim();
      if (!Number.isFinite(dueAt) || !text) continue;

      const item = {
        id: String(it.id || this.makeId()),
        text: text.slice(0, MAX_CONTENT_LEN),
        dueAt,
        createdAt: Number(it.createdAt) || now,
      };

      // 过了太久的不补发，免得一开机连弹一堆陈年提醒
      if (dueAt < now - this.missedGraceMs) continue;
      // 刚过期不久的，重启后立刻补一次
      if (dueAt <= now) expired.push(item);
      else this.items.push(item);
    }

    this.items.sort((a, b) => a.dueAt - b.dueAt);
    this.scheduleAll();
    if (expired.length) {
      this.queueFire(expired);
      // 补发过的过期项从存档里清掉，否则每次重启都会再弹一次
      this.save();
    }

    return { loaded: this.items.length, fired: expired };
  }

  save() {
    if (!this.file) return false;
    const payload = JSON.stringify({ version: 1, items: this.items }, null, 2);
    const tmp = this.file + '.tmp';
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, this.file);
      return true;
    } catch (err) {
      console.warn('[Reminder] 写入失败：' + err.message);
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        /* 清理临时文件失败不影响主流程 */
      }
      return false;
    }
  }

  // ---------------------------------------------------------------- 增删查

  makeId() {
    return this.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  /**
   * @param {string} text
   * @param {number} dueAt
   * @returns {{ok:boolean, code?:string, item?:object}}
   */
  add(text, dueAt) {
    const content = String(text == null ? '' : text).trim().slice(0, MAX_CONTENT_LEN);
    const at = Number(dueAt);
    if (!content) return { ok: false, code: 'empty' };
    if (!Number.isFinite(at)) return { ok: false, code: 'invalid' };

    const delay = at - this.now();
    if (delay < this.minDelayMs) return { ok: false, code: 'too-soon' };
    if (delay > this.maxDelayMs) return { ok: false, code: 'too-far' };
    if (this.items.length >= this.maxItems) return { ok: false, code: 'full' };

    const item = { id: this.makeId(), text: content, dueAt: at, createdAt: this.now() };
    this.items.push(item);
    this.items.sort((a, b) => a.dueAt - b.dueAt);
    this.schedule(item);
    this.save();
    return { ok: true, item };
  }

  /** @param {string|number|null} token id 或 1-based 序号 */
  cancel(token) {
    if (!this.items.length) return { ok: false, code: 'empty' };
    let target = null;

    if (typeof token === 'number' && Number.isFinite(token)) {
      target = this.items[token - 1] || null;
    } else if (typeof token === 'string' && token) {
      target = this.items.find((it) => it.id === token) || null;
    } else if (token == null) {
      // 没说序号：只有一条时就不为难用户
      if (this.items.length === 1) target = this.items[0];
      else return { ok: false, code: this.items.length ? 'ambiguous' : 'empty' };
    }

    if (!target) return { ok: false, code: 'missing' };

    this.items = this.items.filter((it) => it.id !== target.id);
    this.clearOne(target.id);
    this.save();
    return { ok: true, item: target };
  }

  cancelAll() {
    const count = this.items.length;
    this.items = [];
    for (const id of Array.from(this.timers.keys())) this.clearOne(id);
    this.timers.clear();
    this.save();
    return count;
  }

  list() {
    return this.items
      .slice()
      .sort((a, b) => a.dueAt - b.dueAt)
      .map((it) => ({ id: it.id, text: it.text, dueAt: it.dueAt, createdAt: it.createdAt }));
  }

  // ---------------------------------------------------------------- 计时

  clearOne(id) {
    const timer = this.timers.get(id);
    if (timer) {
      this.clearTimer(timer);
      this.timers.delete(id);
    }
  }

  scheduleAll() {
    for (const item of this.items) this.schedule(item);
  }

  schedule(item) {
    if (this.stopped) return;
    this.clearOne(item.id);

    const delay = item.dueAt - this.now();
    if (delay <= 0) {
      this.fireNow(item);
      return;
    }

    // setTimeout 超过 2^31-1 会立刻触发；7 天的上限已经避开了，
    // 这里再兜一层，到点没真到期就重新排。
    const wait = Math.min(delay, 2 ** 31 - 1);
    const timer = this.setTimer(() => {
      this.timers.delete(item.id);
      if (this.stopped) return;
      if (this.now() < item.dueAt) {
        this.schedule(item);
        return;
      }
      this.fireNow(item);
    }, wait);
    this.timers.set(item.id, timer);
  }

  fireNow(item) {
    const still = this.items.find((it) => it.id === item.id);
    if (!still) return;
    this.items = this.items.filter((it) => it.id !== item.id);
    this.clearOne(item.id);
    this.save();
    this.queueFire([still]);
  }

  /** 到期合并：同一个 flush 窗口里的合成一次回调 */
  queueFire(items) {
    if (!items || !items.length) return;
    for (const it of items) this.pending.push(it);
    if (this.flushTimer) return;

    this.flushTimer = this.setTimer(() => {
      this.flushTimer = 0;
      const batch = this.pending;
      this.pending = [];
      if (!batch.length) return;
      try {
        this.onFire(batch);
      } catch (err) {
        console.warn('[Reminder] 回调出错：' + err.message);
      }
    }, this.flushDelayMs);
  }

  stop() {
    this.stopped = true;
    for (const id of Array.from(this.timers.keys())) this.clearOne(id);
    this.timers.clear();
    if (this.flushTimer) {
      this.clearTimer(this.flushTimer);
      this.flushTimer = 0;
    }
    this.pending = [];
  }
}

module.exports = {
  parse,
  cnToNumber,
  parseDurationMs,
  findDuration,
  formatDelay,
  formatClock,
  cleanContent,
  ReminderScheduler,
  MIN_DELAY_MS,
  MAX_DELAY_MS,
  MAX_CONTENT_LEN,
};
