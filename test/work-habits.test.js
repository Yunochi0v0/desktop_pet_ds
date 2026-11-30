'use strict';

// 跨模型共享的完成证据：只记真实完成，只在排计划时读。
// 这些规则写错，不同桌宠就会各排各的，或者把「完成过」记成永久事实。

const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/work-habits');

const now = new Date(2026, 10, 30, 22, 0, 0).getTime(); // 2026-11-30 周一
const hour = 60 * 60 * 1000;

function ts(day, h, min) {
  return new Date(2026, 10, day, h || 0, min || 0, 0, 0).getTime();
}

function todo(over) {
  return Object.assign({
    kind: 'todo',
    title: '改论文第三章',
    at: ts(30, 10, 0),
    dueAt: ts(30, 12, 0),
    createdAt: ts(30, 8, 0),
    dueHasTime: true,
    priority: 1,
    source: 'manual',
  }, over || {});
}

test('追加：同一 ref 幂等覆盖，按时间排序', () => {
  let raw = '[]';
  let out = H.append(raw, todo({ ref: 'todo:a' }), now);
  assert.equal(out.changed, true);
  assert.equal(out.items.length, 1);
  raw = out.raw;
  out = H.append(raw, todo({ ref: 'todo:a', at: ts(30, 15, 0) }), now);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].at, ts(30, 15, 0));
  out = H.append(out.raw, todo({ ref: 'todo:b', at: ts(29, 9, 0) }), now);
  assert.deepEqual(out.items.map((x) => x.ref), ['todo:b', 'todo:a']);
});

test('追加：坏数据忽略；超过上限只留最近的', () => {
  let out = H.append('[]', null, now);
  assert.equal(out.changed, false);
  out = H.append('[]', todo({ ref: 'todo:a', at: ts(27, 9, 0) }), now, 2);
  out = H.append(out.raw, todo({ ref: 'todo:b', at: ts(28, 9, 0) }), now, 2);
  out = H.append(out.raw, todo({ ref: 'todo:c', at: ts(29, 9, 0) }), now, 2);
  assert.equal(out.items.length, 2);
  assert.deepEqual(out.items.map((x) => x.ref), ['todo:b', 'todo:c']);
});

test('取消勾选：按 ref 撤掉证据', () => {
  let out = H.append('[]', todo({ ref: 'todo:a' }), now);
  const removed = H.remove(out.raw, 'todo:a');
  assert.equal(removed.changed, true);
  assert.equal(removed.items.length, 0);
  assert.equal(H.remove(removed.raw, 'todo:a').changed, false);
});

test('汇总：完成时段、按时率、提前量、象限', () => {
  let raw = '[]';
  const rows = [
    todo({ ref: 'todo:a', at: ts(30, 10, 0), dueAt: ts(30, 12, 0), createdAt: ts(30, 8, 0), priority: 0 }),
    todo({ ref: 'todo:b', at: ts(29, 19, 0), dueAt: ts(29, 18, 0), createdAt: ts(28, 9, 0), priority: 1 }),
    todo({ ref: 'todo:c', at: ts(28, 9, 30), dueAt: 0, createdAt: 0, priority: 1 }),
    { kind: 'plan', title: '读文献', at: ts(30, 20, 0), dueAt: ts(30, 20, 0), createdAt: 0, priority: 1, source: 'plan', ref: 'plan:x' },
  ];
  rows.forEach((r) => { raw = H.append(raw, r, now).raw; });
  const s = H.summarize(raw, now);
  assert.equal(s.total, 4);
  assert.equal(s.todoCount, 3);
  assert.equal(s.planCount, 1);
  assert.equal(s.activeDays, 3);
  assert.equal(s.withDue, 3);
  assert.equal(s.onTime, 2); // 10:00 在 12:00 前；20:00 在 20:30 宽限内；19:00 已超 18:00
  assert.equal(s.onTimeRate, 67);
  assert.ok(s.leadMedianHours > 0);
  assert.ok(s.promptLine.includes('最近 28 天完成 4 件'));
  assert.ok(s.promptLine.includes('按时'));
  assert.ok(!s.promptLine.includes('改论文第三章'), 'prompt 只放聚合，不把具体任务名带进别的模型');
});

test('汇总：没有记录时明确说没有，不编造习惯', () => {
  const s = H.summarize('[]', now);
  assert.equal(s.total, 0);
  assert.equal(s.onTimeRate, 0);
  assert.ok(s.promptLine.includes('还没有'));
});

test('汇总：28 天外的记录不计入', () => {
  let raw = H.append('[]', todo({ ref: 'todo:old', at: ts(1, 10, 0) }), now).raw;
  raw = H.append(raw, todo({ ref: 'todo:new', at: ts(30, 10, 0) }), now).raw;
  const s = H.summarize(raw, now);
  assert.equal(s.total, 1);
  assert.equal(s.todoCount, 1);
});

test('汇总：同一件事的待办与关联时间块只算一次', () => {
  let raw = '[]';
  raw = H.append(raw, todo({ ref: 'todo:p1', at: ts(30, 10, 0) }), now).raw;
  raw = H.append(raw, {
    kind: 'plan', title: '改论文第三章', at: ts(30, 10, 0), dueAt: ts(30, 12, 0),
    createdAt: 0, priority: 1, source: 'plan', ref: 'plan:w:2026-11-30:10:00:改论文第三章', todoId: 'p1',
  }, now).raw;
  const s = H.summarize(raw, now);
  assert.equal(s.total, 1);
  assert.equal(s.todoCount, 1);
  assert.equal(s.planCount, 0);
});
