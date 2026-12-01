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
const dshExternal = require('./dsh-external');
const teamBindings = require('./team-bindings');
const teamBrief = require('./team-brief');
const teamRunner = require('./team-runner');
const cmdShim = require('./cmd-shim');
const { BACKEND } = require('./backend-meta');
const { getBridgeState } = require('../bili/bridge');
const logger = require('./logger');
const diagnostics = require('./diagnostics');
const dshVersion = require('./dsh-version');
const stats = require('./stats');
const migrate = require('./migrate');
const personaGuard = require('./persona-guard');
const focus = require('./focus');
const notices = require('./notices');
const panels = require('./panels');
const personaPresets = require('./persona-presets');
const lineDiff = require('./diff');
const usage = require('./usage');
const markdown = require('./markdown');
const hooks = require('./hooks');
const hookPresets = require('./hook-presets');
const { createModelStore } = require('../model-store');
const affection = require('../affection');
const sessionStore = require('./session-store');
const { decideWakePet } = require('./pet-wake');

const HALL_HTML = path.join(__dirname, 'index.html');
const HALL_PRELOAD = path.join(__dirname, 'preload.js');
const DSH_PROBE = path.join(__dirname, 'dsh-probe.js');
// 注入到 DSH 页面主世界的映射脚本（读 DOM、派发点击）
const DSH_MAP_FILE = path.join(__dirname, 'dsh-map.js');
const DSH_MAP_SRC = fs.readFileSync(DSH_MAP_FILE, 'utf8');

// 插件安装/卸载的 pnpm 子进程。退出时要显式收掉，否则它会占着 profile 锁，
// 用户下次打开工作台看到「插件市场转圈」却找不到原因。
let pluginChild = null;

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
// 工作台隐藏/关闭后，连续 10 分钟没有活动才停 DSH（团队/生成/待批卡会自动顺延）
const DSH_IDLE_STOP_MS = 10 * 60 * 1000;

// 系统级空闲（键鼠无输入）超过这个值，就当人不在电脑前
const SYSTEM_IDLE_SLEEP_MS = 5 * 60 * 1000;
const SYSTEM_IDLE_POLL_MS = 30 * 1000;

let appRef = null;
let getPetWindow = () => null;

let hallWindow = null;
let dshView = null;
let dshViewUrl = '';
let lastBounds = null;
let lastLoadError = '';
// 登录成功后要「停旧服务 → 起新服务」。这段时间里的退出/重连都属于预期，
// 不能按崩溃处理，否则界面会在登录页和工作台之间来回闪。
let dshRestarting = false;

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
// 正在启动的那一次尝试的「取消句柄」。
// 换账号时要先停服务再重启：如果这时 DSH 还在启动中，dshStarting 会一直是 true，
// 新的 ensureDshServer 直接被挡住 → 登录成功但永远连不上（Windows 上更容易撞上）。
let cancelDshStart = null;
// 用户主动退出账号后：不再自动拉起 DSH，直到重新登录 / 填 Key / 手动连接。
let signedOut = false;
let dshViewHidden = false;
// 工作台自绘模式：DSH 页面留在后台跑，但不挂进窗口。
// 用户点「原生视图」时临时挂回来。
let workbenchMode = true;
let nativeWindow = null;
let mapTimer = null;
let dshAttached = false;

// 招式库的模型精排：请求 id → resolve。桌宠那边算完再回来。
const recommendWaiters = new Map();
const manualStops = new WeakSet();

// 自动重连
let restartTimer = null;
let restartAttempt = 0;

// DSH 生命周期与窗口解耦：关窗后延迟停服
let dshIdleTimer = null;

// 应用正在退出：此时窗口的 close 事件要放行，别被「回桌宠」拦截挡住
let appQuitting = false;

// 已经朝桌宠推送过的批准卡 / 团队终态，避免每帧快照重复提示
const notifiedApprovalKeys = new Set();
let lastApprovalKeys = new Set();
let notifiedTeamTerminal = '';

// 团队执行器实例（原来声明在 registerIpc 里，服务停止判断也要读它的状态）
let teamRunEmitter = null;

// 真实生成状态（由 dsh-probe 上报）
let dshBusy = false;
// 当前 DSH 里挂着的批准卡张数（每次映射快照更新）。
// 桌宠那边要用它决定胶囊显示「申请权限」还是「工作中」，必须是模块级 ——
// lastMapState 是 registerIpc 里的局部变量，外面读不到（实测踩过）。
let approvalCount = 0;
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

// -----------------------------------------------------------------------------
// 全工作区会话索引
//
// DSH 的侧边栏一次只渲染当前工作区的会话，纯 DOM 抓取永远只能看到一组。
// 这里直接读它自己的会话缓存（storages/session_projcache/sessions/*.json），
// 每条都带标题、工作目录、最后提问时间，跟工作区注册表一对就齐了。
// -----------------------------------------------------------------------------
let sessionIndexCache = { at: 0, data: null };
const SESSION_INDEX_TTL_MS = 4000;

function dshHomeDir() {
  const env = process.env.DSH_HOME && process.env.DSH_HOME.trim();
  return env ? env : path.join(os.homedir(), '.dsh');
}

// -----------------------------------------------------------------------------
// DSH 官方设置
//
// DSH 的「账号与余额 / 通用设置 / 模型 / 内置插件 / Agent 预设」这些面板，
// 实际读的就是 profile 的覆盖层 ~/.dsh/profiles/web/cordis.patch.yml。
// 直接读写这一份，比在隐藏的 WebContentsView 里点 DOM 稳，也能真正生效
// （写完提示重启 DSH）。
// -----------------------------------------------------------------------------
const DSH_PATCH_ENTRY_NAMES = {
  'ui-theme': '@deepseek-ai/dsh-client-ui-theme',
  'ui-chat': '@deepseek-ai/dsh-client-ui-chat',
  'ui-settings-general': '@deepseek-ai/dsh-client-ui-settings-general',
  'ui-settings-account': '@deepseek-ai/dsh-client-ui-settings-account',
  'agent-default-model': '@deepseek-ai/dsh-agent-default-model',
  'agent-preset-registry': '@deepseek-ai/dsh-agent-preset-registry',
};

function dshPatchPath() {
  return path.join(dshHomeDir(), 'profiles', 'web', 'cordis.patch.yml');
}

function loadYaml() {
  try {
    return require('js-yaml');
  } catch {
    return null;
  }
}

function readDshPatchRaw() {
  try {
    return fs.readFileSync(dshPatchPath(), 'utf8');
  } catch {
    return '';
  }
}

function readDshPatchList() {
  const lib = loadYaml();
  if (!lib) throw new Error('缺少 YAML 解析器');
  const raw = readDshPatchRaw();
  if (!raw) return [];
  const list = lib.load(raw);
  if (!Array.isArray(list)) throw new Error('cordis.patch.yml 不是条目列表');
  return list;
}

function ensurePatchEntry(list, id) {
  let entry = list.find((item) => item && item.id === id);
  if (!entry) {
    // 已知包名就带上；未知的只写 id —— cordis 的 patch 按 id 命中 bundle 里已有的 entry，
    // 随便编一个 name 反而会让 DSH 启动时找不到插件。
    entry = { id };
    if (DSH_PATCH_ENTRY_NAMES[id]) entry.name = DSH_PATCH_ENTRY_NAMES[id];
    list.push(entry);
  }
  if (!entry.config || typeof entry.config !== 'object') entry.config = {};
  return entry;
}

function writeDshPatchList(list) {
  const lib = loadYaml();
  if (!lib) throw new Error('缺少 YAML 解析器');
  const file = dshPatchPath();
  const raw = readDshPatchRaw();
  try {
    fs.copyFileSync(file, file + '.bak');
  } catch {
    /* 第一次写、文件还不存在时没有备份可做 */
  }
  // 保留文件顶部的注释块，别把用户自己写的说明冲掉
  const head = [];
  for (const line of raw.split('\n')) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) head.push(line);
    else break;
  }
  const body = lib.dump(list, { lineWidth: 120, noRefs: true });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, head.join('\n').replace(/\n+$/, '') + '\n' + body, 'utf8');
  sessionIndexCache = { at: 0, data: null };
}

function readDshBundles() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(dshHomeDir(), 'profiles', 'web', 'package.json'), 'utf8')
    );
    const list = (pkg.dsh && pkg.dsh.profile && pkg.dsh.profile.bundles) || [];
    return list.map((name) => String(name));
  } catch {
    return [];
  }
}

function readDshAccountFlag() {
  const lib = loadYaml();
  if (!lib) return false;
  try {
    const raw = fs.readFileSync(path.join(dshHomeDir(), '.credentials.yaml'), 'utf8');
    const data = lib.load(raw) || {};
    const records = data.records || {};
    return Boolean(records['deepseek-account-platform/default']);
  } catch {
    return false;
  }
}

