'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const B = require('../src/hall/team-brief');

const BINDINGS = {
  mode: 'team',
  bindings: {
    lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
    coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
    tester: { character: 'glm', provider: 'glm', model: 'glm-4-plus' },
  },
};

test('单人任务单：原话 + 产物目录，不塞团队规则', () => {
  const brief = B.buildBrief({
    mode: 'solo',
    task: '把 README 里的错别字改一下',
    workspace: '/tmp/ws',
    bindings: BINDINGS.bindings,
  });
  assert.match(brief, /错别字/);
  assert.match(brief, /\/tmp\/ws\/outputs\//);
  // 单人模式不该出现团队指令，否则模型会去找根本不存在的队友
  assert.doesNotMatch(brief, /Coder/);
  assert.doesNotMatch(brief, /Tester/);
  assert.doesNotMatch(brief, /team_task_create/);
});

test('空任务产出空串（上层据此拦下）', () => {
  assert.equal(B.buildBrief({ mode: 'team', task: '   ', bindings: BINDINGS.bindings }), '');
  assert.equal(B.buildSoloBrief({ task: '' }), '');
});

test('团队任务单：三条路由都写成 provider + model', () => {
  const brief = B.buildTeamBrief({
    task: '给设置页加一个深色开关',
    workspace: '/tmp/ws',
    bindings: BINDINGS.bindings,
  });
  assert.match(brief, /deepseek-official/);
  assert.match(brief, /moonshotai-cn/);
  assert.match(brief, /kimi-k3/);
  assert.match(brief, /"glm"/);
  assert.match(brief, /glm-4-plus/);
});

test('团队任务单：强调串行，不许并行开两个子代理', () => {
  const brief = B.buildTeamBrief({
    task: 'x',
    workspace: '/tmp/ws',
    bindings: BINDINGS.bindings,
  });
  assert.match(brief, /串行/);
  assert.match(brief, /不要并行/);
});

test('团队任务单：产物路径带 outputs/', () => {
  const brief = B.buildTeamBrief({
    task: 'x',
    workspace: '/Users/me/proj/',
    bindings: BINDINGS.bindings,
  });
  assert.match(brief, /\/Users\/me\/proj\/outputs\//);
  // 末尾斜杠不该被拼成双斜杠
  assert.doesNotMatch(brief, /proj\/\/outputs/);
});

test('团队任务单：写清每个职责做什么，Lead 不干活只拆派验', () => {
  const brief = B.buildTeamBrief({ task: 'x', workspace: '/w', bindings: BINDINGS.bindings });
  assert.match(brief, /拆任务/);
  assert.match(brief, /写代码/);
  assert.match(brief, /跑验证/);
});

test('同一个角色兼任两个职责时点出「同一个角色」', () => {
  const brief = B.buildTeamBrief({
    task: 'x',
    workspace: '/w',
    bindings: {
      lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
      coder: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
      tester: { character: 'glm', provider: 'glm', model: 'glm-4-plus' },
    },
  });
  assert.match(brief, /同一个角色/);
});

test('缺路由时不编造 provider/model，退回默认说明', () => {
  const brief = B.buildTeamBrief({
    task: 'x',
    workspace: '/w',
    bindings: {
      lead: { character: 'ds' },
      coder: { character: 'kimi' },
      tester: { character: 'glm' },
    },
  });
  assert.match(brief, /没配路线/);
  assert.doesNotMatch(brief, /provider: ""/);
});

test('roster：solo 只给 Lead，team 给三条', () => {
  assert.equal(B.roster(BINDINGS.bindings, 'solo').length, 1);
  const team = B.roster(BINDINGS.bindings, 'team');
  assert.deepEqual(team.map((r) => r.duty), ['lead', 'coder', 'tester']);
  assert.equal(team[1].route.model, 'kimi-k3');
});

test('未知角色名回落到职责名，不显示 undefined', () => {
  const brief = B.buildTeamBrief({
    task: 'x',
    workspace: '/w',
    bindings: {
      lead: { character: 'zzz', provider: 'p', model: 'm' },
      coder: {},
      tester: {},
    },
  });
  assert.doesNotMatch(brief, /undefined/);
  assert.doesNotMatch(brief, /null/);
});
