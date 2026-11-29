'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const archive = require('../src/archive-store');
const store = require('../src/plan-store');

function tmpRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-arch-'));
  store.ensureDirs(root);
  return root;
}

function writeWeek(root, key, text) {
  fs.writeFileSync(path.join(root, '计划', key + '.md'), store.newPlanText(key, Date.now()) + '\n' + text + '\n', 'utf8');
}

test('maybeArchive：上个月周文件压成月报，周文件进归档', () => {
  const root = tmpRoot();
  writeWeek(root, '2026-W45', '- [x] a ^a1\n- [ ] b ^b1');
  writeWeek(root, '2026-W46', '- [x] c ^c1\n- [x] d ^d1');
  const res = archive.maybeArchive({ root, now: new Date(2026, 11, 2, 10).getTime() });
  assert.equal(res.ok, true);
  assert.equal(res.month, '2026-11');
  assert.equal(res.moved, 2);

  const month = fs.readFileSync(path.join(root, '计划', '2026-11.md'), 'utf8');
  assert.match(month, /# 2026-11 月报/);
  assert.match(month, /\| W45 \| 1 \| 2 \| 50% \|/);
  assert.match(month, /完成 3\/4（75%）/);
  assert.ok(!fs.existsSync(path.join(root, '计划', '2026-W45.md')));
  assert.ok(fs.existsSync(path.join(root, '归档', '计划', '2026-11', '2026-W45.md')));
});

test('cleanupArchive：满一年的归档文件会被删', () => {
  const root = tmpRoot();
  writeWeek(root, '2025-W30', '- [x] old ^o1');
  archive.maybeArchive({ root, now: new Date(2025, 7, 3, 10).getTime() });
  const file = path.join(root, '归档', '计划', '2025-07', '2025-W30.md');
  assert.ok(fs.existsSync(file));
  const old = new Date(2024, 0, 1).getTime();
  fs.utimesSync(file, old / 1000, old / 1000);
  const res = archive.cleanupArchive({ root, now: new Date(2026, 8, 1).getTime() });
  assert.equal(res.removed, 1);
  assert.ok(!fs.existsSync(file));
});

test('maybeArchive：当前周跨月时不能把当前周归档', () => {
  const root = tmpRoot();
  writeWeek(root, '2026-W48', '- [ ] 上周 ^w48');
  writeWeek(root, '2026-W49', '- [ ] 本周 ^w49');
  const res = archive.maybeArchive({ root, now: new Date(2026, 11, 1, 10).getTime() });
  assert.equal(res.ok, true);
  assert.equal(res.moved, 1);
  assert.ok(!fs.existsSync(path.join(root, '计划', '2026-W48.md')));
  assert.ok(fs.existsSync(path.join(root, '计划', '2026-W49.md')), '当前周文件必须还在');
  assert.ok(fs.existsSync(path.join(root, '归档', '计划', '2026-11', '2026-W48.md')));
});
