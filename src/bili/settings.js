'use strict';

const api = window.biliSettings;

let snapshot = null;
let saved = false;

const nameInputs = new Map();

const els = {
  enabled: document.getElementById('enabled'),
  enabledState: document.getElementById('enabled-state'),
  winStart: document.getElementById('win-start'),
  winEnd: document.getElementById('win-end'),
  winWakes: document.getElementById('win-wakes'),
  skipChance: document.getElementById('skip-chance'),
  minGap: document.getElementById('min-gap'),
  sessionMinutes: document.getElementById('session-minutes'),
  writeModeAuto: document.getElementById('write-mode-auto'),
  writeModeAsk: document.getElementById('write-mode-ask'),
  autoComment: document.getElementById('auto-comment'),
  autoDynamic: document.getElementById('auto-dynamic'),
  shareEnabled: document.getElementById('share-enabled'),
  writeGap: document.getElementById('write-gap'),
  duplicateHours: document.getElementById('duplicate-hours'),
  ownerTitle: document.getElementById('owner-title'),
  selfClaim: document.getElementById('self-claim'),
  videos: document.getElementById('daily-videos'),
  comments: document.getElementById('daily-comments'),
  dynamics: document.getElementById('daily-dynamics'),
  nameList: document.getElementById('name-list'),
  status: document.getElementById('status'),
  accountState: document.getElementById('account-state'),
  accountNote: document.getElementById('account-note'),
  accountLogin: document.getElementById('account-login'),
  accountLogout: document.getElementById('account-logout'),
};

function fill() {
  const settings = snapshot && snapshot.settings;
  if (!settings) return;
  els.enabled.checked = Boolean(settings.enabled);
  els.enabledState.textContent = settings.enabled ? '已开启' : '未开启';
  els.enabledState.dataset.on = settings.enabled ? '1' : '0';
  const win = (settings.windows && settings.windows[0]) || {};
  els.winStart.value = win.start || '20:00';
  els.winEnd.value = win.end || '24:00';
  els.winWakes.value = String(win.wakes || 1);
  els.skipChance.value = String(Math.round((Number(settings.skipChance) || 0) * 100));
  els.minGap.value = String(settings.minGapMin == null ? 10 : settings.minGapMin);
  els.sessionMinutes.value = String(settings.sessionMinutes == null ? 30 : settings.sessionMinutes);
  const auto = settings.autoWrite || {};
  const mode = auto.mode === 'ask' ? 'ask' : 'auto';
  els.writeModeAuto.checked = mode === 'auto';
  els.writeModeAsk.checked = mode === 'ask';
  els.autoComment.checked = auto.comment !== false;
  els.autoDynamic.checked = auto.dynamic !== false;
  els.shareEnabled.checked = settings.shareEnabled !== false;
  els.writeGap.value = String(settings.writeGapMinutes == null ? 30 : settings.writeGapMinutes);
  els.duplicateHours.value = String(settings.duplicateHours == null ? 24 : settings.duplicateHours);
  els.ownerTitle.value = settings.ownerTitle || '';
  els.selfClaim.value = settings.selfClaim || '我';
  const daily = settings.daily || {};
  els.videos.value = String(daily.videos == null ? 5 : daily.videos);
  els.comments.value = String(daily.comments == null ? 3 : daily.comments);
  els.dynamics.value = String(daily.dynamics == null ? 1 : daily.dynamics);
  renderNames(settings);
  fillAccount();
}

function renderNames(settings) {
  const chars = settings.characters || {};
  const rows = (snapshot && snapshot.models && snapshot.models.length)
    ? snapshot.models
    : [{ id: 'ds', name: '大肥鱼' }, { id: 'kimi', name: 'Kimi' }, { id: 'glm', name: '嘎拉嘛' }];
  els.nameList.textContent = '';
  nameInputs.clear();
  for (const row of rows) {
    const label = document.createElement('label');
    label.className = 'field';
    const title = document.createElement('span');
    title.textContent = row.name || row.id;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 24;
    input.autocomplete = 'off';
    input.value = (chars[row.id] && chars[row.id].name) || '';
    input.placeholder = '未填';
    input.dataset.modelId = row.id;
    label.append(title, input);
    els.nameList.appendChild(label);
    nameInputs.set(row.id, input);
  }
}

