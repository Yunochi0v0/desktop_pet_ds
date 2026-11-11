'use strict';

// P0-1 的验收判据是「不填 Key 也能连续聊 3 轮，台词不重复」，
// 所以这里直接按判据写测试，而不是只测函数能不能跑。

const test = require('node:test');
const assert = require('node:assert');

const lib = require('../src/offline-persona.js');

test('台词库至少 20 句（P0-1 的硬指标）', () => {
  assert.ok(lib.totalLines() >= 20, `实际只有 ${lib.totalLines()} 句`);
});

test('每个桶都不少于 4 句，保证同类问题连问 3 轮也不会重复', () => {
  for (const [name, lines] of Object.entries(lib.TABLE)) {
    assert.ok(lines.length >= 4, `${name} 只有 ${lines.length} 句`);
  }
});

test('桶里的 id 全局唯一（去重靠 id）', () => {
  const seen = new Set();
  for (const lines of Object.values(lib.TABLE)) {
    for (const line of lines) {
      assert.ok(!seen.has(line.id), `重复的 id: ${line.id}`);
      seen.add(line.id);
    }
  }
});

test('时间分桶覆盖一天 24 小时，且没有空档', () => {
  const buckets = new Set();
  for (let h = 0; h < 24; h += 1) buckets.add(lib.timeBucket(h));
  assert.deepStrictEqual(
    [...buckets].sort(),
    ['afternoon', 'evening', 'morning', 'night', 'noon']
  );
});

test('不填 Key 连续聊 3 轮，台词不重复', () => {
  let used = [];
  let turns = 1; // 已经聊过一次，跳过「第一次见面」那桶
  const said = [];

  for (let i = 0; i < 3; i += 1) {
    const line = lib.pickLine({ text: '在吗', hour: 15, mood: { v: 0, a: 0.3 }, turns, used });
    said.push(line.text);
    used = lib.rememberLine(used, line.id);
    turns += 1;
  }

  assert.strictEqual(new Set(said).size, 3, `复读了：${said.join(' / ')}`);
});

test('同一类问题连问 3 轮，也不会复读（桶内至少 4 句）', () => {
  let used = [];
  const said = [];
  for (let i = 0; i < 3; i += 1) {
    const line = lib.pickLine({ text: '我好累啊', hour: 22, mood: { v: 0, a: 0.3 }, turns: 5, used });
    assert.strictEqual(line.bucket, 'tired');
    said.push(line.text);
    used = lib.rememberLine(used, line.id);
  }
  assert.strictEqual(new Set(said).size, 3);
});

test('意图优先于时间：说「谢谢」不会优先挑到「中午了」', () => {
  const line = lib.pickLine({ text: '谢谢你', hour: 12, mood: { v: 0, a: 0.3 }, turns: 3, used: [] });
  assert.strictEqual(line.bucket, 'thanks');
});

test('心情明显低落时，会优先给一句安慰而不是时间台词', () => {
  const line = lib.pickLine({ text: '嗯', hour: 15, mood: { v: -0.8, a: 0.4 }, turns: 3, used: [] });
  assert.strictEqual(line.bucket, 'moodLow');
});

test('从没聊过时，先走「第一次见面」那一桶', () => {
  const line = lib.pickLine({ text: '你好', hour: 9, mood: { v: 0, a: 0.3 }, turns: 0, used: [] });
  assert.strictEqual(line.bucket, 'first');
});

test('最近说过的会一直往后退，超过上限就丢掉最旧的', () => {
  let used = [];
  for (let i = 0; i < lib.RECENT_LIMIT + 5; i += 1) {
    used = lib.rememberLine(used, `id-${i}`);
  }
  assert.strictEqual(used.length, lib.RECENT_LIMIT);
  assert.strictEqual(used[used.length - 1], `id-${lib.RECENT_LIMIT + 4}`);
});

test('永远有兜底：文本、心情、时间全给脏数据也能返回一句', () => {
  const line = lib.pickLine({ text: null, hour: NaN, mood: null, turns: 'x', used: 'bad' });
  assert.strictEqual(typeof line.text, 'string');
  assert.ok(line.text.length > 0);
});
