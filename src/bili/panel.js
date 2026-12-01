'use strict';

const api = window.biliPanel;

let snapshot = null;
let selectedModelId = '';
let busy = false;

const tabsEl = document.getElementById('tabs');
const nowDot = document.getElementById('now-dot');
const nowText = document.getElementById('now-text');
const nowCard = document.getElementById('now-card');
const watchBtn = document.getElementById('watch-one');
const stopBtn = document.getElementById('stop-watch');
const errorEl = document.getElementById('panel-error');
const statsEl = document.getElementById('stats');
const recentEl = document.getElementById('recent');
const sentEl = document.getElementById('sent');
const inboxEl = document.getElementById('inbox');
const eventsEl = document.getElementById('events');
const pluginNote = document.getElementById('plugin-note');
const tasteEl = document.getElementById('taste');
const tasteNote = document.getElementById('taste-note');

function modelName(modelId) {
  const model = snapshot && snapshot.models
    ? snapshot.models.find((item) => item.id === modelId)
    : null;
  return (model && model.name) || '她';
}

function currentModel() {
  if (!snapshot) return null;
  const id = selectedModelId || snapshot.activeModelId;
  return snapshot.models.find((item) => item.id === id) || snapshot.models[0] || null;
}

function setError(message) {
  if (!errorEl) return;
  errorEl.textContent = message || '';
  errorEl.hidden = !message;
}

function empty(text) {
  const p = document.createElement('p');
  p.className = 'bili-empty';
  p.textContent = text;
  return p;
}

function timeText(ms) {
  try {
    return new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch (err) {
    return '';
  }
}

function renderTabs() {
  tabsEl.textContent = '';
  if (!snapshot) return;
  for (const model of snapshot.models) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bili-tab';
    btn.textContent = model.name;
    btn.setAttribute('aria-selected', String(model.id === (currentModel() || {}).id));
    btn.addEventListener('click', () => {
      selectedModelId = model.id;
      render();
    });
    tabsEl.appendChild(btn);
  }
}

function renderTaste() {
  if (!tasteEl) return;
  const model = currentModel();
  const interests = (model && model.interests) || {};
  const like = (interests.like || []).slice(0, 8);
  const dislike = (interests.dislike || []).slice(0, 6);
  tasteEl.textContent = '';
  if (!like.length && !dislike.length) {
    const p = empty('还没填兴趣，会先用默认口味；可在模型中心 → 高级设置里改成自己的。');
    tasteEl.appendChild(p);
    if (tasteNote) tasteNote.hidden = true;
    return;
  }
  if (tasteNote) tasteNote.hidden = false;
  for (const item of like) {
    const tag = document.createElement('span');
    tag.className = 'bili-taste-tag';
    tag.textContent = item;
    tasteEl.appendChild(tag);
  }
  for (const item of dislike) {
    const tag = document.createElement('span');
    tag.className = 'bili-taste-tag is-avoid';
    tag.textContent = '不想看 · ' + item;
    tasteEl.appendChild(tag);
  }
}

function renderNow() {
  const watching = snapshot && snapshot.watching;
  const model = currentModel();
  const watchingThis = watching && model && watching.modelId === model.id;

  if (!watching) {
    const off = !(snapshot && snapshot.settings && snapshot.settings.enabled);
    nowDot.className = 'bili-dot';
    nowText.textContent = off ? 'B 站开关关着' : '现在没在看';
    nowCard.hidden = true;
    stopBtn.hidden = true;
    watchBtn.hidden = false;
    watchBtn.disabled = busy || off;
    watchBtn.textContent = off ? '先打开开关' : busy ? '正在看…' : '让她看一条';
    return;
  }

  nowDot.className = 'bili-dot on';
  nowText.textContent = watchingThis
    ? '正在看'
    : `正在看（${modelName(watching.modelId)} 那一轮）`;
  nowCard.hidden = false;
  nowCard.textContent = '';
  const title = document.createElement('p');
  title.className = 'bili-now-title';
  title.textContent = watching.title || watching.bv || '一条视频';
  const meta = document.createElement('p');
  meta.className = 'bili-now-meta';
  meta.textContent = [watching.up, watching.bv, timeText(watching.startedAt)].filter(Boolean).join(' · ');
  nowCard.appendChild(title);
  nowCard.appendChild(meta);

  watchBtn.hidden = !watchingThis;
  watchBtn.disabled = busy;
  stopBtn.hidden = !watchingThis;
}

