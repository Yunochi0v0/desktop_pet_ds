// =============================================================================
// Prompt Pet · Hall · 脚本钩子
//
// 在几个固定时刻跑一条用户自己写的命令：答完、提交、场景切换、专注结束。
//
// 安全上只做三件事，而且都是「拦一部分」而不是「保证安全」：
//   1. 不预置任何命令，必须用户自己添加，并在界面上写明「以你的身份运行」；
//   2. 参数只走显式环境变量（PET_EVENT / PET_STATE / PET_WORKSPACE），
//      不把会话内容、提问正文拼进命令行；
//   3. 单次超时 20 秒、输出截断、同一个钩子不并发。
//
// 命令本身交给用户登录 shell 执行，所以它有你的全部权限——
// 这一点在界面和文档里都要写清楚，不能含糊。
// =============================================================================

'use strict';

const MAX_HOOKS = 10;
const MAX_COMMAND = 400;
const TIMEOUT_MS = 20000;
const MAX_OUTPUT = 4000;

const EVENTS = [
  { id: 'done', label: '答完', hint: '一轮回答结束' },
  { id: 'submit', label: '提交', hint: '你发出一个问题时' },
  { id: 'state', label: '切场景', hint: '工作 / 吃饭 / 睡觉切换时' },
  { id: 'focus-end', label: '专注结束', hint: '完成一轮专注时' },
];

const EVENT_IDS = EVENTS.map((e) => e.id);
const STATE_IDS = ['work', 'eat', 'sleep'];

function eventLabel(id) {
  const hit = EVENTS.find((e) => e.id === id);
  return hit ? hit.label : String(id || '未知');
}

function cleanCommand(value) {
  return String(value || '').replace(/\r/g, '').trim().slice(0, MAX_COMMAND);
}

function validateCommand(value) {
  const command = cleanCommand(value);
  if (!command) return { ok: false, message: '命令不能为空' };
  if (command.includes('\u0000')) return { ok: false, message: '命令里不能有控制字符' };
  return { ok: true, command };
}

/**
 * 规整配置。丢掉坏条目，最多保留 10 条，id 缺失时补一个稳定序号。
 */
function normalize(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const event = EVENT_IDS.includes(item.event) ? item.event : 'done';
    const checked = validateCommand(item.command);
    if (!checked.ok) continue;

    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : '';
    if (!id || seen.has(id)) id = `hook-${Date.now().toString(36)}-${out.length}`;
    seen.add(id);

    out.push({
      id,
      event,
      command: checked.command,
      enabled: item.enabled !== false,
    });
    if (out.length >= MAX_HOOKS) break;
  }

  return out;
}

function forEvent(hooks, event) {
  return normalize(hooks).filter((h) => h.enabled && h.event === event);
}

/** 给子进程的显式环境，不继承会话内容 */
function buildEnv(base, { event, state, workspace }) {
  const env = { ...base };
  env.PET_EVENT = String(event || '');
  env.PET_STATE = STATE_IDS.includes(state) ? state : '';
  env.PET_WORKSPACE = String(workspace || '');
  return env;
}

module.exports = {
  MAX_HOOKS,
  MAX_COMMAND,
  TIMEOUT_MS,
  MAX_OUTPUT,
  EVENTS,
  EVENT_IDS,
  STATE_IDS,
  eventLabel,
  cleanCommand,
  validateCommand,
  normalize,
  forEvent,
  buildEnv,
};
