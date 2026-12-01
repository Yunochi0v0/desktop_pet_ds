'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createBiliStore } = require('../src/bili/store');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-'));
}

const NOW = new Date(2026, 11, 1, 21, 0, 0).getTime();

test('设置落盘：非法值被收敛，重启后还在', () => {
  const dir = tmpDir();
  const store = createBiliStore({ userDataDir: dir, now: () => NOW });
  store.writeSettings({ enabled: true, daily: { videos: 99 } });
  assert.equal(fs.existsSync(path.join(dir, 'bili-settings.json')), true);

  const again = createBiliStore({ userDataDir: dir, now: () => NOW }).readSettings();
  assert.equal(again.enabled, true);
  assert.equal(again.daily.videos, 20);
});

test('观看记录按模型分文件：大肥鱼看的不算 Kimi 的', () => {
  const dir = tmpDir();
  const store = createBiliStore({ userDataDir: dir, now: () => NOW });
  store.recordWatch('ds', { bv: 'BV1xx411c7mD', title: 'A', up: 'U', subtitleCount: 2, commentCount: 3, danmakuCount: 4 });
  store.recordWatch('kimi', { bv: 'BV1yy411c7mE', title: 'B', up: 'V' });

  assert.equal(store.readHistory('ds').counts.videos, 1);
  assert.equal(store.readHistory('kimi').counts.videos, 1);
  assert.equal(store.readHistory('ds').videos[0].bv, 'BV1xx411c7mD');
  assert.equal(store.readHistory('ds').videos[0].danmakuCount, 4);
  assert.equal(store.readHistory('kimi').videos[0].bv, 'BV1yy411c7mE');

  // 同一模型同一天同一 BV 不重复计数
  store.recordWatch('ds', { bv: 'BV1xx411c7mD', title: 'A2' });
  assert.equal(store.readHistory('ds').counts.videos, 1);
  assert.equal(store.readHistory('ds').videos[0].title, 'A2');
});

test('活动流按模型分开，倒序读且坏行不炸', () => {
  const dir = tmpDir();
  const store = createBiliStore({ userDataDir: dir, now: () => NOW });
  store.appendEvent('ds', { kind: 'watch', title: '一' });
  store.appendEvent('ds', { kind: 'watch', title: '二' });
  store.appendEvent('kimi', { kind: 'watch', title: '别人的' });

  fs.appendFileSync(store.eventsFile('ds'), 'not json\n', 'utf8');
  const ds = store.readEvents('ds', 10);
  assert.deepEqual(ds.map((e) => e.title), ['二', '一']);
  assert.deepEqual(store.readEvents('kimi', 10).map((e) => e.title), ['别人的']);
});

test('跨天：第二天计数从 0 开始，但历史列表保留', () => {
  const dir = tmpDir();
  const day1 = new Date(2026, 11, 1, 21, 0, 0).getTime();
  const store = createBiliStore({ userDataDir: dir, now: () => day1 });
  store.recordWatch('ds', { bv: 'BV1xx411c7mD', title: 'A' });

  const day2 = createBiliStore({
    userDataDir: dir,
    now: () => new Date(2026, 11, 2, 9, 0, 0).getTime(),
  });
  const h = day2.readHistory('ds');
  assert.equal(h.counts.videos, 0);
  assert.equal(h.counts.day, '2026-12-02');
  assert.equal(h.videos.length, 1);
});