function renderStats(model) {
  statsEl.textContent = '';
  if (!model) return;
  const rows = [
    ['视频', model.today.videos, model.remaining.videos],
    ['评论', model.today.comments, model.remaining.comments],
    ['动态', model.today.dynamics, model.remaining.dynamics],
  ];
  for (const [label, used, left] of rows) {
    const box = document.createElement('div');
    box.className = 'bili-stat';
    const b = document.createElement('b');
    b.textContent = String(used);
    const span = document.createElement('span');
    span.textContent = `${label} · 还剩 ${left}`;
    box.appendChild(b);
    box.appendChild(span);
    statsEl.appendChild(box);
  }
}

function renderRecent(model) {
  recentEl.textContent = '';
  if (!model || !model.recent.length) {
    recentEl.appendChild(empty('还没看过。点上面的按钮，让她去看一条。'));
    return;
  }
  for (const video of model.recent) {
    const li = document.createElement('li');
    li.className = 'bili-item';
    const p = document.createElement('p');
    p.className = 'bili-item-title';
    p.textContent = video.title || video.bv;
    const meta = document.createElement('p');
    meta.className = 'bili-item-meta';
    const counts = [
      video.subtitleCount ? video.subtitleCount + ' 字幕' : '',
      video.commentCount ? video.commentCount + ' 评论' : '',
      video.danmakuCount ? video.danmakuCount + ' 弹幕' : '',
    ].filter(Boolean).join(' · ');
    meta.textContent = [video.up, video.bv, timeText(video.at)].filter(Boolean).join(' · ') + (counts ? ' · ' + counts : '');
    li.appendChild(p);
    li.appendChild(meta);
    recentEl.appendChild(li);
  }
}

function eventText(event) {
  if (event.kind === 'watch') return `看了《${event.title || event.bv || '一条视频'}》`;
  if (event.kind === 'watch-stop') return '结束了这一轮';
  if (event.kind === 'watch-failed') return '这次没连上 B 站';
  return '她动了一下';
}

function renderEvents(model) {
  eventsEl.textContent = '';
  if (!model || !model.events.length) {
    eventsEl.appendChild(empty('还没有活动。'));
    return;
  }
  for (const event of model.events) {
    const li = document.createElement('li');
    li.className = 'bili-item';
    const p = document.createElement('p');
    p.className = 'bili-item-title';
    p.textContent = eventText(event);
    const meta = document.createElement('p');
    meta.className = 'bili-item-meta';
    meta.textContent = timeText(event.at);
    li.appendChild(p);
    li.appendChild(meta);
    eventsEl.appendChild(li);
  }
}

function sentRow(model, kind, item) {
  const li = document.createElement('li');
  li.className = 'bili-item bili-sent';
  const p = document.createElement('p');
  p.className = 'bili-item-title';
  p.textContent = item.text;
  const meta = document.createElement('p');
  meta.className = 'bili-item-meta';
  meta.textContent = [kind === 'comment' ? '评论' : '动态', timeText(item.at)].filter(Boolean).join(' · ');
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'bili-del';
  del.textContent = '撤回';
  del.addEventListener('click', async () => {
    if (!window.confirm('撤回这一条？')) return;
    del.disabled = true;
    const res = kind === 'comment'
      ? await api.removeComment({ modelId: model.id, rpid: item.rpid })
      : await api.removeDynamic({ modelId: model.id, dynId: item.dynId });
    if (!res || res.ok !== true) {
      del.disabled = false;
      setError((res && res.message) || '没撤回来。');
      return;
    }
    if (res.state) {
      snapshot = res.state;
      render();
    }
  });
  li.appendChild(p);
  li.appendChild(meta);
  li.appendChild(del);
  return li;
}

function renderSent(model) {
  sentEl.textContent = '';
  const comments = (model && model.sent && model.sent.comments) || [];
  const dynamics = (model && model.sent && model.sent.dynamics) || [];
  if (!comments.length && !dynamics.length) {
    sentEl.appendChild(empty('今天还没发过评论或动态。'));
    return;
  }
  for (const item of comments) sentEl.appendChild(sentRow(model, 'comment', item));
  for (const item of dynamics) sentEl.appendChild(sentRow(model, 'dynamic', item));
}

function inboxStatus(item) {
  if (item.status === 'done') return '已回';
  if (item.status === 'ignored') return '已忽略';
  return '待回';
}

