'use strict';

// 隐藏积极性：只看最近的话和完成率，不向外暴露分数。
// 这几条守的是「别把用户的一句牢骚当成永久人设」和「大幅变化才值得问」。

const test = require('node:test');
const assert = require('node:assert/strict');
const motivation = require('../src/motivation');

const NOW = Date.now();
const HOUR = 60 * 60 * 1000;

test('最近有劲的话 → high，疲惫的话 → low', () => {
  const high = motivation.analyze({
    messages: [
      { text: '今天状态不错，有精神', ts: NOW - HOUR },
      { text: '开干，加油，顺利搞定', ts: NOW - 30 * 60 * 1000 },
    ],
  }, NOW);
  assert.equal(high.level, 'high');

  const low = motivation.analyze({
    messages: [
      { text: '好累，困，没睡好', ts: NOW - HOUR },
      { text: '不想动，撑不住，焦虑，做不完', ts: NOW - 20 * 60 * 1000 },
    ],
  }, NOW);
  assert.equal(low.level, 'low');
});

test('普通对话保持 normal，不会因为一句话就翻档', () => {
  const result = motivation.analyze({
    messages: [{ text: '这个 bug 我看一下，马上改', ts: NOW - 10 * 60 * 1000 }],
  }, NOW);
  assert.equal(result.level, 'normal');
  assert.ok(result.score >= 40 && result.score <= 60);
});

test('否定词不当成消极：不累 / 不困 / 没问题', () => {
  const result = motivation.analyze({
    messages: [{ text: '不累，不困，没问题，今天可以', ts: NOW }],
  }, NOW);
  assert.ok(result.score > 50, String(result.score));
  assert.equal(result.hits.negative.length, 0);
});

test('超过 48 小时的旧牢骚不计入，最近的话权重更高', () => {
  const oldOnly = motivation.analyze({
    messages: [{ text: '累死了，不想做，摆烂', ts: NOW - 72 * HOUR }],
  }, NOW);
  assert.equal(oldOnly.level, 'normal');

  const recent = motivation.analyze({
    messages: [
      { text: '累死了，不想做，摆烂', ts: NOW - 72 * HOUR },
      { text: '今天有精神，开干', ts: NOW - 5 * 60 * 1000 },
    ],
  }, NOW);
  assert.ok(recent.score >= oldOnly.score, String(recent.score));
});

test('完成率只做小幅修正，不盖过最近说的话', () => {
  const badTrend = motivation.analyze({
    messages: [{ text: '今天有精神，状态不错，开干，加油，顺利完成', ts: NOW }],
    trend: [{ pct: 20 }, { pct: 30 }],
  }, NOW);
  const goodTrend = motivation.analyze({
    messages: [{ text: '好累，困，没睡好，不想动，撑不住，焦虑，做不完', ts: NOW }],
    trend: [{ pct: 90 }, { pct: 95 }],
  }, NOW);
  // 话是主导：有劲但完成率低仍然是 high，疲惫但完成率高仍然是 low。
  assert.equal(badTrend.level, 'high');
  assert.equal(goodTrend.level, 'low');
});

test('工作档位：低积极性减量，高积极性加量，最多 5 件', () => {
  assert.equal(motivation.planProfile('low').maxBlocks < motivation.planProfile('normal').maxBlocks, true);
  assert.equal(motivation.planProfile('high').maxBlocks > motivation.planProfile('normal').maxBlocks, true);
  assert.equal(motivation.applyCap(3, 'low'), 2);
  assert.equal(motivation.applyCap(3, 'high'), 4);
  assert.equal(motivation.applyCap(5, 'high'), 5);
  assert.equal(motivation.applyCap(1, 'low'), 1);
});

test('只有方向变化且幅度 ≥15 才提问；文案方向分开', () => {
  assert.equal(motivation.adjustKind('normal', 'high', 55, 75), 'up');
  assert.equal(motivation.adjustKind('normal', 'low', 55, 35), 'down');
  assert.equal(motivation.adjustKind('normal', 'high', 55, 65), '');
  assert.equal(motivation.adjustKind('high', 'high', 80, 40), '');
  assert.equal(motivation.adjustKind('', 'high', 0, 90), '');
});
