// =============================================================================
// Prompt Pet · 「今天」窗口
//
// 一张桌面装四样东西：四象限待办 / 今天的数字 / 日记 / 回顾。
// 待办仍然以本周的 md 文件为准，这里只是它的一个视图：
//   · 任何改动都整份交给 plan:save，主进程做三方合并后再写盘；
//   · 桌宠那边改了，主进程广播 plan:changed，这里跟着重画。
//
// 颜色只用来指代象限，截止时间、数量这些元信息一律中性。
// =============================================================================

'use strict';

const api = window.planAPI;

const QUADS = [
  { p: 0, name: '重要且紧急', hint: '先做这些', cls: 'q0' },
  { p: 1, name: '重要不紧急', hint: '安排时间', cls: 'q1' },
  { p: 2, name: '不重要但紧急', hint: '能推就推', cls: 'q2' },
  { p: 3, name: '都不占', hint: '有空再说', cls: 'q3' },
];

const el = {
  date: document.getElementById('date'),
  status: document.getElementById('status'),
  week: document.getElementById('week'),
  matrix: document.getElementById('matrix'),
  quick: document.getElementById('quick'),
  add: document.getElementById('add'),
  stats: document.getElementById('stats'),
  todoLine: document.getElementById('todo-line'),
  note: document.getElementById('note'),
  noteState: document.getElementById('note-state'),
  reveal: document.getElementById('reveal'),
  history: document.getElementById('history'),
  drawer: document.getElementById('drawer'),
  drawerBg: document.getElementById('drawer-bg'),
  drawerClose: document.getElementById('drawer-close'),
  drawerTabs: document.getElementById('drawer-tabs'),
  fileList: document.getElementById('file-list'),
  fileBody: document.getElementById('file-body'),
  winBar: document.getElementById('win-bar'),
  winLine: document.getElementById('win-line'),
  winPie: document.getElementById('win-pie'),
  winLegend: document.getElementById('win-legend'),
  chartNote: document.getElementById('chart-note'),
  planDays: document.getElementById('week-plan-days'),
  planRange: document.getElementById('week-plan-range'),
  planMake: document.getElementById('week-plan-make'),
  planRefresh: document.getElementById('week-plan-refresh'),
};

const state = {
  items: [],
  weekKey: '',
  file: '',
  summary: null,
  note: '',
  noteTimer: null,
  noteSaving: false,
  drawerKind: 'journal',
  openPlanDay: '',
  openTimer: null,
};

// ---------------------------------------------------------------- 小工具

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function dayKey(ts) {
  const d = new Date(Number(ts) || Date.now());
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function normalize(item) {
  const it = item && typeof item === 'object' ? item : {};
  const done = it.completed != null ? Boolean(it.completed) : Boolean(it.done);
  return {
    id: String(it.id == null ? '' : it.id),
    text: String(it.text == null ? '' : it.text).slice(0, 200),
    completed: done,
    completedAt: Number(it.completedAt) || 0,
    createdAt: Number(it.createdAt) || 0,
    dueAt: Number(it.dueAt) || 0,
    dueHasTime: Boolean(it.dueHasTime),
    priority: [0, 1, 2, 3].includes(Number(it.priority)) ? Number(it.priority) : 1,
    source: it.source || 'manual',
  };
}

function newId() {
  return Math.random().toString(36).slice(2, 8);
}

function setStatus(text, ms) {
  el.status.textContent = text || '';
  clearTimeout(state.openTimer);
  if (text && ms) {
    state.openTimer = setTimeout(() => {
      if (el.status.textContent === text) el.status.textContent = '';
    }, ms);
  }
}

function weekdayCN(ts) {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(ts).getDay()] || '';
}

function humanDate(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return '';
  const parts = ymd.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return parts[1] + '月' + parts[2] + '日 · ' + weekdayCN(d.getTime());
}

function fmtDue(item) {
  if (!item.dueAt) return '';
  const d = new Date(item.dueAt);
  if (Number.isNaN(d.getTime())) return '';
  const today = dayKey(Date.now());
  const dueDay = dayKey(item.dueAt);
  const time = item.dueHasTime ? ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '';
  if (dueDay === today) return '今天' + time;
  const tomorrow = dayKey(Date.now() + 86400000);
  if (dueDay === tomorrow) return '明天' + time;
  const yesterday = dayKey(Date.now() - 86400000);
  if (dueDay === yesterday) return '昨天' + time;
  return d.getMonth() + 1 + '-' + d.getDate() + time;
}

function isLate(item) {
  if (!item.dueAt || item.completed) return false;
  const deadline = item.dueHasTime ? item.dueAt : item.dueAt + 86399999;
  return deadline < Date.now();
}

function compare(a, b) {
  if (a.completed !== b.completed) return a.completed ? 1 : -1;
  if (a.priority !== b.priority) return a.priority - b.priority;
  const da = a.dueAt || Infinity;
  const db = b.dueAt || Infinity;
  if (da !== db) return da - db;
  return (a.createdAt || 0) - (b.createdAt || 0);
}

// ---------------------------------------------------------------- 渲染

