'use strict';
const test = require('node:test');
const assert = require('node:assert');
const express = require('../src/express-params');

test('normalize：越界收敛、缺省回默认、称呼裁剪', () => {
  const p = express.normalize({ proactive: 9, length: -3, address: '  阿鱼  ', quietFrom: 'bad' });
  assert.equal(p.proactive, 2);
  assert.equal(p.length, 0);
  assert.equal(p.address, '阿鱼');
  assert.equal(p.quietFrom, express.DEFAULTS.quietFrom);
});

test('isQuiet：跨午夜与不跨午夜', () => {
  const night = { quietFrom: '22:00', quietTo: '08:00' };
  assert.equal(express.isQuiet(new Date(2026, 10, 29, 23, 30).getTime(), night), true);
  assert.equal(express.isQuiet(new Date(2026, 10, 29, 7, 59).getTime(), night), true);
  assert.equal(express.isQuiet(new Date(2026, 10, 29, 12, 0).getTime(), night), false);
  const noon = { quietFrom: '12:00', quietTo: '14:00' };
  assert.equal(express.isQuiet(new Date(2026, 10, 29, 13, 0).getTime(), noon), true);
  assert.equal(express.isQuiet(new Date(2026, 10, 29, 14, 0).getTime(), noon), false);
});

test('deferOutOfQuiet：夜里到点顺延到早上', () => {
  const p = { quietFrom: '22:00', quietTo: '08:00' };
  const ts = new Date(2026, 10, 29, 23, 30).getTime();
  const out = new Date(express.deferOutOfQuiet(ts, p));
  assert.equal(out.getHours(), 8);
  assert.equal(out.getMinutes(), 0);
  assert.equal(out.getDate(), 30);
  const noon = new Date(2026, 10, 29, 12, 0).getTime();
  assert.equal(express.deferOutOfQuiet(noon, p), noon);
});

test('observe：认称呼、少提醒、话短、晚上免打扰，不认闲聊', () => {
  assert.equal(express.observe('以后叫我阿鱼就好')[0].key, 'address');
  assert.equal(express.observe('以后叫我阿鱼就好')[0].value, '阿鱼');
  assert.equal(express.observe('你别老提醒我')[0].value, 0);
  assert.equal(express.observe('话短点')[0].key, 'length');
  assert.equal(express.observe('晚上十一点以后别打扰我')[0].value, '23:00');
  assert.deepEqual(express.observe('今天天气不错'), []);
});

test('systemBlock：没改过就空；改过只影响表达', () => {
  assert.equal(express.systemBlock(express.DEFAULTS), '');
  const block = express.systemBlock({ address: '阿鱼', length: 0, proactive: 0 });
  assert.match(block, /阿鱼/);
  assert.match(block, /短/);
  assert.match(block, /少主动/);
});
