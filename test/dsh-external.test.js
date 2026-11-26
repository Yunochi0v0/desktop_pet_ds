'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dshExternal = require('../src/hall/dsh-external');

test('looksLikeDsh: 认得出 macOS 桌面端主进程', () => {
  assert.equal(
    dshExternal.looksLikeDsh(
      '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
    ),
    true
  );
  // DSH 自己拉起的服务进程
  assert.equal(
    dshExternal.looksLikeDsh(
      '/Applications/DeepSeek Harness.app/Contents/Resources/../MacOS/DeepSeek Harness '
      + '--expose-internals .../dsh-desktop-host/lib/cli.js web --no-open --port 0'
    ),
    true
  );
  // Windows 桌面端
  assert.equal(
    dshExternal.looksLikeDsh('C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe'),
    true
  );
});

test('looksLikeDsh: 不误伤普通进程', () => {
  assert.equal(dshExternal.looksLikeDsh('/usr/bin/node server.js'), false);
  assert.equal(dshExternal.looksLikeDsh(''), false);
  assert.equal(dshExternal.looksLikeDsh(undefined), false);
  // 名字里带 dsh 但不是它
  assert.equal(dshExternal.looksLikeDsh('/usr/local/bin/dsh-locate --help'), false);
});

test('parseUnixPs: 命中外部实例并带出 pid', () => {
  const ps = [
    '    1     1 /sbin/launchd',
    '  1015  1015 /Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
  ].join('\n');
  const hit = dshExternal.parseUnixPs(ps, 0);
  assert.equal(hit.pid, 1015);
});

test('parseUnixPs: 跳过自己那一组（pgid === ownPgid）', () => {
  const ps = [
    '  2200  2200 /Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
    '  2210  2200 /usr/bin/node dist/server.js web --no-open --port 0',
  ].join('\n');
  assert.equal(dshExternal.parseUnixPs(ps, 2200), null);
  // 换成别人那一组就要认出来
  assert.equal(dshExternal.parseUnixPs(ps, 9999).pid, 2200);
});

test('parseUnixPs: 空输出与脏行不抛错', () => {
  assert.equal(dshExternal.parseUnixPs('', 0), null);
  assert.equal(dshExternal.parseUnixPs('garbage line\n\n  12  abc x', 0), null);
});

test('parseWinTasklist: 有进程就读出 pid', () => {
  const out = '"DeepSeek Harness.exe","4321","Console","1","120,000 K"\r\n';
  assert.equal(dshExternal.parseWinTasklist(out).pid, 4321);
});

test('parseWinTasklist: 没有进程时返回 null', () => {
  assert.equal(
    dshExternal.parseWinTasklist('INFO: No tasks are running which match the specified criteria.\r\n'),
    null
  );
  assert.equal(dshExternal.parseWinTasklist(''), null);
});

test('findExternal: exec 抛错时当作没发现（不挡住启动）', () => {
  const hit = dshExternal.findExternal({
    platform: 'linux',
    exec: () => {
      throw new Error('ps 不存在');
    },
  });
  assert.equal(hit, null);
});

test('findExternal: 注入 ps 输出，自己那组跳过、别人的要报出来', () => {
  const ps = [
    '    1     1 /sbin/launchd',
    '  2200  2200 /Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
    '  3100  3100 /usr/bin/node dsh-desktop-host/lib/cli.js web --no-open',
  ].join('\n');
  const exec = () => ps;

  // 3100 是我们自己起的 → 只剩 2200 这个外部实例
  const hit = dshExternal.findExternal({ platform: 'linux', exec, ownPgid: 3100 });
  assert.equal(hit.pid, 2200);

  // 换成 2200 是我们自己 → 只剩 3100
  assert.equal(
    dshExternal.findExternal({ platform: 'linux', exec, ownPgid: 2200 }).pid,
    3100
  );
});
