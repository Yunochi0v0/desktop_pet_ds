// =============================================================================
// Prompt Pet - 隐藏的「积极性」（纯逻辑层）
//
// 这不是给用户看的分数，也不进任何界面文案。
// 它只回答一件事：他最近是想干、还是快撑不住了？
// 计划生成据此调整工作量；计划已经存在时，大幅变化才问一句要不要重排。
//
// [AI-GEN] 双导出：node:test 里 require，渲染进程里当 window.PetMotivation 用。
// =============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetMotivation = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const WINDOW_MS = 48 * 60 * 60 * 1000;
  const MAX_MESSAGES = 24;

  // 词表刻意写得口语，避免「积极」「消极」这种用户能一眼看穿的分析词。
  const POSITIVE = [
    ['有精神', 5], ['状态不错', 5], ['状态好', 4], ['开干', 4], ['加油', 3],
    ['能行', 3], ['顺利', 3], ['搞定', 4], ['做完', 3], ['完成', 2],
    ['效率', 3], ['早起', 3], ['有动力', 5], ['想学', 4], ['想试', 3],
    ['期待', 3], ['太好了', 3], ['开心', 3], ['不错', 2], ['进步', 3],
    ['坚持', 3], ['没问题', 2], ['今天可以', 3], ['我来', 2],
  ];
  const NEGATIVE = [
    ['累', 3], ['困', 3], ['没睡', 4], ['熬夜', 4], ['不想', 3],
    ['没动力', 5], ['摆烂', 5], ['摸鱼', 3], ['拖延', 4], ['算了', 2],
    ['烦', 3], ['压力', 4], ['焦虑', 4], ['难受', 4], ['崩溃', 5],
    ['来不及', 4], ['做不完', 4], ['好难', 3], ['太难', 3], ['失败', 3],
    ['没意思', 3], ['无聊', 2], ['生病', 5], ['头疼', 4], ['躺平', 4],
    ['放弃', 4], ['讨厌', 3], ['撑不住', 5], ['不想动', 4],
  ];

  function clamp(n, min, max) {
    const v = Number(n);
    if (!Number.isFinite(v)) return min;
    return Math.min(max, Math.max(min, v));
  }

  function countOf(text, word) {
    if (!text || !word) return 0;
    let index = 0;
    let count = 0;
    while (index < text.length) {
      const hit = text.indexOf(word, index);
      if (hit < 0) break;
      count += 1;
      index = hit + word.length;
      if (count >= 2) break;
    }
    return count;
  }

  function stripNegations(text) {
    return String(text || '').replace(/不(?:累|困|烦|难受|焦虑|拖延)|没(?:压力|问题)|没问题/g, '');
  }

  /** 一句话 → 积极/消极命中与加权分；单句最多 ±10，避免一句牢骚把分数打死。 */
  function scoreText(text) {
    const raw = String(text == null ? '' : text).trim();
    const hits = { positive: [], negative: [] };
    if (!raw) return { score: 0, positive: 0, negative: 0, hits: hits };

    let positive = 0;
    let negative = 0;
    POSITIVE.forEach(([word, weight]) => {
      const n = countOf(raw, word);
      if (!n) return;
      positive += weight * n;
      hits.positive.push(word);
    });

    const clean = stripNegations(raw);
    NEGATIVE.forEach(([word, weight]) => {
      const n = countOf(clean, word);
      if (!n) return;
      negative += weight * n;
      hits.negative.push(word);
    });

    return {
      score: clamp(Math.round(positive * 0.9) - Math.round(negative * 1.1), -10, 10),
      positive: positive,
      negative: negative,
      hits: hits,
    };
  }

  function normalizeMessages(input, now) {
    const at = Number(now) > 0 ? Number(now) : Date.now();
    return (Array.isArray(input) ? input : [])
      .map((item) => {
        if (typeof item === 'string') return { text: item, ts: 0 };
        if (!item || typeof item !== 'object') return null;
        return { text: String(item.text || item.content || ''), ts: Number(item.ts) || 0 };
      })
      .filter((item) => item && item.text.trim())
      .filter((item) => !item.ts || at - item.ts <= WINDOW_MS)
      .slice(-MAX_MESSAGES);
  }

  /**
   * @param {{messages?: Array<{text:string,ts?:number}|string>, trend?: Array<{pct:number}>}} input
   * @param {number} [now]
   * @returns {{score:number, level:'low'|'normal'|'high', positive:number, negative:number, hits:object, trendAvg:number, at:number}}
   */
  function analyze(input, now) {
    const at = Number(now) > 0 ? Number(now) : Date.now();
    const opts = input && typeof input === 'object' ? input : {};
    const messages = normalizeMessages(opts.messages, at);
    let positive = 0;
    let negative = 0;
    const hits = { positive: [], negative: [] };

    messages.forEach((message, index) => {
      const result = scoreText(message.text);
      // 越近的话越算数；旧的牢骚不该压过今天的状态。
      const weight = index >= messages.length - 5 ? 1.35 : 1;
      positive += result.positive * weight;
      negative += result.negative * weight;
      result.hits.positive.forEach((word) => {
        if (hits.positive.indexOf(word) < 0) hits.positive.push(word);
      });
      result.hits.negative.forEach((word) => {
        if (hits.negative.indexOf(word) < 0) hits.negative.push(word);
      });
    });

    let score = 50;
    score += clamp(Math.round(positive * 0.8), 0, 22);
    score -= clamp(Math.round(negative * 0.85), 0, 26);

    const trend = (Array.isArray(opts.trend) ? opts.trend : [])
      .map((point) => Number(point && point.pct))
      .filter((pct) => Number.isFinite(pct));
    let trendAvg = 0;
    if (trend.length) {
      trendAvg = trend.reduce((sum, pct) => sum + pct, 0) / trend.length;
      // 完成率只做小幅修正，不能盖过最近说的话。
      score += clamp(Math.round((trendAvg - 55) * 0.18), -8, 8);
    }

    score = clamp(Math.round(score), 10, 90);
    const level = score < 40 ? 'low' : score > 60 ? 'high' : 'normal';
    return {
      score: score,
      level: level,
      positive: Math.round(positive),
      negative: Math.round(negative),
      hits: hits,
      trendAvg: Math.round(trendAvg),
      at: at,
    };
  }

  /** 隐藏分数 → 计划工作量的具体口径；界面不展示这些字段。 */
  function planProfile(level) {
    if (level === 'low') {
      return {
        level: 'low',
        capDelta: -1,
        maxBlocks: 10,
        stepMin: 3,
        stepMax: 5,
        promptLine: '他这两天精力偏低，排轻一点：先保住最小的下一步，不要堆满，也不要写「振作起来」。',
      };
    }
    if (level === 'high') {
      return {
        level: 'high',
        capDelta: 1,
        maxBlocks: 16,
        stepMin: 5,
        stepMax: 8,
        promptLine: '他这两天劲头在往上走，可以多给一点挑战，但每天仍要留缓冲，别一次排死。',
      };
    }
    return {
      level: 'normal',
      capDelta: 0,
      maxBlocks: 14,
      stepMin: 3,
      stepMax: 8,
      promptLine: '他最近状态一般，按平常节奏排，别故意加码也别放水。',
    };
  }

  function applyCap(base, level) {
    const profile = planProfile(level);
    return clamp(Number(base) + profile.capDelta, 1, 5);
  }

  /** 只有方向变化且幅度够大才值得打扰他。 */
  function adjustKind(prevLevel, nextLevel, prevScore, nextScore) {
    if (!prevLevel || !nextLevel || prevLevel === nextLevel) return '';
    const diff = Math.abs(Number(nextScore) - Number(prevScore));
    if (!Number.isFinite(diff) || diff < 15) return '';
    if (nextLevel === 'high') return 'up';
    if (nextLevel === 'low') return 'down';
    return '';
  }

  return {
    WINDOW_MS,
    MAX_MESSAGES,
    POSITIVE,
    NEGATIVE,
    scoreText,
    analyze,
    planProfile,
    applyCap,
    adjustKind,
  };
});
