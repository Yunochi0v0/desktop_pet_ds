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

test('人格预设：八套，原有三套保留、新增五套齐全，id 唯一', () => {
  const list = presets.list();
  assert.equal(list.length, 8);
  const ids = new Set(list.map((p) => p.id));
  assert.equal(ids.size, list.length);

  // 原有三套相处型人格不能因为扩列被挤掉
  for (const id of ['night', 'day', 'sharp']) {
    assert.ok(list.some((p) => p.id === id), '缺原有预设 ' + id);
  }
  // 新增的五套能力型
  for (const id of ['code', 'math', 'teach', 'writer', 'research']) {
    assert.ok(list.some((p) => p.id === id), '缺新增预设 ' + id);
  }

  // 原有三套排前面，新增的接在后面：界面上不把老面孔埋掉
  assert.deepEqual(list.slice(0, 3).map((p) => p.id), ['night', 'day', 'sharp']);

  for (const item of list) {
    const full = presets.get(item.id);
    assert.ok(full.text.length > 20, `${item.id} 正文太短`);
    assert.ok(full.name && full.desc);
  }
  assert.equal(presets.get('nope'), null);
});