function renderInbox() {
  inboxEl.textContent = '';
  const items = (snapshot && snapshot.inbox) || [];
  if (!items.length) {
    inboxEl.appendChild(empty('还没拉过收件箱。'));
    return;
  }
  for (const item of items) {
    const li = document.createElement('li');
    li.className = 'bili-item bili-inbox-item';
    const p = document.createElement('p');
    p.className = 'bili-item-title';
    p.textContent = `${item.who}：${item.text || item.title || '（没有正文）'}`;
    const meta = document.createElement('p');
    meta.className = 'bili-item-meta';
    meta.textContent = [item.kind === 'at' ? '@我' : (item.kind === 'dynamic-comment' ? '动态评论' : (item.kind === 'like' ? '点赞' : '回复')), inboxStatus(item), timeText(item.at)].filter(Boolean).join(' · ');
    li.appendChild(p);
    li.appendChild(meta);
    if (item.status === 'pending' && snapshot.account && snapshot.account.loggedIn) {
      const actions = document.createElement('div');
      actions.className = 'bili-inbox-actions';
      const reply = document.createElement('button');
      reply.type = 'button';
      reply.className = 'bili-mini';
      reply.textContent = '代回';
      const ignore = document.createElement('button');
      ignore.type = 'button';
      ignore.className = 'bili-mini';
      ignore.textContent = '忽略';
      const form = document.createElement('div');
      form.className = 'bili-inbox-form';
      form.hidden = true;
      const input = document.createElement('textarea');
      input.rows = 2;
      input.placeholder = '写一句回复…';
      const send = document.createElement('button');
      send.type = 'button';
      send.className = 'bili-mini bili-mini-primary';
      send.textContent = '发送';
      send.addEventListener('click', async () => {
        send.disabled = true;
        const model = currentModel();
        const res = await api.replyInbox({ id: item.id, modelId: model.id, message: input.value });
        if (!res || res.ok !== true) {
          send.disabled = false;
          setError((res && res.message) || '没回出去。');
          return;
        }
        if (res.state) {
          snapshot = res.state;
          render();
        }
      });
      reply.addEventListener('click', () => { form.hidden = !form.hidden; });
      ignore.addEventListener('click', async () => {
        const res = await api.ignoreInbox({ id: item.id });
        if (res && res.state) {
          snapshot = res.state;
          render();
        }
      });
      form.appendChild(input);
      form.appendChild(send);
      actions.appendChild(reply);
      actions.appendChild(ignore);
      li.appendChild(actions);
      li.appendChild(form);
    }
    inboxEl.appendChild(li);
  }
}

function render() {
  if (!snapshot) return;
  renderTabs();
  renderNow();
  renderTaste();
  const model = currentModel();
  renderStats(model);
  renderRecent(model);
  renderSent(model);
  renderInbox();
  renderEvents(model);
  const account = snapshot.account || {};
  pluginNote.textContent = '只读模式 · 直连 B 站'
    + (account.loggedIn ? ' · 已登录' : ' · 未登录')
    + (snapshot.capabilities && snapshot.capabilities.read ? '' : ' · 当前不可用');
}

async function refresh() {
  try {
    snapshot = await api.getState();
    render();
  } catch (err) {
    setError('读不到状态：' + (err && err.message ? err.message : '未知错误'));
  }
}

watchBtn.addEventListener('click', async () => {
  if (busy) return;
  const model = currentModel();
  if (!model) return;
  busy = true;
  setError('');
  renderNow();
  renderTaste();
  try {
    const res = await api.watchOne({ modelId: model.id });
    if (!res || res.ok !== true) {
      setError((res && res.message) || '这次没看成。');
    }
    if (res && res.state) {
      snapshot = res.state;
      render();
    }
  } catch (err) {
    setError('这次没看成：' + (err && err.message ? err.message : '未知错误'));
  } finally {
    busy = false;
    renderNow();
  renderTaste();
  }
});

stopBtn.addEventListener('click', async () => {
  await api.stopWatch();
});

document.getElementById('refresh').addEventListener('click', refresh);
document.getElementById('pull-inbox').addEventListener('click', async () => {
  const model = currentModel();
  const res = await api.pullInbox({ modelId: model && model.id });
  if (!res || res.ok !== true) {
    setError((res && res.message) || '这次没拉成。');
    return;
  }
  if (res.state) {
    snapshot = res.state;
    render();
  }
});
document.getElementById('close').addEventListener('click', () => api.close());

api.onState((next) => {
  snapshot = next;
  render();
});

refresh();
