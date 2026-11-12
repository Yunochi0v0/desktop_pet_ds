'use strict';

const $ = (id) => document.getElementById(id);

// -----------------------------------------------------------------------------
// 快捷键文案：macOS 用 ⌘ ⌥ ⌃ ⇧，Windows / Linux 用 Ctrl / Alt / Shift
//
// 规则本身在 src/shared/platform-keys.js（两个渲染进程和单测共用一份），
// 这里只把"当前平台"固定下来，调用点保持 toPlatformKeys(...)。
// -----------------------------------------------------------------------------
const PLATFORM = (window.hallAPI && window.hallAPI.platform) || '';
const IS_MAC = PLATFORM ? PLATFORM === 'darwin' : /mac/i.test(navigator.platform);
const PlatformKeys = window.PlatformKeys || {
  toPlatformKeys: (text) => String(text),
  localizeShortcuts: () => {},
};
const toPlatformKeys = (text) => PlatformKeys.toPlatformKeys(text, IS_MAC);
const localizeShortcuts = (root) => PlatformKeys.localizeShortcuts(root, IS_MAC);

const slot = $('dsh-slot');
const settings = $('settings');
const settingsMsg = $('settings-msg');
const urlInput = $('dsh-url');
const autoStartEl = $('auto-start');
const placeholder = $('placeholder');
const phTitle = $('ph-title');
const phDesc = $('ph-desc');
const phBtn = $('ph-btn');
const phBtn2 = $('ph-btn-2');

// 后端名字由主进程下发（见 hall/backend-meta.js），这里不硬编码
let backendMeta = { name: 'DSH', fullName: 'DeepSeek Harness' };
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

// 顶栏按钮在窗口里的位置，主进程据此把弹窗贴到按钮下面
function anchorRect(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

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
// 主进程在视图创建 / 窗口重新显示时主动来要，避免原生视图停在 0×0
if (window.hallAPI && window.hallAPI.onRequestBounds) {
  window.hallAPI.onRequestBounds(scheduleBounds);
}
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

function pickCopy(next, options) {
  if (window.HALL_COPY && typeof window.HALL_COPY.pick === 'function') {
    return window.HALL_COPY.pick(next, options || {});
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
let currentState = 'work';
let workEnteredAt = 0;
let copyForState = '';
let copyCustom = null;

function renderCopy(force = false) {
  if (!force && copyForState === currentState) return;
  copyForState = currentState;

  const workMinutes = currentState === 'work' && workEnteredAt
    ? (Date.now() - workEnteredAt) / 60000
    : 0;
  const c = pickCopy(currentState, {
    now: new Date(),
    custom: copyCustom,
    workMinutes,
  });

  $('state-pill').querySelector('b').textContent = c.pill;
  $('meta-state').textContent = c.pill;
  $('side-title').innerHTML = c.title;
  $('side-text').textContent = c.text;
  $('bubble-name').textContent = c.bubbleName;
  $('bubble-text').textContent = c.bubble;
}

function applyState(next) {
  syncSceneVideo(next);

  if (renderedState !== next) {
    if (next === 'work') workEnteredAt = Date.now();
    renderedState = next;
    currentState = next;
    document.body.dataset.state = next;
  }

  // 同状态重复推送（getState + onState）不重挑文案，避免刚打开就换句
  renderCopy(false);
  // 环境音随场景联动：sleep 淡出、eat 压低、work 正常
  if (window.petSoundOnState) window.petSoundOnState(next);
}

// 用户自己的台词：<workspace>/.pet/quotes.json
async function loadQuotes() {
  if (!window.hallAPI || !window.hallAPI.quotes) return;
  try {
    const res = await window.hallAPI.quotes();
    if (res && res.ok && res.quotes) {
      copyCustom = res.quotes;
      renderCopy(true);
    }
  } catch {
    /* 自定义台词只是锦上添花，读失败就用内置的 */
  }
}
loadQuotes();

// 同一状态停太久时换一句，但 30 分钟内不打扰
setInterval(() => renderCopy(true), 30 * 60 * 1000);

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
    if (!payload || !payload.text) return;
    showToast(payload.text, payload.ms || 4200);
    if (payload.focus) {
      const el = $('hall-toast');
      if (el) {
        el.onclick = () => {
          el.hidden = true;
          if (window.hallAPI.focusWindow) window.hallAPI.focusWindow();
        };
      }
    }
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
  phBtn.dataset.mode = 'settings';
  phBtn2.hidden = true;

  if (status === 'loading') {
    phTitle.textContent = starting ? '正在启动 DSH…' : '正在连接 DSH…';
    phDesc.textContent = starting
      ? '用你自己的登录态拉起工作台，通常几秒'
      : (url || '等待地址');
    phBtn.hidden = true;
    return;
  }

  // 本机没装后端、也从没配过地址：第一次打开的人看到的是这条路，
  // 所以不给「连接失败」，直接告诉他要装什么、不装会失去什么。
  if (status === 'missing') {
    phTitle.textContent = '这半边需要一个会话工具';
    phDesc.textContent = backendMeta.name
      + ' 是 DeepSeek 官方的桌面端，装上之后右边才会亮。'
      + '不装也能用：左边的时间、专注和陪伴统计照常工作。';
    phBtn.textContent = '下载 ' + backendMeta.name;
    phBtn.dataset.mode = 'download';
    phBtn2.hidden = false;
    phBtn2.disabled = false;
    phBtn2.textContent = '我已安装，重试';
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
    if (!c) return;
    currentUrl = c.dshUrl || '';
    if (typeof c.autoStart === 'boolean') autoStart = c.autoStart;
    if (c.backend && c.backend.name) backendMeta = c.backend;
    applyDshStatus({ status: 'unconfigured', url: currentUrl, autoStart });

    applyTheme(c.theme || 'night', { silent: true });
    applySoundConfig(c.sound || {});
    applyDndConfig(c.dnd || {});
    if (c.focus) renderFocus(c.focus);
    noticesUnread = Number(c.unreadNotices) || 0;
    renderNoticeDot();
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
  setOnboardEyebrow('首次使用');
  setOnboardCopy(ONBOARD_TITLE, ONBOARD_DESC, ONBOARD_FOOT);
}

function showKeyCleanup() {
  onboardLogin.hidden = true;
  onboardDivider.hidden = true;
  onboardField.hidden = true;
  onboardActions.hidden = true;
  keyCleanup.hidden = false;
  setOnboardEyebrow('账号就绪');
  setOnboardCopy('账号已连接', '', CLEANUP_FOOT);
}

// 遮罩能叠着开（设置 → 指南、设置 → 使用说明），所以用计数：
// 只有最后一个遮罩关掉时才把 DSH 放回来，否则关掉上层会把下层一起露穿。
let dshSuppressCount = 0;

// 招式库是独立窗口（系统层级），会盖在设置/使用指南这些页内遮罩上面。
// 状态提前声明，让下面的 openSettings/openGuide 能在定义处直接关掉它。
let playsOpen = false;

function suppressDsh() {
  dshSuppressCount += 1;
  if (dshSuppressCount === 1) setDshVisible(false);
}

function restoreDsh() {
  if (dshSuppressCount <= 0) return;
  dshSuppressCount -= 1;
  if (dshSuppressCount === 0) setDshVisible(true);
}

let onboardDshSuppressed = false;

function showOnboard() {
  onboardEl.hidden = false;
  onboardMsg.textContent = '';
  onboardMsg.className = 'onboard-msg';
  apiKeyInput.value = '';
  showOnboardPanels();
  resetLoginUi();
  if (!onboardDshSuppressed) {
    onboardDshSuppressed = true;
    suppressDsh();
  }
  setTimeout(() => apiKeyInput.focus(), 60);
}

function hideOnboard() {
  onboardEl.hidden = true;
  apiKeyInput.value = '';
  showOnboardPanels();
  resetLoginUi();
  if (onboardDshSuppressed) {
    onboardDshSuppressed = false;
    restoreDsh();
  }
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
  // 走 closeSettings 而不是直接 hidden：要把它那一层 DSH 抑制一起还回去，
  // 顺手清掉 body 上的 settings-open。
  closeSettings();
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
// 陪伴统计：侧栏 TODAY + 本周柱状图
// -----------------------------------------------------------------------------
function shortDuration(ms) {
  const min = Math.floor((Number(ms) || 0) / 60000);
  if (min < 1) return '—';
  if (min < 60) return min + 'm';
  return Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0');
}

function longDuration(ms) {
  const min = Math.floor((Number(ms) || 0) / 60000);
  if (min < 1) return '不到 1 分钟';
  if (min < 60) return min + ' 分钟';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? h + ' 小时 ' + m + ' 分' : h + ' 小时';
}

function renderStats(data) {
  const todayEl = $('meta-today');
  if (todayEl) {
    todayEl.textContent = shortDuration(data.today.activeMs);
    todayEl.title = '今日陪伴 ' + longDuration(data.today.activeMs)
      + ' · 对话 ' + data.today.submits + ' 次'
      + ' · 最长专注 ' + longDuration(data.today.longestFocusMs);
  }

  const chart = $('week-chart');
  const bars = $('week-bars');
  const note = $('week-note');
  if (!chart || !bars || !note) return;

  const week = Array.isArray(data.week) ? data.week : [];
  const max = Math.max(1, ...week.map((d) => d.activeMs));
  bars.textContent = '';
  for (const day of week) {
    const bar = document.createElement('i');
    bar.className = 'week-bar' + (day.isToday ? ' today' : '');
    bar.style.height = Math.max(2, Math.round((day.activeMs / max) * 26)) + 'px';
    bar.title = day.key + ' · ' + longDuration(day.activeMs);
    bars.appendChild(bar);
  }
  note.textContent = data.text || '';
  chart.hidden = false;
}

async function refreshStats() {
  if (!window.hallAPI || !window.hallAPI.stats) return;
  try {
    const res = await window.hallAPI.stats();
    if (res && res.ok) renderStats(res);
  } catch {
    /* 统计失败不影响工作台 */
  }
}

refreshStats();
setInterval(refreshStats, 60 * 1000);

// -----------------------------------------------------------------------------
// 答完提醒：通知 + 气泡 / 仅气泡 / 关闭
// -----------------------------------------------------------------------------
const notifyModes = $('notify-modes');

function paintNotifyMode(mode) {
  if (!notifyModes) return;
  for (const btn of notifyModes.querySelectorAll('button[data-mode]')) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
}

if (notifyModes && window.hallAPI && window.hallAPI.getNotifyMode) {
  window.hallAPI.getNotifyMode().then((res) => {
    if (res && res.ok) paintNotifyMode(res.mode);
  }).catch(() => {});

  notifyModes.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-mode]');
    if (!btn) return;
    const res = await window.hallAPI.setNotifyMode(btn.dataset.mode);
    if (res && res.ok) paintNotifyMode(res.mode);
  });
}

// -----------------------------------------------------------------------------
// 设置面板（居中卡片，全屏遮罩）
// DSH 是原生 WebContentsView，永远在 HTML 之上；打开面板时先隐藏它，
// 关闭后再恢复，否则卡片会被工作台盖住。
// -----------------------------------------------------------------------------
function setDshVisible(visible) {
  if (window.hallAPI) window.hallAPI.setDshVisible(Boolean(visible));
}


function openSettings() {
  // 招式库是独立窗口，压在设置上面会挡住半个表单 —— 先收掉
  closePlays();
  urlInput.value = currentUrl;
  autoStartEl.checked = autoStart;
  urlInput.disabled = autoStart;
  settingsMsg.textContent = '';
  settings.hidden = false;
  document.body.classList.add('settings-open');
  loadHooks();
  suppressDsh();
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
  restoreDsh();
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
  }
}

