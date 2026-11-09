'use strict';

const $ = (id) => document.getElementById(id);

const slot = $('dsh-slot');
const settings = $('settings');
const settingsMsg = $('settings-msg');
const urlInput = $('dsh-url');
const autoStartEl = $('auto-start');
const placeholder = $('placeholder');
const phTitle = $('ph-title');
const phDesc = $('ph-desc');
const phBtn = $('ph-btn');
const onboardEl = $('onboard');
const apiKeyInput = $('api-key');
const onboardMsg = $('onboard-msg');
const btnOnboardSave = $('btn-onboard-save');
const btnOnboardLogin = $('btn-onboard-login');
const loginHintText = $('login-hint-text');
const btnCancelLogin = $('btn-cancel-login');
const onboardLogin = $('onboard-login');
const onboardDivider = $('onboard-divider');
const onboardField = $('onboard-field');
const onboardActions = $('onboard-actions');
const keyCleanup = $('key-cleanup');

const LOGIN_HINT_DEFAULT = '会打开浏览器完成授权，完成后自动回到这里';
let loggingIn = false;

let currentUrl = '';
let autoStart = true;

// -----------------------------------------------------------------------------
// 把显示器屏幕区域的矩形同步给主进程（WebContentsView 用它定位）
// -----------------------------------------------------------------------------
let raf = null;

function sendBounds() {
  if (!window.hallAPI) return;
  const r = slot.getBoundingClientRect();
  window.hallAPI.setDshBounds({
    x: r.left,
    y: r.top,
    width: r.width,
    height: r.height,
  });
}

function scheduleBounds() {
  if (raf) cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    raf = null;
    sendBounds();
  });
}

if (window.ResizeObserver) {
  new ResizeObserver(scheduleBounds).observe(slot);
}
window.addEventListener('resize', scheduleBounds);
window.addEventListener('load', () => {
  scheduleBounds();
  setTimeout(sendBounds, 120);
});

// -----------------------------------------------------------------------------
// 状态文案（文案库在 copy.js，按时段挑，避免每次打开都一样）
// -----------------------------------------------------------------------------
const reduceMotion = Boolean(
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

function pickCopy(next) {
  if (window.HALL_COPY && typeof window.HALL_COPY.pick === 'function') {
    return window.HALL_COPY.pick(next);
  }
  // copy.js 没加载时的兜底，保证界面不会空着
  return {
    pill: '工作中',
    title: '今晚也一起<br />写点东西吧。',
    text: '屏幕亮着，房间很安静。你写，我陪着。',
    bubbleName: '专注模式',
    bubble: '大厅已就位。右边是你的工作台，左边是我。',
  };
}

const VIDEO_SELECTORS = {
  work: '.work-video',
  eat: '.eat-video',
  sleep: '.sleep-video',
};
const videos = {};

for (const [key, selector] of Object.entries(VIDEO_SELECTORS)) {
  const el = document.querySelector(selector);
  if (el) videos[key] = el;
}

function releaseVideo(video) {
  if (!video) return;
  try {
    video.pause();
  } catch {
    /* 页面卸载时 pause 可能抛，忽略 */
  }
  if (video.getAttribute('src')) {
    video.removeAttribute('src');
    // load() 才会真正断开缓冲、释放解码器；只 removeAttribute 不会
    video.load();
  }
}

function playVideo(key) {
  const video = videos[key];
  if (!video) return;
  if (!video.getAttribute('src') && video.dataset.src) {
    video.src = video.dataset.src;
    video.load();
  }
  if (video.paused) {
    video.currentTime = 0;
    const started = video.play();
    if (started && typeof started.catch === 'function') started.catch(() => {});
  }
}

function syncSceneVideo(next) {
  const active = VIDEO_SELECTORS[next] ? next : 'work';
  for (const [key, video] of Object.entries(videos)) {
    if (key === active && !reduceMotion) playVideo(key);
    else releaseVideo(video);
  }
}

let renderedState = '';

function applyState(next) {
  syncSceneVideo(next);

  // 同状态重复推送（getState + onState）不重挑文案，避免刚打开就换句
  if (renderedState === next) return;
  renderedState = next;

  const c = pickCopy(next);
  document.body.dataset.state = next;

  $('state-pill').querySelector('b').textContent = c.pill;
  $('meta-state').textContent = c.pill;
  $('side-title').innerHTML = c.title;
  $('side-text').textContent = c.text;
  $('bubble-name').textContent = c.bubbleName;
  $('bubble-text').textContent = c.bubble;
}

if (window.hallAPI) {
  window.hallAPI.onState((payload) => {
    if (payload && payload.state) applyState(payload.state);
  });
  window.hallAPI.getState().then((s) => {
    if (s && s.state) applyState(s.state);
  }).catch(() => {});
}

// 侧栏内提示：答完了、连接失败、复制成功之类，都走这一条
let toastTimer = null;

function showToast(text, ms = 4200) {
  const el = $('hall-toast');
  const label = $('hall-toast-text');
  if (!el || !label) return;
  label.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, ms);
}

