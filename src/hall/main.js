// =============================================================================
// Prompt Pet · Hall（工作台大厅）
//
// 职责：
//   1. 管理大厅窗口（左侧场景占位 + 右侧显示器外壳）
//   2. 在显示器屏幕区域叠一个 WebContentsView，加载用户自己的 DSH
//   3. 维护「提交后 10 秒 → 工作态」的状态机（当前用占位视觉，后续换视频）
//   4. 大厅 ↔ 桌宠 的模式切换
//
// 设计约束（来自前几轮实测）：
//   · DSH 的 Web UI 不能 iframe（SameSite=Strict + Sec-Fetch-Site 拦截）
//   · 只能用顶层 WebContentsView 加载带 token 的 URL
//   · WebContentsView 是原生层，会盖住 HTML，所以屏幕区域必须是精确矩形
// =============================================================================

'use strict';

const {
  BrowserWindow,
  WebContentsView,
  ipcMain,
  screen,
  shell,
  dialog,
  powerMonitor,
  Notification,
  clipboard,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const credentials = require('./credentials');
const dshLogin = require('./dsh-login');
const syncProfile = require('./sync-profile');
const persona = require('./persona');
const memory = require('./memory');
const pack = require('./pack');
const lifecycle = require('./lifecycle');
const workspaces = require('./workspaces');
const guide = require('./guide');
const dshLocate = require('./dsh-locate');
const cmdShim = require('./cmd-shim');
const { BACKEND } = require('./backend-meta');
const logger = require('./logger');
const diagnostics = require('./diagnostics');
const stats = require('./stats');
const migrate = require('./migrate');
const focus = require('./focus');
const notices = require('./notices');
const panels = require('./panels');
const personaPresets = require('./persona-presets');
const lineDiff = require('./diff');
const usage = require('./usage');
const markdown = require('./markdown');
const hooks = require('./hooks');
const hookPresets = require('./hook-presets');

const HALL_HTML = path.join(__dirname, 'index.html');
const HALL_PRELOAD = path.join(__dirname, 'preload.js');
const DSH_PROBE = path.join(__dirname, 'dsh-probe.js');

// 窗口最小尺寸：720 是 13 寸屏左右分屏的常见宽度，
// 再往下 DSH 的对话区就不够用了。
const MIN_HALL_WIDTH = 720;
const MIN_HALL_HEIGHT = 620;

const WORK_DELAY_MS = 10 * 1000;      // 提交后 10 秒仍在进行 → 工作态
const WORK_HOLD_MS = 60 * 1000;       // 无新提交 60 秒 → 退出工作态
// 生成信号（停止按钮）最长可信多久。一次生成正常不会跑这么久；
// 超过就说明探针丢了 busy=false，必须自愈，否则会永远停在「工作中」。
const DSH_BUSY_MAX_MS = 12 * 60 * 1000;
// 空闲判定被推迟时的重查间隔
const IDLE_RECHECK_MS = 15 * 1000;
const DEFAULT_DSH_URL = '';
const DSH_START_TIMEOUT_MS = 90 * 1000;

// 关掉大厅后 DSH 不立刻杀：再打开时能秒进，不用重新等启动。
// 十分钟还没有人回来，才认为这次真的用完了。
const DSH_IDLE_STOP_MS = 10 * 60 * 1000;

// 系统级空闲（键鼠无输入）超过这个值，就当人不在电脑前
const SYSTEM_IDLE_SLEEP_MS = 5 * 60 * 1000;
const SYSTEM_IDLE_POLL_MS = 30 * 1000;

let appRef = null;
let getPetWindow = () => null;

let hallWindow = null;
let dshView = null;
let lastBounds = null;
let lastLoadError = '';

let config = {
  dshUrl: DEFAULT_DSH_URL,
  manualDshUrl: DEFAULT_DSH_URL,
  autoStart: true,
  dshBin: '',
  workspaceDir: '',
  windowBounds: null,
  notifyMode: 'all',
  theme: 'night',
  sound: { kind: 'rain', volume: 40, enabled: false },
  dnd: { on: false, start: '23:30', end: '08:00' },
  pomodoroMinutes: 25,
  hooks: [],
};
let dshStatus = 'unconfigured'; // unconfigured | loading | ready | error
let dshMessage = '';

let dshProc = null;
let dshStarting = false;
let dshViewHidden = false;
let dshAttached = false;

// 招式库的模型精排：请求 id → resolve。桌宠那边算完再回来。
const recommendWaiters = new Map();
const manualStops = new WeakSet();

// 自动重连
let restartTimer = null;
let restartAttempt = 0;

// DSH 生命周期与窗口解耦：关窗后延迟停服
let dshIdleTimer = null;

// 真实生成状态（由 dsh-probe 上报）
let dshBusy = false;
let busyStartedAt = 0;
let lastNotifyAt = 0;

// dsh --version 只查一次；换路径时清空
let dshVersionCache = null;

// DSH 启动耗时（诊断用）：从拉起进程到页面加载完成
let dshStartAt = 0;
let dshStartMs = 0;

// 陪伴统计：按天聚合，60 秒一个 tick
let hallStats = stats.blank();
let statsFile = '';
let statsSaveTimer = null;
let statsTickTimer = null;
let lastActiveTickAt = 0;
let focusStartedAt = 0;
// 手动切场景后的一段时间内不被空闲判定覆盖
let manualStateUntil = 0;

// 专注模式（番茄钟）：计时在主进程，窗口关了也准
let focusSession = focus.blank();
let focusTimer = null;
let lastFocusPushAt = 0;

// 脚本钩子：最近一次运行结果只放内存，退出就没了
const hookBusy = new Set();
const hookRuns = new Map();
let activeHooks = new Set();

// 通知中心
let noticesFile = '';
let noticesData = notices.blank();
let noticesSaveTimer = null;

let state = 'work'; // work | eat | sleep
let lastSubmitAt = 0;
let workTimer = null;
let idleTimer = null;
let ipcReady = false;

// 系统休眠/锁屏
let suspended = false;
let preSuspendState = 'work';
let idleSleep = false;
let idlePollTimer = null;

// 窗口位置持久化（防抖）
let boundsSaveTimer = null;

// 电源事件只注册一次
let systemEventsReady = false;

// -----------------------------------------------------------------------------
// 配置
// -----------------------------------------------------------------------------
function configPath() {
  return path.join(appRef.getPath('userData'), 'hall-config.json');
}

function loadConfig() {
  try {
    const p = configPath();
    if (fs.existsSync(p)) {
      const c = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (typeof c.manualDshUrl === 'string') config.manualDshUrl = c.manualDshUrl.trim();
      // 兼容旧版：老配置里只有 dshUrl，且里面可能躺着一个早已失效的 token。
      // 带 token 的一律视为自动拉起的临时地址，丢掉。
      else if (typeof c.dshUrl === 'string') {
        const legacy = c.dshUrl.trim();
        config.manualDshUrl = /[?&]token=/.test(legacy) ? '' : legacy;
      }
      config.dshUrl = config.manualDshUrl;
      if (typeof c.autoStart === 'boolean') config.autoStart = c.autoStart;
      if (typeof c.dshBin === 'string') config.dshBin = c.dshBin.trim();
      if (typeof c.workspaceDir === 'string') config.workspaceDir = c.workspaceDir.trim();
      if (c.notifyMode === 'all' || c.notifyMode === 'bubble' || c.notifyMode === 'off') {
        config.notifyMode = c.notifyMode;
      }
      if (c.theme === 'night' || c.theme === 'dawn' || c.theme === 'rain' || c.theme === 'cafe') {
        config.theme = c.theme;
      }
      if (c.sound && typeof c.sound === 'object') {
        const kind = ['rain', 'waves', 'noise', 'fire'].includes(c.sound.kind) ? c.sound.kind : 'rain';
        const volume = Math.max(0, Math.min(100, Math.round(Number(c.sound.volume) || 0)));
        config.sound = { kind, volume, enabled: Boolean(c.sound.enabled) };
      }
      if (c.dnd && typeof c.dnd === 'object') {
        config.dnd = {
          on: Boolean(c.dnd.on),
          start: notices.parseMinute(c.dnd.start) === null ? '23:30' : String(c.dnd.start),
          end: notices.parseMinute(c.dnd.end) === null ? '08:00' : String(c.dnd.end),
        };
      }
      if (Number.isFinite(Number(c.pomodoroMinutes))) {
        config.pomodoroMinutes = focus.clampMinutes(c.pomodoroMinutes);
      }
      if (Array.isArray(c.hooks)) {
        config.hooks = hooks.normalize(c.hooks);
      }
      if (c.windowBounds && typeof c.windowBounds === 'object') {
        const b = c.windowBounds;
        const nums = [b.x, b.y, b.width, b.height];
        // 只收四个都是有限数字的，坏数据当作没有，交给默认摆放
        if (nums.every((n) => typeof n === 'number' && Number.isFinite(n))) {
          config.windowBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
        }
      }
    }
  } catch (err) {
    console.warn('[Hall] 读取配置失败：' + err.message);
  }
}

function saveConfig() {
  try {
    const out = {
      // 只存用户手填的地址。自动拉起的 URL 里是每次都会变的 token，
      // 写进去下次启动就会拿一个死地址去打。
      manualDshUrl: config.manualDshUrl,
      autoStart: config.autoStart,
      dshBin: config.dshBin,
      workspaceDir: config.workspaceDir,
      windowBounds: config.windowBounds,
      notifyMode: config.notifyMode,
      theme: config.theme,
      sound: config.sound,
      dnd: config.dnd,
      pomodoroMinutes: config.pomodoroMinutes,
      hooks: config.hooks,
    };
    fs.writeFileSync(configPath(), JSON.stringify(out, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Hall] 保存配置失败：' + err.message);
  }
}

// -----------------------------------------------------------------------------
// 人格工作区
//
// DSH 只在会话 cwd 逐级向上读 AGENTS.md，所以人格必须落在真实的 workspace 目录里。
// 没指定时用 DSH 桌面版的默认工作区。
// -----------------------------------------------------------------------------
function defaultWorkspaceDir() {
  return path.join(os.homedir(), 'Documents', 'deepseek-harness', 'default-workspace');
}

function resolveWorkspaceDir() {
  return config.workspaceDir || defaultWorkspaceDir();
}

/**
 * 推荐该看哪个目录。
 *
 * 优先工作台自己的 workspace；但用户没选过工作区时，那个默认目录往往不是
 * 代码仓库（推荐会永远没有信号），这时退回最近会话的 cwd —— 那通常才是
 * 他真正在改的项目。有 .git 的目录优先。
 */
function pickSignalCwd(recent) {
  const candidates = [resolveWorkspaceDir()]
    .concat((recent || []).map((s) => s.cwd))
    .filter(Boolean);

  let fallback = '';
  for (const dir of candidates) {
    try {
      if (!fs.statSync(dir).isDirectory()) continue;
      if (!fallback) fallback = dir;
      if (fs.existsSync(path.join(dir, '.git'))) return dir;
    } catch {
      /* 目录不可读就跳过 */
    }
  }
  return fallback;
}

/**
 * 用户自己的台词写在 <workspace>/.pet/quotes.json，结构：
 *   { "work": ["..."], "eat": ["..."], "sleep": ["..."], "any": ["..."] }
 * 只收字符串，限长限量；一份坏文件不该让台词系统整体失效。
 */
function sanitizeQuotes(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const groups = ['work', 'eat', 'sleep', 'any'];
  const out = {};
  for (const key of groups) {
    const list = Array.isArray(raw[key]) ? raw[key] : [];
    out[key] = list
      .filter((v) => typeof v === 'string')
      .map((v) => v.trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 60);
  }
  const total = groups.reduce((n, key) => n + out[key].length, 0);
  return total ? out : null;
}

// DSH 的工作区注册表。人格只能落在一个目录里，把机器上别的工作区也读出来，
// 是为了让人一眼看清「现在写的是哪一个」，而不是以为它跟着走到处都有。
function dshWorkspaceFile() {
  return path.join(os.homedir(), '.dsh', 'storages', 'workspace.json');
}

function samePath(a, b) {
  try {
    return path.resolve(a) === path.resolve(b);
  } catch {
    return false;
  }
}

function readDshWorkspaces() {
  return workspaces.list(dshWorkspaceFile());
}

function isAllowedUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * 锁住一个 webContents 的导航。
 *
 * 大厅页面自己不允许跳走；DSH 视图只允许在本机服务同源内跳转，
 * 其余外链交给系统浏览器，避免把工作区页面导航到别处。
 */
function lockNavigation(wc, allowedOrigin = null) {
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (allowedOrigin) {
      try {
        if (new URL(url).origin === allowedOrigin) return;
      } catch {
        /* 非法 URL 一律拦下 */
      }
    } else if (url === wc.getURL()) {
      return;
    }

    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
}

// -----------------------------------------------------------------------------
// 与大厅页面通信
// -----------------------------------------------------------------------------
function send(channel, payload) {
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.webContents.send(channel, payload);
  }
}

function pushState() {
  send('hall:state', { state, at: Date.now() });
  pushPetState();
}

// -----------------------------------------------------------------------------
// 把「工作台正在发生什么」同步给桌面上的那只球。
//
// 这是两边不割裂的关键：桌宠不只是个入口，它要能看见你在这边干什么。
// 只推粗粒度状态，不推会话内容、不推提问正文。
// -----------------------------------------------------------------------------
function petSnapshot() {
  const snap = focusSnapshot();
  return {
    state, // work / eat / sleep
    dsh: dshStatus,
    dshMessage,
    focus: {
      phase: snap.phase,
      remainingMs: snap.remainingMs,
      durationMs: snap.durationMs,
    },
    at: Date.now(),
  };
}

function pushPetState() {
  const pet = getPetWindow();
  if (!pet || pet.isDestroyed()) return;
  try {
    pet.webContents.send('pet:hall-state', petSnapshot());
  } catch (err) {
    // 球正在销毁 / 还没加载完，丢掉这一次就够了
  }
}

function pushDshStatus() {
  pushPetState();
  send('hall:dsh-status', {
    status: dshStatus,
    message: dshMessage,
    url: config.dshUrl,
    autoStart: config.autoStart,
    starting: dshStarting,
  });
}

function setDshStatus(status, message = '') {
  dshStatus = status;
  dshMessage = message;
  if (status === 'error' && message) pushNotice('error', message);
  pushDshStatus();
}

// -----------------------------------------------------------------------------
// 凭证
// -----------------------------------------------------------------------------
function credentialsPath() {
  const home = process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME
    : path.join(os.homedir(), '.dsh');
  return path.join(home, '.credentials.yaml');
}

// -----------------------------------------------------------------------------
// DSH 服务（自动拉起 `dsh web`）
//   · 用用户自己的 ~/.dsh 配置，直接复用桌面版登录态
//   · --port 0 让系统挑空闲端口，避免和已有实例冲突
//   · 从 stdout 里解析带 token 的地址，填进 WebContentsView
// -----------------------------------------------------------------------------
// 找 dsh：四级兜底都封在 dsh-locate 里（手动路径 → 已知安装位 → PATH → 系统命令）。
// 这里只负责缓存，因为诊断面板会被连点，PATH 扫描和 shell 探测不该每次重来。
let dshBinCache = null;

function resolveDshBinary() {
  const now = Date.now();
  // 找到的路径缓存 60 秒；「没找到」只缓存 10 秒 ——
  // 用户刚装好 / 刚把路径填进设置，不该还要等一分钟才认。
  const cacheMs = dshBinCache && dshBinCache.bin ? 60 * 1000 : 10 * 1000;
  if (
    dshBinCache &&
    now - dshBinCache.at < cacheMs &&
    dshBinCache.configured === config.dshBin
  ) {
    return dshBinCache.bin;
  }
  const res = dshLocate.resolveDshBinary({ configured: config.dshBin });
  dshBinCache = {
    at: now,
    bin: res.bin,
    source: res.source,
    // 「未找到」时靠这个数让用户知道我们试过多少处，而不是只说一句没找到
    tried: Array.isArray(res.tried) ? res.tried.length : 0,
    // 具体试过哪些位置：诊断面板要能一条条看，不然只能干瞪眼
    triedPaths: Array.isArray(res.tried) ? res.tried.slice(0, 12) : [],
    configured: config.dshBin,
  };
  if (res.bin) console.log('[Hall] dsh 路径（' + res.source + '）：' + res.bin);
  return res.bin;
}

function dshBinSource() {
  resolveDshBinary();
  return dshBinCache ? dshBinCache.source : 'none';
}

function dshBinTried() {
  resolveDshBinary();
  return dshBinCache ? dshBinCache.tried || 0 : 0;
}

function dshBinTriedPaths() {
  resolveDshBinary();
  return dshBinCache && Array.isArray(dshBinCache.triedPaths) ? dshBinCache.triedPaths : [];
}

function clearDshBinCache() {
  dshBinCache = null;
}

function stopDshServer() {
  cancelRestart();
  cancelDshIdleStop();
  if (!dshProc) return;
  const child = dshProc;
  dshProc = null;
  manualStops.add(child);

  // 为什么不是简单的 child.kill()：
  //   dsh 是个启动器，真正干活的是它拉起来的 node 子进程。
  //   只杀直接子进程的话，服务照样占着端口活着 —— 我们延长了它的存活时间，
  //   就更得保证能干净收尾，否则测试跑几轮就攒下一堆孤儿。
  //   spawn 时用了 detached，子进程自成进程组，这里整组发信号。
  const killTree = (signal) => {
    // Windows 没有进程组和负 pid，用 taskkill /T 连子进程树一起收掉
    if (process.platform === 'win32') {
      try {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch {}
      return;
    }
    try {
      process.kill(-child.pid, signal);
    } catch {
      // 进程组没了就退回单杀（平台不支持负 pid 时也会走到这里）
      try {
        child.kill(signal);
      } catch {}
    }
  };

  try {
    killTree('SIGTERM');
  } catch (err) {
    console.warn('[Hall] 停止 DSH 失败：' + err.message);
  }
  const force = setTimeout(() => {
    killTree('SIGKILL');
  }, 5000);
  if (typeof force.unref === 'function') force.unref();
  child.once('exit', () => clearTimeout(force));
}

// ---- 自动重连 -------------------------------------------------------------
// DSH 挂掉时不要停在那里等用户点齿轮：桌宠是常驻程序，用户根本不会盯着
// 一个关掉的大厅窗口看。按 1/2/4/8/16/30 秒退避重试，连续失败太多次才放弃。

function cancelRestart() {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
}

function scheduleRestart() {
  if (restartTimer) return;

  // 窗口已经关了，就别在后台偷偷起服务；等下次 open 时 ensure 会处理
  if (!hallWindow || hallWindow.isDestroyed()) return;

  if (lifecycle.shouldGiveUp(restartAttempt)) {
    setDshStatus('error', 'DSH 反复退出，已停止自动重连。点齿轮手动重试');
    return;
  }

  const delay = lifecycle.reconnectDelay(restartAttempt);
  restartAttempt += 1;
  const seconds = Math.round(delay / 1000);
  setDshStatus('error', `DSH 已退出，${seconds} 秒后自动重连（第 ${restartAttempt} 次）`);

  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (!hallWindow || hallWindow.isDestroyed()) return;
    if (!config.autoStart) return;
    ensureDshServer();
  }, delay);
  if (typeof restartTimer.unref === 'function') restartTimer.unref();
}

