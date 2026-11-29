const test = require('node:test');
const assert = require('node:assert');
const WeekCompletion = require('../src/week-completion');

const now = new Date(2026, 10, 29, 21, 0, 0); // 2026-11-29 周日，本周一 11-23

function ts(y, m, d, h, min) {
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0).getTime();
}

test('时间块勾选算进本周完成，按 doneAt 分桶', () => {
  const schedule = {
    days: [{ date: '2026-11-25', blocks: [{ start: '10:00', task: '写作业', done: true, doneAt: ts(2026, 11, 25, 10, 30) }] }],
  };
  const res = WeekCompletion.buckets([], schedule, now);
  assert.equal(res.total, 1);
  assert.equal(res.values[2], 1);
});

test('老时间块没有 doneAt 时按排期当天算', () => {
  const schedule = {
    days: [{ date: '2026-11-29', blocks: [{ start: '10:00', task: '看书', done: true }] }],
  };
  const res = WeekCompletion.buckets([], schedule, now);
  assert.equal(res.total, 1);
  assert.equal(res.values[6], 1);
});

test('时间块和它生成的 plan 待办只算一次', () => {
  const schedule = {
    days: [{ date: '2026-11-23', blocks: [{ start: '19:30', task: '写作业', done: true, todoId: 'p1', doneAt: ts(2026, 11, 23, 20, 0) }] }],
  };
  const items = [{ id: 'p1', source: 'plan', completed: true, completedAt: ts(2026, 11, 23, 20, 0), text: '写作业：正文' }];
  const res = WeekCompletion.buckets(items, schedule, now);
  assert.equal(res.total, 1);
  assert.equal(res.values[0], 1);
});

test('没有时间块的 plan 待办照常算；时间块没勾时待办也算', () => {
  const schedule = {
    days: [{ date: '2026-11-24', blocks: [{ start: '19:30', task: '写作业', done: false }] }],
  };
  const items = [
    { id: 'p1', source: 'plan', completed: true, completedAt: ts(2026, 11, 24, 20, 0), text: '写作业：正文' },
    { id: 'p2', source: 'plan', completed: true, completedAt: ts(2026, 11, 26, 9, 0), text: '另一件事' },
  ];
  const res = WeekCompletion.buckets(items, schedule, now);
  assert.equal(res.total, 2);
  assert.equal(res.values[1], 1);
  assert.equal(res.values[3], 1);
});

test('本周之外的完成不计入', () => {
  const schedule = {
    days: [{ date: '2026-11-22', blocks: [{ start: '10:00', task: '上周', done: true, doneAt: ts(2026, 11, 22, 10, 0) }] }],
  };
  const items = [{ id: 'x', completed: true, completedAt: ts(2026, 11, 30, 0, 30), text: '下周' }];
  const res = WeekCompletion.buckets(items, schedule, now);
  assert.equal(res.total, 0);
});

test('手动待办和时间块文本/时间相同时也只算一次', () => {
  const schedule = {
    days: [{ date: '2026-11-25', blocks: [{ start: '10:00', task: '写作业', done: true, doneAt: ts(2026, 11, 25, 10, 30) }] }],
  };
  const items = [{ id: 'm1', source: 'manual', completed: true, completedAt: ts(2026, 11, 25, 10, 30), dueAt: ts(2026, 11, 25, 10, 0), text: '写作业' }];
  const res = WeekCompletion.buckets(items, schedule, now);
  assert.equal(res.total, 1);
  assert.equal(res.blockTotal, 1);
  assert.equal(res.todoTotal, 0);
});

test('返回计划段数和待办件数，便于拆开显示', () => {
  const schedule = {
    days: [{ date: '2026-11-25', blocks: [{ start: '10:00', task: '写作业', done: true, doneAt: ts(2026, 11, 25, 10, 30) }] }],
  };
  const items = [{ id: 't1', source: 'manual', completed: true, completedAt: ts(2026, 11, 26, 9, 0), text: '别的事' }];
  const res = WeekCompletion.buckets(items, schedule, now);
  assert.equal(res.total, 2);
  assert.equal(res.blockTotal, 1);
  assert.equal(res.todoTotal, 1);
});
