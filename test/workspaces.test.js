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
