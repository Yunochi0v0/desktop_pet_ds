'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const memory = require('../src/memory-store');

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-mem-'));
}

test('writeDigest / readDigest：只留摘要正文，块外内容不混进来', () => {
  const root = tmpRoot();
  const res = memory.writeDigest('2026-11-29', '今天聊了窗口排版，他说太挤。', { root });
  assert.equal(res.ok, true);

  const file = memory.digestFile(root, '2026-11-29');
  assert.ok(fs.existsSync(file));
  const raw = fs.readFileSync(file, 'utf8');
  assert.match(raw, /<!-- pet:digest:start -->/);

  const got = memory.readDigest('2026-11-29', { root });
  assert.equal(got.exists, true);
  assert.equal(got.text, '今天聊了窗口排版，他说太挤。');
});

test('readDigest：没写过就是空，不报错', () => {
  const root = tmpRoot();
  const got = memory.readDigest('2026-11-28', { root });
  assert.equal(got.ok, true);
  assert.equal(got.exists, false);
  assert.equal(got.text, '');
});

test('writeDigest：超长摘要被截断，listDigests 按日期倒序', () => {
  const root = tmpRoot();
  memory.writeDigest('2026-11-27', 'A'.repeat(2000), { root });
  memory.writeDigest('2026-11-29', 'b', { root });
  const long = memory.readDigest('2026-11-27', { root });
  assert.equal(long.text.length, 600);
  const list = memory.listDigests({ root: root });
  assert.equal(list[0].day, '2026-11-29');
  assert.equal(list.length, 2);
});

test('deleteDigest / clearDigests：单天删与一键清空', () => {
  const root = tmpRoot();
  memory.writeDigest('2026-11-27', 'a', { root });
  memory.writeDigest('2026-11-28', 'b', { root });
  assert.equal(memory.deleteDigest('2026-11-27', { root }).ok, true);
  assert.equal(memory.listDigests({ root }).length, 1);
  assert.equal(memory.clearDigests({ root }).removed, 1);
  assert.equal(memory.listDigests({ root }).length, 0);
  assert.equal(memory.deleteDigest('2026-11-27', { root }).ok, true);
});

test('自动画像的版本标记：写进去能读回来，人改文件后不一致', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-profile-'));
  memory.writeProfileAuto('旧版本', { root: root });
  assert.equal(memory.readProfileAuto({ root: root }), '旧版本');
  memory.writeProfile('人改过的版本', { root: root });
  assert.notEqual(memory.readProfile({ root: root }).text, memory.readProfileAuto({ root: root }));
  fs.rmSync(root, { recursive: true, force: true });
});