// ---- 关窗后延迟停服 -------------------------------------------------------
// 关掉大厅通常是「先看看别的」，马上又切回来。每次都重启 DSH 要等好几秒，
// 所以留十分钟。期间重开直接复用同一个进程和同一个 token。

function cancelDshIdleStop() {
  if (dshIdleTimer) {
    clearTimeout(dshIdleTimer);
    dshIdleTimer = null;
  }
}

function scheduleDshIdleStop() {
  cancelDshIdleStop();
  if (!dshProc) return;
  dshIdleTimer = setTimeout(() => {
    dshIdleTimer = null;
    // 期间又打开了就别停
    if (hallWindow && !hallWindow.isDestroyed()) return;
    console.log('[Hall] 大厅已关闭 10 分钟，停止 DSH 服务');
    stopDshServer();
    // token 跟着进程一起失效，留着只会让下次加载打到死端口
    config.dshUrl = '';
    pushDshStatus();
  }, DSH_IDLE_STOP_MS);
  if (typeof dshIdleTimer.unref === 'function') dshIdleTimer.unref();
}

function ensureDshServer() {
  // 进程还活着且地址可用：直接复用
  if (dshProc && config.dshUrl) {
    createDshView();
    return;
  }
  if (dshStarting) return;

  const bin = resolveDshBinary();
  if (!bin) {
    // 本机没有 dsh 命令有两种情况，别混成一种「连接失败」：
    //   · 填过地址 → 直接连那个地址（服务可能跑在另一台机器上）
    //   · 从没配过 → 他是第一次打开，给下载入口，不要吓他
    const manual = (config.manualDshUrl || '').trim();
    if (manual) {
      config.dshUrl = manual;
      createDshView();
      return;
    }
    setDshStatus('missing');
    return;
  }

  dshStarting = true;
  dshStartAt = Date.now();
  setDshStatus('loading', '正在启动 DSH…');
  console.log('[Hall] 启动 DSH：' + bin);

  let child;
  try {
    const args = ['web', '--no-open', '--port', '0'];
    const opts = {
      cwd: os.homedir(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      // 自成进程组：dsh 会再拉起 node 子进程，
      // 停服务时要能整组杀干净（见 stopDshServer 的 killTree）
      detached: true,
      // Windows 上 detached 可能带出控制台窗口，这里显式隐藏
      windowsHide: true,
    };
    // Windows 的 npm 全局垫片是 .cmd，Node 不能直接执行，必须交给 cmd.exe。
    // 引号规则见 cmd-shim.js：路径里一有空格（"Program Files"、"DeepSeek Harness"），
    // 朴素的 ['/c', bin, ...args] 就会被 cmd 拆开，静默变成「不是内部或外部命令」。
    const isCmdShim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
    child = isCmdShim
      ? spawn('cmd.exe', cmdShim.windowsShellArgs(bin, args), {
        ...opts,
        // 命令行已经拼好了，别再让 Node 加一层引号
        windowsVerbatimArguments: true,
      })
      : spawn(bin, args, opts);
  } catch (err) {
    dshStarting = false;
    setDshStatus('error', '启动失败：' + err.message);
    return;
  }

  dshProc = child;
  let settled = false;

  const finish = (status, message, url) => {
    if (settled) return;
    settled = true;
    dshStarting = false;
    clearTimeout(timer);

    if (url) {
      // 自动拉起的 token 每次都会变，只放内存，不写盘
      config.dshUrl = url;
      // 起来了就说明之前的故障已经过去，退避计数归零
      restartAttempt = 0;
      console.log('[Hall] DSH 已就绪：' + url.replace(/token=[^&]+/, 'token=***'));
      createDshView();
      return;
    }
    setDshStatus(status, message);
  };

  const timer = setTimeout(() => {
    finish('error', 'DSH 启动超时（90 秒）');
    stopDshServer();
  }, DSH_START_TIMEOUT_MS);

  let buffer = '';
  const onData = (chunk) => {
    buffer += chunk.toString();
    const m = buffer.match(/https?:\/\/[^\s"'<>]+/);
    if (m) finish('ready', '', m[0]);
  };

  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  child.on('error', (err) => {
    finish('error', '启动失败：' + err.message);
  });

  child.on('exit', (code, signal) => {
    if (dshProc === child) dshProc = null;

    // 我们主动停的（退出程序、换凭证、关掉自动启动）：不需要任何补救
    if (manualStops.has(child)) return;

    const how = code != null ? 'code ' + code : 'signal ' + signal;

    // 自动拉起的 token 跟着进程一起失效。不清掉的话，下次 ensureDshServer
    // 看到「还有 dshUrl」会误以为服务可用，直接把视图指到一个死端口。
    config.dshUrl = '';
    dshBusy = false;

    if (!settled) {
      settled = true;
      dshStarting = false;
      clearTimeout(timer);
    }

    if (!config.autoStart) {
      setDshStatus('error', `DSH 进程退出（${how}）`);
      return;
    }

    console.warn('[Hall] DSH 意外退出（' + how + '），准备重连');
    scheduleRestart();
  });
}

// -----------------------------------------------------------------------------
// DSH 视图
// -----------------------------------------------------------------------------
function destroyDshView() {
  if (!dshView) return;
  detachDshView();
  try {
    if (hallWindow && !hallWindow.isDestroyed()) {
      hallWindow.contentView.removeChildView(dshView);
    }
  } catch (err) {
    console.warn('[Hall] 移除 DSH 视图失败：' + err.message);
  }
  try {
    dshView.webContents.close();
  } catch (err) {
    console.warn('[Hall] 关闭 DSH 视图失败：' + err.message);
  }
  dshView = null;
  dshAttached = false;
}

function attachDshView() {
  if (!dshView || dshAttached) return;
  if (!hallWindow || hallWindow.isDestroyed()) return;
  try {
    hallWindow.contentView.addChildView(dshView);
    dshAttached = true;
  } catch (err) {
    console.warn('[Hall] 挂载 DSH 视图失败：' + err.message);
  }
}

function detachDshView() {
  if (!dshView || !dshAttached) return;
  if (!hallWindow || hallWindow.isDestroyed()) {
    dshAttached = false;
    return;
  }
  try {
    hallWindow.contentView.removeChildView(dshView);
  } catch (err) {
    console.warn('[Hall] 卸载 DSH 视图失败：' + err.message);
  }
  dshAttached = false;
}

function applyDshBounds() {
  if (!dshView) return;
  // 隐藏不再用「置零 bounds」：零尺寸会让合成器停掉这块 surface，
  // DSH 页面里正在跑的对话会像被掐断一样（用户看到的是「打开设置就终止了」）。
  // 直接从窗口里挪走，webContents 还活着，再挂回来接上原样继续。
  if (dshViewHidden || !lastBounds) {
    detachDshView();
    return;
  }
  attachDshView();
  try {
    dshView.setBounds(lastBounds);
  } catch (err) {
    console.warn('[Hall] 设置视图 bounds 失败：' + err.message);
  }
}

// 窗口从隐藏变可见时 rAF 可能停过，矩形不会自己刷新。主动要一次。
function requestDshBounds() {
  if (!hallWindow || hallWindow.isDestroyed()) return;
  try {
    hallWindow.webContents.send('hall:request-bounds');
  } catch {}
}

// DSH 每次启动都会新发一个 dsh-auth-<随机名> cookie，旧的不回收。
// 攒到几十个以后请求头超过上限，服务端直接回 431，页面就是一张白屏。
const DSH_COOKIE_PREFIX = 'dsh-auth-';

async function pruneDshCookies(webContents) {
  try {
    const ses = webContents.session;
    const all = await ses.cookies.get({});
    const stale = all.filter((c) => c.name.startsWith(DSH_COOKIE_PREFIX));
    if (!stale.length) return;
    for (const c of stale) {
      const host = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
      const url = `${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`;
      try {
        await ses.cookies.remove(url, c.name);
      } catch {
        /* 单个删不掉不影响其余 */
      }
    }
    console.log(`[Hall] 清理旧 DSH 登录 cookie：${stale.length} 个`);
  } catch (err) {
    console.warn('[Hall] 清理 DSH cookie 失败：' + err.message);
  }
}

function createDshView() {
  destroyDshView();

  if (!config.dshUrl) {
    setDshStatus('unconfigured');
    return;
  }
  if (!isAllowedUrl(config.dshUrl)) {
    setDshStatus('error', '只支持 http / https 地址');
    return;
  }

  setDshStatus('loading');

  // 新视图会重新注入探针，busy 信号从干净的 false 起算。
  // 不清的话，旧视图最后一刻的 busy=true 会一直挂在新视图头上。
  dshBusy = false;
  lastLoadError = '';

  dshView = new WebContentsView({
    webPreferences: {
      // 探针只做观察：读 DOM、转发事件，不注入脚本到页面主世界
      preload: DSH_PROBE,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // DSH 页面只在自己这一侧同源跳转，外链走系统浏览器
  let dshOrigin = null;
  try {
    dshOrigin = new URL(config.dshUrl).origin;
  } catch {
    dshOrigin = null;
  }
  lockNavigation(dshView.webContents, dshOrigin);

  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.contentView.addChildView(dshView);
    dshAttached = true;
  }
  applyDshBounds();
  // 视图可能是窗口隐藏时创建的（那时 slot 还没量过），主动问前端要一次矩形
  requestDshBounds();

  dshView.webContents.on('did-finish-load', () => {
    if (dshStartAt) {
      dshStartMs = Date.now() - dshStartAt;
      dshStartAt = 0;
    }
    setDshStatus('ready');
    applyDshBounds();
    if (dshViewHidden) return;
    try {
      dshView.webContents.focus();
    } catch {}
  });

  dshView.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return;
      lastLoadError = `${errorCode} ${errorDescription}`;
      setDshStatus('error', `加载失败 ${errorCode}：${errorDescription}`);
      destroyDshView();
    }
  );

  // 渲染进程崩溃：原生视图不会自己消失，只会停在纯白屏，
  // 必须重建，否则用户看到的就是「工作台坏了」。
  dshView.webContents.on('render-process-gone', (_event, details) => {
    const reason = (details && details.reason) || 'unknown';
    console.warn('[Hall] DSH 渲染进程退出：' + reason);
    setDshStatus('error', 'DSH 页面崩溃，正在重连…');
    destroyDshView();
    scheduleRestart();
  });

  // 长时间无响应只记录，不立刻销毁：DSH 前端偶尔会有短暂卡顿，
  // 误杀会让用户在打字中途丢视图。
  dshView.webContents.on('unresponsive', () => {
    console.warn('[Hall] DSH 页面无响应');
  });

  // 只给开发者工具留一个快捷键：WebContentsView 没有菜单栏，
  // 不铺这一层的话，用户在 DSH 页面里根本打不开 Network 面板。
  dshView.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toLowerCase();
    const mod = process.platform === 'darwin' ? input.meta : input.control;
    if (key === 'f12' || (mod && input.shift && key === 'i')) {
      event.preventDefault();
      dshView.webContents.openDevTools({ mode: 'detach', activate: true });
    }
  });

  // 不再用 before-input-event 处理回车：那个接口拿不到输入法状态，
  // 中文选词的回车会被误判成提交。现在交给 dsh-probe 判断。
  // 先清掉历史登录 cookie，否则请求头会一路涨到 431。
  (async () => {
    await pruneDshCookies(dshView.webContents);
    if (!dshView || dshView.webContents.isDestroyed()) return;
    try {
      await dshView.webContents.loadURL(config.dshUrl);
    } catch (err) {
      setDshStatus('error', '加载失败：' + err.message);
      destroyDshView();
    }
  })();
}

// -----------------------------------------------------------------------------
// 状态机
//   提交 → 10 秒后仍在进行 → work
//   工作态无新提交 60 秒 → 按时间/空闲切 eat 或 sleep
//
// 输入信号现在有两个来源，都在 dsh-probe 里判断：
//   · submit  用户按回车 / 点了发送按钮
//   · busy    DSH 真的在生成（发送键变成了「停止生成」）
// 第二个才是「他真的在做事」的硬证据，第一个只能说明他按了一下。
// -----------------------------------------------------------------------------
function enterWork() {
  if (state === 'work') return;
  setState('work');
  scheduleIdleExit();
}

function onSubmit() {
  lastSubmitAt = Date.now();
  runHooks('submit');
  manualStateUntil = 0;
  hallStats = stats.addSubmit(hallStats, new Date());
  scheduleStatsSave();

  // 锁屏/休眠期间不该被输入吵醒，等解锁再恢复
  if (suspended) return;

  if (state === 'work') {
    scheduleIdleExit();
    return;
  }

  clearTimeout(workTimer);
  // 10 秒内有新提交时，这个定时器会被 clear 并重排；
  // 走到这里的回调说明确实安静了 10 秒，直接进工作态。
  workTimer = setTimeout(enterWork, WORK_DELAY_MS);
}

/**
 * DSH 开始/结束生成。
 * 生成中就说明人还在，任何「该吃饭了」的判定都要往后推。
 */
function onDshBusy(busy) {
  if (dshBusy === busy) return;
  dshBusy = busy;

  if (suspended) return;

  if (busy) {
    busyStartedAt = Date.now();
    manualStateUntil = 0;
    // 有真实生成信号：等价于一次提交，但保留 10 秒的视觉节奏
    lastSubmitAt = Date.now();
    if (state !== 'work') {
      clearTimeout(idleTimer);
      clearTimeout(workTimer);
      workTimer = setTimeout(enterWork, WORK_DELAY_MS);
    } else {
      // 已经在 work 态：必须保持自愈轮询在跑。
      // 只 clear 不重排的话，一旦 busy=false 丢失就永远出不去。
      scheduleIdleExit(IDLE_RECHECK_MS);
    }
    return;
  }

  // 生成结束：只有持续了 3 秒以上才算「一次真的回答」，
  // 避免按钮闪一下也弹通知。
  const busyFor = busyStartedAt ? Date.now() - busyStartedAt : 0;
  busyStartedAt = 0;
  notifyDone(busyFor);

  // 从这里开始算空闲
  lastSubmitAt = Date.now();
  if (state === 'work') scheduleIdleExit();
}

// 答完提醒：窗口没聚焦时才打扰，30 秒内最多一次
const NOTIFY_MIN_BUSY_MS = 3000;
const NOTIFY_COOLDOWN_MS = 30 * 1000;

function notifyDone(busyFor) {
  if (busyFor < NOTIFY_MIN_BUSY_MS) return;
  if (config.notifyMode === 'off') return;
  if (!hallWindow || hallWindow.isDestroyed()) return;
  if (hallWindow.isFocused() && hallWindow.isVisible()) return;
  if (Date.now() - lastNotifyAt < NOTIFY_COOLDOWN_MS) return;
  lastNotifyAt = Date.now();

  const long = busyFor >= 2 * 60 * 1000;
  const text = long
    ? `答完了，这次跑了 ${Math.max(1, Math.round(busyFor / 60000))} 分钟。`
    : '答完了，回来看看。';

  // 窗口内提示始终发：用户可能只是把工作台放在另一块屏幕上
  send('hall:notify', { text, ms: 5000, focus: true });
  pushNotice('done', text);
  runHooks('done');

  // 只留气泡 / 勿扰时段：不再走系统通知
  if (!canSystemNotify()) return;
  showSystemNotice(text + '点这里回到工作台。');
}

// -----------------------------------------------------------------------------
// 通知中心
//
// 提醒负责打扰，这里负责留底：答完、休息、连接异常、记忆写入都记一条。
// 勿扰只拦系统通知，历史照记，第二天还能补看。
// -----------------------------------------------------------------------------
function noticesPath() {
  return path.join(appRef.getPath('userData'), 'hall-notices.json');
}

function loadNotices() {
  noticesFile = noticesPath();
  try {
    noticesData = notices.normalize(JSON.parse(fs.readFileSync(noticesFile, 'utf8')));
  } catch {
    noticesData = notices.blank();
  }
}

function saveNoticesSoon() {
  if (noticesSaveTimer) return;
  noticesSaveTimer = setTimeout(() => {
    noticesSaveTimer = null;
    if (!noticesFile) return;
    try {
      const out = notices.prune(noticesData);
      fs.mkdirSync(path.dirname(noticesFile), { recursive: true });
      const tmp = `${noticesFile}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(tmp, noticesFile);
    } catch (err) {
      console.warn('[Hall] 保存通知记录失败：' + err.message);
    }
  }, 1200);
  if (typeof noticesSaveTimer.unref === 'function') noticesSaveTimer.unref();
}

// 同一句话 60 秒内只记一次，避免重连失败时刷屏
const noticeDedupe = new Map();

function pushNotice(kind, text) {
  const clean = String(text || '').trim();
  if (!clean) return null;

  const key = `${kind}:${clean}`;
  const last = noticeDedupe.get(key) || 0;
  if (Date.now() - last < 60 * 1000) return null;
  noticeDedupe.set(key, Date.now());
  if (noticeDedupe.size > 50) {
    for (const [k, ts] of noticeDedupe) {
      if (Date.now() - ts > 10 * 60 * 1000) noticeDedupe.delete(k);
    }
  }

  const res = notices.add(noticesData, { kind, text: clean }, Date.now());
  noticesData = res.data;
  saveNoticesSoon();
  if (res.item) send('hall:notice', res.item);
  return res.item;
}

function canSystemNotify() {
  if (config.notifyMode === 'off' || config.notifyMode === 'bubble') return false;
  return !notices.isDnd(new Date(), config.dnd);
}

function showSystemNotice(body) {
  try {
    if (!Notification.isSupported()) return;
    const note = new Notification({ title: 'Prompt Pet', body });
    note.on('click', () => {
      if (!hallWindow || hallWindow.isDestroyed()) return;
      hallWindow.show();
      hallWindow.focus();
    });
    note.show();
  } catch (err) {
    console.warn('[Hall] 系统通知发送失败：' + err.message);
  }
}

// -----------------------------------------------------------------------------
// 专注模式（番茄钟）
// -----------------------------------------------------------------------------
function focusSnapshot() {
  return { ...focus.snapshot(focusSession, Date.now()), defaultMinutes: config.pomodoroMinutes };
}

function pushFocus(force = false) {
  if (!force && Date.now() - lastFocusPushAt < 900) return;
  lastFocusPushAt = Date.now();
  send('hall:focus', focusSnapshot());
  pushPetState();
}

function stopFocusTimer() {
  clearInterval(focusTimer);
  focusTimer = null;
}

function ensureFocusTimer() {
  if (focusTimer) return;
  focusTimer = setInterval(() => {
    if (focusSession.phase === 'idle') {
      stopFocusTimer();
      return;
    }
    tickFocus();
  }, 1000);
  if (typeof focusTimer.unref === 'function') focusTimer.unref();
}

function tickFocus() {
  const before = focusSession.phase;
  const workMinutes = Math.round((focusSession.durationMs || 0) / 60000);
  const next = focus.tick(focusSession, Date.now());
  if (next === focusSession) {
    pushFocus();
    return;
  }
  focusSession = next;

  if (before === 'work' && focusSession.phase === 'break') {
    hallStats = stats.addPomodoro(hallStats, new Date());
    scheduleStatsSave();

    const text = `完成一轮 ${workMinutes} 分钟专注，起来走两步。`;
    runHooks('focus-end', { minutes: workMinutes });
    pushNotice('focus', text);
    send('hall:notify', { text, ms: 6000, focus: true });
    if (canSystemNotify()) showSystemNotice(text);

    // 休息时间让桌宠去吃饭，并且不被空闲判定立刻切走
    manualStateUntil = Date.now() + focus.BREAK_MS;
    if (state !== 'eat') setState('eat');
  } else if (before === 'break' && focusSession.phase === 'idle') {
    const text = '休息结束，回来继续。';
    pushNotice('break', text);
    send('hall:notify', { text, ms: 5000, focus: true });
    if (canSystemNotify()) showSystemNotice(text);
    manualStateUntil = 0;
    if (state !== 'work') setState('work');
    stopFocusTimer();
  }

  pushFocus(true);
}

function startFocus(minutes) {
  if (focusSession.phase !== 'idle') {
    return { ok: false, message: '已经有一轮在进行中' };
  }
  const m = focus.clampMinutes(minutes || config.pomodoroMinutes);
  focusSession = focus.start(m, Date.now());
  manualStateUntil = 0;
  if (state !== 'work') setState('work');
  ensureFocusTimer();
  pushFocus(true);
  return { ok: true, focus: focusSnapshot() };
}

// -----------------------------------------------------------------------------
// 脚本钩子
//
// 用户在设置里自己加的 shell 命令，在答完 / 提交 / 切场景 / 专注结束时跑。
// 没有预置命令；环境变量只带事件名、场景和工作区，不带会话内容。
// 单次 20 秒，输出截断 4KB，同一个钩子不并发。
// -----------------------------------------------------------------------------
function projcacheDir() {
  return path.join(os.homedir(), '.dsh', 'storages', 'session_projcache', 'sessions');
}

function hookRunList() {
  return [...hookRuns.values()];
}

function runHook(hook, ctx) {
  return new Promise((resolve) => {
    if (!hook || !hook.command) {
      resolve(null);
      return;
    }
    if (hookBusy.has(hook.id)) {
      resolve(null);
      return;
    }
    hookBusy.add(hook.id);

    const startedAt = Date.now();
    const cwd = ctx.cwd && fs.existsSync(ctx.cwd) ? ctx.cwd : os.homedir();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let killTimer = null;

    let child;
    try {
      // Windows 上没有 SHELL / /bin/sh，走 cmd.exe；否则 spawn 直接抛 ENOENT，
      // hook 会永远失败（之前就是这条，Windows 用户看到的是「命令不存在」）。
      child = process.platform === 'win32'
        ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', hook.command], {
          cwd,
          env: hooks.buildEnv(process.env, ctx),
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        })
        : spawn(process.env.SHELL || '/bin/sh', ['-lc', hook.command], {
          cwd,
          env: hooks.buildEnv(process.env, ctx),
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
    } catch (err) {
      hookBusy.delete(hook.id);
      const result = {
        id: hook.id, event: hook.event, command: hook.command,
        code: 1, timedOut: false, ms: 0, output: String(err.message),
        at: Date.now(),
      };
      hookRuns.set(hook.id, result);
      send('hall:hooks-result', result);
      resolve(result);
      return;
    }

    activeHooks.add(child);

    killTimer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        /* 已经退了 */
      }
    }, hooks.TIMEOUT_MS);
    if (typeof killTimer.unref === 'function') killTimer.unref();

    const finish = (code, extra) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      hookBusy.delete(hook.id);
      activeHooks.delete(child);

      const combined = [stdout, stderr, extra].filter(Boolean).join('\n').trim();
      const result = {
        id: hook.id,
        event: hook.event,
        command: hook.command,
        code: timedOut ? 124 : (Number.isFinite(code) ? code : 1),
        timedOut,
        ms: Date.now() - startedAt,
        output: combined.slice(0, hooks.MAX_OUTPUT),
        at: Date.now(),
      };
      hookRuns.set(hook.id, result);
      send('hall:hooks-result', result);

      if (result.timedOut) {
        pushNotice('hook', `脚本超时（${Math.round(hooks.TIMEOUT_MS / 1000)} 秒）：${hook.command}`);
      } else if (result.code !== 0) {
        pushNotice('hook', `脚本退出码 ${result.code}：${hook.command}`);
      }
      resolve(result);
    };

    child.stdout.on('data', (chunk) => {
      if (stdout.length < hooks.MAX_OUTPUT) stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < hooks.MAX_OUTPUT) stderr += chunk.toString();
    });
    child.on('error', (err) => finish(1, String(err.message)));
    child.on('close', (code) => finish(code, ''));
  });
}

async function runHooks(event, extra = {}) {
  const list = hooks.forEvent(config.hooks, event);
  if (!list.length) return;
  const ctx = { event, state, workspace: resolveWorkspaceDir(), cwd: resolveWorkspaceDir(), ...extra };
  for (const hook of list) {
    await runHook(hook, ctx);
  }
}

function stopFocus({ silent = false } = {}) {
  if (focusSession.phase === 'idle') return { ok: false, message: '还没有开始专注' };
  focusSession = focus.stop();
  stopFocusTimer();
  manualStateUntil = 0;
  if (!silent) {
    send('hall:notify', { text: '专注已结束。', ms: 2600 });
  }
  pushFocus(true);
  scheduleIdleExit(2000);
  return { ok: true, focus: focusSnapshot() };
}

// -----------------------------------------------------------------------------
// 陪伴统计
//
// 口径：窗口可见 + 最近 5 分钟内有提交或生成，才计入「陪伴时长」。
// 每 60 秒累计一次实际经过的时间，挂机不计；最长专注在离开 work 态时结算。
// -----------------------------------------------------------------------------
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;

function scheduleStatsSave() {
  if (statsSaveTimer) return;
  statsSaveTimer = setTimeout(() => {
    statsSaveTimer = null;
    if (statsFile) hallStats = stats.save(statsFile, hallStats);
  }, 5000);
  if (typeof statsSaveTimer.unref === 'function') statsSaveTimer.unref();
}

function tickStats() {
  const now = Date.now();
  const elapsed = Math.max(0, Math.min(now - lastActiveTickAt, 90 * 1000));
  lastActiveTickAt = now;

  if (!statsFile) return;
  if (!hallWindow || hallWindow.isDestroyed() || !hallWindow.isVisible()) return;

  const recentlyActive = dshBusy || (lastSubmitAt > 0 && now - lastSubmitAt < ACTIVE_WINDOW_MS);
  if (!recentlyActive) return;

  hallStats = stats.addActive(hallStats, elapsed, new Date(now));
  scheduleStatsSave();
}

function statsSnapshot() {
  return stats.summarize(hallStats, new Date());
}

function scheduleIdleExit(delay = WORK_HOLD_MS) {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(tickIdleExit, delay);
}

/**
 * 空闲判定。
 *
 * 以前这里是一个「一次性」定时器：回调里只要遇到 busy 就直接 return，
 * 不再重排。一旦探针的 busy=false 丢了（视图重建、渲染进程挂掉重连），
 * state 就永久停在 work —— 用户会看到「DSH 明明没在干活，大厅还在播工作」。
 *
 * 现在改成自愈轮询：任何一条 guard 命中都只是推迟，而不是终止；
 * busy 持续过久还会被判为失效信号。
 */
function tickIdleExit() {
  idleTimer = null;

  // 锁屏/休眠中：等解锁事件回来再重新排
  if (suspended) return;

  // 专注中：场景由番茄钟接管，空闲判定只推迟不执行
  if (focusSession.phase !== 'idle') {
    idleTimer = setTimeout(tickIdleExit, 30 * 1000);
    return;
  }

  // 用户用快捷键手动切了场景：20 分钟内不自动覆盖
  if (Date.now() < manualStateUntil) {
    idleTimer = setTimeout(tickIdleExit, 30 * 1000);
    return;
  }

  if (dshBusy) {
    const busyFor = Date.now() - lastSubmitAt;
    if (busyFor > DSH_BUSY_MAX_MS) {
      console.log('[Hall] 生成信号已持续 ' + Math.round(busyFor / 60000) + ' 分钟，判定为失效，恢复空闲计时');
      dshBusy = false;
      lastSubmitAt = Date.now() - WORK_HOLD_MS;
    } else {
      idleTimer = setTimeout(tickIdleExit, IDLE_RECHECK_MS);
      return;
    }
  }

  if (state !== 'work') return;

  if (Date.now() - lastSubmitAt < WORK_HOLD_MS - 2000) {
    idleTimer = setTimeout(tickIdleExit, 5 * 1000);
    return;
  }

  setState(pickRestState());
}

function pickRestState() {
  const now = new Date();
  let systemIdleMs = 0;
  try {
    // 系统级空闲是「人有没有碰键鼠」，比「有没有提交」更准
    systemIdleMs = powerMonitor.getSystemIdleTime() * 1000;
  } catch {
    /* 个别平台拿不到，按 0 处理 */
  }
  return lifecycle.pickRestState({
    hour: now.getHours() + now.getMinutes() / 60,
    // lastSubmitAt 为 0 表示「这次启动还没有任何提交」，不能拿它当空闲起点，
    // 否则 Date.now() - 0 等于 56 年，会直接判成睡了。
    idleMs: lastSubmitAt > 0 ? Date.now() - lastSubmitAt : 0,
    systemIdleMs,
  });
}

function setState(next) {
  if (state === next) return;

  if (state === 'work' && focusStartedAt) {
    hallStats = stats.addFocus(hallStats, Date.now() - focusStartedAt, new Date());
    focusStartedAt = 0;
    scheduleStatsSave();
  }

  state = next;
  if (state === 'work') focusStartedAt = Date.now();
  clearTimeout(workTimer);
  clearTimeout(idleTimer);
  console.log('[Hall] 状态切换 → ' + state);
  pushState();
  runHooks('state', { state });
}

// ---- 锁屏 / 休眠 ----
// 合上盖子回来还显示「在吃饭」很出戏。这里把系统事件接进来：
// 锁屏和挂起一律算睡，解锁后回到工作态（人刚回来，先看着醒着）。

function enterSystemSleep(reason) {
  if (suspended) return;
  suspended = true;
  if (state !== 'sleep') preSuspendState = state;
  console.log('[Hall] 系统' + reason + '，切到睡眠');
  setState('sleep');
}

function leaveSystemSleep() {
  if (!suspended) return;
  suspended = false;
  idleSleep = false;
  // 刚回来先醒着，60 秒还不动再按饭点/深夜重新判定
  lastSubmitAt = Date.now();
  setState(preSuspendState === 'sleep' ? 'work' : preSuspendState);
  scheduleIdleExit();
}

function pollSystemIdle() {
  if (suspended) return;
  let idleSec = 0;
  try {
    idleSec = powerMonitor.getSystemIdleTime();
  } catch {
    return;
  }
  const idleMs = idleSec * 1000;

  if (idleMs >= SYSTEM_IDLE_SLEEP_MS) {
    if (!idleSleep) {
      idleSleep = true;
      setState('sleep');
    }
    return;
  }

  // 人回来了（最近 20 秒内有输入）
  if (idleSleep && idleMs < 20 * 1000) {
    idleSleep = false;
    lastSubmitAt = Date.now();
    setState('work');
    scheduleIdleExit();
  }
}

function initSystemEvents() {
  if (systemEventsReady) return;
  systemEventsReady = true;
  try {
    powerMonitor.on('lock-screen', () => enterSystemSleep('锁屏'));
    powerMonitor.on('unlock-screen', () => leaveSystemSleep());
    powerMonitor.on('suspend', () => enterSystemSleep('休眠'));
    powerMonitor.on('resume', () => leaveSystemSleep());
  } catch (err) {
    console.warn('[Hall] 监听电源事件失败：' + err.message);
  }

  if (!idlePollTimer) {
    idlePollTimer = setInterval(pollSystemIdle, SYSTEM_IDLE_POLL_MS);
    if (typeof idlePollTimer.unref === 'function') idlePollTimer.unref();
  }
}

// -----------------------------------------------------------------------------
// 窗口
// -----------------------------------------------------------------------------
function showPet() {
  const pet = getPetWindow();
  if (!pet || pet.isDestroyed()) return;
  pet.show();
  try {
    pet.webContents.send('pet:arrive');
  } catch (err) {
    // 窗口还没加载完，首次启动时会走到这里，忽略即可
  }
  // 回到桌面时先把当下状态补一发，别让球显示着关窗前的旧状态
  pushPetState();
}

function defaultHallBounds() {
  // 用主屏的工作区（不是整块屏幕）：这样不会被菜单栏和 Dock 压住
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(1440, workArea.width - 60);
  const height = Math.min(900, workArea.height - 60);
  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
    width,
    height,
  };
}

function persistHallBounds() {
  if (!hallWindow || hallWindow.isDestroyed()) return;
  // 最小化/最大化时的 bounds 没有参考价值，记下来会导致下次开成奇怪尺寸
  if (hallWindow.isMinimized() || hallWindow.isMaximized()) return;
  try {
    config.windowBounds = hallWindow.getBounds();
    saveConfig();
  } catch (err) {
    console.warn('[Hall] 保存窗口位置失败：' + err.message);
  }
}

function schedulePersistBounds() {
  if (boundsSaveTimer) clearTimeout(boundsSaveTimer);
  // 拖动过程中 move 会连发，等停下来 400ms 再写盘
  boundsSaveTimer = setTimeout(() => {
    boundsSaveTimer = null;
    persistHallBounds();
  }, 400);
}

function fadeInHallWindow() {
  let step = 0;
  const total = 10;
  const timer = setInterval(() => {
    if (!hallWindow || hallWindow.isDestroyed()) {
      clearInterval(timer);
      return;
    }
    step += 1;
    try {
      hallWindow.setOpacity(step >= total ? 1 : step / total);
    } catch (err) {
      // 中途才发现不支持：直接给到不透明，然后收手
      try { hallWindow.setOpacity(1); } catch (err2) { /* 认了 */ }
      clearInterval(timer);
      return;
    }
    if (step >= total) clearInterval(timer);
  }, 22);
  if (typeof timer.unref === 'function') timer.unref();
}

function createHallWindow() {
  const bounds = lifecycle.resolveWindowBounds(
    config.windowBounds,
    screen.getAllDisplays(),
    defaultHallBounds(),
    { minWidth: MIN_HALL_WIDTH, minHeight: MIN_HALL_HEIGHT }
  );

  hallWindow = new BrowserWindow({
    ...bounds,
    minWidth: MIN_HALL_WIDTH,
    minHeight: MIN_HALL_HEIGHT,
    title: 'Prompt Pet · 工作台',
    backgroundColor: '#05070c',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 16 },
    show: false,
    webPreferences: {
      preload: HALL_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      // preload 只用 contextBridge + ipcRenderer，不需要 Node，沙箱打开
      sandbox: true,
      devTools: true,
    },
  });

  // 从透明浮出来：窗口本身不透明，靠 setOpacity 做 220ms 淡入。
  // 有平台不支持，禁用了就跳过 —— 绝不能把窗口永久留在 opacity 0。
  let hallOpacityOk = true;
  try {
    hallWindow.setOpacity(0);
  } catch (err) {
    hallOpacityOk = false;
  }

  // 大厅页面不允许被导航走，新窗口一律拒绝
  lockNavigation(hallWindow.webContents);

  // Cmd+R 在 macOS 默认会 reload 整个大厅（菜单加速器，renderer 拦不住）。
  // 这里改成重连 DSH：用户按这个组合时想要的是「救一下连接」，不是刷新界面。
  hallWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (!(input.meta || input.control) || input.shift) return;
    if (String(input.key).toLowerCase() !== 'r') return;

    event.preventDefault();
    restartAttempt = 0;
    cancelRestart();
    if (config.autoStart) ensureDshServer();
    else createDshView();
  });

  hallWindow.loadFile(HALL_HTML);

  hallWindow.once('ready-to-show', () => {
    // 注意：这里不能 center()。居中的话上次保存的位置永远用不上。
    hallWindow.show();
    hallWindow.focus();
    hallWindow.moveTop();
    if (hallOpacityOk) fadeInHallWindow();
    pushState();
    pushDshStatus();
    if (config.autoStart) {
      ensureDshServer();
    } else if (config.manualDshUrl) {
      config.dshUrl = config.manualDshUrl;
      createDshView();
    }

    // 调试：PET_HALL_SHOT=/path.png 时把大厅页面截下来，方便验证布局
    if (process.env.PET_HALL_SHOT) {
      // 4500ms 才截：DSH 前端是个不小的单页应用，2.2 秒时常常还停在黑底，
      // 截出来的图看着像「视图没加载」，白白排查一轮。
      setTimeout(async () => {
        try {
          const image = await hallWindow.webContents.capturePage();
          fs.writeFileSync(process.env.PET_HALL_SHOT, image.toPNG());
          console.log('[Hall] 截图已保存：' + process.env.PET_HALL_SHOT);
        } catch (err) {
          console.warn('[Hall] 截图失败：' + err.message);
        }
      }, 4500);
    }
  });

  hallWindow.webContents.on('did-finish-load', () => {
    pushState();
    pushDshStatus();
  });

  hallWindow.on('resize', () => {
    // renderer 会通过 ResizeObserver 重发 bounds，这里只做兜底。
    // 延迟拉长到 120ms，避免和 renderer 的 rAF 抢同一帧。
    setTimeout(applyDshBounds, 120);
    schedulePersistBounds();
    // 弹窗是相对工作台定位的，窗口一动就得跟着挪，否则会飘到别处
    setTimeout(() => panels.repositionAll(hallWindow, { slot: lastBounds }), 60);
  });

  hallWindow.on('move', () => {
    schedulePersistBounds();
    panels.repositionAll(hallWindow, { slot: lastBounds });
  });

  // 用 close 而不是 closed：closed 触发时窗口已经销毁，
  // getBounds() 拿不到东西，isDestroyed() 也是 true。
  hallWindow.on('close', () => {
    clearTimeout(boundsSaveTimer);
    boundsSaveTimer = null;
    persistHallBounds();
  });

  hallWindow.on('show', () => {
    // 窗口从隐藏到可见，渲染进程可能被节流过，矩形不会自己更新
    requestDshBounds();
    applyDshBounds();
  });

  hallWindow.on('closed', () => {
    panels.closeAll();
    clearTimeout(boundsSaveTimer);
    boundsSaveTimer = null;

    destroyDshView();
    // 窗口关掉时可能正开着遮罩（DSH 被藏起来了）。这里复位，
    // 否则下次开窗新视图一起手就是不可见，看起来像白屏。
    dshViewHidden = false;
    hallWindow = null;
    lastBounds = null;

    // 关键改动：不再立刻 stopDshServer()。
    // 关大厅通常只是想看一眼别的，马上又切回来；
    // 每次重启 DSH 要等好几秒。交给 10 分钟空闲计时器兜底。
    scheduleDshIdleStop();
    showPet();
  });

  if (process.env.PET_DEBUG) {
    hallWindow.webContents.openDevTools({ mode: 'detach' });
  }
}

function open() {
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.show();
    hallWindow.focus();
    return;
  }
  // 又回来了：取消即将执行的停服，DSH 进程原样复用
  cancelDshIdleStop();

  // 打开大厅：只有「最近确实有活动」才显示工作态。
  // 以前这里无条件把 lastSubmitAt 刷成现在，等于打开就假装在干活——
  // 用户什么都没做时，大厅会白播一分钟工作画面。
  if (state === 'work') {
    const hadRecentActivity = lastSubmitAt > 0 && Date.now() - lastSubmitAt < WORK_HOLD_MS;
    if (hadRecentActivity) {
      scheduleIdleExit();
    } else {
      setState(pickRestState());
    }
  }

  const pet = getPetWindow();
  const handOff = () => {
    if (pet && !pet.isDestroyed()) pet.hide();
    createHallWindow();
  };

  // 先给球 170ms 缩下去，和窗口淡入叠在一起。
  // 直接 hide() 会让球「凭空消失」，这是割裂感最明显的一处。
  if (pet && !pet.isDestroyed() && pet.isVisible()) {
    try {
      pet.webContents.send('pet:depart');
    } catch (err) {
      // 发不出去就退化成原来的硬切
    }
    setTimeout(handOff, 170);
  } else {
    handOff();
  }
}

function close() {
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.close();
  }
}

function toggle() {
  if (hallWindow && !hallWindow.isDestroyed() && hallWindow.isVisible()) {
    close();
  } else {
    open();
  }
}

// -----------------------------------------------------------------------------
// IPC
// -----------------------------------------------------------------------------
function registerIpc() {
  if (ipcReady) return;
  ipcReady = true;

  ipcMain.on('hall:set-dsh-bounds', (_event, rect) => {
    if (!rect || typeof rect !== 'object') return;
    const { x, y, width, height } = rect;
    if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) return;
    lastBounds = {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.max(0, Math.round(width)),
      height: Math.max(0, Math.round(height)),
    };
    applyDshBounds();
  });

  // 来自 dsh-probe.js 的观察结果。只接受当前 DSH 视图发来的消息，
  // 否则大厅页面（或任何其他 webContents）都能伪造「用户提交了」。
  ipcMain.on('hall:dsh-event', (event, payload) => {
    if (!dshView || event.sender !== dshView.webContents) return;
    if (!payload || typeof payload !== 'object') return;

    if (payload.type === 'submit') {
      onSubmit();
      return;
    }
    if (payload.type === 'busy') {
      onDshBusy(Boolean(payload.busy));
    }
  });

  // ---- 本地用量 / 最近会话 ----

  ipcMain.handle('hall:usage', () => {
    try {
      return usage.load(projcacheDir());
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:copy-text', (_event, payload) => {
    try {
      const raw = typeof payload === 'string' ? payload : (payload && payload.text);
      const text = String(raw || '').slice(0, 20000);
      if (!text) return { ok: false, message: '没有可复制的内容' };
      clipboard.writeText(text);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 脚本钩子 ----

  // 钩子走 $SHELL -lc，Windows 上没有可信的登录 shell，直接不开放这个入口。
  const hooksSupported = () => process.platform !== 'win32';

  ipcMain.handle('hall:hooks-get', () => ({
    ok: true,
    hooks: config.hooks,
    events: hooks.EVENTS,
    presets: hookPresets.available(process.platform),
    supported: hooksSupported(),
    max: hooks.MAX_HOOKS,
    timeoutMs: hooks.TIMEOUT_MS,
    runs: hookRunList(),
  }));

  ipcMain.handle('hall:hooks-save', (_event, payload) => {
    try {
      config.hooks = hooks.normalize(payload && payload.hooks);
      saveConfig();
      return {
        ok: true,
        hooks: config.hooks,
        events: hooks.EVENTS,
        presets: hookPresets.available(process.platform),
        supported: hooksSupported(),
        max: hooks.MAX_HOOKS,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:hooks-test', async (_event, payload) => {
    try {
      const id = payload && payload.id;
      const hook = config.hooks.find((h) => h.id === id);
      if (!hook) return { ok: false, message: '找不到这条钩子' };
      if (hookBusy.has(hook.id)) return { ok: false, message: '这条钩子正在运行' };
      const result = await runHook(hook, { event: hook.event, state, workspace: resolveWorkspaceDir() });
      return { ok: true, result };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:get-config', () => ({
    dshUrl: config.dshUrl,
    autoStart: config.autoStart,
    state,
    busy: dshBusy,
    theme: config.theme,
    sound: config.sound,
    dnd: config.dnd,
    notifyMode: config.notifyMode,
    pomodoroMinutes: config.pomodoroMinutes,
    focus: focusSnapshot(),
    unreadNotices: notices.unreadCount(noticesData),
    // 工作台依赖的后端名字与下载页：渲染层不硬编码，比赛版换掉 backend-meta.js 即可
    backend: { name: BACKEND.name, fullName: BACKEND.fullName, downloadUrl: BACKEND.downloadUrl },
  }));

  /** 打开后端的官网下载页；失败时退回剪贴板，避免按钮静默失效 */
  ipcMain.handle('hall:open-backend-download', async () => {
    const url = BACKEND.downloadUrl;
    let ok = false;
    try {
      const u = new URL(url);
      ok = u.protocol === 'https:'
        && BACKEND.allowedHosts.some((d) => u.hostname === d || u.hostname.endsWith('.' + d));
    } catch {
      ok = false;
    }
    if (!ok) return { ok: false, url };

    try {
      await shell.openExternal(url);
      return { ok: true, url };
    } catch {
      clipboard.writeText(url);
      return { ok: false, copied: true, url };
    }
  });

  /** 装完回来点「我已安装，重试」：不重启应用，直接重新探测一遍 */
  ipcMain.handle('hall:recheck-backend', () => {
    restartAttempt = 0;
    cancelRestart();
    clearDshBinCache();
    config.dshUrl = (config.manualDshUrl || '').trim();
    if (config.autoStart) ensureDshServer();
    else if (config.manualDshUrl) createDshView();
    return true;
  });

  ipcMain.handle('hall:get-onboarding', () => {
    const file = credentialsPath();
    const raw = credentials.readText(file);
    const forced = process.env.PET_HALL_FORCE_ONBOARD === '1';
    return {
      needsOnboarding: forced || !credentials.hasUsableCredentials(file),
      hasApiKey: credentials.hasApiKey(raw),
      hasAccount: credentials.hasAccountGrant(raw),
      credentialsPath: file,
    };
  });

  ipcMain.handle('hall:save-api-key', (_event, key) => {
    try {
      const result = credentials.writeApiKey(credentialsPath(), key);
      // 自建服务缓存了旧凭证，需要重启才会读到新 key
      if (config.autoStart) {
        stopDshServer();
        config.dshUrl = '';
        pushDshStatus();
        setTimeout(() => ensureDshServer(), 500);
      }
      return {
        ok: true,
        backupPath: result.backupPath,
        needsRestart: !config.autoStart,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 账号登录：走平台 OAuth（PKCE + 本地回调），成功后写 grant 并重启服务
  let loginRunning = false;

  ipcMain.handle('hall:start-login', async () => {
    if (loginRunning) return { ok: false, message: '登录已经开始了' };

    const file = credentialsPath();
    const pushLoginStatus = (payload) => {
      if (hallWindow && !hallWindow.isDestroyed()) {
        hallWindow.webContents.send('hall:login-status', payload);
      }
    };

    loginRunning = true;
    try {
      const result = await dshLogin.authorize({
        deviceId: credentials.readDeviceId(credentials.readText(file)),
        locale: 'zh_CN',
        onStatus: pushLoginStatus,
        openExternal: (url) => shell.openExternal(url),
      });

      const saved = credentials.writeAccountGrant(file, {
        token: result.token,
        issuer: result.issuer,
        deviceId: result.deviceId,
      });

      if (config.autoStart) {
        stopDshServer();
        config.dshUrl = '';
        pushDshStatus();
        setTimeout(() => ensureDshServer(), 500);
      }

      const hasApiKey = credentials.hasApiKey(credentials.readText(file));
      pushLoginStatus({ phase: 'saved', needsRestart: !config.autoStart, hasApiKey });
      return { ok: true, backupPath: saved.backupPath, needsRestart: !config.autoStart, hasApiKey };
    } catch (err) {
      const message = err && err.message ? err.message : '登录失败';
      pushLoginStatus({ phase: 'failed', message });
      return { ok: false, message };
    } finally {
      loginRunning = false;
    }
  });

  ipcMain.handle('hall:cancel-login', () => {
    const cancelled = dshLogin.cancel();
    return { ok: cancelled };
  });

  // 账号已登录时，refs 里的 API Key 不会再被调用，允许用户删掉
  ipcMain.handle('hall:remove-api-key', () => {
    try {
      const result = credentials.removeApiKey(credentialsPath());
      return { ok: true, removed: result.removed, backupPath: result.backupPath };
    } catch (err) {
      return { ok: false, message: err && err.message ? err.message : '删除失败' };
    }
  });

  ipcMain.handle('hall:set-dsh-url', (_event, url) => {    const next = String(url || '').trim();
    if (next && !isAllowedUrl(next)) {
      return { ok: false, message: '只支持 http / https 地址' };
    }
    config.manualDshUrl = next;
    config.dshUrl = next;
    saveConfig();
    // 手动指定地址时不再保留自建服务
    if (next && dshProc) stopDshServer();
    createDshView();
    return { ok: true, dshUrl: config.dshUrl };
  });

  ipcMain.handle('hall:set-auto-start', (_event, enabled) => {
    config.autoStart = Boolean(enabled);
    if (!config.autoStart) {
      stopDshServer();
      // 自动地址是临时的，切回手动时清掉，避免拿到过期 token
      config.dshUrl = '';
      config.manualDshUrl = '';
    }
    saveConfig();
    pushDshStatus();
    return { ok: true, autoStart: config.autoStart };
  });

  // 把桌面版的插件与模型配置搬到工作台用的 profile。
  // 桌面版 profile 被 Electron 独占（CLI 起不来），只能复制过去。
  let syncingProfile = false;
  ipcMain.handle('hall:sync-desktop-profile', async () => {
    if (syncingProfile) return { ok: false, message: '正在同步，稍等一下' };

    const bin = resolveDshBinary();
    if (!bin) return { ok: false, message: '没找到 dsh，先在上面填路径再同步' };

    const push = (payload) => {
      if (hallWindow && !hallWindow.isDestroyed()) {
        hallWindow.webContents.send('hall:sync-progress', payload);
      }
    };

    syncingProfile = true;
    try {
      // 先停服务再动 node_modules：安装会替换目录，跑着的进程最好别掺和。
      // 停完不管成败都要重新拉起来（失败时用的是回滚后的旧配置）。
      stopDshServer();
      config.dshUrl = '';
      pushDshStatus();

      const result = await syncProfile.syncDesktopProfile({ dshBin: bin, onProgress: push });
      setTimeout(() => ensureDshServer(), 600);
      return result;
    } finally {
      syncingProfile = false;
    }
  });

  // 环境音走主进程读文件：hall 是 file:// 页面，<audio> 接 Web Audio 会被 CORS
  // 判成零输出（Chrome 的 "outputs zeroes due to CORS access restrictions"），
  // 只有走 IPC 拿字节再 decodeAudioData 才稳。
  const SOUND_FILES = new Set(['rain', 'waves', 'noise', 'fire']);
  ipcMain.handle('hall:read-sound', (_event, kind) => {
    const name = String(kind || '');
    if (!SOUND_FILES.has(name)) throw new Error('未知的环境音');
    return fs.readFileSync(path.join(__dirname, '..', 'assets', 'sounds', `${name}.mp3`));
  });

  ipcMain.handle('hall:open-dsh-devtools', () => {
    if (!dshView || dshView.webContents.isDestroyed()) {
      return { ok: false, message: 'DSH 视图还没创建' };
    }
    dshView.webContents.openDevTools({ mode: 'detach', activate: true });
    return { ok: true };
  });

  ipcMain.handle('hall:reconnect', () => {
    // 手动点重连等于重置退避计数，否则之前失败几次就再也不试了
    restartAttempt = 0;
    cancelRestart();
    // 用户可能刚把 dsh 装上，重新找一次
    clearDshBinCache();
    if (config.autoStart) {
      ensureDshServer();
    } else {
      createDshView();
    }
    return { ok: true };
  });

  // ---- 诊断 ----

  ipcMain.handle('hall:diagnostics', async () => {
    try {
      const bin = resolveDshBinary();
      if (!dshVersionCache || dshVersionCache.bin !== bin) {
        const version = await diagnostics.readVersion(bin);
        dshVersionCache = { bin, version };
      }

      let cookieCount = null;
      try {
        if (dshView && !dshView.webContents.isDestroyed()) {
          const origin = config.dshUrl ? { url: config.dshUrl } : {};
          const list = await dshView.webContents.session.cookies.get(origin);
          cookieCount = Array.isArray(list) ? list.length : null;
        }
      } catch {
        cookieCount = null;
      }

      return diagnostics.build({
        dshBin: bin,
        dshBinSource: dshBinSource(),
        dshTried: dshBinTried(),
        dshTriedPaths: dshBinTriedPaths(),
        configuredDshBin: config.dshBin,
        dshView: dshView && !dshView.webContents.isDestroyed()
          ? {
            bounds: lastBounds,
            hidden: dshViewHidden,
            url: dshView.webContents.getURL(),
            failed: lastLoadError,
          }
          : null,
        dshVersion: dshVersionCache.version,
        status: dshStatus,
        message: dshMessage,
        autoStart: config.autoStart,
        restartAttempt,
        dshUrl: config.dshUrl,
        dshProc: Boolean(dshProc),
        dshStarting,
        credentialsFile: credentialsPath(),
        configFile: configPath(),
        workspaceDir: resolveWorkspaceDir(),
        appVersion: appRef ? appRef.getVersion() : '',
        electronVersion: process.versions.electron,
        dshStartMs,
        cookieCount,
      });
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:set-dsh-bin', (_event, raw) => {
    const value = String(raw || '').trim();

    if (value) {
      let st;
      try {
        st = fs.statSync(value);
      } catch {
        return { ok: false, message: '这个路径不存在：' + value };
      }

      if (st.isFile()) {
        // .ps1 是 PowerShell 脚本，spawn 起不来，别收
        if (process.platform === 'win32' && !/\.(exe|cmd|bat)$/i.test(value)) {
          return {
            ok: false,
            message: 'Windows 上要选 dsh.exe 或 dsh.cmd（.ps1 脚本不能直接启动）',
          };
        }
      } else if (!st.isDirectory()) {
        return { ok: false, message: '这个路径既不是文件也不是文件夹' };
      }
      // 是目录也收：用户只知道「DSH 装在这个文件夹」，
      // 里面 dsh 藏在 resources\runtime\cli\bin\ 这种事没道理让他去翻。
    }

    config.dshBin = value;
    saveConfig();
    dshVersionCache = null;
    clearDshBinCache();

    // 立刻解析一次：填目录可以，但里面得真有 dsh，不然又回到「未找到」
    const located = dshLocate.resolveDshBinary({ configured: value, systemProbe: false });
    if (value && !located.bin) {
      return {
        ok: false,
        dshBin: value,
        message: '已记住这个路径，但里面没找到 dsh（找过 bin、cli/bin、runtime/cli/bin）',
      };
    }

    if (config.autoStart) {
      stopDshServer();
      config.dshUrl = '';
      pushDshStatus();
      setTimeout(() => ensureDshServer(), 300);
    }
    return { ok: true, dshBin: value, resolved: located.bin, source: located.source };
  });

  ipcMain.handle('hall:restart-dsh', () => {
    restartAttempt = 0;
    cancelRestart();
    // 重启服务 = 重新找一遍，装完 dsh 的用户不用重开桌宠
    clearDshBinCache();
    dshVersionCache = null;
    stopDshServer();
    config.dshUrl = '';
    pushDshStatus();

    if (config.autoStart) {
      setTimeout(() => ensureDshServer(), 200);
    } else if (config.manualDshUrl) {
      setTimeout(() => {
        config.dshUrl = config.manualDshUrl;
        createDshView();
      }, 200);
    }
    return { ok: true };
  });

  // ---- 招式库 ----
  // 正文按需读：24 条全塞进页面只会让抽屉变卡。
  // id 走白名单正则，路径拼接不可能跳出 plays 目录。
  const PLAY_ID_RE = /^[a-z0-9-]{1,40}$/;

  ipcMain.handle('hall:play-text', (_event, id) => {
    const key = String(id || '');
    if (!PLAY_ID_RE.test(key)) return { ok: false, message: '招式 id 不合法' };
    try {
      const raw = fs.readFileSync(path.join(__dirname, 'plays', key + '.md'), 'utf8');
      // 正文里第一个代码块就是可粘贴的提示词模版，复制按钮只复制它。
      // 没有代码块时 prompt 为空，渲染层退回复制全文。
      const fence = raw.match(/```[a-zA-Z0-9-]*\r?\n([\s\S]*?)```/);
      const prompt = fence ? fence[1].trim() : '';
      return { ok: true, text: raw, html: markdown.toHtml(raw), prompt };
    } catch (err) {
      return { ok: false, message: '读不到这条招式：' + err.message };
    }
  });

  // 推荐用的「用户现在在干什么」。全部本地读取，不联网、不读对话正文
  // （DSH 的正文在 .jsonl.zstd 里，Node 解不开；这里只用元数据和文件系统）。
  ipcMain.handle('hall:play-signals', () => {
    let recent = [];
    try {
      const data = usage.load(projcacheDir());
      recent = (data.recent || []).slice(0, 5).map((s) => ({
        title: s.title || '',
        cwd: s.cwd || '',
        turns: s.turns || 0,
        lastPromptAt: s.lastPromptAt || 0,
      }));
    } catch {}

    const cwd = pickSignalCwd(recent) || '';

    let stack = [];
    if (cwd) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
        stack = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }).slice(0, 14);
      } catch {}
    }

    let changed = [];
    if (cwd) {
      try {
        const out = require('node:child_process').execFileSync(
          'git', ['-C', cwd, 'status', '--porcelain'],
          { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] }
        );
        changed = out.split('\n').filter(Boolean).slice(0, 24).map((line) => line.slice(3).trim());
      } catch {}
    }

    return { ok: true, recent, cwd, stack, changed };
  });

  // 模型精排：hall → 这里 → 桌宠渲染进程（key 只存在那边）→ 回来
  ipcMain.handle('hall:recommend', (_event, payload) => {
    const pet = getPetWindow();
    if (!pet || pet.isDestroyed()) {
      return { ok: false, message: '桌宠没在运行，这一步要用它的 API 密钥' };
    }
    const requestId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        recommendWaiters.delete(requestId);
        resolve({ ok: false, message: '模型 15 秒没回来，先看下面的本地推荐' });
      }, 15000);
      recommendWaiters.set(requestId, (result) => {
        clearTimeout(timer);
        recommendWaiters.delete(requestId);
        resolve(result);
      });
      try {
        pet.webContents.send('pet:recommend', { requestId, payload: payload || {} });
      } catch (err) {
        clearTimeout(timer);
        recommendWaiters.delete(requestId);
        resolve({ ok: false, message: '叫不动桌宠：' + err.message });
      }
    });
  });

  // 桌宠那边算完的结果。只认当前桌宠窗口，别的 webContents 伪造不了。
  ipcMain.on('pet:recommend-result', (event, msg) => {
    const pet = getPetWindow();
    if (!pet || pet.isDestroyed() || event.sender !== pet.webContents) return;
    const id = msg && msg.requestId;
    const waiter = recommendWaiters.get(id);
    if (!waiter) return;
    waiter(msg.result || { ok: false, message: '模型没给出结果' });
  });

  ipcMain.on('hall:close', () => close());
  ipcMain.on('hall:set-dsh-visible', (_event, visible) => {
    dshViewHidden = !visible;
    applyDshBounds();
    // 遮罩是浮层，收起它通常不改变 slot 的几何，ResizeObserver 不会触发。
    // 首次引导面板盖着时创建的视图若没量到矩形，这一步不主动要就一直是空的。
    if (!dshViewHidden) requestDshBounds();
  });

  // ---- 人格系统（第一阶段：注入 + 开关）----

  ipcMain.handle('hall:persona-status', () => {
    try {
      return { ok: true, ...persona.status(resolveWorkspaceDir()) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-apply', (_event, payload) => {
    try {
      const { level, scope } = payload || {};
      const wsDir = resolveWorkspaceDir();
      const res = persona.apply(wsDir, { level, scope });
      // 人格换文件时，记忆块跟着搬
      memory.relocate(wsDir);
      return { ...res, memory: memory.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-disable', () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const res = persona.disable(wsDir);
      // 人格关掉后记忆块也要撤掉，否则文件里会留下孤儿块
      memory.relocate(wsDir);
      return { ...res, memory: memory.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 人格编辑器 / 预设 ----

  ipcMain.handle('hall:persona-text', () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const cfg = persona.readConfig(wsDir);
      const block = persona.readBlock(persona.targetPath(wsDir, cfg.scope));
      const custom = persona.readCustomPersona(wsDir);
      return {
        ok: true,
        workspace: wsDir,
        level: cfg.level,
        scope: cfg.scope,
        present: block.present,
        block: block.inner,
        custom,
        effective: persona.renderPersona(cfg.level, custom) || '',
        budget: persona.BUDGET_BYTES,
        bytes: Buffer.byteLength(custom || '', 'utf8'),
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-save', (_event, payload) => {
    try {
      const text = String((payload && payload.text) || '').trim();
      if (!text) return { ok: false, message: '人格正文不能为空' };
      const bytes = Buffer.byteLength(text, 'utf8');
      if (bytes > persona.BUDGET_BYTES) {
        return { ok: false, message: `正文 ${bytes} 字节，超过 ${persona.BUDGET_BYTES} 字节预算` };
      }

      const wsDir = resolveWorkspaceDir();
      const cfg = persona.readConfig(wsDir);
      persona.writeAtomic(path.join(persona.petDir(wsDir), 'persona.md'), `${text}\n`);

      let status = persona.status(wsDir);
      if (cfg.level !== 'off') {
        status = persona.apply(wsDir, { level: cfg.level, scope: cfg.scope }).status;
      }
      return { ok: true, status, memory: memory.status(wsDir), bytes };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:diff-text', (_event, payload) => {
    try {
      const before = String((payload && payload.before) || '');
      const after = String((payload && payload.after) || '');
      const rows = lineDiff.lines(before, after);
      return { ok: true, rows, stats: lineDiff.stats(rows) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-presets', () => ({
    ok: true,
    presets: personaPresets.PRESETS.map(({ id, name, desc, text }) => ({ id, name, desc, text })),
  }));

  ipcMain.handle('hall:open-workspace-folder', (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : resolveWorkspaceDir();
      if (!target || !fs.existsSync(target)) return { ok: false, message: '这个文件夹已经不在了' };
      const err = shell.openPath(target);
      return { ok: !err, message: err || '' };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 列表里的每个工作区都带上「人格 / 记忆」的现状，界面不用再算一遍
  function describeWorkspace(dir, current) {
    const p = persona.status(dir);
    const m = memory.status(dir);
    const count = m.count || 0;
    const parentDir = path.dirname(dir);
    return {
      path: dir,
      label: path.basename(dir) || dir,
      parent: samePath(parentDir, os.homedir()) ? '~' : path.basename(parentDir) || '/',
      exists: fs.existsSync(dir),
      current: samePath(dir, current),
      persona: p.level,
      present: p.present,
      custom: p.custom,
      memoryOn: !!p.memory,
      memoryCount: count,
      empty: p.level === 'off' && !p.present && count === 0,
    };
  }

  ipcMain.handle('hall:workspaces', async () => {
    try {
      const current = resolveWorkspaceDir();
      const sessionRoot = path.join(os.homedir(), '.dsh', 'sessions');

      const rows = readDshWorkspaces();
      const list = await Promise.all(
        rows.map(async (w) => {
          const info = describeWorkspace(w.path, current);
          const board = await workspaces.inspect(w.path, { sessionRoot });
          return { ...w, label: info.label, ...info, ...board };
        })
      );

      // 手动选过的文件夹可能不在 DSH 列表里，也要能看见它现在是当前项
      if (!list.some((w) => w.current)) {
        const info = describeWorkspace(current, current);
        const board = await workspaces.inspect(current, { sessionRoot });
        list.unshift({ id: 'custom', extra: true, ...info, ...board });
      }

      return { ok: true, current, list };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:use-workspace', (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
      if (!target) return { ok: false, message: '没有选中工作区' };
      if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
        return { ok: false, message: '这个文件夹已经不在了' };
      }
      config.workspaceDir = target;
      saveConfig();
      return {
        ok: true,
        ...persona.status(target),
        memory: memory.status(target),
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 只选文件夹，不切换、不迁移；给「其他文件夹」目标用
  ipcMain.handle('hall:pick-folder', async () => {
    try {
      const current = resolveWorkspaceDir();
      const picked = await dialog.showOpenDialog(hallWindow || undefined, {
        title: '选择要迁入的文件夹',
        defaultPath: fs.existsSync(current) ? path.dirname(current) : os.homedir(),
        properties: ['openDirectory', 'createDirectory'],
        buttonLabel: '迁入这里',
      });
      if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, path: picked.filePaths[0] };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 清空某个工作区的人格与记忆（台词保留）
  ipcMain.handle('hall:clear-workspace', (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
      if (!target) return { ok: false, message: '没有选中工作区' };
      const resolved = path.resolve(target);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        return { ok: false, message: '这个文件夹已经不在了' };
      }

      const res = migrate.clearWorkspace(resolved);
      return { ok: true, ...res.status, memory: res.memory };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:migrate-persona', (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
      const from = payload && typeof payload.from === 'string' && payload.from.trim()
        ? payload.from.trim()
        : resolveWorkspaceDir();
      const mode = payload && payload.mode === 'move' ? 'move' : 'copy';
      const activate = !payload || payload.activate !== false;
      if (!target) return { ok: false, message: '没有选中工作区' };

      const res = migrate.migrate(from, target, { mode });
      if (activate) {
        config.workspaceDir = res.target;
        saveConfig();
      }

      return {
        ok: true,
        ...res.status,
        workspace: res.target,
        memory: res.memory,
        report: res.report,
        mode: res.mode,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:choose-workspace', async () => {
    try {
      const current = resolveWorkspaceDir();
      const picked = await dialog.showOpenDialog(hallWindow || undefined, {
        title: '选择人格所在的工作区',
        defaultPath: fs.existsSync(current) ? current : os.homedir(),
        properties: ['openDirectory', 'createDirectory'],
        buttonLabel: '用这个文件夹',
      });
      if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
      config.workspaceDir = picked.filePaths[0];
      saveConfig();
      return {
        ok: true,
        ...persona.status(config.workspaceDir),
        memory: memory.status(config.workspaceDir),
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 记忆 ----

  ipcMain.handle('hall:memory-status', () => {
    try {
      return { ok: true, ...memory.status(resolveWorkspaceDir()) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-set', (_event, payload) => {
    try {
      const wsDir = resolveWorkspaceDir();
      const on = Boolean(payload && payload.enabled);
      if (on) {
        memory.enable(wsDir, persona.readConfig(wsDir).scope);
        pushNotice('memory', '已开始记录长期偏好，发现稳定习惯时会写进记忆。');
      } else {
        memory.disable(wsDir);
      }
      return {
        ok: true,
        status: persona.status(wsDir),
        memory: memory.status(wsDir),
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-sync', () => {
    try {
      const wsDir = resolveWorkspaceDir();
      memory.sync(wsDir);
      return { ok: true, memory: memory.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 陪伴统计 / 场景 / 提醒 / 台词 ----

  // ---- 主题 / 环境音 / 勿扰 ----

  ipcMain.handle('hall:set-theme', (_event, theme) => {
    const next = ['night', 'dawn', 'rain', 'cafe'].includes(theme) ? theme : 'night';
    config.theme = next;
    saveConfig();
    send('hall:theme', { theme: next });
    return { ok: true, theme: next };
  });

  ipcMain.handle('hall:set-sound', (_event, payload) => {
    const prev = config.sound || {};
    const kind = payload && payload.kind;
    const next = {
      kind: ['rain', 'waves', 'noise', 'fire'].includes(kind) ? kind : prev.kind || 'rain',
      volume: Math.max(0, Math.min(100, Math.round(Number(payload && payload.volume !== undefined ? payload.volume : prev.volume)))),
      enabled: payload && payload.enabled !== undefined ? Boolean(payload.enabled) : Boolean(prev.enabled),
    };
    config.sound = next;
    saveConfig();
    return { ok: true, sound: next };
  });

  ipcMain.handle('hall:set-dnd', (_event, payload) => {
    const prev = config.dnd || { on: false, start: '23:30', end: '08:00' };
    const start = notices.parseMinute(payload && payload.start) === null ? prev.start : String(payload.start);
    const end = notices.parseMinute(payload && payload.end) === null ? prev.end : String(payload.end);
    const next = {
      on: payload && payload.on !== undefined ? Boolean(payload.on) : Boolean(prev.on),
      start,
      end,
    };
    config.dnd = next;
    saveConfig();
    return { ok: true, dnd: next };
  });

  // ---- 通知中心 ----

  ipcMain.handle('hall:notices', () => ({
    ok: true,
    items: noticesData.items,
    unread: notices.unreadCount(noticesData),
  }));

  ipcMain.handle('hall:notices-read', () => {
    noticesData = notices.markAllRead(noticesData);
    saveNoticesSoon();
    return { ok: true, unread: 0 };
  });

  ipcMain.handle('hall:notices-clear', () => {
    noticesData = notices.blank();
    saveNoticesSoon();
    return { ok: true, unread: 0 };
  });

  // ---- 专注模式 ----

  ipcMain.handle('hall:focus-start', (_event, payload) => {
    try {
      const minutes = payload && payload.minutes !== undefined ? payload.minutes : config.pomodoroMinutes;
      const res = startFocus(minutes);
      if (res.ok) {
        config.pomodoroMinutes = focus.clampMinutes(minutes || config.pomodoroMinutes);
        saveConfig();
      }
      return res;
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:focus-pause', () => {
    focusSession = focus.pause(focusSession, Date.now());
    pushFocus(true);
    return { ok: true, focus: focusSnapshot() };
  });

  ipcMain.handle('hall:focus-resume', () => {
    focusSession = focus.resume(focusSession, Date.now());
    ensureFocusTimer();
    pushFocus(true);
    return { ok: true, focus: focusSnapshot() };
  });

  ipcMain.handle('hall:focus-stop', () => stopFocus());

  ipcMain.handle('hall:focus-skip-break', () => {
    focusSession = focus.skipBreak(focusSession, Date.now());
    stopFocusTimer();
    manualStateUntil = 0;
    if (state !== 'work') setState('work');
    pushFocus(true);
    return { ok: true, focus: focusSnapshot() };
  });

  ipcMain.handle('hall:focus-state', () => ({ ok: true, focus: focusSnapshot() }));

  ipcMain.handle('hall:focus-window', () => {
    if (hallWindow && !hallWindow.isDestroyed()) {
      hallWindow.show();
      hallWindow.focus();
    }
    return { ok: true };
  });

  ipcMain.handle('hall:stats', () => {
    try {
      return { ok: true, ...statsSnapshot() };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:set-state', (_event, next) => {
    if (!['work', 'eat', 'sleep'].includes(next)) {
      return { ok: false, message: '未知场景' };
    }
    // 手动切场景：20 分钟内不让空闲判定覆盖；下一次提交会自动解除
    manualStateUntil = Date.now() + 20 * 60 * 1000;
    clearTimeout(workTimer);
    clearTimeout(idleTimer);
    setState(next);
    if (next === 'work') scheduleIdleExit(20 * 60 * 1000);
    return { ok: true, state };
  });

  ipcMain.handle('hall:get-notify-mode', () => ({
    ok: true,
    mode: config.notifyMode,
  }));

  ipcMain.handle('hall:set-notify-mode', (_event, mode) => {
    if (!['all', 'bubble', 'off'].includes(mode)) {
      return { ok: false, message: '未知提醒模式' };
    }
    config.notifyMode = mode;
    saveConfig();
    return { ok: true, mode };
  });

  ipcMain.handle('hall:quotes', () => {
    try {
      const file = path.join(resolveWorkspaceDir(), '.pet', 'quotes.json');
      if (!fs.existsSync(file)) return { ok: true, quotes: null };
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return { ok: true, quotes: sanitizeQuotes(raw) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:open-log', async () => {
    try {
      const file = logger.streamPath();
      if (!file) return { ok: false, message: '还没有日志' };
      const err = await shell.openPath(file);
      return err ? { ok: false, message: err } : { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-remove', (_event, payload) => {
    try {
      const id = payload && typeof payload.id === 'string' ? payload.id : '';
      const res = memory.removeEntry(resolveWorkspaceDir(), id);
      if (!res.ok) return { ok: false, message: res.message };
      return {
        ok: true,
        removed: res.removed,
        removedText: res.removedText,
        memory: res.memory,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-update', (_event, payload) => {
    try {
      const id = payload && typeof payload.id === 'string' ? payload.id : '';
      const text = payload && typeof payload.text === 'string' ? payload.text : '';
      const res = memory.updateEntry(resolveWorkspaceDir(), id, text);
      if (!res.ok) return { ok: false, message: res.message };
      return { ok: true, memory: res.memory };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-undo', (_event, payload) => {
    try {
      const line = payload && typeof payload.line === 'string' ? payload.line : '';
      if (!line) return { ok: false, message: '没有可撤销的条目' };
      const res = memory.importEntries(resolveWorkspaceDir(), [line]);
      return { ok: true, added: res.added, memory: res.memory };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-export', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const data = memory.exportEntries(wsDir);
      if (!data.entries.length) return { ok: false, message: '还没有可导出的记忆' };
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await dialog.showSaveDialog(hallWindow || undefined, {
        title: '导出记忆',
        defaultPath: path.join(appRef.getPath('downloads'), `prompt-pet-memory-${stamp}.json`),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      const body = JSON.stringify({ ...data, workspace: wsDir }, null, 2);
      fs.writeFileSync(res.filePath, `${body}\n`, { mode: 0o600 });
      return { ok: true, path: res.filePath, count: data.entries.length };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:memory-import', async () => {
    try {
      const res = await dialog.showOpenDialog(hallWindow || undefined, {
        title: '导入记忆',
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };

      let raw;
      try {
        raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      } catch (err) {
        return { ok: false, message: '不是有效的 JSON：' + err.message };
      }
      const list = Array.isArray(raw)
        ? raw
        : (raw && Array.isArray(raw.entries) ? raw.entries : []);
      if (!list.length) return { ok: false, message: '文件里没有记忆条目' };

      const out = memory.importEntries(resolveWorkspaceDir(), list);
      if (out.added > 0) pushNotice('memory', `导入了 ${out.added} 条记忆。`);
      return { ok: true, added: out.added, memory: out.memory };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 人格包：导出 / 导入 ----

  ipcMain.handle('hall:pack-export', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const data = pack.build(wsDir);
      const target = await dialog.showSaveDialog(hallWindow || undefined, {
        title: '导出人格包',
        defaultPath: path.join(os.homedir(), `${data.name || 'persona'}.petpack.json`),
        filters: [{ name: '人格包', extensions: ['json'] }],
        buttonLabel: '导出',
      });
      if (target.canceled || !target.filePath) return { ok: false, canceled: true };
      fs.writeFileSync(target.filePath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
      return { ok: true, path: target.filePath, summary: pack.summarize(data) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:pack-pick', async () => {
    try {
      const picked = await dialog.showOpenDialog(hallWindow || undefined, {
        title: '选择人格包',
        properties: ['openFile'],
        filters: [{ name: '人格包', extensions: ['json'] }],
        buttonLabel: '选择',
      });
      if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
      const raw = fs.readFileSync(picked.filePaths[0], 'utf8');
      const data = JSON.parse(raw);
      return { ok: true, path: picked.filePaths[0], summary: pack.summarize(data) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:pack-apply', (_event, payload) => {
    try {
      const filePath = payload && payload.path;
      if (!filePath) return { ok: false, message: '没有选择文件' };
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const wsDir = resolveWorkspaceDir();
      const res = pack.apply(wsDir, data, { keepPersona: Boolean(payload.keepPersona) });
      return {
        ...res,
        status: persona.status(wsDir),
        memory: memory.status(wsDir),
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 使用说明 ----
  // 每次打开都重新读一遍文档，改完 docs 不用重开应用。
  // 渲染结果直接交给大厅里的弹窗，不再单开窗口。

  ipcMain.handle('hall:guide', () => {
    try {
      const file = locateGuide();
      if (!file) return { ok: false, message: '找不到使用说明文件' };
      return {
        ok: true,
        html: guide.render(fs.readFileSync(file, 'utf8'), path.dirname(file)),
        source: file,
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 独立小窗口（用量 / 通知 / 招式库）----
  // 走独立窗口而不是页面浮层：DSH 是原生视图，永远压在 HTML 上面，
  // 页面浮层想盖住它就只能把视图藏掉，而藏视图会打断页面里正在跑的对话。
  ipcMain.handle('hall:open-panel', async (_event, name, ctx) => {
    if (!hallWindow || hallWindow.isDestroyed()) {
      return { ok: false, message: '工作台没打开' };
    }
    const payload = Object.assign({ slot: lastBounds }, ctx || {});
    const res = await panels.open(String(name || ''), hallWindow, payload);
    if (res && res.ok && name === 'notices') {
      // 打开通知窗口就算看过了，主窗口那边的红点要跟着灭
      noticesData = notices.markAllRead(noticesData);
      saveNoticesSoon();
      if (hallWindow && !hallWindow.isDestroyed()) {
        hallWindow.webContents.send('hall:notices-read-state', { unread: 0 });
      }
    }
    return res;
  });

  ipcMain.on('hall:panel-close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) win.close();
  });

  ipcMain.handle('hall:close-panel', (_event, name) => {
    panels.close(String(name || ''));
    return { ok: true };
  });

  ipcMain.handle('hall:get-state', () => ({ state, lastSubmitAt }));
}

// -----------------------------------------------------------------------------
// 生命周期
// -----------------------------------------------------------------------------
let memoryTimer = null;
let lastMemoryCount = -1;

// 说明文档的开发位置：仓库根 docs/；打包后可能在 resources/docs/。
function locateGuide() {
  const appRoot = appRef ? appRef.getAppPath() : path.join(__dirname, '..', '..');
  return guide.findGuide([
    path.join(appRoot, '..', 'docs'),
    path.join(__dirname, '..', '..', '..', 'docs'),
    path.join(process.resourcesPath || '', 'docs'),
  ]);
}

function init(opts) {
  appRef = opts.app;
  getPetWindow = opts.getPetWindow || (() => null);
  // 先接管 console，后面的配置读取、DSH 启动日志才能落盘
  logger.init(appRef.getPath('userData'));
  loadConfig();
  registerIpc();

  statsFile = path.join(appRef.getPath('userData'), 'hall-stats.json');
  hallStats = stats.load(statsFile);
  loadNotices();
  lastActiveTickAt = Date.now();
  if (!statsTickTimer) {
    statsTickTimer = setInterval(tickStats, 60 * 1000);
    if (typeof statsTickTimer.unref === 'function') statsTickTimer.unref();
  }

  // 模型往 memory.log 追加后，最多一分钟回写到 AGENTS，下一个会话就生效
  if (!memoryTimer) {
    memoryTimer = setInterval(() => {
      try {
        const wsDir = resolveWorkspaceDir();
        if (persona.readConfig(wsDir).memory) {
          const count = memory.status(wsDir).count || 0;
          if (lastMemoryCount >= 0 && count > lastMemoryCount) {
            pushNotice('memory', `模型记下了 ${count - lastMemoryCount} 条新记忆。`);
          }
          lastMemoryCount = count;
          memory.sync(wsDir);
        }
      } catch (err) {
        console.warn('[Hall] 记忆同步失败：', err.message);
      }
    }, 60_000);
    if (typeof memoryTimer.unref === 'function') memoryTimer.unref();
  }

  initSystemEvents();

  console.log('[Hall] 已初始化（手填地址: ' + (config.manualDshUrl || '无') + '）');
}

function dispose() {
  for (const child of activeHooks) {
    try {
      child.kill('SIGKILL');
    } catch {
      /* 已经退了 */
    }
  }
  activeHooks = new Set();
  stopFocusTimer();
  clearTimeout(noticesSaveTimer);
  noticesSaveTimer = null;
  if (noticesFile) {
    try {
      const out = notices.prune(noticesData);
      fs.writeFileSync(noticesFile, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600 });
    } catch {
      /* 退出时写不进去也不该阻塞 */
    }
  }
  clearInterval(statsTickTimer);
  statsTickTimer = null;
  clearTimeout(statsSaveTimer);
  statsSaveTimer = null;
  if (statsFile) hallStats = stats.save(statsFile, hallStats);

  clearInterval(memoryTimer);
  memoryTimer = null;
  clearInterval(idlePollTimer);
  idlePollTimer = null;
  clearTimeout(workTimer);
  clearTimeout(idleTimer);
  clearTimeout(boundsSaveTimer);
  boundsSaveTimer = null;
  cancelRestart();
  cancelDshIdleStop();
  destroyDshView();
  stopDshServer();
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.destroy();
  }
  hallWindow = null;
}

module.exports = {
  init,
  open,
  close,
  toggle,
  dispose,
  get window() {
    return hallWindow;
  },
};
