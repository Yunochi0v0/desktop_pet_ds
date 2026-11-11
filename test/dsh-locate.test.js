'use strict';

// 这些用例守的是真实故障：
//   Windows 用户在「dsh 路径」里填了安装目录（C:\Users\…\deepseek-harness），
//   旧代码只认文件，直接拒绝，之后没有任何兜底能找到 dsh，
//   界面永远是「未找到」，用户以为自己没登录。
//
// 所有用例都显式传 platform / env / home / systemProbe，
// 否则会读到这台机器上真实的 /Applications/DeepSeek Harness.app，
// 在别人机器上跑就红。

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const locate = require('../src/hall/dsh-locate');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-dsh-'));
}

function touch(p, mode = 0o755) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, '#!/bin/sh\n');
  if (process.platform !== 'win32') fs.chmodSync(p, mode);
  return p;
}

test('目录里按官方安装结构找到 dsh.cmd', () => {
  const dir = tmp();
  const exe = touch(path.join(dir, 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd'));
  assert.equal(locate.findInDir(dir, { platform: 'win32' }), exe);
});

test('目录里按 bin/ 结构找到 dsh', () => {
  const dir = tmp();
  const exe = touch(path.join(dir, 'bin', 'dsh'));
  assert.equal(locate.findInDir(dir, { platform: 'linux' }), exe);
});

test('目录里没有 dsh 时返回空串，不抛错', () => {
  const dir = tmp();
  touch(path.join(dir, 'src', 'index.js'));
  assert.equal(locate.findInDir(dir, { platform: 'win32' }), '');
  assert.equal(locate.findInDir(path.join(dir, '不存在'), { platform: 'win32' }), '');
});

test('目录本身不算可执行文件', () => {
  assert.equal(locate.isExecutableFile(tmp(), 'win32'), false);
});

test('手填文件：直接采用，source=configured', () => {
  const dir = tmp();
  const exe = touch(path.join(dir, 'dsh.cmd'));
  const r = locate.resolveDshBinary({
    configured: exe,
    platform: 'win32',
    env: {},
    home: dir,
    systemProbe: false,
  });
  assert.equal(r.bin, exe);
  assert.equal(r.source, 'configured');
});

test('手填目录：在里面展开，source=configured-dir', () => {
  const dir = tmp();
  const exe = touch(path.join(dir, 'cli', 'bin', 'dsh.cmd'));
  const r = locate.resolveDshBinary({
    configured: dir,
    platform: 'win32',
    env: {},
    home: tmp(),
    systemProbe: false,
  });
  assert.equal(r.bin, exe);
  assert.equal(r.source, 'configured-dir');
});

test('手填路径不存在：继续兜底到 PATH，而不是直接判死', () => {
  const binDir = tmp();
  const exe = touch(path.join(binDir, 'dsh.cmd'));
  const r = locate.resolveDshBinary({
    configured: path.join(tmp(), 'nope'),
    platform: 'win32',
    env: { PATH: binDir },
    home: tmp(),
    systemProbe: false,
  });
  assert.equal(r.bin, exe);
  assert.equal(r.source, 'path');
});

test('四级兜底全落空时返回空串与 source=none', () => {
  const r = locate.resolveDshBinary({
    platform: 'win32',
    env: { PATH: '' },
    home: tmp(),
    systemProbe: false,
  });
  assert.equal(r.bin, '');
  assert.equal(r.source, 'none');
  assert.ok(Array.isArray(r.tried));
});

test('Windows 候选位包含 npm 全局垫片与官方安装目录', () => {
  const list = locate.expandCandidates(
    'win32',
    {
      APPDATA: 'C:\\Users\\me\\AppData\\Roaming',
      LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local',
      USERPROFILE: 'C:\\Users\\me',
    },
    'C:\\Users\\me'
  );
  assert.ok(list.some((p) => p.endsWith(path.join('npm', 'dsh.cmd'))));
  assert.ok(list.some((p) => p.includes('DeepSeek Harness')));
  // 官方桌面端内置的是 dsh.exe，漏掉这个后缀等于漏掉装安装包的人
  assert.ok(list.includes(path.join('C:\\Users\\me\\AppData\\Local', 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.exe')));
});

test('官方安装目录里的 dsh.exe 也能找到（旧代码只试 .cmd）', () => {
  const root = tmp();
  const local = path.join(root, 'AppData', 'Local');
  const exe = touch(
    path.join(local, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.exe')
  );
  const r = locate.resolveDshBinary({
    platform: 'win32',
    env: { LOCALAPPDATA: local, PATH: '' },
    home: root,
    systemProbe: false,
  });
  assert.equal(r.bin, exe);
  assert.equal(r.source, 'candidate');
});

test('安装目录被改名时，仍能在 Programs 下扫到 dsh.exe', () => {
  const root = tmp();
  const local = path.join(root, 'AppData', 'Local');
  const exe = touch(
    path.join(local, 'Programs', 'DeepSeek-Harness-Custom', 'runtime', 'cli', 'bin', 'dsh.exe')
  );
  const r = locate.resolveDshBinary({
    platform: 'win32',
    env: { LOCALAPPDATA: local, PATH: '' },
    home: root,
    systemProbe: false,
  });
  assert.equal(r.bin, exe);
  assert.equal(r.source, 'candidate-dir');
});

test('macOS 候选位包含 Homebrew 与用户级 bin', () => {
  const list = locate.expandCandidates('darwin', {}, '/Users/me');
  assert.ok(list.includes('/opt/homebrew/bin/dsh'));
  // 期望值也要用 path.join：在 Windows 上跑测试时 '/' 拼出来的是 '\\'，
  // 直接写死 POSIX 字符串会红（这条在 CI 上真红过一次）。
  assert.ok(list.includes(path.join('/Users/me', '.local', 'bin', 'dsh')));
  assert.ok(list.some((p) => p.includes('DeepSeek Harness.app')));
});