function render() {
  const pending = state.items.filter((it) => !it.completed).sort(compare);
  const done = state.items.filter((it) => it.completed).sort(compare);

  el.matrix.textContent = '';
  for (const quad of QUADS) {
    el.matrix.appendChild(renderQuad(quad, pending.filter((it) => it.priority === quad.p), done.filter((it) => it.priority === quad.p)));
  }

  const week = weekBuckets(state.items);
  renderStats(pending.length, week);
  renderCharts(pending, week);
  renderTrend();
  if (!el.note.value && state.note) el.note.value = state.note;
}

function renderQuad(quad, pending, done) {
  const card = document.createElement('article');
  card.className = 'quad quad--' + quad.cls;
  card.dataset.p = String(quad.p);
  card.dataset.drop = '1';

  const head = document.createElement('header');
  const dot = document.createElement('span');
  dot.className = 'dot';
  head.appendChild(dot);

  const h2 = document.createElement('h2');
  h2.textContent = quad.name;
  h2.title = quad.hint;
  head.appendChild(h2);

  const count = document.createElement('span');
  count.className = 'count';
  count.textContent = String(pending.length);
  head.appendChild(count);

  const plus = document.createElement('button');
  plus.className = 'plus';
  plus.type = 'button';
  plus.textContent = '+';
  plus.title = '添加到「' + quad.name + '」';
  head.appendChild(plus);
  card.appendChild(head);

  const list = document.createElement('ul');
  list.className = 'tasks';
  list.setAttribute('aria-label', quad.name);

  pending.forEach((item) => list.appendChild(renderTask(item)));
  if (done.length) {
    const label = document.createElement('li');
    label.className = 'done-label';
    label.textContent = '已完成';
    list.appendChild(label);
    done.forEach((item) => list.appendChild(renderTask(item)));
  }
  const ordered = pending.concat(done);
  if (!ordered.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = '空的。';
    list.appendChild(empty);
  }
  card.appendChild(list);

  const form = document.createElement('form');
  form.className = 'inline-form';
  form.hidden = true;
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 200;
  input.placeholder = '写点什么…';
  input.setAttribute('aria-label', '新任务：' + quad.name);
  form.appendChild(input);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    addItem(text, quad.p);
    input.value = '';
    form.hidden = true;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      form.hidden = true;
      input.value = '';
    }
  });
  card.appendChild(form);

  plus.addEventListener('click', () => {
    if (!form.hidden) {
      form.hidden = true;
      return;
    }
    form.hidden = false;
    input.focus();
  });

  card.addEventListener('dragover', (event) => {
    if (!card.classList.contains('is-drop')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  });
  card.addEventListener('dragenter', (event) => {
    event.preventDefault();
    card.classList.add('is-drop');
  });
  card.addEventListener('dragleave', (event) => {
    if (event.target === card || !card.contains(event.relatedTarget)) card.classList.remove('is-drop');
  });
  card.addEventListener('drop', (event) => {
    event.preventDefault();
    card.classList.remove('is-drop');
    const id = event.dataTransfer.getData('text/pet-task');
    if (!id) return;
    moveTask(id, quad.p);
  });

  return card;
}

function renderTask(item) {
  const li = document.createElement('li');
  li.className = 'task' + (item.completed ? ' is-done' : '');
  li.dataset.id = item.id;
  li.draggable = true;
  li.title = '拖到别的格子里换象限';

  const disc = document.createElement('button');
  disc.className = 'disc';
  disc.type = 'button';
  disc.setAttribute('aria-label', (item.completed ? '取消完成：' : '完成：') + item.text);
  disc.addEventListener('click', (event) => {
    event.stopPropagation();
    toggle(item.id);
  });
  li.appendChild(disc);

  const txt = document.createElement('span');
  txt.className = 'txt';
  txt.textContent = item.text;
  txt.title = item.text;
  li.appendChild(txt);

  const dueText = fmtDue(item);
  if (dueText) {
    const due = document.createElement('button');
    due.type = 'button';
    due.className = 'due' + (isLate(item) ? ' is-late' : '');
    due.textContent = dueText;
    due.title = '改截止时间';
    due.addEventListener('click', (event) => {
      event.stopPropagation();
      editDue(due, item);
    });
    li.appendChild(due);
  }

  const del = document.createElement('button');
  del.className = 'del';
  del.type = 'button';
  del.textContent = '✕';
  del.title = '删除';
  del.setAttribute('aria-label', '删除：' + item.text);
  del.addEventListener('click', (event) => {
    event.stopPropagation();
    removeItem(item.id);
  });
  li.appendChild(del);

  li.addEventListener('dragstart', (event) => {
    event.dataTransfer.setData('text/pet-task', item.id);
    event.dataTransfer.effectAllowed = 'move';
    li.classList.add('is-dragging');
  });
  li.addEventListener('dragend', () => li.classList.remove('is-dragging'));

  return li;
}

