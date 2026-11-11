// =============================================================================
// Prompt Pet - 每日小结（数据层）
//
// 只做三件事，一件都不碰 DOM：
//   1. 按「本地日期」切天 —— 用本地时间而不是 UTC，否则半夜 0 点到 8 点
//      在东八区会被算成前一天，小结的日期会莫名其妙差一天；
//   2. 累计当天的数字（聊了几句 / 好感涨跌 / 猜拳战绩 / 待办完成）；
//   3. 把这些数字整理成「一行一条」的结构，交给渲染层去画。
//
// 文案不在这里。她的评语、标题、落款都等作者给定稿，
// 本模块只输出 rows 与空的 comment 槽位（见 buildSummary 的 comment 字段）。
//
// [AI-GEN] 双导出：node:test 里 require，渲染进程里当 window.PetDailySummary 用。
// =============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetDailySummary = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  /** 存档键：当天累计 */
  const DAILY_KEY = 'pet_daily';
  /** 存档键：上一次「已邀请看小结」的日期，防止一天邀请多次 */
  const INVITE_KEY = 'pet_summary_invited';

  const FIELDS = ['chats', 'gameWins', 'gameLosses', 'gameDraws', 'todosDone'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** 本地日期键：2026-11-10 */
  function dayKey(ts) {
    const d = ts instanceof Date ? ts : new Date(Number(ts) || Date.now());
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** 星期几，只用中文单字（周一到周日） */
  function weekdayOf(ts) {
    const d = ts instanceof Date ? ts : new Date(Number(ts) || Date.now());
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[d.getDay()] || '';
  }

  function emptyDay(date) {
    return {
      date: date,
      chats: 0,
      gameWins: 0,
      gameLosses: 0,
      gameDraws: 0,
      todosDone: 0,
      // 好感用「起点 → 终点」而不是累计增量：中途如果用户手动改过好感，
      // 用差值算出来的涨跌才是真实的，不会被累计量骗。
      favorStart: null,
      favorEnd: null,
      firstAt: 0,
      lastAt: 0,
    };
  }

  /** 把存档里读回来的任意东西修成合法结构（旧版本 / 手改 / 损坏都能吃） */
  function normalizeDay(raw, ts) {
    const today = dayKey(ts);
    if (!raw || typeof raw !== 'object') return emptyDay(today);
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : today;
    const out = emptyDay(date);
    for (const key of FIELDS) {
      const n = Number(raw[key]);
      out[key] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
    out.favorStart = Number.isFinite(Number(raw.favorStart)) ? Number(raw.favorStart) : null;
    out.favorEnd = Number.isFinite(Number(raw.favorEnd)) ? Number(raw.favorEnd) : null;
    out.firstAt = Number.isFinite(Number(raw.firstAt)) ? Number(raw.firstAt) : 0;
    out.lastAt = Number.isFinite(Number(raw.lastAt)) ? Number(raw.lastAt) : 0;
    return out;
  }

  /**
   * 切天。
   * 返回 { day, prev }：day 是「今天」的累计（跨天时是新的空记录），
   * prev 只在跨天时是昨天那份完整数据 —— 渲染层可以据此决定要不要提一句
   * 「昨天你聊了 12 句」。
   */
  function rollDay(raw, ts) {
    const today = dayKey(ts);
    const normalized = normalizeDay(raw, ts);
    if (normalized.date === today) return { day: normalized, prev: null, changed: false };
    return { day: emptyDay(today), prev: normalized, changed: true };
  }

  /** 记一次互动。field 必须是 FIELDS 里的名字，其余一律忽略（防止写坏存档） */
  function bump(day, field, ts, amount) {
    if (!day || FIELDS.indexOf(field) < 0) return day;
    const step = Number(amount);
    day[field] = Math.max(0, (Number(day[field]) || 0) + (Number.isFinite(step) ? step : 1));
    const now = Number(ts) || Date.now();
    if (!day.firstAt) day.firstAt = now;
    day.lastAt = now;
    return day;
  }

  /** 记好感起点 / 终点。起点只在当天第一次写入时落，之后不再改 */
  function markFavor(day, favor) {
    const n = Number(favor);
    if (!day || !Number.isFinite(n)) return day;
    if (day.favorStart == null) day.favorStart = n;
    day.favorEnd = n;
    return day;
  }

  function isSameDay(a, b) {
    return String(a) === String(b);
  }

  function humanDuration(ms) {
    const total = Math.max(0, Number(ms) || 0);
    // 向下取整：59 秒不该显示成「1 分钟」（那会让「相处 1 分钟」变成一句假话）
    const minutes = Math.floor(total / 60000);
    if (minutes < 1) return '';
    if (minutes < 60) return minutes + ' 分钟';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? h + ' 小时 ' + m + ' 分钟' : h + ' 小时';
  }

  /**
   * 整理成展示用的结构。
   * 返回的 comment 是**空字符串** —— 她的评语等作者给稿，绘制层留了槽位。
   */
  function buildSummary(day, ts) {
    const d = normalizeDay(day, ts);
    const rows = [];
    const favorDelta =
      d.favorStart == null || d.favorEnd == null ? 0 : Math.round(d.favorEnd - d.favorStart);

    rows.push({ label: '聊天', value: d.chats ? d.chats + ' 句' : '没怎么说话', tone: d.chats ? '' : 'mute' });

    if (favorDelta > 0) rows.push({ label: '好感', value: '+' + favorDelta, tone: 'up' });
    else if (favorDelta < 0) rows.push({ label: '好感', value: String(favorDelta), tone: 'down' });

    const rounds = d.gameWins + d.gameLosses + d.gameDraws;
    if (rounds) {
      rows.push({
        label: '猜拳',
        value: d.gameWins + ' 胜 · ' + d.gameLosses + ' 负' + (d.gameDraws ? ' · ' + d.gameDraws + ' 平' : ''),
        tone: d.gameWins > d.gameLosses ? 'up' : d.gameWins < d.gameLosses ? 'down' : '',
      });
    }

    if (d.todosDone) rows.push({ label: '待办', value: '完成 ' + d.todosDone + ' 件', tone: 'up' });

    const span = d.firstAt && d.lastAt ? humanDuration(d.lastAt - d.firstAt) : '';
    if (span) rows.push({ label: '相处', value: span, tone: '' });

    // 星期必须跟着 d.date 走，不能跟着「现在」走：
    // 两者平时是同一天，但跨零点那一瞬间会差一天，
    // 卡片就会出现「11-09 · 周二」这种自相矛盾的日期。
    const ymd = String(d.date).split('-').map(Number);
    const weekday = ymd.length === 3
      ? weekdayOf(new Date(ymd[0], ymd[1] - 1, ymd[2]))
      : weekdayOf(ts);

    return {
      date: d.date,
      weekday: weekday,
      rows: rows,
      favorDelta: favorDelta,
      rounds: rounds,
      comment: '', // 作者文案槽位，先空着
      empty: d.chats === 0 && rounds === 0 && d.todosDone === 0,
    };
  }

  return {
    DAILY_KEY: DAILY_KEY,
    INVITE_KEY: INVITE_KEY,
    FIELDS: FIELDS,
    dayKey: dayKey,
    weekdayOf: weekdayOf,
    emptyDay: emptyDay,
    normalizeDay: normalizeDay,
    rollDay: rollDay,
    bump: bump,
    markFavor: markFavor,
    isSameDay: isSameDay,
    humanDuration: humanDuration,
    buildSummary: buildSummary,
  };
});
