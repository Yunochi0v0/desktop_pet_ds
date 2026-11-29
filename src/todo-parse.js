// =============================================================================
// Prompt Pet · 待办的一句话解析
//
// 输入「明天下午三点交报告」「周五前回邮件」「11-30 18:00 交周报」「!0 修 bug」，
// 输出「文字 + 截止时间 + 优先级」。和提醒解析（src/reminder.js）分开：
//   · 提醒必须带「提醒我」才动手；待办不用，用户是在记事情，不是在命令；
//   · 待办允许「只有日期没有时刻」，表示那天结束前做完。
//
// 纯函数，不碰 DOM、不读时钟以外的状态。所有时间都按本地时区算。
// =============================================================================

'use strict';

(function (root) {

const CN_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const WEEK_INDEX = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };

const DUE_MARK_RE = /\s+@(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\s*$/;
const PRIO_MARK_RE = /\s+!([0-3])\s*$/;
const DAY_RE = /(今天|明天|后天|大后天)/;
const WEEK_RE = /(下下个?周|下个?周|本周|这周|周|星期)([一二三四五六日天1-7])/;
const MONTH_DAY_RE = /(\d{1,2})月(\d{1,2})[日号]/;
const ISO_RE = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;
const CLOCK_RE = /(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})\s*[点时:：]\s*(半|\d{1,2}|[一二三四五六七八九十]{1,3})?\s*分?/;

function cnNumber(raw) {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '十') return 10;
  const m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/);
  if (m) return (m[1] ? CN_DIGITS[m[1]] : 1) * 10 + (m[2] ? CN_DIGITS[m[2]] : 0);
  if (s.length === 1 && CN_DIGITS[s] != null) return CN_DIGITS[s];
  return NaN;
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfDay(ts) {
  const d = new Date(ts);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/** 合法的年月日 → 当天 00:00；2 月 31 日这种返回 0 */
function dayStartOf(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return 0;
  if (month < 1 || month > 12 || day < 1 || day > 31) return 0;
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return 0;
  return d.getTime();
}

function weekdayOf(ts) {
  const d = new Date(ts).getDay();
  return d === 0 ? 7 : d;
}

/** 把「下午三点」这类换成一个当天 0—23 的小时数 */
function applyMeridiem(hour, meridiem) {
  if (!meridiem) return hour;
  if (meridiem === '凌晨') return hour === 12 ? 0 : hour;
  if (meridiem === '早上' || meridiem === '早晨' || meridiem === '上午') return hour;
  if (meridiem === '中午') return hour < 11 ? hour + 12 : hour;
  // 下午 / 傍晚 / 晚上
  if (hour < 12) return hour + 12;
  return hour;
}

/**
 * @param {string} input
 * @param {number} [now]
 * @returns {{text:string, dueAt:number, dueHasTime:boolean, priority:number|null}}
 *          dueAt 为 0 表示没有截止；priority 为 null 表示没写，交给上层用默认值。
 */
function parse(input, now) {
  let text = String(input == null ? '' : input).trim();
  const base = typeof now === 'number' ? now : Date.now();
  const out = { text: '', dueAt: 0, dueHasTime: false, priority: null };

  // 1) 行尾显式标记：!0 与 @2026-11-30 18:00
  let m = text.match(PRIO_MARK_RE);
  if (m) {
    out.priority = Number(m[1]);
    text = text.slice(0, m.index).trim();
  }
  m = text.match(DUE_MARK_RE);
  if (m) {
    const [y, mo, d] = m[1].split('-').map(Number);
    const dayTs = dayStartOf(y, mo, d);
    if (dayTs) {
      if (m[2]) {
        const [hh, mm] = m[2].split(':').map(Number);
        if (hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
          const dt = new Date(dayTs);
          dt.setHours(hh, mm, 0, 0);
          out.dueAt = dt.getTime();
          out.dueHasTime = true;
          text = text.slice(0, m.index).trim();
        }
      } else {
        out.dueAt = endOfDay(dayTs);
        out.dueHasTime = false;
        text = text.slice(0, m.index).trim();
      }
    }
    // 非法日期/时间不吞掉原文，留给用户自己改
  }

  // 2) 日期：今天/明天/后天、周几、几月几号、2026-11-30
  let dayTs = 0; // 当天 00:00
  let explicitDay = false;
  const day = text.match(DAY_RE);
  if (day) {
    const offset = day[1] === '明天' ? 1 : day[1] === '后天' ? 2 : day[1] === '大后天' ? 3 : 0;
    dayTs = startOfDay(base) + offset * 24 * 3600 * 1000;
    explicitDay = true;
    text = (text.slice(0, day.index) + ' ' + text.slice(day.index + day[0].length)).trim();
  } else {
    const week = text.match(WEEK_RE);
    if (week) {
      const target = WEEK_INDEX[week[2]];
      if (target) {
        const today = weekdayOf(base);
        let delta = (target - today + 7) % 7;
        if (week[1].indexOf('下') >= 0) delta += 7;
        if (week[1].indexOf('下下') >= 0) delta += 7;
        if (delta === 0 && !/(本周|这周)/.test(week[1])) delta = 7;
        dayTs = startOfDay(base) + delta * 24 * 3600 * 1000;
        explicitDay = true;
        text = (text.slice(0, week.index) + ' ' + text.slice(week.index + week[0].length)).trim();
      }
    } else {
      const md = text.match(MONTH_DAY_RE);
      const iso = md ? null : text.match(ISO_RE);
      if (md) {
        const mo = Number(md[1]);
        const d = Number(md[2]);
        const year = new Date(base).getFullYear();
        let ts = dayStartOf(year, mo, d);
        if (ts && ts < startOfDay(base)) ts = dayStartOf(year + 1, mo, d);
        if (ts) {
          dayTs = ts;
          explicitDay = true;
          text = (text.slice(0, md.index) + ' ' + text.slice(md.index + md[0].length)).trim();
        }
      } else if (iso) {
        const ts = dayStartOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
        if (ts) {
          dayTs = ts;
          explicitDay = true;
          text = (text.slice(0, iso.index) + ' ' + text.slice(iso.index + iso[0].length)).trim();
        }
      }
    }
  }

  // 3) 时刻：下午三点 / 18:00 / 9 点
  const clock = text.match(CLOCK_RE);
  if (clock) {
    const meridiem = clock[1] || '';
    const hour = applyMeridiem(cnNumber(clock[2]), meridiem);
    const minute = clock[3] === '半' ? 30 : clock[3] ? cnNumber(clock[3]) : 0;
    if (Number.isFinite(hour) && Number.isFinite(minute) && hour >= 0 && hour < 24 && minute >= 0 && minute < 60) {
      if (explicitDay) {
        const dt = new Date(dayTs);
        dt.setHours(hour, minute, 0, 0);
        out.dueAt = dt.getTime();
      } else {
        const candidate = new Date(startOfDay(base));
        candidate.setHours(hour, minute, 0, 0);
        out.dueAt = candidate.getTime();
        // 没说哪天、时间已过 → 明天
        if (out.dueAt <= base + 60 * 1000) out.dueAt += 24 * 3600 * 1000;
      }
      out.dueHasTime = true;
      text = (text.slice(0, clock.index) + ' ' + text.slice(clock.index + clock[0].length)).trim();
    }
  }

  // 4) 只有日期：那天结束前做完
  if (!out.dueAt && explicitDay) {
    out.dueAt = endOfDay(dayTs);
    out.dueHasTime = false;
  }

  // 5) 收拾文字：去掉「前 / 之前 / 截止」这类尾巴
  out.text = text
    .replace(/^[\s,，。;；:：]+/, '')
    .replace(/[\s,，。;；:：]+$/, '')
    .replace(/(?:之前|以前|前)$/, '')
    .replace(/^前\s*/, '')
    .replace(/\s*@\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!out.text) out.text = String(input == null ? '' : input).trim();

  return out;
}

/** 给界面看的截止文案：今天 18:00 / 明天 10:00 / 11-30 / 2027-01-02 */
function formatDue(dueAt, hasTime, now) {
  if (!dueAt) return '';
  const base = typeof now === 'number' ? now : Date.now();
  const d = new Date(dueAt);
  const pad = (n) => String(n).padStart(2, '0');
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  const startToday = startOfDay(base);
  const dayDiff = Math.round((startOfDay(dueAt) - startToday) / 86400000);
  if (hasTime) {
    if (dayDiff === 0) return '今天 ' + hm;
    if (dayDiff === 1) return '明天 ' + hm;
    if (dayDiff === -1) return '昨天 ' + hm;
  } else {
    if (dayDiff === 0) return '今天';
    if (dayDiff === 1) return '明天';
  }
  const md = pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  if (d.getFullYear() !== new Date(base).getFullYear()) {
    return d.getFullYear() + '-' + md;
  }
  return hasTime ? md + ' ' + hm : md;
}

  const api = { parse, formatDue, cnNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TodoParse = api;
})(typeof window !== 'undefined' ? window : globalThis);
