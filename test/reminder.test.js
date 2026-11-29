// =============================================================================
// 延时提醒：解析 + 调度的单元测试
//
// 重点不是「跑通」，而是守住几条容易回退的规则：
//   · 中文数字 / 组合时长不能算错（1 个半小时 = 90 分钟）
//   · 没有「后」的「3 点」不能当成相对时间
//   · 「我记得这件事」不能被当成提醒指令
//   · 到点后必须从列表里消失、回调只发一次、文件跟着落盘
// =============================================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  parse,
  cnToNumber,
  parseDurationMs,
  formatDelay,
  ReminderScheduler,
  MAX_CONTENT_LEN,
} = require('../src/reminder');

const NOW = new Date(2026, 10, 10, 10, 0, 0).getTime(); // 2026-11-10 10:00 本地时间
const MIN = 60 * 1000;

test('中文数字：能认常见说法，认不出来不瞎算', () => {
  assert.equal(cnToNumber('二十'), 20);
  assert.equal(cnToNumber('二十三'), 23);
  assert.equal(cnToNumber('十'), 10);
  assert.equal(cnToNumber('两'), 2);
  assert.equal(cnToNumber('半'), 0.5);
  assert.equal(cnToNumber('12'), 12);
  assert.ok(Number.isNaN(cnToNumber('壹')));
  assert.ok(Number.isNaN(cnToNumber('很多')));
});

test('时长：组合单位和「半」都要算对', () => {
  assert.equal(parseDurationMs('20分钟'), 20 * MIN);
  assert.equal(parseDurationMs('半小时'), 30 * MIN);
  assert.equal(parseDurationMs('一个半小时'), 90 * MIN);
  assert.equal(parseDurationMs('1小时30分钟'), 90 * MIN);
  assert.equal(parseDurationMs('两小时'), 120 * MIN);
  assert.equal(parseDurationMs('90秒'), 90 * 1000);
  assert.equal(parseDurationMs('两天'), 48 * 3600 * 1000);
  assert.equal(parseDurationMs('随便'), 0);
});

test('相对时间：两种语序都能抽出「提醒什么」', () => {
  const a = parse('20分钟后提醒我喝水', NOW);
  assert.equal(a.kind, 'add');
  assert.equal(a.text, '喝水');
  assert.equal(a.delayMs, 20 * MIN);

  const b = parse('提醒我 20 分钟后喝水', NOW);
  assert.equal(b.kind, 'add');
  assert.equal(b.text, '喝水');

  const c = parse('一个半小时后叫我关火', NOW);
  assert.equal(c.kind, 'add');
  assert.equal(c.text, '关火');
  assert.equal(c.delayMs, 90 * MIN);
});

test('省略「后」的口语时长也认，但「20 分钟」不会变成钟点', () => {
  const r = parse('20 分钟提醒我喝水', NOW);
  assert.equal(r.kind, 'add');
  assert.equal(r.delayMs, 20 * MIN);
  assert.equal(r.text, '喝水');
});

test('绝对时间：今天 / 明天 / 已过顺延', () => {
  const today = parse('15:30 提醒我打电话', NOW);
  assert.equal(today.kind, 'add');
  assert.equal(today.human, '今天 15:30');

  const tomorrow = parse('明天上午9点提醒我开会', NOW);
  assert.equal(tomorrow.kind, 'add');
  assert.equal(tomorrow.human, '明天 09:00');

  // 10:00 说「3 点」，最近的一次是明天凌晨
  const passed = parse('3点提醒我交表', NOW);
  assert.equal(passed.kind, 'add');
  assert.equal(passed.human, '明天 03:00');
});

test('提醒但没说清：引导补时间 / 补内容，不瞎创建', () => {
  const noTime = parse('提醒我喝水', NOW);
  assert.equal(noTime.kind, 'ask');
  assert.match(noTime.reply, /时间/);

  const noContent = parse('2小时后提醒我', NOW);
  assert.equal(noContent.kind, 'ask');
  assert.match(noContent.reply, /提醒你什么/);
});

