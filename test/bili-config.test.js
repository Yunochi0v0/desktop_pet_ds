'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../src/bili/config');

test('默认值：开关关闭、时间窗 20:00—24:00、每个模型有兜底名字', () => {
  const s = C.normalizeSettings({});
  assert.equal(s.enabled, false);
  assert.deepEqual(s.windows, [{ start: '20:00', end: '24:00', wakes: 1 }]);
  assert.equal(C.characterName(s, 'ds'), '大肥鱼');
  assert.equal(C.characterName(s, 'kimi'), 'Kimi');
  assert.equal(C.characterName(s, 'glm'), '嘎拉嘛');
});

test('角色名：设置优先，兜底是内置名，绝不退回内部 id', () => {
  const s = C.normalizeSettings({ characters: { ds: { name: '小鱼' } } });
  assert.equal(C.characterName(s, 'ds'), '小鱼');
  assert.equal(C.characterName(s, 'kimi'), 'Kimi');
  const blank = C.normalizeSettings({});
  assert.equal(C.characterName(blank, 'ds'), '大肥鱼');
  assert.notEqual(C.characterName(blank, 'custom'), 'custom');
});

test('旧插件备份字段不再进入设置', () => {
  const s = C.normalizeSettings({ pluginBackup: { paused: false } });
  assert.equal('pluginBackup' in s, false);
});

test('限额：每日条数收敛到硬上限，非法时间窗回退', () => {
  const s = C.normalizeSettings({
    daily: { videos: 999, comments: -3, dynamics: 4.8 },
    windows: [{ start: '25:00', end: 'abc', wakes: 99 }],
    skipChance: 2,
    sessionMinutes: 1,
  });
  assert.deepEqual(s.daily, { videos: C.HARD_CAPS.videos, comments: 0, dynamics: 4 });
  assert.deepEqual(s.windows, [{ start: '20:00', end: '24:00', wakes: 3 }]);
  assert.equal(s.skipChance, 1);
  assert.equal(s.sessionMinutes, 5);
});

test('今日计数：跨天清零，剩余量不为负', () => {
  const day = new Date(2026, 11, 1, 12, 0, 0).getTime();
  const history = C.ensureToday({ counts: { day: '2026-11-30', videos: 9 } }, day);
  assert.equal(history.counts.videos, 0);
  const same = C.ensureToday({ counts: { day: '2026-12-01', videos: 2 } }, day);
  assert.equal(same.counts.videos, 2);
  assert.deepEqual(C.remainingToday(same, { videos: 5, comments: 3, dynamics: 1 }, day), {
    videos: 3,
    comments: 3,
    dynamics: 1,
  });
});

test('normalizeSettings：醒来节奏/写操作/称呼都有默认和安全范围', () => {
  const C = require('../src/bili/config');
  const s = C.normalizeSettings({
    skipChance: 2,
    minGapMin: -3,
    sessionMinutes: 999,
    writeGapMinutes: 9999,
    duplicateHours: 999,
    shareEnabled: false,
    ownerTitle: '  那个   麻烦的家伙  ',
    selfClaim: '',
  });
  assert.equal(s.skipChance, 1);
  assert.equal(s.minGapMin, 0);
  assert.equal(s.sessionMinutes, 180);
  assert.equal(s.writeGapMinutes, 720);
  assert.equal(s.duplicateHours, 168);
  assert.equal(s.shareEnabled, false);
  assert.equal(s.ownerTitle, '那个 麻烦的家伙');
  assert.equal(s.selfClaim, '我');
});


test('自定义模型：角色名不被内置三模型裁掉', () => {
  const C = require('../src/bili/config');
  const s = C.normalizeSettings({
    characters: {
      ds: { name: '小鱼' },
      myModel: { name: '小鲸' },
      'bad id!': { name: '不应保留' },
    },
  });
  assert.equal(C.characterName(s, 'myModel'), '小鲸');
  assert.equal(C.characterName(s, 'newModel', 'Kimi 2'), 'Kimi 2');
  assert.equal(C.characterName(s, 'bad id!'), '她');
  assert.deepEqual(Object.keys(s.characters).filter((id) => id === 'myModel'), ['myModel']);
});

test('autoWrite.mode：默认自己发，可切“先问我”，非法值回落', () => {
  assert.equal(C.normalizeSettings({}).autoWrite.mode, 'auto');
  assert.equal(C.normalizeSettings({ autoWrite: { mode: 'ask' } }).autoWrite.mode, 'ask');
  assert.equal(C.normalizeSettings({ autoWrite: { mode: 'nope' } }).autoWrite.mode, 'auto');
});