$('btn-settings').addEventListener('click', openSettings);
phBtn.addEventListener('click', () => {
  if (phBtn.dataset.mode === 'download') {
    window.hallAPI.openBackendDownload()
      .then((r) => {
        if (!r || r.ok) return;
        showToast(r.copied ? '下载链接已复制，去浏览器打开' : '打不开下载页，请手动访问 deepseek.com');
      })
      .catch(() => showToast('打不开下载页，请手动访问 deepseek.com'));
    return;
  }
  openSettings();
});

phBtn2.addEventListener('click', async () => {
  phBtn2.disabled = true;
  phBtn2.textContent = '正在检查…';
  try {
    await window.hallAPI.recheckBackend();
  } catch {
    /* 探测失败时保持占位页，不用额外提示 */
  }
  setTimeout(() => {
    phBtn2.disabled = false;
    phBtn2.textContent = '我已安装，重试';
  }, 2000);
});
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

// Windows 用户报过「用量有、窗口看不到」：这一行把三种原因分开
// —— 被面板挡着 / 页面没上报矩形 / 页面加载失败。
function diagViewLabel(v) {
  if (!v) return ['未创建', ''];
  if (v.hidden) return ['隐藏中（有面板打开）', ''];
  if (!v.bounds) return ['没有位置：页面没上报矩形', 'bad'];
  const w = Number(v.bounds.width) || 0;
  const h = Number(v.bounds.height) || 0;
  if (w < 2 || h < 2) return ['尺寸异常 ' + w + '×' + h, 'bad'];
  if (v.failed) return ['加载失败：' + v.failed, 'bad'];
  return [v.bounds.x + ',' + v.bounds.y + ' ' + w + '×' + h, 'good'];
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
    const view = diagViewLabel(data.dshView);
    diagGrid.innerHTML = [
      diagRow('dsh 路径',
        data.dshBin || ('未找到' + (data.dshTried ? '（试过 ' + data.dshTried + ' 处）' : '')),
        data.dshBinExists ? 'good' : 'bad'),
      diagRow('dsh 版本', data.dshVersion || '未知'),
      diagRow('服务状态', data.status === 'ready' ? '运行中' : (data.status || '—'),
        data.status === 'ready' ? 'good' : 'bad'),
      diagRow('端口', data.port || '—'),
      diagRow('自动启动', data.autoStart ? '开' : '关'),
      diagRow('重连计数', String(data.restartAttempt || 0)),
      diagRow('凭证文件', data.hasCredentials ? '已就绪' : '缺失',
        data.hasCredentials ? 'good' : 'bad'),
      diagRow('视图', view[0], view[1]),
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
  // 填的是目录时，告诉用户「我在里面找到了」，不然他不知道自己填对没有
  const foundViaDir = Boolean(res && res.resolved && res.source === 'configured-dir');
  showToast(
    foundViaDir
      ? '已在这个目录里找到 dsh，正在重启'
      : value
        ? '已切换 dsh 路径，正在重启'
        : '已恢复自动查找'
  );
  applyDshStatus({ status: 'loading', starting: autoStart, autoStart });
  setTimeout(refreshDiagnostics, 900);
});

$('btn-diag-sync')?.addEventListener('click', async () => {
  const btn = $('btn-diag-sync');
  if (!btn || btn.disabled) return;
  const original = btn.textContent;
  const stop = window.hallAPI.onSyncProgress?.((payload) => {
    if (!payload || payload.step === 'install') return;
    const text = String(payload.message || '');
    if (text) btn.textContent = text.length > 16 ? `${text.slice(0, 16)}…` : text;
  });
  btn.disabled = true;
  btn.textContent = '同步中…';
  try {
    const res = await window.hallAPI.syncDesktopProfile();
    showToast((res && res.message) || (res && res.ok ? '已同步' : '同步失败'));
  } catch (err) {
    showToast(`同步失败：${err.message}`);
  } finally {
    if (typeof stop === 'function') stop();
    btn.disabled = false;
    btn.textContent = original;
  }
});

