'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { PlanService } = require('../src/plan-service');

function make(nowStr) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-svc-'));
  const now = new Date(nowStr).getTime();
  return { svc: new PlanService({ root: root, now: () => now }), root: root, now: now };
}

test('load：第一次建本周文件，返回空数组', () => {
  const { svc, root } = make('2026-11-29T10:00:00');
  const res = svc.load();
  assert.equal(res.weekKey, '2026-W48');
  assert.deepEqual(res.items, []);
  assert.equal(fs.existsSync(path.join(root, '计划', '2026-W48.md')), true);
});

test('save：写入任务行，id / 四象限 / 截止都进文件', () => {
  const { svc, now } = make('2026-11-29T10:00:00');
  svc.load();
  const due = new Date('2026-11-30T18:00:00').getTime();
  const res = svc.save(
    [{ id: 1, text: '交周报', completed: false, dueAt: due, dueHasTime: true, priority: 0 }],
    []
  );
  assert.equal(res.ok, true);
  const text = fs.readFileSync(res.file, 'utf8');
  assert.match(text, /- \[ \] 交周报 @2026-11-30 18:00 !0 \^1/);
  assert.equal(res.items[0].dueAt, due);
  assert.equal(res.items[0].priority, 0);
  assert.equal(res.items[0].completed, false);
});

test('save：勾选后文件变成 [x]，completed 与 done 双向对上', () => {
  const { svc } = make('2026-11-29T10:00:00');
  svc.load();
  svc.save([{ id: 7, text: '买猫粮', completed: false }], []);
  const res = svc.save([{ id: 7, text: '买猫粮', completed: true }], []);
  assert.equal(res.ok, true);
  assert.match(fs.readFileSync(res.file, 'utf8'), /- \[x\] 买猫粮 !1 \^7/);
  assert.equal(res.items[0].completed, true);
});

test('save：删除一条，只少那一行', () => {
  const { svc } = make('2026-11-29T10:00:00');
  svc.load();
  svc.save([{ id: 1, text: '一' }, { id: 2, text: '二' }], []);
  const res = svc.save([{ id: 1, text: '一' }], ['2']);
  assert.equal(res.ok, true);
  const text = fs.readFileSync(res.file, 'utf8');
  assert.match(text, /一/);
  assert.doesNotMatch(text, /二/);
});

test('save：用户在外部改了文件，下次保存不覆盖他的改动', () => {
  const { svc } = make('2026-11-29T10:00:00');
  svc.load();
  svc.save([{ id: 1, text: '一' }], []);

  // 模拟用户用编辑器加了一条
  const file = svc.current().file;
  fs.appendFileSync(file, '- [ ] 手写的一条 !2 ^hand01\n');

  const res = svc.save([{ id: 1, text: '一' }, { id: 3, text: '软件里加的' }], []);
  assert.equal(res.ok, true);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /手写的一条/);
  assert.match(text, /软件里加的/);
});

test('save：文件里的手写行没有 id 也能读回来', () => {
  const { svc } = make('2026-11-29T10:00:00');
  const file = svc.load().file;
  fs.writeFileSync(file, '# 周\n\n- [ ] 手写的任务\n');
  const again = new PlanService({ root: path.dirname(path.dirname(file)), now: () => Date.now() });
  const res = again.load();
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].text, '手写的任务');
  assert.match(res.items[0].id, /^[0-9a-f]{6}$/);
});

test('save：别处手写、没带标记的行，原样保留不被补 !1', () => {
  const { svc } = make('2026-11-29T10:00:00');
  svc.load();
  svc.save([{ id: 1, text: '一' }], []);

  const file = svc.current().file;
  fs.appendFileSync(file, '\n## 手写区\n- [ ] 手写的一行 ^manual1\n');

  const res = svc.save([{ id: 1, text: '一', completed: true }], []);
  assert.equal(res.ok, true);
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /- \[ \] 手写的一行 \^manual1/);
  assert.doesNotMatch(text, /手写的一行 !1/);
  assert.match(text, /- \[x\] 一/);
});


test('完成时间：重开服务后还能读回来（图表要用）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-done-'));
  const at = Date.UTC(2026, 10, 27, 4, 0, 0);
  const first = new PlanService({ root: dir, now: () => at });
  first.load();
  first.save(
    [
      { id: 'a', text: '写完', completed: true, completedAt: at, priority: 0 },
      { id: 'b', text: '没写', completed: false, priority: 1 },
    ],
    []
  );
  const second = new PlanService({ root: dir, now: () => at + 86400000 });
  const loaded = second.load();
  const a = loaded.items.find((it) => it.id === 'a');
  const b = loaded.items.find((it) => it.id === 'b');
  assert.strictEqual(a.completedAt, at);
  assert.strictEqual(b.completedAt, 0);
});

test('load：上周没做完的会带出来（只读，不改上周文件）', () => {
  const { svc, root, now } = make('2026-11-29T10:00:00');
  svc.load(); // 先建出目录
  const store = require('../src/plan-store');
  const prevKey = store.isoWeekKey(new Date(now - 7 * 86400000));
  const plansDir = path.join(root, '计划');
  const prevFile = path.join(plansDir, prevKey + '.md');
  fs.writeFileSync(prevFile, store.newPlanText(prevKey, now) + '\n- [ ] 上周的事 !2 ^old1\n', 'utf8');

  const again = new PlanService({ root: root, now: () => now });
  const res = again.load();
  assert.equal(res.carry.length, 1);
  assert.equal(res.carry[0].text, '上周的事');
  assert.equal(res.carry[0].priority, 2);
  assert.ok(fs.readFileSync(prevFile, 'utf8').includes('^old1'));
});