if (window.hallAPI) {
  window.hallAPI.onNotify((payload) => {
    if (payload && payload.text) showToast(payload.text, payload.ms || 4200);
  });
}

// -----------------------------------------------------------------------------
// DSH 状态
// -----------------------------------------------------------------------------
function applyDshStatus(payload) {
  const status = payload && payload.status ? payload.status : 'unconfigured';
  const message = (payload && payload.message) || '';
  const url = (payload && payload.url) || '';
  const starting = Boolean(payload && payload.starting);

  if (typeof (payload && payload.autoStart) === 'boolean') autoStart = payload.autoStart;
  if (url) currentUrl = url;
  document.body.dataset.dsh = status;

  if (status === 'ready') {
    placeholder.hidden = true;
    return;
  }

  placeholder.hidden = false;
  phBtn.hidden = false;

  if (status === 'loading') {
    phTitle.textContent = starting ? '正在启动 DSH…' : '正在连接 DSH…';
    phDesc.textContent = starting
      ? '用你自己的登录态拉起工作台，通常几秒'
      : (url || '等待地址');
    phBtn.hidden = true;
    return;
  }

  if (status === 'error') {
    phTitle.textContent = '连接失败';
    phDesc.textContent = (message || '检查地址后重试')
      + ' 打开设置里的「连接诊断」可以看到具体原因。';
    phBtn.textContent = '打开诊断';
    return;
  }

  if (autoStart) {
    phTitle.textContent = '工作台还没起来';
    phDesc.textContent = '点下面按钮检查自动启动，或手动填入 dsh web 地址';
  } else {
    phTitle.textContent = '连接你的 DSH';
    phDesc.textContent = '在终端运行 dsh web --no-open，把带 token 的地址粘贴进来';
  }
  phBtn.textContent = '打开设置';
}

if (window.hallAPI) {
  window.hallAPI.onDshStatus(applyDshStatus);
  window.hallAPI.getConfig().then((c) => {
    if (c) {
      currentUrl = c.dshUrl || '';
      if (typeof c.autoStart === 'boolean') autoStart = c.autoStart;
      applyDshStatus({ status: 'unconfigured', url: currentUrl, autoStart });
    }
  }).catch(() => {});
}

// -----------------------------------------------------------------------------
// 首次引导：账号登录 或 写入 API Key
// -----------------------------------------------------------------------------
function resetLoginUi() {
  loggingIn = false;
  btnOnboardLogin.disabled = false;
  btnOnboardLogin.textContent = '用 DeepSeek 账号登录';
  loginHintText.textContent = LOGIN_HINT_DEFAULT;
  btnCancelLogin.hidden = true;
}

const ONBOARD_TITLE = '先连上你的 DeepSeek';
const ONBOARD_DESC = '工作台需要一份能调用模型的凭证。登录账号，或直接填一个 API Key，任选其一。';
const ONBOARD_FOOT = '登录后可查看用量与余额；API Key 在 platform.deepseek.com 创建，形如 sk-...';
const CLEANUP_FOOT = 'Key 删除后如需恢复，可以在 platform.deepseek.com 重新生成。';

function setOnboardEyebrow(text) {
  const el = $('onboard-eyebrow');
  if (el) el.textContent = text;
}

function setOnboardCopy(title, desc, foot) {
  const titleEl = $('onboard-title');
  const descEl = $('onboard-desc');
  const footEl = $('onboard-foot');
  if (titleEl) titleEl.textContent = title;
  if (descEl) {
    descEl.textContent = desc;
    descEl.hidden = !desc;
  }
  if (footEl) footEl.textContent = foot;
}

function showOnboardPanels() {
  onboardLogin.hidden = false;
  onboardDivider.hidden = false;
  onboardField.hidden = false;
  onboardActions.hidden = false;
  keyCleanup.hidden = true;
  setOnboardEyebrow('FIRST RUN');
  setOnboardCopy(ONBOARD_TITLE, ONBOARD_DESC, ONBOARD_FOOT);
}

function showKeyCleanup() {
  onboardLogin.hidden = true;
  onboardDivider.hidden = true;
  onboardField.hidden = true;
  onboardActions.hidden = true;
  keyCleanup.hidden = false;
  setOnboardEyebrow('ACCOUNT READY');
  setOnboardCopy('账号已连接', '', CLEANUP_FOOT);
}

function showOnboard() {
  onboardEl.hidden = false;
  onboardMsg.textContent = '';
  onboardMsg.className = 'onboard-msg';
  apiKeyInput.value = '';
  showOnboardPanels();
  resetLoginUi();
  if (window.hallAPI) window.hallAPI.setDshVisible(false);
  setTimeout(() => apiKeyInput.focus(), 60);
}

function hideOnboard() {
  onboardEl.hidden = true;
  apiKeyInput.value = '';
  showOnboardPanels();
  resetLoginUi();
  if (window.hallAPI) window.hallAPI.setDshVisible(true);
}

