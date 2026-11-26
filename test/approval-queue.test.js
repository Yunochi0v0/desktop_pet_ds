const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const queue = require(path.join(__dirname, '..', 'src', 'hall', 'approval-queue.js'));

const card = (key, text) => ({ id: key, key, text: text || key, canApprove: true, canDeny: true });

test('planQueue shows one card and queues the rest', () => {
  const list = [card('a#1', '写文件'), card('a#2', '跑命令'), card('a#3', '删目录')];
  const plan = queue.planQueue(list, new Map(), 1000);
  assert.equal(plan.current.key, 'a#1');
  assert.deepEqual(plan.rest.map((c) => c.key), ['a#2', 'a#3']);
  assert.equal(plan.total, 3);
  assert.equal(plan.waiting, 3);
  assert.equal(plan.pending, 0);
});

test('a submitted card is hidden so the next one advances', () => {
  const list = [card('a#1'), card('a#2')];
  const sent = new Map([['a#1', 1000]]);
  const plan = queue.planQueue(list, sent, 1500);
  assert.equal(plan.current.key, 'a#2');
  assert.equal(plan.waiting, 1);
  assert.equal(plan.pending, 1);
  assert.equal(plan.total, 2);
});

test('only the first unsubmitted card is shown', () => {
  const list = [card('a#1'), card('a#2'), card('a#3')];
  const sent = new Map([['a#2', 1000]]);
  const plan = queue.planQueue(list, sent, 1200);
  assert.equal(plan.current.key, 'a#1');
  assert.deepEqual(plan.rest.map((c) => c.key), ['a#3']);
  assert.equal(plan.pending, 1);
});

test('a submission older than the TTL comes back', () => {
  const list = [card('a#1')];
  const sent = new Map([['a#1', 1000]]);
  assert.equal(queue.planQueue(list, sent, 1000 + queue.DEFAULT_TTL - 1).current, null);
  const back = queue.planQueue(list, sent, 1000 + queue.DEFAULT_TTL + 1);
  assert.equal(back.current.key, 'a#1');
  assert.equal(back.pending, 0);
});

test('empty queue yields no current card', () => {
  const plan = queue.planQueue([], new Map(), 1000);
  assert.equal(plan.current, null);
  assert.deepEqual(plan.rest, []);
  assert.equal(plan.total, 0);
});

test('pruneSubmitted drops vanished and expired keys only', () => {
  const sent = new Map([
    ['gone#1', 1000],
    ['expired#1', 1000],
    ['live#1', 9000],
  ]);
  const list = [card('expired#1'), card('live#1')];
  const dropped = queue.pruneSubmitted(sent, list, 1000 + queue.DEFAULT_TTL + 1);
  assert.deepEqual(dropped.sort(), ['expired#1', 'gone#1']);
  assert.deepEqual([...sent.keys()], ['live#1']);
});

test('formatApprovalText flattens whitespace and truncates', () => {
  assert.equal(queue.formatApprovalText('  允许 \n  写入  '), '允许 写入');
  const out = queue.formatApprovalText('x'.repeat(50), 10);
  assert.equal(out.length, 10);
  assert.ok(out.endsWith('…'));
  assert.equal(queue.formatApprovalText(null), '');
});
