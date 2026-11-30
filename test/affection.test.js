'use strict';

// 亲密度 / 心结的口径（2026-11-19 改版）。
// 这几条规则一旦写反，模型就会变成"照着分数表演"的客服。

const test = require('node:test');
const assert = require('node:assert/strict');
const aff = require('../src/affection');

const HOUR = 60 * 60 * 1000;

test('范围是 -50 ~ 100，可负数', () => {
  assert.equal(aff.FAVOR_MIN, -50);
  assert.equal(aff.FAVOR_MAX, 100);
  assert.equal(aff.clampFavor(-80), -50);
  assert.equal(aff.clampFavor(-20), -20);
  assert.equal(aff.clampFavor(140), 100);
  assert.equal(aff.clampFavor('abc'), aff.FAVOR_DEFAULT);
});

test('四档边界不变：<30 / 30–59 / 60–84 / ≥85', () => {
  assert.equal(aff.tierOf(-10).key, 'irritated');
  assert.equal(aff.tierOf(29).key, 'irritated');
  assert.equal(aff.tierOf(30).key, 'grumpy');
  assert.equal(aff.tierOf(59).key, 'grumpy');
  assert.equal(aff.tierOf(60).key, 'steady');
  assert.equal(aff.tierOf(84).key, 'steady');
  assert.equal(aff.tierOf(85).key, 'close');
  assert.equal(aff.tierOf(100).key, 'close');
});

test('档位文案不再命令句子长短（改版重点）', () => {
  for (const f of [-40, 10, 45, 70, 95]) {
    const mood = aff.tierOf(f).mood;
    assert.ok(!/句子更短|话更少|不多说一个字/.test(mood), mood);
  }
});

test('注入块：数值、范围、优先级顺序、禁止泄露，一个都不能少', () => {
  const block = aff.favorBlock(72);
  assert.match(block, /【参考亲密度值：72】/);
  assert.match(block, /-50 ~ 100/);
  // 优先级必须写清楚，且亲密度排最后
  const order = block.indexOf('长期关系记忆（最高）');
  assert.ok(order > 0);
  assert.ok(block.indexOf('刚刚发生的事') > order);
  assert.ok(block.indexOf('这个数值（最低）') > block.indexOf('刚刚发生的事'));
  assert.match(block, /以记忆为准/);
  assert.match(block, /不要.*提到|假装.*不知道/);
});

test('注入块：分数和记忆冲突时允许冷淡（第 2 条的可执行版本）', () => {
  const block = aff.favorBlock(95);
  assert.match(block, /分数很高/);
  assert.match(block, /冷淡、别扭/);
});

test('负数亲密度也能正常注入', () => {
  assert.match(aff.favorBlock(-30), /【参考亲密度值：-30】/);
  assert.match(aff.favorBlock(-30), /还僵着/);
});

test('心结 24 小时内有效', () => {
  const now = Date.now();
  assert.equal(aff.tensionAlive({ text: '刚吵过', at: now - HOUR }, now), true);
  assert.equal(aff.tensionAlive({ text: '刚吵过', at: now - 23 * HOUR }, now), true);
});

test('心结超过 24 小时自动失效', () => {
  const now = Date.now();
  assert.equal(aff.tensionAlive({ text: '刚吵过', at: now - 25 * HOUR }, now), false);
  assert.equal(aff.tensionBlock({ text: '刚吵过', at: now - 25 * HOUR }, now), '');
});

test('坏数据不算心结', () => {
  assert.equal(aff.tensionAlive(null), false);
  assert.equal(aff.tensionAlive({}), false);
  assert.equal(aff.tensionAlive({ text: '', at: Date.now() }), false);
  assert.equal(aff.tensionAlive({ text: 'x', at: 0 }), false);
  assert.equal(aff.tensionBlock(null), '');
});

test('心结注入块：说明还在、允许冷淡、但别揪着不放', () => {
  const now = Date.now();
  const block = aff.tensionBlock({ text: '他刚说了句难听的话', at: now - 2 * HOUR }, now);
  assert.match(block, /还没消化的心结/);
  assert.match(block, /2 小时前/);
  assert.match(block, /冷淡、别扭/);
  assert.match(block, /别揪着不放/);
});

test('心结正文超长会被截断', () => {
  const now = Date.now();
  const block = aff.tensionBlock({ text: '很'.repeat(500), at: now }, now);
  assert.ok(block.length < 400);
});

// -----------------------------------------------------------------------------
// 事件判定与加减分（D79：工作台侧也用同一份表）
// -----------------------------------------------------------------------------
test('事件判定：骂人 / 夸奖 / 投喂 / 敷衍 / 日常', () => {
  assert.equal(aff.detectEvent('你真笨熊'), 'insult');
  assert.equal(aff.detectEvent('滚'), 'insult');
  assert.equal(aff.detectEvent('谢谢'), 'praise');
  assert.equal(aff.detectEvent('请你吃糖'), 'feed');
  assert.equal(aff.detectEvent('嗯'), 'neglect');
  assert.equal(aff.detectEvent('这个 bug 我觉得是缓存问题'), 'neutral');
  assert.equal(aff.detectEvent(''), 'neutral');
  assert.equal(aff.detectEvent(null), 'neutral');
});

test('日常闲聊不再逐句扣分，自然冷却按 5 分钟一步、有下限', () => {
  assert.equal(aff.FAVOR_DAILY_DELTA, 0);
  assert.equal(aff.favorDeltaOf('neutral'), 0);
  assert.equal(aff.FAVOR_DECAY_MS, 5 * 60 * 1000);
  assert.equal(aff.decayFavorStep(50), 49);
  assert.equal(aff.decayFavorStep(aff.FAVOR_DECAY_FLOOR), aff.FAVOR_DECAY_FLOOR);
  assert.equal(aff.decayFavorStep(-10), -10);
});

test('加减分表和事件一一对应', () => {
  assert.equal(aff.favorDeltaOf('insult'), -6);
  assert.equal(aff.favorDeltaOf('neglect'), -3);
  assert.equal(aff.favorDeltaOf('praise'), aff.FAVOR_BOOST_DELTA);
  assert.equal(aff.favorDeltaOf('feed'), aff.FAVOR_BOOST_DELTA);
  assert.equal(aff.favorDeltaOf('fling'), 0);
  assert.equal(aff.favorDeltaOf('不存在的'), aff.FAVOR_DAILY_DELTA);
});

test('夸奖与投喂加同样的分，工作台和桌宠不会算出两个数', () => {
  assert.equal(aff.favorDeltaOf(aff.detectEvent('好厉害')), aff.favorDeltaOf(aff.detectEvent('摸头')));
});