function renderStats(pending, week) {
  el.stats.textContent = '';
  const rows = state.summary && Array.isArray(state.summary.rows) ? state.summary.rows : [];
  if (!rows.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = '今天还没有数字。聊两句、勾掉一件事，这里就会长出来。';
    el.stats.appendChild(p);
  } else {
    rows.slice(0, 4).forEach((row) => {
      const box = document.createElement('div');
      box.className = 'stat';
      const k = document.createElement('span');
      k.className = 'k';
      k.textContent = row.label;
      const v = document.createElement('span');
      v.className = 'v' + (row.tone === 'up' ? ' is-up' : row.tone === 'down' ? ' is-down' : row.tone === 'mute' ? ' is-mute' : '');
      v.textContent = row.value;
      box.appendChild(k);
      box.appendChild(v);
      el.stats.appendChild(box);
    });
  }
  const total = week && typeof week === 'object' ? (Number(week.total) || 0) : (Number(week) || 0);
  const parts = [];
  if (week && typeof week === 'object') {
    if (week.blockTotal) parts.push('计划 ' + week.blockTotal + ' 段');
    if (week.todoTotal) parts.push('待办 ' + week.todoTotal + ' 件');
  }
  el.todoLine.textContent = '待办 ' + pending + ' 件未完成 · 本周完成 ' + total + ' 件'
    + (parts.length ? '（' + parts.join(' · ') + '）' : '');
}

/** 本周每天完成、累计完成、还没做的四象限占比（待办 + 时间块） */
function weekBuckets(items) {
  if (window.WeekCompletion && typeof window.WeekCompletion.buckets === 'function') {
    return window.WeekCompletion.buckets(items, readSchedule(), new Date());
  }
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  const values = [0, 0, 0, 0, 0, 0, 0];
  let total = 0;
  items.forEach((item) => {
    if (!item.completed || !item.completedAt) return;
    const idx = Math.floor((item.completedAt - start.getTime()) / 86400000);
    if (idx < 0 || idx > 6) return;
    values[idx] += 1;
    total += 1;
  });
  const todayIdx = (now.getDay() + 6) % 7;
  const cum = [];
  let sum = 0;
  for (let i = 0; i < 7; i += 1) {
    sum += values[i];
    cum.push(i <= todayIdx ? sum : null);
  }
  return { values: values, total: total, todayIdx: todayIdx, cum: cum };
}

/** 最近 8 周完成率：读每周周报里的「完成 N/M（P%）」，画一条小折线。 */
async function renderTrend() {
  const box = document.getElementById('win-trend');
  const note = document.getElementById('win-trend-note');
  if (!box) return;
  let points = [];
  try {
    const res = await api.trend();
    points = res && Array.isArray(res.points) ? res.points : [];
  } catch (err) {
    points = [];
  }
  if (!points.length) {
    box.innerHTML = '<div class="chart-empty">还没有第二周的周报</div>';
    if (note) note.textContent = '';
    return;
  }
  const values = points.map((p) => p.pct);
  box.innerHTML = PetCharts.line(values, { label: '最近 8 周完成率', max: 100 });
  if (note) {
    note.textContent = values.length > 1
      ? values[values.length - 1] + '%（上周 ' + values[values.length - 2] + '%）'
      : values[0] + '%';
  }
}

function renderCharts(pending, week) {
  if (!window.PetCharts) return;
  if (!week) week = weekBuckets(state.items);
  if (el.winBar) {
    el.winBar.innerHTML = week.total
      ? PetCharts.bar(week.values, { highlight: week.todayIdx })
      : '<p class="chart-empty">这周还没勾掉任务</p>';
  }
  if (el.winLine) {
    el.winLine.innerHTML = week.total
      ? PetCharts.line(week.cum)
      : '<p class="chart-empty">累计会从这里往上走</p>';
  }
  if (el.chartNote) el.chartNote.textContent = week.total ? '完成 ' + week.total + ' 件' : '';

  const counts = [0, 0, 0, 0];
  pending.forEach((item) => {
    if (item.priority >= 0 && item.priority <= 3) counts[item.priority] += 1;
  });
  if (el.winPie) {
    el.winPie.innerHTML = PetCharts.donut(
      counts.map((value, i) => ({ value: value, cls: 'q' + i })),
      { size: 64, label: '还没做的四象限占比' }
    );
  }
  if (el.winLegend) {
    el.winLegend.textContent = '';
    QUADS.forEach((quad) => {
      const item = document.createElement('span');
      item.className = 'legend-item';
      const dot = document.createElement('i');
      dot.className = 'legend-dot ' + quad.cls;
      const num = document.createElement('b');
      num.textContent = String(counts[quad.p]);
      item.appendChild(dot);
      item.appendChild(document.createTextNode(quad.name));
      item.appendChild(num);
      el.winLegend.appendChild(item);
    });
  }
}

function renderWeekCharts() {
  const pending = state.items.filter((item) => !item.completed);
  renderStats(pending.length, weekBuckets(state.items));
  renderCharts(pending);
}

function renderHead() {
  const date = state.summary && state.summary.date ? state.summary.date : dayKey(Date.now());
  el.date.textContent = humanDate(date);
  el.week.textContent = state.weekKey || '';
}

// ---------------------------------------------------------------- 操作