async function startAccountLogin() {
  if (!window.hallAPI || loggingIn) return;

  loggingIn = true;
  btnOnboardLogin.disabled = true;
  btnOnboardLogin.textContent = '正在准备…';
  loginHintText.textContent = '正在向 DeepSeek 发起登录…';
  btnCancelLogin.hidden = false;
  onboardMsg.className = 'onboard-msg';
  onboardMsg.textContent = '';

  const res = await window.hallAPI.startLogin();
  loggingIn = false;

  if (res && res.ok) {
    onboardMsg.className = 'onboard-msg ok';
    onboardMsg.textContent = res.needsRestart
      ? '账号已登录。重启你自己的 dsh web 后生效。'
      : '账号已登录，工作台正在重启…';

    // 已登录时 grant 优先，之前填的 Key 不会再被调用，交给用户决定删不删
    if (res.hasApiKey) {
      showKeyCleanup();
      return;
    }

    setTimeout(hideOnboard, res.needsRestart ? 1800 : 900);
    return;
  }

  resetLoginUi();
  onboardMsg.className = 'onboard-msg';
  onboardMsg.textContent = (res && res.message) || '登录失败';
}

async function saveApiKey() {
  if (!window.hallAPI) return;
  const key = apiKeyInput.value.trim();
  if (!key) {
    onboardMsg.className = 'onboard-msg';
    onboardMsg.textContent = '请先填入 API Key';
    return;
  }

  btnOnboardSave.disabled = true;
  onboardMsg.className = 'onboard-msg';
  onboardMsg.textContent = '正在写入…';

  const res = await window.hallAPI.saveApiKey(key);
  btnOnboardSave.disabled = false;

  if (res && res.ok) {
    onboardMsg.className = 'onboard-msg ok';
    onboardMsg.textContent = res.needsRestart
      ? '已保存。重启你自己的 dsh web 后生效。'
      : '已保存，正在重启工作台…';
    setTimeout(hideOnboard, res.needsRestart ? 1800 : 800);
    return;
  }

  onboardMsg.className = 'onboard-msg';
  onboardMsg.textContent = (res && res.message) || '保存失败';
}

btnOnboardSave.addEventListener('click', saveApiKey);
btnOnboardLogin.addEventListener('click', startAccountLogin);
btnCancelLogin.addEventListener('click', () => {
  if (window.hallAPI) window.hallAPI.cancelLogin();
});

const btnKeepKey = $('btn-keep-key');
const btnRemoveKey = $('btn-remove-key');

if (btnKeepKey) btnKeepKey.addEventListener('click', hideOnboard);
if (btnRemoveKey) {
  btnRemoveKey.addEventListener('click', async () => {
    if (!window.hallAPI) return;
    const res = await window.hallAPI.removeApiKey();

    if (res && res.ok) {
      onboardMsg.className = 'onboard-msg ok';
      onboardMsg.textContent = res.removed ? '已删除，进入工作台…' : '没有找到需要删除的 Key';
      setTimeout(hideOnboard, res.removed ? 900 : 1400);
      return;
    }

    onboardMsg.className = 'onboard-msg';
    onboardMsg.textContent = (res && res.message) || '删除失败';
  });
}
$('btn-onboard-skip').addEventListener('click', hideOnboard);
apiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveApiKey();
});
$('btn-open-key').addEventListener('click', () => {
  settings.hidden = true;
  document.body.classList.remove('settings-open');
  showOnboard();
});

if (window.hallAPI) {
  window.hallAPI.onLoginStatus((status) => {
    if (!status) return;
    if (status.phase === 'waiting') {
      btnOnboardLogin.textContent = '等待授权…';
      loginHintText.textContent = '已打开浏览器，完成授权后这里会自动继续';
    } else if (status.phase === 'exchanging') {
      btnOnboardLogin.textContent = '正在写入…';
      loginHintText.textContent = '已授权，正在保存凭证…';
      btnCancelLogin.hidden = true;
    }
  });

  window.hallAPI.getOnboarding().then((o) => {
    if (o && o.needsOnboarding) showOnboard();
  }).catch(() => {});
}

// -----------------------------------------------------------------------------
// 设置面板（右侧抽屉）
// 宽屏：抽屉占右侧，DSH 视图同步缩窄，仍能边看对话边调设置。
// 窄屏：抽屉全宽，临时隐藏原生层，避免它浮在面板上面。
// -----------------------------------------------------------------------------
const narrowQuery = window.matchMedia ? window.matchMedia('(max-width: 1239px)') : null;

// 设置打开着的时候把窗口拖窄/拉宽：抽屉在「全屏」和「右侧」之间切换，
// 全屏时必须临时藏起 DSH 原生层，否则它会浮在抽屉上面。
if (narrowQuery && typeof narrowQuery.addEventListener === 'function') {
  narrowQuery.addEventListener('change', (event) => {
    if (settings.hidden) return;
    setDshVisible(!event.matches);
  });
}

