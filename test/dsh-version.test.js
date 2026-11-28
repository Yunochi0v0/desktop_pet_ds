'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVersion, compareVersion, checkDshVersion, MIN_DSH_VERSION } = require('../src/hall/dsh-version');

test('parseVersion reads dsh / v prefix / prerelease', () => {
  assert.deepEqual(parseVersion('0.2.2-rc.5'), [0, 2, 2]);
  assert.deepEqual(parseVersion('dsh 0.2.1'), [0, 2, 1]);
  assert.deepEqual(parseVersion('v1.0.0'), [1, 0, 0]);
  assert.equal(parseVersion('unknown'), null);
});

test('compareVersion orders major/minor/patch', () => {
  assert.ok(compareVersion([0, 2, 2], [0, 2, 1]) > 0);
  assert.ok(compareVersion([0, 1, 9], [0, 2, 0]) < 0);
  assert.equal(compareVersion([0, 2, 2], [0, 2, 2]), 0);
});

test('checkDshVersion accepts current and rejects old', () => {
  const ok = checkDshVersion('0.2.2-rc.5');
  assert.equal(ok.ok, true);
  assert.equal(ok.version, MIN_DSH_VERSION);
  assert.match(ok.message, /适配/);

  const old = checkDshVersion('0.1.7-rc.2');
  assert.equal(old.ok, false);
  assert.match(old.message, /低于适配版本/);
});

test('checkDshVersion handles unreadable version without throwing', () => {
  const res = checkDshVersion('');
  assert.equal(res.ok, false);
  assert.equal(res.known, false);
});