function initQuickDate() {
  const el = document.getElementById('quick-date');
  if (!el || el.value) return;
  const d = new Date();
  el.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

let hintTimer = 0;
function setHint(text) {
  const el = document.getElementById('quick-hint');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
  clearTimeout(hintTimer);
  if (text) hintTimer = setTimeout(() => { el.hidden = true; }, 4500);
}

function addItem(text, priority, requireDue) {
  const parsed = window.TodoParse ? window.TodoParse.parse(text) : null;
  const clean = String((parsed && parsed.text) || text).trim();
  if (!clean) return;
  let dueAt = parsed && parsed.dueAt ? parsed.dueAt : 0;
  const dateInput = document.getElementById('quick-date');
  const picked = dateInput && dateInput.value ? new Date(dateInput.value + 'T23:59') : null;
  if (!dueAt && picked && !Number.isNaN(picked.getTime())) dueAt = picked.getTime();
  const noDue = document.getElementById('quick-no-due');
  if (requireDue && !dueAt && !(noDue && noDue.checked)) {
    setHint('写上时间再存，比如「明天下午三点」；实在没有就勾「无截止」。');
    return;
  }
  if (requireDue && noDue) noDue.checked = false;
  setHint('');
  const today = new Date().toDateString();
  const todays = state.items.filter((it) => it.createdAt && new Date(it.createdAt).toDateString() === today).length;
  if (todays >= 5 && !window.confirm('今天已经记了 5 件了，还要再加一件吗？')) return;
  const item = normalize({
    id: newId(),
    text: clean,
    completed: false,
    createdAt: Date.now(),
    dueAt: dueAt,
    dueHasTime: Boolean(parsed && parsed.dueHasTime),
    priority: priority == null ? (parsed && parsed.priority != null ? parsed.priority : 3) : priority,
    source: 'manual',
  });
  state.items.push(item);
  render();
  save();
}

/** 点截止时间就地改：回车保存、Esc 取消、清空表示没有截止 */
function editDue(anchor, item) {
  if (!anchor || !anchor.parentElement) return;
  if (anchor.parentElement.querySelector('.due-edit')) return;
  const input = document.createElement('input');
  input.type = item.dueHasTime ? 'datetime-local' : 'date';
  input.className = 'due-edit';
  const base = item.dueAt ? new Date(item.dueAt) : (() => {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    return d;
  })();
  const pad = (n) => String(n).padStart(2, '0');
  input.value = item.dueHasTime
    ? base.getFullYear() + '-' + pad(base.getMonth() + 1) + '-' + pad(base.getDate())
      + 'T' + pad(base.getHours()) + ':' + pad(base.getMinutes())
    : base.getFullYear() + '-' + pad(base.getMonth() + 1) + '-' + pad(base.getDate());

  let settled = false;
  const commit = () => {
    if (settled) return;
    settled = true;
    const v = input.value;
    if (!v) {
      item.dueAt = 0;
      item.dueHasTime = false;
    } else if (input.type === 'date') {
      const [y, mo, d] = v.split('-').map(Number);
      item.dueAt = new Date(y, mo - 1, d, 23, 59, 59, 999).getTime();
      item.dueHasTime = false;
    } else {
      const ts = new Date(v).getTime();
      item.dueAt = Number.isFinite(ts) ? ts : 0;
      item.dueHasTime = true;
    }
    render();
    save();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      settled = true;
      render();
    }
  });
  input.addEventListener('blur', commit);
  anchor.replaceWith(input);
  input.focus();
  if (typeof input.showPicker === 'function') {
    try { input.showPicker(); } catch (err) { /* 忽略 */ }
  }
}

function toggle(id) {
  const item = state.items.find((it) => it.id === id);
  if (!item) return;
  item.completed = !item.completed;
  item.completedAt = item.completed ? Date.now() : 0;
  if (item.completed) recordTodoHabit(item);
  else removeWorkHabit(todoHabitRef(item));
  render();
  save();
}

function removeItem(id) {
  const before = state.items.length;
  state.items = state.items.filter((it) => it.id !== id);
  if (state.items.length === before) return;
  render();
  save();
}

function moveTask(id, priority) {
  const item = state.items.find((it) => it.id === id);
  if (!item || item.priority === priority) return;
  item.priority = priority;
  render();
  save();
}

// 保存串行：连点两下不会让第二次读到旧 base
let saveChain = Promise.resolve();
let savingCount = 0;

function save() {
  const snapshot = state.items.map((it) => ({ ...it }));
  savingCount += 1;
  saveChain = saveChain.then(async () => {
    if (!api || typeof api.save !== 'function') return;
    try {
      const res = await api.save(snapshot, []);
      if (res && res.ok) {
        state.items = (res.items || []).map(normalize);
        state.weekKey = res.weekKey || state.weekKey;
        render();
        setStatus(res.conflicts && res.conflicts.length ? '已合并（有冲突）' : '已保存', 1600);
      } else {
        setStatus(res && res.code === 'conflict' ? '文件刚被改过，重开一下' : '保存失败', 2600);
      }
    } catch (err) {
      setStatus('保存失败', 2600);
    } finally {
      savingCount = Math.max(0, savingCount - 1);
    }
  });
  return saveChain;
}

// ---------------------------------------------------------------- 日记

