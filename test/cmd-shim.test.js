'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { windowsShellLine, windowsShellArgs } = require('../src/hall/cmd-shim');

const BIN = 'C:\\Program Files\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd';
const ARGS = ['web', '--no-open', '--port', '0'];

test('含空格的 .cmd 路径：整条命令用一对引号包住，每段各自加引号', () => {
  const line = windowsShellLine(BIN, ARGS);
  assert.equal(
    line,
    '"' +
      '"' + BIN + '" "web" "--no-open" "--port" "0"' +
      '"'
  );
});

test('/d /s /c 三个开关一个都不能少，且命令是最后一个参数', () => {
  const argv = windowsShellArgs(BIN, ARGS);
  assert.deepEqual(argv.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(argv.length, 4);
  assert.equal(argv[3], windowsShellLine(BIN, ARGS));
});

test('没有参数时也不产生空引号', () => {
  assert.equal(windowsShellLine('C:\\a b\\dsh.cmd', []), '""C:\\a b\\dsh.cmd""');
});

test('参数里带引号时用两个引号转义，不破坏外层结构', () => {
  const line = windowsShellLine('dsh.cmd', ['--title=a"b']);
  assert.equal(line, '""dsh.cmd" "--title=a""b""');
});
