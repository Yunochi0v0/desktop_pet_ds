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

// 帮助页里写死的 ⌃⌥H / ⌃⌥P 要按平台显示：Windows 用户该看到 Ctrl+Alt+H。
if (window.PlatformKeys && typeof window.PlatformKeys.localizeShortcuts === 'function') {
  window.PlatformKeys.localizeShortcuts(document.body, IS_MAC);
}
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
const btnCopyLogin = $('btn-copy-login');
let loginAuthorizeUrl = '';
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
  // 切到设置 / 团队 / 登录页时整个工作台被 hidden，slot 量出来是 0×0。
  // 这个 0 不能上报：主进程会把「最后一个有效矩形」覆盖成 0，
  // 原生视图随之缩成 0×0，诊断里就成了「尺寸异常 0×0」。
  // 真正的隐藏交给 hall:set-dsh-visible（applyDshVisibility），别再靠尺寸。
  if (r.width < 2 || r.height < 2) return;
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
  // 视图露不露由「当前页 + 遮罩」决定，别等第一次切页才对齐
  applyDshVisibility();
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
    pill: 'WORKING',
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
  paintStatusLabel();
}

// 状态栏只讲三件事：有人在等批准、DSH 在干活、还是闲着。
// 批准优先，其次看 DSH 的 work，其余（eat / sleep / 未知）一律算空闲。
let hallApprovalPending = 0;

function statusLabel() {
  if (hallApprovalPending > 0) return '请求批准';
  return currentState === 'work' ? '工作' : '空闲';
}

