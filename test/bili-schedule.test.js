'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const S = require('../src/bili/schedule');

const DAY = new Date(2026, 11, 1, 0, 0, 0).getTime();
const at = (hour, minute) => new Date(2026, 11, 1, hour, minute, 0).getTime();

test('窗口目标：wakes=1 在中点，wakes=2 在 1/3、2/3', () => {
  assert.deepEqual(
    S.wakeTargets({ start: '20:00', end: '24:00', wakes: 1 }, DAY),
    [at(22, 0)]
  );
  assert.deepEqual(
    S.wakeTargets({ start: '20:00', end: '23:00', wakes: 2 }, DAY),
    [at(21, 0), at(22, 0)]
  );
});

test('窗口结束 24:00 按 1440 分钟算，不越成 0 点', () => {
  assert.deepEqual(
    S.wakeTargets({ start: '23:00', end: '24:00', wakes: 1 }, DAY),
    [at(23, 30)]
  );
});

test('dueWake：只在该醒的时间段内命中，前后都不命中', () => {
  const settings = { windows: [{ start: '20:00', end: '24:00', wakes: 1 }] };
  assert.equal(S.dueWake(settings, { fired: [] }, at(21, 59)), null);
  const due = S.dueWake(settings, { fired: [] }, at(22, 0));
  assert.ok(due);
  assert.equal(due.windowIndex, 0);
  assert.equal(S.dueWake(settings, { fired: [] }, at(22, 20)), null);
});

test('dueWake：已触发过的目标不再命中', () => {
  const settings = { windows: [{ start: '20:00', end: '24:00', wakes: 1 }] };
  const due = S.dueWake(settings, { fired: [] }, at(22, 0));
  assert.ok(due);
  assert.equal(S.dueWake(settings, { fired: [due.key] }, at(22, 0)), null);
});

test('跨 24:00 的窗口由昨天那一天补触发', () => {
  const settings = { windows: [{ start: '23:00', end: '01:00', wakes: 1 }] };
  const due = S.dueWake(settings, { fired: [] }, at(0, 0) + 24 * 60 * 60 * 1000);
  assert.ok(due, '次日 0 点应命中昨天窗口的中点');
});

test('markFired：去重并清掉两天前的旧键', () => {
  const old = `${DAY - 3 * 24 * 60 * 60 * 1000}:0`;
  const keep = `${DAY}:0`;
  const next = S.markFired({ fired: [old, keep, keep] }, `${DAY}:1`, at(22, 0));
  assert.deepEqual(next.fired, [keep, `${DAY}:1`]);
});

test('nextWake：返回下一个还没触发的时间', () => {
  const settings = { windows: [{ start: '20:00', end: '24:00', wakes: 1 }] };
  assert.equal(S.nextWake(settings, { fired: [] }, at(21, 0)), at(22, 0));
  const key = `${at(22, 0)}:0`;
  assert.equal(S.nextWake(settings, { fired: [key] }, at(21, 0)), at(22, 0) + 24 * 60 * 60 * 1000);
});
