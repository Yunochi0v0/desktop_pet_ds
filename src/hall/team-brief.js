'use strict';

/**
 * 团队任务单：把「用户想要什么」翻译成 Lead 能照着执行的一段话。
 *
 * 这里**只产出 prompt**，不派活 —— 派活是 DSH 的活。
 * Team 模式打开后，Lead 手上会多出这些工具：
 *   · team_task_create / list / get / update  —— 共享任务板
 *   · subagent（可带 provider+model）/ subagent_fork
 *   · send_message / wait_agent / list_agents / interrupt_agent
 * 所以任务单要做的是：说清目标、说清谁是谁、说清串行规则，
 * 而不是教它怎么调工具（那是 DSH 自己的事，写多了反而打架）。
 */

/** 工作口径的人格。桌宠那套撒娇 / 叹气在干活时是噪音，这里只留判断风格。 */
const WORK_VOICE = {
  ds: '说话短，判断先行：先给结论，再解释为什么。不商量，不客套，不写「让我来帮你」这种开场。',
  kimi: '先读完再动手；不确定就直说不确定，不编造结果。交付前自己检查一遍。句子短。',
  glm: '先确认目标再动手，不拿用户的重要事项开玩笑。只报有证据的问题，没验证过的不要当成结论。做完再摸鱼。',
};

const DUTY_ROLE = {
  lead: { title: 'Lead', job: '拆任务、派活、验收产物、汇总结果' },
  coder: { title: 'Coder', job: '写代码、改文件、出具体实现' },
  tester: { title: 'Tester', job: '跑验证、挑问题、给明确结论' },
};

const DUTY_ORDER = ['lead', 'coder', 'tester'];

function labelOf(character, fallback) {
  const id = String(character || '');
  if (id === 'ds') return 'DS';
  if (id === 'kimi') return 'Kimi';
  if (id === 'glm') return 'GLM';
  return fallback || id || '模型';
}

function routeOf(entry) {
  const e = entry || {};
  const provider = String(e.provider || '').trim();
  const model = String(e.model || '').trim();
  return provider && model ? { provider, model } : null;
}

/**
 * 拼一段「谁是谁」。只列 solo/team 实际要用的职责。
 */
function roster(bindings, mode) {
  const b = bindings || {};
  const duties = mode === 'team' ? DUTY_ORDER : ['lead'];
  return duties.map((duty) => {
    const entry = b[duty] || {};
    const role = DUTY_ROLE[duty];
    const name = labelOf(entry.character, duty);
    const route = routeOf(entry);
    return {
      duty,
      ...role,
      name,
      route,
      voice: WORK_VOICE[entry.character] || '',
      // 同一个角色兼任多个职责时要点出来，否则 Lead 会以为是两个不同的人
      shared: duty !== 'lead' && b.lead && entry.character === b.lead.character,
    };
  });
}

function tidy(text) {
  return String(text == null ? '' : text).replace(/\r\n/g, '\n').trim();
}

/**
 * 单人模式：一句话都不多写，就是用户原话 + 产物目录。
 * 多加的每一条指令都会挤掉模型原本的判断。
 */
function buildSoloBrief({ task, workspace }) {
  const body = tidy(task);
  if (!body) return '';
  const out = workspace ? `${String(workspace).replace(/[\\/]+$/, '')}/outputs/` : 'outputs/';
  return [body, '', `产物放 ${out}。`].join('\n');
}

/**
 * 团队模式任务单。
 *
 * @param {{task:string, workspace:string, bindings:object}} input
 */
function buildTeamBrief({ task, workspace, bindings }) {
  const body = tidy(task);
  if (!body) return '';

  const rows = roster(bindings, 'team');
  const lead = rows.find((r) => r.duty === 'lead');
  const mates = rows.filter((r) => r.duty !== 'lead');
  const out = workspace ? `${String(workspace).replace(/[\\/]+$/, '')}/outputs/` : 'outputs/';

  const lines = [];
  lines.push('【团队任务】');
  lines.push(body);
  lines.push('');

  lines.push('【你是谁】');
  const leadRoute = lead.route ? `（模型 ${lead.route.provider} / ${lead.route.model}）` : '';
  lines.push(
    `你是这次任务的 ${lead.title}（${lead.name}）${leadRoute}，${lead.job}。${
      lead.voice ? lead.voice : ''
    }`
  );
  lines.push('');

  lines.push('【你手上的人】');
  for (const m of mates) {
    const route = m.route ? `${m.route.provider} / ${m.route.model}` : '（没配路线，用默认）';
    const shared = m.shared ? '，和你是同一个角色，只是职责不同' : '';
    lines.push(
      `- ${m.title}「${m.duty}」：${m.name}${shared}。职责是${m.job}。模型 ${route}。`
    );
    if (m.voice) lines.push(`  说话口径：${m.voice}`);
  }
  lines.push('');

  lines.push('【怎么做】');
  lines.push('1. 先在任务板上建任务（team_task_create），一个子任务一条，写清谁做、验收标准是什么。');
  lines.push(
    '2. 派 Coder 时用 subagent 工具，**provider 和 model 必须一起给**，只给强度会被拒：'
  );
  const coder = mates.find((m) => m.duty === 'coder');
  if (coder && coder.route) {
    lines.push(`   provider: "${coder.route.provider}"，model: "${coder.route.model}"，name: "coder"`);
  }
  lines.push('3. Coder 交付后你自己先看产物。不合格就把具体问题写清楚，再派一次，最多 2 次。');
  lines.push('4. Coder 过了之后**再**派 Tester（严格串行，不要并行开两个子代理改同一批文件）。');
  const tester = mates.find((m) => m.duty === 'tester');
  if (tester && tester.route) {
    lines.push(`   Tester 的 provider: "${tester.route.provider}"，model: "${tester.route.model}"，name: "tester"`);
  }
  lines.push('5. 子任务的 prompt 里必须带：它的角色身份（一句话）、职责、输入、验收标准、产物路径。');
  lines.push('6. 全部做完后把任务板上的条目更新成完成，然后给我一段汇总：做了什么、产物在哪、还有什么没解决。');
  lines.push('');

  lines.push('【硬规则】');
  lines.push(`- 产物一律写到 ${out}，不要散在工作区根目录。`);
  lines.push('- 不要并行派 Coder 和 Tester。');
  lines.push('- 任务小到一次改动就能完成时，你自己做，不用为了凑流程硬拆。');
  lines.push('- 子代理失败别自己编个结果顶上；写清失败原因，重试最多 2 次，还不行就报给我。');
  lines.push('- 汇总只说发生过的事，不要写你没验证过的「应该没问题」。');

  return lines.join('\n');
}

/**
 * 按模式选任务单。
 */
function buildBrief({ mode, task, workspace, bindings }) {
  if (String(mode || 'solo') === 'team') return buildTeamBrief({ task, workspace, bindings });
  return buildSoloBrief({ task, workspace });
}

module.exports = {
  WORK_VOICE,
  DUTY_ROLE,
  buildBrief,
  buildSoloBrief,
  buildTeamBrief,
  roster,
};
