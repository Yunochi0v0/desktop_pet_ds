'use strict';

// 人格系统 × 团队模式的互斥闸门（D75）。
// 这三条规则任何一条被放宽，都会让团队的 Lead 在任务中途被换人格或换指令。

const test = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../src/hall/persona-guard');

const WS = '/Users/me/projects/demo';

test('普通情况放行', () => {
  const res = guard.check({ teamMode: false, run: null, workspace: WS });
  assert.equal(res.ok, true);
  assert.equal(res.code, '');
});

test('团队模式开着：拒绝导入 / 迁移', () => {
  const res = guard.check({ teamMode: true, run: null, workspace: WS });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'team-mode');
  assert.match(res.message, /团队模式/);
});

test('团队任务在跑且工作区相同：拒绝', () => {
  const run = { id: 'run-1', status: 'running', workspace: WS };
  const res = guard.check({ teamMode: false, run, workspace: WS });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'team-busy');
});

test('团队任务在跑但改的是别的工作区：放行', () => {
  const run = { id: 'run-1', status: 'running', workspace: WS };
  const res = guard.check({ teamMode: false, run, workspace: '/Users/me/other' });
  assert.equal(res.ok, true);
});

test('等待批准也算在跑：waiting 不能改人格', () => {
  for (const status of ['queued', 'running', 'waiting']) {
    const res = guard.check({ teamMode: false, run: { status, workspace: WS }, workspace: WS });
    assert.equal(res.ok, false, status);
    assert.equal(res.code, 'team-busy', status);
  }
});

test('终态不再阻塞：done / failed / cancelled', () => {
  for (const status of ['done', 'failed', 'cancelled']) {
    const res = guard.check({ teamMode: false, run: { status, workspace: WS }, workspace: WS });
    assert.equal(res.ok, true, status);
  }
});

test('工作区没传时，任何活跃任务都算冲突（保守）', () => {
  const res = guard.check({ teamMode: false, run: { status: 'running', workspace: WS }, workspace: '' });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'team-busy');
});

test('尾斜杠不影响同工作区判定', () => {
  assert.equal(guard.sameWorkspace('/a/b', '/a/b/'), true);
  assert.equal(guard.sameWorkspace('/a/b', '/a/c'), false);
  assert.equal(guard.sameWorkspace('', '/a/b'), false);
  const res = guard.check({ teamMode: false, run: { status: 'running', workspace: '/a/b/' }, workspace: '/a/b' });
  assert.equal(res.ok, false);
});
