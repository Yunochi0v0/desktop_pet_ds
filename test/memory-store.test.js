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

test('模型隔离：两个模型的摘要与画像各写各的，互不覆盖', () => {
  const root = tmpRoot();
  const ds = { root, model: 'ds' };
  const kimi = { root, model: 'kimi' };

  memory.writeDigest('2026-11-29', 'DS 记得：他今天在改窗口。', ds);
  memory.writeDigest('2026-11-29', 'Kimi 记得：他今天在改排版。', kimi);
  memory.writeProfile('DS 的画像', ds);
  memory.writeProfile('Kimi 的画像', kimi);

  assert.equal(memory.readDigest('2026-11-29', ds).text, 'DS 记得：他今天在改窗口。');
  assert.equal(memory.readDigest('2026-11-29', kimi).text, 'Kimi 记得：他今天在改排版。');
  assert.equal(memory.readProfile(ds).text, 'DS 的画像');
  assert.equal(memory.readProfile(kimi).text, 'Kimi 的画像');

  assert.equal(memory.listDigests(ds).length, 1);
  memory.clearDigests(ds);
  assert.equal(memory.listDigests(ds).length, 0);
  assert.equal(memory.listDigests(kimi).length, 1, '清一个模型不该动另一个');
});

test('模型隔离：旧的根目录记忆第一次会被搬进当前模型', () => {
  const root = tmpRoot();
  fs.mkdirSync(path.join(root, '记忆', '对话'), { recursive: true });
  fs.writeFileSync(path.join(root, '记忆', '关于我.md'), '旧画像\n', 'utf8');
  fs.writeFileSync(
    path.join(root, '记忆', '对话', '2026-11-28.md'),
    '# 2026-11-28 对话摘要\n\n<!-- pet:digest:start -->\n旧摘要\n<!-- pet:digest:end -->\n',
    'utf8'
  );

  assert.equal(memory.readProfile({ root, model: 'glm' }).text, '旧画像');
  assert.equal(memory.readDigest('2026-11-28', { root, model: 'glm' }).text, '旧摘要');
  assert.ok(!fs.existsSync(path.join(root, '记忆', '关于我.md')), '旧的画像文件应已搬走');
});

test('cleanupDigests：180 天前的每日摘要删掉，新的和别的文件不动', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-mem-clean-'));
  memory.writeDigest('2025-01-01', '很旧的一天', { root: root, model: 'ds' });
  memory.writeDigest('2026-11-29', '最近的一天', { root: root, model: 'ds' });
  const dir = path.join(memory.baseDir(root, 'ds'), '对话');
  fs.writeFileSync(path.join(dir, 'notes.md'), '手写的，不该删');
  const res = memory.cleanupDigests({ root: root, model: 'ds', keepDays: 180, now: Date.UTC(2026, 10, 29) });
  assert.equal(res.removed, 1);
  assert.equal(fs.existsSync(memory.digestFile(root, '2025-01-01', 'ds')), false);
  assert.equal(fs.existsSync(memory.digestFile(root, '2026-11-29', 'ds')), true);
  assert.equal(fs.existsSync(path.join(dir, 'notes.md')), true);
  fs.rmSync(root, { recursive: true, force: true });
});

test('cleanupMail：180 天前的邮件记录删掉，新的留着', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-mail-clean-'));
  const dir = path.join(root, '记忆', '邮件');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2025-01-01.md'), '旧邮件');
  fs.writeFileSync(path.join(dir, '2026-11-29.md'), '新邮件');
  fs.writeFileSync(path.join(dir, 'readme.txt'), '不动');
  const res = memory.cleanupMail({ root: root, keepDays: 180, now: Date.UTC(2026, 10, 29) });
  assert.equal(res.removed, 1);
  assert.equal(fs.existsSync(path.join(dir, '2025-01-01.md')), false);
  assert.equal(fs.existsSync(path.join(dir, '2026-11-29.md')), true);
  assert.equal(fs.existsSync(path.join(dir, 'readme.txt')), true);
  fs.rmSync(root, { recursive: true, force: true });
});
