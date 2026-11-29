const test = require('node:test');
const assert = require('node:assert');
const corr = require('../src/corrections');

test('isCorrection：认常见的纠正说法', () => {
  assert.equal(corr.isCorrection('你记错了，我不喜欢咖啡'), true);
  assert.equal(corr.isCorrection('不是这样，我说的是周三'), true);
  assert.equal(corr.isCorrection('别记这个'), true);
  assert.equal(corr.isCorrection('今天天气不错'), false);
});

test('add：按时间追加，最多 10 条', () => {
  let list = [];
  for (let i = 0; i < 12; i += 1) list = corr.add(list, '纠正 ' + i, 1000 + i);
  assert.equal(list.length, 10);
  assert.equal(list[9].text, '纠正 11');
});

test('recent：只要 7 天内的，最多 6 条', () => {
  const now = Date.UTC(2026, 10, 29);
  let list = [];
  for (let i = 0; i < 8; i += 1) list = corr.add(list, 'c' + i, now - i * 86400000);
  list = corr.add(list, '很旧的', now - 30 * 86400000);
  const got = corr.recent(list, now, 7);
  assert.equal(got.length, 6);
  assert.ok(!got.includes('很旧的'));
});