test('闲聊不能被误拦', () => {
  assert.equal(parse('提醒他一下', NOW).kind, 'none');
  assert.equal(parse('我记得这件事', NOW).kind, 'none');
  assert.equal(parse('帮我提醒他明天交作业', NOW).kind, 'none');
  // 弱动词 + 有时间才生效
  assert.equal(parse('10分钟后记得喝水', NOW).kind, 'add');
});

test('列表与取消', () => {
  assert.equal(parse('我的提醒', NOW).kind, 'list');
  assert.equal(parse('有什么提醒', NOW).kind, 'list');
  assert.equal(parse('取消所有提醒', NOW).kind, 'cancel-all');
  assert.equal(parse('取消第2个提醒', NOW).kind, 'cancel');
  assert.equal(parse('取消第2个提醒', NOW).token, 2);
});

test('文案：时长和钟点的说法要能读', () => {
  assert.equal(formatDelay(20 * MIN), '20 分钟');
  assert.equal(formatDelay(90 * MIN), '1 小时 30 分钟');
  assert.equal(formatDelay(48 * 3600 * 1000), '2 天');
  assert.equal(formatDelay(1500), '2 秒');
});

// -----------------------------------------------------------------------------
// 调度器：用假时钟和假计时器，不真的等
// -----------------------------------------------------------------------------

function makeHarness(options) {
  const opts = options || {};
  const clock = { t: opts.start || NOW };
  const queue = [];
  let seq = 0;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-reminder-'));
  const file = path.join(dir, 'reminders.json');

  const fired = [];
  const sched = new ReminderScheduler({
    file,
    now: () => clock.t,
    setTimer: (fn, ms) => {
      const id = ++seq;
      queue.push({ id, fn, at: clock.t + ms, done: false });
      return id;
    },
    clearTimer: (id) => {
      const item = queue.find((q) => q.id === id);
      if (item) item.done = true;
    },
    onFire: (items) => fired.push(items),
    flushDelayMs: 0,
    minDelayMs: 0,
    maxDelayMs: 7 * 24 * 3600 * 1000,
    ...opts.extra,
  });

  /** 推进时钟并执行所有到点的假计时器（含 flush） */
  const advance = (ms) => {
    clock.t += ms;
    for (let guard = 0; guard < 200; guard += 1) {
      const next = queue.find((q) => !q.done && q.at <= clock.t);
      if (!next) break;
      next.done = true;
      next.fn();
    }
  };

  return { sched, clock, file, fired, advance, dir };
}

test('调度器：到点回调一次，列表里删掉，文件落盘', () => {
  const h = makeHarness();
  const added = h.sched.add('喝水', NOW + 20 * MIN);
  assert.equal(added.ok, true);
  assert.equal(h.sched.list().length, 1);

  h.advance(19 * MIN);
  assert.equal(h.fired.length, 0, '还没到点不能提前响');

  h.advance(1 * MIN + 1);
  assert.equal(h.fired.length, 1);
  assert.equal(h.fired[0][0].text, '喝水');
  assert.equal(h.sched.list().length, 0, '响过就该从列表消失');

  const saved = JSON.parse(fs.readFileSync(h.file, 'utf8'));
  assert.deepEqual(saved.items, []);
  fs.rmSync(h.dir, { recursive: true, force: true });
});

test('调度器：同一时刻到点的合并成一次回调', () => {
  const h = makeHarness();
  h.sched.add('喝水', NOW + 5 * MIN);
  h.sched.add('站起来', NOW + 5 * MIN);
  h.advance(5 * MIN + 1);
  assert.equal(h.fired.length, 1);
  assert.equal(h.fired[0].length, 2);
  fs.rmSync(h.dir, { recursive: true, force: true });
});

