'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T = require('../src/hall/team-bindings');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-team-'));
}

function fakeHome(patchYml, credentialsYml) {
  const home = tmpDir();
  const dir = path.join(home, '.dsh', 'profiles', 'web');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cordis.patch.yml'), patchYml, 'utf8');
  if (credentialsYml != null) {
    fs.writeFileSync(path.join(home, '.dsh', '.credentials.yaml'), credentialsYml, 'utf8');
  }
  return home;
}

const PATCH = `# test
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      moonshotai-cn:
        apiKeyEnv: MOONSHOTAI_CN_API_KEY
        models:

          - id: kimi-k3
            name: kimi-k3
      glm:
        displayName: 智谱GLM
        apiKeyEnv: GLM_API_KEY
        api: openai-completions

- id: subagent-model-selection-settings
  name: "@deepseek-ai/dsh-tool-subagent/model-selection-settings"
  config:
    enabled: true
    allowedModels:
      - provider: deepseek-official
        model: deepseek-flash
      - provider: moonshotai-cn
        model: kimi-k3
`;

const CREDS = `version: 1
records:
  deepseek-account-platform/default:
    kind: token
refs:
  DEEPSEEK_API_KEY: x
  MOONSHOTAI_CN_API_KEY: y
  GLM_API_KEY: z
`;

// ---------------------------------------------------------------- 读写

test('没有 bindings.json 时用默认值，solo 模式', () => {
  const dir = tmpDir();
  const b = T.readBindings(dir);
  assert.equal(b.mode, 'solo');
  assert.equal(b.bindings.lead.character, 'ds');
  assert.equal(b.bindings.coder.provider, 'moonshotai-cn');
  assert.equal(b.bindings.tester.model, 'glm-4-plus');
});

test('写进去再读回来一致，且自带 updatedAt', () => {
  const dir = tmpDir();
  T.writeBindings(dir, {
    mode: 'team',
    bindings: {
      lead: { character: 'glm', provider: 'glm', model: 'glm-4-flash' },
      coder: { character: 'ds', provider: 'deepseek-account', model: 'deepseek-v4-pro' },
      tester: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k2.6' },
    },
  });
  const b = T.readBindings(dir);
  assert.equal(b.mode, 'team');
  assert.equal(b.bindings.lead.model, 'glm-4-flash');
  assert.equal(b.bindings.coder.provider, 'deepseek-account');
  assert.equal(b.bindings.tester.model, 'kimi-k2.6');

  const raw = JSON.parse(fs.readFileSync(T.bindingsPath(dir), 'utf8'));
  assert.ok(raw.updatedAt);
});

test('文件坏掉时回到默认值，不抛异常', () => {
  const dir = tmpDir();
  fs.writeFileSync(T.bindingsPath(dir), '{ not json', 'utf8');
  const b = T.readBindings(dir);
  assert.equal(b.bindings.lead.character, 'ds');
  assert.equal(b.mode, 'solo');
});

test('非法 mode 和缺字段都会被补正', () => {
  const n = T.normalize({ mode: 'nope', bindings: { lead: { model: 'x' } } });
  assert.equal(n.mode, 'solo');
  assert.equal(n.bindings.lead.character, 'ds'); // 缺角色补默认
  assert.equal(n.bindings.lead.model, 'x');      // 给了的保留
  assert.equal(n.bindings.tester.provider, 'glm');
});

// ---------------------------------------------------------------- DSH 配置解析

test('解析子智能体白名单：开关和路由都对', () => {
  const p = T.parseSubagentPolicy(PATCH);
  assert.equal(p.present, true);
  assert.equal(p.enabled, true);
  assert.deepEqual(p.allowedModels, [
    { provider: 'deepseek-official', model: 'deepseek-flash' },
    { provider: 'moonshotai-cn', model: 'kimi-k3' },
  ]);
});

test('没有这个条目时按「没配过」处理', () => {
  const p = T.parseSubagentPolicy(PATCH.replace(/subagent-model-selection-settings[\s\S]*/, ''));
  assert.equal(p.present, false);
  assert.equal(p.enabled, false);
  assert.deepEqual(p.allowedModels, []);
});