$('btn-diag-devtools')?.addEventListener('click', async () => {
  try {
    const res = await window.hallAPI.openDshDevTools();
    if (!res || !res.ok) showToast((res && res.message) || '打不开开发者工具');
  } catch {
    showToast('打不开开发者工具');
  }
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
const personaWsName = $('persona-workspace-name');
const personaLevels = $('persona-levels');
const personaScope = $('persona-scope');
const personaNote = $('persona-note');
const personaMsg = $('persona-msg');
const personaConfirm = $('persona-confirm');
const wsList = $('ws-list');
const wsActions = $('ws-actions');
const personaWsHint = $('persona-ws-hint');

const memoryEnabled = $('memory-enabled');
const memoryList = $('memory-list');
const packConfirm = $('pack-confirm');
const packConfirmText = $('pack-confirm-text');

const PERSONA_NOTICE_KEY = 'pet-persona-notice-v1';
let pendingPackPath = null;
let personaInfo = null;
let workspaceInfo = null;
let selectedWsPath = '';
let wsTargetMode = '';
let personaBusy = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

let memoryInfo = null;
let memoryEditing = null;
let lastRemovedMemory = null;
let memoryUndoTimer = null;

function memoryMatches(entry, query, kind) {
  if (kind && entry.kind !== kind) return false;
  if (!query) return true;
  const q = query.toLowerCase();
  return (entry.text + ' ' + entry.kind + ' ' + entry.at).toLowerCase().includes(q);
}

function renderMemory(info) {
  if (!memoryEnabled || !memoryList || !info || info.ok === false) return;
  memoryInfo = info;

  const on = Boolean(info.memory);
  memoryEnabled.checked = on;
  memoryEnabled.disabled = !(personaInfo && personaInfo.level !== 'off');

  const tools = $('memory-tools');
  const actions = $('memory-actions');
  const show = on && personaInfo && personaInfo.level !== 'off';

  if (tools) tools.hidden = !show;
  if (actions) actions.hidden = !show;
  if (!show) {
    memoryList.hidden = true;
    return;
  }

  memoryList.hidden = false;
  const all = Array.isArray(info.entries) ? info.entries : [];
  if (!all.length) {
    memoryList.innerHTML = '<span class="memory-empty">还没有记下什么。</span>';
    return;
  }

  const query = ($('memory-search')?.value || '').trim();
  const kind = $('memory-filter')?.value || '';
  const entries = all.filter((e) => memoryMatches(e, query, kind));

  if (!entries.length) {
    memoryList.innerHTML = '<span class="memory-empty">没有匹配的记忆。</span>';
    return;
  }

  const items = entries.map((e) => {
    if (memoryEditing && memoryEditing.id === e.id) {
      return '<div class="memory-item">'
        + '<input class="memory-input" data-id="' + escapeHtml(e.id)
        + '" value="' + escapeHtml(e.text) + '" />'
        + '<button type="button" class="memory-save" data-id="'
        + escapeHtml(e.id) + '">保存</button>'
        + '</div>';
    }
    return '<div class="memory-item">'
      + '<span class="memory-text" title="' + escapeHtml(e.at + ' · ' + e.kind) + '">'
      + escapeHtml(e.at + ' · ' + e.kind + ' · ' + e.text) + '</span>'
      + '<button type="button" class="memory-edit" data-id="' + escapeHtml(e.id)
      + '" title="编辑">✎</button>'
      + '<button type="button" class="memory-del" data-id="' + escapeHtml(e.id)
      + '" title="忘掉这条">×</button>'
      + '</div>';
  }).join('');

  const scope = info.workspace ? shortPath(info.workspace) : '';
  memoryList.innerHTML = '<span class="memory-head">共 ' + all.length + ' 条'
    + (entries.length !== all.length ? ' · 显示 ' + entries.length : '')
    + (scope ? ' · ' + escapeHtml(scope) : '')
    + '</span>' + items;

  if (memoryEditing) {
    const input = memoryList.querySelector('.memory-input');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }
}

function showMemoryUndo(line) {
  lastRemovedMemory = line || null;
  const btn = $('btn-memory-undo');
  if (!btn) return;
  btn.hidden = !line;
  clearTimeout(memoryUndoTimer);
  if (line) {
    memoryUndoTimer = setTimeout(() => {
      lastRemovedMemory = null;
      btn.hidden = true;
    }, 15000);
  }
}

async function saveMemoryEdit(id) {
  if (!window.hallAPI || !window.hallAPI.memoryUpdate) return;
  const input = memoryList.querySelector('.memory-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) {
    personaMsg.textContent = '内容不能为空';
    return;
  }
  const res = await window.hallAPI.memoryUpdate(id, text);
  if (!res || res.ok === false) {
    personaMsg.textContent = (res && res.message) || '保存失败';
    return;
  }
  memoryEditing = null;
  renderMemory(res.memory);
  personaSucceeded('已更新这一条');
}

function shortPath(p) {
  if (!p) return '—';
  const parts = String(p).split('/').filter(Boolean);
  if (parts.length <= 2) return p;
  return '…/' + parts.slice(-2).join('/');
}

// 工作区行上的状态：人格档位、记忆条数；什么都没有就显示「空」
function wsStatusTags(w) {
  const tags = [];
  if (w.persona === 'full') tags.push('<span class="ws-tag on">人格 · 完整</span>');
  else if (w.persona === 'tone') tags.push('<span class="ws-tag on">人格 · 仅语气</span>');
  else if (w.present) tags.push('<span class="ws-tag on">人格</span>');
  if (w.memoryCount) tags.push('<span class="ws-tag on">' + w.memoryCount + ' 条记忆</span>');
  if (!tags.length) tags.push('<span class="ws-tag empty">空</span>');
  return tags.join('');
}

function wsPathLine(w) {
  const parent = w.parent && w.parent !== '.' ? w.parent : '';
  return parent ? parent + ' / ' + (w.label || w.title || '') : (w.label || w.title || '');
}

function wsActionNote(w) {
  const bits = [];
  bits.push('人格：' + (w.persona === 'full' ? '完整'
    : w.persona === 'tone' ? '仅语气' : '未开启'));
  bits.push('记忆：' + (w.memoryCount ? w.memoryCount + ' 条' : '无'));
  if (w.custom) bits.push('有自定义人格');
  if (w.mtime) bits.push(shortAgo(w.mtime) + '活跃');
  if (w.isRepo) bits.push(w.lastCommitAt ? 'git · ' + shortAgo(w.lastCommitAt) + '提交' : 'git');
  if (typeof w.sessions === 'number' && w.sessions > 0) bits.push(w.sessions + ' 次会话');
  return bits.join(' · ');
}

// 选中某个工作区后，列表下方出现它的操作条
function renderWsActions() {
  if (!wsActions) return;
  const list = (workspaceInfo && workspaceInfo.list) || [];
  const w = list.find((x) => x.path === selectedWsPath);

  if (!w || !wsList || wsList.hidden) {
    wsActions.hidden = true;
    wsActions.innerHTML = '';
    return;
  }

  wsActions.hidden = false;
  const name = escapeHtml(w.title || w.label || w.path);
  const hasContent = w.persona !== 'off' || w.memoryCount > 0 || w.custom;

  let targets = '';
  if (wsTargetMode) {
    const others = list.filter((x) => x.path !== w.path && x.exists);
    targets = '<div class="ws-actions-row ws-targets">'
      + '<span class="ws-actions-hint">' + (wsTargetMode === 'move' ? '搬到：' : '复制到：') + '</span>'
      + others.map((x) => '<button class="ws-target" type="button" data-ws-target="'
          + escapeHtml(x.path) + '">' + escapeHtml(x.title || x.label || x.path) + '</button>').join('')
      + '<button class="ws-target ghost" type="button" data-ws-target="__pick">其他文件夹…</button>'
      + '<button class="ws-target ghost" type="button" data-ws-cancel="1">取消</button>'
      + '</div>';
  }

  wsActions.innerHTML = '<div class="ws-actions-head">'
    + '<span class="ws-actions-title">' + name + '</span>'
    + '<span class="ws-actions-path">' + escapeHtml(wsPathLine(w)) + '</span>'
    + '</div>'
    + '<div class="ws-actions-note">' + escapeHtml(wsActionNote(w)) + '</div>'
    + (wsTargetMode
      ? targets
      : '<div class="ws-actions-row">'
        + (w.current
          ? '<span class="ws-actions-current">当前落点</span>'
          : '<button class="ws-act" type="button" data-ws-act="use">切换到这里</button>')
        + '<button class="ws-act" type="button" data-ws-act="copy"'
          + (hasContent ? '' : ' disabled') + '>复制到…</button>'
        + '<button class="ws-act" type="button" data-ws-act="move"'
          + (hasContent ? '' : ' disabled') + '>搬到…</button>'
        + '<button class="ws-act" type="button" data-ws-act="open">打开文件夹</button>'
        + '<button class="ws-act danger" type="button" data-ws-act="clear"'
          + (hasContent ? '' : ' disabled') + '>清空</button>'
        + '</div>'
        + '<p class="ws-actions-tip">「切换到这里」只改人格写入位置；'
        + 'DSH 的工作区列表由它自己管理，打开文件夹不会切换会话。</p>');
}

// 工作区列表：每个文件夹一行，显示名字与「人格 / 记忆」现状，点开可操作
function renderWorkspaceList() {
  if (!wsList) return;
  const list = (workspaceInfo && workspaceInfo.list) || [];

  if (selectedWsPath && !list.some((w) => w.path === selectedWsPath)) {
    selectedWsPath = '';
    wsTargetMode = '';
  }

  if (personaWsHint) {
    const other = list.filter((w) => !w.current).length;
    const empty = list.filter((w) => w.empty && w.exists).length;
    if (!list.length) personaWsHint.textContent = '';
    else if (other > 0) personaWsHint.textContent = empty
      ? '还有 ' + empty + ' 个空工作区'
      : '还有 ' + other + ' 个工作区';
    else personaWsHint.textContent = 'DSH 里只有这一个';
  }

  const cur = list.find((w) => w.current);
  if (cur && personaWorkspace) {
    if (personaWsName) personaWsName.textContent = cur.title || cur.label;
    personaWorkspace.title = '当前工作区：' + cur.path;
  }

  if (wsList.hidden) {
    renderWsActions();
    return;
  }

  const rows = list.map((w) => {
    const cls = ['ws-item'];
    if (w.current) cls.push('current');
    if (!w.exists) cls.push('missing');
    if (w.path === selectedWsPath) cls.push('selected');

    const parent = w.parent && w.parent !== '.' ? w.parent : '';
    return '<li class="' + cls.join(' ') + '" data-path="' + escapeHtml(w.path) + '"'
      + ' title="' + escapeHtml(w.path) + '">'
      + '<span class="ws-name">' + escapeHtml(w.title || w.label || w.path) + '</span>'
      + (parent ? '<span class="ws-parent">' + escapeHtml(parent) + '</span>' : '')
      + '<span class="ws-tags">' + wsStatusTags(w) + '</span>'
      + (wsBoardText(w) ? '<span class="ws-board">' + escapeHtml(wsBoardText(w)) + '</span>' : '')
      + '</li>';
  }).join('');

  wsList.innerHTML = rows
    + '<li class="ws-item ws-more">'
    + '<span class="ws-name" data-more="1">切到其他文件夹…</span>'
    + '</li>';

  renderWsActions();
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
  if (personaWsName) personaWsName.textContent = curWs ? curWs.title : shortPath(info.workspace);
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
  // 列表会整块重绘，节点一脱离文档，文档级「点外面关闭」就会误判
  e.stopPropagation();
  const more = e.target.closest('[data-more]');
  if (more) {
    if (!window.hallAPI || !window.hallAPI.chooseWorkspace) return;
    try {
      const res = await window.hallAPI.chooseWorkspace();
      if (!res || !res.ok) return;
      selectedWsPath = res.workspace || '';
      wsTargetMode = '';
      applyWorkspaceResult(res, '已切换工作区 · 原来那个文件夹的人格还留在原处');
    } catch (err) {
      personaMsg.textContent = err.message || '切换失败';
    }
    return;
  }

  const item = e.target.closest('.ws-item');
  if (!item || item.classList.contains('missing')) return;
  const target = item.dataset.path;
  if (!target) return;

  selectedWsPath = target;
  wsTargetMode = '';
  renderWorkspaceList();
});

// 操作条：切换 / 复制 / 搬走 / 清空
wsActions?.addEventListener('click', async (e) => {
  e.stopPropagation();
  const list = (workspaceInfo && workspaceInfo.list) || [];
  const w = list.find((x) => x.path === selectedWsPath);
  if (!w) return;
  const name = w.title || w.label || w.path;

  const cancel = e.target.closest('[data-ws-cancel]');
  if (cancel) {
    wsTargetMode = '';
    renderWsActions();
    return;
  }

  const act = e.target.closest('[data-ws-act]');
  if (act) {
    const kind = act.dataset.wsAct;

    if (kind === 'use') {
      if (!window.hallAPI || !window.hallAPI.useWorkspace) return;
      act.disabled = true;
      try {
        const res = await window.hallAPI.useWorkspace(w.path);
        if (!res || !res.ok) {
          personaMsg.textContent = (res && res.message) || '切换失败';
          act.disabled = false;
          return;
        }
        selectedWsPath = w.path;
        wsTargetMode = '';
        applyWorkspaceResult(res, res.level === 'off'
          ? '已切到 ' + name + ' · 这里还没开人格'
          : '已切到 ' + name);
      } catch (err) {
        personaMsg.textContent = err.message || '切换失败';
      }
      return;
    }

    if (kind === 'open') {
      if (!window.hallAPI || !window.hallAPI.openWorkspaceFolder) return;
      const res = await window.hallAPI.openWorkspaceFolder(w.path);
      if (res && res.ok === false) personaMsg.textContent = res.message || '打不开这个文件夹';
      return;
    }

    if (kind === 'copy' || kind === 'move') {
      wsTargetMode = kind;
      renderWsActions();
      return;
    }

    if (kind === 'clear') {
      if (!window.confirm('清空「' + name + '」的人格和记忆？\n\n'
        + '会移除人格块、自定义人格和记忆条目，台词保留。此操作不能撤销。')) return;
      act.disabled = true;
      try {
        const res = await window.hallAPI.clearWorkspace(w.path);
        if (!res || !res.ok) {
          personaMsg.textContent = (res && res.message) || '清空失败';
          act.disabled = false;
          return;
        }
        await refreshPersona();
        personaSucceeded('已清空「' + name + '」的人格和记忆');
      } catch (err) {
        personaMsg.textContent = err.message || '清空失败';
      }
      return;
    }
  }

  const targetBtn = e.target.closest('[data-ws-target]');
  if (targetBtn) {
    let targetPath = targetBtn.dataset.wsTarget;
    if (!targetPath) return;
    const mode = wsTargetMode === 'move' ? 'move' : 'copy';

    if (targetPath === '__pick') {
      if (!window.hallAPI || !window.hallAPI.pickFolder) return;
      const picked = await window.hallAPI.pickFolder();
      if (!picked || !picked.ok) return;
      targetPath = picked.path;
    }

    const known = list.find((x) => x.path === targetPath);
    const parts = String(targetPath).split('/').filter(Boolean);
    const label = known ? (known.title || known.label) : (parts[parts.length - 1] || targetPath);

    targetBtn.disabled = true;
    try {
      const res = await window.hallAPI.migratePersona(targetPath, mode, {
        from: w.path,
        activate: false,
      });
      if (!res || !res.ok) {
        personaMsg.textContent = (res && res.message) || '操作失败';
        targetBtn.disabled = false;
        return;
      }
      wsTargetMode = '';
      await refreshPersona();
      const report = res.report || {};
      const bits = [];
      if (report.persona) bits.push('人格');
      if (report.memoryAdded) bits.push(report.memoryAdded + ' 条记忆');
      if (report.quotes) bits.push('台词');
      const what = bits.length ? bits.join('、') : '人格配置';
      personaSucceeded((mode === 'move' ? '已搬到 ' : '已复制到 ') + label + ' · ' + what
        + (mode === 'move' ? ' · 原处已清空' : ''));
    } catch (err) {
      personaMsg.textContent = err.message || '操作失败';
    }
  }
});

document.addEventListener('click', (e) => {
  if (!wsList || wsList.hidden) return;
  if (e.target.closest('#ws-list') || e.target.closest('#ws-actions')
    || e.target.closest('#btn-persona-workspace')) return;
  wsList.hidden = true;
  selectedWsPath = '';
  wsTargetMode = '';
  renderWsActions();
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
  const del = e.target.closest('.memory-del');
  if (del) {
    e.preventDefault();
    if (!window.hallAPI || !window.hallAPI.memoryRemove) return;
    const id = del.dataset.id;
    del.disabled = true;
    try {
      const res = await window.hallAPI.memoryRemove(id);
      if (!res || res.ok === false) {
        del.disabled = false;
        personaMsg.textContent = (res && res.message) || '删除失败';
        return;
      }
      renderMemory(res.memory);
      showMemoryUndo(res.removedText);
      personaSucceeded('已忘掉这一条');
    } catch (err) {
      del.disabled = false;
      personaMsg.textContent = err.message || '删除失败';
    }
    return;
  }

  const edit = e.target.closest('.memory-edit');
  if (edit) {
    e.preventDefault();
    const id = edit.dataset.id;
    const entry = ((memoryInfo && memoryInfo.entries) || []).find((x) => x.id === id);
    if (!entry) return;
    memoryEditing = { id, text: entry.text };
    renderMemory(memoryInfo);
    return;
  }

  const save = e.target.closest('.memory-save');
  if (save) {
    e.preventDefault();
    saveMemoryEdit(save.dataset.id);
  }
});

memoryList?.addEventListener('keydown', (e) => {
  const input = e.target.closest('.memory-input');
  if (!input) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    saveMemoryEdit(input.dataset.id);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    memoryEditing = null;
    renderMemory(memoryInfo);
  }
});

$('memory-search')?.addEventListener('input', () => {
  if (memoryInfo) renderMemory(memoryInfo);
});

$('memory-filter')?.addEventListener('change', () => {
  if (memoryInfo) renderMemory(memoryInfo);
});

$('btn-memory-export')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.memoryExport) return;
  const res = await window.hallAPI.memoryExport();
  if (res && res.ok) personaSucceeded('已导出 ' + res.count + ' 条到 ' + res.path);
  else if (res && !res.canceled) personaMsg.textContent = res.message || '导出失败';
});

$('btn-memory-import')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.memoryImport) return;
  const res = await window.hallAPI.memoryImport();
  if (res && res.ok) {
    renderMemory(res.memory);
    personaSucceeded('已导入 · 新增 ' + res.added + ' 条');
  } else if (res && !res.canceled) {
    personaMsg.textContent = res.message || '导入失败';
  }
});

