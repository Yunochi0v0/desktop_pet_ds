'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const R = require('../src/hall/team-runner');

/** 造一个可控的假世界：mapCmd 记账，busy 由测试手动切换 */
function world(opts) {
  const cfg = {
    busySeq: [],      // 每次问「忙吗」依次返回什么，用完之后一直返回最后一项
    sendOk: [true],
    preflight: { ok: true, items: [] },
    ...opts,
  };
  const calls = [];
  let busyIdx = 0;
  let busyNow = false;
  const states = [];
  const records = [];

  const mapCmd = async (name, arg) => {
    calls.push({ name, arg });
    if (name === 'send') {
      const ok = cfg.sendOk.length ? cfg.sendOk.shift() : true;
      if (ok) busyNow = true;
      return { ok };
    }
    return { ok: true };
  };

  const readBusy = () => {
    if (cfg.busySeq.length) {
      busyNow = Boolean(cfg.busySeq.shift());
      busyIdx += 1;
    }
    return busyNow;
  };

  const runner = R.createRunner({
    mapCmd,
    readBusy,
    preflight: async () => cfg.preflight,
    onState: (s) => states.push(s),
    record: (l) => records.push(l),
    now: () => Date.now(),
    // 默认 sleep 直接返回，测试跑得快；要验证「中途取消」就得让时间真的走
    sleep: cfg.realSleep ? (ms) => new Promise((r) => setTimeout(r, ms)) : async () => {},
    readSummary: () => cfg.summary || '',
    options: {
      acceptMs: 50,
      timeoutMs: 60,
      pollMs: 1,
      maxDispatchAttempts: 2,
      ...(cfg.options || {}),
    },
  });

  return { runner, calls, states, records, cfg, setBusy: (v) => { busyNow = v; } };
}

test('预检不过就不派发，直接标失败', async () => {
  const w = world({
    preflight: {
      ok: false,
      items: [
        { key: 'route', label: 'Coder 路由', ok: false, hint: '不在白名单' },
        { key: 'ws', label: '工作区', ok: true },
      ],
    },
  });
  const res = await w.runner.run({ task: '做点事', mode: 'team' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'failed');
  assert.equal(w.calls.filter((c) => c.name === 'send').length, 0);
  assert.match(res.message, /Coder 路由/);
  assert.match(res.message, /不在白名单/);
  // 通过的那项不该出现在失败原因里
  assert.doesNotMatch(res.message, /工作区/);
});

test('正常一轮：派发 → 忙 → 闲 → done，并留下一条记录', async () => {
  const w = world({ busySeq: [true, false], summary: '做完了，产物在 outputs/a.md' });
  const res = await w.runner.run({ task: '写个报告', mode: 'solo', brief: '整理后的 brief' });
  assert.equal(res.status, 'done');
  assert.equal(res.summary, '做完了，产物在 outputs/a.md');
  assert.equal(w.calls[0].name, 'send');
  // 派发的是 brief 而不是原话（brief 里才带产物目录和规则）
  assert.equal(w.calls[0].arg, '整理后的 brief');
  assert.equal(w.records.length, 1);
  assert.equal(w.records[0].status, 'done');
  assert.equal(w.records[0].mode, 'solo');
});

test('派发失败会重试两次，仍不行才判失败', async () => {
  const w = world({ sendOk: [false, false] });
  const res = await w.runner.run({ task: 'x', mode: 'solo' });
  assert.equal(res.status, 'failed');
  assert.equal(w.calls.filter((c) => c.name === 'send').length, 2);
});

test('第一次派发失败、第二次成功，仍然跑完', async () => {
  const w = world({ sendOk: [false, true], busySeq: [true, false] });
  const res = await w.runner.run({ task: 'x', mode: 'solo' });
  assert.equal(res.status, 'done');
  assert.equal(w.calls.filter((c) => c.name === 'send').length, 2);
});

test('送进去了但 DSH 一直不忙 → 判失败，不假装在跑', async () => {
  const w = world({ busySeq: [false, false, false, false, false, false, false, false] });
  const res = await w.runner.run({ task: 'x', mode: 'solo' });
  assert.equal(res.status, 'failed');
  assert.match(res.message, /没开始跑/);
});

test('跑太久超时 → 失败，原因写清', async () => {
  const w = world({ busySeq: [true, true, true, true, true, true, true, true, true, true] });
  const res = await w.runner.run({ task: 'x', mode: 'solo' });
  assert.equal(res.status, 'failed');
  assert.match(res.message, /分钟/);
});

test('取消：跑着的时候能停，标记 cancelled', async () => {
  const w = world({
    realSleep: true,
    options: { acceptMs: 400, timeoutMs: 4000, pollMs: 2 },
    busySeq: new Array(2000).fill(true),
  });
  const p = w.runner.run({ task: 'x', mode: 'solo' });
  // 等它真的进到 running 再取消
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(w.runner.state().status, 'running');
  const c = w.runner.cancel('用户按了取消');
  assert.equal(c.ok, true);
  const res = await p;
  assert.equal(res.status, 'cancelled');
});

test('空任务直接拒绝，不占状态', async () => {
  const w = world({});
  const res = await w.runner.run({ task: '   ', mode: 'solo' });
  assert.equal(res.ok, false);
  assert.match(res.message, /空的/);
  assert.equal(w.calls.length, 0);
});

test('上一轮没结束时不接受新任务', async () => {
  const w = world({
    realSleep: true,
    options: { acceptMs: 400, timeoutMs: 4000, pollMs: 2 },
    busySeq: new Array(2000).fill(true),
  });
  const first = w.runner.run({ task: 'a', mode: 'solo' });
  await new Promise((r) => setTimeout(r, 30));
  const second = await w.runner.run({ task: 'b', mode: 'solo' });
  assert.equal(second.ok, false);
  assert.match(second.message, /还在跑/);
  w.runner.cancel();
  const firstRes = await first;
  assert.equal(firstRes.status, 'cancelled');
});

test('状态变化都推出去，顺序从 queued 到终态', async () => {
  const w = world({ busySeq: [true, false] });
  await w.runner.run({ task: 'x', mode: 'solo' });
  const seq = w.states.map((s) => s.status);
  assert.equal(seq[0], 'queued');
  assert.ok(seq.includes('running'));
  assert.equal(seq[seq.length - 1], 'done');
});

test('记录里任务文本会截断，避免整段 prompt 落盘', async () => {
  const w = world({ busySeq: [true, false] });
  const long = 'x'.repeat(500);
  await w.runner.run({ task: long, mode: 'solo' });
  assert.ok(w.records[0].task.length <= 201);
});

test('读汇总抛错不影响任务成功', async () => {
  const w = world({ busySeq: [true, false] });
  const runner = R.createRunner({
    mapCmd: async () => ({ ok: true }),
    readBusy: (() => {
      const seq = [true, false];
      return () => Boolean(seq.shift());
    })(),
    readSummary: () => {
      throw new Error('boom');
    },
    sleep: async () => {},
    options: { acceptMs: 50, timeoutMs: 60, pollMs: 1 },
  });
  const res = await runner.run({ task: 'x', mode: 'solo' });
  assert.equal(res.status, 'done');
  assert.equal(res.summary, '');
});
