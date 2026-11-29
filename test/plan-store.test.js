'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const P = require('../src/plan-store');

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-plan-'));
}

const SAMPLE = [
  '# 2026 第 48 周（11-23 ~ 11-29）',
  '<!-- pet:plan v1 period=week start=2026-11-23 stat=1/3 -->',
  '',
  '## 本周',
  '- [ ] 交周报 @2026-11-29 18:00 !0 ^a1b2c3',
  '- [x] 修登录卡住 @2026-11-25 !1 ^d4e5f6',
  '',
  '## 以后',
  '- [ ] 重装书房灯 !3 ^9f8e7d',
  '',
  '随手记：周末别安排太满。',
  '',
].join('\n');

test('isoWeekKey：ISO 周，跨年不越界', () => {
  assert.equal(P.isoWeekKey(new Date('2026-11-29T12:00:00')), '2026-W48');
  assert.equal(P.isoWeekKey(new Date('2026-01-01T12:00:00')), '2026-W01');
  assert.equal(P.isoWeekKey(new Date('2027-01-01T12:00:00')), '2026-W53');
});

test('weekStart：周键落到周一 00:00', () => {
  const monday = P.weekStart('2026-W48');
  assert.equal(P.dayKey(monday), '2026-11-23');
  assert.equal(monday.getDay(), 1);
  assert.equal(monday.getHours(), 0);
});

test('weekRange：周一到周日 23:59', () => {
  const r = P.weekRange('2026-W48');
  assert.equal(P.dayKey(r.start), '2026-11-23');
  assert.equal(P.dayKey(r.end), '2026-11-29');
  assert.equal(r.end.getHours(), 23);
});

test('formatDue / parseDue：带时刻与只有日期都要能往返', () => {
  const at = new Date('2026-11-29T15:00:00').getTime();
  assert.equal(P.formatDue(at, true), '2026-11-29 15:00');
  assert.equal(P.formatDue(at, false), '2026-11-29');

  const p1 = P.parseDue('2026-11-29 15:00');
  assert.equal(p1.at, at);
  assert.equal(p1.hasTime, true);

  const p2 = P.parseDue('2026-11-29');
  assert.equal(P.dayKey(p2.at), '2026-11-29');
  assert.equal(p2.hasTime, false);
});

test('parseDue：不存在的日期返回 null', () => {
  assert.equal(P.parseDue('2026-02-31'), null);
  assert.equal(P.parseDue('下周'), null);
  assert.equal(P.parseDue(''), null);
});

test('parseTaskLine：尾部标记任意顺序，正文里的 @ 不误伤', () => {
  const item = P.parseTaskLine('- [ ] 给 a@b 写邮件 ^ab12 !2 @2026-12-01', 0);
  assert.equal(item.text, '给 a@b 写邮件');
  assert.equal(item.priority, 2);
  assert.equal(item.id, 'ab12');
  assert.equal(P.dayKey(item.dueAt), '2026-12-01');
});

test('parseTaskLine：缺 id 按文本生成，重复解析稳定', () => {
  const a = P.parseTaskLine('- [ ] 买猫粮', '');
  const b = P.parseTaskLine('- [ ] 买猫粮', '');
  assert.equal(a.id, b.id);
  assert.match(a.id, /^[0-9a-f]{6}$/);
});

test('parsePlan：任务行解析出来，其余行原样保留', () => {
  const parsed = P.parsePlan(SAMPLE);
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.meta.period, 'week');
  assert.equal(parsed.items[0].text, '交周报');
  assert.equal(parsed.items[1].done, true);
  assert.equal(parsed.items[2].priority, 3);
  const others = parsed.segments.filter((s) => s.kind === 'other').map((s) => s.raw);
  assert.ok(others.includes('随手记：周末别安排太满。'));
});

test('applyChanges：没有改动时文本一个字节都不变', () => {
  assert.equal(P.applyChanges(SAMPLE, {}), SAMPLE);
});