$('btn-memory-undo')?.addEventListener('click', async () => {
  if (!lastRemovedMemory || !window.hallAPI || !window.hallAPI.memoryUndo) return;
  const res = await window.hallAPI.memoryUndo(lastRemovedMemory);
  if (res && res.ok) {
    renderMemory(res.memory);
    personaSucceeded('已恢复这一条');
  } else {
    personaMsg.textContent = (res && res.message) || '撤销失败';
  }
  showMemoryUndo(null);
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
const helpModal = $('help-modal');
const helpBody = $('help-body');
let guideBusy = false;

async function openGuide() {
  if (!guideModal || !guideBody || guideBusy) return;
  if (!guideModal.hidden) return; // 已经开着，别重复计数
  if (!window.hallAPI || !window.hallAPI.guide) return;

  // 招式库独立窗口会盖在指南上面，先收掉
  closePlays();

  guideModal.hidden = false;
  suppressDsh();
  guideBody.scrollTop = 0;
  if (!guideBody.childElementCount) {
    guideBody.innerHTML = '<p class="guide-loading">正在读取说明…</p>';
  }

  guideBusy = true;
  try {
    const res = await window.hallAPI.guide();
    if (!res || !res.ok) throw new Error((res && res.message) || '打不开使用说明');
    guideBody.innerHTML = res.html;
    // 文档里如果写了 ⌘ 之类，也换成当前平台的写法
    localizeShortcuts(guideBody);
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
  restoreDsh();
  if (guideBody) guideBody.innerHTML = '';
  $('btn-open-guide')?.focus({ preventScroll: true });
}

$('btn-open-guide')?.addEventListener('click', openGuide);
$('btn-guide-close')?.addEventListener('click', closeGuide);

// -----------------------------------------------------------------------------
// 工作台指南弹窗
// 内容是 index.html 里写死的静态说明，不读文件——打包漏了 docs/ 也不会打不开。
// 入口是顶栏问号，Esc / 点遮罩 / ✕ 都能关。
// -----------------------------------------------------------------------------
function openHelp() {
  if (!helpModal || !helpModal.hidden) return;
  // 顶栏问号的指南同样会被招式库窗口盖住
  closePlays();
  helpModal.hidden = false;
  suppressDsh();
  if (helpBody) {
    helpBody.scrollTop = 0;
    helpBody.focus({ preventScroll: true });
  }
}

function closeHelp() {
  if (!helpModal || helpModal.hidden) return;
  helpModal.hidden = true;
  restoreDsh();
  $('btn-help')?.focus({ preventScroll: true });
}

$('btn-help')?.addEventListener('click', openHelp);
$('btn-help-close')?.addEventListener('click', closeHelp);
helpModal?.addEventListener('click', (e) => {
  if (e.target === helpModal) closeHelp();
});
guideModal?.addEventListener('click', (e) => {
  if (e.target === guideModal) closeGuide();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && helpModal && !helpModal.hidden) {
    // 指南压在所有面板上面：这一下只关它，别顺手把设置也关了
    e.stopImmediatePropagation();
    closeHelp();
    return;
  }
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
// 专注布局（⌘⇧F）：只留 DSH，侧栏和键盘面收起
// -----------------------------------------------------------------------------
let focusLayout = false;

function toggleFocusLayout() {
  focusLayout = !focusLayout;
  document.body.classList.toggle('focus-layout', focusLayout);
  showToast(focusLayout ? toPlatformKeys('专注布局已开启，再按 ⌘⇧F 恢复。') : '已恢复完整布局。', 2600);
  setTimeout(sendBounds, 80);
}

// -----------------------------------------------------------------------------
// 命令面板（⌘K）
// -----------------------------------------------------------------------------
const cmdk = $('cmdk');
const cmdkInput = $('cmdk-input');
const cmdkList = $('cmdk-list');
let cmdkItems = [];
let cmdkIndex = 0;

const COMMANDS = [
  { label: '切到工作场景', hint: '⌘1', run: () => window.hallAPI.setState('work') },
  { label: '切到吃饭场景', hint: '⌘2', run: () => window.hallAPI.setState('eat') },
  { label: '切到睡觉场景', hint: '⌘3', run: () => window.hallAPI.setState('sleep') },
  { label: '重新连接 DSH', hint: '⌘R', run: () => reconnectNow() },
  {
    label: '重启 DSH 服务',
    run: async () => {
      showToast('正在重启 DSH…', 2200);
      const res = await window.hallAPI.restartDsh();
      showToast(res && res.ok ? '已重启，正在重连。' : (res && res.message) || '重启失败。', 3200);
    },
  },
  { label: '打开设置', hint: '⌘,', run: () => openSettings() },
  {
    label: '打开连接诊断',
    run: () => {
      openSettings();
      setTimeout(() => {
        const el = $('diag-panel');
        if (el) el.scrollIntoView({ block: 'start' });
      }, 80);
    },
  },
  {
    label: '切换工作区',
    run: () => {
      openSettings();
      setTimeout(() => {
        const el = $('ws-list');
        if (el) el.scrollIntoView({ block: 'center' });
      }, 80);
    },
  },
  {
    label: '导出人格包',
    run: async () => {
      const res = await window.hallAPI.exportPack();
      showToast(res && res.ok ? '已导出到 ' + res.path : (res && res.message) || '导出失败。', 4200);
    },
  },
  {
    label: '导出记忆',
    run: async () => {
      if (!window.hallAPI || !window.hallAPI.memoryExport) {
        showToast('当前版本还不支持导出记忆。');
        return;
      }
      const res = await window.hallAPI.memoryExport();
      showToast(res && res.ok ? '已导出到 ' + res.path : (res && res.message) || '导出失败。', 4200);
    },
  },
  { label: '打开日志', run: () => window.hallAPI.openLog() },
  { label: '切换专注布局', hint: '⌘⇧F', run: () => toggleFocusLayout() },
];

function renderCmdk(query) {
  const q = String(query || '').trim().toLowerCase();
  cmdkItems = COMMANDS.filter((c) => !q || c.label.toLowerCase().includes(q));
  cmdkList.textContent = '';

  if (!cmdkItems.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '没有匹配的命令';
    cmdkList.appendChild(li);
    return;
  }

  cmdkIndex = Math.max(0, Math.min(cmdkIndex, cmdkItems.length - 1));
  cmdkItems.forEach((cmd, i) => {
    const li = document.createElement('li');
    li.className = i === cmdkIndex ? 'active' : '';
    const label = document.createElement('span');
    label.textContent = cmd.label;
    li.appendChild(label);
    if (cmd.hint) {
      const key = document.createElement('span');
      key.className = 'cmdk-key';
      key.textContent = toPlatformKeys(cmd.hint);
      li.appendChild(key);
    }
    li.addEventListener('click', () => runCmdk(cmd));
    cmdkList.appendChild(li);
  });
}

function openCommandPalette() {
  if (!cmdk) return;
  cmdk.hidden = false;
  cmdkInput.value = '';
  cmdkIndex = 0;
  renderCmdk('');
  setTimeout(() => cmdkInput.focus(), 20);
}

function closeCommandPalette() {
  if (cmdk) cmdk.hidden = true;
}

function runCmdk(cmd) {
  closeCommandPalette();
  try {
    const out = cmd.run();
    if (out && typeof out.catch === 'function') {
      out.catch((err) => showToast('命令失败：' + err.message, 3600));
    }
  } catch (err) {
    showToast('命令失败：' + err.message, 3600);
  }
}

if (cmdk && cmdkInput) {
  cmdkInput.addEventListener('input', () => {
    cmdkIndex = 0;
    renderCmdk(cmdkInput.value);
  });

  cmdkInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cmdkIndex = Math.min(cmdkIndex + 1, Math.max(0, cmdkItems.length - 1));
      renderCmdk(cmdkInput.value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cmdkIndex = Math.max(0, cmdkIndex - 1);
      renderCmdk(cmdkInput.value);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (cmdkItems[cmdkIndex]) runCmdk(cmdkItems[cmdkIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  cmdk.addEventListener('click', (e) => {
    if (e.target === cmdk) closeCommandPalette();
  });
}

// -----------------------------------------------------------------------------
// 快捷键：设置 / 重连 / 场景 / 专注 / 命令面板 / 逐层关闭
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

  if (meta && !e.shiftKey && (e.key === '1' || e.key === '2' || e.key === '3')) {
    e.preventDefault();
    if (window.hallAPI && window.hallAPI.setState) {
      window.hallAPI.setState({ '1': 'work', '2': 'eat', '3': 'sleep' }[e.key]);
    }
    return;
  }

  if (meta && e.shiftKey && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    toggleFocusLayout();
    return;
  }

  if (meta && !e.shiftKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    openCommandPalette();
    return;
  }

  // ⌘J：招式库。用 J 而不是 K，因为 K 已经是命令面板。
  if (meta && !e.shiftKey && (e.key === 'j' || e.key === 'J')) {
    e.preventDefault();
    togglePlays();
    return;
  }

  if (e.key !== 'Escape') return;
  if (playsOpen) {
    e.preventDefault();
    closePlays();
    return;
  }
  if (!$('cmdk').hidden) return;                    // 面板自己处理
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

// =============================================================================
// 第二梯队：主题 / 环境音 / 通知中心 / 专注模式 / 人格编辑 / 工作区看板
// =============================================================================

// -----------------------------------------------------------------------------
// 主题（纯配色，不动视频）
// -----------------------------------------------------------------------------
const THEME_LABELS = { night: '深夜', dawn: '清晨', rain: '雨天', cafe: '咖啡馆' };
const THEME_IDS = Object.keys(THEME_LABELS);
let themeId = 'night';

function applyTheme(theme, opts = {}) {
  const next = THEME_IDS.includes(theme) ? theme : 'night';
  themeId = next;
  document.body.dataset.theme = next;
  document.querySelectorAll('#theme-swatches button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === next);
  });
  const eyebrow = document.querySelector('.eyebrow');
  if (eyebrow) eyebrow.textContent = THEME_LABELS[next] + ' · 工作室';
  if (!opts.silent) showToast('主题：' + THEME_LABELS[next], 1800);
}

document.querySelectorAll('#theme-swatches button').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const next = btn.dataset.theme;
    applyTheme(next);
    if (window.hallAPI && window.hallAPI.setTheme) {
      try {
        await window.hallAPI.setTheme(next);
      } catch {
        /* 立即生效已经完成，持久化失败下次回到默认 */
      }
    }
  });
});

// -----------------------------------------------------------------------------
// 环境音
//
// 优先播放 src/assets/sounds 下的实录素材（按 loudnorm 统一过响度），
// 文件缺失或解码失败时回退到 Web Audio 实时合成 —— 打包漏文件也不会静音。
// 合成路径：雨 / 白噪音用白噪声滤波；海浪 / 壁炉用布朗噪声 + 慢速 LFO。
// 两条路径都接同一个 masterGain，所以音量、睡眠降噪、淡入淡出完全共用。
// -----------------------------------------------------------------------------
const SOUND_LABELS = { rain: '雨声', waves: '海浪', noise: '白噪音', fire: '壁炉' };
const SOUND_KINDS = Object.keys(SOUND_LABELS);

let soundCfg = { kind: 'rain', volume: 40, enabled: false };
let audioCtx = null;
let masterGain = null;
let soundSources = [];

function ensureAudio() {
  if (!audioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(audioCtx.destination);
  }
  return audioCtx;
}

function noiseBuffer(ctx, seconds, flavor) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    if (flavor === 'brown') {
      brown = (brown + 0.02 * white) / 1.02;
      data[i] = brown * 3.5;
    } else {
      data[i] = white;
    }
  }
  return buf;
}

function stopSoundGraph() {
  for (const node of soundSources) {
    try {
      node.stop();
    } catch {
      /* 已经停了 */
    }
  }
  soundSources = [];
}

/** kind → PlayingAudioBuffer，解码一次就够了 */
const soundBuffers = new Map();
/** 正在解码的 promise，避免连点两次重复解码 */
const soundLoading = new Map();
/** 异步加载期间的「代次」：切走之后旧的加载结果不能再往扬声器上接 */
let soundToken = 0;

/**
 * 把首尾各 0.4s 交叉淡化，循环点就不会「咔」一下。
 * 做法：开头那段逐渐被结尾的内容替换，播放到结尾接回开头时正好连续。
 */
function loopify(ctx, buffer, fadeSec = 0.4) {
  const fadeLen = Math.min(
    Math.floor(buffer.sampleRate * fadeSec),
    Math.floor(buffer.length / 4)
  );
  if (fadeLen <= 1) return buffer;

  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src);
    for (let i = 0; i < fadeLen; i += 1) {
      const w = i / fadeLen;
      dst[i] = src[i] * w + src[src.length - fadeLen + i] * (1 - w);
    }
  }
  return out;
}

