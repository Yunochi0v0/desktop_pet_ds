'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const hooks = require('../src/hall/hooks');

test('validateCommand 拒绝空命令与控制字符', () => {
  assert.equal(hooks.validateCommand('   ').ok, false);
  assert.equal(hooks.validateCommand('echo hi\u0000').ok, false);
  const ok = hooks.validateCommand('  echo hi  ');
  assert.equal(ok.ok, true);
  assert.equal(ok.command, 'echo hi');
});

test('validateCommand 截断超长命令', () => {
  const res = hooks.validateCommand('x'.repeat(900));
  assert.equal(res.command.length, hooks.MAX_COMMAND);
});

test('normalize 丢掉坏条目并补默认值', () => {
  const list = hooks.normalize([
    { event: 'done', command: 'echo 1' },
    { event: 'unknown', command: 'echo 2' },
    { event: 'done', command: '   ' },
    null,
    { event: 'state', command: 'say done', enabled: false },
  ]);
  assert.equal(list.length, 3);
  assert.equal(list[0].enabled, true);
  assert.equal(list[1].event, 'done');
  assert.equal(list[2].enabled, false);
  for (const item of list) assert.ok(item.id);
});

test('normalize 最多保留 10 条', () => {
  const raw = Array.from({ length: 15 }, (_, i) => ({ event: 'done', command: `echo ${i}` }));
  assert.equal(hooks.normalize(raw).length, hooks.MAX_HOOKS);
});

test('forEvent 只返回启用且匹配的事件', () => {
  const list = hooks.normalize([
    { id: 'a', event: 'done', command: 'echo a' },
    { id: 'b', event: 'done', command: 'echo b', enabled: false },
    { id: 'c', event: 'submit', command: 'echo c' },
  ]);
  const done = hooks.forEvent(list, 'done');
  assert.equal(done.length, 1);
  assert.equal(done[0].id, 'a');
});

test('buildEnv 只放显式变量，不夹带多余内容', () => {
  const env = hooks.buildEnv({ PATH: '/bin' }, { event: 'done', state: 'eat', workspace: '/tmp/ws' });
  assert.equal(env.PATH, '/bin');
  assert.equal(env.PET_EVENT, 'done');
  assert.equal(env.PET_STATE, 'eat');
  assert.equal(env.PET_WORKSPACE, '/tmp/ws');
  assert.equal(env.PET_PROMPT, undefined);

  const bad = hooks.buildEnv({}, { event: 'done', state: 'hacked' });
  assert.equal(bad.PET_STATE, '');
});

test('eventLabel 对未知事件也给可读文字', () => {
  assert.equal(hooks.eventLabel('focus-end'), '专注结束');
  assert.equal(hooks.eventLabel('nope'), 'nope');
  assert.equal(hooks.eventLabel(''), '未知');
});