function readDshConfigState() {
  const list = readDshPatchList();
  const entry = (id) => list.find((item) => item && item.id === id) || null;
  const cfg = (id) => {
    const e = entry(id);
    return (e && e.config) || {};
  };

  const theme = cfg('ui-theme').preference || 'dark';
  const chat = cfg('ui-chat');
  const model = cfg('agent-default-model');
  const registry = cfg('agent-preset-registry');

  let presets = list
    .filter((item) => item && /^preset-/.test(String(item.id || '')))
    .map((item) => String(item.id).replace(/^preset-/, ''));
  // profile 只写覆盖层，preset-* 来自 dsh 自带的 bundle，不在这一份里。
  // 拿不到就退回 DSH 内置的几个，至少不会只剩一个选项。
  if (!presets.length) presets = ['standard', 'ptc', 'minimal', 'cordis'];

  const providers = Object.keys(cfg('llm-pi-ai').providers || {});
  const models = [];
  const providerCfg = (cfg('llm-pi-ai').providers || {})[model.provider || ''];
  for (const m of (providerCfg && providerCfg.models) || []) {
    if (m && m.id) models.push({ id: String(m.id), name: String(m.name || m.id) });
  }

  const shell = cfg('bash-sandbox');
  const loop = cfg('agent-loop');
  const sub = cfg('subagent');
  const web = cfg('web');
  const log = cfg('session-log-deepseek');

  return {
    ok: true,
    path: dshPatchPath(),
    theme,
    transcriptView: chat.transcriptView || 'standard',
    performanceUsage: chat.performanceUsage || 'detailed',
    provider: model.provider || '',
    model: model.model || '',
    models,
    preset: registry.default || 'standard',
    presets,
    providers,
    bundles: readDshBundles(),
    loggedIn: readDshAccountFlag(),
    sections: list.map((item) => String((item && item.id) || '')).filter(Boolean),
    // 官方设置面板里剩下的分区：值是 profile 覆盖层上的插件配置，没写过就是 null（= 用 DSH 默认）
    advanced: {
      shell: {
        timeoutMs: shell.timeoutMs == null ? null : Number(shell.timeoutMs),
        maxOutputBytes: shell.maxOutputBytes == null ? null : Number(shell.maxOutputBytes),
      },
      loop: { maxParallel: loop.maxParallel == null ? null : Number(loop.maxParallel) },
      subagent: {
        maxDepth: sub.maxDepth == null ? null : Number(sub.maxDepth),
        maxActiveSubagents: sub.maxActiveSubagents == null ? null : Number(sub.maxActiveSubagents),
      },
      web: {
        searchProvider: web.searchProvider == null ? null : String(web.searchProvider),
        fetchProvider: web.fetchProvider == null ? null : String(web.fetchProvider),
      },
      sessionLog: { enabled: log.enabled === true },
    },
  };
}

function readSessionIndex() {
  const now = Date.now();
  if (sessionIndexCache.data && now - sessionIndexCache.at < SESSION_INDEX_TTL_MS) {
    return sessionIndexCache.data;
  }
  // 会话仓在 session-store.js：projcache（标题/目录/token 统计）+ workspace.json（工作区/归档）
  const data = sessionStore.listSessions();
  sessionIndexCache = { at: now, data };
  return data;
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
  // 团队任务在跑时，Lead 可能只是"等队友"，composer 并不 busy，
  // 所以忙闲要把两边信号合起来看，否则桌宠会显示「待命中」。
  const run = teamRunEmitter ? teamRunEmitter.state() : null;
  const teamBusy = personaGuard.runActive(run);
  const approvals = approvalCount;
  return {
    state, // work / eat / sleep
    dsh: dshStatus,
    dshMessage,
    // 桌宠那条胶囊只认这两个粗粒度信号：有没有活、有没有卡等人点
    busy: Boolean(dshBusy) || teamBusy,
    approvals,
    team: teamBusy ? { status: String(run.status || ''), label: String(run.label || '') } : null,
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
    // 球正在销毁 / 还没加载完，丢掉这一次就够了 —— 但要留痕，
    // 否则胶囊一直不出现时根本看不出是这里吞掉的。
    console.warn('[Hall] 推送桌宠状态失败：' + err.message);
  }
}

// 快照 3 秒一帧，但忙闲和批准卡张数可能连着变；节流一下，别让桌面 IPC 抖
let lastPetPushAt = 0;
function pushPetStateThrottled() {
  const now = Date.now();
  if (now - lastPetPushAt < 300) return;
  lastPetPushAt = now;
  pushPetState();
}

function pushDshStatus() {
  pushPetState();
  const compat = dshVersion.checkDshVersion(dshVersionCache ? dshVersionCache.version : '');
  send('hall:dsh-status', {
    status: dshStatus,
    message: dshMessage,
    url: config.dshUrl,
    autoStart: config.autoStart,
    starting: dshStarting,
    compat,
  });
}

/**
 * 只查一次 `dsh --version`。
 * 诊断页也会查，但那是用户点进去才查；版本提示要在工作页常驻，
 * 所以启动时顺手查一次，查不到就保持 unknown，不挡任何操作。
 */