async function loadSoundBuffer(kind) {
  if (soundBuffers.has(kind)) return soundBuffers.get(kind);
  if (soundLoading.has(kind)) return soundLoading.get(kind);

  const ctx = ensureAudio();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      // hall 是 file:// 页面，fetch 读不了本地文件；走 IPC 拿字节再解码。
      if (!window.hallAPI || !window.hallAPI.readSound) return null;
      const raw = await window.hallAPI.readSound(kind);
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      if (!bytes.byteLength) return null;
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const decoded = await ctx.decodeAudioData(ab);
      const buffer = loopify(ctx, decoded);
      soundBuffers.set(kind, buffer);
      return buffer;
    } catch {
      return null;
    } finally {
      soundLoading.delete(kind);
    }
  })();

  soundLoading.set(kind, promise);
  return promise;
}

async function buildSoundGraph(kind) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const token = (soundToken += 1);
  stopSoundGraph();

  const buffer = await loadSoundBuffer(kind);
  // 等解码的这几百毫秒里用户可能已经换了别的音源
  if (token !== soundToken) return;

  if (buffer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    // 素材本身已有动态，这里只补一点点呼吸感，不要像合成路径那样夸张
    const breathe = ctx.createGain();
    breathe.gain.value = { rain: 0.95, waves: 1, noise: 0.85, fire: 0.95 }[kind] || 0.95;
    src.connect(breathe);
    breathe.connect(masterGain);
    src.start();
    soundSources = [src];
    return;
  }

  buildSynthGraph(kind);
}

function buildSynthGraph(kind) {
  const ctx = ensureAudio();
  if (!ctx) return;
  stopSoundGraph();

  const flavor = kind === 'rain' || kind === 'noise' ? 'white' : 'brown';
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 6, flavor);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = { rain: 6800, waves: 620, noise: 3200, fire: 380 }[kind] || 3000;
  filter.Q.value = kind === 'waves' ? 0.9 : 0.6;

  const shaper = ctx.createGain();
  shaper.gain.value = { rain: 0.9, waves: 0.65, noise: 0.5, fire: 0.75 }[kind] || 0.7;

  src.connect(filter);
  filter.connect(shaper);
  shaper.connect(masterGain);

  let lfo = null;
  if (kind === 'waves' || kind === 'rain' || kind === 'fire') {
    lfo = ctx.createOscillator();
    lfo.frequency.value = kind === 'waves' ? 0.08 : kind === 'fire' ? 0.45 : 0.1;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = kind === 'waves' ? 0.32 : 0.1;
    lfo.connect(lfoGain);
    lfoGain.connect(shaper.gain);
    lfo.start();
  }

  src.start();
  soundSources = lfo ? [src, lfo] : [src];
}

function soundTarget() {
  if (!soundCfg.enabled) return 0;
  const scale = currentState === 'sleep' ? 0.15 : currentState === 'eat' ? 0.5 : 1;
  return (soundCfg.volume / 100) * 0.42 * scale;
}

function applySoundGain(immediate) {
  if (!audioCtx || !masterGain) return;
  const t = audioCtx.currentTime;
  masterGain.gain.cancelScheduledValues(t);
  masterGain.gain.setTargetAtTime(soundTarget(), t, immediate ? 0.03 : 0.7);
}

function startSound() {
  const ctx = ensureAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  buildSoundGraph(soundCfg.kind).catch(() => {});
  applySoundGain(true);
}

function stopSound() {
  if (!audioCtx || !masterGain) return;
  masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
  masterGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.25);
  setTimeout(() => {
    if (!soundCfg.enabled) stopSoundGraph();
  }, 900);
}

function repaintSoundUi() {
  document.querySelectorAll('#sound-kinds button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.kind === soundCfg.kind);
  });
  const enabled = $('sound-enabled');
  if (enabled) enabled.checked = soundCfg.enabled;
  const volume = $('sound-volume');
  if (volume) volume.value = String(soundCfg.volume);
  const text = $('sound-volume-text');
  if (text) text.textContent = String(soundCfg.volume);
}

function applySoundConfig(next) {
  const kind = SOUND_KINDS.includes(next.kind) ? next.kind : 'rain';
  soundCfg = {
    kind,
    volume: Math.max(0, Math.min(100, Math.round(Number(next.volume) || 0))),
    enabled: Boolean(next.enabled),
  };
  repaintSoundUi();
  if (soundCfg.enabled) {
    // 配置里恢复的环境音可能被自动播放策略拦住，等第一次点击再启动
    const ctx = ensureAudio();
    if (ctx && ctx.state === 'running') startSound();
    else if (ctx) {
      const resume = () => {
        document.removeEventListener('click', resume, true);
        if (soundCfg.enabled) startSound();
      };
      document.addEventListener('click', resume, true);
    }
  }
}

async function saveSound(patch) {
  soundCfg = { ...soundCfg, ...patch };
  repaintSoundUi();
  if (soundCfg.enabled) startSound();
  else stopSound();
  if (window.hallAPI && window.hallAPI.setSound) {
    try {
      await window.hallAPI.setSound(soundCfg);
    } catch {
      /* 本地状态已生效 */
    }
  }
}

document.querySelectorAll('#sound-kinds button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const kind = btn.dataset.kind;
    if (!SOUND_KINDS.includes(kind)) return;
    saveSound({ kind, enabled: true });
  });
});

$('sound-enabled')?.addEventListener('change', (e) => {
  saveSound({ enabled: e.target.checked });
});

$('sound-volume')?.addEventListener('input', (e) => {
  soundCfg.volume = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
  repaintSoundUi();
  applySoundGain();
});

$('sound-volume')?.addEventListener('change', () => {
  if (window.hallAPI && window.hallAPI.setSound) window.hallAPI.setSound(soundCfg).catch(() => {});
});

window.petSoundOnState = () => applySoundGain();

// -----------------------------------------------------------------------------
// 勿扰时段
// -----------------------------------------------------------------------------
let dndCfg = { on: false, start: '23:30', end: '08:00' };

function applyDndConfig(next) {
  dndCfg = {
    on: Boolean(next.on),
    start: /^\d{1,2}:\d{2}$/.test(next.start || '') ? next.start : '23:30',
    end: /^\d{1,2}:\d{2}$/.test(next.end || '') ? next.end : '08:00',
  };
  const on = $('dnd-enabled');
  if (on) on.checked = dndCfg.on;
  const start = $('dnd-start');
  if (start) start.value = dndCfg.start;
  const end = $('dnd-end');
  if (end) end.value = dndCfg.end;
  const times = $('dnd-times');
  if (times) times.classList.toggle('off', !dndCfg.on);
}

async function saveDnd(patch) {
  dndCfg = { ...dndCfg, ...patch };
  applyDndConfig(dndCfg);
  if (window.hallAPI && window.hallAPI.setDnd) {
    try {
      const res = await window.hallAPI.setDnd(dndCfg);
      if (res && res.dnd) applyDndConfig(res.dnd);
    } catch {
      /* 本地状态已生效 */
    }
  }
}

$('dnd-enabled')?.addEventListener('change', (e) => saveDnd({ on: e.target.checked }));
$('dnd-start')?.addEventListener('change', (e) => saveDnd({ start: e.target.value, on: true }));
$('dnd-end')?.addEventListener('change', (e) => saveDnd({ end: e.target.value, on: true }));

// -----------------------------------------------------------------------------
// 通知中心
// -----------------------------------------------------------------------------
const NOTICE_KIND_LABEL = { done: '答完', break: '休息', error: '异常', memory: '记忆', focus: '专注' };
const noticePop = $('notice-pop');
const noticeList = $('notice-list');
const noticeEmpty = $('notice-empty');
const noticeDot = $('notice-dot');
let noticesCache = [];
let noticesUnread = 0;

function shortAgo(ts) {
  const diff = Math.max(0, Date.now() - Number(ts || 0));
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  const hour = Math.floor(min / 60);
  if (hour < 24) return hour + ' 小时前';
  return Math.floor(hour / 24) + ' 天前';
}

function renderNoticeDot() {
  if (!noticeDot) return;
  noticeDot.hidden = noticesUnread <= 0;
  const btn = $('btn-notices');
  if (btn) btn.title = noticesUnread > 0 ? `通知中心（${noticesUnread} 条未读）` : '通知中心';
}

function renderNoticeList() {
  if (!noticeList) return;
  noticeList.innerHTML = noticesCache.map((item) => {
    const kind = NOTICE_KIND_LABEL[item.kind] ? item.kind : 'done';
    return '<li class="notice-item' + (item.read ? '' : ' unread') + '">'
      + '<span class="notice-kind k-' + kind + '">' + NOTICE_KIND_LABEL[kind] + '</span>'
      + '<span class="notice-text">' + escapeHtml(item.text) + '</span>'
      + '<span class="notice-time">' + shortAgo(item.ts) + '</span>'
      + '</li>';
  }).join('');
  if (noticeEmpty) noticeEmpty.hidden = noticesCache.length > 0;
  renderNoticeDot();
}

async function refreshNotices(markRead = false) {
  if (!window.hallAPI || !window.hallAPI.notices) return;
  try {
    const res = await window.hallAPI.notices();
    if (!res || !res.ok) return;
    noticesCache = res.items || [];
    noticesUnread = Number(res.unread) || 0;
    if (markRead && noticesUnread > 0) {
      await window.hallAPI.markNoticesRead();
      noticesCache = noticesCache.map((i) => ({ ...i, read: true }));
      noticesUnread = 0;
    }
    renderNoticeList();
  } catch {
    /* 通知中心读不到不影响主流程 */
  }
}

$('btn-notices')?.addEventListener('click', async (e) => {
  e.stopPropagation();
  if (!window.hallAPI || !window.hallAPI.openPanel) return;
  await window.hallAPI.openPanel('notices', { anchor: anchorRect('btn-notices') });
});

$('btn-notice-clear')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.clearNotices) return;
  await window.hallAPI.clearNotices();
  noticesCache = [];
  noticesUnread = 0;
  renderNoticeList();
});

document.addEventListener('click', (e) => {
  if (!noticePop || noticePop.hidden) return;
  if (e.target.closest('#notice-pop') || e.target.closest('#btn-notices')) return;
  noticePop.hidden = true;
});

if (window.hallAPI && window.hallAPI.onNoticesRead) {
  window.hallAPI.onNoticesRead(() => {
    noticesUnread = 0;
    renderNoticeDot();
  });
}

if (window.hallAPI && window.hallAPI.onNotice) {
  window.hallAPI.onNotice((item) => {
    if (!item) return;
    noticesCache.unshift(item);
    if (noticesCache.length > 120) noticesCache.length = 120;
    noticesUnread += 1;
    const open = noticePop && !noticePop.hidden;
    if (open) {
      // 面板开着就当作已读，避免自己给自己加红点
      window.hallAPI.markNoticesRead().then(() => {
        noticesUnread = 0;
        noticesCache = noticesCache.map((i) => ({ ...i, read: true }));
        renderNoticeList();
      }).catch(() => {});
    } else {
      renderNoticeList();
    }
  });
}

// -----------------------------------------------------------------------------
// 专注模式（番茄钟）
// -----------------------------------------------------------------------------
const focusCard = $('focus-card');
const focusHud = $('focus-hud');
let focusSnap = {
  phase: 'idle', paused: false, remainingMs: 0, durationMs: 0,
  rounds: 0, progress: 0, endsAt: 0, defaultMinutes: 25,
};
let focusMinutes = 25;
let focusClockTimer = null;
let focusTodayRounds = 0;

