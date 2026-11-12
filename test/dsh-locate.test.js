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

test('桌面端装在 %LOCALAPPDATA% 下（不在 Programs）也能扫到', () => {
  // 新版安装器会把产品目录直接放进 AppData\Local，中间还夹一层版本目录。
  // 旧代码只看 LOCALAPPDATA\Programs，这条路径无论怎么拼都碰不到。
  const root = tmp();
  const local = path.join(root, 'AppData', 'Local');
  const exe = touch(
    path.join(local, 'DeepSeek Harness', 'app-1.2.3', 'resources', 'runtime', 'cli', 'bin', 'dsh.exe')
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

test('递归兜底够深：带版本目录的 resources/runtime/cli/bin 仍能找到', () => {
  const dir = tmp();
  const exe = touch(
    path.join(dir, 'app-9.9.9', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')
  );
  assert.equal(locate.findInDir(dir, { platform: 'win32' }), exe);
});

test('「未找到」时把试过的位置带回去，诊断面板才有东西可看', () => {
  const root = tmp();
  const local = path.join(root, 'AppData', 'Local');
  fs.mkdirSync(path.join(local, 'Programs', 'DeepSeek Harness'), { recursive: true });
  const r = locate.resolveDshBinary({
    platform: 'win32',
    env: { LOCALAPPDATA: local, PATH: '' },
    home: root,
    systemProbe: false,
  });
  assert.equal(r.bin, '');
  assert.ok(Array.isArray(r.tried) && r.tried.length > 0);
  assert.ok(r.tried.some((t) => t.from === 'candidate-dir'));
});

test('进程表兜底只在 Windows 生效，且失败不抛错', () => {
  assert.equal(locate.probeRunningProcesses('darwin'), '');
  assert.equal(locate.probeRunningProcesses('linux'), '');
  // win32 在 mac 上跑：powershell 不存在，必须安静返回空串
  assert.equal(locate.probeRunningProcesses('win32'), '');
});

test('macOS：app 被改名 / 装在 ~/Applications 时也能扫到', () => {
  const root = tmp();
  const resources = path.join(
    root, 'Applications', 'DeepSeek Harness 2.app', 'Contents', 'Resources'
  );
  const exe = touch(path.join(resources, 'runtime', 'cli', 'bin', 'dsh'));
  const dirs = locate.expandCandidateDirs('darwin', {}, root);
  assert.ok(dirs.includes(resources), '应该把改名后的 .app/Contents/Resources 列为扫描根');
  assert.equal(locate.findInDir(resources, { platform: 'darwin' }), exe);
});

test('reg query 输出能取出路径（真实格式带 4 空格缩进）', () => {
  const out = [
    '',
    'HKEY_CURRENT_USER\\Software\\DeepSeekHarness\\Command',
    '    Directory    REG_SZ    C:\\Users\\me\\AppData\\Local\\DeepSeek Harness\\resources\\runtime\\cli\\bin',
    '',
  ].join('\r\n');
  assert.equal(
    locate.parseRegQuery(out),
    'C:\\Users\\me\\AppData\\Local\\DeepSeek Harness\\resources\\runtime\\cli\\bin'
  );
});

test('REG_EXPAND_SZ 也能取出来；没有值行时返回空串', () => {
  const out = '    Path    REG_EXPAND_SZ    %LOCALAPPDATA%\\Programs\\x\r\n';
  assert.equal(locate.parseRegQuery(out), '%LOCALAPPDATA%\\Programs\\x');
  assert.equal(locate.parseRegQuery('错误: 系统找不到指定的注册表项或值。'), '');
});

test('注册表探测只在 Windows 生效（mac/linux 直接返回空）', () => {
  assert.equal(locate.probeRegistry('darwin', {}), '');
  assert.equal(locate.probeRegistry('linux', {}), '');
});
