// =============================================================================
// Prompt Pet · 跨模型共享的「工作习惯」证据
//
// 这里只存「用户真的完成了什么」：待办勾选、时间块勾选。它不属于任何一个
// 模型，所有桌宠共用同一份。读取只发生在排计划时（planContext），聊天、
// 记忆、人格都不读它。
//
// 纯逻辑，浏览器挂 window.WorkHabits，Node 可 require，方便单测。
// 不碰 DOM、不碰 localStorage；调用方自己把 raw 存到 pet_work_habits。
// =============================================================================

(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WorkHabits = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_KEY = 'pet_work_habits';
  var MAX_ITEMS = 400;
  var WINDOW_DAYS = 28;
  var ON_TIME_GRACE_MS = 30 * 60 * 1000;

  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var PRIORITY_LABELS = ['重要且紧急', '重要不紧急', '不重要但紧急', '都不占'];
  var BUCKETS = [
    { key: 'dawn', label: '凌晨 0—5 点', from: 0, to: 5 },
    { key: 'morning', label: '清晨 5—9 点', from: 5, to: 9 },
    { key: 'forenoon', label: '上午 9—12 点', from: 9, to: 12 },
    { key: 'afternoon', label: '下午 12—18 点', from: 12, to: 18 },
    { key: 'evening', label: '晚上 18—24 点', from: 18, to: 24 }
  ];

  function number(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function text(value, max) {
    return String(value == null ? '' : value).trim().slice(0, max);
  }

  function dateKey(ts) {
    var d = new Date(Number(ts) || Date.now());
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function parse(raw) {
    if (Array.isArray(raw)) return raw.filter(function (it) { return it && typeof it === 'object'; });
    try {
      var v = JSON.parse(String(raw || '[]'));
      return Array.isArray(v) ? v.filter(function (it) { return it && typeof it === 'object'; }) : [];
    } catch (err) {
      return [];
    }
  }

  function normalizeEntry(input, now) {
    if (!input || typeof input !== 'object') return null;
    var at = number(input.at, number(input.completedAt, Number(now) || Date.now()));
    if (!at || at > (Number(now) || Date.now()) + 60 * 1000) return null;
    var title = text(input.title || input.text, 80);
    if (!title) return null;
    var kind = input.kind === 'plan' ? 'plan' : 'todo';
    var priority = number(input.priority, 1);
    if (priority < 0 || priority > 3) priority = 1;
    var item = {
      ref: text(input.ref, 120),
      kind: kind,
      title: title,
      at: at,
      dueAt: Math.max(0, number(input.dueAt, 0)),
      dueHasTime: Boolean(input.dueHasTime),
      createdAt: Math.max(0, number(input.createdAt, 0)),
      priority: priority,
      source: text(input.source, 20) || 'manual',
      todoId: text(input.todoId, 60)
    };
    if (!item.ref) item.ref = refFor(item);
    return item;
  }

  function refFor(item) {
    if (!item) return '';
    if (item.ref) return String(item.ref);
    return [
      item.kind || 'todo',
      Number(item.at) || 0,
      text(item.title, 40)
    ].join(':');
  }

  /** 追加一条完成记录；同一 ref 幂等覆盖，按时间排序，最多 MAX_ITEMS 条。 */
  function append(raw, entry, now, max) {
    var items = parse(raw);
    var item = normalizeEntry(entry, now);
    if (!item) return { items: items, raw: JSON.stringify(items), changed: false };
    var key = refFor(item);
    var next = items.filter(function (old) { return refFor(old) !== key; });
    next.push(item);
    next.sort(function (a, b) { return number(a.at, 0) - number(b.at, 0); });
    var cap = Number(max) > 0 ? Number(max) : MAX_ITEMS;
    if (next.length > cap) next = next.slice(next.length - cap);
    return { items: next, raw: JSON.stringify(next), changed: true };
  }

  /** 取消勾选时把对应证据撤掉，避免「完成过」被永久记着。 */
  function remove(raw, ref) {
    var items = parse(raw);
    var key = text(ref, 120);
    if (!key) return { items: items, raw: JSON.stringify(items), changed: false };
    var next = items.filter(function (item) { return refFor(item) !== key; });
    return { items: next, raw: JSON.stringify(next), changed: next.length !== items.length };
  }

  function median(values) {
    if (!values.length) return 0;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function topKeys(counts, limit) {
    return Object.keys(counts)
      .filter(function (key) { return counts[key] > 0; })
      .sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); })
      .slice(0, limit || 2);
  }

  function summarize(raw, now) {
    var items = parse(raw);
    var end = Number(now) || Date.now();
    var start = end - WINDOW_DAYS * 86400000;
    var recent = items.filter(function (item) {
      var at = number(item.at, 0);
      return at >= start && at <= end + 60000;
    });
    // 同一件事既勾了待办、又勾了关联时间块时只算一次：
    // 时间块带 todoId 的，优先让待办记录代表它。
    var todoIds = {};
    recent.forEach(function (item) {
      if (item.kind !== 'todo') return;
      var id = String(item.ref || '').indexOf('todo:') === 0 ? String(item.ref).slice(5) : String(item.todoId || '');
      if (id) todoIds[id] = true;
    });
    recent = recent.filter(function (item) {
      return !(item.kind === 'plan' && item.todoId && todoIds[item.todoId]);
    });
    var empty = {
      windowDays: WINDOW_DAYS,
      total: 0,
      todoCount: 0,
      planCount: 0,
      activeDays: 0,
      avgPerActiveDay: 0,
      withDue: 0,
      onTime: 0,
      onTimeRate: 0,
      leadMedianHours: 0,
      priorityTop: '',
      promptLine: '跨模型共享的完成记录：还没有。第一周别排太满，先按他明确说过的偏好来。'
    };
    if (!recent.length) return empty;

    var weekdayCounts = {};
    var bucketCounts = {};
    var priorityCounts = { 0: 0, 1: 0, 2: 0, 3: 0 };
    var days = {};
    var dueItems = 0;
    var onTime = 0;
    var leadHours = [];
    var todoCount = 0;
    var planCount = 0;

    recent.forEach(function (item) {
      var at = number(item.at, 0);
      var d = new Date(at);
      weekdayCounts[d.getDay()] = (weekdayCounts[d.getDay()] || 0) + 1;
      var hour = d.getHours();
      var bucket = BUCKETS.find(function (b) { return hour >= b.from && hour < b.to; }) || BUCKETS[4];
      bucketCounts[bucket.key] = (bucketCounts[bucket.key] || 0) + 1;
      priorityCounts[item.priority] = (priorityCounts[item.priority] || 0) + 1;
      days[dateKey(at)] = true;
      if (item.kind === 'plan') planCount += 1; else todoCount += 1;
      if (item.dueAt > 0) {
        dueItems += 1;
        if (at <= item.dueAt + ON_TIME_GRACE_MS) onTime += 1;
      }
      if (item.createdAt > 0 && item.dueAt > 0 && item.dueAt > item.createdAt) {
        leadHours.push((item.dueAt - item.createdAt) / 3600000);
      }
    });

    var activeDays = Object.keys(days).length;
    var total = recent.length;
    var topWeekdays = topKeys(weekdayCounts, 2).map(function (key) { return WEEKDAYS[Number(key)]; });
    var topBuckets = topKeys(bucketCounts, 2).map(function (key) {
      var hit = BUCKETS.find(function (b) { return b.key === key; });
      return hit ? hit.label : key;
    });
    var topPriority = topKeys(priorityCounts, 1)[0];
    var pLabel = topPriority == null ? '' : PRIORITY_LABELS[Number(topPriority)];
    var rate = dueItems ? Math.round((onTime / dueItems) * 100) : 0;
    var leadMedian = median(leadHours);
    var avg = activeDays ? Math.round((total / activeDays) * 10) / 10 : 0;

    var parts = [
      '跨模型共享的完成记录（所有桌宠共用；只在排计划时参考，不要向用户提“共享/证据”）：最近 ' + WINDOW_DAYS + ' 天完成 ' + total + ' 件（待办 ' + todoCount + ' 件、时间块 ' + planCount + ' 段），' + activeDays + ' 天有完成，有完成的日子平均每天 ' + avg + ' 件。'
    ];
    if (topWeekdays.length) parts.push('最常完成在 ' + topWeekdays.join('、') + '。');
    if (topBuckets.length) parts.push('最常完成在 ' + topBuckets.join('、') + '。');
    if (dueItems) parts.push('有截止的 ' + dueItems + ' 件里 ' + onTime + ' 件按时（' + rate + '%）。');
    if (leadHours.length) parts.push('任务从记下到截止的中位提前量约 ' + Math.round(leadMedian) + ' 小时。');
    if (pLabel) parts.push('四象限以「' + pLabel + '」为主。');
    parts.push('这些是实际完成证据；排工作量、时间段和缓冲时优先参考它，别被单次对话带偏。');

    return {
      windowDays: WINDOW_DAYS,
      total: total,
      todoCount: todoCount,
      planCount: planCount,
      activeDays: activeDays,
      avgPerActiveDay: avg,
      withDue: dueItems,
      onTime: onTime,
      onTimeRate: rate,
      leadMedianHours: Math.round(leadMedian * 10) / 10,
      priorityTop: pLabel,
      promptLine: parts.join('')
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    MAX_ITEMS: MAX_ITEMS,
    WINDOW_DAYS: WINDOW_DAYS,
    WEEKDAYS: WEEKDAYS,
    PRIORITY_LABELS: PRIORITY_LABELS,
    dateKey: dateKey,
    refFor: refFor,
    normalizeEntry: normalizeEntry,
    append: append,
    remove: remove,
    summarize: summarize
  };
});