function setDshVisible(visible) {
  if (window.hallAPI) window.hallAPI.setDshVisible(Boolean(visible));
}

function openSettings() {
  urlInput.value = currentUrl;
  autoStartEl.checked = autoStart;
  urlInput.disabled = autoStart;
  settingsMsg.textContent = '';
  settings.hidden = false;
  document.body.classList.add('settings-open');
  if (narrowQuery && narrowQuery.matches) setDshVisible(false);
  refreshPersona();
  refreshDiagnostics();
  setTimeout(() => urlInput.focus(), 30);
}

autoStartEl.addEventListener('change', () => {
  urlInput.disabled = autoStartEl.checked;
  if (!autoStartEl.checked) urlInput.focus();
});

function closeSettings() {
  if (settings.hidden) return;
  settings.hidden = true;
  document.body.classList.remove('settings-open');
  setDshVisible(true);
}

async function reconnectNow() {
  if (!window.hallAPI) return;
  applyDshStatus({ status: 'loading', starting: autoStart, autoStart });
  await window.hallAPI.reconnect();
  setTimeout(sendBounds, 60);
  refreshDiagnostics();
}

async function saveUrl() {
  if (!window.hallAPI) return;
  const wantAuto = autoStartEl.checked;
  const url = urlInput.value.trim();

  if (!wantAuto && !url) {
    settingsMsg.textContent = '关掉自动启动后，需要填写 dsh web 的地址';
    return;
  }

  const autoRes = await window.hallAPI.setAutoStart(wantAuto);
  if (autoRes && typeof autoRes.autoStart === 'boolean') autoStart = autoRes.autoStart;

  closeSettings();

  if (wantAuto) {
    applyDshStatus({ status: 'loading', starting: true, autoStart: true });
    await window.hallAPI.reconnect();
    setTimeout(sendBounds, 60);
    return;
  }

  const res = await window.hallAPI.setDshUrl(url);
  if (res && res.ok) {
    currentUrl = res.dshUrl || '';
    applyDshStatus({ status: 'loading', url: currentUrl, autoStart: false });
    setTimeout(sendBounds, 60);
  } else {
    settingsMsg.textContent = (res && res.message) || '保存失败';
    settings.hidden = false;
    document.body.classList.add('settings-open');
    if (narrowQuery && narrowQuery.matches) setDshVisible(false);
  }
}

$('btn-settings').addEventListener('click', openSettings);
$('btn-settings-close')?.addEventListener('click', closeSettings);
phBtn.addEventListener('click', openSettings);
$('btn-cancel').addEventListener('click', closeSettings);
$('btn-save').addEventListener('click', saveUrl);
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveUrl();
  if (e.key === 'Escape') closeSettings();
});
settings.addEventListener('click', (e) => {
  if (e.target === settings) closeSettings();
});

// -----------------------------------------------------------------------------
// 连接诊断
// -----------------------------------------------------------------------------
const diagState = $('diag-state');
const diagGrid = $('diag-grid');
const diagLog = $('diag-log');
const dshBinInput = $('dsh-bin');
let lastDiagnostics = null;

function diagRow(label, value, tone) {
  const cls = tone === 'bad' ? 'bad' : tone === 'good' ? 'good' : '';
  return '<div class="diag-row"><span>' + escapeHtml(label) + '</span><b class="' + cls + '">'
    + escapeHtml(value == null || value === '' ? '—' : String(value)) + '</b></div>';
}

function renderDiagnostics(data) {
  if (!data || data.ok === false) {
    if (diagState) {
      diagState.textContent = '读不到';
      diagState.classList.remove('on');
    }
    if (diagGrid) {
      diagGrid.innerHTML = diagRow('原因', (data && data.message) || '主进程没有返回诊断信息', 'bad');
    }
    return;
  }

  lastDiagnostics = data;
  if (diagState) {
    diagState.textContent = data.status === 'ready' ? '已连接' : (data.status || '—');
    diagState.classList.toggle('on', data.status === 'ready');
  }

  if (diagGrid) {
    diagGrid.innerHTML = [
      diagRow('dsh 路径', data.dshBin || '未找到', data.dshBinExists ? 'good' : 'bad'),
      diagRow('dsh 版本', data.dshVersion || '未知'),
      diagRow('服务状态', data.status === 'ready' ? '运行中' : (data.status || '—'),
        data.status === 'ready' ? 'good' : 'bad'),
      diagRow('端口', data.port || '—'),
      diagRow('自动启动', data.autoStart ? '开' : '关'),
      diagRow('重连计数', String(data.restartAttempt || 0)),
      diagRow('凭证文件', data.hasCredentials ? '已就绪' : '缺失',
        data.hasCredentials ? 'good' : 'bad'),
    ].join('');
  }

  if (dshBinInput && document.activeElement !== dshBinInput) {
    // 只回填用户手填的值；自动查找到的路径显示在上面的诊断行里
    dshBinInput.value = data.configuredDshBin || '';
  }
  if (diagLog) {
    diagLog.textContent = data.logTail && data.logTail.length
      ? data.logTail.join('\n')
      : '还没有日志。';
    diagLog.scrollTop = diagLog.scrollHeight;
  }
}

