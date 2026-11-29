// 本周完成数：待办勾选 + 「本周安排」时间块勾选，按本地日期分桶。
// 纯逻辑，主窗口和计划窗口共用；时间块和它生成的 plan 待办只算一次。
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WeekCompletion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function dateKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function startOfWeek(now) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function blockStart(day, block) {
    if (!day || !day.date) return 0;
    var d = new Date(day.date + 'T' + ((block && block.start) || '09:00') + ':00');
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  function blockDoneAt(day, block) {
    var ts = Number(block && block.doneAt);
    if (Number.isFinite(ts) && ts > 0) return ts;
    // 老数据只有 done，没有勾选时间：算在它被排的那天，别丢。
    if (!day || !day.date) return 0;
    var d = new Date(day.date + 'T12:00:00');
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  function linkedTodo(block, day, item) {
    if (!item) return false;
    if (block && block.todoId && String(block.todoId) === String(item.id)) return true;
    var due = Number(item.dueAt);
    var start = blockStart(day, block);
    if (!due || !start || Math.abs(due - start) > 5 * 60000) return false;
    var task = String((block && block.task) || '').trim();
    var text = String(item.text || '').trim();
    return Boolean(task) && (text === task || text.indexOf(task + '：') === 0 || text.indexOf(task) === 0);
  }

  /**
   * @param {Array} items 待办（主窗口 state.todos / 计划窗口 state.items）
   * @param {Object|null} schedule { days: [{ date, blocks: [{ done, doneAt, todoId }] }] }
   * @param {Date} [now]
   */
  function buckets(items, schedule, now) {
    var base = now instanceof Date ? now : new Date();
    var start = startOfWeek(base);
    var keys = [];
    var cursor = new Date(start.getTime());
    for (var i = 0; i < 7; i += 1) {
      keys.push(dateKey(cursor.getTime()));
      cursor.setDate(cursor.getDate() + 1);
    }
    var values = [0, 0, 0, 0, 0, 0, 0];
    var total = 0;
    var blockTotal = 0;
    var todoTotal = 0;
    function add(ts, kind) {
      if (!ts) return;
      var idx = keys.indexOf(dateKey(ts));
      if (idx < 0) return;
      values[idx] += 1;
      total += 1;
      if (kind === 'block') blockTotal += 1;
      else todoTotal += 1;
    }

    var doneBlocks = [];
    (schedule && Array.isArray(schedule.days) ? schedule.days : []).forEach(function (day) {
      (day && Array.isArray(day.blocks) ? day.blocks : []).forEach(function (block) {
        if (!block || !block.done) return;
        doneBlocks.push({ day: day, block: block, ts: blockDoneAt(day, block) });
        add(doneBlocks[doneBlocks.length - 1].ts, 'block');
      });
    });

    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (!item || !item.completed || !item.completedAt) return;
      if (doneBlocks.some(function (entry) {
        return linkedTodo(entry.block, entry.day, item);
      })) {
        return; // 时间块已经算过一次
      }
      add(Number(item.completedAt), 'todo');
    });

    var todayKey = dateKey(base.getTime());
    var todayIdx = keys.indexOf(todayKey);
    if (todayIdx < 0) todayIdx = (base.getDay() + 6) % 7;
    var cum = [];
    var sum = 0;
    for (var j = 0; j < 7; j += 1) {
      sum += values[j];
      cum.push(j <= todayIdx ? sum : null);
    }
    return { values: values, total: total, blockTotal: blockTotal, todoTotal: todoTotal, todayIdx: todayIdx, cum: cum, start: start };
  }

  return { buckets: buckets, startOfWeek: startOfWeek, dateKey: dateKey };
});
