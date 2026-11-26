// 工作区登记（添加文件夹）——只碰临时目录，不读用户真实的 ~/.dsh
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workspaces = require('../src/hall/workspaces');

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-ws-'));
}

test('add：文件不存在时从零建结构，并能被 parseTable 读回', () => {
  const root = tmpRoot();
  const file = path.join(root, 'storages', 'workspace.json');
  const dir = path.join(root, '我的项目');
  fs.mkdirSync(dir);

  const out = workspaces.add(file, dir);
  assert.equal(out.ok, true);
  assert.equal(out.existed, false);
  assert.equal(out.title, '我的项目');

  const list = workspaces.list(file);
  assert.equal(list.length, 1);
  assert.equal(list[0].path, path.resolve(dir));
  assert.equal(list[0].exists, true);

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(raw.global.workspaceIds.length, 1);
  assert.ok(raw.global.workspaceIds.includes(out.id));
  assert.equal(raw.tables.workspaces[out.id].sessionIds.length, 0);
});

test('add：同一路径重复添加不会再写一条', () => {
  const root = tmpRoot();
  const file = path.join(root, 'workspace.json');
  const dir = path.join(root, 'repo');
  fs.mkdirSync(dir);

  const first = workspaces.add(file, dir);
  const second = workspaces.add(file, dir);

  assert.equal(second.ok, true);
  assert.equal(second.existed, true);
  assert.equal(second.id, first.id);

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(Object.keys(raw.tables.workspaces).length, 1);
  assert.equal(raw.global.workspaceIds.length, 1);
});

test('add：路径不存在 / 空值 / 指向文件，都返回可读错误', () => {
  const root = tmpRoot();
  const file = path.join(root, 'workspace.json');
  const someFile = path.join(root, 'a.txt');
  fs.writeFileSync(someFile, 'x');

  assert.equal(workspaces.add(file, '').ok, false);
  assert.equal(workspaces.add(file, path.join(root, '没有这个目录')).ok, false);
  assert.equal(workspaces.add(file, someFile).ok, false);
  assert.equal(fs.existsSync(file), false, '失败时不该写文件');
});

test('add：保留已有工作区，只追加新的', () => {
  const root = tmpRoot();
  const file = path.join(root, 'workspace.json');
  const a = path.join(root, 'A');
  const b = path.join(root, 'B');
  fs.mkdirSync(a);
  fs.mkdirSync(b);
  fs.writeFileSync(
    file,
    JSON.stringify({
      unit: { name: 'workspace', version: 2 },
      global: { initialized: true, workspaceIds: ['old'], archivedSessionIds: [] },
      tables: { workspaces: { old: { path: a, title: 'A', sessionIds: ['s1'] } } },
    })
  );

  const out = workspaces.add(file, b);
  assert.equal(out.ok, true);

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(raw.global.workspaceIds, ['old', out.id]);
  assert.equal(raw.tables.workspaces.old.title, 'A');
  assert.deepEqual(raw.tables.workspaces.old.sessionIds, ['s1']);
});