async function refreshDiagnostics() {
  if (!window.hallAPI || !window.hallAPI.diagnostics) return;
  try {
    renderDiagnostics(await window.hallAPI.diagnostics());
  } catch (err) {
    renderDiagnostics({ ok: false, message: err.message || '读取失败' });
  }
}

$('btn-diag-reconnect')?.addEventListener('click', () => reconnectNow());

$('btn-diag-restart')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.restartDsh) return;
  applyDshStatus({ status: 'loading', starting: autoStart, autoStart });
  await window.hallAPI.restartDsh();
  setTimeout(refreshDiagnostics, 700);
});

$('btn-diag-save-bin')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.setDshBin) return;
  const value = dshBinInput ? dshBinInput.value.trim() : '';
  const res = await window.hallAPI.setDshBin(value);
  if (res && res.ok === false) {
    if (diagState) {
      diagState.textContent = '路径不可用';
      diagState.classList.remove('on');
    }
    showToast((res && res.message) || '这个路径用不了');
    return;
  }
  showToast(value ? '已切换 dsh 路径，正在重启' : '已恢复自动查找');
  applyDshStatus({ status: 'loading', starting: autoStart, autoStart });
  setTimeout(refreshDiagnostics, 900);
});

$('btn-diag-copy')?.addEventListener('click', async () => {
  if (!lastDiagnostics) return;
  const text = lastDiagnostics.text || '';
  try {
    if (window.hallAPI && window.hallAPI.copyText) {
      await window.hallAPI.copyText(text);
    } else {
      await navigator.clipboard.writeText(text);
    }
    showToast('诊断信息已复制');
  } catch {
    showToast('复制失败，可以直接从下方日志里选');
  }
});

// -----------------------------------------------------------------------------
// 人格系统（第一阶段：注入 + 开关）
// -----------------------------------------------------------------------------
const personaEnabled = $('persona-enabled');
const personaState = $('persona-state');
const personaWorkspace = $('btn-persona-workspace');
const personaLevels = $('persona-levels');
const personaScope = $('persona-scope');
const personaNote = $('persona-note');
const personaMsg = $('persona-msg');
const personaConfirm = $('persona-confirm');
const wsList = $('ws-list');
const personaWsHint = $('persona-ws-hint');

const memoryEnabled = $('memory-enabled');
const memoryList = $('memory-list');
const packConfirm = $('pack-confirm');
const packConfirmText = $('pack-confirm-text');

const PERSONA_NOTICE_KEY = 'pet-persona-notice-v1';
let pendingPackPath = null;
let personaInfo = null;
let workspaceInfo = null;
let personaBusy = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderMemory(info) {
  if (!memoryEnabled || !memoryList || !info || info.ok === false) return;

  const on = Boolean(info.memory);
  memoryEnabled.checked = on;
  memoryEnabled.disabled = !(personaInfo && personaInfo.level !== 'off');

  if (!on || !(personaInfo && personaInfo.level !== 'off')) {
    memoryList.hidden = true;
    return;
  }

  memoryList.hidden = false;
  if (!info.count) {
    memoryList.innerHTML = '<span class="memory-empty">还没有记下什么。</span>';
    return;
  }

  const items = info.entries.map((e) => (
    '<div class="memory-item">'
    + '<span class="memory-text" title="' + escapeHtml(e.at + ' · ' + e.kind) + '">'
    + escapeHtml(e.at + ' · ' + e.kind + ' · ' + e.text) + '</span>'
    + '<button type="button" class="memory-del" data-id="' + escapeHtml(e.id)
    + '" title="忘掉这条">×</button>'
    + '</div>'
  )).join('');

  memoryList.innerHTML = '<span class="memory-head">共 ' + info.count
    + ' 条 · 点 × 忘掉单条</span>' + items;
}

function shortPath(p) {
  if (!p) return '—';
  const parts = String(p).split('/').filter(Boolean);
  if (parts.length <= 2) return p;
  return '…/' + parts.slice(-2).join('/');
}