test('enabled: false 能被读出来（不是有配置就算开）', () => {
  const p = T.parseSubagentPolicy(PATCH.replace('enabled: true', 'enabled: false'));
  assert.equal(p.enabled, false);
  assert.equal(p.allowedModels.length, 2);
});

test('解析 provider 列表与它的 apiKeyEnv', () => {
  const providers = T.parseProviders(PATCH);
  assert.deepEqual(Object.keys(providers).sort(), ['glm', 'moonshotai-cn']);
  assert.equal(providers['moonshotai-cn'].apiKeyEnv, 'MOONSHOTAI_CN_API_KEY');
  assert.equal(providers.glm.apiKeyEnv, 'GLM_API_KEY');
});

test('credentials 只取 refs 里的键名', () => {
  const home = fakeHome(PATCH, CREDS);
  const keys = T.credentialKeys(home);
  assert.ok(keys.has('DEEPSEEK_API_KEY'));
  assert.ok(keys.has('MOONSHOTAI_CN_API_KEY'));
  assert.ok(!keys.has('kind'));
});

// ---------------------------------------------------------------- 预检

test('solo 模式只查工作区，不纠结白名单', () => {
  const home = fakeHome(PATCH, CREDS);
  const dir = tmpDir();
  const res = T.checkTeam({ home, userData: dir, workspace: dir });
  assert.equal(res.mode, 'solo');
  assert.ok(res.items.some((x) => x.id === 'workspace'));
  assert.ok(!res.items.some((x) => x.id.startsWith('route:')));
  assert.equal(res.ok, true);
});

test('team 模式全绿：开关开、路由在白名单、Key 齐、工作区可写', () => {
  const home = fakeHome(PATCH, CREDS);
  const dir = tmpDir();
  const bindings = {
    mode: 'team',
    bindings: {
      lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
      coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
      tester: { character: 'glm', provider: 'glm', model: 'glm-4-plus' },
    },
  };
  // glm-4-plus 不在白名单里 → 应该红一条
  const bad = T.checkTeam({ home, userData: dir, bindings, workspace: dir });
  assert.equal(bad.ok, false);
  const tester = bad.items.find((x) => x.id === 'route:tester');
  assert.equal(tester.ok, false);
  assert.match(tester.detail, /不在白名单/);

  // 换成白名单内的一条就全绿
  bindings.bindings.tester.model = 'kimi-k3';
  bindings.bindings.tester.provider = 'moonshotai-cn';
  const good = T.checkTeam({ home, userData: dir, bindings, workspace: dir });
  assert.equal(good.ok, true);
  assert.equal(good.routes.length, 2);
});

test('开关关着时，即使路由在白名单里也算不过（Lead 派不出去）', () => {
  const home = fakeHome(PATCH.replace('enabled: true', 'enabled: false'), CREDS);
  const dir = tmpDir();
  const bindings = {
    mode: 'team',
    bindings: {
      lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
      coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
      tester: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
    },
  };
  const res = T.checkTeam({ home, userData: dir, bindings, workspace: dir });
  assert.equal(res.ok, false);
  const sw = res.items.find((x) => x.id === 'switch');
  assert.equal(sw.ok, false);
  assert.match(sw.detail, /关闭中/);
  assert.equal(res.items.find((x) => x.id === 'route:lead').ok, false);
});