let dshVersionProbing = '';
function probeDshVersion(bin) {
  if (!bin) return;
  if (dshVersionCache && dshVersionCache.bin === bin && dshVersionCache.version) return;
  if (dshVersionProbing === bin) return;
  dshVersionProbing = bin;
  diagnostics.readVersion(bin).then((version) => {
    dshVersionCache = { bin, version };
    pushDshStatus();
  }).catch(() => {}).finally(() => {
    if (dshVersionProbing === bin) dshVersionProbing = '';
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

/**
 * 停掉 DSH。
 * 返回一个 Promise：进程真的退出（或 6 秒兜底）后 resolve。
 * 换账号后要「先停干净再起新的」，不能靠固定 500ms —— Windows 上 taskkill
 * 收回整棵进程树要更久，起早了会抢 ~/.dsh 的存储锁。
 */
function stopDshServer() {
  cancelRestart();
  cancelDshIdleStop();

  if (cancelDshStart) {
    try { cancelDshStart(); } catch { /* 已经结束了 */ }
    cancelDshStart = null;
  }
  // 无论有没有子进程，都别再让「启动中」挡住下一次 ensure
  dshStarting = false;

  if (!dshProc) return Promise.resolve();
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

  return new Promise((resolve) => {
    let done = false;
    let guard = null;
    const settle = () => {
      if (done) return;
      done = true;
      clearTimeout(force);
      if (guard) clearTimeout(guard);
      resolve();
    };
    // 兜底：taskkill 都收不掉的进程不该把调用方永久挂住
    guard = setTimeout(settle, 6000);
    if (typeof guard.unref === 'function') guard.unref();
    // 进程退了不等于端口/存储锁立刻可用，尤其 Windows 上 taskkill 收树还要一点时间。
    // 留给下一次 ensureDshServer 200ms，避免新进程起来就撞锁、退出、再重连。
    child.once('exit', () => setTimeout(settle, 200));
  });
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
  // 正在应用新登录态：重启由 stopDshServer().then(ensureDshServer) 负责，
  // 这里再插一脚就会变成「起一个死一个」的循环。
  if (dshRestarting) return;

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

// ---- 隐藏/关窗后延迟停服 ---------------------------------------------------
// 关掉大厅通常是「先看看别的」，马上又切回来。每次都重启 DSH 要等好几秒，
// 所以留十分钟。期间重开直接复用同一个进程和同一个 token。

function cancelDshIdleStop() {
  if (dshIdleTimer) {
    clearTimeout(dshIdleTimer);
    dshIdleTimer = null;
  }
}

function scheduleDshIdleStop(delay = DSH_IDLE_STOP_MS) {
  cancelDshIdleStop();
  if (!dshProc) return;
  dshIdleTimer = setTimeout(() => {
    dshIdleTimer = null;
    if (appQuitting) return;
    // 又回到工作台了：继续用，别停
    if (hallWindow && !hallWindow.isDestroyed() && hallWindow.isVisible()) return;
    // 另开的 DSH 原生窗口还开着：服务停了那边会白屏
    if (nativeWindow && !nativeWindow.isDestroyed()) {
      scheduleDshIdleStop(IDLE_RECHECK_MS);
      return;
    }
    const teamActive = teamRunEmitter && personaGuard.runActive(teamRunEmitter.state());
    // 团队任务 / 正在生成 / 有待批卡：这次先不停，过一会儿再看。
    // 这三件事都可能持续超过 10 分钟，不能只看隐藏时长。
    if (teamActive || dshBusy || approvalCount > 0) {
      scheduleDshIdleStop(IDLE_RECHECK_MS);
      return;
    }
    console.log('[Hall] 工作台隐藏 10 分钟且没有活动，停止 DSH 服务');
    stopDshServer();
    // token 跟着进程一起失效，留着只会让下次加载打到死端口。
    // 同时把状态改成未配置：否则下次 open 只 show 窗口，界面仍挂 ready，
    // 用户看到 ONLINE 但所有请求都打到一个已经退出的进程。
    config.dshUrl = '';
    setDshStatus('unconfigured', 'DSH 已停止；重新打开工作台会自动启动。');
    pushDshStatus();
  }, delay);
  if (typeof dshIdleTimer.unref === 'function') dshIdleTimer.unref();
}

// 本机有没有一个「不是我起的」DSH 在跑。返回一句人能读的描述，没有就返回空串。
// 自己的 dsh 用 detached 起，pgid === child.pid，整组跳过（见 dsh-external.js）。
function findExternalDsh() {
  const found = dshExternal.findExternal({
    ownPgid: dshProc && dshProc.pid ? dshProc.pid : 0,
  });
  if (!found) return '';
  return found.pid ? `DeepSeek Harness（PID ${found.pid}）` : 'DeepSeek Harness';
}

function ensureDshServer() {
  // 用户刚退出账号：不要背着他再把服务拉起来
  if (signedOut) return;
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

  probeDshVersion(bin);

  // 用户自己开着 DSH 桌面端时，两边会抢同一份 ~/.dsh（登录态、会话、workspace.json）。
  // 硬起的结果是：工作台这边起不来，或者起来了把桌面端的存储写乱 ——
  // 用户看到的就是「DSH 开着时工作台不可用」。这里干脆不抢，停在登录页让他先关。
  const other = findExternalDsh();
  if (other) {
    setDshStatus(
      'blocked',
      `检测到 ${other}正在运行。它和工作台共用同一份 ~/.dsh，同时开会互相踩。`
      + '请先完全退出 DSH（菜单或托盘退出，或关掉运行它的终端），再点下面的按钮重新连接。'
    );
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
      dshRestarting = false;
      // 自动拉起的 token 每次都会变，只放内存，不写盘
      config.dshUrl = url;
      // 起来了就说明之前的故障已经过去，退避计数归零
      restartAttempt = 0;
      console.log('[Hall] DSH 已就绪：' + url.replace(/token=[^&]+/, 'token=***'));
      createDshView();
      return;
    }
    dshRestarting = false;
    setDshStatus(status, message);
  };

  const timer = setTimeout(() => {
    finish('error', 'DSH 启动超时（90 秒）');
    stopDshServer();
  }, DSH_START_TIMEOUT_MS);

  // 停服务时把「正在启动」这一次也取消掉：否则 dshStarting 卡在 true，
  // 90 秒后还会再报一次「启动超时」，而新的启动请求一直被挡在门外。
  cancelDshStart = () => {
    if (settled) return;
    settled = true;
    dshStarting = false;
    clearTimeout(timer);
  };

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
// 工作台映射：把 DSH 页面读成一份快照（会话 / 消息 / 忙闲 / 批准）
//
// 页面本身留在后台跑，不挂进窗口；大厅只看快照。
// -----------------------------------------------------------------------------
async function injectMapper() {
  if (!dshView || dshView.webContents.isDestroyed()) return false;
  try {
    await dshView.webContents.executeJavaScript(DSH_MAP_SRC, true);
    return true;
  } catch (err) {
    console.warn('[Hall] 注入映射脚本失败：' + err.message);
    return false;
  }
}

function stopMapLoop() {
  if (mapTimer) clearInterval(mapTimer);
  mapTimer = null;
}

function startMapLoop() {
  stopMapLoop();
  // SPA 刷新会丢掉 __petMap；每 3 秒确认一次，顺便催它推一帧。
  mapTimer = setInterval(async () => {
    if (!dshView || dshView.webContents.isDestroyed()) return;
    try {
      const alive = await dshView.webContents.executeJavaScript(
        'Boolean(window.__petMap && window.__petMap.v)',
        true
      );
      if (!alive) {
        await injectMapper();
      } else {
        await dshView.webContents.executeJavaScript('window.__petMap.flush()', true);
      }
    } catch {
      /* 页面切换中，下一轮再试 */
    }
  }, 3000);
}

// -----------------------------------------------------------------------------
// DSH 视图
// -----------------------------------------------------------------------------
function destroyDshView() {
  stopMapLoop();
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
  dshViewUrl = '';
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
  if (workbenchMode || dshViewHidden || !lastBounds) {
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
  if (!config.dshUrl) {
    destroyDshView();
    setDshStatus('unconfigured');
    return;
  }
  if (!isAllowedUrl(config.dshUrl)) {
    destroyDshView();
    setDshStatus('error', '只支持 http / https 地址');
    return;
  }

  // 同一个地址就复用现有视图。ensureDshServer 在「进程还活着」的分支也会调到这里，
  // 以前每次都 destroy + new，登录后重连时 DSH 画面会被反复重建（看起来像一直在弹）。
  if (dshView && dshViewUrl === config.dshUrl) {
    applyDshVisibility();
    applyDshBounds();
    if (dshStatus !== 'ready') setDshStatus('ready');
    return;
  }

  destroyDshView();
  dshViewUrl = config.dshUrl;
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

  // 和工作台窗口一样：隐藏后还要继续收 DSH 的推送与批准卡
  try {
    dshView.webContents.setBackgroundThrottling(false);
  } catch (err) {
    /* 同上，没有就退化成默认 */
  }

  // 用户反馈 DSH 对话区字号偏小（输入框、消息、设置都挤）。
  // 整页放大 12% 比改它的 CSS 安全：布局按比例走，不会错位。
  try {
    dshView.webContents.setZoomFactor(1.12);
  } catch (err) {
    /* 个别 Electron 版本没有 setZoomFactor，退化成原样 */
  }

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
    injectMapper();
    startMapLoop();
    if (dshViewHidden || workbenchMode) return;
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
  // 桌面上的「工作台 · 工作中」跟着走，不等下一次 state 变化
  pushPetState();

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
    const note = new Notification({ title: 'Desktop Pet', body });
    note.on('click', () => {
      if (!hallWindow || hallWindow.isDestroyed()) return;
      // 走 open()：顺便把桌宠收起来（直接从桌宠切回来的场景）
      open();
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

/**
 * 朝桌宠推一条「工作台事件」。
 *
 * 三种来源：批准卡出现、团队任务进终态、工作台导入了人格/记忆。
 * 桌宠窗口此刻多半是 hide 的（打开大厅时被 pet.hide() 藏了），
 * 这里用 showInactive 把它叫出来 —— 不抢焦点，正在别处打字的人不会掉光标。
 *
 * @param {{kind: string, title?: string, text: string, key?: string, runId?: string, workspace?: string, modelName?: string}} payload
 */
function notifyPet(payload) {
  if (!payload || !payload.text) return;
  const pet = getPetWindow();
  if (!pet || pet.isDestroyed()) return;
  // 工作台开着（且没最小化）时不要再把桌宠叫出来：否则每张批准卡都会
  // showInactive 一次，桌宠窗口直接盖在工作台右侧，用户以为“没藏干净”。
  // 消息照样发，等回到桌面再在聊天流里看到。
  const hallAlive = hallWindow && !hallWindow.isDestroyed();
  const wake = decideWakePet({
    hallVisible: !!(hallAlive && hallWindow.isVisible()),
    hallMinimized: !!(hallAlive && hallWindow.isMinimized()),
    petVisible: pet.isVisible(),
  });
  try {
    if (wake) pet.showInactive();
  } catch (err) {
    /* 部分平台没有 showInactive，忽略：消息照样进聊天流 */
  }
  try {
    pet.webContents.send('pet:hall-event', payload);
  } catch (err) {
    /* 页面还没加载完，这一条丢掉即可，不阻塞任务 */
  }
}

/**
 * 每帧快照里比对批准卡：只有「新出现的 key」才提示一次。
 * DSH 处理掉第一张卡后后面的会前移，所以必须按 approvalKey 而不是下标。
 */
function watchApprovals(state) {
  const list = state && Array.isArray(state.approvals) ? state.approvals : [];
  for (const item of list) {
    const key = item && item.key;
    if (!key || lastApprovalKeys.has(key) || notifiedApprovalKeys.has(key)) continue;
    notifiedApprovalKeys.add(key);
    const snippet = String(item.label || item.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    notifyPet({
      kind: 'approval',
      title: '等你批准',
      text: `工作台在等你点一下批准${snippet ? '：' + snippet : '。'}`,
      key,
    });
  }
  lastApprovalKeys = new Set(list.map((item) => item && item.key).filter(Boolean));
  // 一个会话里批准卡可能很多，别让去重集合无限长
  if (notifiedApprovalKeys.size > 240) notifiedApprovalKeys.clear();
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
    title: 'Desktop Pet · 工作台',
    backgroundColor: '#05070c',
    // Windows 默认会挂一条 File/Edit/View 菜单，工作台用不上，直接收起来
    autoHideMenuBar: true,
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

  // 回桌宠后窗口只是 hide，后台还要继续跑映射 / 探针 / 团队执行器：
  // 隐藏窗口默认会节流渲染进程，3 秒一帧的快照会拖成 1 秒以上甚至暂停。
  try {
    hallWindow.webContents.setBackgroundThrottling(false);
  } catch (err) {
    /* 老版本 Electron 没有这个方法，退化成默认行为 */
  }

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

  // Windows 上偶发渲染进程崩溃（GPU/驱动），窗口会变成白板。
  // 自动重载一次，别让用户对着空白页不知道发生了什么。
  hallWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Hall] 工作台渲染进程退出：' + (details && details.reason));
    if (!details || details.reason === 'clean-exit') return;
    if (hallWindow.isDestroyed() || hallWindow.__crashReloaded) return;
    hallWindow.__crashReloaded = true;
    setTimeout(() => {
      if (!hallWindow.isDestroyed()) hallWindow.reload();
    }, 400);
  });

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
  hallWindow.on('close', (event) => {
    clearTimeout(boundsSaveTimer);
    boundsSaveTimer = null;
    persistHallBounds();
    // 点窗口的 X 也当「回桌宠」处理：任务可能还在跑，不能顺手把 DSH 视图拆了。
    // 真正销毁只发生在退出应用（dispose → destroy，不触发 close）。
    if (!appQuitting) {
      event.preventDefault();
      hide();
    }
  });

  hallWindow.on('show', () => {
    cancelDshIdleStop();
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

/**
 * 工作台接手前把桌宠收起来。
 *
 * 第一次打开走 170ms 交接动画；从桌宠切回来（hallWindow 已存在）也**必须**收，
 * 否则桌宠会一直露在工作台右侧——这是 11-21 实测的回归。
 */
function handOffPet(done) {
  const pet = getPetWindow();
  const finish = () => {
    if (pet && !pet.isDestroyed()) pet.hide();
    if (typeof done === 'function') done();
  };
  if (pet && !pet.isDestroyed() && pet.isVisible()) {
    try {
      pet.webContents.send('pet:depart');
    } catch (err) {
      // 发不出去就退化成硬切
    }
    setTimeout(finish, 170);
  } else {
    finish();
  }
}

function open() {
  cancelDshIdleStop();
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.show();
    hallWindow.focus();
    // 回归修复：以前这里直接 return，桌宠没被收起来，
    // 「工作台 → 桌宠 → 工作台」之后右侧一直露着桌宠窗口。
    handOffPet();
    // 空闲停服后 hide 的窗口还在：这里必须把 DSH 重新拉起来，
    // 否则界面停在 ready、实际没有进程，发消息全失败。
    if (config.autoStart && !dshProc && !dshStarting) {
      ensureDshServer();
    }
    return;
  }
  // 又回来了：DSH 进程原样复用（上面的 cancelDshIdleStop 已经取消停服）。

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

  // 先给球 170ms 缩下去，和窗口淡入叠在一起。
  // 直接 hide() 会让球「凭空消失」，这是割裂感最明显的一处。
  handOffPet(createHallWindow);
}

/**
 * 回桌宠：藏窗口，不销毁。
 *
 * 2026-11-19 之前这里是 hallWindow.close()，会走 closed → destroyDshView()：
 * 映射循环停了、dsh-probe 的 busy 没了、批准卡 DOM 也没了，DSH 服务 10 分钟后
 * 被杀 —— 也就是「回桌面 = 任务停摆」，而且停在哪一步用户完全看不见。
 * 现在改成 hide：视图、探针、映射器、团队执行器全部留在后台继续跑，
 * 批准 / 完成通过 notifyPet 推到桌宠聊天框。
 */
function hide() {
  if (!hallWindow || hallWindow.isDestroyed()) {
    showPet();
    return;
  }
  persistHallBounds();
  hallWindow.hide();
  showPet();
  // 后台还要继续干活：先别立刻停，等 10 分钟空闲检查；期间有团队任务、
  // 正在生成或待批卡，计时器会自己顺延。
  scheduleDshIdleStop();
}

function close() {
  if (hallWindow && !hallWindow.isDestroyed()) {
    hallWindow.close();
  }
}

function toggle() {
  if (hallWindow && !hallWindow.isDestroyed() && hallWindow.isVisible()) {
    hide();
  } else {
    open();
  }
}

// -----------------------------------------------------------------------------
// IPC
// -----------------------------------------------------------------------------
function isHallSender(event) {
  return Boolean(
    hallWindow && !hallWindow.isDestroyed() && event && event.sender === hallWindow.webContents
  );
}

function rejectUntrusted() {
  return { ok: false, message: '不可信的调用来源' };
}

function registerIpc() {
  if (ipcReady) return;
  ipcReady = true;

  // DSH 页面每 3 秒推一帧快照；缓存一份给团队执行器看忙闲用。
  let lastMapState = null;

  // 页面里的 __petMap.cmd 是唯一写入口（点菜单、发消息、停生成都走它）。
  // hall:map-cmd 和团队执行器共用这个函数，免得两处各写一份 executeJavaScript。
  async function runMapCmd(name, arg) {
    if (!dshView || dshView.webContents.isDestroyed()) {
      return { ok: false, message: 'DSH 还没连上' };
    }
    const payload = arg && typeof arg === 'object'
      ? JSON.stringify(arg)
      : JSON.stringify(String(arg == null ? '' : arg));
    const code = `window.__petMap ? window.__petMap.cmd(${JSON.stringify(
      String(name || '')
    )}, ${payload}) : false`;
    try {
      const done = await dshView.webContents.executeJavaScript(code, true);
      if (done && typeof done === 'object') return { ...done, ok: Boolean(done.ok) };
      return { ok: Boolean(done) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  /**
   * 停手：先停主会话，再打断这一轮派出去的队友。
   *
   * 「停主会话」只是让 Lead 不再往下走；已经派出去的 Coder/Tester 是独立的
   * activation，会自顾自跑完 —— 用户看到的「点了取消它还在动」就是这个。
   * DSH 把打断能力开在 Remote 面上（subagents/interruptByUser），走同源 /api，
   * 跟 DSH 自己的界面同一条通道，所以这里能真停。
   */
  async function stopEverything() {
    const activeId = lastMapState && lastMapState.active && lastMapState.active.id;
    let stoppedNow = false;
    let seen = 0;
    let accepted = 0;
    // 一轮不够：Lead 被打断后会被「任务还没做完」叫醒，转头又把队友拎起来。
    // 所以先停 Lead → 打断队友 → 再停一次 Lead，最多三轮。
    for (let round = 0; round < 3; round += 1) {
      const stop = await runMapCmd('stop').catch(() => null);
      if (stop && stop.ok) stoppedNow = true;
      let kids = [];
      try {
        kids = activeId ? sessionStore.readLiveChildren(activeId) : [];
      } catch {
        kids = [];
      }
      if (!kids.length) break;
      seen = Math.max(seen, kids.length);
      const res = await runMapCmd('interruptChildren', kids.map((c) => c.childId)).catch(() => null);
      accepted = (res && res.accepted) || 0;
      await new Promise((r) => setTimeout(r, 1000));
    }
    return { ok: true, stoppedNow, children: seen, accepted, failed: Math.max(0, seen - accepted) };
  }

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

  // ---------------------------------------------------------------- 团队职责绑定
  ipcMain.handle('hall:team-get', () => {
    const userData = appRef.getPath('userData');
    return {
      ok: true,
      bindings: teamBindings.readBindings(userData),
      characters: teamBindings.listCharacters(),
    };
  });

  ipcMain.handle('hall:team-set', (_event, payload) => {
    try {
      const userData = appRef.getPath('userData');
      const next = payload && payload.bindings ? payload.bindings : payload;
      return { ok: true, bindings: teamBindings.writeBindings(userData, next) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:team-check', (_event, payload) => {
    const arg = payload && typeof payload === 'object' ? payload : {};
    try {
      // 前端只在拿到当前会话目录时才传；拿不到就用最近一条会话的目录，
      // 免得「工作区可写」这一项无声消失。
      let ws = String(arg.workspace || '');
      if (!ws) {
        const idx = readSessionIndex();
        const first = (idx && idx.sessions && idx.sessions[0]) || null;
        ws = first && first.cwd ? first.cwd : '';
      }
      // 会话自己还有一份子智能体授权表，跟 profile 里的全局白名单不是一回事：
      // 全局白名单决定「能勾哪些」，会话授权决定「这个会话实际能用哪些」。
      const sessionId = String(arg.sessionId || (lastMapState && lastMapState.active && lastMapState.active.id) || '');
      let sessionRoutes = null;
      if (sessionId) {
        const got = sessionStore.readSessionPolicy(sessionId);
        if (got && got.ok) sessionRoutes = got.routes;
      }
      return teamBindings.checkTeam({
        home: os.homedir(),
        userData: appRef.getPath('userData'),
        bindings: arg.bindings,
        workspace: ws,
        sessionRoutes,
      });
    } catch (err) {
      return { ok: false, mode: 'solo', items: [], routes: [], message: err.message };
    }
  });

  // ---------------------------------------------------------------- 团队任务执行
  //
  // 执行本身在 DSH 里：Lead 拿到任务单后自己拆、自己派 Coder/Tester。
  // 这里只负责把任务单塞进去、盯忙闲、记账。
  function pushTeamRun(run) {
    if (hallWindow && !hallWindow.isDestroyed()) {
      hallWindow.webContents.send('hall:team-run', run);
    }
    // 团队从「排队/等批准/跑」一变，桌宠胶囊的忙闲也要立刻跟上
    pushPetState();
    // 终态推到桌宠：工作台可能已经被收回后台，用户在桌面上等结果
    if (!run || !run.id) return;
    const status = String(run.status || '');
    if (String(run.mode || '') === 'team') {
      const terminal = status === 'done' || status === 'failed' || status === 'cancelled';
      if (typeof setBiliTeamMode === 'function') setBiliTeamMode(!terminal);
    }
    if (status !== 'done' && status !== 'failed' && status !== 'cancelled') return;
    const sig = `${run.id}:${status}`;
    if (notifiedTeamTerminal === sig) return;
    notifiedTeamTerminal = sig;
    const label = String(run.label || '团队');
    const verb = { done: '做完了', failed: '没做成', cancelled: '已取消' }[status] || status;
    const extra = status !== 'done' && run.message ? `（${run.message}）` : '';
    notifyPet({
      kind: `team-${status}`,
      title: label,
      text: `工作台 · ${label} ${verb}${extra}`,
      runId: run.id,
    });
  }

  function teamRunnerInstance() {
    if (teamRunEmitter) return teamRunEmitter;
    teamRunEmitter = teamRunner.createRunner({
      mapCmd: runMapCmd,
      // 用 dshBusy，不用 lastMapState.busy：
      // 后者是 3 秒一帧的快照、且字段会滞后，实测把「正在跑」看成「没开始跑」。
      // dshBusy 来自 dsh-probe.js 盯「停止生成」按钮，250ms 防抖，桌宠动画一直用它。
      readBusy: () => dshBusy,
      preflight: async ({ mode, workspace, bindings }) => {
        // 团队模式是会话级开关，切了会话就没了 —— 每次开跑前重新确认一次。
        if (String(mode || '') === 'team') {
          const on = await runMapCmd('teamState');
          if (!on || !on.known) {
            return {
              ok: false,
              items: [{ key: 'dsh-team', label: 'DSH 团队开关', ok: false, hint: on && on.message ? on.message : '读不到团队开关' }],
            };
          }
          if (!on.on) {
            const turned = await runMapCmd('teamToggle', 'on');
            if (!turned || !turned.ok) {
              return {
                ok: false,
                items: [{ key: 'dsh-team', label: 'DSH 团队开关', ok: false, hint: '自动打开失败，去模型菜单里手动开' }],
              };
            }
          }
        }
        const sid = lastMapState && lastMapState.active && lastMapState.active.id;
        let sessionRoutes = null;
        if (sid) {
          const got = sessionStore.readSessionPolicy(sid);
          if (got && got.ok) sessionRoutes = got.routes;
        }
        return teamBindings.checkTeam({
          home: os.homedir(),
          userData: appRef.getPath('userData'),
          bindings,
          workspace,
          sessionRoutes,
        });
      },
      onState: pushTeamRun,
      readSummary: () => {
        const msgs = (lastMapState && lastMapState.messages) || [];
        for (let i = msgs.length - 1; i >= 0; i -= 1) {
          const m = msgs[i];
          if (m && m.role === 'assistant' && String(m.text || '').trim()) return m.text;
        }
        return '';
      },
      record: (line) => {
        try {
          const file = path.join(appRef.getPath('userData'), 'team-runs.jsonl');
          fs.appendFileSync(file, `${JSON.stringify(line)}\n`);
        } catch {
          /* 记账失败不影响任务 */
        }
      },
    });
    return teamRunEmitter;
  }

  ipcMain.handle('hall:team-run', async (event, payload) => {
    if (!isHallSender(event)) return rejectUntrusted();
    if (!hallWindow || hallWindow.isDestroyed() || event.sender !== hallWindow.webContents) {
      return { ok: false, message: '窗口已关闭' };
    }
    const arg = payload && typeof payload === 'object' ? payload : {};
    const task = String(arg.task || '');
    let mode = String(arg.mode || 'solo') === 'team' ? 'team' : 'solo';
    let bindings = arg.bindings;
    if (!bindings) bindings = teamBindings.readBindings(appRef.getPath('userData'));
    if (!bindings || !bindings.bindings) {
      return { ok: false, message: '职责绑定读不出来' };
    }
    let workspace = String(arg.workspace || '');
    if (!workspace) {
      const idx = readSessionIndex();
      const first = (idx && idx.sessions && idx.sessions[0]) || null;
      workspace = first && first.cwd ? first.cwd : '';
    }
    const active = lastMapState && lastMapState.active ? lastMapState.active : null;
    if (!active) return { ok: false, message: '先在左边选一个会话' };

    const brief = teamBrief.buildBrief({
      mode,
      task,
      workspace,
      bindings: bindings.bindings,
    });
    const label = mode === 'team' ? 'Lead · ' + (bindings.bindings.lead || {}).character : '单人';
    // 不要把整个 run 的 Promise 返回给渲染层：预检 + 派发 + 等队友最长 30 分钟，
    // 以前 takeSend 会一直 await，输入框已清、正文被吞，再按 Enter 也没反应。
    // 现在立刻返回 queued 状态，后续状态全部走 pushTeamRun 事件。
    const runner = teamRunnerInstance();
    const before = runner.state();
    if (before && !['done', 'failed', 'cancelled'].includes(before.status)) {
      return { ok: false, message: '上一轮还在跑，等它结束或先点停止。' };
    }
    const pending = runner.run({
      task,
      mode,
      workspace,
      bindings: bindings.bindings,
      brief,
      label,
    });
    if (pending && typeof pending.catch === 'function') {
      pending.catch((err) => {
        console.warn('[Hall] 团队任务异常结束：' + (err && err.message ? err.message : err));
      });
    }
    return { ok: true, run: runner.state() };
  });

  ipcMain.handle('hall:team-cancel', async (event) => {
    if (!isHallSender(event)) return rejectUntrusted();
    const r = teamRunnerInstance().cancel('已取消');
    // 停主会话不会连带停队友：子 Agent 各自是独立的 activation，
    // 得单独从 Remote 面打断。这里两件事一起做，用户点一次就够。
    const stopped = await stopEverything();
    return { ...r, ...stopped };
  });
  ipcMain.handle('hall:stop-all', (event) => {
    if (!isHallSender(event)) return rejectUntrusted();
    return stopEverything();
  });
  ipcMain.handle('hall:team-run-state', () => {
    const st = teamRunnerInstance().state();
    return { ok: true, run: st };
  });
  ipcMain.handle('hall:open-bili-panel', (event) => {
    if (!isHallSender(event)) return rejectUntrusted();
    openBiliPanel();
    return { ok: true };
  });
  ipcMain.handle('hall:bili-state', () => {
    const state = getBiliBridgeState ? getBiliBridgeState() : getBridgeState();
    return { ok: true, state };
  });
  ipcMain.handle('hall:team-preview', (_event, payload) => {
    const arg = payload && typeof payload === 'object' ? payload : {};
    const mode = String(arg.mode || 'solo') === 'team' ? 'team' : 'solo';
    let bindings = arg.bindings;
    if (!bindings) bindings = teamBindings.readBindings(appRef.getPath('userData'));
    let workspace = String(arg.workspace || '');
    if (!workspace) {
      const idx = readSessionIndex();
      const first = (idx && idx.sessions && idx.sessions[0]) || null;
      workspace = first && first.cwd ? first.cwd : '';
    }
    return {
      ok: true,
      brief: teamBrief.buildBrief({
        mode,
        task: String(arg.task || ''),
        workspace,
        bindings: (bindings && bindings.bindings) || {},
      }),
      target: lastMapState && lastMapState.active ? lastMapState.active : null,
    };
  });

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

  ipcMain.handle('hall:hooks-save', (event, payload) => {
    if (!isHallSender(event)) return rejectUntrusted();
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
    version: appRef.getVersion(),
  }));

  /** 打开后端的官网下载页；失败时退回剪贴板，避免按钮静默失效 */
  /**
   * 添加工作区：弹一次文件夹选择器，选完直接登记进 DSH 的 workspace.json。
   * 选择和写入放在同一个调用里，渲染层不用先拿路径再发第二次。
   */
  ipcMain.handle('hall:pick-workspace', async () => {
    const win = hallWindow && !hallWindow.isDestroyed() ? hallWindow : undefined;
    let picked = null;
    try {
      picked = await dialog.showOpenDialog(win, {
        title: '选择要添加的工作区文件夹',
        buttonLabel: '添加为工作区',
        properties: ['openDirectory', 'createDirectory'],
      });
    } catch (err) {
      return { ok: false, message: '打不开文件夹选择器：' + (err && err.message) };
    }
    if (!picked || picked.canceled || !picked.filePaths || !picked.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const out = workspaces.add(dshWorkspaceFile(), picked.filePaths[0]);
    if (out && out.ok) {
      // 索引带缓存（SESSION_INDEX_TTL_MS），清掉才能立刻看到新分组
      sessionIndexCache = { at: 0, data: null };
      out.restartHint = 'DSH 侧栏需要重启后才会显示这个工作区，工作台列表已刷新。';
    }
    return out;
  });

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
    signedOut = false;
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

  ipcMain.handle('hall:save-api-key', (event, key) => {
    if (!isHallSender(event)) return rejectUntrusted();
    try {
      const result = credentials.writeApiKey(credentialsPath(), key);
      // 用户主动填了 Key：解除「已退出」状态，允许重新拉起服务
      signedOut = false;
      // 自建服务缓存了旧凭证，需要重启才会读到新 key
      if (config.autoStart) {
        config.dshUrl = '';
        dshRestarting = true;
        pushDshStatus();
        stopDshServer()
          .then(() => ensureDshServer())
          .catch(() => {})
          .finally(() => {
            // 兜底：30 秒还没就绪就放开标志，让正常重连逻辑接手
            const t = setTimeout(() => { dshRestarting = false; }, 30000);
            if (typeof t.unref === 'function') t.unref();
          });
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
      signedOut = false;

      if (config.autoStart) {
        // 换账号后必须让旧进程真正退干净再起新的：
        // 固定 500ms 在 Windows 上不够 —— taskkill 还在收进程树时就起新服务，
        // 会抢 ~/.dsh 的存储锁，表现就是「登录显示成功，但 DSH 一直连不上」。
        config.dshUrl = '';
        pushDshStatus();
        stopDshServer().then(() => ensureDshServer());
      }

      const hasApiKey = credentials.hasApiKey(credentials.readText(file));
      pushLoginStatus({ phase: 'saved', needsRestart: !config.autoStart, hasApiKey });
      return { ok: true, backupPath: saved.backupPath, needsRestart: !config.autoStart, hasApiKey };
    } catch (err) {
      const message = dshLogin.explainLoginError(err && err.message ? err.message : '登录失败');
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

  // 工作台里的退出入口：Windows 没有 Mac 托盘，用户找不到应用级退出。
  ipcMain.handle('hall:quit-app', (event) => {
    if (!isHallSender(event)) return rejectUntrusted();
    setTimeout(() => {
      try {
        appRef.quit();
      } catch {
        /* 已经退出 */
      }
    }, 60);
    return { ok: true };
  });

  // 退出 DeepSeek 账号：删 grant、停服务、销毁视图，回到登录界面。
  // API Key 不动；device id 也留着，下次登录还是同一台设备。
  ipcMain.handle('hall:sign-out', () => {
    try {
      const file = credentialsPath();
      const result = credentials.removeAccountGrant(file);

      signedOut = true;
      cancelRestart();
      cancelDshIdleStop();
      stopDshServer();
      destroyDshView();
      config.dshUrl = '';
      restartAttempt = 0;
      dshStarting = false;
      dshBusy = false;
      lastLoadError = '';
      setDshStatus('unconfigured');

      return {
        ok: true,
        removed: result.removed,
        hasApiKey: credentials.hasApiKey(credentials.readText(file)),
      };
    } catch (err) {
      return { ok: false, message: err && err.message ? err.message : '退出失败' };
    }
  });

  ipcMain.handle('hall:set-dsh-url', (_event, url) => {    const next = String(url || '').trim();
    if (next && !isAllowedUrl(next)) {
      return { ok: false, message: '只支持 http / https 地址' };
    }
    config.manualDshUrl = next;
    config.dshUrl = next;
    signedOut = false;
    saveConfig();
    // 手动指定地址时不再保留自建服务
    if (next && dshProc) stopDshServer();
    createDshView();
    return { ok: true, dshUrl: config.dshUrl };
  });

  ipcMain.handle('hall:set-auto-start', (_event, enabled) => {
    config.autoStart = Boolean(enabled);
    if (config.autoStart) signedOut = false;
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
    signedOut = false;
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
      if (!dshVersionCache || dshVersionCache.bin !== bin || !dshVersionCache.version) {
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
        dshCompat: dshVersion.checkDshVersion(dshVersionCache.version),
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

  ipcMain.handle('hall:set-dsh-bin', (event, raw) => {
    if (!isHallSender(event)) return rejectUntrusted();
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
        // 换了可执行文件位置：等旧进程退干净再按新路径起，
        // 否则 Windows 上新旧两棵树会抢同一个 ~/.dsh。
        config.dshUrl = '';
        pushDshStatus();
        stopDshServer().then(() => ensureDshServer());
      }
    return { ok: true, dshBin: value, resolved: located.bin, source: located.source };
  });

  ipcMain.handle('hall:restart-dsh', () => {
    restartAttempt = 0;
    cancelRestart();
    // 重启服务 = 重新找一遍，装完 dsh 的用户不用重开桌宠
    clearDshBinCache();
    dshVersionCache = null;
    config.dshUrl = '';
    pushDshStatus();

    // 手动重启也等旧进程退干净：Windows 上固定 200ms 会撞上新旧两棵进程树
    const stopped = stopDshServer();
    if (config.autoStart) {
      stopped.then(() => ensureDshServer());
    } else if (config.manualDshUrl) {
      stopped.then(() => {
        config.dshUrl = config.manualDshUrl;
        createDshView();
      });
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

  ipcMain.on('hall:close', () => hide());

  // ---- 工作台映射 ----

  ipcMain.on('hall:view-mode', (_event, mode) => {
    workbenchMode = String(mode || '') !== 'native';
    applyDshBounds();
    if (!workbenchMode) requestDshBounds();
    if (hallWindow && !hallWindow.isDestroyed()) {
      hallWindow.webContents.send('hall:view-mode', workbenchMode ? 'workbench' : 'native');
    }
  });

  // 在独立 DSH 窗口里点开某个面板。DSH 的按钮只认 React 闭包，DOM click 有时不触发。
  // 授权引导那几个按钮只认原生 click（React 闭包那条路在这里点不动），
  // 插件的 tab 两种都行，所以统一走原生 click。
  const DSH_CLICK_JS = `(sel) => {
    const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!el) return false;
    el.click();
    return true;
  }`;

  // 每个新窗口都要自己走一遍 DSH 的 6 步授权引导（状态不在 cookie 里，按 webContents 算）。
  // 引导层盖在界面上，不点掉的话「插件」按钮点得到、界面却看不见。
  // 靠「页面上还有没有引导文案」判断走没走完。光看「找不到按钮」会误判：
  // 页面刚加载、React 还没渲染时也找不到按钮，一上来就会以为已经过了引导。
  const GRANT_TICK_JS = `(() => {
    const click = ${DSH_CLICK_JS};
    const txt = document.body ? document.body.innerText : '';
    const onb = /ACCESS PERMISSION REQUIRED|需要访问许可|\[\s*\d+\s*\/\s*0?6\s*\]/.test(txt);
    if (!onb) return 'clear';
    const btns = Array.from(document.querySelectorAll('button,[role="button"]'));
    const grant = btns.find((x) =>
      /GRANT ACCESS|授予访问权限|CONFIRM IDENTITY|确认身份|CONTINUE|继续/i.test((x.textContent || '').trim())
    );
    if (grant) {
      if (grant.disabled) return 'wait';
      grant.click();
      return 'grant';
    }
    const skip = btns.find((x) => /^SKIP$/i.test((x.textContent || '').trim()));
    if (skip) { skip.click(); return 'skip'; }
    return 'wait';
  })()`;

  const sleepMs = (ms) => new Promise((res) => setTimeout(res, ms));

  async function clearOnboarding(win, tries = 30) {
    if (!win || win.isDestroyed()) return false;
    let streak = 0;
    for (let i = 0; i < tries; i += 1) {
      let r = null;
      try {
        r = await win.webContents.executeJavaScript(GRANT_TICK_JS, true);
      } catch (err) {
        r = null; // 导航中执行会抛错，等下一轮
      }
      if (r === 'clear') {
        streak += 1;
        if (streak >= 2) return true;
      } else {
        streak = 0;
      }
      await sleepMs(400);
    }
    return false;
  }

  const PLUGIN_TICK_JS = `(() => {
    const click = ${DSH_CLICK_JS};
    const tab = Array.from(document.querySelectorAll('button,[role="tab"]'))
      .find((x) => (x.textContent || '').trim() === '插件市场');
    if (tab && tab.getAttribute('aria-selected') === 'true') return 'market';
    const plug = document.querySelector('[aria-label="插件"]');
    if (!plug) return 'wait';
    if (!window.__petPlugged) {
      click(plug);
      window.__petPlugged = true;
      return 'opened';
    }
    if (tab) {
      click(tab);
      return 'switch';
    }
    return 'wait';
  })()`;

  async function revealPlugins(win) {
    if (!win || win.isDestroyed()) return false;
    await clearOnboarding(win);
    for (let i = 0; i < 16; i += 1) {
      let r = null;
      try {
        r = await win.webContents.executeJavaScript(PLUGIN_TICK_JS, true);
      } catch (err) {
        return false;
      }
      if (r === 'market') return true;
      await sleepMs(500);
    }
    return false;
  }

  ipcMain.handle('hall:open-native', async (event, target) => {
    if (!config.dshUrl) return { ok: false, message: '还没连上 DSH' };
    const want = String(target || '').trim();
    if (nativeWindow && !nativeWindow.isDestroyed()) {
      nativeWindow.focus();
      if (want === 'plugins') await revealPlugins(nativeWindow);
      return { ok: true };
    }
    let origin = null;
    try {
      origin = new URL(config.dshUrl).origin;
    } catch {
      origin = null;
    }
    nativeWindow = new BrowserWindow({
      width: 1180,
      height: 820,
      title: 'DSH',
      backgroundColor: '#0b111b',
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });
    lockNavigation(nativeWindow.webContents, origin);
    const win = nativeWindow;
    nativeWindow.loadURL(config.dshUrl).catch(() => {});
    win.webContents.on('did-finish-load', () => {
      if (want === 'plugins') revealPlugins(win);
      else clearOnboarding(win);
    });
    nativeWindow.on('closed', () => {
      nativeWindow = null;
    });
    return { ok: true };
  });

  ipcMain.handle('hall:map-cmd', async (event, name, arg) => {
    if (!hallWindow || hallWindow.isDestroyed() || event.sender !== hallWindow.webContents) {
      return { ok: false, message: '窗口已关闭' };
    }
    // 模型目录这类命令要带回数据（groups / current），别压成布尔值
    return runMapCmd(name, arg);
  });

  // ---- DSH 内置设置 / 插件 ----

  function dshProfileDir() {
    return path.join(os.homedir(), '.dsh', 'profiles', 'web');
  }

  function readDshPluginState() {
    const dir = dshProfileDir();
    const pkgPath = path.join(dir, 'package.json');
    let pkg = null;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    } catch (err) {
      return { ok: false, message: '读不到 ' + pkgPath };
    }
    const deps = Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {});
    const bundles = (((pkg.dsh || {}).profile || {}).bundles || []).slice();
    const items = Object.keys(deps).sort().map((name) => ({ name, version: deps[name] }));
    return { ok: true, dir, items, bundles, busy: Boolean(pluginJob) };
  }

  let pluginJob = null;

  function runDshPlugin(args) {
    return new Promise((resolve) => {
      if (pluginJob) {
        resolve({ ok: false, message: '上一个插件操作还没结束' });
        return;
      }
      const bin = resolveDshBinary() || 'dsh';
      let child = null;
      try {
        child = spawn(bin, ['plugin', '--profile', 'web'].concat(args), {
          cwd: os.homedir(),
          env: Object.assign({}, process.env, { CI: '1' }),
        });
      } catch (err) {
        resolve({ ok: false, message: err.message });
        return;
      }
      pluginJob = child;
      pluginChild = child;
      let out = '';
      let settled = false;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        pluginJob = null;
        if (pluginChild === child) pluginChild = null;
        resolve(res);
      };
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          /* 已经退出 */
        }
        finish({ ok: false, message: '超时：pnpm 三分钟没结束' });
      }, 180000);
      child.stdout.on('data', (d) => {
        out += d.toString();
      });
      child.stderr.on('data', (d) => {
        out += d.toString();
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        finish({ ok: false, message: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const tail = out.trim().split('\n').slice(-3).join(' · ').slice(0, 240);
        finish({
          ok: code === 0,
          code,
          message: (code === 0 ? '完成' : '失败') + (tail ? ' · ' + tail : ''),
        });
      });
    });
  }

  function validPackageName(name) {
    return /^(@[a-z0-9][a-z0-9-._]*\/)?[a-z0-9][a-z0-9-._]*$/i.test(name);
  }

  ipcMain.handle('hall:plugins', () => readDshPluginState());

  ipcMain.handle('hall:plugin-install', (event, name) => {
    if (!isHallSender(event)) return rejectUntrusted();
    const n = String(name || '').trim();
    if (!validPackageName(n)) return { ok: false, message: '包名不合法' };
    return runDshPlugin(['add', n]);
  });

  ipcMain.handle('hall:plugin-remove', (_event, name) => {
    const n = String(name || '').trim();
    if (!validPackageName(n)) return { ok: false, message: '包名不合法' };
    return runDshPlugin(['remove', n]);
  });

  // ---- DSH profile 配置（官方设置的真实来源）------------------------------
  ipcMain.handle('hall:dsh-config', () => {
    try {
      return readDshConfigState();
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:dsh-config-set', (event, patch) => {
    if (!isHallSender(event)) return rejectUntrusted();
    try {
      const list = readDshPatchList();
      const key = String((patch && patch.key) || '');
      const value = patch && patch.value;
      if (key === 'field') {
        const entry = String((value && value.entry) || '').trim();
        const field = String((value && value.field) || '').trim();
        if (!entry || !field) return { ok: false, message: '缺少 entry 或 field' };
        ensurePatchEntry(list, entry).config[field] = value.value;
        writeDshPatchList(list);
        return { ok: true, restart: true };
      }
      if (key === 'theme') {
        if (!['dark', 'light'].includes(value)) return { ok: false, message: '主题只有 dark / light' };
        ensurePatchEntry(list, 'ui-theme').config.preference = value;
      } else if (key === 'model') {
        const provider = String((value && value.provider) || '').trim();
        const model = String((value && value.model) || '').trim();
        if (!provider || !model) return { ok: false, message: '模型需要 provider 和 model' };
        const entry = ensurePatchEntry(list, 'agent-default-model');
        entry.config.provider = provider;
        entry.config.model = model;
      } else if (key === 'preset') {
        const preset = String(value || '').trim();
        if (!preset) return { ok: false, message: '预设不能为空' };
        ensurePatchEntry(list, 'agent-preset-registry').config.default = preset;
      } else {
        return { ok: false, message: '不认识的设置项：' + key };
      }
      writeDshPatchList(list);
      return { ok: true, restart: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:session-index', () => {
    try {
      return readSessionIndex();
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 手动同步：清掉 TTL 与日志缓存，重新读 DSH 的注册表（归档状态也跟着刷新）
  // 回滚：把 cordis.patch.yml.bak 还原（写错时的逃生门）
  ipcMain.handle('hall:dsh-config-restore', (event) => {
    if (!isHallSender(event)) return rejectUntrusted();
    try {
      const file = dshPatchPath();
      if (!fs.existsSync(file + '.bak')) return { ok: false, message: '没有备份可还原' };
      fs.copyFileSync(file + '.bak', file);
      return { ok: true, message: '已还原到上一次写入前的版本' };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:session-sync', () => {
    try {
      sessionStore.clearCache();
      sessionIndexCache = { at: 0, data: null };
      return readSessionIndex();
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // 单个会话的完整对话（解压 DSH 日志，拿到原始 markdown）
  ipcMain.handle('hall:session-detail', async (_event, id) => {
    try {
      return await sessionStore.readDetail(String(id || ''));
    } catch (err) {
      return { ok: false, error: 'session-detail-failed', detail: err.message };
    }
  });

  ipcMain.handle('hall:session-archive', (_event, payload) => {
    try {
      const id = String((payload && payload.id) || '');
      if (!id) return { ok: false, message: '缺少会话 id' };
      const res = sessionStore.archiveSession(id, Boolean(payload && payload.archived));
      sessionIndexCache = { at: 0, data: null };
      return res;
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:session-delete', (_event, id) => {
    try {
      const res = sessionStore.removeSession(String(id || ''));
      sessionIndexCache = { at: 0, data: null };
      return res;
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:dsh-settings', async () => {
    if (!dshView || dshView.webContents.isDestroyed()) {
      return { ok: false, message: 'DSH 还没连上' };
    }
    try {
      const data = await dshView.webContents.executeJavaScript(
        'window.__petMap && window.__petMap.readSettings ? window.__petMap.readSettings() : null',
        true
      );
      if (!data) return { ok: false, message: '映射器还没注入，等 DSH 页面加载完再试' };
      const sections = (data.items || []).map((it) => ({
        id: it.label,
        label: it.label,
        // toggle === '启用' 表示当前是停用状态
        summary: it.toggle ? (it.toggle === '停用' ? '已启用' : '已停用') : (it.openable ? '可直接配置' : ''),
        openable: Boolean(it.openable),
      }));
      return { ok: true, page: data.page || '', sections };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.on('hall:dsh-map', (event, state) => {
    if (!dshView || dshView.webContents.isDestroyed()) return;
    if (event.sender !== dshView.webContents) return;
    if (!hallWindow || hallWindow.isDestroyed()) return;
    if (!workbenchMode) return;
    lastMapState = state;
    approvalCount = Array.isArray(state.approvals) ? state.approvals.length : 0;
    hallWindow.webContents.send('hall:map-state', state);
    // 桌宠侧只关心「有没有新批准卡」，这里顺手比对一次
    try {
      watchApprovals(state);
    } catch (err) {
      console.warn('[Hall] 批准卡比对失败：' + err.message);
    }
    // 批准卡张数会变（0 → 1 → 0），胶囊要跟着从「工作中」切到「申请权限」
    pushPetStateThrottled();
    // 情感同步开着时，工作台里的用户消息也计入好感度（D79）
    try {
      scoreAffectionFromMap(state);
    } catch (err) {
      /* 打分失败不影响映射 */
    }
  });

  ipcMain.on('hall:set-dsh-visible', (_event, visible) => {
    dshViewHidden = !visible;
    applyDshBounds();
    // 遮罩是浮层，收起它通常不改变 slot 的几何，ResizeObserver 不会触发。
    // 首次引导面板盖着时创建的视图若没量到矩形，这一步不主动要就一直是空的。
    if (!dshViewHidden) requestDshBounds();
  });

  // ---- 人格系统（第一阶段：注入 + 开关）----

  /**
   * 人格改动前的统一闸门（D75）。
   *
   * 团队模式开着 / 团队任务在跑时，人格写进 AGENTS.md 会直接盖住任务单里的
   * 职责口径；迁移和清空还会在任务中途换掉 Lead 手上的指令。两种都拒。
   * 团队开关读的是 DSH 页面的 DOM，读不到时按「没开」放行，别把普通用户挡在外面。
   */
  async function personaBlocked(wsDir) {
    let teamMode = false;
    try {
      if (dshView && !dshView.webContents.isDestroyed()) {
        const on = await runMapCmd('teamState');
        teamMode = Boolean(on && on.known && on.on);
      }
    } catch (err) {
      /* 读不到就当没开 */
    }
    const run = teamRunEmitter ? teamRunEmitter.state() : null;
    const res = personaGuard.check({ teamMode, run, workspace: wsDir });
    return { ...res, teamMode, runStatus: run ? String(run.status || '') : '' };
  }

  // 给设置页用：决定「导入 / 迁移」按钮要不要变灰
  ipcMain.handle('hall:persona-guard', async () => {
    const gate = await personaBlocked(resolveWorkspaceDir());
    return {
      ok: true,
      allowed: gate.ok,
      code: gate.code,
      message: gate.message,
      teamMode: gate.teamMode,
      runStatus: gate.runStatus,
    };
  });

  ipcMain.handle('hall:persona-status', () => {
    try {
      return { ok: true, ...persona.status(resolveWorkspaceDir()) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-apply', async (event, payload) => {
    if (!isHallSender(event)) return rejectUntrusted();
    try {
      const { level, scope } = payload || {};
      const wsDir = resolveWorkspaceDir();
      const gate = await personaBlocked(wsDir);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };
      const res = persona.apply(wsDir, { level, scope });
      // 人格换文件时，记忆块跟着搬
      memory.relocate(wsDir);
      return { ...res, memory: memory.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-disable', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const gate = await personaBlocked(wsDir);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };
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

  ipcMain.handle('hall:persona-save', (event, payload) => {
    if (!isHallSender(event)) return rejectUntrusted();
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

  // ---- 从桌宠模型导入人格（2026-11-17：快照，不是持续同步）----
  //
  // 口径（用户确认）：工作台选一个模型，把该模型当前的人格文本写进工作区
  // 托管块；之后两边各自独立，桌宠侧再改不影响工作台。
  function petModelStore() {
    return createModelStore({ userDataDir: appRef.getPath('userData') });
  }

  ipcMain.handle('hall:persona-model-options', () => {
    try {
      const store = petModelStore();
      const activeId = store.getActiveRaw() ? store.getActiveRaw().id : '';
      const models = store.list().map((m) => ({
        id: m.id,
        name: m.name,
        providerLabel: m.providerLabel,
        // 只传布尔值：下拉只需要知道能不能选，没必要把 8000 字人格搬到界面层
        hasPersona: Boolean(String(m.personaResolved || m.persona || '').trim()),
        active: m.id === activeId,
      }));
      return { ok: true, models };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:persona-import-model', async (_event, payload) => {
    try {
      const modelId = String((payload && payload.modelId) || '');

      const wsDir = resolveWorkspaceDir();
      if (!wsDir || !fs.existsSync(wsDir)) return { ok: false, message: '工作区目录不存在' };

      // 团队模式 / 团队任务在跑时先拒（D75）：
      // 放在「模型有没有人格」之前，否则团队模式下会先报一个不相干的错误
      const gate = await personaBlocked(wsDir);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };

      const store = petModelStore();
      const model = store.get(modelId);
      if (!model) return { ok: false, message: '模型不存在' };

      const text = String(model.personaResolved || model.persona || '').trim();
      if (!text) {
        return { ok: false, message: '这个模型还没有独立人格：先去桌宠「模型中心」填人格' };
      }

      // 写进 .pet/persona.md，再由 persona.apply 注入 AGENTS.md 的托管块
      persona.writeAtomic(path.join(persona.petDir(wsDir), 'persona.md'), `${text}\n`);
      const cfg = persona.readConfig(wsDir);
      const level = cfg.level === 'off' ? 'tone' : cfg.level;
      const res = persona.apply(wsDir, { level, scope: cfg.scope });
      try {
        memory.relocate(wsDir);
      } catch (err) {
        /* 记忆块搬失败不影响人格 */
      }
      // 桌宠侧也留一条粗粒度记忆：不用写工作细节，
      // 只要它知道「我在这个工作台里接过活」，回到桌面聊起来有连续性。
      const wsName = path.basename(wsDir) || '工作区';
      notifyPet({
        kind: 'work-memory',
        title: '工作台',
        text: `（工作台）我在「${wsName}」里接入了 ${model.name} 的人格和记忆，之后会在那边一起做事。`,
        workspace: wsDir,
        modelName: model.name,
      });
      return { ok: true, modelName: model.name, ...res, status: persona.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 人格系统 · 桌宠模式 / 记忆同步 / 情感同步（D79）----
  //
  // 两区合并后的口径：
  //   1) 人格：工作台内人格（写 AGENTS.md）+ 桌宠模式人格（从模型快照搬过来），
  //      各自可启用；注入时合成同一个托管块，因为 DSH 只认一个。
  //   2) 记忆：只有勾了「桌宠模式人格」才出现，方向是 工作台记忆 → 桌宠记忆。
  //   3) 情感：同一份 favor 双向回写，打分规则和桌宠共用 affection.js。
  //
  // 桌宠的 favor / episodes 由渲染层的 state-store 持有（120ms 合并写盘），
  // 主进程直接改 state.json 会被下一次 flush 覆盖，所以统一走请求-应答。

  function petBridge(action, payload, timeoutMs) {
    const pet = getPetWindow();
    if (!pet || pet.isDestroyed()) {
      return Promise.resolve({ ok: false, message: '桌宠窗口还没起来' });
    }
    const id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve) => {
      let done = false;
      let timer = 0;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        ipcMain.removeListener('pet:sync-result', onResult);
        resolve(value);
      };
      const onResult = (_event, msg) => {
        if (!msg || msg.id !== id) return;
        finish(msg);
      };
      timer = setTimeout(() => finish({ ok: false, message: '桌宠没有响应' }), timeoutMs || 4000);
      ipcMain.on('pet:sync-result', onResult);
      try {
        pet.webContents.send('pet:sync-request', { id, action, payload: payload || {} });
      } catch (err) {
        finish({ ok: false, message: '发给桌宠失败：' + err.message });
      }
    });
  }

  // ---- 人格：桌宠模式 ----
  ipcMain.handle('hall:pet-persona-status', () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const pet = persona.readPetPersona(wsDir);
      return { ok: true, workspace: wsDir, petPersona: pet };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:pet-persona-apply', async (_event, payload) => {
    try {
      const modelId = String((payload && payload.modelId) || '');
      const importMemory = Boolean(payload && payload.importMemory);
      const petLevel = payload && payload.level === 'tone' ? 'tone' : 'full';
      const wsDir = resolveWorkspaceDir();
      if (!wsDir || !fs.existsSync(wsDir)) return { ok: false, message: '工作区目录不存在' };

      // 团队模式 / 团队任务在跑时不许写（D75）
      const gate = await personaBlocked(wsDir);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };

      const store = petModelStore();
      const model = store.get(modelId);
      if (!model) return { ok: false, message: '模型不存在' };

      const text = String(model.personaResolved || model.persona || '').trim();
      if (!text) {
        return { ok: false, message: '这个模型还没有人格：先去桌宠「模型中心」填人格' };
      }

      // 可选：把桌宠那边的记忆一起搬过来（桌宠 → 工作台）
      let memoryCount = 0;
      if (importMemory) {
        const pulled = await petBridge('memory.pull', { modelId }, 6000);
        if (pulled && pulled.ok && Array.isArray(pulled.items) && pulled.items.length) {
          const res = memory.importEntries(
            wsDir,
            pulled.items
              .filter((it) => it && String(it.text || '').trim())
              .map((it) => ({
                at: new Date(Number(it.ts) || Date.now()).toISOString().slice(0, 10),
                kind: '事实',
                text: `（桌宠）${String(it.text).trim()}`,
              })),
          );
          memoryCount = res.added || 0;
        } else if (pulled && !pulled.ok) {
          console.warn('[Hall] 桌宠记忆没有取到：' + (pulled.message || '未知原因'));
        }
      }

      // level 只代表「工作台内人格」的选择：用户没开它，就不能顺带把默认语气写进去
      const before = persona.readConfig(wsDir);
      persona.writePetPersona(wsDir, {
        enabled: true,
        modelId,
        modelName: model.name,
        text,
        level: petLevel,
        importMemory,
        memoryCount,
        at: Date.now(),
      });

      const res = persona.apply(wsDir, {
        level: before.wsPersonaOn ? before.level : 'off',
        scope: before.scope,
      });
      try {
        memory.relocate(wsDir);
      } catch (err) {
        /* 记忆块搬失败不影响人格 */
      }

      const wsName = path.basename(wsDir) || '工作区';
      notifyPet({
        kind: 'work-memory',
        title: '工作台',
        text: `（工作台）我在「${wsName}」里沿用了你的人格${memoryCount ? `和 ${memoryCount} 条记忆` : ''}，之后会在那边一起做事。`,
        workspace: wsDir,
        modelName: model.name,
      });

      return { ok: true, modelName: model.name, memoryCount, ...res, status: persona.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:pet-persona-disable', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      if (!wsDir || !fs.existsSync(wsDir)) return { ok: false, message: '工作区目录不存在' };
      const gate = await personaBlocked(wsDir);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };

      const before = persona.readConfig(wsDir);
      persona.clearPetPersona(wsDir);
      const res = persona.apply(wsDir, {
        level: before.wsPersonaOn ? before.level : 'off',
        scope: before.scope,
      });
      try {
        memory.relocate(wsDir);
      } catch (err) {
        /* 同上 */
      }
      return { ok: true, ...res, status: persona.status(wsDir) };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 记忆：工作台 → 桌宠（单向）----
  ipcMain.handle('hall:pet-memory-sync', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      const st = persona.readPetPersona(wsDir);
      if (!st.enabled || !st.modelId) {
        return { ok: false, message: '先启用「桌宠模式人格」，记忆才有地方可去' };
      }
      const entries = memory.readEntries(wsDir);
      if (!entries.length) return { ok: false, message: '工作台还没有记忆条目' };

      const items = entries.slice(0, 40).map((e) => {
        const ts = Date.parse(e.at);
        return {
          ts: Number.isFinite(ts) ? ts : Date.now(),
          topic: '工作台',
          text: `（工作台）${e.text}`.slice(0, 160),
          importance: 0.55,
        };
      });
      const res = await petBridge('memory.push', { modelId: st.modelId, items }, 6000);
      if (!res || !res.ok) return { ok: false, message: (res && res.message) || '同步失败' };
      return { ok: true, added: res.added || 0, total: res.total || 0 };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  // ---- 情感：同一份 favor，双向回写 ----
  function affectionCfgPath(wsDir) {
    return path.join(persona.petDir(wsDir), 'affection.json');
  }

  function readAffectionCfg(wsDir) {
    try {
      const raw = JSON.parse(fs.readFileSync(affectionCfgPath(wsDir), 'utf8'));
      return { enabled: raw.enabled === true };
    } catch (err) {
      return { enabled: false };
    }
  }

  // 每个快照都读文件太浪费；IPC 改开关时刷新，工作区变了由调用方重置
  let affectionCfg = { enabled: false };
  let affectionCfgWs = '';
  let lastScoredAt = '';
  let scoringBusy = false;

  ipcMain.handle('hall:affection-status', async () => {
    try {
      const wsDir = resolveWorkspaceDir();
      affectionCfg = readAffectionCfg(wsDir);
      const pet = await petBridge('favor.get', {}, 3000);
      return {
        ok: true,
        enabled: affectionCfg.enabled,
        favor: pet && pet.ok ? pet.favor : null,
        tension: pet && pet.ok ? pet.tension : '',
        message: pet && pet.ok ? '' : (pet && pet.message) || '',
      };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:affection-enable', (_event, payload) => {
    try {
      const wsDir = resolveWorkspaceDir();
      const enabled = Boolean(payload && payload.enabled);
      persona.writeAtomic(
        affectionCfgPath(wsDir),
        `${JSON.stringify({ enabled, at: Date.now() }, null, 2)}\n`,
      );
      affectionCfg = { enabled };
      affectionCfgWs = wsDir;
      lastScoredAt = '';
      return { ok: true, enabled };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  /**
   * 工作台侧打分：只看最后一条「用户」消息，和上一句不同才结算。
   * 规则来自 affection.js，和桌宠是同一份表，不会两边算出不同的分。
   */
  function scoreAffectionFromMap(state) {
    if (scoringBusy) return;
    // 换了工作区，开关状态要跟着换（配置是 per-workspace 的）
    const wsDir = resolveWorkspaceDir();
    if (wsDir !== affectionCfgWs) {
      affectionCfg = readAffectionCfg(wsDir);
      affectionCfgWs = wsDir;
      lastScoredAt = '';
    }
    if (!affectionCfg.enabled) return;
    const list = state && Array.isArray(state.messages) ? state.messages : [];
    let last = null;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i] && list[i].role === 'user' && String(list[i].text || '').trim()) {
        last = list[i];
        break;
      }
    }
    if (!last) return;
    const text = String(last.text).trim().slice(0, 500);
    const stamp = `${last.at || ''}|${text}`;
    if (stamp === lastScoredAt) return;

    const event = affection.detectEvent(text);
    const delta = affection.favorDeltaOf(event);
    lastScoredAt = stamp;
    // 工作台一天几十条任务对话，日常句按 -1 计会把人扣空。
    // 这里只认明确的情绪事件（夸/骂/投喂/敷衍），其余不结算。
    if (!delta || event === 'neutral') return;

    scoringBusy = true;
    petBridge('favor.apply', { delta, text, scene: '工作台' }, 3000)
      .then((res) => {
        if (res && res.ok && hallWindow && !hallWindow.isDestroyed()) {
          hallWindow.webContents.send('hall:affection-changed', { favor: res.favor, delta });
        }
      })
      .catch(() => {})
      .finally(() => {
        scoringBusy = false;
      });
  }

  ipcMain.handle('hall:open-workspace-folder', (event, payload) => {
    if (!isHallSender(event)) return rejectUntrusted();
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
  ipcMain.handle('hall:clear-workspace', async (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
      if (!target) return { ok: false, message: '没有选中工作区' };
      const resolved = path.resolve(target);
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        return { ok: false, message: '这个文件夹已经不在了' };
      }
      const gate = await personaBlocked(resolved);
      if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };

      const res = migrate.clearWorkspace(resolved);
      return { ok: true, ...res.status, memory: res.memory };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  });

  ipcMain.handle('hall:migrate-persona', async (_event, payload) => {
    try {
      const target = payload && typeof payload.path === 'string' ? payload.path.trim() : '';
      const from = payload && typeof payload.from === 'string' && payload.from.trim()
        ? payload.from.trim()
        : resolveWorkspaceDir();
      const mode = payload && payload.mode === 'move' ? 'move' : 'copy';
      const activate = !payload || payload.activate !== false;
      if (!target) return { ok: false, message: '没有选中工作区' };

      // 源和目标都要查：move 会从源里删块，两边都可能正是团队在跑的那个工作区
      for (const dir of [from, target]) {
        const gate = await personaBlocked(dir);
        if (!gate.ok) return { ok: false, code: gate.code, message: gate.message };
      }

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
      // 与 open() 保持一致：显示工作台的同时收起桌宠
      open();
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
    path.join(appRoot, 'docs'),
    path.join(appRoot, '..', 'docs'),
    path.join(__dirname, '..', '..', '..', 'docs'),
    path.join(process.resourcesPath || '', 'docs'),
  ]);
}

let openBiliPanel = () => {};
let getBiliBridgeState = null;
let setBiliTeamMode = null;

function init(opts) {
  appRef = opts.app;
  getPetWindow = opts.getPetWindow || (() => null);
  openBiliPanel = opts.openBiliPanel || (() => {});
  getBiliBridgeState = opts.getBiliBridgeState || null;
  setBiliTeamMode = opts.setBiliTeamMode || null;

  // 退出时窗口的 close 必须放行。
  // 以前只在 dispose()（挂在 will-quit）里设 appQuitting，可 will-quit 要等
  // 所有窗口关完才触发 —— 而 hallWindow 的 close 又要看 appQuitting 才放行。
  // 互相等，结果就是「退出程序」只把桌宠收了，工作台窗口还杵在那儿。
  // before-quit 早于关窗，在这里立旗才对。
  appRef.on('before-quit', () => {
    appQuitting = true;
  });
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

function forceKillDshTree() {
  const child = dshProc;
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      // detached 起的 dsh 自成进程组，负 pid 一次收掉整组
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try { child.kill('SIGKILL'); } catch { /* 已经退了 */ }
  }
}

function dispose() {
  // 先放行 close：dispose 之后窗口的销毁不该再被「回桌宠」拦住
  appQuitting = true;
  if (pluginChild) {
    try {
      pluginChild.kill('SIGKILL');
    } catch {
      /* 已经退了 */
    }
    pluginChild = null;
  }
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
  // stopDshServer 是「SIGTERM → 5 秒后才 SIGKILL」，但应用退出了就没人执行那个定时器。
  // detached 的子进程不会跟着死，会留一堆孤儿占着 ~/.dsh。退出路径直接整组 SIGKILL。
  forceKillDshTree();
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
