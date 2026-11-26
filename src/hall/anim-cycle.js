// =============================================================================
// Prompt Pet · 动画循环计算（纯逻辑，无 DOM）
//
// 一个 clip 的每一帧可以有不同的停留时长（manifest 的 ms 数组）。
// 这里只做三件事：
//   · 算出「从第 N 帧开始」要往前挪多少毫秒；
//   · 给定已播放时长，反查当前是第几帧；
//   · 团队 terminal 每次进入时挑一个随机起始帧（契约 §8.5.5）。
//
// 关键：随机的是「起跑位置」，不是每帧乱跳。进入 terminal 后仍然按
// manifest 的顺序循环，所以人物动作连续，不会抽搐。
// =============================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.__petAnimCycle = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function frameCount(clip) {
    return clip && Array.isArray(clip.ms) ? clip.ms.length : 0;
  }

  function totalMs(clip) {
    if (!clip || !Array.isArray(clip.ms)) return 0;
    var sum = 0;
    for (var i = 0; i < clip.ms.length; i += 1) sum += Number(clip.ms[i]) || 0;
    return sum > 0 ? sum : 0;
  }

  function clampIndex(clip, index) {
    var n = frameCount(clip);
    if (!n) return 0;
    var i = Math.floor(Number(index));
    if (!isFinite(i)) return 0;
    i %= n;
    return i < 0 ? i + n : i;
  }

  // 第 index 帧在整段时间轴上的起点。
  function offsetForIndex(clip, index) {
    if (!clip || !Array.isArray(clip.ms)) return 0;
    var start = clampIndex(clip, index);
    var offset = 0;
    for (var i = 0; i < start; i += 1) offset += Number(clip.ms[i]) || 0;
    return offset;
  }

  // elapsed 是从「时间轴 0」量起的毫秒数；调用方要把起始偏移先加进去。
  function frameIndexAt(clip, elapsed) {
    var n = frameCount(clip);
    if (!n) return 0;
    var total = totalMs(clip);
    if (!total) return 0;
    var at = Number(elapsed) || 0;
    at %= total;
    if (at < 0) at += total;
    var cursor = 0;
    for (var i = 0; i < n; i += 1) {
      cursor += Number(clip.ms[i]) || 0;
      if (at < cursor) return i;
    }
    return n - 1;
  }

  // rand 可注入（0 <= rand < 1），测试用它锁结果。
  function pickStartIndex(clip, rand) {
    var n = frameCount(clip);
    if (n <= 1) return 0;
    var r = typeof rand === 'number' && isFinite(rand) ? rand : Math.random();
    if (r < 0) r = 0;
    if (r >= 1) r = 0.999999999;
    return Math.floor(r * n) % n;
  }

  return {
    frameCount: frameCount,
    totalMs: totalMs,
    clampIndex: clampIndex,
    offsetForIndex: offsetForIndex,
    frameIndexAt: frameIndexAt,
    pickStartIndex: pickStartIndex,
  };
});
