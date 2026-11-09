'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const focus = require('../src/hall/focus');

const T0 = 1_700_000_000_000;

test('start 建立一轮 25 分钟的专注', () => {
  const s = focus.start(25, T0);
  assert.equal(s.phase, 'work');
  assert.equal(s.durationMs, 25 * 60000);
  assert.equal(focus.remaining(s, T0), 25 * 60000);
  assert.equal(s.paused, false);
});

test('分钟数被夹在 1–180 之间', () => {
  assert.equal(focus.clampMinutes(0), 1);
  assert.equal(focus.clampMinutes(-5), 1);
  assert.equal(focus.clampMinutes(999), 180);
  assert.equal(focus.clampMinutes('abc'), focus.DEFAULT_MINUTES);
  assert.equal(focus.clampMinutes(50.4), 50);
});

test('暂停后剩余时间不再走，恢复后继续', () => {
  let s = focus.start(10, T0);
  s = focus.pause(s, T0 + 60000);
  assert.equal(s.paused, true);
  assert.equal(focus.remaining(s, T0 + 5 * 60000), 9 * 60000);

  s = focus.resume(s, T0 + 5 * 60000);
  assert.equal(s.paused, false);
  assert.equal(focus.remaining(s, T0 + 6 * 60000), 8 * 60000);
});

test('到点从 work 切到 5 分钟休息，并记一轮', () => {
  const s0 = focus.start(25, T0);
  const before = focus.tick(s0, T0 + 25 * 60000 - 1);
  assert.equal(before.phase, 'work');

  const s1 = focus.tick(s0, T0 + 25 * 60000);
  assert.equal(s1.phase, 'break');
  assert.equal(s1.rounds, 1);
  assert.equal(focus.remaining(s1, T0 + 25 * 60000), focus.BREAK_MS);

  const s2 = focus.tick(s1, T0 + 30 * 60000);
  assert.equal(s2.phase, 'idle');
  assert.equal(s2.rounds, 1);
});

test('暂停期间即使时间到了也不推进', () => {
  let s = focus.start(5, T0);
  s = focus.pause(s, T0 + 60000);
  assert.equal(focus.tick(s, T0 + 60 * 60000).phase, 'work');
});

test('跳过休息直接回到 idle，轮数保留', () => {
  const s = focus.tick(focus.start(1, T0), T0 + 60000);
  const skipped = focus.skipBreak(s, T0 + 70000);
  assert.equal(skipped.phase, 'idle');
  assert.equal(skipped.rounds, 1);
});

test('snapshot 输出进度与剩余时间', () => {
  const s = focus.start(10, T0);
  const snap = focus.snapshot(s, T0 + 2.5 * 60000);
  assert.equal(snap.phase, 'work');
  assert.equal(snap.progress, 0.25);
  assert.equal(snap.remainingMs, 7.5 * 60000);
});

test('formatClock 按需显示小时', () => {
  assert.equal(focus.formatClock(0), '0:00');
  assert.equal(focus.formatClock(65_000), '1:05');
  assert.equal(focus.formatClock(25 * 60000), '25:00');
  assert.equal(focus.formatClock(3_723_000), '1:02:03');
});
