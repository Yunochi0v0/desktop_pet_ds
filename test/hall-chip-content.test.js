'use strict';

// 桌宠桌面那条「工作台 · …」胶囊的文案与优先级。
// 规则写反的后果很直观：工作台卡在等批准，桌面却显示「待命中」。

const test = require('node:test');
const assert = require('node:assert/strict');
const chip = require('../src/hall-chip-content');

const ready = { dsh: 'ready', busy: false, approvals: 0, focus: { phase: 'idle' } };

test('就绪且空闲：待命中', () => {
  assert.deepEqual(chip.content(ready), { text: '工作台 · 待命中', tone: 'quiet' });
});

test('DSH 在生成：工作中', () => {
  const res = chip.content({ ...ready, busy: true });
  assert.deepEqual(res, { text: '工作台 · 工作中', tone: 'busy' });
});

test('团队任务在跑（busy 已由主进程合成）：工作中', () => {
  const res = chip.content({ dsh: 'ready', busy: true, approvals: 0, focus: { phase: 'idle' }, team: { status: 'running' } });
  assert.equal(res.text, '工作台 · 工作中');
});

test('有批准卡：申请权限，且压过「工作中」', () => {
  const res = chip.content({ ...ready, busy: true, approvals: 1 });
  assert.deepEqual(res, { text: '工作台 · 申请权限', tone: 'alert' });
});

test('多张批准卡：带张数', () => {
  assert.equal(chip.content({ ...ready, approvals: 3 }).text, '工作台 · 申请权限 ×3');
});

test('批准卡压过专注计时', () => {
  const res = chip.content({ ...ready, approvals: 1, focus: { phase: 'work', remainingMs: 60000 } });
  assert.equal(res.text, '工作台 · 申请权限');
});

test('专注 / 休息 / 暂停的计时文案', () => {
  assert.equal(chip.content({ ...ready, focus: { phase: 'work', remainingMs: 61000 } }).text, '工作台 · 专注 1:01');
  assert.equal(chip.content({ ...ready, focus: { phase: 'break', remainingMs: 5000 } }).text, '工作台 · 休息 0:05');
  assert.equal(chip.content({ ...ready, focus: { phase: 'paused' } }).text, '工作台 · 专注已暂停');
});

test('DSH 启动中 / 没连上', () => {
  assert.equal(chip.content({ ...ready, dsh: 'loading' }).text, '工作台 · DSH 启动中');
  assert.equal(chip.content({ ...ready, dsh: 'error' }).text, '工作台 · DSH 没连上');
});

test('DSH 启动中也照样先说批准卡', () => {
  assert.equal(chip.content({ ...ready, dsh: 'loading', approvals: 1 }).text, '工作台 · 申请权限');
});

test('没有快照 / 未就绪：不显示', () => {
  assert.equal(chip.content(null), null);
  assert.equal(chip.content({ dsh: 'idle', busy: false, approvals: 0, focus: {} }), null);
});

test('approvals 是字符串也能识别', () => {
  assert.equal(chip.content({ ...ready, approvals: '2' }).text, '工作台 · 申请权限 ×2');
});

test('formatMs 不为负数', () => {
  assert.equal(chip.formatMs(-5000), '0:00');
  assert.equal(chip.formatMs(0), '0:00');
  assert.equal(chip.formatMs(125000), '2:05');
});