function fillAccount() {
  const account = snapshot && snapshot.account;
  const loggedIn = Boolean(account && account.loggedIn);
  const user = loggedIn && account.account ? account.account : null;
  if (els.accountState) {
    els.accountState.textContent = loggedIn ? '已登录' : '未登录';
    els.accountState.dataset.on = loggedIn ? '1' : '0';
  }
  if (els.accountNote) {
    els.accountNote.textContent = user && user.name
      ? `当前账号：${user.name}${user.mid ? '（UID ' + user.mid + '）' : ''}。凭据只由主进程加密保管。`
      : '还没登录。登录会打开 B 站官方页面，登录完成自动关窗。';
  }
  if (els.accountLogin) els.accountLogin.hidden = loggedIn;
  if (els.accountLogout) els.accountLogout.hidden = !loggedIn;
}

async function refresh() {
  try {
    snapshot = await api.getState();
    if (snapshot && snapshot.ok === false) throw new Error(snapshot.error || '读取失败');
    fill();
  } catch (err) {
    setStatus('读不到设置：' + (err && err.message ? err.message : '未知错误'), true);
  }
}

function setStatus(text, isError) {
  els.status.textContent = text || '';
  els.status.dataset.error = isError ? '1' : '0';
}

async function save() {
  const chars = (snapshot && snapshot.settings && snapshot.settings.characters) || {};
  const patch = {
    enabled: els.enabled.checked,
    windows: [{
      start: els.winStart.value.trim(),
      end: els.winEnd.value.trim(),
      wakes: Number(els.winWakes.value) || 1,
    }],
    skipChance: Math.max(0, Math.min(100, Number(els.skipChance.value) || 0)) / 100,
    minGapMin: Number(els.minGap.value) || 0,
    sessionMinutes: Number(els.sessionMinutes.value) || 30,
    autoWrite: {
      mode: els.writeModeAsk.checked ? 'ask' : 'auto',
      comment: els.autoComment.checked,
      dynamic: els.autoDynamic.checked,
    },
    shareEnabled: els.shareEnabled.checked,
    writeGapMinutes: Number(els.writeGap.value) || 0,
    duplicateHours: Number(els.duplicateHours.value) || 0,
    ownerTitle: els.ownerTitle.value.trim(),
    selfClaim: els.selfClaim.value.trim() || '我',
    daily: {
      videos: Number(els.videos.value) || 0,
      comments: Number(els.comments.value) || 0,
      dynamics: Number(els.dynamics.value) || 0,
    },
    characters: (() => {
      const out = { ...chars };
      for (const [id, input] of nameInputs) out[id] = { ...(out[id] || {}), name: input.value.trim() };
      return out;
    })(),
  };
  setStatus('保存中…');
  try {
    const res = await api.saveSettings(patch);
    if (!res || res.ok === false) throw new Error((res && res.error) || '未知原因');
    saved = true;
    await refresh();
    setStatus('已保存');
  } catch (err) {
    setStatus('保存失败：' + (err && err.message ? err.message : '未知错误'), true);
  }
}

document.getElementById('save').addEventListener('click', save);
document.getElementById('close').addEventListener('click', () => api.close());
document.getElementById('open-panel').addEventListener('click', () => api.openPanel());
els.accountLogin.addEventListener('click', async () => {
  const res = await api.login();
  if (res && res.ok === false) setStatus('打不开登录窗口：' + res.error, true);
});
els.accountLogout.addEventListener('click', async () => {
  const res = await api.logout();
  if (res && res.ok === false) setStatus('退出失败：' + res.error, true);
  else setStatus('已退出登录');
});
els.enabled.addEventListener('change', () => {
  els.enabledState.textContent = els.enabled.checked ? '已开启' : '未开启';
  els.enabledState.dataset.on = els.enabled.checked ? '1' : '0';
});
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    save();
  }
});

api.onState((next) => {
  snapshot = next;
  fill();
  if (!saved) setStatus('设置已更新');
});
refresh();
