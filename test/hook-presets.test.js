'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const presets = require('../src/hall/hook-presets');
const hooks = require('../src/hall/hooks');

test('每条预设的事件与命令都合法', () => {
  for (const p of presets.PRESETS) {
    assert.ok(hooks.EVENT_IDS.includes(p.event), p.id + ' 的事件不合法');
    const checked = hooks.validateCommand(p.command);
    assert.equal(checked.ok, true, p.id + ' 的命令不合法');
    assert.equal(checked.command, p.command, p.id + ' 的命令有多余空白');
    assert.ok(p.command.length <= hooks.MAX_COMMAND, p.id + ' 命令过长');
  }
});

test('预设 id 与命令都不重复', () => {
  const ids = presets.PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  const commands = presets.PRESETS.map((p) => p.command);
  assert.equal(new Set(commands).size, commands.length);
});

test('每条预设都有名字、说明和平台范围', () => {
  for (const p of presets.PRESETS) {
    assert.ok(p.name && p.name.trim(), p.id + ' 缺少名字');
    assert.ok(p.desc && p.desc.trim(), p.id + ' 缺少说明');
    assert.ok(Array.isArray(p.platforms) && p.platforms.length > 0, p.id + ' 缺少平台');
  }
});

test('available 按平台过滤掉 macOS 专属命令', () => {
  const mac = presets.available('darwin').map((p) => p.id);
  assert.ok(mac.includes('say-done'));
  assert.ok(mac.includes('chime-done'));

  // Windows 上钩子整体不开放（没有可信的登录 shell），所以一条都不该给出
  assert.deepEqual(presets.available('win32'), []);

  const linux = presets.available('linux').map((p) => p.id);
  assert.ok(linux.includes('log-submit'));
  assert.equal(linux.includes('say-done'), false);
});

test('available 返回的可直接进 normalize，不丢条目', () => {
  const list = presets.available('darwin').map((p) => ({
    event: p.event,
    command: p.command,
    enabled: true,
  }));
  assert.equal(hooks.normalize(list).length, list.length);
});

test('available 不把内部字段漏给界面', () => {
  for (const p of presets.available('darwin')) {
    assert.equal('platforms' in p, false);
  }
});

test('find 能找到已知预设，未知返回 null', () => {
  assert.equal(presets.find('say-done').event, 'done');
  assert.equal(presets.find('nope'), null);
});
