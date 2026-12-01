'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseBiliIntent } = require('../src/bili/intent');

test('BV 号直接看那条', () => {
  assert.deepEqual(parseBiliIntent('看看 BV1GJ411x7h7 讲了什么'), { type: 'watch', bv: 'BV1GJ411x7h7' });
});

test('去 B 站看看', () => {
  assert.deepEqual(parseBiliIntent('去B站看看'), { type: 'watch' });
  assert.deepEqual(parseBiliIntent('看会儿 b 站'), { type: 'watch' });
  assert.deepEqual(parseBiliIntent('逛一下哔哩哔哩'), { type: 'watch' });
});

test('在 B 站搜关键词', () => {
  assert.deepEqual(parseBiliIntent('在B站搜一下明日方舟'), { type: 'watch', keyword: '明日方舟' });
  assert.deepEqual(parseBiliIntent('帮我搜猫猫视频的B站'), { type: 'watch', keyword: '猫猫视频' });
});

test('别看了 / 关掉 B 站 → stop', () => {
  assert.deepEqual(parseBiliIntent('别看了'), { type: 'stop' });
  assert.deepEqual(parseBiliIntent('关掉B站'), { type: 'stop' });
});

test('普通提问不劫持', () => {
  assert.equal(parseBiliIntent('B站是什么'), null);
  assert.equal(parseBiliIntent('你知道B站吗'), null);
  assert.equal(parseBiliIntent('今天天气怎么样'), null);
  assert.equal(parseBiliIntent(''), null);
});

test('超长文本不解析', () => {
  assert.equal(parseBiliIntent('去B站看看' + '啊'.repeat(300)), null);
});

test('发动态 / 在视频下评论 / 看收件箱', () => {
  assert.deepEqual(parseBiliIntent('发条动态：今晚的月亮真好看'), { type: 'dynamic', message: '今晚的月亮真好看' });
  assert.deepEqual(parseBiliIntent('在BV1xx411c7mD下评论：这个转场太顺了'), { type: 'comment', bv: 'BV1xx411c7mD', message: '这个转场太顺了' });
  assert.deepEqual(parseBiliIntent('评论 BV1xx411c7mD 好听'), { type: 'comment', bv: 'BV1xx411c7mD', message: '好听' });
  assert.deepEqual(parseBiliIntent('看看谁找过我'), { type: 'inbox' });
  assert.deepEqual(parseBiliIntent('收件箱'), { type: 'inbox' });
});
