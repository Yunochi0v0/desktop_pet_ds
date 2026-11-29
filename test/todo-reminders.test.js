'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const reminders = require('../src/todo-reminders');

const NOW = Date.UTC(2026, 10, 29, 6, 0); // 2026-11-29 14:00 CST

function item(over) {
  return Object.assign({ id: 'a', text: '交周报', dueAt: NOW + 3600000, completed: false }, over);
}

test('新任务：加一条，记下 due/at/text', () => {
  const r = reminders.plan([item()], {}, NOW, (due) => due);
  assert.equal(r.add.length, 1);
  assert.equal(r.add[0].id, 'a');
  assert.equal(r.next.a.due, NOW + 3600000);
  assert.equal(r.next.a.rid, '');
});

test('没变化：不重复加，也不取消', () => {
  const map = { a: { rid: 'r1', due: NOW + 3600000, at: NOW + 3600000, text: '交周报' } };
  const r = reminders.plan([item()], map, NOW, (due) => due);
  assert.equal(r.add.length, 0);
  assert.deepEqual(r.cancel, []);
  assert.equal(r.next.a.rid, 'r1');
});

test('改期：旧提醒取消，新提醒重排（这是之前漏掉的 bug）', () => {
  const map = { a: { rid: 'r1', due: NOW + 3600000, at: NOW + 3600000, text: '交周报' } };
  const r = reminders.plan([item({ dueAt: NOW + 7200000 })], map, NOW, (due) => due);
  assert.deepEqual(r.cancel, ['r1']);
  assert.equal(r.add.length, 1);
  assert.equal(r.add[0].at, NOW + 7200000);
});

test('改文案：也要重排，否则提醒里是旧标题', () => {
  const map = { a: { rid: 'r1', due: NOW + 3600000, at: NOW + 3600000, text: '交周报' } };
  const r = reminders.plan([item({ text: '交月报' })], map, NOW, (due) => due);
  assert.deepEqual(r.cancel, ['r1']);
  assert.equal(r.add[0].text, '交月报');
});

test('免打扰时段变了：实际触发点变化也要重排', () => {
  const map = { a: { rid: 'r1', due: NOW + 3600000, at: NOW + 3600000, text: '交周报' } };
  const r = reminders.plan([item()], map, NOW, () => NOW + 7200000);
  assert.deepEqual(r.cancel, ['r1']);
  assert.equal(r.add[0].at, NOW + 7200000);
});

test('完成 / 删除 / 过期：取消旧提醒', () => {
  const map = {
    a: { rid: 'r1', due: NOW + 3600000, at: NOW + 3600000, text: 'x' },
    b: { rid: 'r2', due: NOW - 1000, at: NOW - 1000, text: 'y' },
  };
  const r = reminders.plan([item({ completed: true })], map, NOW, (due) => due);
  assert.deepEqual(r.cancel.sort(), ['r1', 'r2']);
  assert.equal(r.add.length, 0);
  assert.deepEqual(r.next, {});
});

test('旧格式（字符串 rid）也能取消', () => {
  const r = reminders.plan([], { old: 'legacy-rid' }, NOW, (due) => due);
  assert.deepEqual(r.cancel, ['legacy-rid']);
});
