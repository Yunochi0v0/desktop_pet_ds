// =============================================================================
// Prompt Pet · Hall · 专注模式（番茄钟）
//
// 计时放在主进程：窗口关掉、切到别的 app、锁屏，倒计时都还要准。
// 这里只做纯状态机，不碰 electron、不碰定时器，方便 node:test 直接推进时间。
//
// 一个回合：
//   idle --start(minutes)--> work --到点--> break(5 分钟) --到点/跳过--> idle
//   任意阶段可以 pause / resume / stop
// =============================================================================

'use strict';

const DEFAULT_MINUTES = 25;
const MIN_MINUTES = 1;
const MAX_MINUTES = 180;
const BREAK_MINUTES = 5;
const BREAK_MS = BREAK_MINUTES * 60 * 1000;

function blank() {
  return {
    phase: 'idle', // idle | work | break
    startedAt: 0,
    endsAt: 0,
    durationMs: 0,
    remainingMs: 0,
    paused: false,
    rounds: 0, // 本次启动后完成的轮数
  };
}

function clampMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_MINUTES;
  return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, n));
}

function start(minutes, now = Date.now()) {
  const durationMs = clampMinutes(minutes) * 60 * 1000;
  return {
    phase: 'work',
    startedAt: now,
    endsAt: now + durationMs,
    durationMs,
    remainingMs: durationMs,
    paused: false,
    rounds: 0,
  };
}

function remaining(session, now = Date.now()) {
  if (!session || session.phase === 'idle') return 0;
  if (session.paused) return Math.max(0, session.remainingMs);
  return Math.max(0, session.endsAt - now);
}

function pause(session, now = Date.now()) {
  if (!session || session.phase === 'idle' || session.paused) return session;
  return { ...session, paused: true, remainingMs: remaining(session, now), endsAt: 0 };
}

function resume(session, now = Date.now()) {
  if (!session || session.phase === 'idle' || !session.paused) return session;
  return {
    ...session,
    paused: false,
    endsAt: now + Math.max(0, session.remainingMs),
  };
}

function stop() {
  return blank();
}

/**
 * 到点推进。返回新的 session；未到点原样返回。
 * work 到点 → break（5 分钟），break 到点 → idle。
 */
function tick(session, now = Date.now()) {
  if (!session || session.phase === 'idle' || session.paused) return session;
  if (now < session.endsAt) return session;

  if (session.phase === 'work') {
    return {
      ...session,
      phase: 'break',
      startedAt: now,
      endsAt: now + BREAK_MS,
      durationMs: BREAK_MS,
      remainingMs: BREAK_MS,
      paused: false,
      rounds: session.rounds + 1,
    };
  }

  return { ...blank(), rounds: session.rounds };
}

/** 跳过当前休息，直接回到 idle */
function skipBreak(session, now = Date.now()) {
  if (!session || session.phase !== 'break') return session;
  return { ...blank(), rounds: session.rounds };
}

/** 给渲染进程用的快照，字段名保持稳定 */
function snapshot(session, now = Date.now()) {
  const phase = session && session.phase ? session.phase : 'idle';
  const total = session && session.durationMs ? session.durationMs : 0;
  const left = remaining(session, now);
  return {
    phase,
    paused: Boolean(session && session.paused),
    remainingMs: left,
    durationMs: total,
    rounds: session ? session.rounds : 0,
    progress: total > 0 ? Math.max(0, Math.min(1, (total - left) / total)) : 0,
    endsAt: session && !session.paused ? session.endsAt : 0,
  };
}

/** 05:09 / 1:02:03 */
function formatClock(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

module.exports = {
  DEFAULT_MINUTES,
  MIN_MINUTES,
  MAX_MINUTES,
  BREAK_MINUTES,
  BREAK_MS,
  blank,
  clampMinutes,
  start,
  remaining,
  pause,
  resume,
  stop,
  tick,
  skipBreak,
  snapshot,
  formatClock,
};