// 工作区列表：DSH 里注册了几个文件夹，人格现在落在哪一个
function renderWorkspaceList() {
  if (!wsList) return;
  const list = (workspaceInfo && workspaceInfo.list) || [];

  if (personaWsHint) {
    const other = list.filter((w) => !w.current).length;
    if (!list.length) personaWsHint.textContent = '';
    else if (other > 0) personaWsHint.textContent = '还有 ' + other + ' 个工作区';
    else personaWsHint.textContent = 'DSH 里只有这一个';
  }

  const cur = list.find((w) => w.current);
  if (cur && personaWorkspace) {
    personaWorkspace.textContent = cur.title;
    personaWorkspace.title = cur.path;
  }

  if (wsList.hidden) return;

  const rows = list.map((w) => {
    const tags = [];
    if (w.persona && w.persona !== 'off') {
      tags.push('<span class="ws-tag on">' + (w.present ? '人格' : '待写入') + '</span>');
    }
    if (w.memoryCount) tags.push('<span class="ws-tag on">' + w.memoryCount + ' 条</span>');

    const cls = ['ws-item'];
    if (w.current) cls.push('current');
    if (!w.exists) cls.push('missing');

    return '<li class="' + cls.join(' ') + '" data-path="' + escapeHtml(w.path) + '"'
      + ' title="' + escapeHtml(w.path) + '">'
      + '<span class="ws-name">' + escapeHtml(w.title) + '</span>'
      + tags.join('')
      + '</li>';
  }).join('');

  wsList.innerHTML = rows
    + '<li class="ws-item ws-more" data-more="1"><span class="ws-name">选择其他文件夹…</span></li>';
}

async function refreshWorkspaces() {
  if (!window.hallAPI || !window.hallAPI.workspaces) return;
  try {
    const res = await window.hallAPI.workspaces();
    if (!res || !res.ok) return;
    workspaceInfo = res;
    renderWorkspaceList();
  } catch {
    // 列表只是增强信息，读不到不影响人格本身
  }
}

function renderPersona(info) {
  if (!personaState || !personaEnabled) return;
  if (!info || info.ok === false) {
    personaState.textContent = '读不到';
    personaState.classList.remove('on');
    if (info && info.message) personaMsg.textContent = info.message;
    return;
  }

  personaInfo = info;
  const on = info.level !== 'off';

  personaEnabled.checked = on;
  personaState.textContent = on ? (info.present ? '已开启' : '待写入') : '未启用';
  personaState.classList.toggle('on', on);

  const curWs = workspaceInfo && workspaceInfo.list
    ? workspaceInfo.list.find((w) => w.current)
    : null;
  personaWorkspace.textContent = curWs ? curWs.title : shortPath(info.workspace);
  personaWorkspace.title = info.workspace;

  personaLevels.hidden = !on;
  personaScope.hidden = !on;

  for (const b of personaLevels.querySelectorAll('button[data-level]')) {
    b.classList.toggle('active', b.dataset.level === info.level);
  }
  for (const b of personaScope.querySelectorAll('button[data-scope]')) {
    b.classList.toggle('active', b.dataset.scope === info.scope);
  }

  if (on && info.present) {
    personaNote.innerHTML = '已写入 <code>' + info.fileName + '</code> 第 '
      + info.startLine + '–' + info.endLine + ' 行 · ' + info.bytes + ' 字节';
  } else if (on) {
    personaNote.textContent = '已开启，但还没检测到托管块，重开一次设置试试。';
  } else {
    personaNote.innerHTML = '写进这个文件夹的 <code>AGENTS.md</code>，Cursor、Claude Code 等工具也会读到。关掉就会移除。';
  }

  if (memoryEnabled) memoryEnabled.disabled = !on;
}

async function refreshPersona() {
  if (!window.hallAPI || !window.hallAPI.personaStatus) return;
  try {
    await refreshWorkspaces();
    renderPersona(await window.hallAPI.personaStatus());
    // 打开设置时顺带回写一次记忆，这样模型刚写的条目能立刻看到
    const synced = window.hallAPI.memorySync ? await window.hallAPI.memorySync() : null;
    if (synced && synced.memory) renderMemory(synced.memory);
    else if (window.hallAPI.memoryStatus) renderMemory(await window.hallAPI.memoryStatus());
  } catch (err) {
    personaMsg.textContent = err.message || '读取失败';
  }
}

function personaSucceeded(text) {
  personaMsg.textContent = text || '';
  personaMsg.classList.toggle('ok', Boolean(text));
}

async function setPersona(level, scope) {
  if (!window.hallAPI || personaBusy) return;
  personaBusy = true;
  personaMsg.textContent = '';
  personaMsg.classList.remove('ok');

  try {
    const res = level === 'off'
      ? await window.hallAPI.personaDisable()
      : await window.hallAPI.personaApply({ level, scope });

    if (res && res.ok === false) {
      personaMsg.textContent = res.message || '操作失败';
      await refreshPersona();
      return;
    }

    if (res && res.status) renderPersona({ ok: true, ...res.status });
    else await refreshPersona();

    if (level === 'off') personaSucceeded('已移除人格，文件里不留痕迹');
    else personaSucceeded('');
  } catch (err) {
    personaMsg.textContent = err.message || '操作失败';
  } finally {
    personaBusy = false;
  }
}

personaEnabled?.addEventListener('change', () => {
  if (!personaEnabled.checked) {
    personaConfirm.hidden = true;
    setPersona('off');
    return;
  }

  const acknowledged = localStorage.getItem(PERSONA_NOTICE_KEY) === '1';
  if (!acknowledged) {
    personaEnabled.checked = false;
    personaConfirm.hidden = false;
    return;
  }

  setPersona((personaInfo && personaInfo.lastLevel) || 'tone');
});

