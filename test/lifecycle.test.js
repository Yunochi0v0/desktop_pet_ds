'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const lifecycle = require('../src/hall/lifecycle');

test('重连退避：1 秒起步，30 秒封顶', () => {
  assert.equal(lifecycle.reconnectDelay(0), 1000);
  assert.equal(lifecycle.reconnectDelay(1), 2000);
  assert.equal(lifecycle.reconnectDelay(4), 16000);
  assert.equal(lifecycle.reconnectDelay(5), 30000);
  assert.equal(lifecycle.reconnectDelay(99), 30000);
  // 负数/非法值按第 0 次处理
  assert.equal(lifecycle.reconnectDelay(-3), 1000);
  assert.equal(lifecycle.reconnectDelay('x'), 1000);
});

test('连续失败 8 次后放弃自动重连', () => {
  assert.equal(lifecycle.shouldGiveUp(7), false);
  assert.equal(lifecycle.shouldGiveUp(8), true);
  assert.equal(lifecycle.shouldGiveUp(9), true);
  assert.equal(lifecycle.shouldGiveUp('8'), false);
});

test('矩形只要有 120px 落在屏幕里就还能找到', () => {
  const display = { workArea: { x: 0, y: 0, width: 1440, height: 900 } };

  assert.equal(
    lifecycle.isVisibleOnAny({ x: 100, y: 100, width: 800, height: 600 }, [display]),
    true
  );
  assert.equal(
    lifecycle.isVisibleOnAny({ x: 1439, y: 100, width: 800, height: 600 }, [display]),
    false
  );
  // 只露出 1px 不算
  assert.equal(
    lifecycle.isVisibleOnAny({ x: 1439, y: 100, width: 800, height: 600 }, [display], 2),
    false
  );
  assert.equal(lifecycle.isVisibleOnAny(null, [display]), false);
  assert.equal(lifecycle.isVisibleOnAny({ x: 0, y: 0, width: 10, height: 10 }, []), false);
});

test('窗口位置：非法、过小、屏幕外都退回默认尺寸', () => {
  const displays = [{ workArea: { x: 0, y: 0, width: 1440, height: 900 } }];
  const fallback = { x: 0, y: 0, width: 1380, height: 840 };

  assert.deepEqual(lifecycle.resolveWindowBounds(null, displays, fallback), fallback);
  assert.deepEqual(
    lifecycle.resolveWindowBounds({ x: 10, y: 10, width: 0, height: 0 }, displays, fallback),
    fallback
  );
  assert.deepEqual(
    lifecycle.resolveWindowBounds({ x: 10, y: 10, width: 500, height: 400 }, displays, fallback),
    fallback
  );
  assert.deepEqual(
    lifecycle.resolveWindowBounds({ x: 5000, y: 5000, width: 1200, height: 800 }, displays, fallback),
    fallback
  );

  // 合法位置原样返回，但不得超过当前屏幕工作区
  assert.deepEqual(
    lifecycle.resolveWindowBounds(
      { x: 20, y: 30, width: 1200, height: 800 },
      displays,
      fallback
    ),
    { x: 20, y: 30, width: 1200, height: 800 }
  );
  assert.deepEqual(
    lifecycle.resolveWindowBounds(
      { x: 20, y: 30, width: 2000, height: 1000 },
      displays,
      fallback
    ),
    { x: 20, y: 30, width: 1440, height: 900 }
  );
});

test('休息状态：系统空闲优先，其次饭点、深夜、长时间没动', () => {
  const base = { hour: 15, idleMs: 0, systemIdleMs: 0 };

  assert.equal(lifecycle.pickRestState({ ...base, systemIdleMs: 10 * 60 * 1000 }), 'sleep');
  assert.equal(lifecycle.pickRestState({ ...base, hour: 12 }), 'eat');
  assert.equal(lifecycle.pickRestState({ ...base, hour: 18 }), 'eat');
  assert.equal(lifecycle.pickRestState({ ...base, hour: 2 }), 'sleep');
  assert.equal(lifecycle.pickRestState({ ...base, idleMs: 31 * 60 * 1000 }), 'sleep');
  assert.equal(lifecycle.pickRestState(base), 'eat');
});