function scheduleNoteSave() {
  el.noteState.textContent = '正在写…';
  clearTimeout(state.noteTimer);
  state.noteTimer = setTimeout(async () => {
    if (!api || typeof api.note !== 'function') return;
    state.noteSaving = true;
    try {
      const res = await api.note(el.note.value);
      el.noteState.textContent = res && res.ok ? '已保存' : '没存上';
    } catch (err) {
      el.noteState.textContent = '没存上';
    }
    state.noteSaving = false;
  }, 650);
}

// ---------------------------------------------------------------- 回顾

function openDrawer() {
  el.drawer.hidden = false;
  loadFiles(state.drawerKind);
}

function closeDrawer() {
  el.drawer.hidden = true;
  el.fileBody.hidden = true;
  el.fileBody.textContent = '';
}

async function loadFiles(kind) {
  if (kind === 'memory') {
    loadMemory();
    return;
  }
  state.drawerKind = kind;
  el.fileBody.hidden = true;
  el.fileList.hidden = false;
  el.fileList.textContent = '';
  el.fileList.innerHTML = '<li class="hint">读着呢…</li>';
  try {
    const res = await api.files(kind);
    el.fileList.textContent = '';
    const items = (res && res.items) || [];
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = '这里还是空的。';
      el.fileList.appendChild(li);
      return;
    }
    if (kind === 'plans') {
      const clear = document.createElement('li');
      clear.className = 'clear-all';
      clear.textContent = '清空本周未完成（先归档）…';
      clear.addEventListener('click', async () => {
        const n = Array.isArray(state.items)
          ? state.items.filter((it) => !it.completed).length
          : 0;
        if (!n) {
          setStatus('本周没有未完成的', 1600);
          return;
        }
        if (!window.confirm('把本周没做完的 ' + n + ' 条都清掉？会先存进归档，30 天内还能翻。')) return;
        const res = await api.clearPending();
        if (res && res.ok) {
          await load();
          loadFiles('plans');
          setStatus('清空了 ' + (res.count || 0) + ' 条', 2000);
        } else {
          setStatus('没清掉，稍后再试', 2200);
        }
      });
      el.fileList.appendChild(clear);
    }

    if (kind === 'memory') {
      const clear = document.createElement('li');
      clear.className = 'clear-all';
      clear.textContent = '清空全部对话摘要';
      clear.addEventListener('click', async () => {
        const res = await api.digestClear();
        if (res && res.ok) loadFiles('memory');
      });
      el.fileList.appendChild(clear);
    }

    items.forEach((file) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = file.name;
      const when = document.createElement('span');
      when.className = 'when';
      when.textContent = new Date(file.mtime).toLocaleDateString('zh-CN');
      li.appendChild(name);
      li.appendChild(when);
      if (kind === 'memory') {
        const del = document.createElement('span');
        del.className = 'del';
        del.textContent = '✕';
        del.title = '忘掉这一天的摘要';
        del.addEventListener('click', async (event) => {
          event.stopPropagation();
          const day = file.name.replace(/^.*\//, '').replace(/\.md$/, '');
          const res = await api.digestDelete(day);
          if (res && res.ok) loadFiles('memory');
        });
        li.appendChild(del);
      }
      li.addEventListener('click', () => showFile(kind, file.name));
      el.fileList.appendChild(li);
    });
  } catch (err) {
    el.fileList.textContent = '';
    const li = document.createElement('li');
    li.className = 'hint';
    li.textContent = '没读出来。';
    el.fileList.appendChild(li);
  }
}

function memoryRow(label, sub, onClick, onDelete) {
  const li = document.createElement('li');
  const name = document.createElement('span');
  name.textContent = label;
  const when = document.createElement('span');
  when.className = 'when';
  when.textContent = sub || '';
  li.appendChild(name);
  li.appendChild(when);
  if (onDelete) {
    const del = document.createElement('span');
    del.className = 'del';
    del.textContent = '✕';
    del.title = '忘掉这一天的摘要';
    del.addEventListener('click', (event) => {
      event.stopPropagation();
      onDelete();
    });
    li.appendChild(del);
  }
  li.addEventListener('click', onClick);
  return li;
}

/** 记忆按模型隔离：这里只列当前模型的那一份 */
async function loadMemory() {
  state.drawerKind = 'memory';
  el.fileBody.hidden = true;
  el.fileList.hidden = false;
  el.fileList.textContent = '';
  const loading = document.createElement('li');
  loading.className = 'hint';
  loading.textContent = '读着呢…';
  el.fileList.appendChild(loading);

  let res = null;
  try {
    res = await api.memoryList();
  } catch (err) {
    res = null;
  }
  el.fileList.textContent = '';
  if (!res || !res.ok) {
    const fail = document.createElement('li');
    fail.className = 'hint';
    fail.textContent = '没读出来。';
    el.fileList.appendChild(fail);
    return;
  }

  const head = document.createElement('li');
  head.className = 'hint';
  head.textContent = '当前模型：' + (res.model || '默认') + ' · 换一个模型就是另一份记忆';
  el.fileList.appendChild(head);

  const profile = res.profile || { text: '' };
  el.fileList.appendChild(
    memoryRow(
      '关于我',
      profile.text ? '点开可改' : '还没写',
      () => openProfileEditor(profile.text || '')
    )
  );

  const items = res.items || [];
  if (!items.length) {
    const empty = document.createElement('li');
    empty.className = 'hint';
    empty.textContent = '还没有对话摘要。聊几天就会长出来。';
    el.fileList.appendChild(empty);
    return;
  }

  const clear = document.createElement('li');
  clear.className = 'clear-all';
  clear.textContent = '清空这个模型的对话摘要';
  clear.addEventListener('click', async () => {
    const r = await api.digestClear();
    if (r && r.ok) loadMemory();
  });
  el.fileList.appendChild(clear);

  for (const item of items) {
    const snippet = String(item.text || '').replace(/\s+/g, ' ').slice(0, 26);
    el.fileList.appendChild(
      memoryRow(item.day, snippet || '（空）', () => showMemoryDay(item), async () => {
        const r = await api.digestDelete(item.day);
        if (r && r.ok) loadMemory();
      })
    );
  }
}

