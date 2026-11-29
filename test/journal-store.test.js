'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const journal = require('../src/journal-store');

const DAY = 24 * 60 * 60 * 1000;

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-journal-'));
}

test('写日记：新建文件，块内是当天的小结', () => {
  const root = tmpRoot();
  const res = journal.writeDaily(
    { date: '2026-11-29', weekday: '周六', rows: [{ label: '聊天', value: '12 句' }] },
    { root, now: new Date('2026-11-29T22:00:00').getTime() }
  );
  assert.equal(res.ok, true);
  const text = fs.readFileSync(res.file, 'utf8');
  assert.match(text, /^# 2026-11-29/m);
  assert.match(text, /### 2026-11-29 周六/);
  assert.match(text, /- 聊天：12 句/);
  assert.match(text, /pet:auto:start/);
});

test('再写一次：只替换自动块，用户自己写的话还在', () => {
  const root = tmpRoot();
  const first = journal.writeDaily(
    { date: '2026-11-29', weekday: '周六', rows: [{ label: '聊天', value: '12 句' }] },
    { root }
  );
  fs.appendFileSync(first.file, '\n今天自己补一句：风很大。\n');
  journal.writeDaily(
    { date: '2026-11-29', weekday: '周六', rows: [{ label: '待办', value: '完成 3 件' }] },
    { root }
  );
  const text = fs.readFileSync(first.file, 'utf8');
  assert.doesNotMatch(text, /12 句/);
  assert.match(text, /完成 3 件/);
  assert.match(text, /风很大/);
  assert.equal((text.match(/pet:auto:start/g) || []).length, 1);
});

test('upsertBlock：没有旧块就追加在末尾，不吞掉正文', () => {
  const out = journal.upsertBlock('# 2026-11-29\n\n自己写的\n', '### 块');
  assert.match(out, /自己写的/);
  assert.match(out, /### 块/);
  assert.ok(out.indexOf('自己写的') < out.indexOf('### 块'));
});

test('清理：14 天前的日记挪进归档', () => {
  const root = tmpRoot();
  const now = new Date('2026-11-29T12:00:00').getTime();
  const paths = require('../src/plan-store').ensureDirs(root);
  fs.writeFileSync(path.join(paths.journal, '2026-11-10.md'), '# old\n', 'utf8');
  fs.writeFileSync(path.join(paths.journal, '2026-11-20.md'), '# keep\n', 'utf8');
  const res = journal.cleanup(root, now);
  assert.equal(res.moved, 1);
  assert.equal(fs.existsSync(path.join(paths.journal, '2026-11-10.md')), false);
  assert.equal(fs.existsSync(path.join(paths.archive, '日记', '2026-11-10.md')), true);
  assert.equal(fs.existsSync(path.join(paths.journal, '2026-11-20.md')), true);
});

test('清理：归档里 30 天前的日记真删', () => {
  const root = tmpRoot();
  const now = new Date('2026-11-29T12:00:00').getTime();
  const paths = require('../src/plan-store').ensureDirs(root);
  const dir = path.join(paths.archive, '日记');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2026-09-01.md'), '# ancient\n', 'utf8');
  const res = journal.cleanup(root, now);
  assert.equal(res.removed, 1);
  assert.equal(fs.existsSync(path.join(dir, '2026-09-01.md')), false);
});

test('清理：只认 YYYY-MM-DD.md，别的手写文件不动', () => {
  const root = tmpRoot();
  const paths = require('../src/plan-store').ensureDirs(root);
  fs.writeFileSync(path.join(paths.journal, '随手记.md'), 'keep', 'utf8');
  journal.cleanup(root, Date.now());
  assert.equal(fs.existsSync(path.join(paths.journal, '随手记.md')), true);
});
