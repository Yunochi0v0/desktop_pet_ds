'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const weekly = require('../src/weekly-store');
const store = require('../src/plan-store');

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-weekly-'));
}

test('buildWeekly：完成数、每天分布、结论', () => {
  const start = new Date(2026, 10, 16).getTime();
  const items = [
    { id: 'a', done: true },
    { id: 'b', done: true },
    { id: 'c', done: false },
    { id: 'd', done: false },
  ];
  const doneMap = { a: start + 3600000, b: start + 2 * 86400000 };
  const out = weekly.buildWeekly({ key: '2026-W47', items, doneMap, start, journalDays: 3 });
  assert.match(out.text, /完成 2\/4（50%）/);
  assert.match(out.text, /一 1 · 二 0 · 三 1/);
  assert.match(out.text, /日记：写了 3 天/);
  assert.match(out.text, /落了一半多/);
});

test('maybeWrite：上一周有文件才写，写过不重写', () => {
  const root = tmpRoot();
  const now = new Date(2026, 10, 29, 10).getTime();
  store.ensureDirs(root);
  const prevKey = store.isoWeekKey(new Date(now - 7 * 86400000));
  fs.writeFileSync(path.join(root, '计划', prevKey + '.md'), store.newPlanText(prevKey, now) + '\n- [ ] 上周的事 !1 ^old1\n', 'utf8');

  const first = weekly.maybeWrite({ root, now });
  assert.equal(first.ok, true);
  assert.ok(fs.existsSync(first.file));
  const second = weekly.maybeWrite({ root, now });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'exists');
});

test('buildWeekly：有邮件记录时多一行，没有就不写', () => {
  const base = { key: '2026-W48', items: [], doneMap: {}, start: Date.UTC(2026, 10, 23), journalDays: 2 };
  assert.match(weekly.buildWeekly(base).text, /日记：写了 2 天/);
  assert.doesNotMatch(weekly.buildWeekly(base).text, /邮件：/);
  assert.match(weekly.buildWeekly(Object.assign({}, base, { mailDays: 3 })).text, /邮件：有 3 天的记录/);
});