function showMemoryDay(item) {
  el.fileList.hidden = true;
  el.fileBody.hidden = false;
  el.fileBody.textContent = item.day + '\n\n' + (item.text || '（这一天没有留下摘要）');
}

function openProfileEditor(text) {
  el.fileList.hidden = true;
  el.fileBody.hidden = false;
  el.fileBody.textContent = '';

  const box = document.createElement('textarea');
  box.className = 'file-edit';
  box.value = text || '';
  box.placeholder = '她还记得关于你的哪些事？可以直接改。';
  const save = document.createElement('button');
  save.className = 'file-save';
  save.type = 'button';
  save.textContent = '保存';
  save.addEventListener('click', async () => {
    const res = await api.profileSet(box.value);
    save.textContent = res && res.ok ? '已保存' : '保存失败';
    setTimeout(() => { save.textContent = '保存'; }, 1500);
  });
  el.fileBody.appendChild(box);
  el.fileBody.appendChild(save);
}

async function showFile(kind, name) {
  try {
    const res = await api.read(kind, name);
    if (!res || !res.ok) return;
    el.fileList.hidden = true;
    el.fileBody.hidden = false;
    // 元信息注释（pet:plan / pet:digest…）不给用户看，只留正文
    const clean = String(res.text || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\n{3,}/g, '\n\n').trim();
    el.fileBody.textContent = clean;

    // 「关于我」是唯一一份鼓励人直接改的记忆：就地给一个编辑框
    if (kind === 'memory' && /关于我\.md$/.test(name)) {
      const box = document.createElement('textarea');
      box.className = 'file-edit';
      box.value = clean;
      box.placeholder = '她还记得关于你的哪些事？可以直接改。';
      const save = document.createElement('button');
      save.className = 'file-save';
      save.type = 'button';
      save.textContent = '保存';
      save.addEventListener('click', async () => {
        const res2 = await api.profileSet(box.value);
        save.textContent = res2 && res2.ok ? '已保存' : '保存失败';
        setTimeout(() => { save.textContent = '保存'; }, 1500);
      });
      el.fileBody.textContent = '';
      el.fileBody.appendChild(box);
      el.fileBody.appendChild(save);
    }
  } catch (err) {
    /* 读不到就保持列表 */
  }
}

// ---------------------------------------------------------------- 启动

async function load() {
  try {
    const res = await api.load();
    if (res && res.ok) {
      state.items = (res.items || []).map(normalize);
      state.weekKey = res.weekKey || '';
      state.file = res.file || '';
    }
    // 本地时间表丢了（清过缓存）时，从安排 Markdown 恢复完成状态。
    if (!readSchedule() && state.weekKey && api.scheduleRead && window.ScheduleFormat) {
      const file = await api.scheduleRead(state.weekKey);
      const parsed = file && file.ok ? window.ScheduleFormat.parse(file.text, state.weekKey) : null;
      if (parsed) {
        try { localStorage.setItem('pet_schedule', JSON.stringify(parsed)); } catch (err) { /* 忽略 */ }
      }
    }
  } catch (err) {
    setStatus('计划没读出来', 2600);
  }
  renderHead();
  render();
}

async function loadSummary() {
  try {
    const res = await api.summary();
    if (res && res.ok && res.summary) {
      state.summary = res.summary;
      renderHead();
      renderStats(
        state.items.filter((it) => !it.completed).length,
        weekBuckets(state.items)
      );
    }
  } catch (err) {
    /* 没有小结也能用 */
  }
}

async function loadDay() {
  try {
    const res = await api.day();
    if (res && res.ok) {
      state.note = res.note || '';
      el.note.value = state.note;
      el.noteState.textContent = state.note ? '已存' : '';
    }
  } catch (err) {
    /* 日记读不到不影响待办 */
  }
}

const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function localDayKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function readSchedule() {
  try {
    const v = JSON.parse(localStorage.getItem('pet_schedule') || 'null');
    return v && Array.isArray(v.days) ? v : null;
  } catch (err) {
    return null;
  }
}

function recordPlanEvent(task, date, done) {
  try {
    const list = JSON.parse(localStorage.getItem('pet_plan_history') || '[]');
    list.push({ task: String(task || '').slice(0, 40), date: String(date || ''), done: !!done, at: Date.now() });
    localStorage.setItem('pet_plan_history', JSON.stringify(list.slice(-300)));
  } catch (err) {}
}