function formatClockMs(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

function focusRemaining() {
  if (focusSnap.paused) return focusSnap.remainingMs;
  if (focusSnap.endsAt) return Math.max(0, focusSnap.endsAt - Date.now());
  return focusSnap.remainingMs;
}

function paintFocusClock() {
  const clock = $('focus-clock');
  const hudClock = $('focus-hud-clock');
  if (!clock) return;

  const idle = focusSnap.phase === 'idle';
  const totalMs = idle ? focusMinutes * 60000 : (focusSnap.durationMs || 1);
  const ms = idle ? totalMs : focusRemaining();
  const text = formatClockMs(ms);
  clock.textContent = text;
  if (hudClock) hudClock.textContent = text;

  const fill = $('focus-bar-fill');
  if (fill) {
    fill.style.width = idle ? '0%'
      : Math.max(0, Math.min(100, (1 - ms / totalMs) * 100)) + '%';
  }

  const title = $('focus-title');
  if (title) {
    title.textContent = focusSnap.phase === 'break'
      ? '休息一下'
      : '专注 ' + (idle ? focusMinutes : Math.round((focusSnap.durationMs || 0) / 60000)) + ' 分钟';
  }
  const rounds = $('focus-rounds');
  if (rounds) {
    rounds.textContent = focusTodayRounds > 0 ? '今天 ' + focusTodayRounds + ' 轮' : '';
  }
  const hudLabel = $('focus-hud-label');
  if (hudLabel) hudLabel.textContent = focusSnap.paused ? '已暂停' : '专注中';
  const pauseBtn = $('btn-focus-pause');
  if (pauseBtn) pauseBtn.textContent = focusSnap.paused ? '继续' : '暂停';
}

function ensureFocusClock() {
  if (focusClockTimer) return;
  focusClockTimer = setInterval(paintFocusClock, 250);
}
function stopFocusClock() {
  clearInterval(focusClockTimer);
  focusClockTimer = null;
}

async function loadFocusRounds() {
  if (!window.hallAPI || !window.hallAPI.stats) return;
  try {
    const res = await window.hallAPI.stats();
    if (res && res.ok && res.today) {
      focusTodayRounds = res.today.poms || 0;
      paintFocusClock();
    }
  } catch {
    /* 统计读不到就只显示本次轮数 */
  }
}

function renderFocus(snap) {
  if (!snap) return;
  focusSnap = { ...focusSnap, ...snap };
  if (snap.defaultMinutes) focusMinutes = snap.defaultMinutes;

  const active = focusSnap.phase !== 'idle';
  const immersive = focusSnap.phase === 'work';

  document.body.classList.toggle('focus-mode', immersive);
  if (focusHud) focusHud.hidden = !immersive;

  if (focusCard) {
    const times = $('focus-times');
    const start = $('btn-focus-start');
    const pause = $('btn-focus-pause');
    const end = $('btn-focus-end');
    const skip = $('btn-focus-skip');
    if (times) times.hidden = active;
    if (start) start.hidden = active;
    if (pause) pause.hidden = !immersive;
    if (end) end.hidden = !active;
    if (skip) skip.hidden = focusSnap.phase !== 'break';

    document.querySelectorAll('#focus-times button').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.min) === focusMinutes);
    });

    const note = $('focus-note');
    if (note) {
      note.textContent = focusSnap.phase === 'break'
        ? '休息 5 分钟。桌宠会陪你去吃饭，回来再继续。'
        : immersive
          ? '正在专注，侧栏和外壳已收起。结束或暂停会立刻恢复。'
          : '专注时侧栏和外壳收起，只留工作台。';
    }
  }

  if (active) ensureFocusClock();
  else stopFocusClock();
  paintFocusClock();
}

async function startFocusNow(minutes) {
  if (!window.hallAPI || !window.hallAPI.focusStart) return;
  const res = await window.hallAPI.focusStart(minutes);
  if (res && res.ok) {
    focusMinutes = minutes;
    renderFocus(res.focus);
    loadFocusRounds();
    showToast('专注开始，' + minutes + ' 分钟后休息。', 2600);
  } else {
    showToast((res && res.message) || '开始失败', 3000);
  }
}

$('btn-focus')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!focusCard) return;
  focusCard.hidden = !focusCard.hidden;
  document.body.classList.toggle('focus-card-open', !focusCard.hidden);
  if (!focusCard.hidden) loadFocusRounds();
});

document.querySelectorAll('#focus-times button').forEach((btn) => {
  btn.addEventListener('click', () => {
    focusMinutes = Number(btn.dataset.min) || 25;
    document.querySelectorAll('#focus-times button').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    paintFocusClock();
  });
});

$('btn-focus-start')?.addEventListener('click', () => startFocusNow(focusMinutes));

$('btn-focus-pause')?.addEventListener('click', async () => {
  if (!window.hallAPI) return;
  const res = focusSnap.paused
    ? await window.hallAPI.focusResume()
    : await window.hallAPI.focusPause();
  if (res && res.ok) renderFocus(res.focus);
});

$('btn-focus-end')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.focusStop) return;
  const res = await window.hallAPI.focusStop();
  if (res && res.ok) renderFocus(res.focus);
});

$('btn-focus-hud-end')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.focusStop) return;
  const res = await window.hallAPI.focusStop();
  if (res && res.ok) renderFocus(res.focus);
});

$('btn-focus-skip')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.focusSkipBreak) return;
  const res = await window.hallAPI.focusSkipBreak();
  if (res && res.ok) renderFocus(res.focus);
});

if (window.hallAPI && window.hallAPI.onFocus) {
  window.hallAPI.onFocus((snap) => {
    const wasActive = focusSnap.phase !== 'idle';
    renderFocus(snap);
    if (wasActive && focusSnap.phase === 'break') loadFocusRounds();
  });
}

if (window.hallAPI && window.hallAPI.focusState) {
  window.hallAPI.focusState().then((res) => {
    if (res && res.ok) renderFocus(res.focus);
  }).catch(() => {});
}

// -----------------------------------------------------------------------------
// 人格编辑器
// -----------------------------------------------------------------------------
const personaEditor = $('persona-editor');
const personaTextEl = $('persona-text');
const personaBytesEl = $('persona-bytes');
const personaDiffEl = $('persona-diff');
const personaEditMsg = $('persona-edit-msg');
let personaBlock = '';
const personaPanel = $('persona-panel');
const personaToggle = $('btn-persona-toggle');

/** 人格区块默认是收起的：设置面板一屏塞不下这么多东西 */
function setPersonaCollapsed(collapsed) {
  if (!personaPanel) return;
  personaPanel.classList.toggle('is-collapsed', !!collapsed);
  if (personaToggle) personaToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
}

personaToggle?.addEventListener('click', () => {
  if (!personaPanel) return;
  setPersonaCollapsed(!personaPanel.classList.contains('is-collapsed'));
});

let personaPresetsLoaded = false;

function updatePersonaBytes() {
  if (!personaTextEl || !personaBytesEl) return;
  const bytes = new TextEncoder().encode(personaTextEl.value).length;
  personaBytesEl.textContent = bytes + ' / 65536 字节';
  personaBytesEl.classList.toggle('over', bytes > 65536);
}

async function loadPersonaPresets() {
  if (personaPresetsLoaded) return;
  personaPresetsLoaded = true;
  if (!window.hallAPI || !window.hallAPI.personaPresets) return;
  try {
    const res = await window.hallAPI.personaPresets();
    if (!res || !res.ok) return;
    const box = $('persona-presets');
    if (!box) return;
    const presetList = res.presets || [];
    const label = $('preset-label');
    if (label) label.textContent = '内置预设 · 共 ' + presetList.length + ' 套，点一下填入';
    box.innerHTML = presetList.map((p) =>
      '<button type="button" class="preset-btn" data-preset="' + escapeHtml(p.id) + '">'
      + '<b>' + escapeHtml(p.name) + '</b><small>' + escapeHtml(p.desc) + '</small></button>'
    ).join('');
    box.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = presetList.find((p) => p.id === btn.dataset.preset);
        if (!preset || !personaTextEl) return;
        personaTextEl.value = preset.text;
        updatePersonaBytes();
        personaDiffEl.hidden = true;
        personaEditMsg.textContent = '已填入「' + preset.name + '」，可以再改，保存后才生效。';
      });
    });
  } catch {
    /* 预设只是锦上添花 */
  }
}

async function openPersonaEditor() {
  if (!personaEditor || !window.hallAPI || !window.hallAPI.personaText) return;
  const res = await window.hallAPI.personaText();
  if (!res || !res.ok) {
    personaMsg.textContent = (res && res.message) || '读不到人格正文';
    return;
  }
  personaBlock = res.block || '';
  personaTextEl.value = res.custom || res.effective || '';
  personaDiffEl.hidden = true;
  personaEditMsg.textContent = res.present
    ? '保存后会替换 AGENTS.md 里托管块的内容，块外一个字不动。'
    : '保存后写进 .pet/persona.md；开启人格时同步到 AGENTS.md。';
  personaEditor.hidden = false;
  setPersonaCollapsed(false);
  updatePersonaBytes();
  loadPersonaPresets();
  personaTextEl.focus();
}

async function previewPersonaDiff() {
  if (!window.hallAPI || !window.hallAPI.diffText || !personaDiffEl) return;
  const after = personaTextEl.value.trim();
  const before = personaBlock || '';
  const res = await window.hallAPI.diffText(before, after);
  if (!res || !res.ok) {
    personaEditMsg.textContent = (res && res.message) || '无法预览';
    return;
  }
  const rows = (res.rows || []).slice(0, 240).map((row) => {
    const sign = row.type === 'add' ? '+' : row.type === 'del' ? '-' : ' ';
    return '<div class="diff-line ' + row.type + '">'
      + '<i>' + sign + '</i><span>' + escapeHtml(row.text || ' ') + '</span></div>';
  }).join('');
  const more = (res.rows || []).length > 240 ? '<p class="diff-more">只显示前 240 行。</p>' : '';
  personaDiffEl.innerHTML = '<div class="diff-head">AGENTS.md 将变成这样 · 新增 '
    + res.stats.added + ' 行，删除 ' + res.stats.removed + ' 行</div>' + rows + more;
  personaDiffEl.hidden = false;
}

$('btn-persona-edit')?.addEventListener('click', () => {
  if (personaEditor && !personaEditor.hidden) {
    personaEditor.hidden = true;
    return;
  }
  openPersonaEditor();
});

$('btn-persona-cancel')?.addEventListener('click', () => {
  if (personaEditor) personaEditor.hidden = true;
});

$('btn-persona-preview')?.addEventListener('click', previewPersonaDiff);

personaTextEl?.addEventListener('input', () => {
  updatePersonaBytes();
  personaDiffEl.hidden = true;
});

$('btn-persona-save')?.addEventListener('click', async () => {
  if (!window.hallAPI || !window.hallAPI.personaSave || !personaTextEl) return;
  const text = personaTextEl.value.trim();
  if (!text) {
    personaEditMsg.textContent = '正文不能为空。';
    return;
  }
  const btn = $('btn-persona-save');
  btn.disabled = true;
  try {
    const res = await window.hallAPI.personaSave(text);
    if (!res || !res.ok) {
      personaEditMsg.textContent = (res && res.message) || '保存失败';
      return;
    }
    if (res.status) renderPersona({ ok: true, ...res.status });
    if (res.memory) renderMemory(res.memory);
    personaBlock = text;
    personaEditMsg.textContent = '已保存，' + (res.status && res.status.present
      ? 'AGENTS.md 里的托管块已更新。'
      : '开启人格后会写进 AGENTS.md。');
    personaSucceeded('人格正文已保存');
    refreshWorkspaces();
  } catch (err) {
    personaEditMsg.textContent = err.message || '保存失败';
  } finally {
    btn.disabled = false;
  }
});

// -----------------------------------------------------------------------------
// 工作区看板（列表行补：最后活跃、git、会话数）
// -----------------------------------------------------------------------------
function wsBoardText(w) {
  const bits = [];
  if (w.mtime) bits.push(shortAgo(w.mtime) + '活跃');
  if (w.isRepo) {
    bits.push(w.lastCommitAt ? 'git · ' + shortAgo(w.lastCommitAt) : 'git');
  }
  if (typeof w.sessions === 'number' && w.sessions > 0) {
    bits.push(w.sessions + ' 次会话');
  }
  if (!w.exists) bits.unshift('目录不在了');
  return bits.join(' · ');
}

// =============================================================================
// 第三梯队：本地用量 / 最近会话 / 脚本钩子
// =============================================================================

