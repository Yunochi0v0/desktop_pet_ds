'use strict';

// P0-4 的验收判据是「清 Chromium 缓存后数据仍在；导出文件能在新机器导入」。
// 这里测的是这条判据的机制部分：迁移、落盘、墓碑、导入。

const test = require('node:test');
const assert = require('node:assert');

const { createStateStore, MAX_KEYS } = require('../src/state-store.js');

/** 最小的 localStorage 假实现（只实现用到的部分） */
function makeNative(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return [...map.keys()][i] || null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    dump() {
      return Object.fromEntries(map);
    }
  };
}

/** 立即执行的调度器：测试里不想等 120ms 的防抖 */
function immediate(fn) {
  return fn();
}

function makeStore(overrides) {
  const opts = Object.assign(
    {
      load: () => null,
      save: () => {},
      native: null,
      schedule: immediate
    },
    overrides || {}
  );
  return createStateStore(opts);
}

test('首次运行会把 localStorage 里的内容迁移到文件', () => {
  const native = makeNative({ favor: '72', chat_history: '[{"role":"user"}]' });
  const saved = [];
  const store = makeStore({
    native,
    save: (payload) => saved.push(payload)
  });

  assert.strictEqual(store.getItem('favor'), '72');
  assert.strictEqual(saved.length, 1, '迁移后应当立刻安排一次落盘');
  assert.deepStrictEqual(saved[0].data, { favor: '72', chat_history: '[{"role":"user"}]' });
  assert.strictEqual(store.stats().migrated, 2);
});

test('skipKeys 不进文件（明文密钥不能落盘）', () => {
  const native = makeNative({ deepseek_api_key: 'sk-secret', favor: '50' });
  const saved = [];
  const store = makeStore({
    native,
    skipKeys: ['deepseek_api_key'],
    save: (payload) => saved.push(payload)
  });

  const data = saved[saved.length - 1].data;
  assert.ok(!Object.prototype.hasOwnProperty.call(data, 'deepseek_api_key'));
  assert.strictEqual(data.favor, '50');
});

test('已有文件时不被旧的 localStorage 覆盖', () => {
  const native = makeNative({ favor: '10' });
  const store = makeStore({
    native,
    load: () => ({ version: 1, data: { favor: '90' }, removed: [] })
  });
  assert.strictEqual(store.getItem('favor'), '90');
});

test('删除会留下墓碑：旧值不会从 localStorage 复活', () => {
  const native = makeNative({ favor: '80' });
  const store = makeStore({ native });

  store.removeItem('favor');
  assert.strictEqual(store.getItem('favor'), null, '删掉之后不能再读到旧值');
  assert.strictEqual(native.getItem('favor'), null, '降级备份也要一起删');

  // 再写一遍同一个键：墓碑要撤销，值正常生效
  store.setItem('favor', '55');
  assert.strictEqual(store.getItem('favor'), '55');
});

test('写盘按拍子合并：同一拍里的多次写入只保存一次', () => {
  const pending = [];
  const store = makeStore({
    schedule: (fn) => {
      pending.push(fn);
      return pending.length;
    }
  });

  store.setItem('a', '1');
  store.setItem('b', '2');
  store.setItem('c', '3');
  assert.strictEqual(pending.length, 1, '三次写入只应登记一次落盘');

  const saved = [];
  store.flush(); // 立刻落盘（不依赖定时器）
  assert.strictEqual(store.stats().dirty, false);
  assert.deepStrictEqual(store.snapshot(), { a: '1', b: '2', c: '3' });
  assert.ok(saved !== undefined);
});

test('落盘失败不会假装成功：dirty 留着，下次还能再写', () => {
  let fail = true;
  const store = makeStore({
    schedule: immediate,
    save: () => {
      if (fail) throw new Error('disk full');
    }
  });

  store.setItem('favor', '60');
  assert.strictEqual(store.stats().dirty, true);

  fail = false;
  assert.strictEqual(store.flush(), true);
  assert.strictEqual(store.stats().dirty, false);
});

test('文件坏掉时从空状态起步，而不是崩', () => {
  const store = makeStore({
    load: () => {
      throw new Error('bad json');
    }
  });
  assert.strictEqual(store.getItem('nope'), null);
  assert.strictEqual(store.setItem('a', '1'), true);
});

test('导入：replaceAll 覆盖同名键，未涉及的键保留', () => {
  const store = makeStore();
  store.setItem('favor', '10');
  store.setItem('pet_depth', 'low');

  store.replaceAll({ favor: '88', chat_history: '[]' });
  assert.strictEqual(store.getItem('favor'), '88');
  assert.strictEqual(store.getItem('chat_history'), '[]');
  assert.strictEqual(store.getItem('pet_depth'), 'low', '没提到的键不该被清掉');
});

test('导入：replace=true 时先清空本地业务键', () => {
  const store = makeStore();
  store.setItem('favor', '10');
  store.setItem('pet_depth', 'low');

  store.replaceAll({ favor: '88' }, true);
  assert.strictEqual(store.getItem('favor'), '88');
  assert.strictEqual(store.getItem('pet_depth'), null);
});

test('键数量有上限，不会无限膨胀', () => {
  const store = makeStore();
  for (let i = 0; i < MAX_KEYS + 20; i += 1) store.setItem(`k${i}`, 'x');
  assert.ok(store.stats().keys <= MAX_KEYS);
});

test('snapshot 返回副本：改它不影响内部状态', () => {
  const store = makeStore();
  store.setItem('a', '1');
  const snap = store.snapshot();
  snap.a = 'hacked';
  assert.strictEqual(store.getItem('a'), '1');
});

test('deletePrefix 只清指定模型的命名空间，并留墓碑', () => {
  const saved = [];
  const store = makeStore({
    load: () => ({
      version: 1,
      data: {
        'model:ds:chat_history': '[1]',
        'model:ds:favor': '80',
        'model:kimi:chat_history': '[2]',
        favor: '20'
      },
      removed: []
    }),
    save: (payload) => saved.push(payload)
  });

  assert.strictEqual(store.deletePrefix('model:ds:'), 2);
  assert.strictEqual(store.getItem('model:ds:favor'), null);
  assert.strictEqual(store.getItem('model:kimi:chat_history'), '[2]');
  assert.strictEqual(store.getItem('favor'), '20');

  const last = saved[saved.length - 1];
  assert.ok(!Object.prototype.hasOwnProperty.call(last.data, 'model:ds:favor'));
  assert.ok(last.removed.indexOf('model:ds:favor') !== -1, '删掉的键要留墓碑');
});

test('超限 trim 掉的键会写墓碑，不会从 localStorage 复活', () => {
  const data = {};
  for (let i = 0; i < MAX_KEYS + 1; i += 1) data['k' + i] = 'v' + i;
  const native = makeNative({ k0: 'native-stale' });
  const store = makeStore({
    load: () => ({ data, removed: [] }),
    native,
    save: () => {}
  });

  // 触发一次 markDirty → trim，最早的 k0 被丢掉。
  store.setItem('fresh', '1');
  assert.strictEqual(store.getItem('k0'), null, 'trim 掉的键不能被 native 读回来');
  assert.strictEqual(native.dump().k0, undefined, 'native 镜像也要清掉');
});
