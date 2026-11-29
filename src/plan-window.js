'use strict';

// 「我的计划」窗口：只做浏览、勾选、换象限。
// 数据从本周 md 来（主进程解析），每次改动整份写回，由主进程做三方合并。

const api = window.planAPI;
const view = document.getElementById('view');
const statusEl = document.getElementById('status');

const QUADS = [
  { p: 0, title: '重要且紧急' },
  { p: 1, title: '重要但不紧急' },
  { p: 2, title: '不重要但紧急' },
  { p: 3, title: '都不占' },
];

let week = { items: [], file: '', dir: '' };
let tab = 'week';
let docCache = null; // 打开某个归档/日记时的 { title, text }

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function setStatus(text) {
  statusEl.textContent = text || '';
}

function fmtDue(item) {
  if (!item.dueAt) return '';
  const d = new Date(item.dueAt);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (!item.dueHasTime) return `${m}-${day}`;
  return `${m}-${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function save() {
  if (!api || typeof api.save !== 'function') return;
  setStatus('保存中…');
  const res = await api.save(week.items, []);
  if (res && res.ok) {
    week.items = res.items;
    renderWeek();
    setStatus(res.conflicts && res.conflicts.length ? '已合并（有冲突）' : '已保存');
  } else {
    setStatus('保存失败');
  }
}

function rowFor(item) {
  const row = el('div', 'row' + (item.completed ? ' done' : ''));
  row.dataset.id = item.id;

  const check = el('button', 'check', item.completed ? '✓' : '');
  check.type = 'button';
  check.title = item.completed ? '标记为未完成' : '标记为已完成';
  check.addEventListener('click', () => {
    item.completed = !item.completed;
    item.completedAt = item.completed ? Date.now() : 0;
    save();
  });

  const dot = el('button', 'dot');
  dot.type = 'button';
  dot.title = '点一下换象限';
  dot.addEventListener('click', () => {
    item.priority = (item.priority + 1) % 4;
    save();
  });

  row.appendChild(check);
  row.appendChild(dot);
  row.appendChild(el('span', 'text', item.text));
  const due = fmtDue(item);
  if (due) row.appendChild(el('span', 'due', due));
  return row;
}

function renderWeek() {
  const grid = el('div', 'grid');
  for (const q of QUADS) {
    const card = el('section', 'quad');
    card.dataset.p = String(q.p);
    const items = week.items.filter((it) => (it.priority == null ? 1 : it.priority) === q.p);
    card.appendChild(el('h2', null, `${q.title} · ${items.length}`));
    const ul = el('ul');
    if (!items.length) card.appendChild(el('p', 'empty', '这一格是空的'));
    else {
      for (const it of items) ul.appendChild(rowFor(it));
      card.appendChild(ul);
    }
    grid.appendChild(card);
  }
  view.textContent = '';
  view.appendChild(grid);
  const name = week.file ? week.file.split('/').pop() : '';
  setStatus(name ? `本周 ${name}` : '');
}

async function renderList(kind, emptyText) {
  const res = await api.files(kind);
  view.textContent = '';
  if (!res || !res.ok) {
    view.appendChild(el('p', 'empty', '读不到这个目录。'));
    return;
  }
  const list = el('div', 'files');
  if (!res.items.length) view.appendChild(el('p', 'empty', emptyText));
  for (const f of res.items) {
    const b = el('button', 'file', f.name);
    b.type = 'button';
    b.addEventListener('click', () => openDoc(kind, f.name));
    list.appendChild(b);
  }
  view.appendChild(list);
  setStatus(`${res.items.length} 份`);
}

async function openDoc(kind, name) {
  const res = await api.read(kind, name);
  if (!res || !res.ok) {
    setStatus('打不开这份');
    return;
  }
  docCache = { name, text: res.text };
  view.textContent = '';
  const back = el('button', 'btn back', '← 返回列表');
  back.type = 'button';
  back.addEventListener('click', () => {
    docCache = null;
    show(tab);
  });
  view.appendChild(back);
  view.appendChild(el('pre', 'doc', res.text));
  setStatus(name);
}

function show(next) {
  tab = next;
  docCache = null;
  for (const b of document.querySelectorAll('.tab')) {
    b.classList.toggle('is-on', b.dataset.tab === tab);
  }
  if (tab === 'week') renderWeek();
  else if (tab === 'archive') renderList('plans', '还没有归档的计划。');
  else if (tab === 'journal') renderList('journal', '还没有日记。');
  else renderAbout();
}

async function renderAbout() {
  const res = await api.read('memory', '关于我.md');
  view.textContent = '';
  if (!res || !res.ok) {
    view.appendChild(el('p', 'empty', '她还没开始写「关于我」。等记忆攒起来，这里会长出来的。'));
    setStatus('');
    return;
  }
  view.appendChild(el('pre', 'doc', res.text));
  setStatus('关于我.md');
}

async function boot() {
  const res = await api.load();
  if (res && res.ok) {
    week = res;
  } else {
    setStatus('计划读不出来');
  }
  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => show(b.dataset.tab));
  }
  document.getElementById('reveal').addEventListener('click', () => api.reveal());
  if (typeof api.onChanged === 'function') {
    api.onChanged((items) => {
      if (!Array.isArray(items)) return;
      week.items = items;
      if (tab === 'week' && !docCache) renderWeek();
    });
  }
  renderWeek();
}

boot();