// -----------------------------------------------------------------------------
// 本地用量
// -----------------------------------------------------------------------------
const usagePop = $('usage-pop');
let usageData = null;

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

function baseName(p) {
  const parts = String(p || '').split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function renderUsage(data) {
  if (!data) return;
  const today = data.today || { tokens: 0, turns: 0, sessions: 0 };
  const totals = data.totals || { sessions: 0, turns: 0, llmMs: 0, tokens: { total: 0 } };

  const todayEl = $('usage-today');
  if (todayEl) todayEl.textContent = fmtTokens(today.tokens);
  const todaySub = $('usage-today-sub');
  if (todaySub) todaySub.textContent = today.turns + ' 轮 · ' + today.sessions + ' 个会话';

  const totalEl = $('usage-total');
  if (totalEl) totalEl.textContent = fmtTokens(totals.tokens ? totals.tokens.total : 0);
  const totalSub = $('usage-total-sub');
  if (totalSub) totalSub.textContent = totals.sessions + ' 个会话 · ' + fmtMinutes(totals.llmMs);

  const week = $('usage-week');
  if (week) {
    const max = Math.max(1, ...(data.week || []).map((d) => d.tokens));
    week.innerHTML = (data.week || []).map((d) => {
      const h = Math.max(3, Math.round((d.tokens / max) * 100));
      const cls = d.isToday ? ' usage-day today' : ' usage-day';
      return '<div class="' + cls + '" title="' + escapeHtml(d.key + ' · ' + fmtTokens(d.tokens)) + '">'
        + '<i style="height:' + h + '%"></i>'
        + '<small>' + escapeHtml(d.label) + '</small>'
        + '</div>';
    }).join('');
  }

  const models = $('usage-models');
  if (models) {
    const list = data.models || [];
    const max = Math.max(1, ...list.map((m) => m.tokens));
    models.innerHTML = list.length
      ? list.map((m) => '<div class="usage-model">'
        + '<span class="um-name">' + escapeHtml(m.model) + '</span>'
        + '<i style="width:' + Math.max(2, Math.round((m.tokens / max) * 100)) + '%"></i>'
        + '<b>' + fmtTokens(m.tokens) + '</b>'
        + '<small>' + m.sessions + ' 个会话</small>'
        + '</div>').join('')
      : '<p class="usage-empty">还没有可统计的模型调用。</p>';
  }

  const recent = $('usage-recent');
  if (recent) {
    recent.innerHTML = (data.recent || []).map((s) => (
      '<li class="usage-session" data-session="' + escapeHtml(s.id) + '" title="点击复制续接命令">'
      + '<b>' + escapeHtml(s.title) + '</b>'
      + '<small>' + escapeHtml(baseName(s.cwd) || '未知目录')
      + ' · ' + shortAgo(s.lastPromptAt) + ' · ' + fmtTokens(s.tokens) + '</small>'
      + '</li>'
    )).join('') || '<li class="usage-empty">最近没有会话。</li>';
  }

  const note = $('usage-note');
  if (note) note.textContent = data.note || '';
}

async function refreshUsage() {
  if (!window.hallAPI || !window.hallAPI.usage) return;
  try {
    const res = await window.hallAPI.usage();
    if (res && res.ok) {
      usageData = res;
      renderUsage(res);
    } else {
      const note = $('usage-note');
      if (note) note.textContent = (res && res.message) || '读不到用量数据。';
    }
  } catch {
    /* 用量面板打不开不影响主流程 */
  }
}

$('btn-usage')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!window.hallAPI || !window.hallAPI.openPanel) return;
  window.hallAPI.openPanel('usage', { anchor: anchorRect('btn-usage') });
});

$('btn-usage-refresh')?.addEventListener('click', () => refreshUsage());

document.addEventListener('click', (e) => {
  if (!usagePop || usagePop.hidden) return;
  if (e.target.closest('#usage-pop') || e.target.closest('#btn-usage')) return;
  usagePop.hidden = true;
});

$('usage-recent')?.addEventListener('click', async (e) => {
  const item = e.target.closest('.usage-session');
  if (!item) return;
  const id = item.dataset.session;
  if (!id || !window.hallAPI || !window.hallAPI.copyText) return;
  const res = await window.hallAPI.copyText('dsh tui --resume ' + id);
  showToast(res && res.ok ? '已复制续接命令，粘到终端就能接着聊' : '复制失败', 2400);
});

// -----------------------------------------------------------------------------
// 脚本钩子
// -----------------------------------------------------------------------------
let hookState = { hooks: [], events: [], presets: [], runs: [], max: 10, timeoutMs: 20000 };
let hooksLoaded = false;

function hookRunFor(id) {
  return (hookState.runs || []).find((r) => r.id === id) || null;
}

function renderHookRun(result) {
  if (!result) return '';
  const status = result.timedOut ? '超时' : result.code === 0 ? '成功' : '退出码 ' + result.code;
  const cls = result.timedOut || result.code !== 0 ? 'run-bad' : 'run-ok';
  return '<span class="' + cls + '">' + status + '</span> · ' + result.ms + 'ms';
}

function renderHooks() {
  const list = $('hook-list');
  const empty = $('hook-empty');
  if (!list) return;

  list.innerHTML = (hookState.hooks || []).map((h) => {
    const run = hookRunFor(h.id);
    return '<div class="hook-item" data-id="' + escapeHtml(h.id) + '">'
      + '<div class="hook-line">'
      + '<span class="hook-event">' + escapeHtml(hookEventLabel(h.event)) + '</span>'
      + '<code>' + escapeHtml(h.command) + '</code>'
      + '</div>'
      + '<div class="hook-actions">'
      + '<label class="hook-toggle"><input type="checkbox" data-act="toggle"'
      + (h.enabled ? ' checked' : '') + ' /><span>启用</span></label>'
      + '<button type="button" class="ghost" data-act="test">试跑</button>'
      + '<button type="button" class="ghost danger" data-act="remove">删除</button>'
      + '</div>'
      + '<p class="hook-run" data-run>' + renderHookRun(run) + '</p>'
      + '</div>';
  }).join('');

  if (empty) empty.hidden = (hookState.hooks || []).length > 0;
  renderPresets();
}

// 预设只是候选清单，点一下才写进配置。已添加的同命令预设置灰，避免重复。
function renderPresets() {
  const wrap = $('hook-presets');
  const box = $('hook-preset-list');
  if (!wrap || !box) return;
  const list = hookState.presets || [];
  if (!list.length) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const added = new Set((hookState.hooks || []).map((h) => h.command));
  box.innerHTML = list.map((p) => {
    const on = added.has(p.command);
    return '<button type="button" class="hook-preset' + (on ? ' added' : '') + '"'
      + ' data-preset="' + escapeHtml(p.id) + '" title="' + escapeHtml(p.command) + '"'
      + (on ? ' disabled' : '') + '>'
      + '<span class="hook-preset-top">'
      + '<span class="hook-preset-name">' + escapeHtml(p.name) + '</span>'
      + '<span class="hook-preset-event">' + escapeHtml(on ? '已添加' : hookEventLabel(p.event)) + '</span>'
      + '</span>'
      + '<span class="hook-preset-desc">' + escapeHtml(p.desc) + '</span>'
      + '</button>';
  }).join('');
}

function hookEventLabel(id) {
  const hit = (hookState.events || []).find((e) => e.id === id);
  return hit ? hit.label : id;
}

async function loadHooks(force = false) {
  if (!window.hallAPI || !window.hallAPI.hooksGet) return;
  if (hooksLoaded && !force) return;
  try {
    const res = await window.hallAPI.hooksGet();
    if (!res || !res.ok) return;
    hookState = res;
    hooksLoaded = true;
    const section = $('section-hooks');
    if (section && res.supported === false) section.hidden = true;
    const select = $('hook-event');
    if (select) {
      select.innerHTML = (res.events || []).map((ev) =>
        '<option value="' + escapeHtml(ev.id) + '" title="' + escapeHtml(ev.hint) + '">'
        + escapeHtml(ev.label) + '</option>'
      ).join('');
    }
    renderHooks();
  } catch {
    /* 钩子只是附加功能 */
  }
}

async function saveHooks(next, message) {
  if (!window.hallAPI || !window.hallAPI.hooksSave) return;
  const res = await window.hallAPI.hooksSave(next);
  const msg = $('hook-msg');
  if (!res || !res.ok) {
    if (msg) msg.textContent = (res && res.message) || '保存失败';
    return;
  }
  hookState = {
    ...hookState,
    hooks: res.hooks,
    events: res.events || hookState.events,
    presets: res.presets || hookState.presets,
    max: res.max || hookState.max,
  };
  renderHooks();
  if (msg) msg.textContent = message || '';
}

$('hook-preset-list')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-preset]');
  if (!btn || btn.disabled) return;
  const preset = (hookState.presets || []).find((p) => p.id === btn.dataset.preset);
  if (!preset) return;
  const msg = $('hook-msg');
  if ((hookState.hooks || []).length >= (hookState.max || 10)) {
    if (msg) msg.textContent = '最多 ' + (hookState.max || 10) + ' 条，先删一条。';
    return;
  }
  if ((hookState.hooks || []).some((h) => h.command === preset.command)) {
    if (msg) msg.textContent = '这条已经加过了。';
    return;
  }
  saveHooks(
    [...(hookState.hooks || []), { event: preset.event, command: preset.command, enabled: true }],
    '已添加「' + preset.name + '」，可以点试跑看看效果。'
  );
});

$('btn-hook-add')?.addEventListener('click', () => {
  const select = $('hook-event');
  const input = $('hook-command');
  const command = input ? input.value.trim() : '';
  const msg = $('hook-msg');
  if (!command) {
    if (msg) msg.textContent = '先写一条命令。';
    return;
  }
  if ((hookState.hooks || []).length >= (hookState.max || 10)) {
    if (msg) msg.textContent = '最多 ' + (hookState.max || 10) + ' 条，先删一条。';
    return;
  }
  const event = select ? select.value : 'done';
  saveHooks([...(hookState.hooks || []), { event, command, enabled: true }], '已添加，事件触发时会运行。');
  if (input) input.value = '';
});

$('hook-list')?.addEventListener('click', async (e) => {
  const item = e.target.closest('.hook-item');
  if (!item) return;
  const id = item.dataset.id;
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const kind = act.dataset.act;
  const hook = (hookState.hooks || []).find((h) => h.id === id);
  if (!hook) return;

  if (kind === 'remove') {
    saveHooks(hookState.hooks.filter((h) => h.id !== id), '已删除。');
    return;
  }
  if (kind === 'toggle') {
    // change 事件在 input 上，这里由下面的 change 监听处理
    return;
  }
  if (kind === 'test') {
    const msg = $('hook-msg');
    if (msg) msg.textContent = '正在试跑…';
    const res = await window.hallAPI.hooksTest(id);
    if (msg) msg.textContent = res && res.ok ? '试跑完成。' : ((res && res.message) || '试跑失败');
  }
});

$('hook-list')?.addEventListener('change', (e) => {
  const toggle = e.target.closest('[data-act="toggle"]');
  if (!toggle) return;
  const item = toggle.closest('.hook-item');
  if (!item) return;
  const id = item.dataset.id;
  const next = (hookState.hooks || []).map((h) => (h.id === id ? { ...h, enabled: toggle.checked } : h));
  saveHooks(next, toggle.checked ? '已启用。' : '已停用。');
});

if (window.hallAPI && window.hallAPI.onHooksResult) {
  window.hallAPI.onHooksResult((result) => {
    if (!result) return;
    hookState.runs = [result, ...(hookState.runs || []).filter((r) => r.id !== result.id)];
    const item = document.querySelector('.hook-item[data-id="' + result.id + '"]');
    if (item) {
      const run = item.querySelector('[data-run]');
      if (run) run.innerHTML = renderHookRun(result);
    }
    const box = $('hook-result');
    if (box) {
      box.hidden = false;
      const status = result.timedOut ? '超时' : '退出码 ' + result.code;
      box.innerHTML = '<div class="hook-result-head">' + escapeHtml(result.command)
        + ' · ' + status + ' · ' + result.ms + 'ms</div>'
        + '<pre>' + escapeHtml(result.output || '(没有输出)') + '</pre>';
    }
  });
}

