// =============================================================================
// Prompt Pet · 团队批准队列（纯逻辑，无 DOM）
//
// DSH 的权限卡可能同时出现多张。契约（§8.5.2 / D51）要求：
//   · 同一时间只显示一张，其余排队；
//   · 点过的那张立刻从界面上消失，等 DSH 真正处理完再彻底清掉；
//   · 提交后不能让同一张卡反复闪回来。
//
// 所以这里不保存 DOM，只回答两个问题：
//   1. 现在该显示哪一张？
//   2. 哪些「已提交」记录可以扔了？
// =============================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.__petApprovalQueue = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_TTL = 30000;

  // 已提交但 DSH 还没移除的卡：在 TTL 内不再显示。
  // 超过 TTL 仍然存在，说明提交没生效，重新放出来让用户再点一次。
  function planQueue(list, submitted, now, ttl) {
    var items = Array.isArray(list) ? list : [];
    var marks = submitted instanceof Map ? submitted : new Map();
    var life = typeof ttl === 'number' && ttl > 0 ? ttl : DEFAULT_TTL;
    var at = typeof now === 'number' ? now : Date.now();

    var live = [];
    var hidden = 0;
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i] || {};
      var key = String(item.key || '');
      var sentAt = key ? marks.get(key) : undefined;
      if (sentAt && at - sentAt < life) {
        hidden += 1;
        continue;
      }
      live.push(item);
    }

    return {
      current: live.length ? live[0] : null,
      rest: live.slice(1),
      total: live.length + hidden,
      pending: hidden,
      waiting: live.length,
    };
  }

  // 卡已经消失、或记录过期，都可以把「已提交」标记删掉，避免无界增长。
  function pruneSubmitted(submitted, list, now, ttl) {
    var marks = submitted instanceof Map ? submitted : null;
    if (!marks) return [];
    var items = Array.isArray(list) ? list : [];
    var life = typeof ttl === 'number' && ttl > 0 ? ttl : DEFAULT_TTL;
    var at = typeof now === 'number' ? now : Date.now();
    var present = new Set();
    for (var i = 0; i < items.length; i += 1) {
      var key = String((items[i] || {}).key || '');
      if (key) present.add(key);
    }
    var dropped = [];
    marks.forEach(function (sentAt, key) {
      if (!present.has(key) || at - sentAt >= life) dropped.push(key);
    });
    for (var j = 0; j < dropped.length; j += 1) marks.delete(dropped[j]);
    return dropped;
  }

  // 卡片正文在 DSH 里可能带换行和缩进；界面上压成一行再截断。
  function formatApprovalText(text, max) {
    var clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var limit = typeof max === 'number' && max > 0 ? max : 240;
    if (clean.length <= limit) return clean;
    return clean.slice(0, limit - 1).trimEnd() + '…';
  }

  return {
    DEFAULT_TTL: DEFAULT_TTL,
    planQueue: planQueue,
    pruneSubmitted: pruneSubmitted,
    formatApprovalText: formatApprovalText,
  };
});
