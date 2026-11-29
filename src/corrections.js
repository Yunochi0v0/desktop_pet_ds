// =============================================================================
// Prompt Pet · 纠正
//
// 用户说「不是这样 / 你记错了 / 别记这个」时，记一条短纠正；
// 下一次整理记忆和周报观察都带上，别再按老说法记。
// =============================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Corrections = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX = 10;
  const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
  const CORRECTION_RE = /(你记错|记错了|不是这样|不是这个意思|说错了|别记这个|别记这条|不对，我|你搞错)/;

  function isCorrection(text) {
    return CORRECTION_RE.test(String(text || ''));
  }

  function add(list, text, now) {
    const body = String(text || '').trim().slice(0, 120);
    if (!body) return Array.isArray(list) ? list : [];
    const ts = Number(now) || Date.now();
    const base = Array.isArray(list) ? list.filter((it) => it && typeof it.text === 'string') : [];
    const next = base.concat([{ ts: ts, text: body }]).sort((a, b) => a.ts - b.ts);
    return next.slice(-MAX);
  }

  function recent(list, now, days) {
    const span = (Number(days) || 7) * 86400000;
    const at = Number(now) || Date.now();
    return (Array.isArray(list) ? list : [])
      .filter((it) => it && it.ts && at - it.ts <= span && at - it.ts >= 0)
      .map((it) => String(it.text || '').trim())
      .filter(Boolean)
      .slice(-6);
  }

  return { isCorrection: isCorrection, add: add, recent: recent };
});
