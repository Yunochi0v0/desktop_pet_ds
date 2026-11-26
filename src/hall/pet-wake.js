'use strict';

/**
 * 工作台事件（批准卡、团队终态、人格导入）要不要把桌宠窗口叫出来？
 *
 * 规则：
 * - 工作台可见且没最小化 → 不叫。用户正看着工作台，桌宠 showInactive 会直接
 *   盖在右侧，看起来就是“没藏干净”。
 * - 工作台隐藏/最小化 → 叫（原来的设计：回桌面后有事找你）。
 * - 桌宠本来就可见 → 不用 showInactive，直接发消息。
 *
 * @param {{hallVisible: boolean, hallMinimized: boolean, petVisible: boolean}} s
 * @returns {boolean} 是否需要调用 pet.showInactive()
 */
function decideWakePet(s) {
  const state = s || {};
  if (state.petVisible) return false;
  if (!state.hallVisible) return true;
  return !!state.hallMinimized;
}

module.exports = { decideWakePet };
