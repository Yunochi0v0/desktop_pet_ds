const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, formatDue } = require('../src/todo-parse');

// 2026-11-29 是周日，本地时间 15:00
const NOW = new Date(2026, 10, 29, 15, 0, 0).getTime();

test('明天下午三点：抽文字与时间', () => {
  const r = parse('明天下午三点交报告', NOW);
  assert.equal(r.text, '交报告');
  assert.equal(r.dueHasTime, true);
  const d = new Date(r.dueAt);
  assert.equal(d.getDate(), 30);
  assert.equal(d.getHours(), 15);
});

test('周五前：只有日期，算到当天结束', () => {
  const r = parse('周五前回邮件', NOW);
  assert.equal(r.text, '回邮件');
  assert.equal(r.dueHasTime, false);
  const d = new Date(r.dueAt);
  assert.equal(d.getDay(), 5); // 周五
  assert.equal(d.getHours(), 23);
});

test('行尾 @ 与 ! 优先级', () => {
  const r = parse('交周报 @2026-11-30 18:00 !0', NOW);
  assert.equal(r.text, '交周报');
  assert.equal(r.priority, 0);
  assert.equal(new Date(r.dueAt).getHours(), 18);
});

test('没说哪天、时间已过：顺延到明天', () => {
  const r = parse('九点吃早饭', NOW);
  const d = new Date(r.dueAt);
  assert.equal(d.getDate(), 30);
  assert.equal(d.getHours(), 9);
});

test('11月30日：跨年也能算', () => {
  const r = parse('12月2日体检', NOW);
  const d = new Date(r.dueAt);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 2);
  assert.equal(d.getHours(), 23);
});

test('没有时间信息时原样返回', () => {
  const r = parse('给鱼换水', NOW);
  assert.equal(r.text, '给鱼换水');
  assert.equal(r.dueAt, 0);
  assert.equal(r.priority, null);
});

test('formatDue：今天/明天/日期', () => {
  const today = new Date(2026, 10, 29, 18, 0).getTime();
  assert.equal(formatDue(today, true, NOW), '今天 18:00');
  const next = new Date(2026, 10, 30, 10, 0).getTime();
  assert.equal(formatDue(next, true, NOW), '明天 10:00');
  const later = new Date(2026, 11, 2, 0, 0).getTime();
  assert.equal(formatDue(later, false, NOW), '12-02');
});

test('非法日期/时刻不吞原文，也不滚到别的日子', () => {
  const badDate = parse('2月31日交报告', NOW);
  assert.equal(badDate.dueAt, 0);
  assert.match(badDate.text, /2月31日/);

  const badClock = parse('明天 25:00 交报告', NOW);
  const badDay = new Date(badClock.dueAt);
  assert.equal(badDay.getDate(), 30);
  assert.equal(badDay.getHours(), 23, '非法时刻只按日期处理，不滚到别的小时');
  assert.match(badClock.text, /25:00/);

  const badMark = parse('交报告 @2026-02-31 25:00', NOW);
  assert.equal(badMark.dueAt, 0);
  assert.match(badMark.text, /@2026-02-31/);
});