// 跨模型共享的完成证据：和主窗同一个 key，只记/撤，不在这里读取分析。
const WORK_HABITS_KEY = (window.WorkHabits && window.WorkHabits.STORAGE_KEY) || 'pet_work_habits';
function recordWorkHabit(entry) {
  if (!window.WorkHabits || !entry) return;
  try {
    const out = window.WorkHabits.append(localStorage.getItem(WORK_HABITS_KEY) || '[]', entry, Date.now());
    if (out.changed) localStorage.setItem(WORK_HABITS_KEY, out.raw);
  } catch (err) {}
}
function removeWorkHabit(ref) {
  if (!window.WorkHabits || !ref) return;
  try {
    const out = window.WorkHabits.remove(localStorage.getItem(WORK_HABITS_KEY) || '[]', ref);
    if (out.changed) localStorage.setItem(WORK_HABITS_KEY, out.raw);
  } catch (err) {}
}
function todoHabitRef(todo) { return 'todo:' + String((todo && todo.id) || ''); }
function planHabitRef(weekKey, day, block) {
  return 'plan:' + String(weekKey || '') + ':' + String((day && day.date) || '') + ':' + String((block && block.start) || '') + ':' + String((block && block.task) || '').slice(0, 40);
}
function recordTodoHabit(todo) {
  if (!todo || !todo.completed) return;
  recordWorkHabit({
    ref: todoHabitRef(todo),
    kind: 'todo',
    title: todo.text,
    at: Number(todo.completedAt) || Date.now(),
    dueAt: Number(todo.dueAt) || 0,
    dueHasTime: Boolean(todo.dueHasTime),
    createdAt: Number(todo.createdAt) || 0,
    priority: todo.priority,
    source: todo.source,
  });
}
function recordPlanHabit(weekKey, day, block, done) {
  if (!block || !day) return;
  if (!done) { removeWorkHabit(planHabitRef(weekKey, day, block)); return; }
  const due = new Date(String(day.date || '') + 'T' + String(block.start || '09:00') + ':00').getTime();
  recordWorkHabit({
    ref: planHabitRef(weekKey, day, block),
    kind: 'plan',
    title: block.task,
    at: Number(block.doneAt) || Date.now(),
    dueAt: Number.isFinite(due) ? due : 0,
    dueHasTime: true,
    createdAt: 0,
    priority: 1,
    source: 'plan',
    todoId: String(block.todoId || ''),
  });
}

function startEditBlock(card, day, block, schedule) {
  const form = document.createElement('div');
  form.className = 'week-edit';
  const time = document.createElement('input');
  time.className = 'week-edit-time';
  time.type = 'time';
  time.value = block.start || '19:00';
  const end = document.createElement('input');
  end.className = 'week-edit-time';
  end.type = 'time';
  end.value = block.end || '';
  const act = document.createElement('input');
  act.className = 'week-edit-act';
  act.type = 'text';
  act.maxLength = 120;
  act.value = block.action || '';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = '存';
  const no = document.createElement('button');
  no.type = 'button';
  no.textContent = '取消';
  ok.addEventListener('click', () => {
    block.start = time.value || block.start;
    block.end = end.value || block.end;
    if (block.end && block.end < block.start) block.end = '';
    block.action = act.value.trim().slice(0, 120);
    persistSchedule(schedule);
    renderWeekPlan();
  });
  no.addEventListener('click', () => renderWeekPlan());
  form.appendChild(time);
  form.appendChild(end);
  form.appendChild(act);
  form.appendChild(ok);
  form.appendChild(no);
  card.appendChild(form);
  act.focus();
}

function persistSchedule(schedule) {
  if (!schedule.weekKey) schedule.weekKey = state.weekKey || '';
  try { localStorage.setItem('pet_schedule', JSON.stringify(schedule)); } catch (err) {}
  const text = (window.ScheduleFormat && typeof window.ScheduleFormat.serialize === 'function')
    ? window.ScheduleFormat.serialize(schedule)
    : '';
  if (text && api && api.scheduleSave) api.scheduleSave(text, schedule.weekKey).catch(() => {});
}

function readLongPlan() {
  try {
    const v = JSON.parse(localStorage.getItem('pet_long_plan') || 'null');
    return v && Array.isArray(v.phases) && v.phases.length ? v : null;
  } catch (err) { return null; }
}

