'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const workspaces = require('../src/hall/workspaces');

test('解析 DSH 工作区注册表', () => {
  const raw = {
    tables: {
      workspaces: {
        a: { path: '/tmp/alpha', title: 'Alpha' },
        b: { path: '  /tmp/beta  ' },
        c: { path: '' },
        d: null,
      },
    },
  };

  const list = workspaces.parseTable(raw);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { id: 'a', path: '/tmp/alpha', title: 'Alpha' });
  // 没标题时退回目录名
  assert.equal(list[1].path, '/tmp/beta');
  assert.equal(list[1].title, 'beta');
});

test('结构不认识时宁可返回空数组，也不要崩', () => {
  assert.deepEqual(workspaces.parseTable(null), []);
  assert.deepEqual(workspaces.parseTable({}), []);
  assert.deepEqual(workspaces.parseTable({ tables: {} }), []);
  assert.deepEqual(workspaces.parseTable({ tables: { workspaces: [] } }), []);
});

test('读不存在的文件返回空数组', () => {
  assert.deepEqual(workspaces.readTable('/tmp/definitely-not-here-xyz.json'), []);
});

test('会话目录名按 DSH 规则转义', () => {
  assert.equal(
    workspaces.sessionKey('/Users/katzegott/Desktop/桌宠'),
    '--Users-katzegott-Desktop-~684C~5BA0--'
  );
  assert.equal(workspaces.sessionKey('/Users/me/proj'), '--Users-me-proj--');
  assert.equal(workspaces.encodeSegment('桌宠'), '~684C~5BA0');
});

test('inspect：目录能读时给 mtime，非 git 不做多余判断', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-ws-'));
  const info = await workspaces.inspect(dir, { sessionRoot: path.join(dir, 'nope') });
  assert.ok(info.mtime > 0);
  assert.equal(info.isRepo, false);
  assert.equal(info.sessions, null);

  fs.mkdirSync(path.join(dir, '.git'));
  const repo = await workspaces.inspect(dir, {});
  assert.equal(repo.isRepo, true);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('inspect：目录不存在时返回空对象而不是抛错', async () => {
  const info = await workspaces.inspect('/tmp/definitely-not-here-xyz');
  assert.equal(info.mtime, 0);
  assert.equal(info.isRepo, false);
  assert.equal(info.sessions, null);
});