test('applyChanges：勾选只改那一行，批注与元信息 stat 跟着更新', () => {
  const next = P.applyChanges(SAMPLE, {
    upserts: [{ id: 'a1b2c3', text: '交周报', done: true, dueAt: 0, dueHasTime: false, priority: 0 }],
  });
  assert.match(next, /- \[x\] 交周报 !0 \^a1b2c3/);
  assert.match(next, /stat=2\/3/);
  assert.match(next, /随手记：周末别安排太满。/);
  assert.match(next, /## 以后/);
});

test('applyChanges：新增插在最后一条任务后，末尾空行保留', () => {
  const next = P.applyChanges(SAMPLE, {
    upserts: [{ id: 'new001', text: '买猫粮', done: false, dueAt: 0, dueHasTime: false, priority: 1 }],
  });
  const lines = next.split('\n');
  const idx = lines.findIndex((l) => l.includes('买猫粮'));
  assert.ok(idx > lines.findIndex((l) => l.includes('重装书房灯')));
  assert.equal(lines[lines.length - 1], '');
  assert.match(next, /stat=1\/4/);
});

test('applyChanges：删除只删一行，别的任务和批注留着', () => {
  const next = P.applyChanges(SAMPLE, { deletes: ['d4e5f6'] });
  assert.doesNotMatch(next, /修登录卡住/);
  assert.match(next, /交周报/);
  assert.match(next, /重装书房灯/);
  assert.match(next, /stat=0\/2/);
});

test('merge3：只有磁盘变 → 用磁盘；只有内存变 → 用内存', () => {
  const base = [{ id: 'a', text: '一', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];
  const local = [{ id: 'a', text: '一', done: true, dueAt: 0, dueHasTime: false, priority: 1 }];
  const remote = [{ id: 'a', text: '一', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];

  const onlyLocal = P.merge3(base, local, remote);
  assert.equal(onlyLocal.items[0].done, true);
  assert.deepEqual(onlyLocal.conflicts, []);

  const onlyRemote = P.merge3(base, base, remote.map((it) => ({ ...it, text: '改过' })));
  assert.equal(onlyRemote.items[0].text, '改过');
});

test('merge3：两边都改同一字段 → 保内存并报冲突', () => {
  const base = [{ id: 'a', text: '一', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];
  const local = base.map((it) => ({ ...it, text: '内存版' }));
  const remote = base.map((it) => ({ ...it, text: '磁盘版' }));
  const out = P.merge3(base, local, remote);
  assert.equal(out.items[0].text, '内存版');
  assert.deepEqual(out.conflicts, ['a']);
});

test('merge3：远端新加、本地删除都能对上', () => {
  const base = [{ id: 'a', text: '一', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];
  const added = P.merge3(base, base, [...base, { id: 'b', text: '新', done: false, dueAt: 0, dueHasTime: false, priority: 1 }]);
  assert.equal(added.items.length, 2);

  const removed = P.merge3(base, [], base);
  assert.equal(removed.items.length, 0);
  assert.deepEqual(removed.conflicts, []);
});

test('normalizeTodo：老结构迁移成新结构，重复迁移幂等', () => {
  const now = new Date('2026-11-29T10:00:00').getTime();
  const once = P.normalizeTodo({ id: 1796000000000, text: ' 交周报 ', completed: true }, now);
  assert.equal(once.id, '1796000000000');
  assert.equal(once.done, true);
  assert.equal(once.text, '交周报');
  assert.equal(once.priority, 1);
  assert.equal(once.completedAt, now);
  assert.equal(once.createdAt, now);

  const twice = P.normalizeTodo(once, now + 1000);
  assert.deepEqual(twice, once);
});

test('normalizeTodos：id 重复的后一条加后缀，不并成一条', () => {
  const list = P.normalizeTodos([{ id: 'x', text: '一' }, { id: 'x', text: '二' }], 1);
  assert.equal(list.length, 2);
  assert.notEqual(list[0].id, list[1].id);
});

test('readPlan：文件不存在返回空且 missing', () => {
  const dir = tmpRoot();
  const r = P.readPlan(path.join(dir, 'nope.md'));
  assert.equal(r.missing, true);
  assert.equal(r.items.length, 0);
});

test('writePlan：sha 对不上拒绝写，原文件不动', () => {
  const dir = tmpRoot();
  const file = path.join(dir, 'w.md');
  const first = P.writePlan(file, 'old', P.sha1(''));
  assert.equal(first.ok, true);

  const bad = P.writePlan(file, 'new', P.sha1('something else'));
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'conflict');
  assert.equal(fs.readFileSync(file, 'utf8'), 'old');
});

test('openWeek：建目录、建模板、第二次读到同一份', () => {
  const root = tmpRoot();
  const old = process.env.PET_PLAN_DIR;
  process.env.PET_PLAN_DIR = root;
  try {
    const now = new Date('2026-11-29T10:00:00').getTime();
    const first = P.openWeek(null, now);
    assert.equal(first.created, true);
    assert.equal(first.key, '2026-W48');
    assert.ok(first.text.includes('stat=0/0'));
    assert.equal(fs.existsSync(path.join(root, '计划', '2026-W48.md')), true);
    assert.equal(fs.existsSync(path.join(root, '日记')), true);
    assert.equal(fs.existsSync(path.join(root, '记忆')), true);

    const second = P.openWeek(null, now);
    assert.equal(second.created, false);
    assert.equal(second.sha, first.sha);
  } finally {
    if (old == null) delete process.env.PET_PLAN_DIR;
    else process.env.PET_PLAN_DIR = old;
  }
});

test('planRoot：PET_PLAN_DIR 优先于默认目录', () => {
  const old = process.env.PET_PLAN_DIR;
  process.env.PET_PLAN_DIR = '/tmp/x-plan';
  try {
    assert.equal(P.planRoot(), path.resolve('/tmp/x-plan'));
  } finally {
    if (old == null) delete process.env.PET_PLAN_DIR;
    else process.env.PET_PLAN_DIR = old;
  }
});

test('parseDue：非法时分不滚到第二天', () => {
  assert.equal(P.parseDue('2026-11-30 25:00'), null);
  assert.equal(P.parseDue('2026-11-30 23:99'), null);
  assert.equal(P.parseDue('2026-11-30 24:00'), null);
  assert.ok(P.parseDue('2026-11-30 23:59'));
});

test('applyChanges：同一 id 出现多次时折叠成一行', () => {
  const text = [
    '# 周',
    '- [ ] 旧的 ^dup001',
    '- [ ] 另一条 ^dup001',
    '',
  ].join('\n');
  const next = P.applyChanges(text, {
    upserts: [{ id: 'dup001', text: '改过', done: false, dueAt: 0, dueHasTime: false, priority: 1 }],
    deletes: [],
  });
  assert.equal((next.match(/改过/g) || []).length, 1);
  assert.doesNotMatch(next, /旧的/);
  assert.doesNotMatch(next, /另一条/);
});

test('parseTaskLine：超长文本先截断再算 id，重复解析稳定', () => {
  const long = '很长的任务'.repeat(80);
  const line = '- [ ] ' + long;
  const a = P.parseTaskLine(line, 0);
  const b = P.parseTaskLine(line, 0);
  assert.equal(a.text.length, 200);
  assert.equal(a.id, b.id);
});

test('merge3：内存删除、磁盘改过 → 保留磁盘那条并报冲突', () => {
  const base = [{ id: 'a', text: '旧', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];
  const remote = [{ id: 'a', text: '别人改过', done: false, dueAt: 0, dueHasTime: false, priority: 1 }];
  const out = P.merge3(base, [], remote);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].text, '别人改过');
  assert.deepEqual(out.conflicts, ['a']);
});