function paintStatusLabel() {
  const label = statusLabel();
  const pill = $('state-pill');
  const pillText = pill && pill.querySelector('b');
  if (pillText) pillText.textContent = label;
  const meta = $('meta-state');
  if (meta) meta.textContent = label;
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
  if (window.hallAPI.onPetAlert) {
    window.hallAPI.onPetAlert((text) => {
      if (text) window.alert(text);
    });
  }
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
// 开机动画：登录页 → 工作台之间的一次 CRT 上电
// 一条亮线先拉满，整屏纵向展开，三行状态逐行点亮，最后淡出露出工作台。
// 只在「还没进过工作台」时播一次；退出登录会把它重置，重新登录再播。
// -----------------------------------------------------------------------------
let bootPlayed = false;
let bootTimers = [];

function clearBootTimers() {
  bootTimers.forEach((t) => clearTimeout(t));
  bootTimers = [];
}

function playBoot(done) {
  const after = typeof done === 'function' ? done : () => {};
  const el = $('wb-boot');
  if (!el) {
    after();
    return;
  }

  clearBootTimers();
  const lines = Array.from(el.querySelectorAll('#boot-lines span'));
  el.hidden = false;
  el.classList.remove('is-open', 'is-out');
  lines.forEach((line) => line.classList.remove('is-on'));

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    after();
    el.hidden = true;
    return;
  }

  // 两帧之后再展开：先让浏览器把「压成一条线」的状态画出来
  requestAnimationFrame(() => {
    requestAnimationFrame(() => el.classList.add('is-open'));
  });

  bootTimers.push(setTimeout(() => { if (lines[0]) lines[0].classList.add('is-on'); }, 380));
  bootTimers.push(setTimeout(() => { if (lines[1]) lines[1].classList.add('is-on'); }, 520));
  bootTimers.push(setTimeout(() => { if (lines[2]) lines[2].classList.add('is-on'); }, 660));
  bootTimers.push(setTimeout(after, 1000));
  bootTimers.push(setTimeout(() => el.classList.add('is-out'), 1040));
  bootTimers.push(setTimeout(() => {
    el.hidden = true;
    el.classList.remove('is-open', 'is-out');
    lines.forEach((line) => line.classList.remove('is-on'));
    bootTimers = [];
  }, 1380));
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

  // 版本差太远时工作台的按钮会「点了没反应」。不拦连接，但常驻一条横幅，
  // 让人知道该升级，而不是以为工作台坏了。
  const compat = payload && payload.compat;
  const compatBar = $('dsh-compat');
  const compatText = $('dsh-compat-text');
  if (compatBar && compatText) {
    const warn = Boolean(compat && compat.known && !compat.ok);
    compatBar.hidden = !warn;
    if (warn) compatText.textContent = compat.message;
  }

  // 登录页也要跟着变：blocked 时它整页换成「先关掉 DSH」的提示
  if (status === 'blocked') {
    dshBlocked = true;
    dshBlockedMessage = message;
    paintBlockedLogin(message);
  } else if (dshBlocked) {
    dshBlocked = false;
    clearBlockedLogin();
  }

  const signal = $('dsh-signal');
  if (signal) {
    signal.dataset.tone = status === 'ready' ? 'ready' : (status === 'loading' ? 'busy' : 'warn');
    signal.textContent = status === 'ready'
      ? 'DSH ONLINE'
      : (status === 'loading'
        ? (starting ? 'DSH STARTING' : 'DSH LINKING')
        : (status === 'blocked' ? 'DSH BUSY' : 'DSH OFFLINE'));
  }

  if (status === 'ready') {
    placeholder.hidden = true;
    const box = $('workbench');
    if (box) box.hidden = false;
    if (window.t76) {
      // 第一次进工作台：先走一遍开机动画，结束再切页
      if (!bootPlayed && !window.t76.entered) {
        bootPlayed = true;
        playBoot(() => window.t76.show('work'));
      } else {
        window.t76.show('work');
      }
    }
    return;
  }

  const box = $('workbench');
  if (box) box.hidden = true;

  // 已经进过工作台又掉线：留在工作页用占位区提示；否则回登录页。
  // 例外：missing（本机没装 DSH）必须留在工作页 —— 安装引导和下载按钮都在
  // 工作页的占位区里。以前这里一律回登录页，第一次打开的人只看到登录卡，
  // 「跳过」也只是把登录卡藏掉，仍然没有入口，等于死路。
  if (window.t76) {
    const toWork = window.t76.entered || status === 'missing';
    window.t76.show(toWork ? 'work' : 'login', { entered: Boolean(window.t76.entered) });
  }

  placeholder.hidden = false;
  phBtn.hidden = false;
  phBtn.dataset.mode = 'login';
  phBtn2.hidden = false;

  if (status === 'loading') {
    phTitle.textContent = starting ? '正在启动 DSH…' : '正在连接 DSH…';
    phDesc.textContent = starting
      ? '用你自己的登录态拉起工作台，通常几秒'
      : (url || '等待地址');
    phBtn.hidden = true;
    if (window.t76) window.t76.log(starting ? '启动 dsh web…' : '连接 DSH…');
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

  // 用户自己开着 DSH 桌面端：两边共用一份 ~/.dsh，会互相踩。
  // 不要显示成「连接失败」——那会让人以为装坏了，实际只要关掉 DSH。
  if (status === 'blocked') {
    phTitle.textContent = '先把 DSH 关掉';
    phDesc.textContent = message
      || 'DeepSeek Harness 正在运行，它和工作台共用同一份配置。'
        + '请先完全退出 DSH（菜单或托盘退出，或关掉运行它的终端），再回来点下面的按钮。';
    phBtn.textContent = '我已关闭，重试';
    phBtn.dataset.mode = 'recheck';
    phBtn.hidden = false;
    phBtn.disabled = false;
    phBtn2.hidden = true;
    return;
  }

  if (status === 'error') {
    phTitle.textContent = '连接失败';
    phDesc.textContent = (message || '检查地址后重试')
      + ' 打开设置里的「连接诊断」可以看到具体原因。';
    phBtn.textContent = '打开诊断';
    // 以前这里没改 dataset.mode，按钮还停在顶部的 'login'，点一下
    // 又回登录页，诊断页永远到不了。
    phBtn.dataset.mode = 'settings';
    phBtn.hidden = false;
    phBtn.disabled = false;
    phBtn2.hidden = false;
    phBtn2.textContent = '重新检查';
    return;
  }

  if (autoStart) {
    phTitle.textContent = '工作台还没起来';
    phDesc.textContent = 'Press the button below, or paste a dsh web address';
  } else {
    phTitle.textContent = 'CONNECT YOUR DSH';
    phDesc.textContent = 'Run dsh web --no-open in a terminal and paste the token URL';
  }
  phBtn.textContent = '打开设置';
  phBtn.dataset.mode = 'settings';
  phBtn.hidden = false;
  phBtn.disabled = false;
  phBtn2.hidden = false;
  phBtn2.textContent = '重新检查';
}

if (window.hallAPI) {
  window.hallAPI.onDshStatus(applyDshStatus);
  window.hallAPI.getConfig().then((c) => {
    if (!c) return;
    currentUrl = c.dshUrl || '';
    if (typeof c.autoStart === 'boolean') autoStart = c.autoStart;
    if (c.backend && c.backend.name) backendMeta = c.backend;
    const versionEl = $('login-version');
    if (versionEl && c.version) versionEl.textContent = 'v' + c.version;
    // 冷启动先留黑屏给开机动画：DSH 很快就 ready 的话，不要在登录页闪一下。
    setTimeout(() => {
      if (bootPlayed) return;
      if (window.t76 && window.t76.page === 'work') return;
      if (document.body.dataset.dsh !== 'unconfigured') return;
      applyDshStatus({ status: 'unconfigured', url: currentUrl, autoStart });
    }, 700);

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
// DSH 桌面端开着时，工作台连不上（两边抢同一份 ~/.dsh）。
// 这时登录页要换成「先关掉它」的提示，而不是让用户以为登录坏了。
let dshBlocked = false;
let dshBlockedMessage = '';
const BLOCKED_HINT = '工作台和 DSH 共用同一份 ~/.dsh，不能同时开。';

function resetLoginUi() {
  loggingIn = false;
  btnOnboardLogin.disabled = false;
  // 英文的 SIGN IN 让中文用户以为这里不是「网页登录」，Windows 上尤其明显：
  // 他们看到下面有「DSH 地址」输入框，就直接去填地址了。
  btnOnboardLogin.textContent = dshBlocked ? '我已关闭，重试' : '用 DeepSeek 账号登录';
  loginHintText.textContent = dshBlocked ? BLOCKED_HINT : LOGIN_HINT_DEFAULT;
  btnCancelLogin.hidden = true;
  btnCopyLogin.hidden = true;
  loginAuthorizeUrl = '';
}

const ONBOARD_TITLE = '先连上你的 DeepSeek Harness';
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

function paintBlockedLogin(message) {
  setOnboardEyebrow('连接被占用');
  setOnboardCopy(
    '先把 DSH 关掉',
    message || 'DeepSeek Harness 正在运行，它和工作台共用同一份配置。'
      + '请先完全退出 DSH（菜单或托盘退出，或关掉运行它的终端），再回来点下面的按钮。',
    '关掉 DSH 后点下面的按钮，工作台会重新连接；不会再动你已经登录好的账号。'
  );
  btnOnboardLogin.disabled = false;
  btnOnboardLogin.textContent = '我已关闭，重试';
  loginHintText.textContent = BLOCKED_HINT;
  btnCancelLogin.hidden = true;
  // 「登录 / 填地址」两条路这时候都不该露，先把遮住它们的按钮收掉
  onboardDivider.hidden = true;
  onboardField.hidden = true;
  onboardActions.hidden = true;
  const log = $('login-log');
  if (log) log.textContent = '> DSH OCCUPIED\n> 请先退出 DeepSeek Harness';
}

function clearBlockedLogin() {
  showOnboardPanels();
  resetLoginUi();
  const log = $('login-log');
  if (log) log.textContent = '> AWAITING INPUT';
}

function retryBlockedDsh() {
  if (!window.hallAPI || btnOnboardLogin.disabled) return;
  btnOnboardLogin.disabled = true;
  btnOnboardLogin.textContent = '正在检查…';
  const log = $('login-log');
  if (log) log.textContent = '> RECHECKING…';
  // 结果由 hall:dsh-status 推回来（blocked / loading / ready 都会重绘登录页）
  Promise.resolve(window.hallAPI.recheckBackend())
    .catch(() => {})
    .finally(() => {
      setTimeout(() => {
        btnOnboardLogin.disabled = false;
      }, 1200);
    });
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
  setOnboardCopy('ACCOUNT CONNECTED', '', CLEANUP_FOOT);
}

// 遮罩能叠着开（设置 → 指南、设置 → 使用说明），所以用计数：
// 只有最后一个遮罩关掉时才把 DSH 放回来，否则关掉上层会把下层一起露穿。
let dshSuppressCount = 0;

// 招式库是独立窗口（系统层级），会盖在设置/使用指南这些页内遮罩上面。
// 状态提前声明，让下面的 openSettings/openGuide 能在定义处直接关掉它。
let playsOpen = false;

// DSH 原生视图什么时候该露，只有两个条件同时成立：
//   1. 当前是工作台页（设置 / 团队 / 插件 / 帮助 / 登录 都不该露）；
//   2. 没有页内遮罩压着（首次引导那层）。
// 之前只判断了第 2 条，切到设置页时视图没被明确隐藏，
// 只能等 slot 缩成 0×0 被动消失 —— 于是诊断里出现「尺寸异常 0×0」（D82）。
function applyDshVisibility() {
  const onWorkPage = !window.t76 || window.t76.page === 'work';
  setDshVisible(onWorkPage && dshSuppressCount === 0);
}

function suppressDsh() {
  dshSuppressCount += 1;
  applyDshVisibility();
}

function restoreDsh() {
  if (dshSuppressCount <= 0) return;
  dshSuppressCount -= 1;
  applyDshVisibility();
}

// 路由切页（ui-router 派发）→ 重新决定原生视图露不露
document.addEventListener('t76:page', () => applyDshVisibility());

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
  // 阻塞态下重新进这个页面，别把「先关掉 DSH」冲掉
  if (dshBlocked) paintBlockedLogin(dshBlockedMessage);
  setTimeout(() => apiKeyInput.focus(), 60);
}

function hideOnboard() {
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
  loginHintText.textContent = 'Opening the DSH login page; returns automatically after approval';
  btnCancelLogin.hidden = false;
  btnCopyLogin.hidden = true;
  loginAuthorizeUrl = '';
  onboardMsg.className = 'onboard-msg';
  onboardMsg.textContent = '';

  const res = await window.hallAPI.startLogin();
  loggingIn = false;

  if (res && res.ok) {
    onboardMsg.className = 'onboard-msg ok';
    onboardMsg.textContent = res.needsRestart
      ? 'DSH 已登录。重启服务后生效。'
      : 'DSH 已登录，正在连接工作台…';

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
btnOnboardLogin.addEventListener('click', () => {
  if (dshBlocked) {
    retryBlockedDsh();
    return;
  }
  startAccountLogin();
});
btnCancelLogin.addEventListener('click', () => {
  if (window.hallAPI) window.hallAPI.cancelLogin();
});
if (btnCopyLogin) {
  btnCopyLogin.addEventListener('click', async () => {
    if (!loginAuthorizeUrl || !window.hallAPI) return;
    const res = await window.hallAPI.copyText(loginAuthorizeUrl);
    loginHintText.textContent = res && res.ok
      ? '登录链接已复制，粘到浏览器打开即可。'
      : '复制失败，请重试。';
  });
}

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
$('btn-onboard-skip').addEventListener('click', () => {
  hideOnboard();
  // 没装 DSH 时登录卡本身解决不了问题：跳过就把人送到工作页的安装引导。
  if (document.body.dataset.dsh === 'missing' && window.t76) window.t76.show('work');
});
apiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveApiKey();
});
$('btn-open-key').addEventListener('click', () => {
  // 走 closeSettings 而不是直接 hidden：要把它那一层 DSH 抑制一起还回去，
  // 顺手清掉 body 上的 settings-open。
  closeSettings();
  showOnboard();
});

// -----------------------------------------------------------------------------
// 账号：退出登录（断开 DSH，回到登录界面）
// 只删账号 grant，不动 refs 里的 API Key；DSH 进程和视图一起收掉。
// -----------------------------------------------------------------------------
let signOutArmTimer = 0;

async function refreshAccount() {
  if (!window.hallAPI || !window.hallAPI.getOnboarding) return;
  const stateEl = $('account-state');
  const btn = $('btn-sign-out');
  const note = $('account-note');
  if (!stateEl || !btn) return;
  try {
    const o = await window.hallAPI.getOnboarding();
    const hasAccount = Boolean(o && o.hasAccount);
    const hasKey = Boolean(o && o.hasApiKey);
    stateEl.textContent = hasAccount
      ? (hasKey ? '账号已连接 · 另存有 API Key' : '账号已连接')
      : (hasKey ? '账号未连接 · 当前使用 API Key' : '账号未连接');
    stateEl.dataset.tone = hasAccount ? 'on' : '';
    btn.hidden = !hasAccount;
    if (note) note.hidden = !hasAccount;
  } catch (err) {
    // 读不到凭证不影响设置页其余功能
  }
}

const btnSignOut = $('btn-sign-out');
if (btnSignOut) {
  btnSignOut.addEventListener('click', async () => {
    if (!window.hallAPI || btnSignOut.disabled) return;

    // 第一次点只是上膛，4 秒内再点一次才真退出
    if (!signOutArmTimer) {
      btnSignOut.dataset.armed = '1';
      btnSignOut.textContent = '确认退出？';
      signOutArmTimer = setTimeout(() => {
        signOutArmTimer = 0;
        btnSignOut.dataset.armed = '';
        btnSignOut.textContent = '退出登录';
      }, 4000);
      return;
    }
    clearTimeout(signOutArmTimer);
    signOutArmTimer = 0;
    btnSignOut.dataset.armed = '';
    btnSignOut.disabled = true;
    btnSignOut.textContent = '正在断开…';

    const res = await window.hallAPI.signOut();
    btnSignOut.disabled = false;
    btnSignOut.textContent = '退出登录';

    if (!res || !res.ok) {
      settingsMsg.textContent = (res && res.message) || '退出失败';
      return;
    }

    // 收起设置、回登录页、允许重新登录时再播一次开机动画
    settingsMsg.textContent = '';
    document.body.classList.remove('settings-open');
    bootPlayed = false;
    if (window.t76 && window.t76.reset) {
      window.t76.reset();
    } else if (window.t76) {
      window.t76.show('login');
    }
    applyDshStatus({ status: 'unconfigured', autoStart, url: '' });
    showOnboard();
    setOnboardEyebrow('连接已断开');
    onboardMsg.className = 'onboard-msg ok';
    onboardMsg.textContent = '已退出 DeepSeek 账号，DSH 连接已断开。';
  });
}

// 应用级退出：Windows 没有 Mac 的托盘，设置里必须有一个能关掉整个应用的入口。
const btnQuitApp = $('btn-quit-app');
if (btnQuitApp) {
  btnQuitApp.addEventListener('click', () => {
    if (!window.hallAPI || !window.hallAPI.quitApp) return;
    if (!window.confirm('退出 Desktop Pet？桌宠和工作台都会关闭。')) return;
    btnQuitApp.disabled = true;
    btnQuitApp.textContent = '正在退出…';
    window.hallAPI.quitApp().catch(() => {
      btnQuitApp.disabled = false;
      btnQuitApp.textContent = '退出 Desktop Pet';
    });
  });
}

if (window.hallAPI) {
  window.hallAPI.onLoginStatus((status) => {
    if (!status) return;
    if (status.phase === 'waiting') {
      btnOnboardLogin.textContent = '等待授权…';
      if (status.authorizeUrl) loginAuthorizeUrl = status.authorizeUrl;
      if (status.browserFailed) {
        // Windows 上安全软件可能拦掉 shell.openExternal。
        // 不中断登录，改成给一条可复制的链接。
        loginHintText.textContent = '浏览器没能自动打开，请点右侧「复制登录链接」手动打开。';
      } else {
        loginHintText.textContent = '已打开浏览器，完成授权后这里会自动继续';
      }
      btnCopyLogin.hidden = !loginAuthorizeUrl;
    } else if (status.phase === 'exchanging') {
      btnOnboardLogin.textContent = '正在写入…';
      loginHintText.textContent = '已授权，正在保存凭证…';
      btnCancelLogin.hidden = true;
      btnCopyLogin.hidden = true;
    } else if (status.phase === 'saved') {
      // 到这一步凭证已经落盘，接下来是主进程停旧服务、起新服务。
      // 按钮停在「正在写入…」会让人以为卡住了。
      btnOnboardLogin.textContent = '登录成功';
      loginHintText.textContent = status.needsRestart
        ? '账号已保存，重启应用后生效'
        : '账号已保存，正在重启 DSH…';
      btnCancelLogin.hidden = true;
      btnCopyLogin.hidden = true;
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
  // 招式库是独立视图，压在设置上面会挡住半个表单 —— 先收掉
  closePlays();
  urlInput.value = currentUrl;
  autoStartEl.checked = autoStart;
  urlInput.disabled = autoStart;
  settingsMsg.textContent = '';
  if (window.t76) window.t76.show('settings');
  else settings.hidden = false;
  loadHooks();
  refreshPersona();
  refreshDiagnostics();
  refreshAccount();
  setTimeout(() => urlInput.focus({ preventScroll: true }), 30);
}

autoStartEl.addEventListener('change', () => {
  urlInput.disabled = autoStartEl.checked;
  if (!autoStartEl.checked) urlInput.focus();
});

function closeSettings() {
  if (window.t76 && window.t76.page === 'settings') {
    window.t76.show('work');
    return;
  }
  if (settings.hidden) return;
  settings.hidden = true;
  document.body.classList.remove('settings-open');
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
    if (window.t76) window.t76.show('settings');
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
  if (phBtn.dataset.mode === 'login' && window.t76) {
    window.t76.show('login');
    return;
  }
  if (phBtn.dataset.mode === 'recheck') {
    // 后端会重新扫一遍进程；结果通过 hall:dsh-status 推回来
    phBtn.disabled = true;
    phBtn.textContent = '正在重新检查…';
    Promise.resolve(window.hallAPI.recheckBackend())
      .catch(() => {})
      .finally(() => {
        setTimeout(() => {
          phBtn.disabled = false;
        }, 1200);
      });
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
  if (v.hidden) return ['隐藏中（不在工作台页）', ''];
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
    diagState.textContent = data.status === 'ready' ? 'CONNECTED' : (data.status || '—');
    diagState.classList.toggle('on', data.status === 'ready');
  }

  if (diagGrid) {
    const view = diagViewLabel(data.dshView);
    diagGrid.innerHTML = [
      diagRow('dsh 路径',
        data.dshBin || ('未找到' + (data.dshTried ? '（试过 ' + data.dshTried + ' 处）' : '')),
        data.dshBinExists ? 'good' : 'bad'),
      diagRow('dsh 版本', data.dshVersion || '未知'),
      diagRow(
        '版本适配',
        (data.dshCompat && data.dshCompat.message) || '未检查',
        data.dshCompat && data.dshCompat.ok ? 'good' : 'bad'
      ),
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
    // 开了记忆、但工作台内人格没启用：AGENTS.md 里没有记忆块的位置
    if (on && personaInfo && personaInfo.level === 'off' && memoryList) {
      memoryList.hidden = false;
      memoryList.innerHTML = '<span class="memory-empty">先在上面启用「工作台内人格」，记忆才有地方写。</span>';
    } else {
      memoryList.hidden = true;
    }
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

  // 工作台内人格不再让用户选档位（D81）：沿用文件里已经存的值，
  // 没写过就用上次的档位，避免把用户之前选的「完整」悄悄降成「轻量」。
  wsa.scope = info.scope;
  wsa.level = info.level !== 'off' ? info.level : (info.lastLevel || 'tone');
  syncPersonaWizard(info);

  if (on && info.present) {
    personaNote.innerHTML = '已写入 <code>' + info.fileName + '</code> 第 '
      + info.startLine + '–' + info.endLine + ' 行 · ' + info.bytes + ' 字节';
  } else if (on) {
    personaNote.textContent = '已开启，但还没检测到托管块，重开一次设置试试。';
  } else {
    personaNote.innerHTML = '写进这个文件夹的 <code>AGENTS.md</code>，Cursor、Claude Code 等工具也会读到。关掉就会移除。';
  }

  if (memoryEnabled) memoryEnabled.disabled = !on;
  renderPetWsList();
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
    // 团队开关可能在这期间被切过，导入按钮的可用状态跟着重算
    applyPersonaGuard();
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

// ---- 工作台内人格：三步向导（D80）----
// 步骤 1/2 只改本地选择，点「确认启用」才真的写文件。
const wsa = { step: 1, level: 'tone', scope: 'team' };

function showWsaStep(n) {
  const root = $('wsa-wizard');
  if (!root || n < 1 || n > 3) return;
  wsa.step = n;
  root.dataset.step = String(n);
  for (const sec of root.querySelectorAll('.wz-step')) {
    sec.hidden = Number(sec.dataset.step) !== n;
  }
  for (const dot of root.querySelectorAll('.wz-dot')) {
    dot.classList.toggle('is-on', Number(dot.dataset.dot) <= n);
  }
}

function syncPersonaWizard(info) {
  const wiz = $('wsa-wizard');
  const done = $('wsa-done');
  if (!wiz || !done) return;
  const on = Boolean(info && info.level !== 'off');
  wiz.hidden = on;
  done.hidden = !on;
  if (!on) showWsaStep(wsa.step);

  const full = (info && info.workspace) || '';
  const short = full.split('/').filter(Boolean).pop() || full || '当前工作区';
  const summary = $('wsa-summary');
  if (summary) {
    summary.textContent = `把人格写进 ${short} 的 AGENTS.md。`;
  }
  const doneText = $('persona-done-text');
  if (doneText) {
    doneText.textContent = info && info.present
      ? ` · 已写入 ${info.fileName} 第 ${info.startLine}–${info.endLine} 行`
      : '';
  }
}

$('wsa-next-1')?.addEventListener('click', () => showWsaStep(2));
$('wsa-next-2')?.addEventListener('click', () => {
  // 进确认页前清掉上一次的提示，避免「已移除」跟着跑到现在
  if (personaMsg) {
    personaMsg.textContent = '';
    personaMsg.classList.remove('ok');
  }
  syncPersonaWizard(personaInfo);
  showWsaStep(3);
});
$('wsa-prev-2')?.addEventListener('click', () => showWsaStep(1));
$('wsa-prev-3')?.addEventListener('click', () => showWsaStep(2));
$('wsa-confirm')?.addEventListener('click', () => {
  void setPersona(wsa.level, wsa.scope);
});
$('wsa-disable')?.addEventListener('click', () => {
  // 关掉之后回到第一步，别把「已移除」的提示留在第 3 步
  wsa.step = 1;
  void setPersona('off');
});
$('wsa-reopen')?.addEventListener('click', () => {
  const done = $('wsa-done');
  const wiz = $('wsa-wizard');
  if (done) done.hidden = true;
  if (wiz) wiz.hidden = false;
  showWsaStep(1);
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
  if (petWsList && !petWsList.hidden) {
    if (!e.target.closest('#pet-ws-list') && !e.target.closest('#btn-pet-persona-workspace')) {
      petWsList.hidden = true;
    }
  }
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
// 人格系统 · 桌宠模式人格（四步向导）+ 记忆 / 情感（D79/D80）
//
// 步骤：1 选角色 → 2 记忆/情感 → 3 选工作区 → 4 确认
// 前一步没点「下一步」，后一步不会出现；点下一步就把上一步收起来。
// 记忆卡只在桌宠模式人格启用后出现（用户要求，不预先占位）。
// -----------------------------------------------------------------------------
const petPersonaModel = $('pet-persona-model');
const petPersonaMemory = $('pet-persona-memory');
const petPersonaMsg = $('pet-persona-msg');
const psMemoryCard = $('ps-memory');
const btnMemoryToPet = $('btn-memory-to-pet');
const memorySyncNote = $('memory-sync-note');
const affectionEnabled = $('affection-enabled');
const affectionStateEl = $('affection-state');
const affectionMsgEl = $('affection-msg');

const petPersonaLevels = $('pet-persona-levels');
const petPersonaWorkspaceBtn = $('btn-pet-persona-workspace');
const petPersonaWsName = $('pet-persona-workspace-name');
const petWsHint = $('pet-persona-ws-hint');
const petWsList = $('pet-ws-list');

const wsp = { step: 1, modelId: '', memory: false, level: 'full' };
let petPersonaState = {
  enabled: false, modelId: '', modelName: '', importMemory: false, memoryCount: 0, level: 'full',
};

// 桌宠卡自己的工作区列表：只负责「写到哪个文件夹」，和卡 A 的那套互不干扰
function renderPetWsList() {
  if (!petWsList) return;
  const list = (workspaceInfo && workspaceInfo.list) || [];
  const cur = list.find((w) => w.current);

  if (petPersonaWsName) {
    petPersonaWsName.textContent = cur
      ? (cur.title || cur.label)
      : shortPath(personaInfo ? personaInfo.workspace : '');
  }
  if (petPersonaWorkspaceBtn) {
    petPersonaWorkspaceBtn.title = '当前工作区：'
      + ((cur && cur.path) || (personaInfo && personaInfo.workspace) || '');
  }
  if (petWsHint) {
    const other = list.filter((w) => !w.current).length;
    const empty = list.filter((w) => w.empty && w.exists).length;
    if (!list.length) petWsHint.textContent = '';
    else if (other > 0) petWsHint.textContent = empty
      ? '还有 ' + empty + ' 个空工作区'
      : '还有 ' + other + ' 个工作区';
    else petWsHint.textContent = 'DSH 里只有这一个';
  }

  if (petWsList.hidden) return;

  const rows = list.map((w) => {
    const cls = ['ws-item'];
    if (w.current) cls.push('current');
    if (!w.exists) cls.push('missing');
    const parent = w.parent && w.parent !== '.' ? w.parent : '';
    return '<li class="' + cls.join(' ') + '" data-path="' + escapeHtml(w.path) + '"'
      + ' title="' + escapeHtml(w.path) + '">'
      + '<span class="ws-name">' + escapeHtml(w.title || w.label || w.path) + '</span>'
      + (parent ? '<span class="ws-parent">' + escapeHtml(parent) + '</span>' : '')
      + '<span class="ws-tags">' + wsStatusTags(w) + '</span>'
      + (wsBoardText(w) ? '<span class="ws-board">' + escapeHtml(wsBoardText(w)) + '</span>' : '')
      + '</li>';
  }).join('');

  petWsList.innerHTML = rows
    + '<li class="ws-item ws-more">'
    + '<span class="ws-name" data-more="1">切到其他文件夹…</span>'
    + '</li>';
}

async function switchPetWorkspace(path) {
  const msg = $('wsp-ws-msg');
  if (!window.hallAPI || typeof window.hallAPI.useWorkspace !== 'function') return;
  try {
    const res = await window.hallAPI.useWorkspace(path);
    if (!res || !res.ok) {
      if (msg) msg.textContent = (res && res.message) || '切换失败';
      return;
    }
    if (msg) {
      msg.textContent = '';
      msg.classList.remove('ok');
    }
    if (res.status) renderPersona({ ok: true, ...res.status });
    if (res.memory) renderMemory(res.memory);
    await refreshWorkspaces();
    await refreshPetPersona();
    renderPetWsList();
  } catch (err) {
    if (msg) msg.textContent = err.message || '切换失败';
  }
}

function showWspStep(n) {
  const root = $('wsp-wizard');
  if (!root || n < 1 || n > 4) return;
  wsp.step = n;
  root.dataset.step = String(n);
  for (const sec of root.querySelectorAll('.wz-step')) {
    sec.hidden = Number(sec.dataset.step) !== n;
  }
  for (const dot of root.querySelectorAll('.wz-dot')) {
    dot.classList.toggle('is-on', Number(dot.dataset.dot) <= n);
  }
}

function setMemoryCardVisible(visible) {
  if (psMemoryCard) psMemoryCard.hidden = !visible;
}

function syncPetWizard() {
  const wiz = $('wsp-wizard');
  const done = $('wsp-done');
  if (!wiz || !done) return;
  wiz.hidden = petPersonaState.enabled;
  done.hidden = !petPersonaState.enabled;
  if (!petPersonaState.enabled) showWspStep(wsp.step);

  const name = petPersonaState.modelName || petPersonaState.modelId || '';
  const stateEl = $('wsp-state');
  if (stateEl) {
    stateEl.textContent = petPersonaState.enabled ? '已启用' : '未启用';
    stateEl.classList.toggle('on', petPersonaState.enabled);
  }
  const doneText = $('wsp-done-text');
  if (doneText) {
    doneText.textContent = petPersonaState.enabled
      ? ` · ${name}${petPersonaState.memoryCount ? ` · 连带 ${petPersonaState.memoryCount} 条记忆` : ''}`
      : '';
  }
  for (const b of petPersonaLevels ? petPersonaLevels.querySelectorAll('button[data-level]') : []) {
    b.classList.toggle('active', b.dataset.level === wsp.level);
  }
  renderPetWsList();
}

async function loadPetPersonaOptions() {
  if (!window.hallAPI || typeof window.hallAPI.personaModelOptions !== 'function' || !petPersonaModel) return;
  try {
    const res = await window.hallAPI.personaModelOptions();
    if (!res || !res.ok) return;
    // D81：模型中心里加的任何模型都要出现在这里。
    // 没写人格的不藏起来，标成「未填人格」并禁用 —— 藏起来会让人以为新模型没生效。
    const models = res.models || [];
    petPersonaModel.innerHTML = '';
    for (const m of models) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.disabled = !m.hasPersona;
      opt.textContent = m.name
        + (m.active ? '（桌宠当前）' : '')
        + (m.hasPersona ? '' : '（未填人格）');
      petPersonaModel.appendChild(opt);
    }
    if (!models.length) {
      petPersonaModel.innerHTML = '<option value="">桌宠里还没有模型</option>';
      if (petPersonaMsg) petPersonaMsg.textContent = '先去桌宠「模型中心」添加一个模型。';
    } else if (!models.some((m) => m.hasPersona)) {
      if (petPersonaMsg) petPersonaMsg.textContent = '这些模型都还没有人格：先去「模型中心」填人格。';
    }
    if (petPersonaState.modelId) petPersonaModel.value = petPersonaState.modelId;
  } catch (err) {
    /* 读不到就保持空下拉，不阻塞其它设置 */
  }
}

async function refreshPetPersona() {
  if (!window.hallAPI || typeof window.hallAPI.petPersonaStatus !== 'function') return;
  try {
    const res = await window.hallAPI.petPersonaStatus();
    if (!res || !res.ok) return;
    const p = res.petPersona || {};
    petPersonaState = {
      enabled: p.enabled === true,
      modelId: p.modelId || '',
      modelName: p.modelName || '',
      importMemory: p.importMemory === true,
      memoryCount: Number(p.memoryCount) || 0,
      level: p.level === 'tone' ? 'tone' : 'full',
    };
    wsp.level = petPersonaState.enabled ? petPersonaState.level : wsp.level;
    if (p.modelId) wsp.modelId = p.modelId;
    wsp.memory = petPersonaState.importMemory;
    if (petPersonaMemory) petPersonaMemory.checked = wsp.memory;
    if (petPersonaModel && wsp.modelId) petPersonaModel.value = wsp.modelId;

    if (petPersonaMsg) {
      petPersonaMsg.textContent = petPersonaState.enabled
        ? `已启用「${petPersonaState.modelName || petPersonaState.modelId}」。要改动点下面的「重新设置」。`
        : '';
      petPersonaMsg.classList.toggle('ok', petPersonaState.enabled);
    }
    setMemoryCardVisible(petPersonaState.enabled);
    syncPetWizard();
  } catch (err) {
    /* 静默：拉不到就保持上次的样子 */
  }
}

async function applyPetPersona(pending) {
  if (!window.hallAPI || typeof window.hallAPI.petPersonaApply !== 'function') return;
  const msg = $('wsp-confirm-msg');
  if (msg) {
    msg.textContent = '正在写入…';
    msg.classList.remove('ok');
  }
  try {
    const res = await window.hallAPI.petPersonaApply({
      modelId: pending.modelId,
      importMemory: pending.memory === true,
      level: pending.level === 'tone' ? 'tone' : 'full',
    });
    if (!res || !res.ok) {
      if (msg) msg.textContent = (res && res.message) || '写入失败';
      return;
    }
    if (msg) {
      msg.textContent = `已启用「${res.modelName || pending.modelId}」${res.memoryCount ? `，连带 ${res.memoryCount} 条记忆` : ''}。`;
      msg.classList.add('ok');
    }
    wsp.step = 1;
    await refreshPetPersona();
    try { await refreshPersona(); } catch (err) { /* 状态刷新失败不影响结果 */ }
  } catch (err) {
    if (msg) msg.textContent = err.message || '写入失败';
  }
}

async function disablePetPersona() {
  if (!window.hallAPI || typeof window.hallAPI.petPersonaDisable !== 'function') return;
  try {
    const res = await window.hallAPI.petPersonaDisable();
    if (!res || !res.ok) return;
    wsp.step = 1;
    await refreshPetPersona();
    try { await refreshPersona(); } catch (err) { /* 同上 */ }
  } catch (err) {
    /* 静默 */
  }
}

petPersonaModel?.addEventListener('change', () => {
  wsp.modelId = petPersonaModel.value;
});

petPersonaLevels?.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-level]');
  if (!btn) return;
  wsp.level = btn.dataset.level === 'tone' ? 'tone' : 'full';
  syncPetWizard();
});

$('wsp-next-1')?.addEventListener('click', () => {
  const opt = petPersonaModel && petPersonaModel.selectedOptions
    ? petPersonaModel.selectedOptions[0]
    : null;
  const modelId = petPersonaModel ? petPersonaModel.value : '';
  if (!modelId) {
    if (petPersonaMsg) petPersonaMsg.textContent = '先选一个角色。';
    return;
  }
  if (opt && opt.disabled) {
    if (petPersonaMsg) petPersonaMsg.textContent = '这个模型还没填人格：去「模型中心」给它写一份再来。';
    return;
  }
  wsp.modelId = modelId;
  if (petPersonaMsg) petPersonaMsg.textContent = '';
  showWspStep(2);
});

$('wsp-next-2')?.addEventListener('click', async () => {
  wsp.memory = Boolean(petPersonaMemory && petPersonaMemory.checked);
  showWspStep(3);
  await refreshWorkspaces();
  renderPetWsList();
});

$('wsp-prev-2')?.addEventListener('click', () => showWspStep(1));
$('wsp-prev-3')?.addEventListener('click', () => showWspStep(2));
$('wsp-prev-4')?.addEventListener('click', () => showWspStep(3));

petPersonaWorkspaceBtn?.addEventListener('click', async () => {
  if (!petWsList) return;
  if (!petWsList.hidden) {
    petWsList.hidden = true;
    return;
  }
  petWsList.hidden = false;
  await refreshWorkspaces();
  renderPetWsList();
});

petWsList?.addEventListener('click', async (e) => {
  // 列表会整块重绘，节点一脱离文档，文档级「点外面关闭」就会误判
  e.stopPropagation();
  const more = e.target.closest('[data-more]');
  if (more) {
    if (!window.hallAPI || typeof window.hallAPI.chooseWorkspace !== 'function') return;
    try {
      const res = await window.hallAPI.chooseWorkspace();
      if (!res || !res.ok) return;
      petWsList.hidden = true;
      await refreshPersona();
      await refreshPetPersona();
      renderPetWsList();
    } catch (err) {
      const msg = $('wsp-ws-msg');
      if (msg) msg.textContent = err.message || '切换失败';
    }
    return;
  }

  const item = e.target.closest('.ws-item');
  if (!item || item.classList.contains('missing')) return;
  const target = item.dataset.path;
  if (!target) return;
  petWsList.hidden = true;
  await switchPetWorkspace(target);
});

$('wsp-next-3')?.addEventListener('click', () => {
  const confirmMsg = $('wsp-confirm-msg');
  if (confirmMsg) {
    confirmMsg.textContent = '';
    confirmMsg.classList.remove('ok');
  }
  const opt = petPersonaModel && petPersonaModel.selectedOptions && petPersonaModel.selectedOptions[0];
  const summary = $('wsp-summary');
  if (summary) {
    const curWs = workspaceInfo && workspaceInfo.list
      ? workspaceInfo.list.find((w) => w.current)
      : null;
    const wsShort = shortPath((personaInfo && personaInfo.workspace) || (curWs && curWs.path) || '');
    const who = opt ? opt.textContent : wsp.modelId;
    summary.textContent = `确认后，把「${who}」的人格写进 ${wsShort} 的 AGENTS.md。`;
  }
  showWspStep(4);
});

$('wsp-confirm')?.addEventListener('click', () => {
  wsp.memory = Boolean(petPersonaMemory && petPersonaMemory.checked);
  void applyPetPersona({
    modelId: wsp.modelId || (petPersonaModel ? petPersonaModel.value : ''),
    memory: wsp.memory,
    level: wsp.level,
  });
});

$('wsp-disable')?.addEventListener('click', () => { void disablePetPersona(); });
$('wsp-reopen')?.addEventListener('click', () => {
  const wiz = $('wsp-wizard');
  const done = $('wsp-done');
  if (done) done.hidden = true;
  if (wiz) wiz.hidden = false;
  showWspStep(1);
});

btnMemoryToPet?.addEventListener('click', async () => {
  if (!window.hallAPI || typeof window.hallAPI.petMemorySync !== 'function') return;
  if (memorySyncNote) memorySyncNote.textContent = '正在同步…';
  try {
    const res = await window.hallAPI.petMemorySync();
    if (memorySyncNote) {
      memorySyncNote.textContent = res && res.ok
        ? `已同步 ${res.added} 条，桌宠那边共 ${res.total} 条。`
        : (res && res.message) || '同步失败';
    }
  } catch (err) {
    if (memorySyncNote) memorySyncNote.textContent = err.message || '同步失败';
  }
});

async function refreshAffection() {
  if (!window.hallAPI || typeof window.hallAPI.affectionStatus !== 'function') return;
  try {
    const res = await window.hallAPI.affectionStatus();
    if (!res || !res.ok) return;
    if (affectionEnabled) affectionEnabled.checked = res.enabled === true;
    if (affectionStateEl) {
      affectionStateEl.textContent = res.favor == null
        ? (res.message || '桌宠没在运行，读不到当前好感度')
        : `当前好感度 ${res.favor}${res.tension ? '（心里还压着一件事）' : ''}`;
    }
  } catch (err) {
    /* 静默 */
  }
}

affectionEnabled?.addEventListener('change', async () => {
  if (!window.hallAPI || typeof window.hallAPI.affectionEnable !== 'function') return;
  try {
    const res = await window.hallAPI.affectionEnable(affectionEnabled.checked);
    if (!res || !res.ok) {
      if (affectionMsgEl) affectionMsgEl.textContent = (res && res.message) || '保存失败';
      return;
    }
    if (affectionMsgEl) {
      affectionMsgEl.textContent = res.enabled
        ? '已打开：工作台里的对话也会计入好感度。'
        : '已关闭：好感度只在桌宠里变化。';
      affectionMsgEl.classList.toggle('ok', res.enabled);
    }
    await refreshAffection();
  } catch (err) {
    if (affectionMsgEl) affectionMsgEl.textContent = err.message || '保存失败';
  }
});

if (window.hallAPI && typeof window.hallAPI.onAffectionChanged === 'function') {
  window.hallAPI.onAffectionChanged((payload) => {
    if (!payload || !affectionStateEl) return;
    const delta = Number(payload.delta) || 0;
    affectionStateEl.textContent = `当前好感度 ${payload.favor}（工作台 ${delta > 0 ? '+' : ''}${delta}）`;
  });
}

loadPetPersonaOptions();
refreshPetPersona();
refreshAffection();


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
  if (window.t76) window.t76.show('guide');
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
  if (!guideModal) return;
  const onGuide = window.t76 ? window.t76.page === 'guide' : !guideModal.hidden;
  if (!onGuide) return;
  if (window.t76) window.t76.show('work');
  else guideModal.hidden = true;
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
  if (!helpModal) return;
  closePlays();
  if (window.t76) window.t76.show('help');
  else helpModal.hidden = false;
  if (helpBody) {
    helpBody.scrollTop = 0;
    helpBody.focus({ preventScroll: true });
  }
}

function closeHelp() {
  if (!helpModal) return;
  if (window.t76 && window.t76.page === 'help') {
    window.t76.show('work');
  } else {
    helpModal.hidden = true;
  }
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
// 主题：新 UI 只有一套终端配色（黑底 / 黄线 / 奶白），切换入口已删除。
// 保留 applyTheme 名字，旧调用点（getConfig 初始化）仍然可以用。
// -----------------------------------------------------------------------------
let themeId = 'terminal';

function applyTheme() {
  themeId = 'terminal';
  document.body.dataset.theme = 'terminal';
}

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
  closePlays();
  if (window.t76) window.t76.show('notices');
  renderNoticeList();
  refreshNotices(true);
  if (window.hallAPI && window.hallAPI.markNoticesRead) {
    await window.hallAPI.markNoticesRead().catch(() => {});
  }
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
  if (window.t76 && window.t76.page === 'notices') window.t76.show('work');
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
  if (hudLabel) hudLabel.textContent = focusSnap.paused ? 'PAUSED' : 'FOCUSING';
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
  // 动画模块监听这个事件：专注时关上大门并停住画面，退出后再打开。
  window.dispatchEvent(new CustomEvent('wb:focus', { detail: { immersive } }));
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
  closePlays();
  if (window.t76) window.t76.show('usage');
  refreshUsage();
});

$('btn-usage-refresh')?.addEventListener('click', () => refreshUsage());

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

// 抽屉只盖消息区：按 #dialog-panel 的实际位置和高度定位，窗口变化时重算
function placePlays() {
  const pane = $('dialog-panel');
  if (!playsEl || !pane) return;
  const r = pane.getBoundingClientRect();
  playsEl.style.setProperty('--plays-top', `${Math.round(r.top)}px`);
  playsEl.style.setProperty('--plays-h', `${Math.round(r.height)}px`);
}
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
  playsSub.textContent = count + ' ITEMS';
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
  if (!playsEl || !playsEl.hidden) return;
  playsOpen = false;
  if (settings && !settings.hidden) closeSettings();
  if (guideModal && !guideModal.hidden) closeGuide();
  if (helpModal && !helpModal.hidden) closeHelp();
  if (window.t76 && window.t76.page !== 'work') window.t76.show('work');
  playsOpen = true;
  renderPlayList();
  placePlays();
  playsEl.hidden = false;
}
window.addEventListener('resize', () => {
  if (playsEl && !playsEl.hidden) placePlays();
});
// 折叠会话区会改变消息区高度，抽屉开着时跟着重算
$('btn-sessions-toggle')?.addEventListener('click', () => {
  requestAnimationFrame(() => {
    if (playsEl && !playsEl.hidden) placePlays();
  });
});

function closePlays() {
  if (!playsEl || playsEl.hidden) return;
  playsOpen = false;
  playsEl.hidden = true;
  if (playsDetail) playsDetail.hidden = true;
}

function togglePlays() {
  if (playsEl && !playsEl.hidden) closePlays();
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

// =============================================================================
// 工作台（自绘）
//
// DSH 页面留在后台跑，这里只吃它映射出来的快照：
//   会话列表 / 当前会话消息 / 忙闲 / 授权状态。
// 操作一律回传 mapCmd，由主进程转给页面里注入的 __petMap。
// =============================================================================
(() => {
  const root = $('workbench');
  if (!root || !window.hallAPI || !window.hallAPI.onMapState) return;

  const rail = $('wb-sessions');
  const msgsEl = $('wb-msgs');
  const navEl = $('wb-nav');
  const statsEl = $('wb-stats');
  const statTurns = $('wb-stat-turns');
  const statTokens = $('wb-stat-tokens');
  const statCtx = $('wb-stat-ctx');
  const activeEl = $('wb-active');
  const busyEl = $('wb-busy');
  const stopEl = $('wb-stop');
  const authEl = $('wb-auth');
  const authDesc = $('wb-auth-desc');
  const input = $('wb-input');
  const sendBtn = $('wb-send');
  const newBtn = $('wb-new');
  const grantBtn = $('wb-grant');
  const syncBtn = $('wb-sync');
  const attachBtn = $('wb-attach');
  const stripEl = $('wb-attach-strip');
  const modelBar = $('wb-modelbar');
  const modelBtn = $('wb-model-btn');
  const modelNameEl = $('wb-model-name');
  const modelEffEl = $('wb-model-effort');
  // 批准队列（同一时间只显示一张）
  const approvalEl = $('wb-approval');
  const approvalCountEl = $('wb-approval-count');
  const approvalTextEl = $('wb-approval-text');
  const approvalAllowEl = $('wb-approval-allow');
  const approvalDenyEl = $('wb-approval-deny');
  const approvalNoteEl = $('wb-approval-note');
  const approvalNativeEl = $('wb-approval-native');

  let state = null;
  let stickBottom = true;
  let indexSessions = [];
  let indexLoading = false;
  let detail = null;
  let detailId = '';
  let detailLoading = false;
  let pending = [];
  let turnEls = [];
  let showArchived = false;
  let menuEl = null;
  let modelCur = null;
  let modelMenuEl = null;
  let modelData = { groups: [], efforts: [], at: 0 };
  let modelScreen = 'root';
  let effortLoading = false;
  let effortFailed = false;
  let lastModelTry = 0;
  let pendingWs = '';
  let switchingId = '';
  const sessionRowEls = new Map();
  const sessionHeadEls = new Map();
  let navActive = -1;
  // 已点过、等 DSH 真正移除的批准卡：key -> 时间戳
  const approvalSubmitted = new Map();
  let approvalPlan = { current: null, rest: [], total: 0, pending: 0, waiting: 0 };
  let approvalShownKey = '';
  let approvalBusy = false;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let scrollTick = 0;
  msgsEl.addEventListener('scroll', () => {
    stickBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 48;
    if (scrollTick) return;
    scrollTick = requestAnimationFrame(() => {
      scrollTick = 0;
      syncNavToScroll();
    });
  });

  async function cmd(name, arg, options) {
    const quiet = Boolean(options && options.quiet);
    try {
      const res = await window.hallAPI.mapCmd(name, arg);
      if (!quiet && res && !res.ok && res.message) {
        console.warn('[工作台] ' + name + ' 失败：' + res.message);
      }
      return res;
    } catch (err) {
      if (!quiet) console.warn('[工作台] 命令失败：' + err.message);
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // 团队批准队列：同一时间只露一张，点完立刻让位给下一张
  // ---------------------------------------------------------------------------

  function approvalList() {
    return state && Array.isArray(state.approvals) ? state.approvals : [];
  }

  // 动画和界面共用这个口径：票点完了就别再演批准。
  function pendingApprovals() {
    return approvalPlan && approvalPlan.current ? approvalPlan.waiting : 0;
  }

  function renderApprovals() {
    if (!approvalEl) return;
    const q = window.__petApprovalQueue;
    const list = approvalList();
    if (q && typeof q.pruneSubmitted === 'function') {
      q.pruneSubmitted(approvalSubmitted, list, Date.now());
    }
    approvalPlan = q && typeof q.planQueue === 'function'
      ? q.planQueue(list, approvalSubmitted, Date.now())
      : { current: list[0] || null, rest: list.slice(1), total: list.length, pending: 0, waiting: list.length };
    const hadPending = hallApprovalPending;
    hallApprovalPending = approvalPlan.current ? 1 : 0;
    if (hadPending !== hallApprovalPending) paintStatusLabel();

    const cur = approvalPlan.current;
    if (!cur) {
      approvalEl.hidden = true;
      approvalShownKey = '';
      approvalBusy = false;
      // 隐藏后别把上一张卡的正文留在 DOM 里（复制/读屏会读到已经不存在的批准）。
      if (approvalTextEl.textContent) approvalTextEl.textContent = '';
      if (approvalTextEl.title) approvalTextEl.title = '';
      if (approvalCountEl.textContent) approvalCountEl.textContent = '';
      if (approvalNoteEl.textContent) approvalNoteEl.textContent = '';
      return;
    }

    approvalEl.hidden = false;
    if (cur.key !== approvalShownKey) {
      approvalShownKey = cur.key;
      approvalTextEl.textContent = q && q.formatApprovalText
        ? q.formatApprovalText(cur.text, 240)
        : String(cur.text || '');
      approvalTextEl.title = String(cur.text || '');
      approvalBusy = false;
      approvalAllowEl.disabled = false;
      approvalDenyEl.disabled = false;
      approvalNoteEl.textContent = '';
      approvalNoteEl.dataset.tone = '';
    }
    approvalCountEl.textContent = approvalPlan.total > 1
      ? `第 1 / ${approvalPlan.total} 张`
      : '待处理';
    if (approvalPlan.rest.length) {
      approvalNoteEl.textContent = `后面还有 ${approvalPlan.rest.length} 张排队`;
      approvalNoteEl.dataset.tone = '';
    }
  }

  async function submitApproval(kind) {
    const cur = approvalPlan && approvalPlan.current;
    if (!cur || approvalBusy) return;
    approvalBusy = true;
    approvalAllowEl.disabled = true;
    approvalDenyEl.disabled = true;
    approvalNoteEl.textContent = kind === 'approve' ? '正在批准…' : '正在拒绝…';
    approvalNoteEl.dataset.tone = '';
    approvalSubmitted.set(cur.key, Date.now());

    const res = await cmd(kind, { key: cur.key });
    approvalBusy = false;

    if (!res || !res.ok) {
      // DSH 没接住：撤回标记，让这张卡重新露出来，用户可以再点一次。
      approvalSubmitted.delete(cur.key);
      approvalShownKey = '';
      renderApprovals();
      paintAnim();
      if (approvalPlan.current) {
        approvalNoteEl.textContent = '提交失败，可能已被 DSH 处理，请再点一次';
        approvalNoteEl.dataset.tone = 'warn';
      }
      return;
    }

    approvalShownKey = '';
    renderApprovals();
    paintAnim();
  }

  // ---------------------------------------------------------------------------
  // 会话列表
  // ---------------------------------------------------------------------------

  function agoText(at) {
    if (!at) return '';
    const diff = Date.now() - at;
    if (diff < 0) return '';
    const min = Math.round(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟';
    const hour = Math.round(min / 60);
    if (hour < 24) return hour + ' 小时';
    const day = Math.round(hour / 24);
    if (day < 30) return day + ' 天';
    return Math.round(day / 30) + ' 个月';
  }

  async function loadSessionIndex(force) {
    if (indexLoading) return;
    if (!window.hallAPI || !window.hallAPI.sessionIndex) return;
    indexLoading = true;
    try {
      const res = force && window.hallAPI.sessionSync
        ? await window.hallAPI.sessionSync()
        : await window.hallAPI.sessionIndex();
      if (res && res.ok) {
        indexSessions = res.sessions || [];
        renderSessions();
      } else if (res && res.message) {
        console.warn('[工作台] 会话同步失败：' + res.message);
      }
    } catch {
      /* 索引读不到就退回 DSH 快照里的会话 */
    } finally {
      indexLoading = false;
    }
  }

  function closeMenu() {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  }

  function openMenu(anchor, items) {
    closeMenu();
    const box = document.createElement('div');
    box.className = 'wb-menu';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-menu-item' + (item.danger ? ' is-danger' : '');
      btn.textContent = item.label;
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        closeMenu();
        item.run();
      });
      box.appendChild(btn);
    }
    document.body.appendChild(box);
    const rect = anchor.getBoundingClientRect();
    const width = 168;
    box.style.left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) + 'px';
    box.style.top = Math.min(rect.bottom + 4, window.innerHeight - 140) + 'px';
    menuEl = box;
  }

  // ---------------------------------------------------------------------------
  // 模型选择：位置跟 DSH 一样（输入框下面一行），目录从 DSH 的模型菜单读出来
  // ---------------------------------------------------------------------------

  let modelErrEl = null;

  // 各家的档位名字不一样（DeepSeek 是 Off/Low/High/Max，Kimi 是 Default/Max…），
  // 这里只给认识的档位加一句说明，认不出就留空。
  const EFFORT_HINT = {
    Off: '不思考',
    Default: '模型默认',
    Low: '快',
    Medium: '中',
    High: '默认',
    Max: '最慢最准',
  };

  function closeModelMenu() {
    if (modelMenuEl) {
      modelMenuEl.remove();
      modelMenuEl = null;
    }
    modelErrEl = null;
    if (modelBtn) modelBtn.setAttribute('aria-expanded', 'false');
  }

  function showModelError(text) {
    if (!modelMenuEl) return;
    if (!modelErrEl) {
      modelErrEl = document.createElement('div');
      modelErrEl.className = 'wb-model-note is-fail';
      modelMenuEl.appendChild(modelErrEl);
    }
    modelErrEl.textContent = text;
    modelErrEl.scrollIntoView({ block: 'nearest' });
  }

  function paintModel(cur) {
    if (!cur || !modelBtn) return;
    modelCur = cur;
    const name = cur.name || cur.model || '';
    if (!name) return;
    modelBar.hidden = false;
    modelNameEl.textContent = name;
    modelEffEl.textContent = cur.effort || '';
    modelBtn.title = '更换模型 — ' + [cur.provider, cur.model].filter(Boolean).join(' · ');
    paintAnim();
  }

  async function refreshModel() {
    // DSH 还没起来时这里必然失败，属于预期；调用方自己决定要不要提示，别刷控制台。
    const res = await cmd('modelState', undefined, { quiet: true });
    if (res && res.ok && res.current) {
      paintModel(res.current);
      return true;
    }
    return false;
  }

  function placeModelMenu(box) {
    let rect = modelBtn.getBoundingClientRect();
    // 模型行还没画出来时按钮是 0x0，菜单会跑到视口外面去：退回输入区定位
    if (rect.height < 8) {
      const compose = $('compose-panel');
      const c = compose ? compose.getBoundingClientRect() : { top: window.innerHeight - 120, left: 240 };
      rect = { top: c.top, left: c.left + 12, width: 0, height: 0 };
    }
    const width = 288;
    box.style.width = width + 'px';
    box.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
    box.style.bottom = Math.round(window.innerHeight - rect.top + 6) + 'px';
    box.style.maxHeight = Math.round(Math.max(150, Math.min(rect.top - 18, window.innerHeight * 0.54))) + 'px';
  }

  function modelEntry(label, value, screen) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wb-model-entry';
    const k = document.createElement('span');
    k.className = 'wb-model-entry-k';
    k.textContent = label;
    const v = document.createElement('span');
    v.className = 'wb-model-entry-v';
    v.textContent = value || '\u2014';
    const caret = document.createElement('span');
    caret.className = 'wb-model-entry-caret';
    caret.textContent = '\u25B8';
    btn.append(k, v, caret);
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      renderModelScreen(screen);
    });
    return btn;
  }

  function backRow() {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'wb-model-back';
    back.textContent = '\u2039 BACK';
    back.addEventListener('click', (event) => {
      event.stopPropagation();
      renderModelScreen('root');
    });
    return back;
  }

  // 一个自绘浮层换三种屏：root（模型 / 推理等级）→ 模型列表 → 推理等级档位。
  // 这样点开只跟 DSH 打一次交道，之后切屏是纯本地，不会卡。
  function renderModelScreen(screen) {
    if (!modelMenuEl) return;
    modelScreen = screen;
    modelMenuEl.textContent = '';
    modelErrEl = null;

    if (screen === 'root') {
      modelMenuEl.appendChild(modelEntry('模型', modelCur && modelCur.name, 'models'));
      modelMenuEl.appendChild(modelEntry('推理等级', modelCur && modelCur.effort, 'efforts'));
    } else {
      modelMenuEl.appendChild(backRow());
    }

    if (screen === 'models') {
      if (!modelData.groups.length) {
        const err = document.createElement('div');
        err.className = 'wb-model-note is-fail';
        err.textContent = '读不到模型列表（DSH 未连接？）';
        modelMenuEl.appendChild(err);
      }
      for (const g of modelData.groups) {
        const head = document.createElement('div');
        head.className = 'wb-model-group';
        head.textContent = g.title;
        modelMenuEl.appendChild(head);
        for (const m of g.models) {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'wb-model-item';
          const on = modelCur && modelCur.provider === g.id && modelCur.model === m.id;
          item.dataset.on = on ? '1' : '0';
          const nm = document.createElement('span');
          nm.className = 'wb-model-item-name';
          nm.textContent = m.name;
          item.appendChild(nm);
          item.addEventListener('click', async (event) => {
            event.stopPropagation();
            if (item.dataset.busy === '1') return;
            item.dataset.busy = '1';
            const r = await cmd('modelPick', { provider: g.id, model: m.id });
            if (r && r.current) paintModel(r.current);
            if (!r || !r.ok) {
              item.dataset.busy = '0';
              item.classList.add('is-fail');
              showModelError((r && r.message) || '切换被 DSH 拒绝');
              return;
            }
            // 不同模型支持的推理等级不一样，换模型后档位列表必须重读
            modelData.efforts = [];
            effortFailed = false;
            closeModelMenu();
            if (detailId) setTimeout(() => loadDetail(detailId, true), 600);
          });
          modelMenuEl.appendChild(item);
        }
      }
    }

    if (screen === 'efforts') {
      if (!modelData.efforts.length) {
        if (!effortFailed && !effortLoading) {
          effortLoading = true;
          const note = document.createElement('div');
          note.className = 'wb-model-note';
          note.textContent = 'READING\u2026';
          modelMenuEl.appendChild(note);
          cmd('effortCatalog').then((r) => {
            effortLoading = false;
            if (r && r.ok && (r.efforts || []).length) modelData.efforts = r.efforts;
            else effortFailed = true;
            if (modelMenuEl && modelScreen === 'efforts') renderModelScreen('efforts');
          });
          placeModelMenu(modelMenuEl);
          return;
        }
        const err = document.createElement('div');
        err.className = 'wb-model-note is-fail';
        err.textContent = '读不到推理等级（DSH 未连接？）';
        modelMenuEl.appendChild(err);
      }
      for (const ef of modelData.efforts) {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'wb-model-item wb-effort-item';
        const on = modelCur && String(modelCur.effort || '').toLowerCase() === ef.id.toLowerCase();
        item.dataset.on = on ? '1' : '0';
        const nm = document.createElement('span');
        nm.className = 'wb-model-item-name';
        nm.textContent = ef.id;
        item.appendChild(nm);
        const note = document.createElement('span');
        note.className = 'wb-model-item-note';
        note.textContent = EFFORT_HINT[ef.id] || '';
        item.appendChild(note);
        item.addEventListener('click', async (event) => {
          event.stopPropagation();
          if (item.dataset.busy === '1') return;
          item.dataset.busy = '1';
          const r = await cmd('effortPick', { effort: ef.id });
          if (r && r.current) paintModel(r.current);
          if (!r || !r.ok) {
            item.dataset.busy = '0';
            item.classList.add('is-fail');
            showModelError((r && r.message) || '切换被 DSH 拒绝');
            return;
          }
          closeModelMenu();
        });
        modelMenuEl.appendChild(item);
      }
    }

    placeModelMenu(modelMenuEl);
  }

  // ---------------------------------------------------------------------------
  // 新建会话：先选工作区
  //
  // 以前点顶部「+」直接 cmd('newSession')，DSH 会落在它的 defaultWorkspaceId 上。
  // 用户明明没选那个工作区，会话却归了进去（11-21 反馈）。
  // 这里改成显式选择：列出 workspace.json 里的全部工作区，点哪个建在哪个。
  // ---------------------------------------------------------------------------
  let wsPickerEl = null;

  function closeWsPicker() {
    if (!wsPickerEl) return;
    wsPickerEl.remove();
    wsPickerEl = null;
  }

  async function openWsPicker(anchorEl) {
    closeWsPicker();
    const box = document.createElement('div');
    box.className = 'wb-model-menu wb-ws-picker';
    box.setAttribute('role', 'menu');
    document.body.appendChild(box);
    wsPickerEl = box;

    const rect = anchorEl.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 300)) + 'px';
    box.style.top = (rect.bottom + 6) + 'px';

    const note = document.createElement('div');
    note.className = 'wb-model-note';
    note.textContent = 'READING WORKSPACES\u2026';
    box.appendChild(note);

    // 点外部收起（捕获阶段，避免被按钮自己的 click 吞掉）
    const onDoc = (event) => {
      if (wsPickerEl !== box) {
        document.removeEventListener('pointerdown', onDoc, true);
        return;
      }
      if (box.contains(event.target) || anchorEl.contains(event.target)) return;
      closeWsPicker();
      document.removeEventListener('pointerdown', onDoc, true);
    };
    setTimeout(() => document.addEventListener('pointerdown', onDoc, true), 0);

    const res = await window.hallAPI.workspaces();
    if (wsPickerEl !== box) return;
    box.textContent = '';

    const head = document.createElement('div');
    head.className = 'wb-model-group';
    head.textContent = '新建到哪个工作区';
    box.appendChild(head);

    const list = (res && res.ok && res.list) || [];
    if (!list.length) {
      const err = document.createElement('div');
      err.className = 'wb-model-note is-fail';
      err.textContent = '读不到工作区列表，请先在工作台左侧添加一个。';
      box.appendChild(err);
      return;
    }

    const here = window.__wbWs || '';
    for (const w of list) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'wb-model-item';
      item.dataset.on = w.id && w.id === here ? '1' : '0';
      const nm = document.createElement('span');
      nm.className = 'wb-model-item-name';
      nm.textContent = w.title || w.path;
      item.appendChild(nm);
      const sub = document.createElement('span');
      sub.className = 'wb-ws-picker-path';
      sub.textContent = w.path || '';
      item.appendChild(sub);
      item.title = w.path || '';
      item.addEventListener('click', async (event) => {
        event.stopPropagation();
        if (item.dataset.busy === '1') return;
        item.dataset.busy = '1';
        closeWsPicker();
        pendingWs = w.title || '';
        const r = await cmd('newSession', { ws: w.id || '' });
        if (!r || !r.ok) {
          pendingWs = '';
          console.warn('[工作台] 新建会话失败');
          showToast('新建会话失败，请重试');
        }
        setTimeout(() => loadSessionIndex(true), 900);
      });
      box.appendChild(item);
    }
  }

  async function toggleModelMenu() {
    if (modelMenuEl) {
      closeModelMenu();
      return;
    }
    modelBtn.setAttribute('aria-expanded', 'true');
    const box = document.createElement('div');
    box.className = 'wb-model-menu';
    box.setAttribute('role', 'menu');
    document.body.appendChild(box);
    modelMenuEl = box;
    modelScreen = 'root';
    placeModelMenu(box);

    // 目录一分钟内不重复读（读一次要开关一遍 DSH 菜单）；过期则先出旧目录再刷。
    effortFailed = false;
    const fresh = modelData.groups.length && Date.now() - modelData.at < 60000;
    if (fresh) {
      renderModelScreen('root');
      return;
    }
    const loading = document.createElement('div');
    loading.className = 'wb-model-note';
    loading.textContent = 'READING CATALOG\u2026';
    box.appendChild(loading);
    const res = await cmd('modelCatalog');
    if (!modelMenuEl) return;
    if (res && res.current) paintModel(res.current);
    if (res && res.ok && (res.groups || []).length) {
      modelData.groups = res.groups;
      modelData.at = Date.now();
    }
    renderModelScreen('root');
  }

  document.addEventListener('click', (event) => {
    if (menuEl && !menuEl.contains(event.target)) closeMenu();
    if (modelMenuEl && !modelMenuEl.contains(event.target) && !(modelBtn && modelBtn.contains(event.target))) {
      closeModelMenu();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeMenu();
    closeModelMenu();
  });

  async function openSessionInDsh(item, load) {
    if (!item || switchingId) return false;
    if (item.active) {
      if (load) await loadDetail(item.id);
      return true;
    }
    switchingId = item.id;
    const row = sessionRowEls.get(item.id);
    if (row) row.dataset.switching = '1';
    try {
      const res = await cmd('openSession', { id: item.id, ws: item.workspaceId || '' });
      if (!res || !res.ok) {
        showToast(
          (res && res.message) || '切换失败：DSH 可能正被另一个窗口占用，稍后再试。',
          4600
        );
        return false;
      }
      // DSH 已经切过去了，但下一帧快照可能还没到；先本地把 active 改过来，
      // 否则会短暂显示「旧会话高亮 + 新会话正文」。
      if (state) {
        if (Array.isArray(state.sessions)) {
          for (const row of state.sessions) row.active = row.id === item.id;
        }
        state.active = { id: item.id, title: item.title };
      }
      renderSessions();
      if (load) await loadDetail(item.id);
      return true;
    } finally {
      switchingId = '';
      if (row) row.dataset.switching = '0';
    }
  }

  function sessionRow(item) {
    const row = document.createElement('div');
    row.className = 'wb-sess-row';
    row.dataset.id = item.id;
    row.dataset.active = item.active ? '1' : '0';
    row._item = item;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wb-sess';
    btn.dataset.active = item.active ? '1' : '0';

    const title = document.createElement('span');
    title.className = 'wb-sess-title';
    title.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'wb-sess-meta';
    const arch = item.archived ? '· 归档' : '';
    meta.textContent = [item.time, arch].filter(Boolean).join(' ');
    btn.append(title, meta);
    btn.addEventListener('click', async () => {
      const it = row._item;
      if (!it) return;
      stickBottom = true;
      await openSessionInDsh(it, true);
    });

    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'wb-sess-more';
    more.title = '会话操作';
    more.textContent = '⋯';
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      const it = row._item;
      if (!it) return;
      openMenu(more, [
        {
          label: it.archived ? '取消归档' : '归档',
          run: async () => {
            const res = await window.hallAPI.sessionArchive(it.id, !it.archived);
            if (!res || !res.ok) {
              showToast((res && res.message) || '归档失败，请稍后再试。', 4200);
              return;
            }
            await loadSessionIndex(true);
          },
        },
        {
          label: '在 DSH 中打开',
          run: () => openSessionInDsh(it, false),
        },
        {
          label: '删除（移到废纸篓）',
          danger: true,
          run: async () => {
            if (!window.confirm(`删除会话「${it.title}」？\n会话目录会移到废纸篓，可恢复。`)) return;
            const res = await window.hallAPI.sessionDelete(it.id);
            if (!res || !res.ok) {
              showToast((res && res.message) || '删除失败，请稍后再试。', 4600);
              return;
            }
            if (detailId === it.id) {
              detail = null;
              detailId = '';
              renderThread();
            }
            await loadSessionIndex(true);
          },
        },
      ]);
    });

    row.append(btn, more);
    return row;
  }

  function updateSessionRow(row, item) {
    row._item = item;
    row.dataset.active = item.active ? '1' : '0';
    row.dataset.switching = switchingId === item.id ? '1' : '0';
    const btn = row.querySelector('.wb-sess');
    if (btn) btn.dataset.active = item.active ? '1' : '0';
    const title = row.querySelector('.wb-sess-title');
    if (title) title.textContent = item.title;
    const meta = row.querySelector('.wb-sess-meta');
    if (meta) {
      const arch = item.archived ? '· 归档' : '';
      meta.textContent = [item.time, arch].filter(Boolean).join(' ');
    }
  }

  function ensureSessionRow(item) {
    let row = sessionRowEls.get(item.id);
    if (!row) {
      row = sessionRow(item);
      sessionRowEls.set(item.id, row);
    }
    updateSessionRow(row, item);
    return row;
  }

  function ensureSessionHead(title, wsId) {
    // 用工作区 id 做 key，标题只用于显示：两个同名工作区不能用同一个标题节点。
    const key = wsId || title;
    let head = sessionHeadEls.get(key);
    if (!head) {
      head = document.createElement('div');
      head.className = 'wb-ws';
      const label = document.createElement('span');
      label.className = 'wb-ws-name';
      head.appendChild(label);
      head._label = label;

      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'wb-ws-add';
      add.title = '在「' + title + '」中新建会话';
      add.textContent = '+';
      add.addEventListener('click', async (event) => {
        event.stopPropagation();
        pendingWs = head._title || '';
        const res = await cmd('newSession', { ws: head._wsId || '' });
        if (!res || !res.ok) {
          showToast((res && res.message) || '新建会话失败，请稍后再试。', 4200);
          return;
        }
        setTimeout(() => loadSessionIndex(true), 900);
      });
      head.appendChild(add);
      sessionHeadEls.set(key, head);
    }
    head._title = title;
    head._wsId = wsId || '';
    head._label.textContent = title;
    head.querySelector('.wb-ws-add').title = '在「' + title + '」中新建会话';
    return head;
  }

  function renderSessions() {
    const live = (state && state.sessions) || [];
    const activeId = (live.find((x) => x.active) || {}).id || detailId || '';
    let list;

    if (indexSessions.length) {
      list = indexSessions.map((s) => ({
        id: s.id,
        title: s.title,
        at: s.at || 0,
        time: agoText(s.at),
        workspace: s.workspaceTitle,
        workspaceId: s.workspaceId,
        archived: Boolean(s.archived),
        active: s.id === activeId,
      }));
    } else {
      list = live.map((s) => ({ ...s, archived: false }));
    }

    list = list.filter((s) => showArchived || !s.archived);

    // 团队页的预检要判断「工作区可写」，得知道当前会话在哪个目录
    const activeRow = list.find((s) => s.active);
    const activeIdx = activeRow ? indexSessions.find((x) => x.id === activeRow.id) : null;
    window.__wbCwd = (activeIdx && activeIdx.cwd) || '';
    // 团队页「新建会话」要指定落到哪个工作区，拿不到就退回刚点 + 时的那个
    window.__wbWs = (activeIdx && activeIdx.workspaceId) || pendingWs || '';
    // 团队页要显示「任务发到哪个会话」，标题比 id 好认
    window.__wbActive = activeRow
      ? { id: activeRow.id, title: activeRow.title || '未命名会话' }
      : (state && state.active ? { id: state.active.id, title: state.active.title || '未命名会话' } : null);

    // 刚点「+」建出来的会话还没落盘，索引里没有：按 active 补一行，否则点了像没反应
    const liveActive = state && state.active ? state.active : null;
    if (liveActive && liveActive.id && !list.some((s) => s.id === liveActive.id)) {
      list.unshift({
        id: liveActive.id,
        title: liveActive.title || '未命名会话',
        at: Date.now(),
        time: '刚刚',
        workspace: pendingWs,
        workspaceId: '',
        archived: false,
        active: true,
      });
    }

    if (!list.length) {
      rail.textContent = '';
      sessionRowEls.clear();
      sessionHeadEls.clear();
      const empty = document.createElement('div');
      empty.className = 'wb-empty wb-empty-sessions';
      empty.style.margin = '18px 6px';
      const title = document.createElement('div');
      title.textContent = '还没有会话';
      const hint = document.createElement('div');
      hint.className = 'wb-empty-hint';
      hint.textContent = '选一个工作区，建一条会话开始。';
      const start = document.createElement('button');
      start.type = 'button';
      start.className = 't76-btn primary';
      start.textContent = '新建会话';
      start.addEventListener('click', () => openWsPicker(start));
      empty.appendChild(title);
      empty.appendChild(hint);
      empty.appendChild(start);
      rail.appendChild(empty);
      return;
    }

    // 同一个工作区必须连着排，否则「默认工作区」会在列表里出现好几次。
    // 分组键用 id：同名工作区不能合并成一组。
    const wsKeyOf = (x) => x.workspaceId || x.workspace;
    const order = [];
    for (const item of list) {
      const ws = wsKeyOf(item);
      if (ws && !order.includes(ws)) order.push(ws);
    }
    const activeWs = wsKeyOf(list.find((x) => x.active) || {});
    if (activeWs) order.sort((a, b) => (a === activeWs ? -1 : b === activeWs ? 1 : 0));
    list.sort((a, b) => {
      const d = order.indexOf(wsKeyOf(a)) - order.indexOf(wsKeyOf(b));
      return d !== 0 ? d : (b.at || 0) - (a.at || 0);
    });

    // 按 id 复用行、按工作区复用标题：只改文本和 active 状态，不整段清空。
    // 这样每 3 秒一次的状态推送不会再把滚动位置、焦点、展开的「⋯」菜单重置。
    const desired = [];
    let lastWs = null;
    for (const item of list) {
      const ws = wsKeyOf(item);
      if (item.workspace && ws !== lastWs) {
        lastWs = ws;
        desired.push(ensureSessionHead(item.workspace, item.workspaceId));
      }
      desired.push(ensureSessionRow(item));
    }

    const keep = new Set(desired);
    for (const el of Array.from(rail.children)) {
      if (!keep.has(el)) el.remove();
    }
    let sameOrder = rail.children.length === desired.length;
    if (sameOrder) {
      for (let i = 0; i < desired.length; i += 1) {
        if (rail.children[i] !== desired[i]) {
          sameOrder = false;
          break;
        }
      }
    }
    if (!sameOrder) {
      for (const el of desired) rail.appendChild(el);
    }

    for (const id of Array.from(sessionRowEls.keys())) {
      if (!list.some((x) => x.id === id)) sessionRowEls.delete(id);
    }
    const liveHeadKeys = new Set(list.map((x) => x.workspaceId || x.workspace));
    for (const ws of Array.from(sessionHeadEls.keys())) {
      if (!liveHeadKeys.has(ws)) sessionHeadEls.delete(ws);
    }
  }

  // ---------------------------------------------------------------------------
  // 会话内容
  // ---------------------------------------------------------------------------

  async function loadDetail(id, quiet) {
    if (!id || !window.hallAPI || !window.hallAPI.sessionDetail) return;
    if (detailLoading && !quiet) return;
    detailLoading = true;
    if (!quiet) {
      msgsEl.textContent = '';
      const loading = document.createElement('div');
      loading.className = 'wb-empty';
      loading.textContent = 'LOADING TRANSCRIPT';
      msgsEl.appendChild(loading);
    }
    try {
      const res = await window.hallAPI.sessionDetail(id);
      if (!res || !res.ok) {
        if (!quiet) {
          msgsEl.textContent = '';
          const err = document.createElement('div');
          err.className = 'wb-empty';
          err.textContent = res && res.error === 'session-log-missing' ? '会话日志还没落盘' : '读不到这条会话的日志';
          msgsEl.appendChild(err);
        }
        return;
      }
      detail = res;
      detailId = id;
      renderedTurns = 12;
      activeEl.textContent = res.title || 'NO SESSION';
      renderThread();
      renderStats();
      renderSessions();
    } finally {
      detailLoading = false;
    }
  }

  function prettyJson(raw) {
    if (!raw) return '';
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return String(raw);
    }
  }

  function buildTool(block) {
    const box = document.createElement('div');
    box.className = 'wb-tool';
    const head = document.createElement('div');
    head.className = 'wb-tool-head';
    const name = document.createElement('b');
    name.textContent = block.name || 'tool';
    head.appendChild(name);
    if (block.summary) {
      const sum = document.createElement('span');
      sum.textContent = block.summary;
      head.appendChild(sum);
    }
    box.appendChild(head);

    const args = prettyJson(block.args && block.args.text);
    if (args && args !== '{}') {
      const pre = document.createElement('pre');
      pre.className = 'wb-tool-args';
      pre.textContent = args.length > 1200 ? args.slice(0, 1200) + '\n…' : args;
      box.appendChild(pre);
    }

    if (block.result) {
      const res = document.createElement('pre');
      res.className = 'wb-tool-res' + (block.result.failed ? ' is-error' : '');
      const body = block.result.text || '';
      res.textContent = body.length > 2400 ? body.slice(0, 2400) + '\n… (已截断)' : body || '(无输出)';
      box.appendChild(res);
      if (block.result.clipped) {
        const hint = document.createElement('span');
        hint.className = 'wb-tool-hint';
        hint.textContent = '输出过长，已截断';
        box.appendChild(hint);
      }
    } else {
      const wait = document.createElement('span');
      wait.className = 'wb-tool-hint';
      wait.textContent = '运行中…';
      box.appendChild(wait);
    }
    return box;
  }

  function buildProcess(items) {
    const wrap = document.createElement('details');
    wrap.className = 'wb-proc';
    const sum = document.createElement('summary');
    const label = document.createElement('span');
    label.className = 'wb-proc-label';
    label.textContent = '思考与工具';
    const meta = document.createElement('span');
    meta.className = 'wb-proc-meta';
    const thoughts = items.filter((x) => x.kind === 'thought').length;
    const tools = items.filter((x) => x.kind === 'tool').length;
    meta.textContent = [thoughts ? `${thoughts} 段思考` : '', tools ? `${tools} 次调用` : ''].filter(Boolean).join(' · ');
    sum.append(label, meta);
    wrap.appendChild(sum);

    const body = document.createElement('div');
    body.className = 'wb-proc-body';
    wrap.appendChild(body);

    // 一条会话可能有上千次工具调用：折叠时不建 DOM，展开时才填。
    let built = false;
    const fill = () => {
      if (built) return;
      built = true;
      for (const item of items) {
        if (item.kind === 'thought') {
          const d = document.createElement('details');
          d.className = 'wb-thought';
          const sum = document.createElement('summary');
          sum.textContent = '思考';
          d.appendChild(sum);
          // 思考正文也懒填，长会话里它们占大头
          d.addEventListener('toggle', () => {
            if (!d.open || d.dataset.built) return;
            d.dataset.built = '1';
            const pre = document.createElement('pre');
            pre.textContent = item.text || '';
            d.appendChild(pre);
          });
          body.appendChild(d);
        } else {
          body.appendChild(buildTool(item));
        }
      }
    };
    wrap.addEventListener('toggle', () => {
      if (wrap.open) fill();
    });
    return wrap;
  }

  function buildAi(block) {
    const box = document.createElement('div');
    box.className = 'wb-ai';
    const head = document.createElement('div');
    head.className = 'wb-ai-head';
    const who = document.createElement('span');
    who.className = 'wb-ai-who';
    who.textContent = 'DSH';
    head.appendChild(who);
    if (block.at) {
      const at = document.createElement('span');
      at.className = 'wb-ai-at';
      at.textContent = new Date(block.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      head.appendChild(at);
    }
    box.appendChild(head);
    const body = document.createElement('div');
    body.className = 'wb-ai-body';
    if (window.richText) window.richText.renderInto(body, block.text || '');
    else body.textContent = block.text || '';
    box.appendChild(body);
    return box;
  }

  function buildUser(block) {
    const box = document.createElement('div');
    box.className = 'wb-user';

    const head = document.createElement('div');
    head.className = 'wb-user-head';
    const who = document.createElement('span');
    who.className = 'wb-user-who';
    who.textContent = 'YOU';
    head.appendChild(who);
    if (block.at) {
      const at = document.createElement('span');
      at.className = 'wb-user-at';
      at.textContent = new Date(block.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      head.appendChild(at);
    }
    box.appendChild(head);

    const body = document.createElement('div');
    body.className = 'wb-user-body';
    if (window.richText) window.richText.renderInto(body, block.text || '');
    else body.textContent = block.text || '';
    box.appendChild(body);

    if (block.images && block.images.length) {
      const strip = document.createElement('div');
      strip.className = 'wb-user-imgs';
      for (const img of block.images) {
        const pic = document.createElement('img');
        pic.className = 'wb-img';
        pic.src = 'petattach://a/' + encodeURIComponent(img.id || '');
        pic.alt = img.name || 'image';
        pic.loading = 'lazy';
        pic.addEventListener('click', () => {
          pic.classList.toggle('is-zoom');
        });
        strip.appendChild(pic);
      }
      box.appendChild(strip);
    }
    return box;
  }

  let allTurns = [];
  let renderedTurns = 12;

  function renderThread() {
    msgsEl.textContent = '';
    turnEls = [];

    const msgs = (detail && detail.messages) || [];
    if (!msgs.length) {
      allTurns = [];
      renderNav();
      const empty = document.createElement('div');
      empty.className = 'wb-empty';
      empty.textContent = detailId ? '这条会话还没有消息。' : '左边还没有会话。点「新建会话」选一个工作区开始。';
      msgsEl.appendChild(empty);
      return;
    }

    const turns = [];
    let cur = null;
    for (const m of msgs) {
      if (m.kind === 'user') {
        cur = { user: m, blocks: [] };
        turns.push(cur);
        continue;
      }
      if (!cur) {
        cur = { user: null, blocks: [] };
        turns.push(cur);
      }
      cur.blocks.push(m);
    }
    allTurns = turns;

    // 上千条消息全量建 DOM 会卡住渲染进程：默认只画最近若干轮，往上翻再补。
    const start = Math.max(0, turns.length - renderedTurns);

    if (start > 0) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'wb-more';
      more.textContent = `加载更早的 ${start} 轮`;
      more.addEventListener('click', () => {
        renderedTurns += 20;
        renderThread();
      });
      msgsEl.appendChild(more);
    }

    const frag = document.createDocumentFragment();
    for (let ti = start; ti < turns.length; ti += 1) {
      const turn = turns[ti];
      const el = document.createElement('section');
      el.className = 'wb-turn';
      if (turn.user) el.appendChild(buildUser(turn.user));

      let proc = [];
      const flush = () => {
        if (!proc.length) return;
        el.appendChild(buildProcess(proc));
        proc = [];
      };
      for (const block of turn.blocks) {
        if (block.kind === 'text') {
          flush();
          el.appendChild(buildAi(block));
        } else {
          proc.push(block);
        }
      }
      flush();
      frag.appendChild(el);
      turnEls.push({ el, index: ti });
    }
    msgsEl.appendChild(frag);
    // 只让末尾几轮轻轻上浮：整屏 12 轮一起动会像闪屏
    turnEls.slice(-3).forEach((t, i) => {
      t.el.classList.add('is-enter');
      t.el.style.setProperty('--enter-i', String(i));
    });
    renderNav();
    if (stickBottom) msgsEl.scrollTop = msgsEl.scrollHeight;
    syncNavToScroll();
  }

  // 右侧刻度：一条用户提问一个点，点击跳到那一轮
  // 导航按「全部轮次」生成：点早期轮次时先把分页补上，再滚过去。
  function renderNav() {
    navEl.textContent = '';
    if (allTurns.length < 2) {
      navEl.hidden = true;
      return;
    }
    navEl.hidden = false;
    allTurns.forEach((turn, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'wb-nav-dot';
      dot.textContent = String(i + 1);
      const body = turn.user && turn.user.text ? String(turn.user.text).replace(/\s+/g, ' ').trim() : '';
      dot.title = body ? `${i + 1}. ${body.slice(0, 80)}` : `第 ${i + 1} 轮`;
      dot.addEventListener('click', () => {
        const needed = allTurns.length - i + 2;
        if (needed > renderedTurns) {
          renderedTurns = Math.max(renderedTurns + 20, needed);
          renderThread();
        }
        const target = turnEls.find((x) => x.index === i);
        if (target) {
          stickBottom = i === allTurns.length - 1;
          target.el.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }
        navEl.querySelectorAll('.wb-nav-dot').forEach((x) => x.classList.remove('is-active'));
        dot.classList.add('is-active');
      });
      navEl.appendChild(dot);
    });
    navActive = -1;
    syncNavToScroll();
  }

  // 滚动到哪一轮，右边的数字就跳到哪一轮（比只在点击时高亮更符合「导航」的意思）
  function syncNavToScroll() {
    if (!navEl || navEl.hidden || !turnEls.length) return;
    const boxTop = msgsEl.getBoundingClientRect().top;
    let idx = turnEls[0].index;
    for (const t of turnEls) {
      if (t.el.getBoundingClientRect().top - boxTop <= 28) idx = t.index;
      else break;
    }
    if (idx === navActive) return;
    navActive = idx;
    const dots = navEl.querySelectorAll('.wb-nav-dot');
    dots.forEach((dot, i) => {
      dot.classList.toggle('is-active', i === idx);
      dot.classList.toggle('is-passed', i < idx);
    });
    const active = dots[idx];
    if (active && navEl.scrollHeight > navEl.clientHeight + 2) {
      active.scrollIntoView({ block: 'nearest' });
    }
  }

  function fmtTokens(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return Math.round(v / 1e3) + 'K';
    return String(v);
  }

  function setStat(el, text) {
    if (!el) return;
    const b = el.querySelector('b');
    if (b) b.textContent = text;
  }

  // 统计条：轮/步 + 速度 / 总量 + 缓存命中 / 上下文占用
  function renderStats() {
    if (!detail || !detail.stats) {
      statsEl.hidden = true;
      return;
    }
    statsEl.hidden = false;
    const c = detail.counters || {};
    const st = detail.stats;

    const turns = c.turns || st.turns || 0;
    const steps = c.steps || 0;
    const speed = st.tokPerSec ? ` · ${st.tokPerSec} tok/s` : '';
    setStat(statTurns, `${turns} 轮 ${steps} 步${speed}`);

    const total = (st.tokens && st.tokens.total) || 0;
    setStat(statTokens, `${fmtTokens(total)} tok · 缓存命中 ${st.cacheHit || 0}%`);

    const used = (st.context && st.context.used) || 0;
    const win = (st.context && st.context.window) || 0;
    const pct = win ? Math.max(1, Math.round((used / win) * 100)) : 0;
    setStat(statCtx, win ? `${pct}%` : '—');
    if (statCtx) statCtx.title = win ? `${used} / ${win} tokens` : '';
  }

  // ---------------------------------------------------------------------------
  // 附件
  // ---------------------------------------------------------------------------

  const TEXT_EXT = /\.(txt|md|markdown|json|jsonc|csv|tsv|log|ya?ml|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|c|h|cpp|hpp|sh|zsh|toml|ini|env|sql)$/i;

  function renderAttachments() {
    stripEl.textContent = '';
    if (!pending.length) {
      stripEl.hidden = true;
      return;
    }
    stripEl.hidden = false;
    pending.forEach((item, idx) => {
      const chip = document.createElement('div');
      chip.className = 'wb-attach' + (item.kind === 'image' ? ' is-img' : '');
      if (item.kind === 'image') {
        const pic = document.createElement('img');
        pic.src = item.preview;
        chip.appendChild(pic);
      }
      const name = document.createElement('span');
      name.textContent = item.name + (item.kind === 'text' ? ` · ${Math.round(item.text.length / 1024)}K` : '');
      chip.appendChild(name);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'wb-attach-x';
      del.textContent = '×';
      del.addEventListener('click', () => {
        pending.splice(idx, 1);
        renderAttachments();
      });
      chip.appendChild(del);
      stripEl.appendChild(chip);
    });
  }

  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(file);
    });
  }

  function readAsText(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(fr.error);
      fr.readAsText(file);
    });
  }

  async function addFiles(files) {
    for (const file of Array.from(files || [])) {
      if (!file) continue;
      if (file.type.startsWith('image/') && file.size <= 8 * 1024 * 1024) {
        const dataUrl = await readAsDataUrl(file);
        pending.push({
          kind: 'image',
          name: file.name || 'image.png',
          type: file.type,
          b64: dataUrl.split(',')[1] || '',
          preview: dataUrl,
        });
      } else if (TEXT_EXT.test(file.name || '') && file.size <= 1024 * 1024) {
        const text = await readAsText(file);
        pending.push({ kind: 'text', name: file.name, text: text.slice(0, 200000) });
      } else {
        console.warn('[工作台] 不支持的附件：' + file.name);
      }
    }
    renderAttachments();
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.multiple = true;
  fileInput.accept = 'image/*,.txt,.md,.json,.jsonc,.csv,.tsv,.log,.yml,.yaml,.xml,.html,.css,.js,.mjs,.cjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.c,.h,.cpp,.hpp,.sh,.zsh,.toml,.ini,.env,.sql';
  fileInput.hidden = true;
  document.body.appendChild(fileInput);
  fileInput.addEventListener('change', () => {
    addFiles(fileInput.files);
    fileInput.value = '';
  });

  // ---------------------------------------------------------------------------
  // 组装
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // 工作台动画：manifest 驱动的 CSS sprite 播放器（§8.5）
  //
  // 场景：团队 = 客厅；单人 = 当前模型自己的房间（非预设回退 DS）。
  // 状态：approval > work > idle；团队非预设模型在忙时用 terminal 占位。
  // 播放：requestAnimationFrame 读 manifest，不用 GIF；隐藏/失焦暂停。
  // ---------------------------------------------------------------------------

  const animManifest = window.WB_ANIM_MANIFEST || null;
  const animStage = $('anim-stage');
  const animLayers = [$('anim-layer-a'), $('anim-layer-b')].filter(Boolean);
  const animBox = document.querySelector('#anim-slot .t76-anim-inner');
  let animClip = null;
  let animClipKey = '';
  let animScene = '';
  let animIndex = -1;
  let animStarted = 0;
  let animRaf = 0;
  let animCurrentLayer = 0;
  let animFadeTimer = 0;
  let animPausedAt = 0;
  const animReduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---- 墙上的角色物件（纯线条，照立绘） ----
  // DS=米饭/小鲸鱼，Kimi=月亮/长笛，GLM=眼罩/一筐鸡蛋。
  // 团队客厅不属于任何单人房间：每次进入从鲸鱼/眼罩/长笛里随机抽两件，左右各一。
  const WALL_ICON_SVG = {
    rice: '<svg viewBox="0 0 24 24"><path d="M3.4 11.6h17.2"/><path d="M4.6 11.6c.6 4.4 3.5 7 7.4 7s6.8-2.6 7.4-7"/><path d="M6.2 11.6c0-2.6 2.6-4.4 5.8-4.4s5.8 1.8 5.8 4.4"/><path d="M9.2 9.4c.4-.5.6-1 .5-1.6"/><path d="M12 8.6c.4-.5.6-1 .5-1.6"/><path d="M14.8 9.4c.4-.5.6-1 .5-1.6"/><path d="M8.8 4.2c.6-.9.3-1.6-.2-2.3"/><path d="M12.2 4.6c.6-.9.3-1.6-.2-2.3"/></svg>',
    whale: '<svg viewBox="0 0 24 24"><path d="M2.9 12.2c0-2.8 3.4-5 7.5-5 3 0 5.6 1.1 6.7 2.8"/><path d="M2.9 12.2c0 2.8 3.4 5 7.5 5 3.2 0 5.9-1.3 6.9-3.2"/><path d="M17.2 9.9c1.5-.9 3-1.3 4.4-1.1-.7 1.4-1.8 2.5-3.2 3.2"/><path d="M17.2 14.3c1.5.9 3 1.3 4.4 1.1-.7-1.4-1.8-2.5-3.2-3.2"/><circle cx="6.9" cy="12" r=".6"/><path d="M12.2 7.2c0-1.1.6-2 1.6-2.5"/><path d="M14.6 7.7c.4-.7 1-1.1 1.8-1.3"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M15.6 3.4a8.6 8.6 0 1 0 4.9 12.4 7 7 0 0 1-4.9-12.4z"/><path d="M5.6 4.6l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z"/><path d="M6.2 17.4l.4 1 .9.4-.9.4-.4 1-.4-1-.9-.4.9-.4z"/></svg>',
    flute: '<svg viewBox="0 0 24 24"><g transform="rotate(-38 12 12)"><rect x="2.4" y="10.9" width="19.2" height="2.2" rx="1.1"/><path d="M4.6 10.9v2.2"/><circle cx="7.6" cy="12" r=".55"/><circle cx="10.2" cy="12" r=".55"/><circle cx="12.8" cy="12" r=".55"/><path d="M16.4 10.9v2.2"/><path d="M18.9 10.9v2.2"/></g><circle cx="5.4" cy="6.6" r="1"/><path d="M6.4 6.6V3.8"/><path d="M6.4 3.8c.9-.3 1.7-.1 2.2.4"/></svg>',
    eyepatch: '<svg viewBox="0 0 24 24"><path d="M5.2 10.6c-1 .2-1.8.7-2.4 1.4"/><path d="M18.8 10.6c1 .2 1.8.7 2.4 1.4"/><ellipse cx="12" cy="12" rx="6.3" ry="3.3"/><ellipse cx="12" cy="12" rx="7.3" ry="4.2" stroke-dasharray=".9 2.4"/><path d="M11.3 10.8l1.4 1.4M12.7 10.8l-1.4 1.4"/><circle cx="19.6" cy="15.6" r=".85"/><path d="M19.6 14.75v-.5"/></svg>',
    eggs: '<svg viewBox="0 0 24 24"><path d="M4.8 12.2h14.4"/><path d="M4.8 12.2 6.2 19.3c.2 1 1.1 1.7 2.1 1.7h7.4c1 0 1.9-.7 2.1-1.7l1.4-7.1"/><ellipse cx="9" cy="9.6" rx="1.7" ry="1.8"/><ellipse cx="12" cy="8.6" rx="1.7" ry="1.8"/><ellipse cx="15" cy="9.6" rx="1.7" ry="1.8"/><path d="M7 15.4h10"/><path d="M7.6 18h8.8"/></svg>',
  };
  const WALL_SINGLE = {
    ds: ['rice', 'whale'],
    kimi: ['moon', 'flute'],
    glm: ['eyepatch', 'eggs'],
  };
  const WALL_TEAM_POOL = ['whale', 'eyepatch', 'flute'];
  let wallTeamPick = null;
  let wallIconKey = '';

  function paintWallIcons(scene) {
    const left = $('anim-icon-left');
    const right = $('anim-icon-right');
    if (!left || !right) return;

    // 离开团队就把这次抽到的两件丢掉，下次进客厅重新抽
    if (scene !== 'team') wallTeamPick = null;

    let pair;
    if (scene === 'team') {
      if (!wallTeamPick) {
        const pool = WALL_TEAM_POOL.slice();
        for (let i = pool.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const swap = pool[i];
          pool[i] = pool[j];
          pool[j] = swap;
        }
        wallTeamPick = [pool[0], pool[1]];
      }
      pair = wallTeamPick;
    } else {
      pair = WALL_SINGLE[scene] || WALL_SINGLE.ds;
    }

    const key = scene + ':' + pair.join('|');
    if (key === wallIconKey) return;
    wallIconKey = key;
    left.innerHTML = WALL_ICON_SVG[pair[0]] || '';
    right.innerHTML = WALL_ICON_SVG[pair[1]] || '';
    left.dataset.on = '1';
    right.dataset.on = '1';
  }


  function animMode() {
    return document.body.dataset.wbMode === 'team' ? 'team' : 'solo';
  }

  function animModelCharacter() {
    const variant = window.PetModelVariant
      ? window.PetModelVariant.variantOf(
        modelCur && modelCur.provider,
        modelCur && modelCur.model,
        modelCur && modelCur.name
      )
      : 'ds';
    // 单人只有一个房间：认不出的模型回退 DS，不因为换了个自定义模型就空着。
    return variant === 'other' ? 'ds' : variant;
  }

  // 团队里的「DS 看终端」按模型触发：三个职责只要有一个用的是三档预设之外的模型，
  // 就让 DS 去机房盯着。判定只看 provider/model，不看 character —— 角色是内部人格，
  // 用户在界面上换的是模型。
  function animTeamHasUnknownModel() {
    const bindings = window.__wbTeamBindings;
    if (!bindings || !window.PetModelVariant) return false;
    return ['lead', 'coder', 'tester'].some((duty) => {
      const b = bindings[duty];
      if (!b || !b.model) return false;
      return window.PetModelVariant.variantOf(b.provider, b.model) === 'other';
    });
  }

  function animWantState(scene) {
    if (state) {
      // 用队列口径而不是 state.approvals.length：点完最后一张后立刻回 work，
      // 不要等 DSH 把卡从 DOM 里删掉才切状态。
      if (pendingApprovals() > 0) return 'approval';
      if (scene === 'team' && animTeamHasUnknownModel() && state.busy) return 'terminal';
      if (state.busy) return 'work';
    }
    return 'idle';
  }

  function animPick(scene, want) {
    const scenes = (animManifest && animManifest.clips) || {};
    const own = scenes[scene] || {};
    if (own[want]) return { scene, clip: own[want] };
    if (own.idle) return { scene, clip: own.idle };
    if (scene !== 'ds' && scenes.ds && scenes.ds.idle) return { scene: 'ds', clip: scenes.ds.idle };
    if (scenes.team && scenes.team.idle) return { scene: 'team', clip: scenes.team.idle };
    return null;
  }

  function animSheet(clip) {
    return 'assets/anim/' + clip.sheet;
  }

  function animPaintFrame(layer, clip, index, force) {
    if (!layer || !clip || !animStage) return false;
    const w = animStage.clientWidth;
    const h = animStage.clientHeight;
    if (w < 2 || h < 2) return false;
    const url = animSheet(clip);
    if (force || layer.dataset.sheet !== url) {
      layer.style.backgroundImage = 'url("' + url + '")';
      layer.dataset.sheet = url;
    }
    const n = clip.ms.length;
    layer.style.backgroundSize = (w * n) + 'px ' + h + 'px';
    layer.style.backgroundPosition = (-index * w) + 'px 0px';
    return true;
  }

  function animFit() {
    if (!animStage || !animBox) return;
    const boxW = animBox.clientWidth;
    const boxH = animBox.clientHeight;
    if (boxW < 2 || boxH < 2) return;
    const w = Math.min(boxW, boxH * 16 / 9);
    const h = w * 9 / 16;
    animStage.style.width = Math.floor(w) + 'px';
    animStage.style.height = Math.floor(h) + 'px';
    if (animClip && animIndex >= 0 && animPaintFrame(animLayers[animCurrentLayer], animClip, animIndex, true)) {
      animStage.dataset.ready = '1';
    }
  }

  function animPreload(scene, current) {
    const scenes = (animManifest && animManifest.clips) || {};
    const own = scenes[scene] || {};
    const next = current === 'idle' ? 'work' : current === 'work' ? 'approval' : 'idle';
    const clip = own[next];
    if (!clip) return;
    const image = new Image();
    image.src = animSheet(clip);
  }

  function animSwitch(scene, stateKey, clip, hard, startIndex) {
    const next = (animCurrentLayer + 1) % 2;
    const nextEl = animLayers[next];
    const oldEl = animLayers[animCurrentLayer];
    if (!nextEl) return;

    // 随机起始帧只改变「从哪一帧起跑」，之后仍按 manifest 顺序循环。
    const cycle = window.__petAnimCycle;
    const start = cycle && cycle.clampIndex ? cycle.clampIndex(clip, startIndex) : 0;
    const offset = cycle && cycle.offsetForIndex ? cycle.offsetForIndex(clip, start) : 0;

    clearTimeout(animFadeTimer);
    animClip = clip;
    animScene = scene;
    animClipKey = scene + ':' + stateKey + ':' + clip.sheet;
    animIndex = start;
    animStarted = performance.now() - offset;

    if (hard || animReduced) {
      nextEl.style.transition = 'none';
      animPaintFrame(nextEl, clip, start, true);
      nextEl.classList.add('is-on');
      void nextEl.offsetWidth;
      nextEl.style.transition = '';
      if (oldEl) oldEl.classList.remove('is-on');
    } else {
      animPaintFrame(nextEl, clip, start, true);
      nextEl.classList.add('is-on');
      animFadeTimer = setTimeout(() => {
        if (oldEl) oldEl.classList.remove('is-on');
      }, 170);
    }
    animCurrentLayer = next;
    if (animPaintFrame(nextEl, clip, start, true)) animStage.dataset.ready = '1';
    animPreload(scene, stateKey);
    animStart();
  }

  function animTick(now) {
    if (!animClip || animPausedAt) return;
    const total = animClip.ms.reduce((sum, ms) => sum + ms, 0);
    if (total <= 0) {
      animRaf = requestAnimationFrame(animTick);
      return;
    }
    const cycle = window.__petAnimCycle;
    let index = 0;
    if (cycle && cycle.frameIndexAt) {
      index = cycle.frameIndexAt(animClip, now - animStarted);
    } else {
      let at = (now - animStarted) % total;
      if (at < 0) at = 0;
      let cursor = 0;
      for (let i = 0; i < animClip.ms.length; i += 1) {
        cursor += animClip.ms[i];
        if (at < cursor) { index = i; break; }
      }
    }
    if (index !== animIndex) {
      animIndex = index;
      animPaintFrame(animLayers[animCurrentLayer], animClip, index, false);
    }
    animRaf = requestAnimationFrame(animTick);
  }

  function animStart() {
    if (!animClip || animPausedAt || animRaf) return;
    animRaf = requestAnimationFrame(animTick);
  }

  function animPause() {
    if (animPausedAt) return;
    animPausedAt = performance.now();
    if (animRaf) cancelAnimationFrame(animRaf);
    animRaf = 0;
  }

  function animResume() {
    if (!animPausedAt) { animStart(); return; }
    animStarted += performance.now() - animPausedAt;
    animPausedAt = 0;
    animStart();
  }

  // ---- CRT 频道切换 ----
  // 换模型 / 单人↔团队：画面压成一条亮线（260ms）→ 换 clip → 展开（260ms）。
  // 不再用金属门遮挡；两侧墙跟着断电/上电，整体像老显示器换台。
  const CRT_SHUT_MS = 260;
  const CRT_HOLD_MS = 120;
  let crtSwapping = false;
  let crtHeld = false;
  let animSceneCur = null;

  function crtStage() {
    return $('anim-stage');
  }

  function crtSlot() {
    return $('anim-slot');
  }

  function crtShut() {
    const stage = crtStage();
    if (!stage) return false;
    stage.classList.add('is-crt-shut');
    const slot = crtSlot();
    if (slot) slot.classList.add('is-crt');
    return true;
  }

  function crtLift() {
    const stage = crtStage();
    if (stage) stage.classList.remove('is-crt-shut');
    const slot = crtSlot();
    if (slot) slot.classList.remove('is-crt');
  }

  // 专注：画面压暗 + 动画停住，不再整块遮住
  function crtHold(on) {
    if (crtHeld === on) return;
    crtHeld = on;
    const slot = crtSlot();
    if (slot) slot.classList.toggle('is-dim', on);
    if (on) animPause();
    else {
      animResume();
      // 专注期间换过模型/模式的话，这里补一次
      paintAnim();
    }
  }

  function paintAnimClip(scene) {
    const want = animWantState(scene);
    const picked = animPick(scene, want);
    if (!picked) return;
    const key = picked.scene + ':' + want + ':' + picked.clip.sheet;
    if (key === animClipKey) return;
    const hard = Boolean(animClip && animScene === picked.scene
      && ((animClip.state === 'work' && want === 'terminal')
        || (animClip.state === 'terminal' && want === 'work')));
    // 团队 terminal：每次进入随机一个起始帧（契约 §8.5.5）；
    // 单模型非预设仍回退 DS，不随机、不走 terminal。
    const cycle = window.__petAnimCycle;
    const startIndex = picked.scene === 'team' && want === 'terminal' && cycle && cycle.pickStartIndex
      ? cycle.pickStartIndex(picked.clip)
      : 0;
    animSwitch(picked.scene, want, picked.clip, hard, startIndex);
  }

  function paintAnim() {
    if (!animManifest || !animStage || animLayers.length < 2) return;
    animFit();
    const scene = animMode() === 'team' ? 'team' : animModelCharacter();
    paintWallIcons(scene);

    // 第一次进来：直接出画面，不做转场。
    if (animSceneCur === null) {
      animSceneCur = scene;
      paintAnimClip(scene);
      return;
    }

    // 身份变了（换模型 / 换模式）：压成亮线 → 换 clip → 展开。
    if (animSceneCur !== scene) {
      animSceneCur = scene;
      if (crtSwapping || crtHeld) return;
      if (!crtShut()) {
        paintAnimClip(scene);
        return;
      }
      crtSwapping = true;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        crtSwapping = false;
        if (!crtHeld) crtLift();
        // 切换途中目标又变了（换模式时模型回退、或连点两次）：
        // 补一次，别把画面停在旧场景上。
        const want = animMode() === 'team' ? 'team' : animModelCharacter();
        if (animScene !== want) setTimeout(paintAnim, 0);
      };
      // 兜底：连点换模型、或换帧时抛错，都不能把画面永久压成一条线
      const guard = setTimeout(finish, CRT_SHUT_MS + CRT_HOLD_MS + 900);
      setTimeout(() => {
        try {
          paintAnimClip(scene);
        } catch (err) {
          console.warn('[工作台] 换动画失败：' + (err && err.message));
        }
        setTimeout(() => {
          clearTimeout(guard);
          finish();
        }, CRT_HOLD_MS);
      }, CRT_SHUT_MS);
      return;
    }

    if (crtSwapping || crtHeld) return;
    // 画面停在关闭态（异常中断留下的）时顺手复位
    const stage = crtStage();
    if (stage && stage.classList.contains('is-crt-shut')) crtLift();
    paintAnimClip(scene);
  }

  // 专注模式由 renderFocus 广播；这里只管压暗和动画的停/走。
  window.addEventListener('wb:focus', (event) => {
    crtHold(Boolean(event.detail && event.detail.immersive));
  });
  if (document.body.classList.contains('focus-mode')) crtHold(true);

  document.addEventListener('visibilitychange', () => {
    if (crtHeld) return; // 专注模式：动画也不该被窗口事件叫醒
    if (document.hidden) animPause();
    else animResume();
  });
  window.addEventListener('blur', () => { if (!crtHeld) animPause(); });
  window.addEventListener('focus', () => { if (!crtHeld) animResume(); });
  window.addEventListener('wb:mode', () => paintAnim());
  // 模式徽标是最早更新的，dataset 落到 body 上再补一次重绘：
  // 否则切模式和换场景撞在一起时，画面会停在旧房间。
  if (window.MutationObserver) {
    new MutationObserver(() => paintAnim()).observe(document.body, {
      attributes: true,
      attributeFilter: ['data-wb-mode'],
    });
  }
  if (window.ResizeObserver && animBox) new ResizeObserver(animFit).observe(animBox);
  window.addEventListener('resize', animFit);

  function syncAnimHeight() {
    const anim = $('anim-slot');
    const rail = $('status-rail');
    if (!anim || !rail) return;
    let h = rail.getBoundingClientRect().height;
    // 专注卡片是临时插进状态栏的：它一出现就把左栏撑高，
    // 动画区高度跟着它长——专注一开画面就变大。这里把它刨掉，
    // 专注前后动画区保持同一尺寸。
    const card = $('focus-card');
    if (card && !card.hidden) {
      const cs = getComputedStyle(card);
      h -= card.offsetHeight
        + (parseFloat(cs.marginTop) || 0)
        + (parseFloat(cs.marginBottom) || 0);
    }
    h = Math.round(h);
    if (h > 0) anim.style.setProperty('--anim-h', h + 'px');
  }

  if (window.ResizeObserver) {
    const rail = $('status-rail');
    if (rail) new ResizeObserver(syncAnimHeight).observe(rail);
    const grid = $('work-grid');
    if (grid) new ResizeObserver(syncAnimHeight).observe(grid);
  }
  window.addEventListener('resize', syncAnimHeight);
  syncAnimHeight();

  function apply(next) {
    if (!next || next.v !== 1) return;
    const prevBusy = state ? state.busy : false;
    state = next;
    root.hidden = false;

    busyEl.hidden = !next.busy;
    stopEl.hidden = !next.busy;
    sendBtn.disabled = false;
    if (!detailId) activeEl.textContent = (next.active && next.active.title) || 'NO SESSION';

    // 只有「DSH 还没进入主界面」时才提示授权；正文里出现「确认身份」不算
    const needAuth = next.stage === 'auth' && !next.hasComposer;
    if (needAuth) {
      authEl.hidden = false;
      authDesc.textContent = next.auth || '点一下完成授权，之后不会再问。';
    } else {
      authEl.hidden = true;
    }

    // 先算队列再画动画：动画的 approval 状态跟界面用同一份「还有几张没点」。
    renderApprovals();
    paintAnim();
    // DSH 就绪后才读得到模型：输入框一出现就补一次
    if (next.hasComposer && !modelCur && Date.now() - lastModelTry > 3000) {
      lastModelTry = Date.now();
      refreshModel();
    }
    const activeId = next.active && next.active.id ? next.active.id : '';
    // 正在切会话时先别自动读日志：等 openSession 确认 DSH 真切过去了再读，
    // 否则会出现「界面已经是新会话、消息却还发进旧会话」。
    if (!switchingId && activeId && activeId !== detailId) loadDetail(activeId);
    // 一轮结束：DSH 日志落盘之后重新读一次，拿到最新回答
    if (prevBusy && !next.busy && detailId) setTimeout(() => loadDetail(detailId, true), 900);
    renderSessions();
  }

  // 团队派发失败时把正文还给输入框：调用方（ui-router）只负责判断，
  // 不该再复制一份 input 的 DOM 逻辑。
  window.__wbRestoreDraft = (text) => {
    input.value = String(text || '');
    input.style.height = 'auto';
    input.style.height = Math.min(96, input.scrollHeight) + 'px';
    input.focus();
  };

  async function send() {
    const text = input.value.trim();
    const images = pending.filter((a) => a.kind === 'image');
    const docs = pending.filter((a) => a.kind === 'text');
    if (!text && !images.length && !docs.length) return;

    let body = text;
    for (const doc of docs) {
      body += (body ? '\n\n' : '') + `【附件 ${doc.name}】\n\`\`\`\n${doc.text}\n\`\`\``;
    }

    input.value = '';
    input.style.height = 'auto';
    stickBottom = true;

    if (images.length) {
      for (const img of images) {
        const res = await cmd('attach', { name: img.name, type: img.type, b64: img.b64 });
        if (!res || !res.ok) {
          // 附件没进去就别装作发出去了：告诉用户是哪一张，正文仍可继续发。
          showToast('图片附加失败：' + img.name, 3600);
          console.warn('[工作台] 图片附加失败：' + img.name);
        }
        await sleep(320);
      }
    }

    pending = [];
    renderAttachments();

    const payload = body || '请看我上传的图片。';
    // 团队模式下这条不直接发出去：交给 ui-router 包成任务单，由 Lead 拆解派活。
    // 返回 true 表示它接了，这里就别再发原话。
    if (window.__wbTakeSend) {
      let taken = false;
      try {
        taken = await window.__wbTakeSend(payload);
      } catch (err) {
        console.warn('[工作台] 团队派发失败，改走普通发送：' + (err && err.message));
      }
      if (taken) {
        if (detailId) setTimeout(() => loadDetail(detailId, true), 1600);
        return;
      }
    }

    const sent = await cmd('send', payload);
    if (!sent || !sent.ok) {
      // 以前这里不看返回值：映射层找不到输入框时消息直接消失，用户以为发出去了。
      // 把正文放回输入框，光标留在末尾，顺手说一句为什么没发出去。
      input.value = body;
      input.style.height = 'auto';
      input.style.height = Math.min(96, input.scrollHeight) + 'px';
      showToast((sent && sent.message) || '消息没发出去：DSH 的输入框还没准备好，稍等一下再试。', 4200);
      return;
    }
    if (detailId) setTimeout(() => loadDetail(detailId, true), 1200);
  }

  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    send();
  });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(96, input.scrollHeight) + 'px';
  });
  input.addEventListener('paste', (event) => {
    const files = event.clipboardData && event.clipboardData.files;
    if (files && files.length) {
      event.preventDefault();
      addFiles(files);
    }
  });

  const compose = $('compose-panel');
  compose.addEventListener('dragover', (event) => {
    event.preventDefault();
    compose.classList.add('is-drop');
  });
  compose.addEventListener('dragleave', () => compose.classList.remove('is-drop'));
  compose.addEventListener('drop', (event) => {
    event.preventDefault();
    compose.classList.remove('is-drop');
    if (event.dataTransfer && event.dataTransfer.files) addFiles(event.dataTransfer.files);
  });

  const archBtn = $('btn-arch-toggle');
  if (archBtn) {
    archBtn.addEventListener('click', () => {
      showArchived = !showArchived;
      archBtn.dataset.on = showArchived ? '1' : '0';
      renderSessions();
    });
  }

  sendBtn.addEventListener('click', send);
  if (modelBtn) modelBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleModelMenu();
  });
  newBtn.addEventListener('click', () => {
    pendingWs = '';
    openWsPicker(newBtn);
  });
  // 添加工作区：选文件夹 → 写进 DSH 的 workspace.json → 刷新左栏分组
  const addWsBtn = $('wb-add-ws');
  if (addWsBtn) {
    addWsBtn.addEventListener('click', async () => {
      if (addWsBtn.disabled) return;
      if (!window.hallAPI || !window.hallAPI.pickWorkspace) {
        showToast('这个版本还不支持添加工作区');
        return;
      }
      addWsBtn.disabled = true;
      try {
        const res = await window.hallAPI.pickWorkspace();
        if (res && res.ok) {
          await loadSessionIndex(true);
          showToast(
            (res.existed ? '这个文件夹已经在工作区里：' : '已添加工作区：')
              + (res.title || res.path || '')
              + (res.restartHint ? '（' + res.restartHint + '）' : '')
          );
        } else if (res && res.message) {
          showToast(res.message);
        }
      } catch (err) {
        showToast('添加工作区失败：' + (err && err.message ? err.message : err));
      } finally {
        addWsBtn.disabled = false;
      }
    });
  }
  // 停手要连带队友：只发 stop 的话 Lead 停了，已经派出去的 Coder/Tester 还会跑完
  stopEl.addEventListener('click', () => {
    stopEl.disabled = true;
    const done = (res) => {
      stopEl.disabled = false;
      const n = res && res.children;
      if (n) showToast(`已停手，打断 ${res.accepted || 0}/${n} 个队友`);
    };
    // 团队任务必须走 teamCancel：stopAll 只停主会话，runner 看到 busy=false
    // 会以为任务跑完了，把状态记成 done。teamCancel 会先取消 runner。
    const call = window.hallAPI
      && (window.hallAPI.teamCancel || window.hallAPI.stopAll);
    if (call) call().then(done).catch(() => { stopEl.disabled = false; });
    else cmd('stop').then(done).catch(() => { stopEl.disabled = false; });
  });
  grantBtn.addEventListener('click', () => cmd('grant'));
  attachBtn.addEventListener('click', () => fileInput.click());
  if (approvalAllowEl) approvalAllowEl.addEventListener('click', () => submitApproval('approve'));
  if (approvalDenyEl) approvalDenyEl.addEventListener('click', () => submitApproval('deny'));
  if (approvalNativeEl) {
    approvalNativeEl.addEventListener('click', () => {
      if (window.hallAPI.openNative) window.hallAPI.openNative();
    });
  }
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      await loadSessionIndex(true);
      if (detailId) await loadDetail(detailId, true);
      syncBtn.disabled = false;
    });
  }
  const nativeBtn = $('wb-native');
  if (nativeBtn) {
    nativeBtn.addEventListener('click', () => {
      if (window.hallAPI.openNative) window.hallAPI.openNative();
    });
  }

  window.hallAPI.onMapState(apply);
  loadSessionIndex();
  // DSH 刚起来时可能还没有输入框，读不到模型：连试几次直到读到
  let modelTries = 0;
  (async function bootModel() {
    // DSH 冷启动常常要 20–40 秒（Windows 上更慢），18 秒就放弃的话模型栏会
    // 一直空着。这里放宽到约 2 分钟，失败日志每 10 次才打一条，别刷屏。
    while (modelTries < 60) {
      try {
        if (await refreshModel()) return;
      } catch (err) {
        if (modelTries % 10 === 0) console.warn('[工作台] 读模型失败：' + err.message);
      }
      modelTries += 1;
      await sleep(2000);
    }
    console.warn('[工作台] 模型信息一直没读到');
  })();
  paintAnim();
  setInterval(refreshModel, 45000);
  setInterval(() => loadSessionIndex(), 20000);
})();