function renderWeekPlan() {
  if (!el.planDays) return;
  const schedule = readSchedule();
  el.planDays.textContent = '';
  const long = readLongPlan();
  if (long) {
    const wk = Math.max(1, Math.min(long.totalWeeks || 1, Math.floor((Date.now() - long.startAt) / 604800000) + 1));
    let acc = 0; let phase = long.phases[long.phases.length - 1];
    for (const p of long.phases) { acc += Number(p.weeks) || 1; if (wk <= acc) { phase = p; break; } }
    const line = document.createElement('p');
    line.className = 'week-plan-long';
    line.textContent = '长计划：' + long.goal + ' · 第 ' + wk + '/' + long.totalWeeks + ' 周 · ' + (phase ? phase.name : '');
    el.planDays.appendChild(line);
  }
  if (!schedule || !schedule.days.length) {
    if (el.planRange) el.planRange.textContent = '';
    const p = document.createElement('p');
    p.className = 'week-plan-empty';
    p.textContent = '还没排。点「选着排」，勾好要排的几件事。';
    el.planDays.appendChild(p);
    return;
  }
  if (el.planRange) {
    const a = schedule.days[0].date.slice(5);
    const b = schedule.days[schedule.days.length - 1].date.slice(5);
    el.planRange.textContent = a + ' — ' + b;
  }
  const todayKey = localDayKey(Date.now());
  const openDay = state.openPlanDay || '';
  schedule.days.forEach((day) => {
    if (!day || !Array.isArray(day.blocks) || !day.blocks.length) return;
    const open = openDay === day.date;
    const card = document.createElement('div');
    card.className = 'week-day' + (day.date === todayKey ? ' is-today' : '') + (open ? ' is-open' : '');
    const d = new Date(day.date + 'T12:00:00');
    const head = document.createElement('div');
    head.className = 'week-day-head';
    const doneCount = day.blocks.filter((b) => b.done).length;
    head.textContent = day.date.slice(5) + ' ' + WEEKDAY_CN[d.getDay()] + (day.date === todayKey ? ' · 今天' : '')
      + ' · ' + doneCount + '/' + day.blocks.length;
    head.addEventListener('click', () => {
      state.openPlanDay = open ? '' : day.date;
      renderWeekPlan();
    });
    card.appendChild(head);
    (open ? day.blocks : day.blocks.slice(0, 1)).forEach((b) => {
      const row = document.createElement('div');
      row.className = 'week-block' + (b.done ? ' is-done' : '');
      if (open) {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'week-check';
        box.checked = !!b.done;
        box.addEventListener('change', () => {
          const wasDone = Boolean(b.done);
          b.done = box.checked;
          b.doneAt = b.done ? Date.now() : 0;
          if (b.done !== wasDone) recordPlanHabit(state.weekKey, day, b, b.done);
          recordPlanEvent(b.task, day.date, b.done);
          persistSchedule(schedule);
          renderWeekPlan();
          renderWeekCharts();
        });
        row.appendChild(box);
      }
      const time = document.createElement('span');
      time.className = 'week-block-time';
      time.textContent = b.start + (b.end ? '–' + b.end : '');
      const task = document.createElement('span');
      task.className = 'week-block-task';
      task.textContent = b.task;
      const act = document.createElement('span');
      act.className = 'week-block-act';
      act.textContent = b.action || '';
      row.appendChild(time);
      row.appendChild(task);
      if (b.action) row.appendChild(act);
      if (open) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'week-del week-edit-btn';
        edit.textContent = '✎';
        edit.title = '改时间或文字';
        edit.addEventListener('click', (event) => {
          event.stopPropagation();
          startEditBlock(card, day, b, schedule);
        });
        row.appendChild(edit);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'week-del';
        del.textContent = '×';
        del.addEventListener('click', () => {
          day.blocks = day.blocks.filter((x) => x !== b);
          if (!day.blocks.length) schedule.days = schedule.days.filter((x) => x !== day);
          persistSchedule(schedule);
          renderWeekPlan();
        });
        row.appendChild(del);
      }
      card.appendChild(row);
    });
    el.planDays.appendChild(card);
  });
}

function bind() {
  el.add.addEventListener('click', () => {
    const text = el.quick.value.trim();
    if (!text) return;
    addItem(text, null, true);
    el.quick.value = '';
    el.quick.focus();
  });
  el.quick.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    el.add.click();
  });

  el.reveal.addEventListener('click', () => api.reveal());
  if (el.planRefresh) {
    el.planRefresh.addEventListener('click', () => renderWeekPlan());
  }
  if (el.planMake) {
    el.planMake.addEventListener('click', async () => {
      try {
        await api.requestSchedule();
        setStatus('去桌宠那栏勾任务', 2600);
      } catch (err) {
        setStatus('叫不动桌宠，稍后再试', 2600);
      }
    });
  }
  if (api && typeof api.onSchedule === 'function') api.onSchedule(() => { renderWeekPlan(); renderWeekCharts(); });
  el.note.addEventListener('input', scheduleNoteSave);

  el.history.addEventListener('click', openDrawer);
  el.drawerClose.addEventListener('click', closeDrawer);
  el.drawerBg.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el.drawer.hidden) closeDrawer();
  });

  el.drawerTabs.addEventListener('click', (event) => {
    const btn = event.target.closest('.tab');
    if (!btn) return;
    el.drawerTabs.querySelectorAll('.tab').forEach((b) => b.classList.toggle('is-on', b === btn));
    loadFiles(btn.dataset.kind);
  });

  if (api && typeof api.onChanged === 'function') {
    api.onChanged((payload) => {
      const items = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.items) ? payload.items : null);
      if (!items) return;
      if (savingCount > 0) return;
      if (payload && !Array.isArray(payload) && payload.weekKey) {
        state.weekKey = String(payload.weekKey);
        if (el.week) el.week.textContent = state.weekKey;
      }
      state.items = items.map(normalize);
      render();
    });
  }
}

initQuickDate();
bind();
renderWeekPlan();
load().then(() => {
  loadSummary();
  loadDay();
});
