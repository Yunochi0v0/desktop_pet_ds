// =============================================================================
// Prompt Pet - 工作台状态胶囊的文案决策
//
// 桌面上那条小胶囊只回答一个问题：「工作台现在在干什么？」
// 优先级是硬规则，抽成纯函数是为了能单测 —— 这条规则一旦写反，
// 用户看到的就是「待命中」而工作台其实卡在等批准。
//
//   1. 有批准卡        → 申请权限（要人动手，最高）
//   2. 专注 / 休息     → 用户自己开的番茄钟，时间信息最密
//   3. busy            → 工作中（DSH 在生成，或团队任务在跑）
//   4. DSH 未就绪      → 启动中 / 没连上
//   5. 其余            → 待命中
//
// busy 由主进程合成：`dshBusy || 团队 run 活跃`。
// 团队里 Lead 等队友时 composer 不忙，只靠 DSH 信号会误报「待命中」。
//
// [AI-GEN] 双导出：node:test 里 require，渲染进程里当 window.PetHallChip 用。
// =============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetHallChip = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function formatMs(ms) {
    const secs = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  /**
   * @param {object|null} info pet:hall-state 的快照
   * @returns {{text: string, tone: 'alert'|'busy'|'quiet'}|null} null = 不显示
   */
  function content(info) {
    if (!info) return null;

    const approvals = Number(info.approvals) || 0;
    if (approvals > 0) {
      return {
        text: '工作台 · 申请权限' + (approvals > 1 ? ' ×' + approvals : ''),
        tone: 'alert',
      };
    }

    const focus = info.focus || {};
    if (focus.phase === 'work') return { text: '工作台 · 专注 ' + formatMs(focus.remainingMs), tone: 'busy' };
    if (focus.phase === 'break') return { text: '工作台 · 休息 ' + formatMs(focus.remainingMs), tone: 'busy' };
    if (focus.phase === 'paused') return { text: '工作台 · 专注已暂停', tone: 'quiet' };

    if (info.dsh === 'loading') return { text: '工作台 · DSH 启动中', tone: 'quiet' };
    if (info.dsh === 'error') return { text: '工作台 · DSH 没连上', tone: 'quiet' };
    if (info.busy) return { text: '工作台 · 工作中', tone: 'busy' };
    if (info.dsh === 'ready') return { text: '工作台 · 待命中', tone: 'quiet' };
    return null;
  }

  return { content, formatMs };
});