// =============================================================================
// 招式库：屏幕以下整条
//
// DSH 是 WebContentsView，属于原生层，任何 DOM 都盖不住它 —— 所以抽屉只能长在
// 屏幕外面：打开时屏幕缩矮让出下面一整条，DSH 缩小但仍可见可用，不再隐藏。
// 左边是按「卡在哪」分组的列表，右边推荐常驻：列表本身很长，推荐藏起来等于没有。
// =============================================================================
const playsEl = $('plays');
// 招式库是独立窗口（见 hall/panels.js），不需要在这里做层级处理。
const playsSub = $('plays-sub');
const playsList = $('plays-list');
const playsReco = $('plays-reco');
const playsDetail = $('plays-detail');
const playsDetailTitle = $('plays-detail-title');
const playsDetailBody = $('plays-detail-body');
const btnPlaysReco = $('btn-plays-reco');
const btnPlaysClose = $('btn-plays-close');
const btnPlaysBack = $('btn-plays-back');
const btnPlaysCopy = $('btn-plays-copy');

let playsDetailId = null;
let recoSeq = 0;

/** 兜底最低高度：只防「屏幕几乎占满窗口」时算成 0 或负数，正常窗口用不到 */
const PLAYS_SHEET_MIN = 120;

/**
 * 把面板贴到「屏幕以下」：上边贴屏幕底边（盖住转轴 6px，不露缝），下边到窗口底。
 * 高度严格等于剩下的空间，不额外撑高 —— 撑高就会伸出窗口，底部内容反而看不到。
 *
 * 为什么用 getBoundingClientRect 而不是 CSS 写死：笔记本是居中 + 按窗口缩放的，
 * 屏幕高度还会随窗口变。写死 left/top 在别的窗口尺寸下一定对不上。
 */

function renderPlayList() {
  const all = window.HALL_PLAYS || [];
  const stages = window.HALL_PLAY_STAGES || [];
  const frag = document.createDocumentFragment();
  let count = 0;

  for (const stage of stages) {
    const items = all.filter((p) => p.stage === stage.id);
    if (!items.length) continue;

    const sec = document.createElement('div');
    sec.className = 'plays-stage';

    const head = document.createElement('div');
    head.className = 'plays-stage-head';
    const label = document.createElement('b');
    label.textContent = stage.label;
    const hint = document.createElement('span');
    hint.textContent = stage.hint;
    head.append(label, hint);
    sec.appendChild(head);

    for (const play of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'plays-item';
      btn.dataset.id = play.id;
      const title = document.createElement('b');
      title.textContent = play.title;
      const summary = document.createElement('span');
      summary.textContent = play.summary;
      btn.append(title, summary);
      sec.appendChild(btn);
      count += 1;
    }
    frag.appendChild(sec);
  }

  playsList.textContent = '';
  playsList.appendChild(frag);
  playsSub.textContent = count + ' 条';
}

/** 推荐栏的初始状态：给一句能立刻照做的提示，别留一块空的框 */
function resetReco() {
  playsReco.hidden = false;
  playsReco.textContent = '';
  const idle = document.createElement('div');
  idle.className = 'plays-reco-err';
  idle.textContent = '点上面的按钮，看看你现在卡在哪一步。';
  playsReco.appendChild(idle);
}

// 招式库现在是一个贴着工作台底边滑出的独立窗口：
// 笔记本不再上移，DSH 上半屏照常可见，也不会有原生视图压住抽屉。
function openPlays() {
  if (!playsEl || playsOpen) return;
  // 遮罩开着时先收掉（⌘J 能绕过遮罩），不然抽屉会盖在设置/指南上面
  if (settings && !settings.hidden) closeSettings();
  if (guideModal && !guideModal.hidden) closeGuide();
  if (helpModal && !helpModal.hidden) closeHelp();
  playsOpen = true;
  if (window.hallAPI && window.hallAPI.openPanel) {
    const r = slot ? slot.getBoundingClientRect() : null;
    window.hallAPI.openPanel('plays', {
      slot: r ? { x: r.left, y: r.top, width: r.width, height: r.height } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    });
  }
}

function closePlays() {
  if (!playsOpen) return;
  playsOpen = false;
  if (window.hallAPI && window.hallAPI.closePanel) {
    window.hallAPI.closePanel('plays');
  }
}

function togglePlays() {
  if (playsOpen) closePlays();
  else openPlays();
}

async function openPlayDetail(id) {
  const play = (window.HALL_PLAYS || []).find((p) => p.id === id);
  if (!play) return;
  playsDetailId = id;
  playsDetailTitle.textContent = play.title;
  playsDetailBody.textContent = '读取中…';
  playsDetailBody.dataset.raw = '';
  playsDetail.hidden = false;

  const res = await window.hallAPI.playText(id);
  if (playsDetailId !== id) return; // 期间换了别的招式
  if (!res || !res.ok) {
    playsDetailBody.textContent = (res && res.message) || '读不到这条招式。';
    return;
  }
  // html 由主进程的迷你 Markdown 渲染，已经转义过
  playsDetailBody.innerHTML = res.html;
  playsDetailBody.dataset.raw = res.text || '';
  // 正文里的第一个代码块是可粘贴的提示词模版，复制按钮只复制它
  playsDetailBody.dataset.prompt = res.prompt || '';
  playsDetailBody.scrollTop = 0;
  if (btnPlaysCopy) btnPlaysCopy.textContent = res.prompt ? '复制提示词' : '复制正文';
}

function closePlayDetail() {
  playsDetailId = null;
  if (playsDetail) playsDetail.hidden = true;
}

async function copyCurrentPlay() {
  // 优先复制提示词模版：整篇正文是给人看的说明，粘给 AI 没有用
  const prompt = (playsDetailBody && playsDetailBody.dataset.prompt) || '';
  const raw = (playsDetailBody && playsDetailBody.dataset.raw) || '';
  const payload = prompt || raw;
  if (!payload) return;
  const res = await window.hallAPI.copyText(payload);
  if (res && res.ok) {
    btnPlaysCopy.textContent = '已复制 · 去粘贴';
    btnPlaysCopy.classList.add('is-done');
    setTimeout(() => {
      btnPlaysCopy.textContent = prompt ? '复制提示词' : '复制正文';
      btnPlaysCopy.classList.remove('is-done');
    }, 2200);
  } else {
    showToast('复制失败：' + ((res && res.message) || '未知原因'), 3200);
  }
}

// -----------------------------------------------------------------------------
// 推荐
//
// 先本地打分（0 成本、立刻出）；只有本地一个关键词都没命中，才去叫模型。
// 模型那边是选择题，候选固定 10 个，不容易跑偏，但要多等一两秒。
// -----------------------------------------------------------------------------
function localRecommend(signals) {
  const titles = ((signals && signals.recent) || []).map((s) => s.title || '').join(' ');
  const files = ((signals && signals.changed) || []).join(' ');
  const stack = ((signals && signals.stack) || []).join(' ');
  const haystack = (titles + ' ' + files + ' ' + stack).toLowerCase();

  const scored = (window.HALL_PLAYS || []).map((play) => {
    let score = 0;
    const why = [];
    for (const trigger of play.triggers || []) {
      const needle = String(trigger).toLowerCase();
      if (needle && haystack.includes(needle)) {
        score += 4;
        why.push('提到「' + trigger + '」');
      }
    }
    if (score > 0 && files) score += 0.5;
    return { play, score, why: why.slice(0, 2) };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((item) => item.score > 0).slice(0, 3);
  return { items: top, best: top.length ? top[0].score : 0 };
}

function renderReco(items, label) {
  playsReco.hidden = false;
  playsReco.textContent = '';

  const head = document.createElement('div');
  head.className = 'plays-reco-head';
  head.textContent = label;
  playsReco.appendChild(head);

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'plays-reco-err';
    empty.textContent = '这次没看出你在做哪一步。直接按「卡在哪」往下找也行。';
    playsReco.appendChild(empty);
    return;
  }

  items.forEach((item, index) => {
    const play = item.play;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'plays-reco-item';
    btn.dataset.id = play.id;

    const rank = document.createElement('span');
    rank.className = 'rank';
    rank.textContent = index + 1;

    const title = document.createElement('span');
    title.textContent = play.title;

    const why = document.createElement('span');
    why.className = 'why';
    why.textContent = (item.why && item.why[0]) || '';

    btn.append(rank, title, why);
    playsReco.appendChild(btn);
  });
}

function recoError(message) {
  playsReco.hidden = false;
  playsReco.textContent = '';
  const head = document.createElement('div');
  head.className = 'plays-reco-head';
  head.textContent = '推荐';
  const err = document.createElement('div');
  err.className = 'plays-reco-err';
  err.textContent = message;
  playsReco.append(head, err);
}

async function runRecommend() {
  const seq = ++recoSeq;
  btnPlaysReco.disabled = true;
  btnPlaysReco.classList.add('is-busy');
  playsReco.hidden = false;
  playsReco.textContent = '看看你在做什么…';

  try {
    const signals = await window.hallAPI.playSignals();
    if (seq !== recoSeq) return;

    const local = localRecommend(signals);
    if (local.items.length) {
      renderReco(local.items, '从你正在做的事推的（本地判断）');
      return;
    }

    // 本地一个都没对上，才花钱问模型
    playsReco.textContent = '本地没看出线索，让模型想想…';
    const options = (window.HALL_PLAYS || []).map((p) => ({
      id: p.id,
      title: p.title,
      stage: p.stage,
      summary: p.summary,
    }));
    const res = await window.hallAPI.recommend({
      sessions: (signals.recent || []).map((s) => s.title).filter(Boolean).slice(0, 5),
      stack: (signals.stack || []).slice(0, 10),
      changed: (signals.changed || []).slice(0, 12),
      options,
    });
    if (seq !== recoSeq) return;

    if (!res || !res.ok) {
      recoError((res && res.message) || '模型没给出结果');
      return;
    }

    const picked = (res.picks || [])
      .map((pick) => {
        const play = (window.HALL_PLAYS || []).find((p) => p.id === pick.id);
        return play ? { play, why: [pick.why || ''] } : null;
      })
      .filter(Boolean);

    renderReco(picked, '模型从你正在做的事里挑的');
    if (!picked.length) recoError('模型也没给出可用的建议，往下自己挑一条吧。');
  } catch (err) {
    recoError('推荐失败：' + err.message);
  } finally {
    if (seq === recoSeq) {
      btnPlaysReco.disabled = false;
      btnPlaysReco.classList.remove('is-busy');
    }
  }
}

if (playsEl) {
  if (btnPlaysClose) btnPlaysClose.addEventListener('click', closePlays);
  if (btnPlaysBack) btnPlaysBack.addEventListener('click', closePlayDetail);
  if (btnPlaysCopy) btnPlaysCopy.addEventListener('click', copyCurrentPlay);
  if (btnPlaysReco) btnPlaysReco.addEventListener('click', runRecommend);

  playsList.addEventListener('click', (e) => {
    const btn = e.target.closest('.plays-item');
    if (btn && btn.dataset.id) openPlayDetail(btn.dataset.id);
  });

  playsReco.addEventListener('click', (e) => {
    const btn = e.target.closest('.plays-reco-item');
    if (btn && btn.dataset.id) openPlayDetail(btn.dataset.id);
  });

  const btnPlays = $('btn-plays');
  if (btnPlays) btnPlays.addEventListener('click', togglePlays);
}

// 静态文案里的 ⌘ 换成当前平台的写法（指南、顶栏 title 都在 document 里）
localizeShortcuts(document.body);
