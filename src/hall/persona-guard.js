// =============================================================================
// 人格系统 × 团队模式 互斥判定
//
// 为什么要有这个（2026-11-19 实测结论）：
//   人格写的是「一个工作区一份」的 AGENTS.md 托管块，而团队模式下
//   Lead / Coder / Tester 共用同一个工作区上下文 —— 人格文本会直接盖住
//   任务单里写好的职责与说话口径；迁移（move）/ 清空还会在任务跑到一半时
//   把 Lead 手上的指令换掉或删掉，执行器完全不知道。
//
// 所以两条规则：
//   1. 团队模式开着 → 不许导入 / 迁移人格（先关团队）；
//   2. 团队任务在跑（queued / running / waiting）→ 不许改这个工作区的人格，
//      哪怕团队开关已经关了（任务还在 DSH 里跑）。
// =============================================================================

'use strict';

/** 还在推进中的 run 状态；done / failed / cancelled 视为结束 */
const ACTIVE_STATUS = new Set(['queued', 'running', 'waiting']);

function runActive(run) {
  return Boolean(run && ACTIVE_STATUS.has(String(run.status || '')));
}

/** 只做尾斜杠归一，不做 realpath：调用方传的已经是解析过的路径 */
function sameWorkspace(a, b) {
  if (!a || !b) return false;
  const norm = (p) => String(p).replace(/[\\/]+$/, '');
  return norm(a) === norm(b);
}

/**
 * 判断此刻能不能对这个工作区改人格。
 *
 * @param {{teamMode?: boolean, run?: object|null, workspace?: string}} ctx
 *        run 是 team-runner 的 state()；workspace 是这次要改的目标目录。
 *        workspace 为空时按「任何活跃任务都算冲突」处理（保守）。
 * @returns {{ok: boolean, code: string, message: string}}
 */
function check(ctx) {
  const c = ctx || {};
  const ws = String(c.workspace || '');

  if (runActive(c.run)) {
    const runWs = String((c.run && c.run.workspace) || '');
    if (!ws || !runWs || sameWorkspace(runWs, ws)) {
      return {
        ok: false,
        code: 'team-busy',
        message: '团队任务正在这个工作区跑，先把任务停掉再改人格',
      };
    }
  }

  if (c.teamMode) {
    return {
      ok: false,
      code: 'team-mode',
      message: '团队模式开着时不能导入或迁移人格：队员共用同一个工作区上下文，会盖住任务单里的职责',
    };
  }

  return { ok: true, code: '', message: '' };
}

module.exports = { check, runActive, sameWorkspace, ACTIVE_STATUS };