test('缺 Key 会被点名', () => {
  const home = fakeHome(PATCH, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: x\n');
  const dir = tmpDir();
  const bindings = {
    mode: 'team',
    bindings: {
      lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
      coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
      tester: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
    },
  };
  const res = T.checkTeam({ home, userData: dir, bindings, workspace: dir });
  const key = res.items.find((x) => x.id === 'key:moonshotai-cn');
  assert.equal(key.ok, false);
  assert.match(key.detail, /MOONSHOTAI_CN_API_KEY/);
});

test('工作区不存在时判不可写', () => {
  const home = fakeHome(PATCH, CREDS);
  const dir = tmpDir();
  const res = T.checkTeam({ home, userData: dir, workspace: path.join(dir, 'not-there') });
  const ws = res.items.find((x) => x.id === 'workspace');
  assert.equal(ws.ok, false);
});

test('找不到任何 profile 时给出明确原因，而不是崩', () => {
  const home = tmpDir();
  const dir = tmpDir();
  const res = T.checkTeam({ home, userData: dir, workspace: dir });
  const sw = res.items.find((x) => x.id === 'switch');
  assert.equal(sw.ok, false);
  assert.match(sw.detail, /找不到/);
});

test('角色清单是三个内置角色', () => {
  assert.deepEqual(T.listCharacters().map((c) => c.id), ['ds', 'kimi', 'glm']);
});

// ---------------------------------------------------------------- 会话级授权
//
// profile 里的白名单是「能勾哪些」，会话自己的 policy 是「这个会话实际能用哪些」。
// 两者都要过，否则 Lead 派子智能体时会话会被拒。

const PATCH3 = `# test
- id: llm-pi-ai
  name: "@deepseek-ai/dsh-llm-pi-ai"
  config:
    providers:
      - id: moonshotai-cn
        apiKeyEnv: MOONSHOTAI_CN_API_KEY
        name: Kimi
      - id: glm
        apiKeyEnv: GLM_API_KEY
        name: 智谱 GLM
- id: subagent-model-selection-settings
  name: "@deepseek-ai/dsh-tool-subagent/model-selection-settings"
  config:
    enabled: true
    allowedModels:
      - provider: deepseek-official
        model: deepseek-flash
      - provider: moonshotai-cn
        model: kimi-k3
      - provider: glm
        model: glm-4-plus
`;

const TEAM3 = {
  mode: 'team',
  bindings: {
    lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
    coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
    tester: { character: 'glm', provider: 'glm', model: 'glm-4-plus' },
  },
};

const SESSION_ROUTES = [
  { provider: 'deepseek-official', model: 'deepseek-flash' },
  { provider: 'moonshotai-cn', model: 'kimi-k3' },
  { provider: 'glm', model: 'glm-4-plus' },
];

test('会话授权齐全时不额外报错', () => {
  const home = fakeHome(PATCH3, CREDS);
  const res = T.checkTeam({
    home,
    userData: tmpDir(),
    bindings: TEAM3,
    workspace: home,
    sessionRoutes: SESSION_ROUTES,
  });
  const item = res.items.find((x) => x.id === 'session');
  assert.equal(item.ok, true);
  assert.match(item.detail, /3 条路由/);
});

test('会话授权缺一条：点名是哪个职责，并提示换新会话', () => {
  const home = fakeHome(PATCH3, CREDS);
  const res = T.checkTeam({
    home,
    userData: tmpDir(),
    bindings: TEAM3,
    workspace: home,
    sessionRoutes: SESSION_ROUTES.filter((r) => r.provider !== 'glm'),
  });
  const item = res.items.find((x) => x.id === 'session');
  assert.equal(item.ok, false);
  assert.match(item.detail, /Tester/);
  assert.match(item.detail, /glm\/glm-4-plus/);
  assert.match(item.detail, /新会话/);
});

test('老会话（授权为空）也算不过', () => {
  const home = fakeHome(PATCH3, CREDS);
  const res = T.checkTeam({
    home,
    userData: tmpDir(),
    bindings: TEAM3,
    workspace: home,
    sessionRoutes: [],
  });
  const item = res.items.find((x) => x.id === 'session');
  assert.equal(item.ok, false);
  assert.equal(res.ok, false);
});

test('拿不到会话授权（读不到日志）时不误报', () => {
  const home = fakeHome(PATCH3, CREDS);
  const res = T.checkTeam({
    home,
    userData: tmpDir(),
    bindings: TEAM3,
    workspace: home,
    sessionRoutes: null,
  });
  assert.equal(res.items.some((x) => x.id === 'session'), false);
});

test('单人模式不查会话授权', () => {
  const home = fakeHome(PATCH3, CREDS);
  const res = T.checkTeam({
    home,
    userData: tmpDir(),
    bindings: { ...TEAM3, mode: 'solo' },
    workspace: home,
    sessionRoutes: [],
  });
  assert.equal(res.items.some((x) => x.id === 'session'), false);
});
