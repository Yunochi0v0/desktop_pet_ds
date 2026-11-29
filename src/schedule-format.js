// =============================================================================
// 「本周安排」Markdown 读写
//
// 时间表同时存在 localStorage（两个窗口共享）和 计划/安排-YYYY-Www.md
// （人可读、可备份）。这里统一两边格式：
//   - [x] 10:00–11:00 任务 · 动作 <!-- pet:schedule doneAt=... todoId=... -->
//
// 完成状态、勾选时间、关联待办 id 都写在注释里，不影响人看。
// =============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduleFormat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const META_RE = /<!--\s*pet:schedule\s+([\s\S]*?)-->/;
  const BLOCK_RE = /^- (?:\[([ xX])\]\s*)?(\d{2}:\d{2})(?:–(\d{2}:\d{2}))?\s+([^·]*?)(?:\s+·\s+(.*))?$/;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function blockMeta(block) {
    const parts = [];
    if (Number(block && block.doneAt) > 0) parts.push('doneAt=' + Math.floor(Number(block.doneAt)));
    if (block && block.todoId) parts.push('todoId=' + String(block.todoId).replace(/\s+/g, ''));
    return parts.length ? '<!-- pet:schedule ' + parts.join(' ') + ' -->' : '';
  }

  /** 一行时间块。done 状态用 checkbox，其余元信息放注释。 */
  function lineFor(block) {
    const b = block || {};
    const box = b.done ? '[x]' : '[ ]';
    const span = String(b.start || '09:00') + (b.end ? '–' + b.end : '');
    const task = String(b.task || '').slice(0, 60);
    const action = String(b.action || '').slice(0, 80);
    const meta = blockMeta(b);
    return '- ' + box + ' ' + span + ' ' + task + (action ? ' · ' + action : '') + (meta ? ' ' + meta : '');
  }

  function serialize(schedule) {
    const s = schedule || {};
    const lines = ['# 本周安排 · ' + (s.weekKey || ''), '', '> ' + (s.summary || ''), ''];
    (Array.isArray(s.days) ? s.days : []).forEach(function (day) {
      if (!day || !day.date) return;
      const d = new Date(day.date + 'T12:00:00');
      const weekday = isNaN(d.getTime()) ? '' : ' ' + WEEKDAY_CN[d.getDay()];
      lines.push('## ' + String(day.date).slice(5) + weekday);
      (Array.isArray(day.blocks) ? day.blocks : []).forEach(function (b) {
        if (!b || !b.start || !b.task) return;
        lines.push(lineFor(b));
      });
      lines.push('');
    });
    return lines.join('\n');
  }

  function parseMeta(raw) {
    const out = {};
    const m = String(raw || '').match(META_RE);
    if (!m) return out;
    m[1].split(/\s+/).forEach(function (part) {
      const kv = part.split('=');
      if (kv.length !== 2) return;
      if (kv[0] === 'doneAt') {
        const n = Number(kv[1]);
        if (Number.isFinite(n) && n > 0) out.doneAt = n;
      } else if (kv[0] === 'todoId' && kv[1]) {
        out.todoId = kv[1];
      }
    });
    return out;
  }

  function parse(text, weekKey) {
    const lines = String(text || '').split('\n');
    const days = [];
    let summary = '';
    let day = null;
    const year = (String(weekKey || '').match(/^(\d{4})/) || [])[1] || String(new Date().getFullYear());
    lines.forEach(function (line) {
      const raw = String(line || '').trim();
      if (raw.startsWith('> ')) { summary = raw.slice(2).trim(); return; }
      const dh = raw.match(/^## (\d{2})-(\d{2})/);
      if (dh) {
        // 跨年那周：W01 可能含去年 12 月，W53 可能含明年 1 月；按离今天最近的那一年算。
        let y = Number(year) || new Date().getFullYear();
        const probe = new Date(y + '-' + dh[1] + '-' + dh[2] + 'T12:00:00');
        if (probe.getMonth() === 11 && new Date().getMonth() === 0) y -= 1;
        else if (probe.getMonth() === 0 && new Date().getMonth() === 11) y += 1;
        day = { date: y + '-' + dh[1] + '-' + dh[2], blocks: [] };
        days.push(day);
        return;
      }
      const meta = parseMeta(raw);
      const clean = raw.replace(META_RE, '').trim();
      const mb = clean.match(BLOCK_RE);
      if (mb && day) {
        const block = {
          start: mb[2],
          end: mb[3] || '',
          task: String(mb[4] || '').trim(),
          action: String(mb[5] || '').trim(),
        };
        if (mb[1] && /x/i.test(mb[1])) block.done = true;
        if (meta.doneAt) block.doneAt = meta.doneAt;
        if (meta.todoId) block.todoId = meta.todoId;
        day.blocks.push(block);
      }
    });
    const kept = days.filter(function (d) { return d.blocks.length; });
    if (!kept.length) return null;
    return { weekKey: weekKey || '', summary: summary, days: kept, createdAt: Date.now() };
  }

  return { serialize: serialize, parse: parse, lineFor: lineFor, WEEKDAY_CN: WEEKDAY_CN };
});
