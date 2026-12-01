'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createReadBridge } = require('../src/bili/bridge');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-bridge-'));
}

async function setup(overrides) {
  const dir = tmpDir();
  const calls = [];
  const service = {
    async readBridge(action, params) {
      calls.push({ action, params });
      if (action === 'search') return { items: [{ bv: 'BV1xx411c7mD', title: '测试' }] };
      if (action === 'view') return { video: { bv: params.bv, title: '视频' }, subtitles: [], comments: [] };
      if (action === 'inbox') return { items: [] };
      return {};
    },
    ...overrides,
  };
  const bridge = createReadBridge({ service, dir, now: () => 1000 });
  const info = await bridge.start();
  const base = `http://127.0.0.1:${info.port}`;
  return { dir, calls, service, bridge, info, base };
}

test('bridge：无 token 401，token 正确能读搜索', async () => {
  const { base, info, bridge } = await setup();
  const noAuth = await fetch(`${base}/read?action=search&keyword=猫`);
  assert.equal(noAuth.status, 401);

  const res = await fetch(`${base}/read?action=search&keyword=猫`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.items[0].bv, 'BV1xx411c7mD');
  await bridge.stop();
});

test('bridge：POST 一律 404，没有写路由', async () => {
  const { base, info, bridge } = await setup();
  const res = await fetch(`${base}/read`, { method: 'POST', headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(res.status, 404);
  await bridge.stop();
});

test('bridge：团队禁用返回 403 TEAM_DISABLED，且不调 service', async () => {
  const { base, info, bridge, calls } = await setup();
  bridge.setDisabled(true, 'team', 2000);
  const res = await fetch(`${base}/read?action=search&keyword=猫`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(res.status, 403);
  const body = await res.json();
  assert.equal(body.error, 'TEAM_DISABLED');
  assert.equal(calls.length, 0);
  await bridge.stop();
});

test('bridge：读成功后写 activeUntil 与 port，token 文件 0600', async () => {
  const { base, info, bridge } = await setup();
  await fetch(`${base}/read?action=view&bv=BV1xx411c7mD`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  const state = JSON.parse(fs.readFileSync(info.statePath, 'utf8'));
  assert.equal(state.mode, 'read');
  assert.equal(state.command, 'view');
  assert.equal(state.port, info.port);
  assert.ok(state.activeUntil > 1000);
  const mode = fs.statSync(info.tokenPath).mode & 0o777;
  assert.equal(mode, 0o600);
  await bridge.stop();
});

test('bridge：未登录/未知动作映射为 401/400', async () => {
  const { base, info, bridge } = await setup({
    async readBridge(action) {
      if (action === 'inbox') {
        const err = new Error('登录已失效');
        err.name = 'BiliAuthError';
        throw err;
      }
      return {};
    },
  });
  const auth = { headers: { Authorization: `Bearer ${info.token}` } };
  assert.equal((await fetch(`${base}/read?action=inbox`, auth)).status, 401);
  assert.equal((await fetch(`${base}/read?action=write`, auth)).status, 400);
  await bridge.stop();
});

test('bridge：团队模式放行只读，并把 team 标记传给 service', async () => {
  let seen = null;
  const { base, info, bridge, calls } = await setup({
    async readBridge(action, params, options) {
      seen = options;
      calls.push({ action, params });
      return { items: [{ bv: 'BV1xx411c7mD', title: '团队测试' }] };
    },
  });
  bridge.setMode('team');
  const res = await fetch(`${base}/read?action=search&keyword=猫`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(res.status, 200);
  assert.equal(seen.team, true);
  assert.equal(calls[0].action, 'search');
  const state = JSON.parse(fs.readFileSync(info.statePath, 'utf8'));
  assert.equal(state.mode, 'team', '读一次之后团队标记不能被冲成 read');
  await bridge.stop();
});

test('bridge：重启后清掉上一轮的团队/禁用/activeUntil', async () => {
  const dir = tmpDir();
  const statePath = path.join(dir, 'state.json');
  fs.writeFileSync(statePath, JSON.stringify({
    mode: 'team', disabled: true, disabledReason: 'team', disabledUntil: 9e15, activeUntil: 9e15, command: 'view',
  }));
  const service = { async readBridge() { return {}; } };
  const bridge = createReadBridge({ service, dir, now: () => 1000 });
  const info = await bridge.start();
  const state = JSON.parse(fs.readFileSync(info.statePath, 'utf8'));
  assert.equal(state.mode, 'normal');
  assert.equal(state.disabled, false);
  assert.equal(state.disabledUntil, 0);
  assert.equal(state.activeUntil, 0);
  await bridge.stop();
});