$('btn-persona-ok')?.addEventListener('click', () => {
  localStorage.setItem(PERSONA_NOTICE_KEY, '1');
  personaConfirm.hidden = true;
  personaEnabled.checked = true;
  setPersona((personaInfo && personaInfo.lastLevel) || 'tone');
});

$('btn-persona-cancel')?.addEventListener('click', () => {
  personaConfirm.hidden = true;
  personaEnabled.checked = false;
});

personaLevels?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-level]');
  if (!btn || personaBusy) return;
  const scope = personaInfo ? personaInfo.scope : 'team';
  if (personaInfo && personaInfo.level === btn.dataset.level) return;
  setPersona(btn.dataset.level, scope);
});

personaScope?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-scope]');
  if (!btn || personaBusy) return;
  const level = personaInfo ? personaInfo.level : 'tone';
  if (personaInfo && personaInfo.scope === btn.dataset.scope) return;
  setPersona(level, btn.dataset.scope);
});

function applyWorkspaceResult(res, note) {
  renderPersona(res);
  if (res.memory) renderMemory(res.memory);
  refreshWorkspaces();
  personaSucceeded(note);
}

personaWorkspace?.addEventListener('click', async () => {
  if (!wsList) return;
  if (!wsList.hidden) {
    wsList.hidden = true;
    return;
  }
  wsList.hidden = false;
  await refreshWorkspaces();
});

wsList?.addEventListener('click', async (e) => {
  const more = e.target.closest('[data-more]');
  if (more) {
    if (!window.hallAPI || !window.hallAPI.chooseWorkspace) return;
    try {
      const res = await window.hallAPI.chooseWorkspace();
      if (!res || !res.ok) return;
      wsList.hidden = true;
      applyWorkspaceResult(res, '已切换工作区 · 原来那个文件夹的人格还留在原处');
    } catch (err) {
      personaMsg.textContent = err.message || '切换失败';
    }
    return;
  }

  const item = e.target.closest('.ws-item');
  if (!item || item.classList.contains('current') || item.classList.contains('missing')) return;

  const target = item.dataset.path;
  if (!target || !window.hallAPI || !window.hallAPI.useWorkspace) return;

  const name = (item.querySelector('.ws-name') || {}).textContent || '这个工作区';
  try {
    const res = await window.hallAPI.useWorkspace(target);
    if (!res || !res.ok) {
      personaMsg.textContent = (res && res.message) || '切换失败';
      return;
    }
    wsList.hidden = true;
    applyWorkspaceResult(res, res.level === 'off'
      ? '已切到 ' + name + ' · 这里还没开人格'
      : '已切到 ' + name);
  } catch (err) {
    personaMsg.textContent = err.message || '切换失败';
  }
});

document.addEventListener('click', (e) => {
  if (!wsList || wsList.hidden) return;
  if (e.target.closest('#ws-list') || e.target.closest('#btn-persona-workspace')) return;
  wsList.hidden = true;
});

memoryEnabled?.addEventListener('change', async () => {
  if (!window.hallAPI || !window.hallAPI.memorySet) return;
  const want = memoryEnabled.checked;
  try {
    const res = await window.hallAPI.memorySet(want);
    if (res && res.ok === false) {
      memoryEnabled.checked = !want;
      personaMsg.textContent = res.message || '操作失败';
      return;
    }
    if (res.status) renderPersona({ ok: true, ...res.status });
    renderMemory(res.memory);
    personaSucceeded(want ? '已开启记忆' : '已停止记录，已有条目保留');
  } catch (err) {
    memoryEnabled.checked = !want;
    personaMsg.textContent = err.message || '操作失败';
  }
});

memoryList?.addEventListener('click', async (e) => {
  const btn = e.target.closest('.memory-del');
  if (!btn) return;
  e.preventDefault();
  if (!window.hallAPI || !window.hallAPI.memoryRemove) return;
  const id = btn.dataset.id;
  btn.disabled = true;
  try {
    const res = await window.hallAPI.memoryRemove(id);
    if (!res || res.ok === false) {
      btn.disabled = false;
      personaMsg.textContent = (res && res.message) || '删除失败';
      return;
    }
    renderMemory(res.memory);
    personaSucceeded('已忘掉这一条');
  } catch (err) {
    btn.disabled = false;
    personaMsg.textContent = err.message || '删除失败';
  }
});

$('btn-pack-export')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.exportPack) return;
  try {
    const res = await window.hallAPI.exportPack();
    if (!res || !res.ok) {
      if (res && res.message) personaMsg.textContent = res.message;
      return;
    }
    personaSucceeded('已导出到 ' + res.path);
  } catch (err) {
    personaMsg.textContent = err.message || '导出失败';
  }
});

