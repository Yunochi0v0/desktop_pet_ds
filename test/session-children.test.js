'use strict';

const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/hall/session-store.js');

function line(type, data) {
  return JSON.stringify(data === undefined ? { type } : { type, data });
}

test('取最后一轮派出去的队友', () => {
  const log = [
    line('turn/start', { turn: 1 }),
    line('subagent/catalog', { childId: 'a1', name: 'coder', label: '写文件', childCreatedAt: 100 }),
    line('subagent/catalog', { childId: 'b2', name: 'tester', label: '验收', childCreatedAt: 200 }),
    line('turn/end', { turn: 1 }),
    line('turn/start', { turn: 2 }),
    line('subagent/catalog', { childId: 'c3', name: 'coder', label: '第二轮', childCreatedAt: 300 }),
  ].join('\n');
  const rows = S.liveChildrenFromLog(log);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].childId, 'c3');
  assert.equal(rows[0].name, 'coder');
  assert.equal(rows[0].createdAt, 300);
});

test('同一轮派多次都算', () => {
  const log = [
    line('turn/start', { turn: 1 }),
    line('subagent/catalog', { childId: 'a1', name: 'coder' }),
    line('subagent/catalog', { childId: 'b2', name: 'tester' }),
  ].join('\n');
  assert.equal(S.liveChildrenFromLog(log).length, 2);
});

test('没有 turn/start 时也读得出（老日志）', () => {
  const log = [line('subagent/catalog', { childId: 'x9', name: 'coder' })].join('\n');
  assert.equal(S.liveChildrenFromLog(log).length, 1);
});

test('缺 childId 的条目跳过，坏行不崩', () => {
  const log = [
    line('turn/start', { turn: 1 }),
    line('subagent/catalog', { name: 'nameless' }),
    '{ 这不是 json',
    line('subagent/catalog', { childId: 'ok1', name: 'tester' }),
  ].join('\n');
  const rows = S.liveChildrenFromLog(log);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].childId, 'ok1');
});

test('空日志返回空数组', () => {
  assert.deepEqual(S.liveChildrenFromLog(''), []);
});

test('readLiveChildren 对不存在的会话返回空数组而不是抛错', () => {
  assert.deepEqual(S.readLiveChildren('session-does-not-exist'), []);
  assert.deepEqual(S.readLiveChildren(''), []);
});
