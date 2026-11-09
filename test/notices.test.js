'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const notices = require('../src/hall/notices');

const T0 = new Date(2026, 10, 9, 10, 0, 0).getTime();

test('add 追加到最前面并标记未读', () => {
  let data = notices.blank();
  ({ data } = notices.add(data, { kind: 'done', text: '答完了' }, T0));
  ({ data } = notices.add(data, { kind: 'memory', text: '记了一条偏好' }, T0 + 1000));

  assert.equal(data.items.length, 2);
  assert.equal(data.items[0].text, '记了一条偏好');
  assert.equal(notices.unreadCount(data), 2);
  assert.equal(data.items[0].read, false);
});

test('空文本不记录', () => {
  const res = notices.add(notices.blank(), { kind: 'done', text: '   ' }, T0);
  assert.equal(res.item, null);
  assert.equal(res.data.items.length, 0);
});

test('未知类型退回 done，超长文本被截断', () => {
  const { data } = notices.add(notices.blank(), { kind: '???', text: 'x'.repeat(500) }, T0);
  assert.equal(data.items[0].kind, 'done');
  assert.equal(data.items[0].text.length, 240);
});

test('markAllRead 清空未读', () => {
  let data = notices.blank();
  ({ data } = notices.add(data, { kind: 'error', text: '连不上' }, T0));
  data = notices.markAllRead(data);
  assert.equal(notices.unreadCount(data), 0);
});

test('超过 7 天的记录被清理', () => {
  let data = notices.blank();
  ({ data } = notices.add(data, { kind: 'done', text: '旧的' }, T0));
  const later = T0 + notices.KEEP_MS + 1000;
  ({ data } = notices.add(data, { kind: 'done', text: '新的' }, later));
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].text, '新的');
});

test('最多保留 120 条', () => {
  let data = notices.blank();
  for (let i = 0; i < 130; i += 1) {
    ({ data } = notices.add(data, { kind: 'done', text: `第 ${i} 条` }, T0 + i));
  }
  assert.equal(data.items.length, notices.MAX_ITEMS);
  assert.equal(data.items[0].text, '第 129 条');
});

test('勿扰时段：普通区间', () => {
  const dnd = { on: true, start: '09:00', end: '18:00' };
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 10, 0), dnd), true);
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 8, 59), dnd), false);
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 18, 0), dnd), false);
});

test('勿扰时段：跨午夜', () => {
  const dnd = { on: true, start: '23:30', end: '08:00' };
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 23, 45), dnd), true);
  assert.equal(notices.isDnd(new Date(2026, 10, 10, 2, 0), dnd), true);
  assert.equal(notices.isDnd(new Date(2026, 10, 10, 7, 59), dnd), true);
  assert.equal(notices.isDnd(new Date(2026, 10, 10, 9, 0), dnd), false);
});

test('勿扰关闭或时间非法时不生效', () => {
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 23, 45), { on: false, start: '23:30', end: '08:00' }), false);
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 23, 45), { on: true, start: '25:30', end: '08:00' }), false);
  assert.equal(notices.isDnd(new Date(2026, 10, 9, 23, 45), null), false);
});

test('parseMinute 与 formatAgo', () => {
  assert.equal(notices.parseMinute('08:05'), 485);
  assert.equal(notices.parseMinute('8:5'), null);
  assert.equal(notices.formatAgo(T0 - 30_000, T0), '刚刚');
  assert.equal(notices.formatAgo(T0 - 5 * 60000, T0), '5 分钟前');
  assert.equal(notices.formatAgo(T0 - 3 * 3600 * 1000, T0), '3 小时前');
  assert.equal(notices.formatAgo(T0 - 2 * 24 * 3600 * 1000, T0), '2 天前');
});

test('normalize 丢弃坏数据并按时间倒序', () => {
  const data = notices.normalize({
    items: [
      { ts: T0, kind: 'done', text: '早' },
      { ts: T0 + 5000, kind: 'memory', text: '晚' },
      { ts: 'x', text: '坏' },
      null,
    ],
  });
  assert.equal(data.items.length, 2);
  assert.equal(data.items[0].text, '晚');
});