// -----------------------------------------------------------------------------
// 使用说明弹窗
// 内容来自 docs/ 里的 Markdown，每次打开都重新读，改完文档不用重开应用。
// -----------------------------------------------------------------------------
const guideModal = $('guide-modal');
const guideBody = $('guide-body');
let guideBusy = false;

async function openGuide() {
  if (!guideModal || !guideBody || guideBusy) return;
  if (!window.hallAPI || !window.hallAPI.guide) return;

  guideModal.hidden = false;
  guideBody.scrollTop = 0;
  if (!guideBody.childElementCount) {
    guideBody.innerHTML = '<p class="guide-loading">正在读取说明…</p>';
  }

  guideBusy = true;
  try {
    const res = await window.hallAPI.guide();
    if (!res || !res.ok) throw new Error((res && res.message) || '打不开使用说明');
    guideBody.innerHTML = res.html;
    guideBody.scrollTop = 0;
    // 焦点给正文，翻页键/方向键可以直接滚
    guideBody.focus({ preventScroll: true });
  } catch (err) {
    guideBody.innerHTML = '';
    const tip = document.createElement('p');
    tip.className = 'guide-error';
    tip.textContent = err.message || '打不开使用说明';
    guideBody.appendChild(tip);
  } finally {
    guideBusy = false;
  }
}

function closeGuide() {
  if (!guideModal || guideModal.hidden) return;
  guideModal.hidden = true;
  if (guideBody) guideBody.innerHTML = '';
  $('btn-open-guide')?.focus({ preventScroll: true });
}

$('btn-open-guide')?.addEventListener('click', openGuide);
$('btn-guide-close')?.addEventListener('click', closeGuide);
guideModal?.addEventListener('click', (e) => {
  if (e.target === guideModal) closeGuide();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && guideModal && !guideModal.hidden) {
    // 说明弹窗通常叠在设置抽屉上：这一下只关最上层，不要连抽屉一起关
    e.stopImmediatePropagation();
    closeGuide();
  }
});

$('btn-pack-import')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.pickPack) return;
  try {
    const res = await window.hallAPI.pickPack();
    if (!res || !res.ok) {
      if (res && res.message) personaMsg.textContent = res.message;
      return;
    }
    pendingPackPath = res.path;
    const s = res.summary;
    packConfirmText.textContent = '「' + s.name + '」· 人格 '
      + (s.hasPersona ? '有' : '无') + ' · 记忆 ' + s.memoryCount
      + ' 条。会写进当前工作区的 .pet/，不改变开关状态。';
    packConfirm.hidden = false;
  } catch (err) {
    personaMsg.textContent = err.message || '读取失败';
  }
});

$('btn-pack-cancel')?.addEventListener('click', () => {
  packConfirm.hidden = true;
  pendingPackPath = null;
});

$('btn-pack-ok')?.addEventListener('click', async () => {
  if (!pendingPackPath || !window.hallAPI || !window.hallAPI.applyPack) return;
  const target = pendingPackPath;
  packConfirm.hidden = true;
  pendingPackPath = null;
  try {
    const res = await window.hallAPI.applyPack({ path: target });
    if (!res || res.ok === false) {
      personaMsg.textContent = (res && res.message) || '导入失败';
      return;
    }
    if (res.status) renderPersona({ ok: true, ...res.status });
    if (res.memory) renderMemory(res.memory);
    personaSucceeded('已导入 · 新增记忆 ' + res.memoryAdded + ' 条');
  } catch (err) {
    personaMsg.textContent = err.message || '导入失败';
  }
});

// -----------------------------------------------------------------------------
// 快捷键：设置 / 重连 / 逐层关闭
// -----------------------------------------------------------------------------
document.addEventListener('keydown', (e) => {
  const meta = e.metaKey || e.ctrlKey;

  if (meta && (e.key === ',' || e.code === 'Comma')) {
    e.preventDefault();
    openSettings();
    return;
  }

  if (meta && !e.shiftKey && (e.key === 'r' || e.key === 'R')) {
    // Electron 默认 Cmd+R 会刷新整个大厅，这里改成重连 DSH
    e.preventDefault();
    reconnectNow();
    return;
  }

  if (e.key !== 'Escape') return;
  if (guideModal && !guideModal.hidden) return;   // 上一条监听已经处理
  if (!onboardEl.hidden) return;                  // 首次引导必须走按钮
  if (!settings.hidden) {
    e.preventDefault();
    closeSettings();
  }
});

// -----------------------------------------------------------------------------
// 窗口操作
// -----------------------------------------------------------------------------
$('btn-close').addEventListener('click', () => window.hallAPI && window.hallAPI.close());
$('btn-back').addEventListener('click', () => window.hallAPI && window.hallAPI.close());

// -----------------------------------------------------------------------------
// 时钟
// -----------------------------------------------------------------------------
function tick() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const text = hh + ':' + mm;
  $('clock').textContent = text;
  $('meta-time').textContent = text;
}
tick();
setInterval(tick, 30 * 1000);
