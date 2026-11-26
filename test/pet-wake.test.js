'use strict';

// 批准卡 / 团队终态推给桌宠时，桌宠窗口要不要被 showInactive 叫出来。
// 规则写反的后果：工作台开着跑任务，每张批准卡都把桌宠窗口盖回工作台右侧。

const test = require('node:test');
const assert = require('node:assert/strict');
const { decideWakePet } = require('../src/hall/pet-wake');

test('工作台可见且未最小化：不叫醒桌宠', () => {
  assert.equal(decideWakePet({ hallVisible: true, hallMinimized: false, petVisible: false }), false);
});

test('工作台已隐藏：叫醒桌宠', () => {
  assert.equal(decideWakePet({ hallVisible: false, hallMinimized: false, petVisible: false }), true);
});

test('工作台最小化：视为用户看不到，叫醒桌宠', () => {
  assert.equal(decideWakePet({ hallVisible: true, hallMinimized: true, petVisible: false }), true);
});

test('桌宠本来就可见：不需要 showInactive', () => {
  assert.equal(decideWakePet({ hallVisible: false, hallMinimized: false, petVisible: true }), false);
  assert.equal(decideWakePet({ hallVisible: true, hallMinimized: false, petVisible: true }), false);
});
