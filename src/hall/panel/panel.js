'use strict';

const $ = (id) => document.getElementById(id);
const body = $('body');
const eyebrow = $('eyebrow');
const actions = $('head-actions');

const name = window.panel.name || 'usage';
document.body.dataset.name = name;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function fmtTokens(value) {
  const n = Math.max(0, Number(value) || 0);
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(n);
}

function fmtMinutes(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  if (min < 1) return '不到 1 分钟';
  if (min < 60) return min + ' 分钟';
  return Math.floor(min / 60) + ' 小时 ' + (min % 60) + ' 分';
}

function shortAgo(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (!Number.isFinite(diff) || diff < 0) return '';
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  const hour = Math.floor(min / 60);
  if (hour < 24) return hour + ' 小时前';
  return Math.floor(hour / 24) + ' 天前';
}

function baseName(p) {
  const parts = String(p || '').split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

// -----------------------------------------------------------------------------
// 用量
// -----------------------------------------------------------------------------

async function renderUsage() {
  eyebrow.textContent = '本地用量';
  actions.innerHTML = '<button class="link" id="btn-refresh">刷新</button>';
  $('btn-refresh').addEventListener('click', renderUsage);

  let res;
  try {
    res = await window.panel.usage();
  } catch (err) {
    body.innerHTML = '<p class="err">' + esc(err.message) + '</p>';
    return;
  }
  if (!res || !res.ok) {
    body.innerHTML = '<p class="err">' + esc((res && res.message) || '读不到用量数据。') + '</p>';
    return;
  }

  const today = res.today || { tokens: 0, turns: 0, sessions: 0 };
  const totals = res.totals || { sessions: 0, turns: 0, llmMs: 0, tokens: { total: 0 } };
  const week = res.week || [];
  const maxWeek = Math.max(1, ...week.map((d) => d.tokens));
  const models = res.models || [];
  const maxModel = Math.max(1, ...models.map((m) => m.tokens));
  const recent = res.recent || [];

  body.innerHTML = `
    <div class="stat-row">
      <div class="stat">
        <small>今日</small>
        <b>${fmtTokens(today.tokens)}</b>
        <span>${today.turns} 轮 · ${today.sessions} 个会话</span>
      </div>
      <div class="stat">
        <small>累计</small>
        <b>${fmtTokens(totals.tokens ? totals.tokens.total : 0)}</b>
        <span>${totals.sessions} 个会话 · ${fmtMinutes(totals.llmMs)}</span>
      </div>
    </div>
    <div class="week">
      ${week.map((d) => `
        <div class="usage-day${d.isToday ? ' today' : ''}" title="${esc(d.key + ' · ' + fmtTokens(d.tokens))}">
          <i style="height:${Math.max(3, Math.round((d.tokens / maxWeek) * 100))}%"></i>
          <small>${esc(d.label)}</small>
        </div>`).join('')}
    </div>
    ${models.length ? models.map((m) => `
      <div class="usage-model">
        <span class="um-name">${esc(m.model)}</span>
        <i style="width:${Math.max(2, Math.round((m.tokens / maxModel) * 100))}%"></i>
        <b>${fmtTokens(m.tokens)}</b>
        <small>${m.sessions} 个会话</small>
      </div>`).join('') : '<p class="empty">还没有可统计的模型调用。</p>'}
    <h4>最近会话</h4>
    <ul class="recent">
      ${recent.length ? recent.map((s) => `
        <li class="usage-session" data-session="${esc(s.id)}" title="点击复制续接命令">
          <b>${esc(s.title)}</b>
          <small>${esc(baseName(s.cwd) || '未知目录')} · ${esc(shortAgo(s.lastPromptAt))} · ${fmtTokens(s.tokens)}</small>
        </li>`).join('') : '<li class="empty">最近没有会话。</li>'}
    </ul>
    ${res.note ? '<p class="note">' + esc(res.note) + '</p>' : ''}
  `;

  body.querySelectorAll('.usage-session').forEach((item) => {
    item.addEventListener('click', async () => {
      const id = item.dataset.session;
      if (!id) return;
      await window.panel.copyText('dsh tui --resume ' + id);
      item.classList.add('is-done');
      const small = item.querySelector('small');
      const before = small.textContent;
      small.textContent = '已复制续接命令，粘到终端就能接着聊';
      setTimeout(() => { small.textContent = before; }, 2200);
    });
  });
}

// -----------------------------------------------------------------------------
// 通知
// -----------------------------------------------------------------------------

const KIND_LABEL = { done: '答完', break: '休息', error: '异常', memory: '记忆', focus: '专注' };

async function renderNotices() {
  eyebrow.textContent = '通知';
  actions.innerHTML = '<button class="link" id="btn-clear">全部清空</button>';
  $('btn-clear').addEventListener('click', async () => {
    await window.panel.clearNotices();
    renderNotices();
  });

  let res;
  try {
    res = await window.panel.notices();
  } catch (err) {
    body.innerHTML = '<p class="err">' + esc(err.message) + '</p>';
    return;
  }
  const items = (res && res.items) || [];
  if (!items.length) {
    body.innerHTML = '<p class="empty">还没有提醒。长任务答完、专注结束都会记在这里。</p>';
    return;
  }
  body.innerHTML = items.map((item) => {
    const kind = KIND_LABEL[item.kind] ? item.kind : 'done';
    return `
      <div class="notice-item">
        <span class="notice-kind k-${kind}">${KIND_LABEL[kind]}</span>
        <span class="notice-text" title="${esc(item.text)}">${esc(item.text)}</span>
        <span class="notice-time">${esc(shortAgo(item.ts))}</span>
      </div>`;
  }).join('');
}

// -----------------------------------------------------------------------------
// 招式库
// -----------------------------------------------------------------------------

let recoSeq = 0;

async function renderPlays() {
  eyebrow.textContent = '招式库';
  actions.innerHTML = '';
  const all = window.HALL_PLAYS || [];
  const stages = window.HALL_PLAY_STAGES || [];

  const listHtml = stages.map((stage) => {
    const items = all.filter((p) => p.stage === stage.id);
    if (!items.length) return '';
    return `
      <div class="plays-stage">
        <div class="plays-stage-head"><b>${esc(stage.label)}</b><span>${esc(stage.hint)}</span></div>
        ${items.map((p) => `
          <button type="button" class="plays-item" data-id="${esc(p.id)}">
            <b>${esc(p.title)}</b>
            <span>${esc(p.summary)}</span>
          </button>`).join('')}
      </div>`;
  }).join('');

  body.innerHTML = `
    <div class="reco-row">
      <button type="button" class="link" id="btn-reco">✦ 看看我在做什么</button>
      <span class="plays-hint" id="reco-hint">${all.length} 条</span>
    </div>
    <div id="reco-out"></div>
    <div id="plays-list">${listHtml}</div>
  `;

  body.querySelectorAll('.plays-item').forEach((btn) => {
    btn.addEventListener('click', () => openDetail(btn.dataset.id));
  });
  $('btn-reco').addEventListener('click', runRecommend);
}

function closeDetail() {
  renderPlays();
}

async function openDetail(id) {
  const play = (window.HALL_PLAYS || []).find((p) => p.id === id);
  if (!play) return;

  body.innerHTML = `
    <div class="plays-detail">
      <div class="plays-detail-bar">
        <button type="button" class="link" id="btn-back">← 返回</button>
        <b>${esc(play.title)}</b>
        <button type="button" class="link" id="btn-copy">复制提示词</button>
      </div>
      <div class="plays-text" id="plays-text">读取中…</div>
    </div>`;

  $('btn-back').addEventListener('click', closeDetail);

  let res;
  try {
    res = await window.panel.playText(id);
  } catch (err) {
    $('plays-text').textContent = err.message;
    return;
  }
  if (!res || !res.ok) {
    $('plays-text').textContent = (res && res.message) || '读不到这条招式。';
    return;
  }

  const textEl = $('plays-text');
  textEl.innerHTML = res.html || '';
  const payload = res.prompt || res.text || '';

  $('btn-copy').textContent = res.prompt ? '复制提示词' : '复制正文';
  $('btn-copy').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    await window.panel.copyText(payload);
    btn.textContent = '已复制 · 去粘贴';
    btn.classList.add('is-done');
    setTimeout(() => {
      btn.textContent = res.prompt ? '复制提示词' : '复制正文';
      btn.classList.remove('is-done');
    }, 2200);
  });
}