test('调度器：太近 / 太远 / 超上限都要拒绝', () => {
  const h = makeHarness({ extra: { minDelayMs: 10 * 1000, maxItems: 2 } });
  assert.equal(h.sched.add('太快', NOW + 3000).code, 'too-soon');
  assert.equal(h.sched.add('太远', NOW + 8 * 24 * 3600 * 1000).code, 'too-far');

  assert.equal(h.sched.add('一', NOW + 10 * MIN).ok, true);
  assert.equal(h.sched.add('二', NOW + 20 * MIN).ok, true);
  assert.equal(h.sched.add('三', NOW + 30 * MIN).code, 'full');
  fs.rmSync(h.dir, { recursive: true, force: true });
});

test('调度器：取消按序号 / 只剩一条时不用报序号', () => {
  const h = makeHarness();
  h.sched.add('一', NOW + 10 * MIN);
  h.sched.add('二', NOW + 20 * MIN);

  assert.equal(h.sched.cancel(2).ok, true);
  assert.deepEqual(h.sched.list().map((i) => i.text), ['一']);

  assert.equal(h.sched.cancel(null).ok, true, '只剩一条时直接取消');
  assert.equal(h.sched.list().length, 0);
  assert.equal(h.sched.cancel(1).code, 'empty');
  fs.rmSync(h.dir, { recursive: true, force: true });
});

test('调度器：重启后恢复未到期的，刚过期的立刻补一次', () => {
  const h = makeHarness();
  h.sched.add('还要等', NOW + 30 * MIN);
  h.sched.add('刚错过', NOW + 1000);

  // 模拟进程重启：同一份文件、时钟前进 2 分钟
  const h2 = makeHarness({ start: NOW + 2 * MIN });
  // 把第一个 harness 的文件挪过去
  fs.copyFileSync(h.file, h2.file);
  const loaded = h2.sched.load();

  assert.equal(h2.sched.list().length, 1);
  assert.equal(h2.sched.list()[0].text, '还要等');
  assert.equal(loaded.fired.length, 1);
  assert.equal(loaded.fired[0].text, '刚错过');

  h2.advance(1);
  assert.equal(h2.fired.length, 1, '过期项补发一次');
  assert.equal(h2.fired[0][0].text, '刚错过');

  fs.rmSync(h.dir, { recursive: true, force: true });
  fs.rmSync(h2.dir, { recursive: true, force: true });
});

test('调度器：过期超过 24 小时的不补发，直接丢掉', () => {
  const h = makeHarness();
  h.sched.add('陈年提醒', NOW + 1000);

  const h2 = makeHarness({ start: NOW + 3 * 24 * 3600 * 1000 });
  fs.copyFileSync(h.file, h2.file);
  const loaded = h2.sched.load();

  assert.equal(loaded.fired.length, 0);
  assert.equal(h2.sched.list().length, 0);
  fs.rmSync(h.dir, { recursive: true, force: true });
  fs.rmSync(h2.dir, { recursive: true, force: true });
});

test('调度器：内容过长截断，不把整段文章存进去', () => {
  const h = makeHarness();
  const long = '啊'.repeat(MAX_CONTENT_LEN + 80);
  const res = h.sched.add(long, NOW + 10 * MIN);
  assert.equal(res.ok, true);
  assert.equal(res.item.text.length, MAX_CONTENT_LEN);
  fs.rmSync(h.dir, { recursive: true, force: true });
});

test('调度器：过期项补发后会从存档删掉，第二次重启不再弹', () => {
  const h = makeHarness();
  h.sched.add('刚错过', NOW + 1000);

  const h2 = makeHarness({ start: NOW + 2 * MIN });
  fs.copyFileSync(h.file, h2.file);
  h2.sched.load();
  h2.advance(1);
  assert.equal(h2.fired.length, 1);

  const h3 = makeHarness({ start: NOW + 4 * MIN });
  fs.copyFileSync(h2.file, h3.file);
  const loaded = h3.sched.load();
  assert.equal(loaded.fired.length, 0);
  assert.equal(h3.sched.list().length, 0);
  fs.rmSync(h.dir, { recursive: true, force: true });
  fs.rmSync(h2.dir, { recursive: true, force: true });
  fs.rmSync(h3.dir, { recursive: true, force: true });
});
