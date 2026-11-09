'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const stats = require('../src/hall/stats');

const at = (s) => new Date(s);

test('dayKey 使用本地日期而不是 UTC', () => {
  const d = new Date(2026, 10, 9, 23, 30);
  assert.equal(stats.dayKey(d), '2026-11-09');
});

test('addActive 累计并限制单次上限', () => {
  const data = stats.blank();
  stats.addActive(data, 60000, at('2026-11-09T10:00:00'));
  stats.addActive(data, 120000, at('2026-11-09T10:01:00'));
  assert.equal(data.days['2026-11-09'].activeMs, 180000);

  stats.addActive(data, 60 * 60 * 1000, at('2026-11-09T10:02:00'));
  assert.equal(data.days['2026-11-09'].activeMs, 180000 + stats.MAX_SINGLE_ACTIVE_MS);
});

test('addActive 忽略 0 与负数', () => {
  const data = stats.blank();
  stats.addActive(data, 0, at('2026-11-09T10:00:00'));
  stats.addActive(data, -5000, at('2026-11-09T10:00:00'));
  assert.equal(data.days['2026-11-09'], undefined);
});

test('addSubmit 按天累加', () => {
  const data = stats.blank();
  stats.addSubmit(data, at('2026-11-09T09:00:00'));
  stats.addSubmit(data, at('2026-11-09T09:10:00'));
  stats.addSubmit(data, at('2026-11-10T09:00:00'));
  assert.equal(data.days['2026-11-09'].submits, 2);
  assert.equal(data.days['2026-11-10'].submits, 1);
});

test('addFocus 只保留当天最长的一段', () => {
  const data = stats.blank();
  stats.addFocus(data, 5 * 60000, at('2026-11-09T09:00:00'));
  stats.addFocus(data, 25 * 60000, at('2026-11-09T11:00:00'));
  stats.addFocus(data, 10 * 60000, at('2026-11-09T15:00:00'));
  assert.equal(data.days['2026-11-09'].longestFocusMs, 25 * 60000);
});

test('formatDuration 覆盖分钟与小时', () => {
  assert.equal(stats.formatDuration(0), '不到 1 分钟');
  assert.equal(stats.formatDuration(42 * 60000), '42 分钟');
  assert.equal(stats.formatDuration(102 * 60000), '1 小时 42 分');
  assert.equal(stats.formatDuration(120 * 60000), '2 小时');
});

test('shortDuration 是侧栏用的紧凑写法', () => {
  assert.equal(stats.shortDuration(0), '—');
  assert.equal(stats.shortDuration(42 * 60000), '42m');
  assert.equal(stats.shortDuration(102 * 60000), '1h42');
});

test('lastDays 按时间升序并跨月', () => {
  const data = stats.blank();
  // 直接写数据：addActive 单次上限 10 分钟，构造小时级样本要走多次
  data.days['2026-11-05'] = { activeMs: 3600000, submits: 3, longestFocusMs: 0 };
  const week = stats.lastDays(data, 7, at('2026-11-09T10:00:00'));
  assert.equal(week.length, 7);
  assert.equal(week[6].key, '2026-11-09');
  assert.equal(week[6].isToday, true);
  assert.equal(week[2].key, '2026-11-05');
  assert.equal(week[2].activeMs, 3600000);

  const across = stats.lastDays(stats.blank(), 7, at('2026-12-02T10:00:00'));
  assert.equal(across[0].key, '2026-11-26');
});

test('summarize 对比昨天并给出文案', () => {
  const data = stats.blank();
  data.days['2026-11-08'] = { activeMs: 60 * 60000, submits: 4, longestFocusMs: 0 };
  data.days['2026-11-09'] = { activeMs: 80 * 60000, submits: 6, longestFocusMs: 0 };

  const res = stats.summarize(data, at('2026-11-09T21:00:00'));
  assert.equal(res.today.activeMs, 80 * 60000);
  assert.match(res.text, /晚上 1 小时 20 分/);
  assert.match(res.text, /比昨天多 20 分钟/);
});

test('summarize 没有昨天数据时不虚构对比', () => {
  const data = stats.blank();
  data.days['2026-11-09'] = { activeMs: 30 * 60000, submits: 2, longestFocusMs: 0 };
  const res = stats.summarize(data, at('2026-11-09T21:00:00'));
  assert.match(res.text, /这周的第一段/);
});

test('summarize 空数据给一句温和的提示', () => {
  const res = stats.summarize(stats.blank(), at('2026-11-09T21:00:00'));
  assert.equal(res.text, '今天还没开始，慢慢来。');
  assert.equal(res.today.activeMs, 0);
});

test('save 只保留最近 90 天，load 能读回', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-stats-'));
  const file = path.join(dir, 'hall-stats.json');
  const data = stats.blank();
  for (let i = 0; i < 120; i += 1) {
    const d = new Date(2026, 0, 1 + i);
    data.days[stats.dayKey(d)] = { activeMs: 1000, submits: 1, longestFocusMs: 0 };
  }

  stats.save(file, data);
  const loaded = stats.load(file);
  const keys = Object.keys(loaded.days);
  assert.equal(keys.length, stats.KEEP_DAYS);
  assert.equal(keys[keys.length - 1], stats.dayKey(new Date(2026, 0, 120)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('load 遇到坏文件返回空结构', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-stats-'));
  const file = path.join(dir, 'hall-stats.json');
  fs.writeFileSync(file, '{not json');
  assert.deepEqual(stats.load(file), stats.blank());
  fs.rmSync(dir, { recursive: true, force: true });
});

test('addPomodoro 按天累计专注轮数', () => {
  const data = stats.blank();
  stats.addPomodoro(data, at('2026-11-09T10:00:00'));
  stats.addPomodoro(data, at('2026-11-09T10:30:00'));
  assert.equal(data.days['2026-11-09'].poms, 2);
  assert.equal(stats.summarize(data, at('2026-11-09T11:00:00')).today.poms, 2);
});