async function runRecommend() {
  const btn = $('btn-reco');
  const out = $('reco-out');
  if (!btn || !out) return;

  const seq = ++recoSeq;
  btn.classList.add('is-busy');
  out.innerHTML = '<p class="plays-hint">看一眼你最近在改什么…</p>';

  try {
    const signals = await window.panel.playSignals();
    if (seq !== recoSeq) return;
    if (!signals || !signals.ok) {
      out.innerHTML = '<p class="err">' + esc((signals && signals.message) || '拿不到最近的动静。') + '</p>';
      return;
    }

    const options = (window.HALL_PLAYS || []).map((p) => ({
      id: p.id, title: p.title, stage: p.stage, summary: p.summary,
    }));
    const res = await window.panel.recommend({
      sessions: (signals.recent || []).map((s) => s.title).filter(Boolean).slice(0, 5),
      stack: (signals.stack || []).slice(0, 10),
      changed: (signals.changed || []).slice(0, 12),
      options,
    });
    if (seq !== recoSeq) return;

    if (!res || !res.ok) {
      out.innerHTML = '<p class="err">' + esc((res && res.message) || '模型没给出结果') + '</p>';
      return;
    }
    const picks = (res.picks || [])
      .map((pick) => ({ play: (window.HALL_PLAYS || []).find((p) => p.id === pick.id), why: pick.why || '' }))
      .filter((x) => x.play);

    out.innerHTML = picks.length
      ? picks.map((x) => `
        <button type="button" class="reco-item" data-id="${esc(x.play.id)}">
          <b>${esc(x.play.title)}</b>
          <span>${esc(x.why || x.play.summary)}</span>
        </button>`).join('')
      : '<p class="plays-hint">模型也没给出可用的建议，往下自己挑一条吧。</p>';

    out.querySelectorAll('.reco-item').forEach((item) => {
      item.addEventListener('click', () => openDetail(item.dataset.id));
    });
  } catch (err) {
    if (seq === recoSeq) out.innerHTML = '<p class="err">' + esc('推荐失败：' + err.message) + '</p>';
  } finally {
    if (seq === recoSeq) btn.classList.remove('is-busy');
  }
}

// -----------------------------------------------------------------------------
// 启动
// -----------------------------------------------------------------------------

$('btn-close').addEventListener('click', () => window.panel.close());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.panel.close();
  }
});

window.panel.onRefresh(() => {
  if (name === 'usage') renderUsage();
  else if (name === 'notices') renderNotices();
});

if (name === 'notices') renderNotices();
else if (name === 'plays') renderPlays();
else renderUsage();
