'use strict';

/**
 * 团队任务执行器（主进程侧）。
 *
 * 只做四件事：预检 → 把任务单塞进 Lead 会话 → 盯忙闲 → 收尾记账。
 * 真正的分工（拆任务、派 Coder、派 Tester、汇总）由 DSH 里的 Lead 完成，
 * 它手上有 team_task_* 和 subagent 工具。这里不复制那套逻辑，
 * 否则等于绕过 DSH 又写了一个调度器。
 */

const DEFAULTS = {
  // 派出去之后多久还没变忙，就当没送进去
  acceptMs: 25000,
  // 一轮任务最长时间：团队模式下 Coder+Tester 串行，30 分钟是保守上限
  timeoutMs: 30 * 60 * 1000,
  pollMs: 800,
  // 派发本身失败（不是任务失败）最多重来两次
  maxDispatchAttempts: 2,
};

const TERMINAL = new Set(['done', 'failed', 'cancelled']);

function trim(text, max) {
  const s = String(text == null ? '' : text);
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

/**
 * @param {object} deps
 * @param {(name:string, arg?:any)=>Promise<any>} deps.mapCmd  转给 DSH 页面的命令
 * @param {()=>boolean} deps.readBusy                         当前会话是否在跑
 * @param {(name:string, arg?:any)=>Promise<any>} [deps.preflight] 预检（返回 {ok,items}）
 * @param {(run:object)=>void} [deps.onState]                 状态变化回调
 * @param {(line:object)=>void} [deps.record]                 落盘回调
 * @param {()=>number} [deps.now]
 * @param {(ms:number)=>Promise<void>} [deps.sleep]
 * @param {object} [deps.options]
 */
function createRunner(deps) {
  const mapCmd = deps.mapCmd;
  const readBusy = deps.readBusy || (() => false);
  const preflight = deps.preflight || (async () => ({ ok: true, items: [] }));
  const onState = deps.onState || (() => {});
  const record = deps.record || (() => {});
  const readSummary = deps.readSummary || (() => '');
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const opt = { ...DEFAULTS, ...(deps.options || {}) };

  let current = null;
  let cancelRequested = false;
  let seq = 0;

  function publish(patch) {
    if (!current) return;
    Object.assign(current, patch, { at: now() });
    onState({ ...current });
  }

  function finish(status, extra) {
    if (!current) return;
    publish({ status, ...extra, durationMs: now() - current.startedAt });
    record({
      id: current.id,
      at: current.startedAt,
      mode: current.mode,
      task: trim(current.task, 200),
      workspace: current.workspace,
      bindings: current.bindings,
      status,
      durationMs: current.durationMs,
      message: current.message || '',
    });
  }

  function cancel(reason) {
    if (!current || TERMINAL.has(current.status)) return { ok: false, message: '没有正在跑的任务' };
    cancelRequested = true;
    publish({ message: reason || '已取消' });
    return { ok: true };
  }

  function state() {
    return current ? { ...current } : null;
  }

  // readBusy 允许是异步的：main.js 那边要现查 DSH 忙不忙，不能只读一份可能过期的缓存
  async function busyState() {
    try {
      return Boolean(await readBusy());
    } catch {
      return false;
    }
  }

  async function dispatch(brief) {
    for (let attempt = 1; attempt <= opt.maxDispatchAttempts; attempt += 1) {
      if (cancelRequested) return { ok: false, cancelled: true };
      publish({ step: 'dispatch', attempts: attempt });
      let res = null;
      try {
        res = await mapCmd('send', brief);
      } catch (err) {
        res = { ok: false, message: err.message };
      }
      if (res && res.ok) {
        // 送进去了还要确认 DSH 真开始跑，否则可能是输入框没内容就点了发送
        const deadline = now() + opt.acceptMs;
        while (now() < deadline) {
          if (cancelRequested) return { ok: false, cancelled: true };
          if (await busyState()) return { ok: true, attempt };
          await sleep(opt.pollMs);
        }
        return { ok: false, message: '发出去了但 DSH 没开始跑' };
      }
      if (attempt < opt.maxDispatchAttempts) await sleep(1200);
    }
    return { ok: false, message: current && current.message ? current.message : '送不进去' };
  }

  async function waitForIdle() {
    const deadline = now() + opt.timeoutMs;
    while (now() < deadline) {
      if (cancelRequested) return { ok: false, cancelled: true };
      if (!(await busyState())) return { ok: true };
      await sleep(opt.pollMs);
    }
    return { ok: false, timeout: true, message: '超过 ' + Math.round(opt.timeoutMs / 60000) + ' 分钟还没结束' };
  }

  /**
   * 跑一次。返回最终状态对象（也推给 onState）。
   */
  async function run({ task, mode, workspace, bindings, brief, label }) {
    if (current && !TERMINAL.has(current.status)) {
      return { ok: false, message: '上一轮还在跑' };
    }
    const text = String(task == null ? '' : task).trim();
    if (!text) return { ok: false, message: '任务还是空的' };

    seq += 1;
    cancelRequested = false;
    current = {
      id: `run-${now()}-${seq}`,
      at: now(),
      startedAt: now(),
      mode: String(mode || 'solo'),
      label: label || '',
      task: text,
      workspace: String(workspace || ''),
      bindings: bindings || null,
      status: 'queued',
      step: 'preflight',
      attempts: 0,
      message: '',
      durationMs: 0,
    };
    publish({});

    let pre = null;
    try {
      pre = await preflight({ mode: current.mode, workspace: current.workspace, bindings: current.bindings });
    } catch (err) {
      pre = { ok: false, message: err.message, items: [] };
    }
    if (!pre || !pre.ok) {
      const bad = ((pre && pre.items) || []).filter((i) => i && i.ok === false);
      const why = bad.length
        ? bad.map((i) => i.label + '：' + (i.hint || i.detail || '')).join('；')
        : (pre && pre.message) || '预检没通过';
      finish('failed', { step: 'preflight', message: why });
      return { ok: false, status: 'failed', message: why, run: state() };
    }
    if (cancelRequested) {
      finish('cancelled', { message: '已取消' });
      return { ok: false, status: 'cancelled', run: state() };
    }

    const body = brief || text;
    const sent = await dispatch(body);
    if (!sent.ok) {
      if (sent.cancelled || cancelRequested) {
        finish('cancelled', { message: '已取消' });
        return { ok: false, status: 'cancelled', run: state() };
      }
      finish('failed', { step: 'dispatch', message: sent.message || '派不出去' });
      return { ok: false, status: 'failed', message: sent.message, run: state() };
    }

    publish({ status: 'running', step: 'running', message: '' });
    const idle = await waitForIdle();
    if (!idle.ok) {
      if (idle.cancelled || cancelRequested) {
        finish('cancelled', { message: '已取消' });
        return { ok: false, status: 'cancelled', run: state() };
      }
      finish('failed', { step: 'running', message: idle.message || '没跑完' });
      return { ok: false, status: 'failed', message: idle.message, run: state() };
    }

    // 忙闲是 DSH 的按钮状态，比最后一条消息早一点变回 false：
    // 等一下再取汇总，否则收到的还是上一轮的内容。
    publish({ status: 'waiting', step: 'collect' });
    await sleep(1200);
    let summary = '';
    try {
      summary = trim(readSummary(), 6000);
    } catch {
      summary = '';
    }
    finish('done', { step: 'collect', message: '', summary });
    return { ok: true, status: 'done', summary, run: state() };
  }

  return { run, cancel, state };
}

module.exports = { createRunner, DEFAULTS, trim };
