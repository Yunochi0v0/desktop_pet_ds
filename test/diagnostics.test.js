'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const logger = require('../src/hall/logger');
const diagnostics = require('../src/hall/diagnostics');

test('日志脱敏：token、sk- key、Bearer', () => {
  const raw = [
    'url=http://127.0.0.1:3080/?token=abc123&x=1',
    'key=sk-abcdefgh12345678',
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
  ].join('\n');

  const masked = logger.mask(raw);
  assert.doesNotMatch(masked, /abc123/);
  assert.doesNotMatch(masked, /sk-abcdefgh/);
  assert.doesNotMatch(masked, /eyJhbGciOiJIUzI1NiJ9/);
  assert.match(masked, /token=\*\*\*/);
  assert.match(masked, /sk-\*\*\*/);
});

test('从地址里取端口', () => {
  assert.equal(diagnostics.safePort('http://127.0.0.1:3080/?token=x'), '3080');
  assert.equal(diagnostics.safePort('https://example.com/x'), '443');
  assert.equal(diagnostics.safePort('not a url'), '');
  assert.equal(diagnostics.safePort(''), '');
});

test('诊断文本包含关键字段，且不泄露 token', () => {
  const result = diagnostics.build({
    dshBin: '/definitely/not/here/dsh',
    dshVersion: 'dsh 1.2.3',
    status: 'error',
    message: '启动失败',
    autoStart: true,
    restartAttempt: 2,
    dshUrl: 'http://127.0.0.1:3080/?token=secret-token',
    dshProc: false,
    dshStarting: false,
    credentialsFile: '/tmp/no-such-credentials.yaml',
    configFile: '/tmp/hall-config.json',
    workspaceDir: '/tmp/ws',
    appVersion: '0.1.1',
    electronVersion: '45.0.0',
  });

  assert.equal(result.ok, true);
  assert.equal(result.dshBinExists, false);
  assert.equal(result.port, '3080');
  assert.equal(result.status, 'error');
  assert.match(result.text, /dsh 1\.2\.3/);
  assert.match(result.text, /启动失败/);
  assert.doesNotMatch(result.text, /secret-token/);
});

test('describeView：三种「看不到窗口」要能区分开', () => {
  assert.equal(diagnostics.describeView(null), '未创建');
  assert.equal(diagnostics.describeView({ hidden: true }), '隐藏中（不在工作台页）');
  assert.equal(
    diagnostics.describeView({ hidden: false, bounds: null }),
    '没有位置：页面没上报矩形'
  );
  assert.equal(
    diagnostics.describeView({ bounds: { x: 0, y: 0, width: 0, height: 0 } }),
    '尺寸异常 0×0'
  );
  assert.equal(
    diagnostics.describeView({ bounds: { x: 10, y: 20, width: 800, height: 500 } }),
    '10,20 800×500'
  );
  assert.equal(
    diagnostics.describeView({
      bounds: { x: 10, y: 20, width: 800, height: 500 },
      failed: '-105 ERR_CONNECTION_RESET',
    }),
    '加载失败：-105 ERR_CONNECTION_RESET'
  );
});

test('未找到 dsh 时注明试过几处，方便判断是没装还是找错地方', () => {
  const out = diagnostics.build({
    status: 'missing',
    dshBinSource: 'none',
    dshTried: 12,
    dshBin: '',
  });
  assert.match(out.text, /dsh 来源: 未找到（已试 12 处）/);
});
