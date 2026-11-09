'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const diff = require('../src/hall/diff');
const presets = require('../src/hall/persona-presets');

test('完全相同的文本只有 same', () => {
  const rows = diff.lines('a\nb\n', 'a\nb\n');
  assert.deepEqual(rows.map((r) => r.type), ['same', 'same']);
});

test('新增与删除都能标出来', () => {
  const rows = diff.lines('a\nb\nc\n', 'a\nx\nc\n');
  assert.deepEqual(rows.map((r) => `${r.type}:${r.text}`), [
    'same:a',
    'del:b',
    'add:x',
    'same:c',
  ]);
  const s = diff.stats(rows);
  assert.equal(s.added, 1);
  assert.equal(s.removed, 1);
  assert.equal(s.same, 2);
});

test('CRLF 与末尾换行不影响结果', () => {
  assert.deepEqual(diff.lines('a\r\nb\r\n', 'a\nb'), [
    { type: 'same', text: 'a' },
    { type: 'same', text: 'b' },
  ]);
});

test('空文本对空文本没有行', () => {
  assert.deepEqual(diff.lines('', ''), []);
});

test('超过行数上限时退化为整体替换', () => {
  const big = Array.from({ length: diff.MAX_LINES + 1 }, (_, i) => `line${i}`).join('\n');
  const rows = diff.lines(big, 'short');
  assert.equal(rows.filter((r) => r.type === 'del').length, diff.MAX_LINES + 1);
  assert.equal(rows.filter((r) => r.type === 'add').length, 1);
});

test('人格预设：id 唯一、文案非空', () => {
  const list = presets.list();
  assert.ok(list.length >= 3);
  const ids = new Set(list.map((p) => p.id));
  assert.equal(ids.size, list.length);

  for (const item of list) {
    const full = presets.get(item.id);
    assert.ok(full.text.length > 20, `${item.id} 正文太短`);
    assert.ok(full.name && full.desc);
  }
  assert.equal(presets.get('nope'), null);
});
