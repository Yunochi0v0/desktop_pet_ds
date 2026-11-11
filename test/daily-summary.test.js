'use strict';

// 每日小结的判据很简单：日期不能串、数字不能丢、空的一天不能画成一张假账单。
// 这里只测数据层（daily-summary.js），DOM 部分靠实机看。

const test = require('node:test');
const assert = require('node:assert');

const Daily = require('../src/daily-summary.js');

/** 造一个固定时刻，避免测试跑在半夜时踩到时区边界 */
function at(y, m, d, h, min) {
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
}

test('dayKey 用本地日期，不跨时区串天', () => {
  // 本地时间 00:30 —— 如果实现里用了 toISOString()，东八区会退到前一天
  const ts = at(2026, 11, 10, 0, 30);
  assert.strictEqual(Daily.dayKey(ts), '2026-11-10');
  assert.strictEqual(Daily.dayKey(at(2026, 1, 5, 23, 59)), '2026-01-05');
});

test('rollDay：同一天原样返回，数字全保留', () => {
  const day = { date: '2026-11-10', chats: 7, gameWins: 3, favorStart: 50, favorEnd: 55 };
  const out = Daily.rollDay(day, at(2026, 11, 10, 15));
  assert.strictEqual(out.changed, false);
  assert.strictEqual(out.prev, null);
  assert.strictEqual(out.day.chats, 7);
  assert.strictEqual(out.day.gameWins, 3);
});

test('rollDay：跨天开新的一天，并把昨天完整交出来', () => {
  const day = { date: '2026-11-09', chats: 12, todosDone: 2, favorStart: 50, favorEnd: 56 };
  const out = Daily.rollDay(day, at(2026, 11, 10, 9));
  assert.strictEqual(out.changed, true);
  assert.strictEqual(out.day.date, '2026-11-10');
  assert.strictEqual(out.day.chats, 0);
  assert.strictEqual(out.prev.chats, 12, '昨天那份不能被清掉');
  assert.strictEqual(out.prev.date, '2026-11-09');
});

test('rollDay：存档损坏 / 空值时从空的一天起步，不抛错', () => {
  for (const bad of [null, undefined, 'x', 42, [], { date: '不是日期' }]) {
    const out = Daily.rollDay(bad, at(2026, 11, 10, 12));
    assert.strictEqual(out.day.date, '2026-11-10');
    assert.strictEqual(out.day.chats, 0);
  }
});

test('bump：只累加白名单字段，负数夹到 0，并记录首末时间', () => {
  const day = Daily.emptyDay('2026-11-10');
  Daily.bump(day, 'chats', 1000, 1);
  Daily.bump(day, 'chats', 2000, 1);
  Daily.bump(day, 'todosDone', 3000, -5); // 不能变成负数
  Daily.bump(day, 'evilKey', 4000, 9); // 不在白名单：直接忽略

  assert.strictEqual(day.chats, 2);
  assert.strictEqual(day.todosDone, 0);
  assert.strictEqual(day.evilKey, undefined);
  assert.strictEqual(day.firstAt, 1000);
  assert.strictEqual(day.lastAt, 3000);
});

test('markFavor：起点只写第一次，终点每次都更新', () => {
  const day = Daily.emptyDay('2026-11-10');
  Daily.markFavor(day, 50);
  Daily.markFavor(day, 57);
  Daily.markFavor(day, 61);
  assert.strictEqual(day.favorStart, 50);
  assert.strictEqual(day.favorEnd, 61);
});

test('buildSummary：数字都在，好感涨跌按差值算', () => {
  const day = {
    date: '2026-11-10',
    chats: 9,
    gameWins: 4,
    gameLosses: 1,
    gameDraws: 2,
    todosDone: 2,
    favorStart: 50,
    favorEnd: 58,
    firstAt: at(2026, 11, 10, 9).getTime(),
    lastAt: at(2026, 11, 10, 23).getTime(),
  };
  const s = Daily.buildSummary(day, at(2026, 11, 10, 23, 30));

  assert.strictEqual(s.date, '2026-11-10');
  assert.strictEqual(s.favorDelta, 8);
  assert.strictEqual(s.empty, false);
  assert.strictEqual(s.comment, '', '评语槽位必须为空 —— 文案等作者给');

  const byLabel = Object.fromEntries(s.rows.map((r) => [r.label, r.value]));
  assert.strictEqual(byLabel['聊天'], '9 句');
  assert.strictEqual(byLabel['好感'], '+8');
  assert.strictEqual(byLabel['猜拳'], '4 胜 · 1 负 · 2 平');
  assert.strictEqual(byLabel['待办'], '完成 2 件');
  assert.strictEqual(byLabel['相处'], '14 小时');
});

test('buildSummary：好感掉了要显示负号，而不是绝对值', () => {
  const s = Daily.buildSummary({ date: '2026-11-10', chats: 1, favorStart: 60, favorEnd: 52 }, at(2026, 11, 10, 20));
  const favor = s.rows.find((r) => r.label === '好感');
  assert.strictEqual(favor.value, '-8');
  assert.strictEqual(favor.tone, 'down');
});

test('buildSummary：什么都没干的一天标成 empty，自动邀请据此跳过', () => {
  const s = Daily.buildSummary(Daily.emptyDay('2026-11-10'), at(2026, 11, 10, 22));
  assert.strictEqual(s.empty, true);
  // 只应有「聊天：没怎么说话」这一行，不出现好感 / 猜拳 / 待办
  assert.strictEqual(s.rows.length, 1);
  assert.strictEqual(s.rows[0].value, '没怎么说话');
});

test('humanDuration：不足一分钟不显示，超过一小时带小时', () => {
  assert.strictEqual(Daily.humanDuration(30 * 1000), '');
  assert.strictEqual(Daily.humanDuration(45 * 60 * 1000), '45 分钟');
  assert.strictEqual(Daily.humanDuration(60 * 60 * 1000), '1 小时');
  assert.strictEqual(Daily.humanDuration(75 * 60 * 1000), '1 小时 15 分钟');
});

test('weekdayOf：星期几用中文单字，且与本地日期一致', () => {
  // 2026-11-10 是周二
  assert.strictEqual(Daily.weekdayOf(at(2026, 11, 10, 12)), '周二');
  assert.strictEqual(Daily.weekdayOf(at(2026, 11, 15, 12)), '周日');
});
