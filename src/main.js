// =============================================================================
// Prompt Pet（代码精灵桌面版）
// Phase 1 - Electron 基础框架与桌面透明悬浮
//
// [AI-GEN] 本文件由 AI 生成（Phase 1 work package 的一部分）。
//          是否通过由你本人按 PLAN.md 的 Phase 1 Acceptance Criteria 验收。
//
// ⚠️ 项目结构（以磁盘上的真实情况为准，别凭记忆改）：
//
//     prompt-pet/
//     ├── package.json          <- "main" 必须写成 "src/main.js"
//     └── src/
//         ├── main.js           <- 本文件（__dirname == prompt-pet/src）
//         ├── preload.js        <- 必须存在，否则鼠标穿透完全失效
//         ├── index.html
//         ├── renderer.js
//         └── style.css
//
//   因为 main.js 在 src/ 里，package.json 的入口必须是 "src/main.js"。
//   如果你把它改成 "main.js"，Electron 会报：Unable to find Electron app。
//
// 职责划分（Phase 2/3 会继续沿用）：
//   main.js     —— 主进程：只负责「窗口的真实行为」（透明、置顶、鼠标穿透）
//   renderer.js —— 渲染进程：只负责「什么时候该穿透」（命中检测 + 拖拽）
//   两者通过 preload.js 暴露的 IPC 白名单通信，渲染进程永远拿不到 Node。
// =============================================================================

'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  clipboard,
  Tray,
  Menu,
  nativeImage,
  globalShortcut,
  powerSaveBlocker,
  powerMonitor, // [AI-GEN] Phase 5：锁屏 / 休眠感知
  Notification, // [AI-GEN] Phase 5.1：窗口不可见时的提醒兜底
  shell, // [AI-GEN] Phase 4：系统回收箱 / 打开网页
  safeStorage, // P0-4：API Key 加密（Windows 走 DPAPI；macOS 见 secret-store.js）
  session, // B 站登录：独立 partition 存 cookie
  dialog, // P0-4：导出 / 导入人格的保存与打开对话框
  protocol, // 模型中心：自定义立绘走 petart:// 协议，不把 userData 路径暴露给页面
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os'); // [AI-GEN] Phase 4：家目录
const { spawn, spawnSync } = require('node:child_process'); // [AI-GEN] Phase 4：打开 Mac 应用
// [HALL] 工作台大厅：独立窗口 + DSH WebContentsView + 状态机。
//        放在独立模块里，避免把 1800 行的桌宠主进程继续撑大。
const hall = require('./hall/main');
const sessionStore = require('./hall/session-store');
const secretStore = require('./secret-store');
const modelRegistry = require('./model-registry');
const { createModelStore } = require('./model-store');
const aiGateway = require('./ai-gateway');
const { createStateFileStore } = require('./state-file');
// 小结里的「工作台」一栏：复用工作台自己的会话缓存解析，
// 不重复实现一遍（两份代码读同一个目录，格式一变就要改两处）。
const usage = require('./hall/usage');
const daylog = require('./hall/daylog');
const workspaces = require('./hall/workspaces');
const {
  ReminderScheduler,
  parse: parseReminder,
  formatClock,
} = require('./reminder'); // [AI-GEN] Phase 5.1：延时提醒
const { PlanService } = require('./plan-service');
const expressParams = require('./express-params');
const todoReminders = require('./todo-reminders');
const mailService = require('./mail-service');
const mailAccounts = require('./mail-accounts');
const shotText = require('./shot-text');
const weeklyStore = require('./weekly-store');
const archiveStore = require('./archive-store');
const memoryStore = require('./memory-store');
const planStore = require('./plan-store'); // P0：计划文件（待办唯一事实来源）
const journalStore = require('./journal-store'); // P0：日记落盘与 14 天清理
const { createBiliService } = require('./bili/service'); // B 站接入：原生客户端 + 工作台只读桥
const { createReadBridge, getBridgeState, setBridgeMode } = require('./bili/bridge');
const { installReadonlySkill } = require('./bili/skill');
const { createHttpClient } = require('./bili/client/http');
const { createCredentialStore, cookieHeader, hasLoginCookies } = require('./bili/client/credentials');
const { createAuthClient, LOGIN_URL } = require('./bili/client/auth');
const { createVideoClient } = require('./bili/client/video');
const { createWriteClient } = require('./bili/client/write');
const { createInboxClient } = require('./bili/client/inbox');

// -----------------------------------------------------------------------------
// 打包相关：应用名与 PATH
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// 平台常量（跨平台适配）
// -----------------------------------------------------------------------------
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';

// 显示名统一成 Desktop Pet；但 userData 目录**继续用 Prompt Pet**。
// 老用户的设置、API Key、人格记忆都在那个目录下，
// 跟着产品名一起改会让他们升级后读到一个空存档。
// （Finder / 资源管理器里显示的名字由安装包元数据决定）
app.setName('Desktop Pet');
const LEGACY_USER_DATA = path.join(app.getPath('appData'), 'Prompt Pet');
try {
  fs.mkdirSync(LEGACY_USER_DATA, { recursive: true });
  app.setPath('userData', LEGACY_USER_DATA);
} catch (err) {
  console.warn('[启动] 固定 userData 失败，退回默认目录：' + err.message);
}

// 从 Finder / 启动台 / 资源管理器双击启动时，进程拿到的 PATH 很短：
//   macOS 只有 /usr/bin:/bin:/usr/sbin:/sbin，Homebrew、nvm 下的 dsh 全都找不到；
//   Windows 则常常缺 %APPDATA%\npm（npm i -g 的默认落点）。
// 启动阶段把常见安装目录补进 PATH；终端启动时这些目录本来就在，行为不变。
const EXTRA_BIN_DIRS = IS_WIN
  ? [
      path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'npm'),
      path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs'),
      path.join(os.homedir(), 'scoop', 'shims'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
    ]
  : [
      '/opt/homebrew/bin',
      '/opt/homebrew/sbin',
      '/usr/local/bin',
      '/usr/local/sbin',
      path.join(os.homedir(), '.local', 'bin'),
      path.join(os.homedir(), '.npm-global', 'bin'),
      path.join(os.homedir(), '.volta', 'bin'),
      path.join(os.homedir(), 'bin'),
    ];

// nvm / fnm / volta 的 node 版本目录是动态的，逐个补进去（dsh 常装在某个 node 版本下）
if (!IS_WIN) {
  try {
    const nvmRoot = path.join(os.homedir(), '.nvm', 'versions', 'node');
    for (const v of fs.readdirSync(nvmRoot)) {
      EXTRA_BIN_DIRS.push(path.join(nvmRoot, v, 'bin'));
    }
  } catch {}
  try {
    const fnmRoot = path.join(os.homedir(), '.fnm', 'node-versions');
    for (const v of fs.readdirSync(fnmRoot)) {
      EXTRA_BIN_DIRS.push(path.join(fnmRoot, v, 'installation', 'bin'));
    }
  } catch {}
}

{
  const dirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  // Windows 的 PATH 比较大小写不敏感，统一转小写再比较，避免重复追加
  const seen = new Set(dirs.map((d) => (IS_WIN ? d.toLowerCase() : d)));
  for (const dir of EXTRA_BIN_DIRS) {
    const key = IS_WIN ? dir.toLowerCase() : dir;
    if (!seen.has(key) && fs.existsSync(dir)) {
      dirs.push(dir);
      seen.add(key);
    }
  }
  process.env.PATH = dirs.join(path.delimiter);
}

// 桌宠球体直径。必须与 src/style.css 里的 --pet-size 保持一致。
const PET_SIZE = 192;

// -----------------------------------------------------------------------------
// 页面 / preload 的路径：一律用 __dirname 拼绝对路径
//
// 为什么不写 win.loadFile('src/index.html') ？
//   因为 loadFile 的「相对路径」基准是【应用根目录】
//   （app.getAppPath()，也就是 package.json 所在的那个文件夹），
//   而不是 main.js 自己所在的文件夹。很多人以为它相对 main.js，
//   于是把 main.js 换个位置就突然白屏了。
//
//   __dirname 永远指向「本文件所在的文件夹」(prompt-pet/src)，
//   不管你以后把 main.js 挪到哪里，这两行都不用改。
// -----------------------------------------------------------------------------
const INDEX_HTML = path.join(__dirname, 'index.html');
const PRELOAD_JS = path.join(__dirname, 'preload.js');
const MODEL_CENTER_HTML = path.join(__dirname, 'model-center.html');
const PLAN_HTML = path.join(__dirname, 'plan-window.html');
const PLAN_PRELOAD = path.join(__dirname, 'plan-window-preload.js');
const MODEL_CENTER_PRELOAD = path.join(__dirname, 'model-center-preload.js');
const BILI_PANEL_HTML = path.join(__dirname, 'bili', 'panel.html');
const BILI_PANEL_PRELOAD = path.join(__dirname, 'bili', 'panel-preload.js');
const BILI_SETTINGS_HTML = path.join(__dirname, 'bili', 'settings.html');
const BILI_SETTINGS_PRELOAD = path.join(__dirname, 'bili', 'settings-preload.js');
const BILI_LOGIN_PARTITION = 'bili-login'; // 内存 partition：cookie 不落 Chromium 磁盘，只留加密凭据
const BILI_LOGIN_URL = LOGIN_URL;

/** @type {BrowserWindow | null} */
let mainWindow = null; // 主窗口（整个屏幕大小的透明层）
let modelCenterWindow = null; // 模型中心（独立窗口，见 createModelCenterWindow）
let biliPanelWindow = null; // 「她的 B 站」面板（独立窗口，见 createBiliPanelWindow）
let biliSettingsWindow = null; // B 站设置（独立窗口，像模型中心一样点进去）
let biliServiceInstance = null;
let biliBridgeInstance = null; // B 站只读桥接，首次用到时才建
let biliLoginWindow = null; // B 站登录窗口
let biliLoginTimer = null; // 登录窗口里轮询 cookie
let biliAuthInstance = null; // B 站账号/凭据
let biliAuthTimer = null; // 定期刷新账号，登录过期时不要让界面继续显示“已登录”
let biliCredentialStoreInstance = null;
let biliHttpInstance = null;
let tray = null; // Phase 3.12：系统托盘图标（必须留引用，否则会被 GC 掉）

// -----------------------------------------------------------------------------
// 安全：只接受来自我们自己窗口的 IPC 调用
// -----------------------------------------------------------------------------
function isTrustedSender(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return false;
  // 模型中心是受控的本地窗口（自己的 preload + 同一套模型 IPC），
  // 允许它调用白名单通道。
  // 2026-11-28：只比对窗口对象还不够 —— 窗口被拖进来的页面导航后仍是同一个
  // BrowserWindow，preload 会继续注入。导航锁必须同时存在（见 lockLocalWindow）。
  return win === mainWindow || win === modelCenterWindow || win === planWindow || win === biliPanelWindow || win === biliSettingsWindow;
}

/**
 * 锁住一个本地窗口：只允许它停在自己的页面，其他导航一律拒绝。
 *
 * 桌宠和模型中心都带 preload（petAPI / modelAPI），一旦窗口被拖入的 HTML
 * 导航走，新页面会继承 preload，等于把 Key、记忆、文件操作交给陌生页面。
 * 工作台早就有同样的锁（src/hall/main.js lockNavigation），这里补上另外两个。
 */
function lockLocalWindow(win) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (event, url) => {
    if (url === wc.getURL()) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
}

// -----------------------------------------------------------------------------
// [AI-GEN] Phase 3.26：日期与天气小看板
//
// 为什么联网放在主进程：
//   ① 渲染进程是 file:// + CSP 页面，联网白名单越少越好；
//   ② 主进程用 Node 的 fetch 发请求，渲染进程始终拿不到 Node；
//   ③ 超时、HTTP 错误、字段缺失都在这里归一化，渲染进程只处理「成功 / 失败」。
//
// 数据源：Open-Meteo 免费天气 + 免费地名检索（无需 API key）
//   · 天气：渲染进程把当前城市的经纬度传进来，这里拼进 query。
//   · 地名：Phase 3.28 新增，用户在天气页搜索城市 → 拿经纬度 → 存 localStorage。
//   [MANUAL] WEATHER_DEFAULT_LOCATION 是「一次都没选过城市」时的兜底，
//           也是「恢复默认」回到的地方；想换默认城市只改这三行。
// -----------------------------------------------------------------------------
const WEATHER_API_BASE = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_API_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_DEFAULT_LOCATION = { name: '北京', latitude: 39.9042, longitude: 116.4074 };
const WEATHER_TIMEOUT_MS = 8000;
const WEEKDAY_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

/**
 * WMO weather code → 中文天气 + 给渲染进程挑台词的分类。
 * 分类只保留：sunny / cloudy / rain / snow / fog / storm / other。
 */
const WMO_WEATHER = {
  0: { label: '晴', kind: 'sunny' },
  1: { label: '晴间多云', kind: 'cloudy' },
  2: { label: '多云', kind: 'cloudy' },
  3: { label: '阴', kind: 'cloudy' },
  45: { label: '雾', kind: 'fog' },
  48: { label: '雾凇', kind: 'fog' },
  51: { label: '毛毛雨', kind: 'rain' },
  53: { label: '小雨', kind: 'rain' },
  55: { label: '中雨', kind: 'rain' },
  56: { label: '冻毛毛雨', kind: 'rain' },
  57: { label: '冻雨', kind: 'rain' },
  61: { label: '小雨', kind: 'rain' },
  63: { label: '中雨', kind: 'rain' },
  65: { label: '大雨', kind: 'rain' },
  66: { label: '冻雨', kind: 'rain' },
  67: { label: '强冻雨', kind: 'rain' },
  71: { label: '小雪', kind: 'snow' },
  73: { label: '中雪', kind: 'snow' },
  75: { label: '大雪', kind: 'snow' },
  77: { label: '雪粒', kind: 'snow' },
  80: { label: '阵雨', kind: 'rain' },
  81: { label: '强阵雨', kind: 'rain' },
  82: { label: '暴雨', kind: 'rain' },
  85: { label: '阵雪', kind: 'snow' },
  86: { label: '强阵雪', kind: 'snow' },
  95: { label: '雷雨', kind: 'storm' },
  96: { label: '雷雨伴冰雹', kind: 'storm' },
  99: { label: '强雷雨伴冰雹', kind: 'storm' },
};

function pad2(value) {
  return String(value).padStart(2, '0');
}

/** 生成 YYYY-MM-DD 星期X；日期用主进程本地时间，和用户桌面时钟一致 */
function formatWeatherDate(date) {
  const d = date instanceof Date ? date : new Date();
  return (
    d.getFullYear() +
    '-' +
    pad2(d.getMonth() + 1) +
    '-' +
    pad2(d.getDate()) +
    ' ' +
    WEEKDAY_ZH[d.getDay()]
  );
}

function describeWeatherCode(rawCode) {
  const code = Number(rawCode);
  if (!Number.isFinite(code)) return { code: -1, label: '未知天气', kind: 'other' };
  const found = WMO_WEATHER[code];
  return found
    ? { code, label: found.label, kind: found.kind }
    : { code, label: '未知天气', kind: 'other' };
}

/** 失败也返回日期：卡片第一行不能因为断网就空着 */
function weatherFailure(dateText, error) {
  const d = new Date();
  return {
    ok: false,
    error: error || '天气获取失败',
    date: dateText || formatWeatherDate(d),
    dateISO:
      d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()),
    weekday: WEEKDAY_ZH[d.getDay()],
    weather: null,
    fetchedAt: Date.now(),
  };
}

/**
 * 归一化渲染进程传来的城市：只信任「名字 + 经纬度」。
 * 坐标非法（缺字段 / 超范围 / 非数字）就退回默认城市，绝不让坏参数打到接口上。
 */
function normalizeWeatherLocation(options) {
  const src = options && typeof options === 'object' ? options : {};
  const latitude = Number(src.latitude);
  const longitude = Number(src.longitude);
  const ok =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;
  if (!ok) {
    return {
      name: WEATHER_DEFAULT_LOCATION.name,
      latitude: WEATHER_DEFAULT_LOCATION.latitude,
      longitude: WEATHER_DEFAULT_LOCATION.longitude,
      isDefault: true,
    };
  }
  const name =
    typeof src.name === 'string' && src.name.trim()
      ? src.name.trim().slice(0, 60)
      : latitude.toFixed(2) + ', ' + longitude.toFixed(2);
  return { name, latitude, longitude, isDefault: false };
}

function weatherApiUrl(location) {
  return (
    WEATHER_API_BASE +
    '?latitude=' +
    encodeURIComponent(location.latitude) +
    '&longitude=' +
    encodeURIComponent(location.longitude) +
    '&current_weather=true'
  );
}

async function fetchWeatherAndDate(options) {
  const now = new Date();
  const location = normalizeWeatherLocation(options);
  const dateText = formatWeatherDate(now);
  const dateISO = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  const weekday = WEEKDAY_ZH[now.getDay()];

  if (typeof fetch !== 'function') {
    console.error('[PromptPet] 天气：当前 Electron 主进程没有 fetch');
    return weatherFailure(dateText, '天气获取失败');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);

  try {
    const response = await fetch(weatherApiUrl(location), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    const data = await response.json();
    // current_weather 是当前接口的字段；同时兼容 Open-Meteo 新版 current 结构。
    const cw = (data && data.current_weather) || (data && data.current) || null;
    if (!cw) throw new Error('响应里没有 current_weather');

    const temperature = Number(
      cw.temperature !== undefined ? cw.temperature : cw.temperature_2m
    );
    const windspeed = Number(
      cw.windspeed !== undefined ? cw.windspeed : cw.wind_speed_10m
    );
    const rawCode =
      cw.weathercode !== undefined ? cw.weathercode : cw.weather_code;
    if (!Number.isFinite(temperature) || !Number.isFinite(windspeed)) {
      throw new Error('温度 / 风速字段无效');
    }

    const condition = describeWeatherCode(rawCode);
    const result = {
      ok: true,
      error: '',
      date: dateText,
      dateISO,
      weekday,
      location: {
        name: location.name,
        latitude: location.latitude,
        longitude: location.longitude,
        isDefault: location.isDefault,
      },
      weather: {
        temperature: Math.round(temperature * 10) / 10,
        windSpeed: Math.round(windspeed * 10) / 10,
        weatherCode: condition.code,
        condition: condition.label,
        kind: condition.kind,
        isDay: cw.is_day === 1 || cw.is_day === true,
        observedAt: cw.time || '',
      },
      fetchedAt: Date.now(),
    };
    console.log(
      '[PromptPet] 天气（' +
        location.name +
        '）：' +
        result.weather.condition +
        ' ' +
        result.weather.temperature +
        '°C / ' +
        result.weather.windSpeed +
        ' km/h'
    );
    return result;
  } catch (err) {
    const reason = err && err.name === 'AbortError' ? '请求超时' : (err && err.message) || '未知错误';
    console.warn('[PromptPet] 天气获取失败：' + reason);
    return weatherFailure(dateText, '天气获取失败');
  } finally {
    clearTimeout(timer);
  }
}

// IPC ⑨（Phase 3.26）：渲染进程请求「日期 + 天气」
// Phase 3.28：options = { name, latitude, longitude }；缺省 / 非法时退回默认城市。
// 返回结构永远包含 date / dateText，weather 可能为 null（失败时）。
ipcMain.handle('get-weather-and-date', async (event, options) => {
  if (!isTrustedSender(event)) {
    return weatherFailure(formatWeatherDate(new Date()), '天气获取失败');
  }
  return fetchWeatherAndDate(options);
});

// IPC ⑩（Phase 3.28）：地名检索。把用户输入的城市名换成经纬度候选，
// 这样「天气页换城市」不依赖任何需要 key 的定位服务，也不需要联网定位权限。
ipcMain.handle('search-location', async (event, query) => {
  if (!isTrustedSender(event)) {
    return { ok: false, error: '无权访问', query: '', results: [] };
  }
  return searchLocations(query);
});

async function searchLocations(query) {
  const keyword = typeof query === 'string' ? query.trim().slice(0, 60) : '';
  if (!keyword) return { ok: true, error: '', query: '', results: [] };
  if (typeof fetch !== 'function') {
    return { ok: false, error: '当前环境不支持网络请求', query: keyword, results: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEATHER_TIMEOUT_MS);
  try {
    const url =
      GEOCODING_API_URL +
      '?name=' +
      encodeURIComponent(keyword) +
      '&count=8&language=zh&format=json';
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    const list = Array.isArray(data && data.results) ? data.results : [];
    const results = list
      .map((item) => {
        const latitude = Number(item && item.latitude);
        const longitude = Number(item && item.longitude);
        const name = String((item && item.name) || '').trim();
        const admin1 = String((item && item.admin1) || '').trim();
        const country = String((item && item.country) || '').trim();
        return {
          id: String((item && item.id) || name),
          name,
          admin1,
          country,
          latitude,
          longitude,
          timezone: String((item && item.timezone) || ''),
          label: [name, admin1, country].filter(Boolean).join(' · '),
        };
      })
      .filter(
        (item) =>
          item.name && Number.isFinite(item.latitude) && Number.isFinite(item.longitude)
      );
    console.log('[PromptPet] 地名检索：' + keyword + ' → ' + results.length + ' 条');
    return { ok: true, error: '', query: keyword, results };
  } catch (err) {
    const reason =
      err && err.name === 'AbortError' ? '请求超时' : (err && err.message) || '未知错误';
    console.warn('[PromptPet] 地名检索失败：' + reason);
    return { ok: false, error: '地区搜索失败', query: keyword, results: [] };
  } finally {
    clearTimeout(timer);
  }
}

// =============================================================================
// Phase 4：系统级助理（文件 / 应用 / 网页）
// [AI-GEN]
//
// 设计原则（别为了「像 Siri」把底线拆了）：
//   ① 所有能力都住在主进程，渲染进程只拿得到 preload 白名单里的 7 个方法；
//   ② 删除 = shell.trashItem（进系统回收箱），全项目没有一处 fs.unlink；
//   ③ 写操作先解析真实路径（realpath），再做「白名单式」红线校验，
//      符号链接指向 /System 也照样拦得住；
//   ④ 渲染进程的确认气泡只是「交互层」，真正的拦截在这里 ——
//      就算有人绕过 UI 直接 invoke，也过不了 sysAssertWritablePath。
//
// 红线（对写操作统一生效：新建 / 移动 / 移入回收箱）：
//   · 磁盘根目录 /
//   · /System /Library /usr /bin /sbin /etc /private /var /cores /dev
//   · /Volumes 本身
//   · 用户根目录的上一级（/Users）及其祖先
//   · 家目录 ~ 本身
//   · ~/Desktop ~/Documents ~/Downloads ~/Pictures ~/Music ~/Movies 等关键目录「本身」
//     （目录里的文件可以操作，但整个目录不许端走）
//   · ~/Library ~/.ssh ~/.config ~/.Trash 整棵树（应用数据 / 密钥 / 回收站本体）
// =============================================================================

// [MANUAL] 下面几组清单是「按你的机器 / 使用习惯维护」的红线配置。
//          要放开某个目录，改这里，不要去改 sysAssertWritablePath 的判断逻辑 ——
//          逻辑只有一套，清单可以增删，这样以后升级不会把安全判断改漏。
const SYS_HOME = os.homedir();
const SYS_USER_ROOT = path.dirname(SYS_HOME);
const SYS_MAX_PATH_LEN = 4096;

/** 系统目录：整棵树都禁止写 */
const SYS_WRITE_BLOCKED_ROOTS = [
  '/System',
  '/Library',
  '/usr',
  '/bin',
  '/sbin',
  '/etc',
  '/private',
  '/var',
  '/cores',
  '/dev',
];

/** 关键目录「本身」禁止写（里面的文件仍然可以正常操作） */
const SYS_WRITE_BLOCKED_SELF = IS_WIN
  ? [
      'C:\\Windows',
      'C:\\Program Files',
      'C:\\Program Files (x86)',
      path.join(SYS_HOME, 'Desktop'),
      path.join(SYS_HOME, 'Documents'),
      path.join(SYS_HOME, 'Downloads'),
      path.join(SYS_HOME, 'Pictures'),
      path.join(SYS_HOME, 'Music'),
      path.join(SYS_HOME, 'Videos'),
    ]
  : [
      '/Volumes',
      path.join(SYS_HOME, 'Desktop'),
      path.join(SYS_HOME, 'Documents'),
      path.join(SYS_HOME, 'Downloads'),
      path.join(SYS_HOME, 'Pictures'),
      path.join(SYS_HOME, 'Music'),
      path.join(SYS_HOME, 'Movies'),
      path.join(SYS_HOME, 'Public'),
      path.join(SYS_HOME, 'Applications'),
    ];

/** 家目录里「整棵树」都不许碰：应用数据、密钥、回收站本体 */
const SYS_WRITE_BLOCKED_HOME_TREES = IS_WIN
  ? [
      path.join(SYS_HOME, 'AppData'),
      path.join(SYS_HOME, 'NTUSER.DAT'),
      path.join(SYS_HOME, '.ssh'),
      path.join(SYS_HOME, '.config'),
    ]
  : [
      path.join(SYS_HOME, 'Library'),
      path.join(SYS_HOME, '.ssh'),
      path.join(SYS_HOME, '.config'),
      path.join(SYS_HOME, '.Trash'),
    ];

// [MANUAL] 中文目录别名 → 家目录下的真实目录（想加「项目」之类的新叫法在这里加）
//          Windows 没有 macOS 的中文目录名，桌面/文档等直接用系统英文目录。
const SYS_DIR_ALIAS = IS_WIN
  ? {
      下载文件夹: 'Downloads',
      桌面: 'Desktop',
      下载: 'Downloads',
      文稿: 'Documents',
      文档: 'Documents',
      图片: 'Pictures',
      照片: 'Pictures',
      音乐: 'Music',
      影片: 'Videos',
      电影: 'Videos',
    }
  : {
      回收箱: '.Trash',
      回收站: '.Trash',
      废纸篓: '.Trash',
      垃圾桶: '.Trash',
      下载文件夹: 'Downloads',
      桌面: 'Desktop',
      下载: 'Downloads',
      文稿: 'Documents',
      文档: 'Documents',
      图片: 'Pictures',
      照片: 'Pictures',
      音乐: 'Music',
      影片: 'Movies',
      电影: 'Movies',
    };

/** macOS 的系统回收箱（用户级）。只允许「从里面往外移」，不允许往里写。
 *  Windows 没有可直接访问的等价目录，删除统一走 shell.trashItem。 */
const SYS_TRASH_DIR = IS_MAC ? path.join(SYS_HOME, '.Trash') : '';

// [MANUAL] 常用中文说法 → macOS 应用名（open -a 用）。
//          新装了应用想用中文叫它，就往这里补一行。
const SYS_APP_ALIASES_MAC = {
  计算器: 'Calculator',
  calculator: 'Calculator',
  vscode: 'Visual Studio Code',
  'vs code': 'Visual Studio Code',
  'visual studio code': 'Visual Studio Code',
  代码编辑器: 'Visual Studio Code',
  浏览器: 'Safari',
  safari: 'Safari',
  chrome: 'Google Chrome',
  'google chrome': 'Google Chrome',
  谷歌浏览器: 'Google Chrome',
  终端: 'Terminal',
  terminal: 'Terminal',
  访达: 'Finder',
  finder: 'Finder',
  微信: 'WeChat',
  qq: 'QQ',
  网易云音乐: 'NetEaseMusic',
  备忘录: 'Notes',
  notes: 'Notes',
  日历: 'Calendar',
  邮件: 'Mail',
  音乐app: 'Music',
  照片app: 'Photos',
  系统设置: 'System Settings',
  系统偏好设置: 'System Settings',
  活动监视器: 'Activity Monitor',
  预览: 'Preview',
  文本编辑: 'TextEdit',
};

// Windows 等价物：值必须能被 `start` 解析（可执行文件名 / 协议 URI）。
// 装没装是运行时才知道的事，找不到时 start 会静默失败，这里只负责「叫得出名字」。
const SYS_APP_ALIASES_WIN = {
  计算器: 'calc.exe',
  calculator: 'calc.exe',
  记事本: 'notepad.exe',
  notepad: 'notepad.exe',
  画图: 'mspaint.exe',
  vscode: 'code',
  'vs code': 'code',
  'visual studio code': 'code',
  代码编辑器: 'code',
  浏览器: 'msedge',
  资源管理器: 'explorer.exe',
  文件管理器: 'explorer.exe',
  我的电脑: 'explorer.exe',
  explorer: 'explorer.exe',
  终端: 'wt.exe',
  terminal: 'wt.exe',
  cmd: 'cmd.exe',
  命令提示符: 'cmd.exe',
  powershell: 'powershell.exe',
  微信: 'WeChat.exe',
  qq: 'QQ.exe',
  网易云音乐: 'cloudmusic.exe',
  系统设置: 'ms-settings:',
  设置: 'ms-settings:',
  任务管理器: 'taskmgr.exe',
  控制面板: 'control.exe',
  截图: 'ms-screenclip:',
};

const SYS_APP_ALIASES = IS_WIN ? SYS_APP_ALIASES_WIN : SYS_APP_ALIASES_MAC;

function sysIsSameCI(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

/** child 是否等于 parent 或位于 parent 之下（大小写不敏感，适配 macOS 默认卷） */
function sysIsInsideCI(child, parent) {
  const c = String(child).toLowerCase();
  const p = String(parent).toLowerCase();
  if (c === p) return true;
  const base = p.endsWith(path.sep) ? p : p + path.sep;
  return c.startsWith(base);
}

/**
 * 展开 ~ / 中文目录别名 / 相对路径。
 * @param {string} raw 用户输入的一段路径
 * @param {string} [baseDir] 相对路径的基准（默认桌面）
 * @returns {string} 绝对路径（尚未 realpath）
 */
function sysResolveInput(raw, baseDir) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) throw new Error('路径是空的');
  if (s.length > SYS_MAX_PATH_LEN) throw new Error('路径太长了');
  if (s.indexOf('\0') !== -1) throw new Error('路径里含有非法字符');

  // 去掉用户顺手打上的引号 / 书名号
  s = s.replace(/^[「『"'“”‘’]+/, '').replace(/[」』"'“”‘’]+$/, '').trim();
  if (!s) throw new Error('路径是空的');

  // 「找一下文件 xxx.txt」这种前缀，统一剥掉
  s = s.replace(/^(?:文件|文件夹|目录)\s*[:：]?\s*/, '');

  // 中文目录别名：桌面 / 桌面上的 / 桌面里 / 桌面的 / 桌面/test.txt
  // key 按长度降序，"下载文件夹" 不能被 "下载" 先吃掉。
  const aliases = Object.keys(SYS_DIR_ALIAS).sort((a, b) => b.length - a.length);
  for (const alias of aliases) {
    const re = new RegExp(
      '^' + alias + '\\s*(?:下面|上|里|中|下)?\\s*(?:的\\s*)?[\\/]?\\s*'
    );
    if (re.test(s)) {
      const rest = s.replace(re, '');
      return path.resolve(SYS_HOME, SYS_DIR_ALIAS[alias], rest);
    }
  }
  if (s === '家目录' || s === '主目录' || s === '用户目录') return SYS_HOME;

  // ~ 展开（只认 ~ 或 ~/ 开头，避免把 ~abc 当成用户目录）
  s = s.replace(/^~(?=$|[\\/])/, SYS_HOME);

  if (path.isAbsolute(s)) return path.resolve(s);
  return path.resolve(baseDir || path.join(SYS_HOME, 'Desktop'), s);
}

/**
 * 尽可能解析真实路径（跟随符号链接）。
 * 目标不存在时，向上找到最近一个存在的祖先做 realpath，再拼回剩余部分 ——
 * 这样「新建一个还不存在的文件」也能被正确校验父目录是不是在红线里。
 */
async function sysRealPath(absPath) {
  let current = path.resolve(absPath);
  const tail = [];

  for (let i = 0; i < 64; i += 1) {
    try {
      const real = await fs.promises.realpath(current);
      return tail.length ? path.join(real, ...tail.reverse()) : real;
    } catch (err) {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(absPath);
      tail.push(path.basename(current));
      current = parent;
    }
  }
  return path.resolve(absPath);
}

/**
 * 写操作红线。target 必须是已经 realpath 过的绝对路径。
 * @param {string} target
 * @param {string} action 用于错误文案，例如「移到回收箱」
 */
function sysAssertWritablePath(target, action, options) {
  const p = String(target == null ? '' : target);
  const label = action || '操作';
  // 仅 sys-move-file 的「源路径」会打开这个开关：允许把文件从回收箱移出来（恢复）。
  // 目标路径永远不会带它，所以「往回收箱里写」仍然被禁止。
  const allowTrashSource = Boolean(options && options.allowTrashSource);

  if (!p || p.indexOf('\0') !== -1) throw new Error('路径不合法');
  if (!path.isAbsolute(p)) throw new Error('路径必须是绝对路径');
  if (p.length > SYS_MAX_PATH_LEN) throw new Error('路径太长了');

  if (p === path.parse(p).root) {
    throw new Error('不能对磁盘根目录做' + label);
  }

  // ① 系统目录：整棵树禁止
  for (const sysRoot of SYS_WRITE_BLOCKED_ROOTS) {
    if (sysIsInsideCI(p, sysRoot)) {
      throw new Error('「' + sysRoot + '」是系统保护目录，拒绝' + label);
    }
  }

  // ② /Users 及其祖先（也就是「用户根目录的上一级」）
  if (sysIsInsideCI(SYS_USER_ROOT, p)) {
    throw new Error('不能操作用户根目录及其上级（' + SYS_USER_ROOT + '）');
  }

  // ③ 家目录本身
  if (sysIsInsideCI(SYS_HOME, p)) {
    throw new Error('不能操作整个用户目录（~）');
  }

  // ④ 家目录里的敏感树：~/Library、~/.ssh、~/.config、~/.Trash
  for (const dir of SYS_WRITE_BLOCKED_HOME_TREES) {
    if (sysIsInsideCI(p, dir)) {
      if (allowTrashSource && sysIsSameCI(dir, SYS_TRASH_DIR)) continue;
      throw new Error('「' + dir + '」是受保护的用户数据目录，拒绝' + label);
    }
  }

  // ⑤ 关键目录本身（桌面、下载、文稿……）
  for (const dir of SYS_WRITE_BLOCKED_SELF) {
    if (sysIsSameCI(p, dir)) {
      throw new Error('不能把整个「' + path.basename(dir) + '」目录' + label);
    }
  }
}

function sysFail(err) {
  return { ok: false, error: (err && err.message) || '未知错误' };
}

// -----------------------------------------------------------------------------
// 1. sys-find-file：在指定目录下按文件名搜索（只读，默认搜家目录）
// -----------------------------------------------------------------------------
async function sysFindFile(pathArg, keywordArg) {
  const keyword = String(keywordArg == null ? '' : keywordArg).trim();
  if (!keyword) throw new Error('要搜什么？告诉我文件名');
  if (keyword.length > 120) throw new Error('关键词太长了');

  const startAbs = pathArg ? sysResolveInput(pathArg) : SYS_HOME;
  const start = await sysRealPath(startAbs);
  const stat = await fs.promises.stat(start).catch(() => null);
  if (!stat) throw new Error('这个路径不存在：' + start);
  if (!stat.isDirectory()) throw new Error('这不是一个文件夹：' + start);

  const MAX_RESULTS = 60;
  const MAX_DEPTH = 7;
  const MAX_MS = 6000;
  const startedAt = Date.now();

  const wantWildcard = /[*?]/.test(keyword);
  let matcher = null;
  if (wantWildcard) {
    const escaped = keyword.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    matcher = new RegExp(
      '^' + escaped.replace(/\*/g, '.*').replace(/\?/g, '.') + '$',
      'i'
    );
  }
  const plain = keyword.toLowerCase();

  // 这些目录又大又没营养，默认不下钻（用户指定从它们开始时仍然能搜）
  const SKIP_DIRS = new Set([
    'node_modules',
    '.git',
    '.svn',
    '.hg',
    'Library',
    '.Trash',
    '.cache',
    '.npm',
    '.pnpm-store',
    'Photos Library.photoslibrary',
  ]);

  const queue = [{ dir: start, depth: 0 }];
  const results = [];
  let scanned = 0;
  let truncated = false;

  while (queue.length) {
    if (results.length >= MAX_RESULTS || Date.now() - startedAt > MAX_MS) {
      truncated = true;
      break;
    }

    const job = queue.shift();
    let entries;
    try {
      entries = await fs.promises.readdir(job.dir, { withFileTypes: true });
    } catch (err) {
      continue; // 没权限的目录跳过，不打断整次搜索
    }

    for (const entry of entries) {
      if (results.length >= MAX_RESULTS || Date.now() - startedAt > MAX_MS) {
        truncated = true;
        break;
      }

      const full = path.join(job.dir, entry.name);
      scanned += 1;

      const hit = matcher
        ? matcher.test(entry.name)
        : entry.name.toLowerCase().includes(plain);
      if (hit) {
        let size = null;
        if (entry.isFile()) {
          try {
            size = (await fs.promises.stat(full)).size;
          } catch (err) {
            size = null;
          }
        }
        results.push({
          path: full,
          name: entry.name,
          isDir: entry.isDirectory(),
          size,
        });
      }

      if (
        entry.isDirectory() &&
        !entry.isSymbolicLink() &&
        job.depth < MAX_DEPTH &&
        !SKIP_DIRS.has(entry.name)
      ) {
        queue.push({ dir: full, depth: job.depth + 1 });
      }
    }
  }

  // 同名精确命中的排前面，其次路径短的（通常是更浅的那一层）
  results.sort((a, b) => {
    const aExact = a.name.toLowerCase() === plain ? 0 : 1;
    const bExact = b.name.toLowerCase() === plain ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return a.path.length - b.path.length;
  });

  return {
    ok: true,
    start,
    keyword,
    results,
    truncated,
    scanned,
    ms: Date.now() - startedAt,
  };
}

// -----------------------------------------------------------------------------
// 2. sys-create-file：新建空文件（不覆盖已有文件）
// -----------------------------------------------------------------------------
async function sysCreateFile(rawPath) {
  const abs = sysResolveInput(rawPath);
  let target = await sysRealPath(abs);
  sysAssertWritablePath(target, '新建');

  const exists = await fs.promises.lstat(target).catch(() => null);
  if (exists) {
    throw new Error('这个位置已经有同名文件了：' + target);
  }

  await fs.promises.mkdir(path.dirname(target), { recursive: true });

  // mkdir 之后再解析一次：父目录可能是刚被创建/替换的符号链接
  target = await sysRealPath(abs);
  sysAssertWritablePath(target, '新建');

  // wx = 不存在才创建，绝不覆盖别人的文件
  await fs.promises.writeFile(target, '', { flag: 'wx' });
  return { ok: true, path: target };
}

// -----------------------------------------------------------------------------
// 2b. sys-create-dir：新建文件夹（不覆盖已存在项）
//     和 sys-create-file 共用同一套红线：~ 本身、桌面本身、/System 之类一律拒绝，
//     但「在桌面下新建一个文件夹」是完全正常的操作。
// -----------------------------------------------------------------------------
async function sysCreateDir(rawPath) {
  const abs = sysResolveInput(rawPath);
  let target = await sysRealPath(abs);
  sysAssertWritablePath(target, '新建文件夹');

  const exists = await fs.promises.lstat(target).catch(() => null);
  if (exists) {
    throw new Error('这个位置已经有同名文件或文件夹了：' + target);
  }

  await fs.promises.mkdir(path.dirname(target), { recursive: true });

  // 父目录可能是刚建好的，重新 realpath 再校验一次，防止中途被换成符号链接
  target = await sysRealPath(abs);
  sysAssertWritablePath(target, '新建文件夹');

  // 这里故意不带 recursive：
  //   父级已经建好，只建最后一级；目标若凭空出现（并发），会 EEXIST 而不是被吞掉。
  await fs.promises.mkdir(target);
  return { ok: true, path: target, isDir: true };
}

// -----------------------------------------------------------------------------
// 3. sys-move-file：移动 / 重命名
//    跨磁盘（EXDEV）不做「复制 + 删除」的骚操作 —— 那等于物理删除源文件，
//    和「绝不使用 fs.unlink」的红线冲突。直接报错，让用户自己决定。
// -----------------------------------------------------------------------------
async function sysMoveFile(rawOld, rawNew) {
  const oldAbs = sysResolveInput(rawOld);
  const oldPath = await sysRealPath(oldAbs);
  // 源路径允许来自 ~/.Trash —— 这是「从回收箱恢复文件」的唯一入口
  sysAssertWritablePath(oldPath, '移动', { allowTrashSource: true });

  const oldStat = await fs.promises.lstat(oldPath).catch(() => null);
  if (!oldStat) throw new Error('源文件不存在：' + oldPath);

  // 目标是纯文件名（重命名）时，落在源文件所在目录；否则按路径解析
  const newAbs = sysResolveInput(rawNew, path.dirname(oldPath));
  let newPath = await sysRealPath(newAbs);

  // 标准 mv 语义：目标已经存在且是文件夹 → 把这个东西「放进」该文件夹，
  // 而不是把它改名成这个文件夹（改名会撞上同名目录，之前就是这么报错的）。
  // 先判定再校验：「移入桌面」的最终落点是 ~/Desktop/<名字>，合法；
  // 直接拿 ~/Desktop 去校验会被「不能操作整个桌面」拦下来。
  const dirStat = await fs.promises.lstat(newPath).catch(() => null);
  if (dirStat && dirStat.isDirectory() && !sysIsSameCI(oldPath, newPath)) {
    newPath = path.join(newPath, path.basename(oldPath));
  }
  sysAssertWritablePath(newPath, '移动');

  if (sysIsSameCI(oldPath, newPath)) {
    throw new Error('新旧路径是同一个，没必要移');
  }
  if (oldStat.isDirectory() && sysIsInsideCI(newPath, oldPath)) {
    throw new Error('不能把一个文件夹移动到它自己里面');
  }

  const targetExists = await fs.promises.lstat(newPath).catch(() => null);
  if (targetExists) throw new Error('目标位置已经有同名文件了：' + newPath);

  await fs.promises.mkdir(path.dirname(newPath), { recursive: true });

  try {
    await fs.promises.rename(oldPath, newPath);
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      throw new Error('跨磁盘移动暂不支持（不会为了移动而物理删除文件）');
    }
    throw err;
  }

  return { ok: true, from: oldPath, to: newPath };
}

// -----------------------------------------------------------------------------
// 4. sys-trash-file：移入系统回收箱
//    ⚠️ 核心安全操作：只用 shell.trashItem，绝不 fs.unlink / fs.rm。
// -----------------------------------------------------------------------------
async function sysTrashFile(rawPath) {
  const abs = sysResolveInput(rawPath);
  const target = await sysRealPath(abs);
  sysAssertWritablePath(target, '移入回收箱');

  const stat = await fs.promises.lstat(target).catch(() => null);
  if (!stat) throw new Error('找不到这个文件：' + target);

  await shell.trashItem(target);
  return { ok: true, path: target };
}

// -----------------------------------------------------------------------------
// 5. sys-open-app：打开 macOS 应用
//    用 spawn('open', ['-a', name])，参数以数组传入，不拼 shell 字符串。
// -----------------------------------------------------------------------------
async function sysOpenApp(rawName) {
  const raw = String(rawName == null ? '' : rawName).trim();
  if (!raw) throw new Error('要打开哪个应用？');
  if (raw.length > 80) throw new Error('应用名太长了');
  if (/[\0\n\r]/.test(raw)) throw new Error('应用名不合法');
  if (raw.startsWith('-')) throw new Error('应用名不合法');

  const key = raw.toLowerCase();
  const app = SYS_APP_ALIASES[key] || raw;

  // Windows 没有 `open -a`，改用 `cmd /c start "" <目标>`。
  // start 的第一个带引号参数会被当成窗口标题，所以必须留一个空占位。
  if (IS_WIN) {
    // 防注入：cmd 元字符一律拒绝（应用名来自固定别名或用户的短名称）
    if (/["&|<>^%]/.test(app)) throw new Error('应用名里含有不支持的字符');
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn('cmd.exe', ['/c', 'start', '', app], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch (err) {
        reject(new Error('打不开「' + app + '」：' + err.message));
        return;
      }

      child.on('error', (err) => {
        reject(new Error('打不开「' + app + '」：' + err.message));
      });

      child.on('close', (code) => {
        if (code === 0) {
          // 注意：start 对「没装这个应用」也可能返回 0，这里不额外校验
          resolve({ ok: true, app, name: raw });
        } else {
          reject(new Error('系统里没找到应用「' + app + '」'));
        }
      });
    });
  }

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn('open', ['-a', app], { stdio: 'ignore' });
    } catch (err) {
      reject(new Error('打不开「' + app + '」：' + err.message));
      return;
    }

    child.on('error', (err) => {
      reject(new Error('打不开「' + app + '」：' + err.message));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ ok: true, app, name: raw });
      } else {
        reject(new Error('系统里没找到应用「' + app + '」，或者它拒绝启动'));
      }
    });
  });
}

// -----------------------------------------------------------------------------
// 6. sys-open-url：打开网页（只放行 http / https）
// -----------------------------------------------------------------------------
async function sysOpenUrl(rawUrl) {
  let input = String(rawUrl == null ? '' : rawUrl).trim();
  if (!input) throw new Error('要打开哪个网址？');
  if (input.length > 2048) throw new Error('网址太长了');
  if (/[\0\n\r]/.test(input)) throw new Error('网址不合法');

  // 用户只说「打开 github.com」时补上协议
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) input = 'https://' + input;

  let parsed;
  try {
    parsed = new URL(input);
  } catch (err) {
    throw new Error('这个网址看不懂：' + input);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('只允许打开 http / https 网页');
  }

  await shell.openExternal(parsed.toString());
  return { ok: true, url: parsed.toString() };
}

// -----------------------------------------------------------------------------
// 7. sys-get-time：当前系统时间
// -----------------------------------------------------------------------------
function sysGetTime() {
  const now = new Date();
  const weekday = WEEKDAY_ZH[now.getDay()];
  const pad = (n) => String(n).padStart(2, '0');
  const dateISO = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  const clock = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());

  return {
    ok: true,
    iso: now.toISOString(),
    timestamp: now.getTime(),
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    weekday,
    hour: now.getHours(),
    minute: now.getMinutes(),
    second: now.getSeconds(),
    date: dateISO + ' ' + weekday,
    dateISO,
    clock,
  };
}

// -----------------------------------------------------------------------------
// IPC ⑪（Phase 4）：系统助理白名单
//   只接受主窗口发来的调用；任何异常都归一化成 { ok:false, error }，
//   渲染进程不用去解析 Electron 那串 "Error invoking remote method"。
// -----------------------------------------------------------------------------
function sysHandle(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!isTrustedSender(event)) {
      return { ok: false, error: '无权访问' };
    }
    try {
      return await handler(...args);
    } catch (err) {
      console.warn('[PromptPet] ' + channel + ' 失败：' + ((err && err.message) || err));
      return sysFail(err);
    }
  });
}

sysHandle('sys-find-file', (dirPath, keyword) => sysFindFile(dirPath, keyword));
sysHandle('sys-create-file', (fullPath) => sysCreateFile(fullPath));
sysHandle('sys-create-dir', (fullPath) => sysCreateDir(fullPath));
sysHandle('sys-move-file', (oldPath, newPath) => sysMoveFile(oldPath, newPath));
sysHandle('sys-trash-file', (fullPath) => sysTrashFile(fullPath));
sysHandle('sys-open-app', (appName) => sysOpenApp(appName));
sysHandle('sys-open-url', (url) => sysOpenUrl(url));
sysHandle('sys-get-time', () => sysGetTime());

// 确认气泡要显示「绝对路径」，但渲染进程不知道家目录在哪。
// 这条只做解析（不写盘），解析规则和真正执行时完全一致。
sysHandle('sys-resolve-path', async (rawPath, baseDir, sourcePath) => {
  const abs = sysResolveInput(rawPath, baseDir);
  let real = await sysRealPath(abs);
  let intoDir = false;
  const targetStat = await fs.promises.stat(real).catch(() => null);
  const exists = Boolean(targetStat);

  // 和 sys-move-file 保持同一套「移入文件夹」规则：
  // 目标存在且是目录 → 最终路径是 <目标>/<源文件名>。
  // 只做只读 stat，不写盘，所以确认卡片可以先看到真实落点。
  if (sourcePath && targetStat && targetStat.isDirectory()) {
    const srcReal = await sysRealPath(sysResolveInput(sourcePath, baseDir));
    if (!sysIsSameCI(real, srcReal)) {
      real = path.join(real, path.basename(srcReal));
      intoDir = true;
    }
  }

  return { ok: true, path: real, dir: path.dirname(real), intoDir, exists };
});

// -----------------------------------------------------------------------------
// 启动前自检：路径问题要立刻在终端说清楚，而不是留一个白屏让你猜
// -----------------------------------------------------------------------------
function checkFiles() {
  let ok = true;

  if (!fs.existsSync(INDEX_HTML)) {
    ok = false;
    console.error('[PromptPet] ❌ 找不到页面文件：');
    console.error('             ' + INDEX_HTML);
    console.error('             → 请确认 index.html 和 main.js 在同一个文件夹里。');
  }

  if (!fs.existsSync(PRELOAD_JS)) {
    ok = false;
    console.error('[PromptPet] ❌ 找不到 preload 文件：');
    console.error('             ' + PRELOAD_JS);
    console.error('             → 缺少它，鼠标穿透会完全失效（但拖拽仍可用）。');
  }

  if (ok) {
    console.log('[PromptPet] 文件自检通过：index.html / preload.js 均已找到。');
  }

  return ok;
}

// -----------------------------------------------------------------------------
// Windows 专用：全局光标轮询
//
// macOS 靠 setIgnoreMouseEvents(true, { forward: true }) 把 mousemove 转发给渲染
// 进程，渲染进程再判断「指针是否进入角色」。Windows 的透明分层窗口在穿透状态下
// 转发行为不稳定（不同系统版本、DPI 缩放下表现不一致），所以这里由主进程直接
// 轮询全局光标位置，换算成窗口坐标推给渲染进程，复用同一套命中检测逻辑。
// macOS 不启用，行为与之前完全一致。
// -----------------------------------------------------------------------------
let cursorTimer = null;

function startCursorTracking() {
  if (!IS_WIN) return;
  stopCursorTracking();

  cursorTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return;
    if (mainWindow.webContents.isLoading()) return;

    const pt = screen.getCursorScreenPoint();
    const b = mainWindow.getBounds();
    mainWindow.webContents.send('pet:cursor-position', {
      x: pt.x - b.x,
      y: pt.y - b.y,
      // 多显示器时鼠标可能跑到窗口外：渲染进程据此强制结束拖拽并恢复穿透，
      // 否则 press.active 卡住 + 窗口非穿透 = 整个桌面点不动。
      outside:
        pt.x < b.x ||
        pt.y < b.y ||
        pt.x >= b.x + b.width ||
        pt.y >= b.y + b.height,
    });
  }, 40);

  if (typeof cursorTimer.unref === 'function') cursorTimer.unref();
}

function stopCursorTracking() {
  if (cursorTimer) {
    clearInterval(cursorTimer);
    cursorTimer = null;
  }
}

// -----------------------------------------------------------------------------
// P0-3：多显示器 + 窗口落屏记忆
//
// 以前的坑（PRODUCT_REVIEW B2）：
//   窗口永远铺在「主显示器」上。外接屏的人把宠物拖到副屏是不可能的 ——
//   球被 clamp 在主屏窗口里；合盖/重排之后主屏变了，窗口跑到屏外，
//   看起来就是「桌宠消失了」。
//
// 现在：
//   · 窗口铺在「她上次所在的那块屏」上（displayId 存 userData/window.json）；
//   · 那块屏被拔掉 → 退回最近的可用屏，绝不落在屏幕外；
//   · 拖到屏幕边缘会跟到相邻的屏（渲染进程发 pet:handoff-display）；
//   · 托盘也有一个「移到鼠标所在显示器」的兜底入口。
//
// ⚠️ 只存 displayId 不存绝对坐标：球在窗口内的相对位置由渲染进程的 pet_pos 管，
//    两边各记各的，换分辨率时按比例换算，不会各说各话。
// -----------------------------------------------------------------------------
let currentDisplayId = null;

function windowStatePath() {
  return path.join(app.getPath('userData'), 'window.json');
}

function readWindowState() {
  try {
    const raw = fs.readFileSync(windowStatePath(), 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch (err) {
    return null;
  }
}

/** 原子写：先写 .tmp 再 rename，避免断电/崩溃留下半个 JSON */
function writeWindowState(patch) {
  try {
    const file = windowStatePath();
    const next = Object.assign({}, readWindowState() || {}, patch, {
      savedAt: Date.now(),
    });
    const tmp = `${file}.tmp`;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.warn('[PromptPet] 窗口位置记录失败：' + err.message);
  }
}

/**
 * 启动时该把窗口铺在哪块屏上。
 * 顺序：存档的 displayId → 存档时那块屏的几何位置最近的屏 → 主屏。
 */
function pickInitialDisplay() {
  const saved = readWindowState();
  const all = screen.getAllDisplays();

  if (saved) {
    const byId = all.find((d) => String(d.id) === String(saved.displayId));
    if (byId) return byId;

    // displayId 在部分平台/重装后会变；退一步用几何位置找「原来那块屏」
    if (saved.workArea && Number.isFinite(saved.workArea.x)) {
      try {
        return screen.getDisplayNearestPoint({
          x: Math.round(saved.workArea.x + saved.workArea.width / 2),
          y: Math.round(saved.workArea.y + saved.workArea.height / 2),
        });
      } catch (err) {
        /* 落到主屏 */
      }
    }
  }

  return screen.getPrimaryDisplay();
}

/** 主屏 / 被拔掉之后的兜底：永远不把窗口留在任何屏之外 */
function displayForBounds(bounds) {
  try {
    return screen.getDisplayMatching(bounds) || screen.getPrimaryDisplay();
  } catch (err) {
    return screen.getPrimaryDisplay();
  }
}

/**
 * 把窗口铺到指定显示器的 workArea 上，并通知渲染进程新的可用区域。
 * 返回新的 { width, height }（渲染进程拿它更新 state.bounds）。
 */
function applyDisplay(display) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const target = display || screen.getPrimaryDisplay();
  const { workArea } = target;
  const win = mainWindow;

  try {
    win.setBounds({
      x: workArea.x,
      y: workArea.y,
      width: workArea.width,
      height: workArea.height,
    });
  } catch (err) {
    console.warn('[PromptPet] 窗口换屏失败：' + err.message);
  }

  currentDisplayId = target.id;
  writeWindowState({
    displayId: target.id,
    workArea: {
      x: workArea.x,
      y: workArea.y,
      width: workArea.width,
      height: workArea.height,
    },
  });

  const b = win.getBounds();
  if (!win.webContents.isLoading()) {
    win.webContents.send('pet:area-changed', {
      width: b.width,
      height: b.height,
      displayId: target.id,
    });
  }
  return { width: b.width, height: b.height };
}

/** 显示器热插拔 / 分辨率变化：窗口只要跟当前屏对不上，就重新铺一次 */
function syncWindowToDisplays() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getBounds();
  const display = displayForBounds(bounds);
  const { workArea } = display;

  const drifted =
    bounds.x < workArea.x - 1 ||
    bounds.y < workArea.y - 1 ||
    bounds.x + bounds.width > workArea.x + workArea.width + 1 ||
    bounds.y + bounds.height > workArea.y + workArea.height + 1 ||
    String(display.id) !== String(currentDisplayId);

  if (!drifted) return;
  console.log(
    `[PromptPet] 显示器变化：窗口从 ${bounds.width}x${bounds.height} 重新铺到 display#${display.id}`
  );
  applyDisplay(display);
}

// -----------------------------------------------------------------------------
// 创建透明桌宠窗口
// -----------------------------------------------------------------------------
function createWindow() {
  // 用 workArea 而不是整块屏幕：这样球体不会被 macOS 菜单栏 / Dock 压住。
  // P0-3：显示哪块屏由 pickInitialDisplay() 决定，不再无条件用主屏。
  const initialDisplay = pickInitialDisplay();
  const { workArea } = initialDisplay;
  currentDisplayId = initialDisplay.id;

  mainWindow = new BrowserWindow({
    x: workArea.x,
    y: workArea.y,
    width: workArea.width,
    height: workArea.height,

    // —— 你要求的四项核心配置 ——
    transparent: true, // 1. 全透明背景（桌面直接透出来）
    frame: false, // 2. 无系统边框
    alwaysOnTop: true, // 3. 始终置顶
    skipTaskbar: true, // 4. 不显示任务栏图标

    // —— 透明悬浮窗口必须补上的配套项，否则会出现各种诡异现象 ——
    resizable: false, // 透明 + 可缩放 = 已知的渲染错乱
    movable: false, // 窗口不移动，球体靠 CSS 在窗口内移动
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false, // 关掉窗口阴影，否则透明区域会出现方形暗边
    backgroundColor: '#00000000', // ARGB 全透明，防止闪白
    acceptFirstMouse: true, // macOS：窗口未聚焦时也能一次点击命中
    // 明确写出可聚焦：输入框要能拿到键盘焦点，输入法（IME）也依赖它。
    // 默认值就是 true，但这项一旦被谁改成 false，症状是「能点开气泡却打不了字」，
    // 排查起来很绕，所以显式声明。
    focusable: true,
    show: false, // 等 ready-to-show 再显示，避免白屏闪烁

    webPreferences: {
      preload: PRELOAD_JS,
      contextIsolation: true, // 渲染进程与 preload 隔离
      nodeIntegration: false, // 渲染进程仍然禁止直接使用 Node
      // [AI-GEN] Phase 4：按需求关闭 Chromium 渲染沙箱。
      //   注意这并不等于「把 Node 交给页面」：nodeIntegration 仍是 false，
      //   页面只能看到 preload 白名单里的方法；文件系统能力全部住在主进程，
      //   并且每次写操作都要过 sysAssertWritablePath 的红线。
      sandbox: false,
      devTools: true,
    },
  });

  // 把置顶层级抬到 'screen-saver'，保证能盖住全屏应用
  mainWindow.setAlwaysOnTop(true, 'screen-saver');

  // macOS：切换桌面 / 进入全屏应用时桌宠依然可见
  if (process.platform === 'darwin') {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  // ===========================================================================
  // 核心：默认整窗穿透鼠标
  //   ignore = true  -> 鼠标事件穿过窗口，你能点到窗口下面的桌面/图标
  //   { forward: true } -> 虽然穿透，但仍把 mousemove 转发给渲染进程，
  //                        渲染进程才能判断「鼠标是不是碰到了球」
  //   ⚠️ 少了 { forward: true }，窗口在穿透状态下收不到 mousemove，
  //      动态穿透逻辑就永远不会被触发。
  // ===========================================================================
  mainWindow.setIgnoreMouseEvents(true, { forward: true });

  // 启动前先确认文件都在
  checkFiles();

  lockLocalWindow(mainWindow);
  mainWindow.loadFile(INDEX_HTML);

  // 渲染进程崩溃时窗口本身还在：透明、置顶、可穿透，但页面已经空白。
  // 没有托盘/Dock 入口的用户会以为桌宠消失了，只能强退。这里限次自动重载。
  let petCrashReloads = 0;
  mainWindow.webContents.on('did-finish-load', () => {
    petCrashReloads = 0;
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (app.isQuitting || (details && details.reason === 'clean-exit')) return;
    if (petCrashReloads >= 3) {
      console.error('[PromptPet] 渲染进程连续崩溃，停止自动重载：' + (details && details.reason));
      return;
    }
    petCrashReloads += 1;
    console.warn('[PromptPet] 渲染进程退出（' + (details && details.reason) + '），1 秒后重载');
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    }, 1000);
  });

  // 页面加载失败时，把真实原因打到终端 —— 排错时最有用的一行
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL) => {
      console.error('[PromptPet] ❌ 页面加载失败');
      console.error('             错误码：' + errorCode + '（' + errorDescription + '）');
      console.error('             地址：' + validatedURL);
      console.error('             常见原因：main.js / index.html 的相对位置写错，');
      console.error('                       或者 package.json 的 "main" 字段指向了不存在的文件。');
    }
  );

  // 把渲染进程的警告/错误转到终端，方便排查（例如 preload 没加载）
  // 注意：console-message 的签名在 Electron 35 改过 ——
  //   旧版：(event, level, message, line, sourceId)   level 是数字
  //   新版：(event)，信息在 event.level / event.message 上
  // 这里两种都兼容，免得你装了新版之后这段静默失效。
  mainWindow.webContents.on('console-message', (event, level, message) => {
    const lv = level !== undefined ? level : (event && event.level);
    const msg = message !== undefined ? message : (event && event.message);
    const isProblem =
      lv === 'error' || lv === 'warning' || lv === 2 || lv === 3;
    if (isProblem) console.log('[渲染进程] ' + msg);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    // Windows：穿透状态收不到 mousemove，改为主进程轮询光标位置（macOS 空操作）
    startCursorTracking();
    // npm run dev 时自动打开开发者工具（拆成独立窗口，不会挡住桌宠）
    if (process.env.PET_DEBUG) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
    // 番茄钟：窗口重开时把当前状态推一次。
    // 渲染进程启动时也会 invoke('pomodoro:state') 兜底，两条路互为保险 ——
    // 渲染进程可能比这个事件更早完成监听，也可能更晚。
    pomoBroadcast('pomodoro:tick', pomoSnapshot());
  });

  // 兜底：窗口整体失焦时一定退出「输入法友好模式」，
  // 不然用户点了桌面别处，桌宠会一直停在普通层级（被别的窗口压住）。
  mainWindow.on('blur', () => setImeFriendly(false));

  mainWindow.on('closed', () => {
    stopCursorTracking();
    mainWindow = null;
  });

  // P0-3：把这次落屏记下来，下次启动直接回到这块屏。
  // 放在创建之后而不是之前：只有窗口真的建起来了，记的位置才有意义。
  writeWindowState({
    displayId: initialDisplay.id,
    workArea: {
      x: workArea.x,
      y: workArea.y,
      width: workArea.width,
      height: workArea.height,
    },
  });
}

// -----------------------------------------------------------------------------
// 模型中心：独立窗口
//
// 为什么不塞进气泡：设置页只有 300px 宽，Key / 供应商 / 模型名 / token /
// 三档立绘上传根本放不下（2026-11-17 用户确认做成独立窗口）。
//
// 它有自己的 preload，只暴露模型相关通道，不继承桌宠的 sys-* 文件能力。
// -----------------------------------------------------------------------------
function createModelCenterWindow() {
  if (modelCenterWindow && !modelCenterWindow.isDestroyed()) {
    modelCenterWindow.show();
    modelCenterWindow.focus();
    return modelCenterWindow;
  }

  modelCenterWindow = new BrowserWindow({
    width: 940,
    height: 760,
    minWidth: 840,
    minHeight: 640,
    title: '模型',
    show: false,
    backgroundColor: '#14121a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: MODEL_CENTER_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lockLocalWindow(modelCenterWindow);
  modelCenterWindow.loadFile(MODEL_CENTER_HTML);
  modelCenterWindow.once('ready-to-show', () => {
    modelCenterWindow.show();
    console.log('[PromptPet] 模型中心已打开');
  });
  modelCenterWindow.webContents.on('console-message', (event, level, message) => {
    const lv = level !== undefined ? level : event && event.level;
    const msg = message !== undefined ? message : event && event.message;
    if (lv === 'error' || lv === 'warning' || lv === 2 || lv === 3) {
      console.log('[模型中心] ' + msg);
    }
  });
  modelCenterWindow.on('closed', () => {
    modelCenterWindow = null;
  });
  return modelCenterWindow;
}

// -----------------------------------------------------------------------------
// B 站接入（只读底座）
//
// 面板是独立窗口，不替换工作台右栏的 DSH 视图。所有网络访问都走
// bili/client/ 的原生客户端；主进程不拼 shell，也不读插件目录。
// -----------------------------------------------------------------------------

function getBiliCredentialStore() {
  if (!biliCredentialStoreInstance) {
    biliCredentialStoreInstance = createCredentialStore({
      file: path.join(app.getPath('userData'), 'bili-credentials.bin'),
      codec: {
        available: () => {
          try {
            return safeStorage.isEncryptionAvailable();
          } catch (err) {
            return false;
          }
        },
        encrypt: (text) => safeStorage.encryptString(text),
        decrypt: (buf) => safeStorage.decryptString(Buffer.from(buf)),
      },
    });
  }
  return biliCredentialStoreInstance;
}

function getBiliHttp() {
  if (!biliHttpInstance) {
    biliHttpInstance = createHttpClient({
      timeoutMs: 15000,
      cookieProvider: () => {
        const saved = getBiliCredentialStore().read();
        return saved.ok ? cookieHeader(saved.cookies) : '';
      },
    });
  }
  return biliHttpInstance;
}

function getBiliAuth() {
  if (!biliAuthInstance) {
    biliAuthInstance = createAuthClient({
      http: getBiliHttp(),
      store: getBiliCredentialStore(),
    });
  }
  return biliAuthInstance;
}

function getBiliNativeClient() {
  return createVideoClient({ http: getBiliHttp() });
}

function getBiliWriteClient() {
  return createWriteClient({
    http: getBiliHttp(),
    csrfProvider: async () => {
      const saved = getBiliCredentialStore().read();
      return saved.ok ? saved.cookies.bili_jct || '' : '';
    },
    uidProvider: async () => {
      const saved = getBiliCredentialStore().read();
      return saved.ok ? saved.cookies.DedeUserID || '' : '';
    },
  });
}

function stopBiliLoginPolling() {
  if (biliLoginTimer) clearInterval(biliLoginTimer);
  biliLoginTimer = null;
}

async function finishBiliLogin() {
  if (!biliLoginWindow || biliLoginWindow.isDestroyed()) return;
  let cookies = [];
  try {
    cookies = await session.fromPartition(BILI_LOGIN_PARTITION).cookies.get({});
  } catch (err) {
    return;
  }
  if (!hasLoginCookies(cookies)) return;
  stopBiliLoginPolling();
  const result = await getBiliAuth().login(cookies);
  if (result.ok) {
    if (biliServiceInstance) biliServiceInstance.refresh();
    if (biliLoginWindow && !biliLoginWindow.isDestroyed()) biliLoginWindow.close();
  }
}

function createBiliLoginWindow() {
  if (biliLoginWindow && !biliLoginWindow.isDestroyed()) {
    biliLoginWindow.show();
    biliLoginWindow.focus();
    return biliLoginWindow;
  }
  biliLoginWindow = new BrowserWindow({
    width: 1120,
    height: 820,
    minWidth: 900,
    minHeight: 640,
    title: '登录 B 站',
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      partition: BILI_LOGIN_PARTITION,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  biliLoginWindow.loadURL(BILI_LOGIN_URL);
  biliLoginWindow.webContents.on('did-finish-load', () => {
    setTimeout(() => { finishBiliLogin(); }, 800);
  });
  biliLoginWindow.webContents.on('did-navigate', () => {
    setTimeout(() => { finishBiliLogin(); }, 800);
  });
  biliLoginWindow.webContents.on('did-navigate-in-page', () => {
    setTimeout(() => { finishBiliLogin(); }, 800);
  });
  stopBiliLoginPolling();
  biliLoginTimer = setInterval(() => {
    finishBiliLogin();
  }, 1500);
  if (biliLoginTimer.unref) biliLoginTimer.unref();
  biliLoginWindow.on('closed', () => {
    stopBiliLoginPolling();
    biliLoginWindow = null;
  });
  return biliLoginWindow;
}

async function logoutBili() {
  getBiliAuth().logout();
  try {
    await session.fromPartition(BILI_LOGIN_PARTITION).clearStorageData({ storages: ['cookies'] });
  } catch (err) {
    /* cookie 清不掉也不阻塞本地退出 */
  }
  if (biliServiceInstance) biliServiceInstance.refresh();
}

async function startBiliBridge() {
  if (biliBridgeInstance) return biliBridgeInstance;
  try {
    biliBridgeInstance = createReadBridge({ service: getBiliService() });
    const info = await biliBridgeInstance.start();
    installReadonlySkill({ port: info.port, tokenPath: info.tokenPath, statePath: info.statePath });
    console.log('[PromptPet] B 站只读桥已启动：127.0.0.1:' + info.port);
  } catch (err) {
    console.warn('[PromptPet] B 站只读桥启动失败：' + err.message);
    biliBridgeInstance = null;
  }
  return biliBridgeInstance;
}

async function refreshBiliAccount() {
  try {
    const auth = getBiliAuth();
    const before = auth.status();
    if (!before.loggedIn) return;
    const checked = await auth.refreshAccount();
    if (checked.ok) {
      getBiliService().refresh();
      return;
    }
    // 只有明确的登录失效才清凭据；网络失败不动本地 Cookie，下次再试。
    if (checked.error === 'login-expired') {
      auth.logout();
      getBiliService().refresh();
      console.log('[PromptPet] B 站登录已失效，已清本地凭据');
    }
  } catch (err) {
    console.warn('[PromptPet] B 站账号刷新失败：' + err.message);
  }
}

function startBiliService() {
  getBiliService();
  // 启动后先刷新一次，之后每小时一次；定时器 unref，不阻止退出。
  setTimeout(refreshBiliAccount, 1500);
  if (!biliAuthTimer) {
    biliAuthTimer = setInterval(refreshBiliAccount, 60 * 60 * 1000);
    if (typeof biliAuthTimer.unref === 'function') biliAuthTimer.unref();
  }
}

function getBiliService() {
  if (!biliServiceInstance) {
    biliServiceInstance = createBiliService({
      userDataDir: app.getPath('userData'),
      getActiveModelId: () => {
        const store = getModelStore();
        const active = store.getActiveRaw ? store.getActiveRaw() : store.getActive();
        return (active && active.id) || 'ds';
      },
      listModels: () => getModelStore().list().map((m) => ({ id: m.id, name: m.name })),
      getModelInterests: (id) => {
        const item = getModelStore().get(String(id || ''));
        return item ? item.interests : null;
      },
      getAccount: () => getBiliAuth().status(),
      native: getBiliNativeClient(),
      writeNative: getBiliWriteClient(),
      inboxNative: createInboxClient({ http: getBiliHttp() }),
      getIdleSeconds: () => {
        try {
          return powerMonitor.getSystemIdleTime();
        } catch (err) {
          return 0;
        }
      },
      onChange: (state) => {
        for (const win of [mainWindow, biliPanelWindow, biliSettingsWindow]) {
          if (win && !win.isDestroyed()) win.webContents.send('bili:state', state);
        }
      },
    });
  }
  return biliServiceInstance;
}

function createBiliPanelWindow() {
  if (biliPanelWindow && !biliPanelWindow.isDestroyed()) {
    biliPanelWindow.show();
    biliPanelWindow.focus();
    return biliPanelWindow;
  }

  biliPanelWindow = new BrowserWindow({
    width: 430,
    height: 680,
    minWidth: 380,
    minHeight: 520,
    title: '她的 B 站',
    frame: false,
    show: false,
    resizable: true,
    backgroundColor: '#17151c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: BILI_PANEL_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lockLocalWindow(biliPanelWindow);
  biliPanelWindow.loadFile(BILI_PANEL_HTML);
  biliPanelWindow.once('ready-to-show', () => {
    biliPanelWindow.show();
    console.log('[PromptPet] B 站面板已打开');
  });
  biliPanelWindow.webContents.on('console-message', (event, level, message) => {
    const lv = level !== undefined ? level : event && event.level;
    const msg = message !== undefined ? message : event && event.message;
    if (lv === 'error' || lv === 'warning' || lv === 2 || lv === 3) {
      console.log('[B站面板] ' + msg);
    }
  });
  biliPanelWindow.on('closed', () => {
    biliPanelWindow = null;
  });
  return biliPanelWindow;
}

function createBiliSettingsWindow() {
  if (biliSettingsWindow && !biliSettingsWindow.isDestroyed()) {
    biliSettingsWindow.show();
    biliSettingsWindow.focus();
    return biliSettingsWindow;
  }

  biliSettingsWindow = new BrowserWindow({
    width: 760,
    height: 760,
    minWidth: 640,
    minHeight: 560,
    title: 'B 站设置',
    show: false,
    backgroundColor: '#f4f8ff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: BILI_SETTINGS_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lockLocalWindow(biliSettingsWindow);
  biliSettingsWindow.loadFile(BILI_SETTINGS_HTML);
  biliSettingsWindow.once('ready-to-show', () => {
    biliSettingsWindow.show();
    console.log('[PromptPet] B 站设置已打开');
  });
  biliSettingsWindow.webContents.on('console-message', (event, level, message) => {
    const lv = level !== undefined ? level : event && event.level;
    const msg = message !== undefined ? message : event && event.message;
    if (lv === 'error' || lv === 'warning' || lv === 2 || lv === 3) {
      console.log('[B站设置] ' + msg);
    }
  });
  biliSettingsWindow.on('closed', () => {
    biliSettingsWindow = null;
  });
  return biliSettingsWindow;
}

ipcMain.handle('bili:get-state', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().snapshot();
});

ipcMain.handle('bili:panel-state', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().snapshot();
});

ipcMain.handle('bili:save-settings', (event, patch) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  try {
    const settings = getBiliService().saveSettings(patch);
    return { ok: true, settings };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('bili:watch-one', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().watchOne(payload || {});
});

ipcMain.handle('bili:request-watch', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().requestWatch(payload || {});
});

ipcMain.handle('bili:answer-permission', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().answerPermission(payload || {});
});

ipcMain.handle('bili:frames', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, images: [] };
  try {
    const p = payload || {};
    const out = await getBiliService().frames(String(p.bv || ''));
    const images = [];
    for (const sprite of out.sprites || []) {
      const img = nativeImage.createFromBuffer(sprite.buffer);
      if (img.isEmpty()) continue;
      const size = img.getSize();
      const cols = Math.max(1, Number(out.cols) || 1);
      const rows = Math.max(1, Number(out.rows) || 1);
      const tileW = Math.max(1, Math.floor(size.width / cols));
      const tileH = Math.max(1, Math.floor(size.height / rows));
      for (const index of [0, Math.floor(cols * rows / 2)]) {
        const col = index % cols;
        const row = Math.floor(index / cols);
        if (row >= rows) continue;
        const crop = img.crop({ x: col * tileW, y: row * tileH, width: tileW, height: tileH });
        const jpeg = crop.toJPEG(72);
        if (!jpeg || !jpeg.length) continue;
        images.push('data:image/jpeg;base64,' + jpeg.toString('base64'));
        if (images.length >= 6) break;
      }
      if (images.length >= 6) break;
    }
    return { ok: true, images, count: images.length, video: { bv: out.video && out.video.bv, cid: out.video && out.video.cid } };
  } catch (err) {
    return { ok: false, images: [], error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('bili:stop-watch', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const ended = getBiliService().stopWatch('user');
  return { ok: true, ended };
});

ipcMain.handle('bili:comment', async (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().comment(input);
});

ipcMain.handle('bili:dynamic', async (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().dynamic(input);
});

ipcMain.handle('bili:remove-comment', async (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().removeComment(input);
});

ipcMain.handle('bili:remove-dynamic', async (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().removeDynamic(input);
});

ipcMain.handle('bili:pull-inbox', async (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().pullInbox();
});

ipcMain.handle('bili:reply-inbox', async (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().replyInbox(input);
});

ipcMain.handle('bili:ignore-inbox', (event, input) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return getBiliService().ignoreInbox(input);
});

ipcMain.handle('bili:open-panel', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const win = createBiliPanelWindow();
  win.show();
  win.focus();
  return { ok: true };
});

ipcMain.handle('bili:open-settings', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const win = createBiliSettingsWindow();
  win.show();
  win.focus();
  return { ok: true };
});

ipcMain.handle('bili:login', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const win = createBiliLoginWindow();
  win.show();
  win.focus();
  return { ok: true };
});

ipcMain.handle('bili:logout', async (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  await logoutBili();
  return { ok: true };
});

ipcMain.handle('bili:account', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return { ok: true, account: getBiliAuth().status() };
});

ipcMain.handle('bili:open-external', (event, bv) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const id = String(bv || '');
  if (!/^BV[0-9A-Za-z]{10}$/.test(id)) return { ok: false, error: 'bad-bv' };
  shell.openExternal(`https://www.bilibili.com/video/${id}`);
  return { ok: true };
});

ipcMain.on('bili:panel-close', (event) => {
  if (!isTrustedSender(event)) return;
  if (biliPanelWindow && !biliPanelWindow.isDestroyed()) biliPanelWindow.close();
});

ipcMain.on('bili:settings-close', (event) => {
  if (!isTrustedSender(event)) return;
  if (biliSettingsWindow && !biliSettingsWindow.isDestroyed()) biliSettingsWindow.close();
});

// -----------------------------------------------------------------------------
// Phase 3.12：系统托盘
//
// 为什么需要它：窗口没有任务栏/Dock 图标（skipTaskbar + app.dock.hide），
// 一旦隐藏就没有任何入口能把桌宠叫回来 —— 托盘是唯一稳定的「复活」路径。
//
// ⚠️ tray 必须存成模块级变量：Electron 的 Tray 一旦被 GC，图标会凭空消失。
// -----------------------------------------------------------------------------
// -----------------------------------------------------------------------------
// P0：「我的计划」窗口
//
// 与桌宠共用同一份本周 md；这里只做四象限浏览/勾选/改象限，不做富文本编辑。
// 窗口只读得到计划目录，别的路径一律拒绝（见 plan:read 的名字白名单）。
// -----------------------------------------------------------------------------
let planWindow = null;

function openPlanWindow() {
  if (planWindow && !planWindow.isDestroyed()) {
    planWindow.show();
    planWindow.focus();
    return planWindow;
  }

  planWindow = new BrowserWindow({
    width: 980,
    height: 880,
    minWidth: 760,
    minHeight: 660,
    title: '待办',
    show: false,
    backgroundColor: '#eef4fb',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PLAN_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lockLocalWindow(planWindow);
  planWindow.loadFile(PLAN_HTML);
  planWindow.once('ready-to-show', () => planWindow.show());
  planWindow.on('closed', () => {
    planWindow = null;
  });
  return planWindow;
}

function togglePetWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }

  if (mainWindow.isVisible()) {
    // 隐藏前退出输入法友好模式，保证下次显示时是「置顶」状态
    setImeFriendly(false);
    mainWindow.hide();
    console.log('[PromptPet] 托盘：已隐藏桌宠');
    return;
  }

  mainWindow.show();
  startCursorTracking();
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  if (IS_MAC) {
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  console.log('[PromptPet] 托盘：已显示桌宠');
}

// 托盘菜单与 Windows 桌宠右键菜单共用同一套动作，避免两边功能漂移。
function buildAppMenuTemplate() {
  return [
    { label: '显示/隐藏桌宠', click: () => togglePetWindow() },
    { label: '打开工作台大厅', click: () => hall.open() },
    // P0-3：多显示器拖到屏幕边缘会自己跟过去；这个入口是给
    // 「触控板拖不到边」「副屏在上下方且被菜单栏挡住」的人兜底的。
    { label: '移到鼠标所在显示器', click: () => movePetToCursorDisplay() },
    // 每日小结：托盘/右键里永远留一个「随时能看」的入口。
    { label: '今天的小结', click: () => requestDailySummary() },
    { type: 'separator' },
    {
      label: '退出程序',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ];
}

function createTray() {
  if (tray) return tray;

  let image = nativeImage.createEmpty();
  try {
    const iconPath = path.join(__dirname, 'assets', 'icon.png');
    if (fs.existsSync(iconPath)) image = nativeImage.createFromPath(iconPath);
  } catch (err) {
    console.warn('[PromptPet] 托盘图标读取失败：' + err.message);
  }
  if (!image.isEmpty()) {
    // macOS 菜单栏用 18pt 最合适；Windows 托盘是 16px，直接用 16 避免二次缩放发虚
    const traySize = IS_WIN ? 16 : 18;
    image = image.resize({ width: traySize, height: traySize });
  } else {
    console.warn('[PromptPet] 缺少 assets/icon.png，托盘会显示为空白图标');
  }

  tray = new Tray(image);
  tray.setToolTip('Desktop Pet');

  // Windows 用户习惯左键点托盘图标：直接切换桌宠显示/隐藏。
  // macOS 保持原样（菜单栏图标在部分系统版本上可能不绘制）。
  if (IS_WIN) {
    tray.on('click', () => togglePetWindow());
  }
  tray.setContextMenu(Menu.buildFromTemplate(buildAppMenuTemplate()));

  console.log('[PromptPet] 托盘已就绪（右键：显示/隐藏桌宠、退出程序）');
  return tray;
}

// -----------------------------------------------------------------------------
// 全局快捷键兜底（macOS 26 菜单栏兼容）
//
// 背景：macOS 26.6 上，未用 Apple 开发者证书签名的进程创建的 NSStatusItem
//      可能只占位、不绘制内容（本机 Electron 为 adhoc 签名，原生 Swift 测试同样不可见）。
//      托盘对象仍然存在，只是看不见，所以保留 Tray 代码，另加不依赖菜单栏的快捷键：
//        ⌃⌥P  显示 / 隐藏桌宠
//        ⌃⌥Q  退出程序
// 若某台机器上快捷键被占用，register 会返回 false，日志里会给出提示。
// -----------------------------------------------------------------------------
let shortcutsRegistered = false;

function registerGlobalShortcuts() {
  if (shortcutsRegistered) return;
  shortcutsRegistered = true;

  const bindings = [
    ['Control+Alt+P', '显示/隐藏桌宠', () => togglePetWindow()],
    ['Control+Alt+H', '打开工作台大厅', () => hall.open()],
    [
      'Control+Alt+Q',
      '退出程序',
      () => {
        app.isQuitting = true;
        app.quit();
      },
    ],
  ];

  for (const [accelerator, label, handler] of bindings) {
    const ok = globalShortcut.register(accelerator, handler);
    if (ok) {
      console.log(`[PromptPet] 全局快捷键已注册：${accelerator}（${label}）`);
    } else {
      console.warn(`[PromptPet] 全局快捷键注册失败（可能被其他应用占用）：${accelerator}（${label}）`);
    }
  }
}

// -----------------------------------------------------------------------------
// 输入法友好模式（Phase 3.10）
//
// 问题：macOS 的输入法候选词面板是一个独立的系统窗口，层级大约在
//      「弹出菜单」这一档；而我们把桌宠窗口抬到了 'screen-saver'（1000+），
//      于是候选词面板被这块透明全屏窗口整个盖住 —— 看起来就像「被对话框裁掉了」。
//
// 为什么不是 CSS 的锅：
//      候选词面板不是页面里的 DOM，`overflow: hidden`、`z-index`、`filter`
//      都管不到它。CSS 只能决定「插入点（caret）在哪」，决定不了面板画在谁上面。
//
// 做法：输入框获得焦点时把窗口临时降到普通层级（候选词就能浮上来）；
//      失焦/收起气泡时立刻恢复 'screen-saver'，不影响「盖住全屏应用」的设定。
// -----------------------------------------------------------------------------
let imeFriendly = false;

function setImeFriendly(on) {
  // 这是 macOS 专属问题：系统输入法候选词面板是独立窗口，层级低于被抬到
  // 'screen-saver' 的桌宠窗口，会被挡住。Windows 的候选框本身就是顶层窗口，
  // 降层级反而会让桌宠被普通窗口压住，所以直接跳过。
  if (!IS_MAC) return;

  const win = mainWindow;
  if (!win || win.isDestroyed()) return;

  const next = Boolean(on);
  if (next === imeFriendly) return;
  imeFriendly = next;

  if (next) {
    // 注意是 setAlwaysOnTop(false) 而不是换一个更低的具名层级：
    // 普通层级 = 跟用户当前窗口同级，系统输入法面板必然在其之上。
    win.setAlwaysOnTop(false);
    console.log('[PromptPet] 输入法友好模式：开（窗口降为普通层级，候选词可见）');
  } else {
    win.setAlwaysOnTop(true, 'screen-saver');
    // 降层级再抬回去之后，macOS 可能把它从「所有桌面/全屏」里摘掉，补一遍
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    console.log('[PromptPet] 输入法友好模式：关（恢复置顶）');
  }
}

// -----------------------------------------------------------------------------
// Phase 3.18：番茄钟（Pomodoro）—— 计时与防休眠都放在主进程
//
// 为什么计时不在渲染进程做：
//   渲染进程会被节流。窗口被别的应用盖住、或者 macOS 进入 App Nap 之后，
//   setInterval 的间隔会被系统拉长，25 分钟能拖成 30 分钟。
//   主进程的定时器不受页面可见性影响，而且「防休眠」本来就只有主进程能做。
//
// 为什么用「绝对结束时间 endsAt」而不是每秒钟减一次：
//   setInterval 一秒一次，遇到系统睡眠 / 卡顿就会丢 tick，累计误差越滚越大。
//   记下 endsAt，每次 tick 用 endsAt - Date.now() 算剩余，丢多少次 tick 都能自愈；
//   机器睡醒后第一次 tick 也能正确结算（该到点了就直接收尾）。
//
// 状态机：idle → focusing → （自动）resting → idle
//   · focusing 期间 powerSaveBlocker.prevent-app-suspension 生效，系统不会休眠；
//   · resting 期间主动释放 —— 休息就是让人离开电脑，这时候还拦着系统休眠是反效果。
// -----------------------------------------------------------------------------
const POMO_DEFAULT_FOCUS_MS = 25 * 60 * 1000;
const POMO_DEFAULT_REST_MS = 5 * 60 * 1000;

/**
 * 允许用环境变量压缩时长，纯粹给验收 / 自动化测试用：
 *   POMO_FOCUS_MS=5000 POMO_REST_MS=3000 npm start
 * 正常启动不设这两个变量，就是标准的 25 / 5 分钟。
 */
function readDurationEnv(name, fallback) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(Math.max(1000, Math.round(raw)), 180 * 60 * 1000);
}

const POMO_FOCUS_MS = readDurationEnv('POMO_FOCUS_MS', POMO_DEFAULT_FOCUS_MS);
const POMO_REST_MS = readDurationEnv('POMO_REST_MS', POMO_DEFAULT_REST_MS);

const pomo = {
  phase: 'idle', // 'idle' | 'focusing' | 'resting'
  endsAt: 0, // 绝对结束时间（ms），0 表示没在计时
  totalMs: 0, // 本轮总时长，用来算进度 / 给 UI 显示
  tickTimer: 0, // setInterval id
  blockerId: 0, // powerSaveBlocker id，0 表示没有
};

/** 当前快照：渲染进程只认这一个结构，别在两边各算一套 */
function pomoSnapshot() {
  const remainingMs =
    pomo.phase === 'idle' ? 0 : Math.max(0, pomo.endsAt - Date.now());
  return { phase: pomo.phase, remainingMs, totalMs: pomo.totalMs };
}

function pomoBroadcast(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function pomoArmBlocker() {
  if (pomo.blockerId) return;
  try {
    // 'prevent-app-suspension' = 允许屏幕熄灭、但系统不进入睡眠，
    // 正是「人在敲代码、屏幕可以黑、机器别睡」的场景。
    pomo.blockerId = powerSaveBlocker.start('prevent-app-suspension');
    console.log('[PromptPet] 番茄钟：已阻止系统休眠（id=' + pomo.blockerId + '）');
  } catch (err) {
    // 拿不到就算了，计时本身不受影响，只是机器可能会睡
    console.warn('[PromptPet] 番茄钟：阻止系统休眠失败：' + err.message);
    pomo.blockerId = 0;
  }
}

function pomoReleaseBlocker() {
  if (!pomo.blockerId) return;
  try {
    if (powerSaveBlocker.isStarted(pomo.blockerId)) {
      powerSaveBlocker.stop(pomo.blockerId);
    }
  } catch (err) {
    console.warn('[PromptPet] 番茄钟：释放休眠锁失败：' + err.message);
  }
  pomo.blockerId = 0;
  console.log('[PromptPet] 番茄钟：已释放休眠锁');
}

function pomoClearTimer() {
  if (!pomo.tickTimer) return;
  clearInterval(pomo.tickTimer);
  pomo.tickTimer = 0;
}

/** 每秒一次：算剩余、广播给渲染进程，到点就收尾 */
function pomoTick() {
  if (pomo.phase === 'idle') return;
  const snap = pomoSnapshot();
  if (snap.remainingMs <= 0) {
    pomoFinish();
    return;
  }
  pomoBroadcast('pomodoro:tick', snap);
}

/**
 * 一轮结束。
 * 专注结束 → 自动开始 5 分钟休息（番茄钟的标准循环，也对应
 * 「专注结束后切 sleep 图并提示休息」的需求）；
 * 休息结束 → 回到 idle，由渲染进程 updateBaseState() 恢复日常表情。
 */
function pomoFinish() {
  const finished = pomo.phase;
  pomoClearTimer();
  pomoReleaseBlocker();

  if (finished === 'focusing') {
    pomo.phase = 'resting';
    pomo.totalMs = POMO_REST_MS;
    pomo.endsAt = Date.now() + POMO_REST_MS;
    pomo.tickTimer = setInterval(pomoTick, 1000);
    pomoBroadcast('pomodoro:done', {
      finished: 'focusing',
      next: 'resting',
      ...pomoSnapshot(),
    });
    console.log('[PromptPet] 番茄钟：专注结束，自动进入 ' + Math.round(POMO_REST_MS / 1000) + ' 秒休息');
    return;
  }

  pomo.phase = 'idle';
  pomo.endsAt = 0;
  pomo.totalMs = 0;
  pomoBroadcast('pomodoro:done', {
    finished: finished === 'resting' ? 'resting' : 'idle',
    next: 'idle',
    ...pomoSnapshot(),
  });
  console.log('[PromptPet] 番茄钟：休息结束，回到空闲');
}

/** 开始 / 重新开始一轮（再次点同一项 = 从头计时） */
function pomoStart(phase) {
  const next = phase === 'resting' ? 'resting' : 'focusing';

  pomoClearTimer();
  pomo.phase = next;
  pomo.totalMs = next === 'focusing' ? POMO_FOCUS_MS : POMO_REST_MS;
  pomo.endsAt = Date.now() + pomo.totalMs;

  if (next === 'focusing') pomoArmBlocker();
  else pomoReleaseBlocker();

  pomo.tickTimer = setInterval(pomoTick, 1000);

  const snap = pomoSnapshot();
  pomoBroadcast('pomodoro:tick', snap);
  console.log(
    '[PromptPet] 番茄钟：开始' +
      (next === 'focusing' ? '专注' : '休息') +
      '，时长 ' +
      Math.round(pomo.totalMs / 1000) +
      ' 秒'
  );
  return snap;
}

/** 手动停止：立刻回 idle，并让渲染进程恢复日常表情 */
function pomoStop() {
  pomoClearTimer();
  pomoReleaseBlocker();
  pomo.phase = 'idle';
  pomo.endsAt = 0;
  pomo.totalMs = 0;
  const snap = pomoSnapshot();
  pomoBroadcast('pomodoro:tick', snap);
  console.log('[PromptPet] 番茄钟：已停止');
  return snap;
}

function pomoDispose() {
  pomoClearTimer();
  pomoReleaseBlocker();
  pomo.phase = 'idle';
  pomo.endsAt = 0;
  pomo.totalMs = 0;
}

// -----------------------------------------------------------------------------
// IPC ⑦（Phase 3.18）：番茄钟
//   · pomodoro:state   —— 渲染进程启动时问一次当前状态（窗口重开也能续上）
//   · pomodoro:start   —— 开始专注 / 休息
//   · pomodoro:stop    —— 停止计时
// 主进程 → 渲染进程只有两条推送：pomodoro:tick（每秒）/ pomodoro:done（一轮结束）。
// -----------------------------------------------------------------------------
ipcMain.handle('pomodoro:state', (event) => {
  if (!isTrustedSender(event)) return { phase: 'idle', remainingMs: 0, totalMs: 0 };
  return pomoSnapshot();
});

ipcMain.handle('pomodoro:start', (event, phase) => {
  if (!isTrustedSender(event)) return { phase: 'idle', remainingMs: 0, totalMs: 0 };
  return pomoStart(phase);
});

ipcMain.handle('pomodoro:stop', (event) => {
  if (!isTrustedSender(event)) return { phase: 'idle', remainingMs: 0, totalMs: 0 };
  return pomoStop();
});

// -----------------------------------------------------------------------------
// IPC ①：渲染进程通知「鼠标进入 / 离开桌宠」→ 主进程切换穿透
// 这是整个 Phase 1 最关键的一条链路，务必只允许布尔值。
// -----------------------------------------------------------------------------
ipcMain.on('pet:set-ignore-mouse-events', (event, ignore) => {
  if (!isTrustedSender(event)) return;

  const win = mainWindow;
  if (!win) return;

  if (ignore === true) {
    win.setIgnoreMouseEvents(true, { forward: true });
  } else {
    win.setIgnoreMouseEvents(false);
  }
});

// -----------------------------------------------------------------------------
// IPC ①b：从桌宠进入工作台大厅
//   「工作台」按钮走的就是这一条；和 ⌃⌥H、托盘菜单最终都落到 hall.open()。
// -----------------------------------------------------------------------------
ipcMain.on('pet:open-hall', (event) => {
  if (!isTrustedSender(event)) return;
  hall.open();
});

// -----------------------------------------------------------------------------
// Windows：桌宠球右键菜单
//   Windows 没有 macOS 菜单栏，托盘图标又常被折叠进系统托盘溢出区，
//   用户找不到退出入口。这里把托盘菜单原样挂到桌宠右键上。
//   macOS 不弹这个菜单：右键仍然开关气泡，保持原状。
// -----------------------------------------------------------------------------
ipcMain.handle('pet:show-menu', (event) => {
  if (!isTrustedSender(event)) return false;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  Menu.buildFromTemplate(buildAppMenuTemplate()).popup({ window: mainWindow });
  return true;
});

// -----------------------------------------------------------------------------
// IPC ②：渲染进程询问可用的活动区域（= 窗口尺寸），用于拖拽边界限制
// -----------------------------------------------------------------------------
ipcMain.handle('pet:get-bounds', (event) => {
  if (!isTrustedSender(event) || !mainWindow) {
    // P0-3：兜底也不能写死主屏 —— 没有窗口时按「鼠标在哪块屏」回答，
    // 否则副屏上的首帧会按主屏尺寸摆一次，再跳一次。
    let area = screen.getPrimaryDisplay().workArea;
    try {
      const pt = screen.getCursorScreenPoint();
      area = screen.getDisplayNearestPoint(pt).workArea;
    } catch (err) {
      /* 主屏兜底 */
    }
    return { width: area.width, height: area.height };
  }
  const { width, height } = mainWindow.getBounds();
  return { width, height };
});

// -----------------------------------------------------------------------------
// P0-3：跨屏拖拽 / 托盘换屏
//
// 渲染进程只会说「往右越界了」，由主进程判断到底有没有邻屏：
// 显示器拓扑（谁在谁的左边、分辨率多大）是系统信息，不该让渲染进程猜。
// -----------------------------------------------------------------------------
function displayInDirection(direction) {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const bounds = mainWindow.getBounds();
  const from = displayForBounds(bounds);
  const probe = {
    x: Math.round(bounds.x + bounds.width / 2),
    y: Math.round(bounds.y + bounds.height / 2),
  };

  if (direction === 'left') probe.x = Math.round(bounds.x) - 40;
  else if (direction === 'right') probe.x = Math.round(bounds.x + bounds.width) + 40;
  else if (direction === 'up') probe.y = Math.round(bounds.y) - 40;
  else if (direction === 'down') probe.y = Math.round(bounds.y + bounds.height) + 40;
  else return null;

  const next = screen.getDisplayNearestPoint(probe);
  if (!next || String(next.id) === String(from.id)) return null;
  return next;
}

ipcMain.handle('pet:handoff-display', (event, direction) => {
  if (!isTrustedSender(event)) return { ok: false, reason: 'untrusted' };
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, reason: 'no-window' };

  const dir = String(direction || '');
  const next = displayInDirection(dir);
  if (!next) return { ok: false, reason: 'no-neighbor' };

  const size = applyDisplay(next);
  if (!size) return { ok: false, reason: 'move-failed' };
  console.log(`[PromptPet] 跨屏：${dir} → display#${next.id}`);
  return { ok: true, direction: dir, width: size.width, height: size.height };
});

/** 托盘兜底：把宠物挪到鼠标所在的那块屏（键盘/触控板不方便拖到边缘时用） */
function movePetToCursorDisplay() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  let target = screen.getPrimaryDisplay();
  try {
    target = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  } catch (err) {
    /* 主屏兜底 */
  }
  applyDisplay(target);
  mainWindow.show();
  console.log(`[PromptPet] 托盘：已移到 display#${target.id}`);
}

// -----------------------------------------------------------------------------
// IPC ③：把球体直径交给渲染进程，保证命中检测和真实尺寸永远一致
// -----------------------------------------------------------------------------
ipcMain.handle('pet:get-pet-size', (event) => {
  if (!isTrustedSender(event)) return PET_SIZE;
  return PET_SIZE;
});

// -----------------------------------------------------------------------------
// Phase 5：开机自启
//
// 只对打包版开放。开发态（npm start）下 setLoginItemSettings 会把 Electron.app
// 本身注册成登录项，路径指向 node_modules，卸载项目后就是一个坏掉的启动项。
// 所以这里明确返回 supported:false，界面置灰并说明「装成 .app 之后才能设」。
// -----------------------------------------------------------------------------
function isPortableBuild() {
  // electron-builder portable 每次启动会把 exe 解包到新的 %TEMP% 目录，
  // 把 process.execPath 注册成登录项，退出后目标就没了。
  return IS_WIN && Boolean(process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR);
}

function readAutostartState() {
  if (!app.isPackaged) {
    return { supported: false, enabled: false, reason: 'dev' };
  }
  if (isPortableBuild()) {
    return { supported: false, enabled: false, reason: 'portable' };
  }
  try {
    const s = app.getLoginItemSettings();
    return { supported: true, enabled: Boolean(s.openAtLogin), reason: '' };
  } catch (err) {
    return { supported: true, enabled: false, reason: 'error: ' + err.message };
  }
}

ipcMain.handle('pet:autostart-state', (event) => {
  if (!isTrustedSender(event)) return { supported: false, enabled: false, reason: 'untrusted' };
  return readAutostartState();
});

ipcMain.handle('pet:autostart-set', (event, on) => {
  if (!isTrustedSender(event)) return { supported: false, enabled: false, reason: 'untrusted' };
  if (!app.isPackaged) return { supported: false, enabled: false, reason: 'dev' };
  if (isPortableBuild()) return { supported: false, enabled: false, reason: 'portable' };
  try {
    // openAsHidden：macOS 上让应用登录后先静默，不抢当前窗口焦点。
    // 新系统里这一项可能被忽略，但传了不会报错。
    app.setLoginItemSettings({ openAtLogin: on === true, openAsHidden: true });
  } catch (err) {
    console.warn('[PromptPet] 设置开机自启失败：' + err.message);
  }
  // 不信「设置成功」，一律读回真实状态再交给界面
  return readAutostartState();
});

// -----------------------------------------------------------------------------
// Phase 5.1：延时提醒
//
// 调度放在主进程，理由写在 src/reminder.js 顶部：渲染进程后台会被节流，
// 锁屏回来会把积压的定时器一次性补发。
// 这里只负责三件事：解析用户这句话、记进调度器、到点把桌宠叫出来。
// -----------------------------------------------------------------------------
let reminders = null;

function initReminders() {
  if (reminders) return reminders;

  reminders = new ReminderScheduler({
    file: path.join(app.getPath('userData'), 'reminders.json'),
    onFire: (items) => pushReminderFired(items),
  });

  const loaded = reminders.load();
  if (loaded.loaded || (loaded.fired && loaded.fired.length)) {
    console.log(
      '[PromptPet] 提醒已恢复：待触发 ' + loaded.loaded + ' 条' +
        (loaded.fired && loaded.fired.length ? '，过期补发 ' + loaded.fired.length + ' 条' : '')
    );
  }
  return reminders;
}

/** 到点：把桌宠叫出来 + 推给渲染进程；窗口不可见时再补一条系统通知 */
function pushReminderFired(items) {
  if (!Array.isArray(items) || !items.length) return;

  const win = mainWindow;
  const alive = win && !win.isDestroyed() && !win.webContents.isDestroyed();
  const visible = alive && win.isVisible();

  // 工作台打开时桌宠是隐藏的，提醒该把她叫出来（不抢焦点）
  if (alive && !visible) {
    try {
      win.showInactive();
    } catch (err) {
      console.warn('[PromptPet] 提醒时无法显示窗口：' + err.message);
    }
  }

  if (alive) {
    win.webContents.send('pet:reminder', { items });
  }

  // 窗口本来不可见：说明用户可能在全屏应用里，系统通知兜一层底
  if (!visible) {
    try {
      if (Notification.isSupported()) {
        const body = items.map((it) => it.text).join('；');
        new Notification({
          title: 'Desktop Pet 提醒',
          body,
          // Windows 的 toast 用这个图标；macOS 会忽略，走应用自身图标
          icon: path.join(__dirname, 'assets', 'icon.png'),
        }).show();
      }
    } catch (err) {
      console.warn('[PromptPet] 系统通知失败：' + err.message);
    }
  }
}

function reminderListReply() {
  const items = reminders.list();
  if (!items.length) return '没有提醒，桌面很干净。';
  const now = Date.now();
  const lines = items.map((it, i) => (i + 1) + '. ' + formatClock(it.dueAt, now) + ' · ' + it.text);
  return '现在有 ' + items.length + ' 个提醒：\n' + lines.join('\n');
}

/**
 * 一句话进：解析 → 执行 → 回一句人话。
 * 渲染进程只在「句子里含提醒线索」时调用，普通聊天不会走到这里。
 */
function handleReminderTry(rawText) {
  initReminders();

  const parsed = parseReminder(String(rawText == null ? '' : rawText), Date.now());

  if (parsed.kind === 'none') return { matched: false, reply: '' };
  if (parsed.kind === 'ask') return { matched: true, reply: parsed.reply };

  if (parsed.kind === 'list') {
    return { matched: true, reply: reminderListReply() };
  }

  if (parsed.kind === 'cancel-all') {
    const count = reminders.cancelAll();
    return { matched: true, reply: count ? '清空了，' + count + ' 条。' : '本来就没有提醒。' };
  }

  if (parsed.kind === 'cancel') {
    const res = reminders.cancel(parsed.token);
    if (res.ok) return { matched: true, reply: '删了：「' + res.item.text + '」。' };
    if (res.code === 'empty') return { matched: true, reply: '本来就没有提醒。' };
    if (res.code === 'ambiguous') {
      return { matched: true, reply: '要取消哪一个？\n' + reminderListReply() };
    }
    return {
      matched: true,
      reply: parsed.token == null ? '没找到这条提醒。' : '第 ' + parsed.token + ' 个不存在。',
    };
  }

  if (parsed.kind === 'add') {
    const res = reminders.add(parsed.text, parsed.dueAt);
    if (res.ok) {
      const when = parsed.mode === 'clock' ? parsed.human : parsed.human + '后';
      return { matched: true, reply: '行，' + when + '提醒你「' + parsed.text + '」。' };
    }
    if (res.code === 'too-soon') return { matched: true, reply: '至少 10 秒，太短的我来不及。' };
    if (res.code === 'too-far') return { matched: true, reply: '最多记 7 天，再远的我记不住。' };
    if (res.code === 'full') return { matched: true, reply: '手里已经有 20 个提醒了，先取消一个吧。' };
    return { matched: true, reply: '这个提醒没记上，换个说法？' };
  }

  return { matched: false, reply: '' };
}

// -----------------------------------------------------------------------------
// P0：计划文件（本周 md）
//
// 渲染层仍持有一份待办数组当即时视图；落盘走这里，文件才是唯一事实来源。
// IPC 里只传结构化的待办，不传原文，避免把聊天内容顺手写进计划。
// -----------------------------------------------------------------------------
let planService = null;
function getPlanService() {
  if (!planService) planService = new PlanService();
  return planService;
}

// 待办到点提醒：桌宠自己的提醒器只管「记着并叫醒」，这里把有截止的待办
// 挂上去，完成/删除/改期时按 id 撤掉。映射单独存一份，重启后不会重复挂。
function todoReminderFile() {
  return path.join(app.getPath('userData'), 'todo-reminders.json');
}

function readTodoReminderMap() {
  try {
    const raw = JSON.parse(fs.readFileSync(todoReminderFile(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function writeTodoReminderMap(map) {
  try {
    fs.writeFileSync(todoReminderFile(), JSON.stringify(map), 'utf8');
  } catch (err) {
    console.warn('[PromptPet] 待办提醒映射写入失败：' + err.message);
  }
}

// ---------------------------------------------------------------- 计划文件夹监听
// 用户（或工作台 agent）直接改 计划/*.md 时，界面不用重启就能看到。
// 自己写盘也会触发，但广播本身不回写，不会形成环。
let planWatcher = null;
let planWatchedDir = '';
let planWatchTimer = null;

function ensurePlanWatcher(dir) {
  if (!dir) return;
  if (planWatcher && planWatchedDir === dir) return;
  if (planWatcher) {
    try {
      planWatcher.close();
    } catch (err) {
      /* 关不掉就换新的 */
    }
    planWatcher = null;
  }
  planWatchedDir = dir;
  try {
    planWatcher = fs.watch(dir, { persistent: false }, (event, filename) => {
      // 只关心本周计划文件。安排表、归档、.plan-todos 的变化不该触发
      // 「重新读计划并广播」—— 否则勾一次时间块会把内存里刚同步的待办冲掉。
      if (filename && !/^\d{4}-W\d{2}\.md$/.test(String(filename))) return;
      clearTimeout(planWatchTimer);
      planWatchTimer = setTimeout(() => {
        try {
          const res = getPlanService().load();
          if (res && res.ok) {
            syncTodoReminders(res.items);
            broadcastPlan(res.items, { weekKey: res.weekKey, carry: res.carry });
          }
        } catch (err) {
          /* 文件正在被写时读失败，下一次事件再来 */
        }
      }, 400);
    });
  } catch (err) {
    console.warn('[PromptPet] 计划文件夹监听失败：' + err.message);
  }
}

/**
 * 计划变了：把最新列表推给桌宠和「我的计划」窗口，两边不用手动刷新。
 * payload 带 weekKey/carry，接收方才能判断「是不是换周了」，而不是把空列表
 * 当成用户把待办全删了。
 */
function broadcastPlan(items, meta) {
  const payload = Object.assign({ items: Array.isArray(items) ? items : [] }, meta || {});
  for (const w of [mainWindow, planWindow]) {
    if (!w || w.isDestroyed() || w.webContents.isDestroyed()) continue;
    try {
      w.webContents.send('plan:changed', payload);
    } catch (err) {
      /* 窗口正在关，忽略 */
    }
  }
}

// 表达参数：四个旋钮（主动/长度/免打扰/称呼），存 userData/express.json。
// 它只影响「怎么说」，不影响人格；读写都走 IPC，渲染层不直接碰文件。
function expressFile() {
  return path.join(app.getPath('userData'), 'express.json');
}

function readExpress() {
  try {
    return expressParams.normalize(JSON.parse(fs.readFileSync(expressFile(), 'utf8')));
  } catch (err) {
    return expressParams.normalize(null);
  }
}

function writeExpress(patch) {
  const next = expressParams.normalize(Object.assign(readExpress(), patch || {}));
  const file = expressFile();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return next;
}

// —— 邮箱（只读，可连多个账号）——
// 每个账号的授权码进 secret.bin 的 mail:<id> 条目，元信息进 userData/mail.json（v2 的 accounts 列表）。
// 老版单账号的元信息没有 accounts，凭据键正好是 mail:qq —— 迁移时账号 id 继续叫 qq，密文不用搬。
const MAIL_SECRET_KEY = mailAccounts.LEGACY_SECRET_KEY;
// 单账号一次取 12 封；多账号时每个取 8 封，合并后最多 30 封 —— 串行开连接，别撞限流。
const MAIL_LIMIT_SINGLE = 12;
const MAIL_LIMIT_MULTI = 8;
const MAIL_MERGE_CAP = 30;

function mailMetaFile() {
  return path.join(app.getPath('userData'), 'mail.json');
}

function readMailMeta() {
  try {
    return JSON.parse(fs.readFileSync(mailMetaFile(), 'utf8')) || {};
  } catch (err) {
    return {};
  }
}

function writeMailMeta(meta) {
  const file = mailMetaFile();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(meta || {}, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

/** 读 meta + 凭据，顺手把老版单账号迁成 v2（内存里），有账号时落一次盘。 */
function readMailState() {
  const raw = readMailMeta();
  const secrets = readSecretEntries();
  const meta = mailAccounts.migrateMeta(raw, secrets);
  if (!Array.isArray(raw.accounts) && meta.accounts.length) {
    try {
      writeMailMeta(meta);
    } catch (err) {
      /* 迁移写不下也能继续用，下次再试 */
    }
  }
  return { meta: meta, accounts: mailAccounts.connectedAccounts(meta, secrets) };
}

function mailStatus() {
  const state = readMailState();
  const accounts = state.accounts.map((account) => Object.assign(mailAccounts.publicView(account), { connected: true }));
  // 兼容还没升级的渲染层：connected/addressMasked/lastSyncAt 这些旧字段取最近同步的那个账号。
  const latest = state.accounts.slice().sort((a, b) => (b.lastSyncAt || 0) - (a.lastSyncAt || 0))[0] || null;
  const base = {
    connected: accounts.length > 0,
    accounts: accounts,
    maxAccounts: mailAccounts.MAX_ACCOUNTS,
    canAdd: accounts.length < mailAccounts.MAX_ACCOUNTS,
    days: state.meta.days || 7,
  };
  if (!latest) return Object.assign(base, { addressMasked: '', provider: 'qq', host: '' });
  return Object.assign(base, {
    addressMasked: mailService.maskAddress(latest.user),
    days: latest.days,
    provider: latest.provider,
    host: latest.host || '',
    providerLabel: mailService.providerLabel(latest.provider),
    lastSyncAt: latest.lastSyncAt || 0,
    lastCount: latest.lastCount || 0,
  });
}

ipcMain.handle('mail:status', (event) => {
  if (!isTrustedSender(event)) return { connected: false, accounts: [] };
  return mailStatus();
});

ipcMain.handle('mail:test', async (event, cfg) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'io', message: '不允许' };
  return mailService.testConnection(cfg);
});

ipcMain.handle('mail:connect', async (event, cfg) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'io', message: '不允许' };
  const test = await mailService.testConnection(cfg);
  if (!test.ok) return test;
  const v = mailService.validateConfig(cfg);
  if (!v.ok) return { ok: false, code: v.code, message: mailService.textFor(v.code) };
  const state = readMailState();
  const upsert = mailAccounts.upsertAccount(state.meta, {
    user: v.config.user,
    provider: v.config.provider,
    host: v.config.host,
    days: v.config.days,
  });
  if (!upsert.ok) {
    return {
      ok: false,
      code: upsert.code,
      message: upsert.code === 'limit' ? '最多连 ' + mailAccounts.MAX_ACCOUNTS + ' 个邮箱，先断开一个再加' : mailService.textFor(upsert.code),
    };
  }
  const entries = readSecretEntries();
  entries[mailAccounts.secretKeyFor(upsert.account.id)] = JSON.stringify({
    user: v.config.user,
    pass: v.config.pass,
    provider: v.config.provider,
    host: v.config.host,
  });
  if (!writeSecretEntries(entries)) return { ok: false, code: 'io', message: mailService.textFor('io') };
  writeMailMeta(upsert.meta);
  return { ok: true, total: test.total, account: mailAccounts.publicView(upsert.account), status: mailStatus() };
});

ipcMain.handle('mail:disconnect', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false };
  const state = readMailState();
  const wantId = payload && payload.id ? String(payload.id) : '';
  const targets = wantId ? state.meta.accounts.filter((a) => a.id === wantId) : state.meta.accounts;
  const entries = readSecretEntries();
  for (const account of targets) delete entries[mailAccounts.secretKeyFor(account.id)];
  // 老版键只可能在「全部断开」时要清；单独断一个别误删 qq 账号的凭据。
  if (!wantId) delete entries[MAIL_SECRET_KEY];
  writeSecretEntries(entries);
  try {
    const meta = wantId ? mailAccounts.removeAccount(state.meta, wantId).meta : { version: 2, days: state.meta.days, accounts: [] };
    writeMailMeta(meta);
  } catch (err) {
    /* 元信息删不掉不影响断开 */
  }
  return { ok: true, status: mailStatus() };
});

/** 同步一个账号；失败也返回一条带账号信息的结果，方便逐个账号记 lastError。 */
async function syncMailAccount(account, limit) {
  try {
    const res = await mailService.fetchRecent(account, { limit: limit });
    return { account: account, res: res };
  } catch (err) {
    return { account: account, res: { ok: false, code: 'network', message: mailService.textFor('network') } };
  }
}

ipcMain.handle('mail:sync', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'io', message: '不允许' };
  const wantId = payload && payload.id ? String(payload.id) : '';
  const state = readMailState();
  const accounts = wantId ? state.accounts.filter((a) => a.id === wantId) : state.accounts;
  if (!accounts.length) {
    return { ok: false, code: 'auth', message: wantId ? '这个邮箱已经不在列表里了' : '还没有连接邮箱' };
  }
  const limit = accounts.length > 1 ? MAIL_LIMIT_MULTI : MAIL_LIMIT_SINGLE;
  const results = [];
  for (const account of accounts) {
    results.push(await syncMailAccount(account, limit));
  }
  const messages = mailAccounts.mergeFetched(
    results.map((r) => ({ account: r.account, ok: r.res.ok, messages: r.res.messages })),
    MAIL_MERGE_CAP
  );
  const now = Date.now();
  const failures = [];
  for (const r of results) {
    const target = state.meta.accounts.find((a) => a.id === r.account.id);
    if (!target) continue;
    if (r.res.ok) {
      target.lastSyncAt = now;
      target.lastCount = r.res.messages.length;
      target.lastError = '';
    } else {
      target.lastError = r.res.message || mailService.textFor(r.res.code || 'network');
      failures.push({
        id: target.id,
        addressMasked: mailService.maskAddress(target.user),
        code: r.res.code || '',
        message: target.lastError,
      });
    }
  }
  try {
    writeMailMeta(state.meta);
  } catch (err) {
    /* 元信息写不下不影响这次同步 */
  }
  if (!results.some((r) => r.res.ok)) {
    const first = results[0].res;
    return {
      ok: false,
      code: first.code || 'network',
      message: first.message || mailService.textFor('network'),
      failures: failures,
      status: mailStatus(),
    };
  }
  return {
    ok: true,
    count: messages.length,
    messages: messages,
    failures: failures,
    status: mailStatus(),
  };
});

ipcMain.handle('mail:digest', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false };
  const items = payload && Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) return { ok: true, count: 0 };
  const day = new Date().toLocaleDateString('sv-SE');
  try {
    const res = memoryStore.appendMailDrafts(day, items.slice(0, 8), { root: planStore.planRoot() });
    return { ok: true, count: res.count };
  } catch (err) {
    return { ok: false, message: '写不进邮件记录' };
  }
});

// —— 截图 → 待办：只读剪贴板图片，调用本机 mac-ocr，认完立刻删临时文件 ——
function findMacOcr() {
  const candidates = [
    process.env.MAC_OCR_PATH,
    app.isPackaged ? path.join(process.resourcesPath, 'mac-ocr') : '',
    path.join(__dirname, '..', 'vendor', 'mac-ocr', 'mac-ocr'),
    '/opt/homebrew/bin/mac-ocr',
    '/usr/local/bin/mac-ocr',
    path.join(os.homedir(), '.npm-global', 'bin', 'mac-ocr'),
  ].filter(Boolean);
  for (const file of candidates) {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch (err) {
      /* 继续找 */
    }
  }
  try {
    const found = spawnSync('which', ['mac-ocr'], { encoding: 'utf8' });
    const file = String(found.stdout || '').trim();
    if (file) return file;
  } catch (err) {
    /* 没有就没有 */
  }
  return '';
}

ipcMain.handle('shot:read', async (event) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'io', message: '不允许' };
  // Electron 45 起主进程 clipboard 改成 Promise 接口，而且不再有 readImage：
  // 只能先问 has('image/png')，再 read('image/png') 拿 Buffer，自己包成 NativeImage。
  let hasImage = false;
  try {
    hasImage = Boolean(await clipboard.has('image/png'));
  } catch (err) {
    hasImage = false;
  }
  if (!hasImage) {
    return { ok: false, code: 'empty', message: '剪贴板里没有图片，先截一张图' };
  }
  let image = null;
  try {
    const items = await clipboard.read('image/png');
    const item = Array.isArray(items) ? items[0] : items;
    if (item && typeof item.getType === 'function') {
      const blob = await item.getType('image/png');
      let buf = null;
      if (Buffer.isBuffer(blob)) buf = blob;
      else if (blob instanceof Uint8Array) buf = Buffer.from(blob);
      else if (blob && typeof blob.arrayBuffer === 'function') buf = Buffer.from(await blob.arrayBuffer());
      if (buf && buf.length) image = nativeImage.createFromBuffer(buf);
    }
  } catch (err) {
    image = null;
  }
  if (!image || image.isEmpty()) {
    return { ok: false, code: 'empty', message: '剪贴板里没有图片，先截一张图' };
  }
  const bin = findMacOcr();
  if (!bin) {
    // 没有本机 OCR 时把图交回渲染层，由当前模型看一眼；模型不支持图片会自然失败。
    return {
      ok: false,
      code: 'no-ocr',
      message: '这台机器没有本机 OCR，试试让模型读图',
      image: image.toPNG().toString('base64'),
      mime: 'image/png',
    };
  }
  const tmp = path.join(os.tmpdir(), 'pet-shot-' + Date.now() + '.png');
  try {
    fs.writeFileSync(tmp, image.toPNG());
  } catch (err) {
    return { ok: false, code: 'io', message: '读不到剪贴板图片' };
  }
  try {
    const out = spawnSync(bin, [tmp], { encoding: 'utf8', timeout: 25000, maxBuffer: 5 * 1024 * 1024 });
    if (out.status !== 0) return { ok: false, code: 'ocr', message: '这张图没认出字' };
    const text = shotText.clean(out.stdout);
    if (shotText.tooShort(text)) return { ok: false, code: 'empty-text', message: '这张图里没有能读的字' };
    if (shotText.isSensitive(text)) {
      return { ok: false, code: 'sensitive', message: '这张图里有密码或验证码，我不看也不记' };
    }
    return { ok: true, text: text };
  } catch (err) {
    return { ok: false, code: 'ocr', message: '这张图没认出字' };
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch (err) {
      /* 临时文件删不掉不影响结果 */
    }
  }
});

ipcMain.handle('express:get', (event) => {
  if (!isTrustedSender(event)) return expressParams.normalize(null);
  return readExpress();
});

ipcMain.handle('express:set', (event, patch) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (!patch || typeof patch !== 'object') return { ok: false, code: 'patch' };
  try {
    const next = writeExpress(patch);
    // 改完参数后，待办提醒按新的免打扰时段重排一次
    try {
      const cur = planService ? planService.current() : null;
      if (cur && Array.isArray(cur.items)) syncTodoReminders(cur.items);
    } catch (err) {
      /* 提醒重排失败不影响保存 */
    }
    return { ok: true, express: next };
  } catch (err) {
    return { ok: false, code: 'io' };
  }
});

function syncTodoReminders(items) {
  if (!Array.isArray(items)) return;
  const r = initReminders();
  const now = Date.now();
  const expr = readExpress();

  const changes = todoReminders.plan(items, readTodoReminderMap(), now, (due) =>
    expressParams.deferOutOfQuiet(due, expr)
  );
  changes.cancel.forEach((rid) => r.cancel(rid));
  changes.add.forEach((item) => {
    const res = r.add('待办：' + item.text, item.at);
    const entry = changes.next[item.id];
    if (res && res.ok && res.item && entry) entry.rid = res.item.id;
  });
  // 没排上的（比如太多）不要留空 rid，否则下次会以为已经有提醒
  Object.keys(changes.next).forEach((id) => {
    if (!changes.next[id].rid) delete changes.next[id];
  });
  writeTodoReminderMap(changes.next);
}

// 超过 7 天的待办第一次 sync 会被 ReminderScheduler 以 too-far 拒绝。
// 每 6 小时拿当前列表重排一次，进入 7 天窗口后就能自动挂上；也顺便重试
// 「提醒条数已满」的情况。
let todoReminderTick = null;
function ensureTodoReminderTick() {
  if (todoReminderTick) return;
  todoReminderTick = setInterval(() => {
    try {
      if (!planService) return;
      syncTodoReminders(planService.current().items);
    } catch (err) {
      console.warn('[PromptPet] 待办提醒重排失败：' + err.message);
    }
  }, 6 * 3600 * 1000);
  if (todoReminderTick.unref) todoReminderTick.unref();
}

ipcMain.handle('plan:load', (event) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'untrusted' };
  try {
    const res = getPlanService().load();
    if (res && res.ok && res.dir) ensurePlanWatcher(path.join(res.dir, '计划'));
    syncTodoReminders(res.items);
    ensureTodoReminderTick();
    // 每周第一次打开：给上一周补一份周报（本地模板，不调模型）
    if (res.ok) {
      try {
        const now = Date.now();
        weeklyStore.maybeWrite({ root: res.dir, now: now });
        archiveStore.maybeArchive({ root: res.dir, now: now });
        archiveStore.cleanupArchive({ root: res.dir, now: now });
      } catch (err) {
        console.warn('[PromptPet] 周报/归档失败：' + err.message);
      }
    }
    return res;
  } catch (err) {
    console.warn('[PromptPet] 计划读取失败：' + err.message);
    return { ok: false, code: 'io', items: [] };
  }
});


ipcMain.handle('plan:clear-pending', (event) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'untrusted' };
  try {
    const svc = getPlanService();
    const res = svc.clearPending();
    if (res && res.ok) {
      const cur = svc.current() || { items: [] };
      syncTodoReminders(cur.items);
      broadcastPlan(cur.items, { weekKey: cur.weekKey, carry: [] });
    }
    return res;
  } catch (err) {
    console.warn('[PromptPet] 清空计划失败：' + err.message);
    return { ok: false, code: 'io' };
  }
});

ipcMain.handle('plan:save', (event, todos, deletes) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'untrusted' };
  try {
    const res = getPlanService().save(todos, deletes);
    if (res && res.ok) {
      syncTodoReminders(res.items);
      broadcastPlan(res.items, { weekKey: res.weekKey });
    }
    return res;
  } catch (err) {
    console.warn('[PromptPet] 计划写入失败：' + err.message);
    return { ok: false, code: 'io' };
  }
});

ipcMain.handle('journal:write', (event, summary) => {
  if (!isTrustedSender(event)) return { ok: false };
  const src = summary && typeof summary === 'object' ? summary : {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(src.date || '') ? src.date : '';
  const weekday = typeof src.weekday === 'string' ? src.weekday.slice(0, 4) : '';
  const rows = Array.isArray(src.rows)
    ? src.rows
        .filter((r) => r && typeof r.label === 'string' && r.value != null)
        .slice(0, 20)
        .map((r) => ({ label: r.label.slice(0, 20), value: String(r.value).slice(0, 120) }))
    : [];
  try {
    const res = journalStore.writeDaily({ date: date, weekday: weekday, rows: rows });
    // 每次写日记顺手做一次清理：文件不多，成本可以忽略
    journalStore.cleanup();
    return res;
  } catch (err) {
    console.warn('[PromptPet] 日记写入失败：' + err.message);
    return { ok: false, code: 'io' };
  }
});

// 「今天」窗口要显示的小结数字由桌宠渲染层随打开请求带过来：
// 主进程不碰 localStorage，窗口只读这份缓存。
let todaySummary = null;

ipcMain.handle('plan:open', (event, summary) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (summary && typeof summary === 'object') {
    todaySummary = {
      date: typeof summary.date === 'string' ? summary.date.slice(0, 10) : '',
      weekday: typeof summary.weekday === 'string' ? summary.weekday.slice(0, 4) : '',
      rows: Array.isArray(summary.rows)
        ? summary.rows
            .filter((r) => r && typeof r.label === 'string' && r.value != null)
            .slice(0, 12)
            .map((r) => ({
              label: String(r.label).slice(0, 20),
              value: String(r.value).slice(0, 120),
              tone: r.tone === 'up' || r.tone === 'down' || r.tone === 'mute' ? r.tone : '',
            }))
        : [],
    };
  }
  openPlanWindow();
  return { ok: true };
});

ipcMain.handle('plan:summary', (event) => {
  if (!isTrustedSender(event)) return { ok: false, summary: null };
  return { ok: true, summary: todaySummary };
});

ipcMain.handle('journal:day', (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  try {
    const paths = getPlanService().ensure();
    return journalStore.readDay(null, { root: paths.root });
  } catch (err) {
    console.warn('[PromptPet] 日记读取失败：' + err.message);
    return { ok: false };
  }
});

ipcMain.handle('journal:note', (event, text) => {
  if (!isTrustedSender(event)) return { ok: false };
  try {
    const paths = getPlanService().ensure();
    return journalStore.writeNote(null, String(text == null ? '' : text), { root: paths.root });
  } catch (err) {
    console.warn('[PromptPet] 随手记写入失败：' + err.message);
    return { ok: false, code: 'io' };
  }
});

/** 计划目录下的 md 列表；kind 只认 plans / journal / memory */
function planDirFor(kind) {
  const paths = getPlanService().ensure();
  if (kind === 'journal') return paths.journal;
  if (kind === 'memory') return paths.memory;
  if (kind === 'archive') return paths.archive;
  return paths.plans;
}

const PLAN_REL_RE = /^[^/\\]+(?:\/[^/\\]+)*\.md$/;

const WEEKLY_OBS_START = '<!-- pet:obs:start -->';
const WEEKLY_OBS_END = '<!-- pet:obs:end -->';

ipcMain.handle('weekly:trend', (event) => {
  if (!isTrustedSender(event)) return { ok: false, points: [] };
  try {
    const root = planStore.planRoot();
    const dir = path.join(root, '日记');
    const list = [];
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      names = [];
    }
    for (const name of names) {
      const m = /^(\d{4}-W\d{2})-周报\.md$/.exec(name);
      if (!m) continue;
      let text = '';
      try {
        text = fs.readFileSync(path.join(dir, name), 'utf8');
      } catch (err) {
        continue;
      }
      const hit = /完成\s*(\d+)\s*\/\s*(\d+)（(\d+)%）/.exec(text);
      if (!hit) continue;
      list.push({ week: m[1], done: Number(hit[1]), total: Number(hit[2]), pct: Number(hit[3]) });
    }
    list.sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0));
    return { ok: true, points: list.slice(-8) };
  } catch (err) {
    return { ok: false, points: [] };
  }
});

ipcMain.handle('weekly:pending', (event, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  try {
    const root = planStore.planRoot();
    const now = Date.now();
    const prevKey = planStore.isoWeekKey(new Date(now - 7 * 86400000));
    const file = path.join(root, '日记', prevKey + '-周报.md');
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      return { ok: false, code: 'missing' };
    }
    if (text.includes(WEEKLY_OBS_START)) return { ok: false, code: 'done' };

    const start = planStore.weekStart(prevKey);
    const digests = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(start.getTime() + i * 86400000);
      const pad = (n) => (n < 10 ? '0' + n : String(n));
      const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      const r = memoryStore.readDigest(day, { root: root, model: model });
      if (r && r.text) digests.push({ day: day, text: r.text });
    }
    return { ok: true, week: prevKey, file: file, report: text, digests: digests };
  } catch (err) {
    return { ok: false, code: 'io' };
  }
});

ipcMain.handle('weekly:observe', (event, week, text) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (typeof week !== 'string' || !/^\d{4}-W\d{2}$/.test(week)) return { ok: false, code: 'week' };
  const body = String(text == null ? '' : text).trim().slice(0, 500);
  if (!body) return { ok: false, code: 'text' };
  try {
    const root = planStore.planRoot();
    const file = path.join(root, '日记', week + '-周报.md');
    const old = fs.readFileSync(file, 'utf8');
    if (old.includes(WEEKLY_OBS_START)) return { ok: false, code: 'done' };
    const block = WEEKLY_OBS_START + '\n' + body + '\n' + WEEKLY_OBS_END + '\n';
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, old.replace(/\n*$/, '\n') + '\n' + block, 'utf8');
    fs.renameSync(tmp, file);
    if (planWindow && !planWindow.isDestroyed()) planWindow.webContents.send('plan:schedule-changed');
    return { ok: true, file: file };
  } catch (err) {
    return { ok: false, code: 'io' };
  }
});

// 「我的计划」窗口没有模型上下文，用最近一次记忆读写带上的模型。
let lastMemoryModel = '';
function noteMemoryModel(model) {
  if (typeof model === 'string' && model.trim()) {
    lastMemoryModel = model.trim();
    return lastMemoryModel;
  }
  // 没带模型（例如「我的计划」窗口）就以当前激活模型为准
  try {
    const active = getModelStore().getActive();
    if (active && active.id) lastMemoryModel = active.id;
  } catch (err) {
    /* 模型仓库还没起来 */
  }
  return lastMemoryModel;
}

ipcMain.handle('memory:list', (event) => {
  if (!isTrustedSender(event)) return { ok: false, items: [] };
  const root = planStore.planRoot();
  const model = noteMemoryModel('');
  // 打开记忆页时顺手清一次 180 天前的每日摘要；周报和月报不动。
  try {
    memoryStore.cleanupDigests({ root: root, model: model, keepDays: 180 });
    memoryStore.cleanupMail({ root: root, keepDays: 180 });
  } catch (err) {
    /* 清理失败不影响浏览 */
  }
  const items = memoryStore.listDigests({ root: root, model: model, limit: 60 }).map((item) => {
    const r = memoryStore.readDigest(item.day, { root: root, model: model });
    return { day: item.day, text: r && r.text ? r.text : '' };
  });
  const prof = memoryStore.readProfile({ root: root, model: model });
  return {
    ok: true,
    model: model,
    items: items,
    profile: { text: (prof && prof.text) || '', auto: memoryStore.readProfileAuto({ root: root, model: model }) },
  };
});

ipcMain.handle('memory:day', (event, day, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, code: 'day' };
  return memoryStore.readDigest(day, { root: planStore.planRoot(), model: model });
});

ipcMain.handle('memory:digest', (event, day, text, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, code: 'day' };
  if (typeof text !== 'string') return { ok: false, code: 'text' };
  return memoryStore.writeDigest(day, text, { root: planStore.planRoot(), model: model });
});

ipcMain.handle('memory:digest-delete', (event, day, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, code: 'day' };
  return memoryStore.deleteDigest(day, { root: planStore.planRoot(), model: model });
});

ipcMain.handle('memory:digest-clear', (event, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  return memoryStore.clearDigests({ root: planStore.planRoot(), model: model });
});

ipcMain.handle('memory:profile-get', (event, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  const root = planStore.planRoot();
  const res = memoryStore.readProfile({ root: root, model: model });
  return { ok: res.ok, text: res.text, auto: memoryStore.readProfileAuto({ root: root, model: model }) };
});

ipcMain.handle('memory:profile-set', (event, text, source, model) => {
  if (!isTrustedSender(event)) return { ok: false };
  model = noteMemoryModel(model);
  if (typeof text !== 'string') return { ok: false, code: 'text' };
  const root = planStore.planRoot();
  const res = memoryStore.writeProfile(text, { root: root, model: model });
  // source==='auto' 时才记「自动写的版本」；人改的（'user'）不盖章，
  // 这样下一次自动整理会发现文件 ≠ 自动版本，就不覆盖。
  if (res.ok && source === 'auto') memoryStore.writeProfileAuto(res.text, { root: root, model: model });
  if (res.ok && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('memory:profile-changed', { text: res.text, model: model });
  }
  return res;
});

ipcMain.handle('plan:files', (event, kind) => {
  if (!isTrustedSender(event)) return { ok: false, items: [] };
  try {
    const dir = planDirFor(kind);
    const items = [];
    // 归档会按月份分子目录（归档/计划/YYYY-MM/），这里递归一遍，最多两层。
    const walk = (base, rel) => {
      fs.readdirSync(base).forEach((name) => {
        const full = path.join(base, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) {
          walk(full, rel ? rel + '/' + name : name);
          return;
        }
        if (!/\.md$/.test(name)) return;
        items.push({ name: rel ? rel + '/' + name : name, mtime: st.mtimeMs });
      });
    };
    walk(dir, '');
    items.sort((a, b) => b.mtime - a.mtime);
    return { ok: true, dir: dir, items: items };
  } catch (err) {
    console.warn('[PromptPet] 计划目录读取失败：' + err.message);
    return { ok: false, items: [] };
  }
});

// 周安排：模型排好的时间表落到「计划/安排-YYYY-Www.md」，大窗「计划」页能直接翻。
ipcMain.handle('pet:alert', (event, text) => {
  if (!isTrustedSender(event)) return { ok: false };
  const body = String(text || '').slice(0, 500);
  if (!body) return { ok: false };
  const win = hall.window;
  if (win && !win.isDestroyed()) win.webContents.send('pet:hall-alert', body);
  return { ok: true, hall: !!(win && !win.isDestroyed()) };
});

ipcMain.handle('plan:read-schedule', (event, weekKey) => {
  if (!isTrustedSender(event)) return { ok: false };
  const key = String(weekKey || '');
  if (!/^\d{4}-W\d{2}$/.test(key)) return { ok: false, code: 'week' };
  try {
    const dir = planStore.planPaths(planStore.planRoot()).plans;
    const file = path.join(dir, '安排-' + key + '.md');
    if (!fs.existsSync(file)) return { ok: false, code: 'missing' };
    return { ok: true, text: fs.readFileSync(file, 'utf8') };
  } catch (err) {
    return { ok: false, code: 'read' };
  }
});

ipcMain.handle('plan:schedule-sync', (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (planWindow && !planWindow.isDestroyed()) planWindow.webContents.send('plan:schedule-changed');
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('plan:schedule-changed');
  return { ok: true };
});

ipcMain.handle('plan:write-schedule', (event, weekKey, text) => {
  if (!isTrustedSender(event)) return { ok: false };
  const key = String(weekKey || '');
  if (!/^\d{4}-W\d{2}$/.test(key)) return { ok: false, code: 'week' };
  const body = String(text || '').slice(0, 20000);
  if (!body.trim()) return { ok: false, code: 'empty' };
  try {
    const dir = planStore.planPaths(planStore.planRoot()).plans;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, '安排-' + key + '.md');
    const countDone = (raw) => (String(raw).match(/^\s*-\s*\[[xX]\]/gm) || []).length;
    const doneBefore = fs.existsSync(file) ? countDone(fs.readFileSync(file, 'utf8')) : 0;
    if (fs.existsSync(file)) {
      const archDir = path.join(dir, '归档', '安排');
      fs.mkdirSync(archDir, { recursive: true });
      // 一天最多留一份备份：勾选/改字会频繁保存，不再每次都复制。
      const day = new Date().toLocaleDateString('sv-SE');
      const backup = path.join(archDir, '安排-' + key + '-' + day + '.md');
      if (!fs.existsSync(backup)) fs.copyFileSync(file, backup);
    }
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, body, 'utf8');
    fs.renameSync(tmp, file);
    const payload = countDone(body) > doneBefore ? { celebrate: true } : {};
    if (planWindow && !planWindow.isDestroyed()) planWindow.webContents.send('plan:schedule-changed', payload);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('plan:schedule-changed', payload);
    return { ok: true, file: file };
  } catch (err) {
    return { ok: false, code: 'io' };
  }
});

ipcMain.handle('plan:read', (event, kind, name) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (typeof name !== 'string' || !PLAN_REL_RE.test(name)) return { ok: false, code: 'name' };
  try {
    const dir = planDirFor(kind);
    const file = path.join(dir, name);
    const resolved = path.resolve(file);
    if (resolved !== path.resolve(dir) && !resolved.startsWith(path.resolve(dir) + path.sep)) {
      return { ok: false, code: 'path' };
    }
    if (!fs.existsSync(file)) return { ok: false, code: 'missing' };
    return { ok: true, text: fs.readFileSync(file, 'utf8'), file: file };
  } catch (err) {
    return { ok: false, code: 'io' };
  }
});

// 从「本周安排」栏叫桌宠来排：把请求转给主窗口的渲染层
ipcMain.handle('plan:open-picker', (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('plan:open-picker');
  return { ok: true };
});

ipcMain.handle('plan:reveal', (event) => {
  if (!isTrustedSender(event)) return { ok: false, code: 'untrusted' };
  try {
    const cur = getPlanService().ensure();
    shell.showItemInFolder(cur.plans);
    return { ok: true, file: cur.plans, dir: cur.root };
  } catch (err) {
    console.warn('[PromptPet] 打开计划文件夹失败：' + err.message);
    return { ok: false, code: 'io' };
  }
});

ipcMain.handle('pet:reminder-try', (event, text) => {
  if (!isTrustedSender(event)) return { matched: false, reply: '' };
  try {
    return handleReminderTry(text);
  } catch (err) {
    console.warn('[PromptPet] 提醒处理失败：' + err.message);
    return { matched: true, reply: '提醒这块出了点问题，再试一次？' };
  }
});

ipcMain.handle('pet:reminder-list', (event) => {
  if (!isTrustedSender(event)) return [];
  initReminders();
  return reminders.list();
});

// -----------------------------------------------------------------------------
// Phase 5：系统电源事件
//
// 桌宠自己的睡眠是「60 秒没交互」推断出来的，但锁屏、合盖、系统休眠这些
// 是系统知道而页面不知道的：锁屏了还睁着眼睛、或者在锁屏界面背后念台词，
// 都是明显的「假」。这里把它们转成一条 pet:power 推给渲染进程。
// -----------------------------------------------------------------------------
let powerEventsBound = false;

function pushPowerEvent(kind) {
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;
  if (win.webContents.isDestroyed()) return;
  win.webContents.send('pet:power', { kind, at: Date.now() });
  console.log('[PromptPet] 电源事件：' + kind);
}

function bindPowerEvents() {
  if (powerEventsBound) return;
  powerEventsBound = true;

  // macOS / Windows 都支持；Linux 上部分事件不会触发，绑了也无害
  powerMonitor.on('lock-screen', () => pushPowerEvent('lock'));
  powerMonitor.on('unlock-screen', () => pushPowerEvent('unlock'));
  powerMonitor.on('suspend', () => pushPowerEvent('suspend'));
  powerMonitor.on('resume', () => {
    pushPowerEvent('resume');
    // 休眠期间 setTimeout 是停的，醒来先把已过期的提醒补发掉，
    // 不等系统慢慢把积压的定时器排到队首
    if (reminders) reminders.scheduleAll();
  });
}

// -----------------------------------------------------------------------------
// IPC ④（Phase 2 新增）：让窗口获得焦点
// 气泡打开时调用，好处有两个：
//   ① 键盘输入可以直接进输入框，不用先点一下；
//   ② 用户点桌面别处会让窗口失焦 -> 渲染进程收到 blur -> 自动收起气泡，
//      这就是「点击气泡外部关闭」的实现方式（穿透状态下窗口收不到那次点击，
//      只能靠失焦来感知）。
// -----------------------------------------------------------------------------
// 渲染进程：输入框聚焦/失焦 → 临时降/升窗口层级（见上面的说明）
ipcMain.on('pet:set-ime-friendly', (event, on) => {
  if (!isTrustedSender(event)) return;
  setImeFriendly(on === true);
});

ipcMain.on('pet:focus-window', (event) => {
  if (!isTrustedSender(event) || !mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  mainWindow.webContents.focus();
});

// -----------------------------------------------------------------------------
// Phase 3.21：剪贴板监听（智能吐槽）
//
// 为什么用「主进程定时轮询」而不是渲染进程的 copy 事件：
//   ① 渲染进程是 file:// 页面，document 上的 copy 事件只覆盖「本页面内」的复制，
//      用户在 VS Code / 终端里复制根本不会冒泡到这里；
//   ② 主进程的 clipboard 模块读的是系统剪贴板，程序在后台也能读到；
//   ③ 轮询间隔 3 秒、每次只读一段文本，开销可以忽略（比监听键盘钩子安全得多，
//      也不需要考虑 macOS 的辅助功能授权）。
//
// 为什么默认「不启动」，等渲染进程说一声：
//   用户在设置里关掉吐槽之后，就不该再每 3 秒读一次剪贴板 —— 那是隐私边界。
//   renderer 初始化时会按 localStorage 发一次 clipboard:set-watch。
// -----------------------------------------------------------------------------
const CLIP_POLL_MS = 3000;
/** 超过这个长度的「代码感」文本才吐槽，短片段不打扰 */
const CLIP_CODE_MIN_CHARS = 500;
/** 一篇文章 / 一整个文件粘进来时不吐槽（她也不想读 20000 字） */
const CLIP_SKIP_TOO_LONG = 20000;
/** 记住最近多少条已吐槽内容（同一个报错不重复触发） */
const CLIP_SEEN_LIMIT = 30;

/** 报错关键词：用户点名的 Error / Exception / Warning / undefined 都在里面 */
const CLIP_ERROR_RE =
  /\b(error|exception|warning|traceback|undefined|cannot read|is not a function|failed to)\b/i;

/**
 * 「像代码」的粗判：不追求准确，只要能把「复制一大段源码 / 日志」和
 * 「复制一大段散文」区分开就行。宁可漏判，也别把人家的小说当代码吐槽。
 */
const CLIP_CODE_RE =
  /(\bfunction\b|\bconst\b|\blet\b|\bclass\b|\bimport\b|\bexport\b|\bdef\b|\bpublic\b|=>|<\/?[a-z][\w-]*>|\{\s*$|;\s*$)/im;

const clipWatch = {
  timer: 0,
  /** 上一轮异步读取还没回来（防止两轮交错） */
  busy: false,
  /** 是否已经记下「启动时剪贴板里本来是什么」（异步播种完成前不判断） */
  seeded: false,
  /** 上一次读到的原文：剪贴板没变就整段跳过，连正则都不跑 */
  lastText: '',
  /** 我们自己写进剪贴板的内容（点「复制」按钮），不能反过来吐槽自己 */
  selfWritten: '',
  /** 最近吐槽过的指纹（FIFO）：同一段报错只逗她一次 */
  seen: [],
};

/**
 * 判断一段剪贴板文本值不值得吐槽。
 * @param {string} text
 * @returns {'error'|'code'|null} null = 不打扰
 */
function classifyClipboard(text) {
  const raw = typeof text === 'string' ? text : '';
  const trimmed = raw.trim();
  // 太短：多半是 sk-xxx、一个变量名、一句话，没什么好吐槽的
  if (trimmed.length < 12) return null;
  if (trimmed.length > CLIP_SKIP_TOO_LONG) return null;

  if (CLIP_ERROR_RE.test(trimmed)) return 'error';
  if (trimmed.length > CLIP_CODE_MIN_CHARS && CLIP_CODE_RE.test(trimmed)) return 'code';
  return null;
}

/** 指纹：种类 + 长度 + 开头 120 字。不存原文，避免把用户的代码留在内存里 */
function clipFingerprint(kind, text) {
  return kind + '|' + text.length + '|' + text.slice(0, 120);
}

/**
 * 读剪贴板。
 * Electron 45 起主进程的 clipboard 变成了 Promise 接口（readText 返回 Promise），
 * 旧版本是同步返回字符串。两种都得能用，否则新版本上「监听」会永远读到 ''。
 */
async function readClipboardText() {
  try {
    const value = clipboard.readText();
    const text = value && typeof value.then === 'function' ? await value : value;
    return typeof text === 'string' ? text : '';
  } catch (err) {
    // 少数情况下（剪贴板被别的程序独占）读取会抛错，当作空内容即可
    return '';
  }
}

/** 写剪贴板，同样兼容同步 / Promise 两种实现 */
async function writeClipboardText(text) {
  try {
    const value = clipboard.writeText(text);
    if (value && typeof value.then === 'function') await value;
    return true;
  } catch (err) {
    return false;
  }
}

async function clipPollOnce() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // 异步读可能要几十毫秒：上一轮还没回来就跳过，避免两次 poll 交错时重复推送
  if (!clipWatch.seeded || clipWatch.busy) return;

  clipWatch.busy = true;
  let text = '';
  try {
    text = await readClipboardText();
  } finally {
    clipWatch.busy = false;
  }

  if (text === clipWatch.lastText) return; // 没变，什么都不做
  clipWatch.lastText = text;

  if (!text || text === clipWatch.selfWritten) return;

  const kind = classifyClipboard(text);
  if (!kind) return;

  const fp = clipFingerprint(kind, text);
  if (clipWatch.seen.indexOf(fp) !== -1) return; // 同一个报错，不再逗第二次

  clipWatch.seen.push(fp);
  if (clipWatch.seen.length > CLIP_SEEN_LIMIT) clipWatch.seen.shift();

  // 只截前 2000 字给渲染进程：渲染侧只用它挑台词，不需要全文
  mainWindow.webContents.send('clipboard:hint', {
    kind,
    text: text.slice(0, 2000),
    at: Date.now(),
  });
  console.log(
    '[PromptPet] 剪贴板命中（' + kind + '）：' + text.length + ' 字'
  );
}

function clipWatchStart() {
  if (clipWatch.timer) return;
  // 启动时先记下当前内容：开机前就躺在剪贴板里的东西不算「你刚复制」，
  // 否则每次启动都会先被吐槽一次，很吵。
  // 读取是异步的，所以先标记「还没播种」，播种完成前的 poll 一律跳过。
  clipWatch.seeded = false;
  readClipboardText().then((text) => {
    clipWatch.lastText = text;
    clipWatch.selfWritten = text;
    clipWatch.seeded = true;
  });
  clipWatch.timer = setInterval(clipPollOnce, CLIP_POLL_MS);
  console.log('[PromptPet] 剪贴板监听：已开启（每 ' + CLIP_POLL_MS / 1000 + ' 秒一次）');
}

function clipWatchStop() {
  if (!clipWatch.timer) return;
  clearInterval(clipWatch.timer);
  clipWatch.timer = 0;
  console.log('[PromptPet] 剪贴板监听：已关闭');
}

// -----------------------------------------------------------------------------
// IPC ⑤（Phase 3 新增）：把文本写进系统剪贴板
// 给气泡里「一键复制」用。之所以放在主进程：
//   renderer 里 navigator.clipboard 依赖「安全上下文」，file:// 页面不保证可用；
//   主进程的 clipboard 模块永远可用，且这里不涉及任何文件/网络权限，
//   暴露面只是「把一段字符串放进剪贴板」。
// 只接受字符串（用 handle 返回布尔值，渲染进程可以据此给出「已复制」反馈）。
// -----------------------------------------------------------------------------
ipcMain.handle('pet:copy-text', async (event, text) => {
  if (!isTrustedSender(event)) return false;
  if (typeof text !== 'string') return false;

  const ok = await writeClipboardText(text);
  if (!ok) return false;

  // Phase 3.21：记一笔「这是我们自己写的」。
  // 否则用户点一下回答下面的「复制」，3 秒后就会被吐槽「又写 Bug 了？」——
  // 那是她刚说的话，不是用户的 Bug。
  // 写完之后回读一次：系统可能对换行 / 富文本做归一化，直接比对原文会漏水。
  const back = await readClipboardText();
  clipWatch.selfWritten = back;
  clipWatch.lastText = back;
  return true;
});

// -----------------------------------------------------------------------------
// IPC ⑥（Phase 3 新增）：渲染进程报告自己的运行环境，只往终端打日志
// 用途：确认 file:// 页面下 localStorage 到底能不能用（key 就存在那里）。
//   ——如果不能用，保存 key 会失败，而失败必须能在终端里立刻看到，
//     而不是变成一个「保存了但一重启就没了」的谜案。
// -----------------------------------------------------------------------------
ipcMain.on('pet:renderer-ready', (event, info) => {
  if (!isTrustedSender(event)) return;
  const i = info && typeof info === 'object' ? info : {};
  console.log(
    '[PromptPet] 渲染进程就绪：' +
      'localStorage=' +
      (i.localStorage ? '可用' : '❌ 不可用') +
      '，已有 API key=' +
      (i.hasKey ? '是' : '否') +
      '，CSP connect-src=' +
      (i.cspConnect || '(未读取)')
  );
});

// -----------------------------------------------------------------------------
// IPC ⑧（Phase 3.21）：开关剪贴板监听
//   由渲染进程按 localStorage 里的设置决定 —— 关掉之后主进程立刻停止读剪贴板，
//   而不是「继续读、读到了再丢掉」（那样隐私上说不通）。
// -----------------------------------------------------------------------------
ipcMain.on('clipboard:set-watch', (event, on) => {
  if (!isTrustedSender(event)) return;
  if (on === true) clipWatchStart();
  else clipWatchStop();
});

// -----------------------------------------------------------------------------
// P0-4：状态落盘（userData/state.json）+ Key 加密 + 人格导出/导入
//
// 为什么这些必须在主进程：
//   · 只有主进程能写「缓存清不掉」的目录（app.getPath('userData')）；
//   · 只有主进程能用 safeStorage（macOS 钥匙串 / Windows DPAPI）；
//   · 只有主进程能弹系统保存/打开对话框。
//
// 写盘策略：
//   渲染进程的 state-store 先攒 120ms 合并一次，这里再兜一层 200ms，
//   并且整体原子写（.tmp → rename）—— 断电不会留下半个 JSON。
// -----------------------------------------------------------------------------
const STATE_FILE_VERSION = 1;

function stateFilePath() {
  return path.join(app.getPath('userData'), 'state.json');
}

function secretFilePath() {
  return path.join(app.getPath('userData'), 'secret.bin');
}

function readStateFile() {
  return getStateFileStore().read();
}

let stateFileStore = null;

function getStateFileStore() {
  if (!stateFileStore) stateFileStore = createStateFileStore(stateFilePath());
  return stateFileStore;
}

let stateWriteTimer = null;
let statePending = null;

function writeStateNow(payload) {
  return getStateFileStore().write(payload);
}

function scheduleStateWrite(payload) {
  statePending = payload;
  if (stateWriteTimer) return;
  stateWriteTimer = setTimeout(() => {
    stateWriteTimer = null;
    const next = statePending;
    statePending = null;
    if (next) writeStateNow(next);
  }, 200);
  if (typeof stateWriteTimer.unref === 'function') stateWriteTimer.unref();
}

/** 退出前把还没落盘的那一份写掉（state-store 会先 flush 一次） */
function flushStateWrite() {
  if (stateWriteTimer) {
    clearTimeout(stateWriteTimer);
    stateWriteTimer = null;
  }
  if (statePending) {
    const next = statePending;
    statePending = null;
    writeStateNow(next);
  }
}

// 同步读：preload 启动时调一次，之后渲染进程所有读取都是查内存表。
ipcMain.on('pet-state:read', (event) => {
  if (!isTrustedSender(event)) {
    event.returnValue = null;
    return;
  }
  event.returnValue = readStateFile();
});

ipcMain.on('pet-state:write', (event, payload) => {
  if (!isTrustedSender(event)) return;
  if (!payload || typeof payload !== 'object') return;
  scheduleStateWrite({
    version: STATE_FILE_VERSION,
    data: payload.data && typeof payload.data === 'object' ? payload.data : {},
    removed: Array.isArray(payload.removed) ? payload.removed : [],
    updatedAt: Date.now(),
  });
});

// --- API Key：safeStorage 加密 -------------------------------------------------

// 本地密钥惰性派生：启动时不碰它，也就不会阻塞启动。
let localSecretKey = null;
function getLocalSecretKey() {
  if (!localSecretKey) {
    localSecretKey = secretStore.deriveKey(secretStore.machineMaterial());
  }
  return localSecretKey;
}

/** 只判断「有没有存过」，不解密 —— 启动时用它，避免触发任何系统授权弹窗 */
function hasAnySecretFile() {
  try {
    return fs.statSync(secretFilePath()).size > 0;
  } catch (err) {
    return false;
  }
}

// --- 多条目 API Key -------------------------------------------------------------
//
// secret.bin 里存的是密文，明文是一个 JSON：
//   { "v": 2, "entries": { "model:ds": "sk-...", "model:m_xxx": "sk-..." } }
//
// 为什么改成多条目：每个模型条目有自己的 Key，不能互相覆盖。
// 旧版本存的是「单个 Key 的密文」，读到时包成 entries.legacy，
// 再由 ensureSecretMigration() 搬到 model:ds（幂等，跑两次结果一样）。

const SECRET_DEFAULT_NAME = `model:${modelRegistry.DEFAULT_MODEL_ID}`;

// 解密失败和「文件不存在」必须分开：前者如果当成空表继续写，会把其它模型
// 的 Key 全部覆盖掉（新密文里只剩刚写的那一把）。
let secretReadFailed = false;

/** 把 secret.bin 解密成明文 JSON 文本；读不到返回 '' */
function readSecretText() {
  let buf;
  secretReadFailed = false;
  try {
    buf = fs.readFileSync(secretFilePath());
  } catch (err) {
    if (err.code !== 'ENOENT') secretReadFailed = true;
    return '';
  }

  // ① 新格式：本地 AES-GCM，与签名无关，不弹窗
  if (secretStore.isLocalFormat(buf)) {
    try {
      return secretStore.decryptLocal(buf, getLocalSecretKey());
    } catch (err) {
      // 主文件坏了先试上一版备份：secret.bin.bak 是上一次原子写的旧密文。
      try {
        const bak = fs.readFileSync(secretFilePath() + '.bak');
        if (secretStore.isLocalFormat(bak)) {
          const text = secretStore.decryptLocal(bak, getLocalSecretKey());
          secretReadFailed = false;
          console.warn('[PromptPet] secret.bin 解不开，已回退到上一版备份');
          return text;
        }
      } catch (bakErr) {
        /* 没有备份 */
      }
      secretReadFailed = true;
      console.warn('[PromptPet] 本地密钥解密失败（可能换了机器）：' + err.message);
      return '';
    }
  }

  // ② 旧格式：safeStorage 密文。Windows 上是 DPAPI，直接读；
  //    macOS 上这一步会让系统弹一次「访问钥匙串」，读完立刻迁移成新格式。
  try {
    const text = safeStorage.decryptString(buf);
    try {
      fs.writeFileSync(secretFilePath(), secretStore.encryptLocal(text, getLocalSecretKey()), {
        mode: 0o600,
      });
    } catch (err) {
      /* 迁移失败不影响本次使用 */
    }
    return text;
  } catch (err) {
    // ③ 极少数没有加密能力的系统：历史上存的是明文
    try {
      return buf.toString('utf8');
    } catch (err2) {
      return '';
    }
  }
}

/** @returns {Object<string,string>} 条目名 → 明文 Key */
function readSecretEntries() {
  const text = readSecretText();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed && parsed.v === 2 && parsed.entries && typeof parsed.entries === 'object') {
      const out = {};
      for (const [name, value] of Object.entries(parsed.entries)) {
        if (typeof value === 'string' && value) out[name] = value;
      }
      return out;
    }
  } catch (err) {
    /* 不是 JSON：旧版本的单 Key */
  }
  return { legacy: text };
}

function writeSecretEntries(entries) {
  if (secretReadFailed) {
    console.warn('[PromptPet] secret.bin 解不开，拒绝覆盖写入');
    return false;
  }
  const clean = {};
  for (const [name, value] of Object.entries(entries || {})) {
    if (typeof value === 'string' && value) clean[name] = value;
  }
  try {
    const file = secretFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const payload = JSON.stringify({ v: 2, entries: clean });
    let buf;
    if (IS_WIN && safeStorage.isEncryptionAvailable()) {
      buf = safeStorage.encryptString(payload);
    } else {
      buf = secretStore.encryptLocal(payload, getLocalSecretKey());
    }
    // 原子写 + 上一版备份：直接覆盖时断电会留下半个密文，
    // 而解不开的密文又会被当成空表，下一次写就把全部 Key 冲掉。
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, buf, { mode: 0o600 });
    try {
      fs.chmodSync(tmp, 0o600);
    } catch (err) {
      /* Windows 忽略 */
    }
    try {
      if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
    } catch (err) {
      /* 备份失败不阻断主写入 */
    }
    fs.renameSync(tmp, file);
    return true;
  } catch (err) {
    console.warn('[PromptPet] Key 保存失败：' + err.message);
    return false;
  }
}

/** 旧单 Key → model:ds。幂等；没有旧数据时不动文件。 */
function ensureSecretMigration() {
  const entries = readSecretEntries();
  if (entries.legacy === undefined) return entries;
  if (!entries[SECRET_DEFAULT_NAME]) entries[SECRET_DEFAULT_NAME] = entries.legacy;
  delete entries.legacy;
  writeSecretEntries(entries);
  return entries;
}

function secretEntryName(name) {
  const raw = String(name == null ? '' : name).trim();
  return raw || SECRET_DEFAULT_NAME;
}

function readSecretKey(name) {
  const entries = readSecretEntries();
  const entry = secretEntryName(name);
  return String(entries[entry] || entries.legacy || '');
}

function hasSecretKey(name) {
  if (!hasAnySecretFile()) return false;
  // 不传名字：只问「有没有存过」，不解密（启动路径）
  if (!name) return true;
  const entries = readSecretEntries();
  return Boolean(entries[secretEntryName(name)]);
}

function writeSecretKey(name, value) {
  const entry = secretEntryName(name);
  const text = String(value == null ? '' : value);
  const entries = readSecretEntries();
  if (!text) {
    delete entries[entry];
    return writeSecretEntries(entries);
  }
  entries[entry] = text;
  // 新 Key 写进来后，旧单 Key 不再需要保留
  delete entries.legacy;
  return writeSecretEntries(entries);
}

function clearSecretKey(name) {
  if (!name) {
    try {
      fs.unlinkSync(secretFilePath());
    } catch (err) {
      /* 本来就不存在 */
    }
    return true;
  }
  const entries = readSecretEntries();
  delete entries[secretEntryName(name)];
  return writeSecretEntries(entries);
}

ipcMain.on('pet-secret:has', (event, name) => {
  if (!isTrustedSender(event)) {
    event.returnValue = false;
    return;
  }
  event.returnValue = hasSecretKey(name);
});

/**
 * 模型中心的保存顺序是「先 upsert 条目，再写 Key」——新建模型必须先有 id。
 * 所以 Key 落盘时还要再广播一次，否则桌宠收到的是「条目已保存、但还没有 Key」，
 * 状态栏会一直停在「未配 Key」。只处理 model:<id>，不碰别的 secret。
 */
function broadcastModelKeyChanged(name) {
  const full = String(name || '');
  if (!full.startsWith('model:')) return;
  const active = getModelStore().getActiveRaw();
  broadcastModelsChanged({
    activeId: active ? active.id : '',
    savedId: full.slice('model:'.length),
  });
}

ipcMain.on('pet-secret:set', (event, value, name) => {
  if (!isTrustedSender(event)) {
    event.returnValue = false;
    return;
  }
  const ok = writeSecretKey(name, value);
  // 写不进去 = 下一轮聊天会突然没钥匙，必须让渲染进程知道
  const stored = ok && readSecretKey(name) === String(value || '');
  event.returnValue = stored;
  if (stored) broadcastModelKeyChanged(name);
});

ipcMain.on('pet-secret:clear', (event, name) => {
  if (!isTrustedSender(event)) {
    event.returnValue = false;
    return;
  }
  clearSecretKey(name);
  const cleared = name ? readSecretKey(name) === '' : !hasSecretKey();
  event.returnValue = cleared;
  if (cleared) broadcastModelKeyChanged(name);
});

// --- 模型条目：读写 / 切换 / 立绘 -----------------------------------------------
//
// 条目本身在 userData/models.json；立绘在 userData/models/<id>/art/。
// 渲染进程只拿「展示用条目」（不含 Key，立绘已换成 petart:// 地址）。

let modelStoreInstance = null;
function getModelStore() {
  if (!modelStoreInstance) {
    modelStoreInstance = createModelStore({ userDataDir: app.getPath('userData') });
  }
  return modelStoreInstance;
}

/** Key 的条目名必须和模型 ID 对应，避免两个模型共用一把钥匙 */
function modelSecretName(id) {
  return `model:${String(id || '')}`;
}

function modelWithKeyState(model) {
  return {
    ...model,
    hasKey: hasSecretKey(modelSecretName(model.id)),
  };
}

ipcMain.handle('pet-models:list', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  try {
    const store = getModelStore();
    const models = store.list().map(modelWithKeyState);
    return {
      ok: true,
      activeId: store.getActiveRaw() ? store.getActiveRaw().id : '',
      models,
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-models:get', (event, id) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const model = getModelStore().get(id);
  if (!model) return { ok: false, error: '模型不存在' };
  return { ok: true, model: modelWithKeyState(model) };
});

ipcMain.handle('pet-models:get-active', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const model = getModelStore().getActive();
  if (!model) return { ok: false, error: '没有可用模型' };
  return { ok: true, model: modelWithKeyState(model) };
});

/**
 * 桌宠与模型中心都可能开着，而且各自持有一份模型条目。
 * 任何改动（切模型 / 保存 Key / 换立绘 / 改人格）都要广播，否则另一边看到的是旧值。
 * payload.activeId 决定「当前该用哪个模型」，payload.savedId 表示「刚被改的是哪条」。
 */
function broadcastModelsChanged(payload) {
  for (const win of [mainWindow, modelCenterWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('pet-models:changed', payload);
    }
  }
}

ipcMain.handle('pet-models:set-active', (event, id) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const res = getModelStore().setActive(id);
  if (res.ok) {
    // 桌宠与模型中心都可能开着：切完立刻广播，两边一起刷新
    broadcastModelsChanged({ activeId: res.activeId });
  }
  return res;
});

ipcMain.handle('pet-models:open-center', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  try {
    createModelCenterWindow();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-models:save', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const input = payload && typeof payload === 'object' ? payload : {};
  const flags = { allowId: Boolean(payload && payload.id) };
  try {
    const res = getModelStore().upsert(input, flags);
    if (!res.ok) return res;
    // 2026-11-26：保存后也要广播。以前只有「切模型」会广播，于是在模型中心里
    // 给当前模型补 Key / 换立绘 / 改人格之后，桌宠仍显示「未配 Key」、立绘不变，
    // 必须重启才生效。savedId 让桌宠区分「改的是当前模型」还是「改的是别的模型」。
    const active = getModelStore().getActiveRaw();
    broadcastModelsChanged({
      activeId: active ? active.id : '',
      savedId: res.model.id,
    });
    return { ok: true, model: modelWithKeyState(res.model) };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-models:delete', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const id = String((payload && payload.id) || '');
  const deleteMemory = Boolean(payload && payload.deleteMemory);
  try {
    const res = getModelStore().remove(id);
    if (!res.ok) return res;
    // 条目删了，Key 不能留在 secret.bin 里变成孤儿。
    clearSecretKey(modelSecretName(id));
    const active = getModelStore().getActiveRaw();
    broadcastModelsChanged({
      activeId: active ? active.id : '',
      // 默认保留聊天和记忆；只有用户明确勾选才广播 deletedId。
      ...(deleteMemory ? { deletedId: res.removedId } : {}),
    });
    return { ok: true, removedId: res.removedId, activeId: res.activeId };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-models:reorder', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const ids = payload && Array.isArray(payload.ids) ? payload.ids : [];
  try {
    const res = getModelStore().reorder(ids);
    if (!res.ok) return res;
    const active = getModelStore().getActiveRaw();
    broadcastModelsChanged({ activeId: active ? active.id : '' });
    return { ok: true, activeId: res.activeId };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

/**
 * 模型中心「测试连接」。
 *
 * 只验证「Base URL + 模型 ID + Key」这一条链路，不落盘、不切模型。
 * 和 ai:complete 的区别：
 *   · 允许带一份还没保存的表单草稿（含临时 Key），所以新建模型时也能先测；
 *   · 20 秒就放弃，用户在窗口里等不了 3 分钟；
 *   · 请求体走 buildTestBody，不带人格、工具和上下文。
 */
const TEST_CONNECTION_TIMEOUT_MS = 20000;

ipcMain.handle('pet-models:test', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const p = payload && typeof payload === 'object' ? payload : {};

  let model;
  try {
    model = modelRegistry.normalizeModel(
      { ...p, id: p.id || 'test-connection' },
      p.id || 'test-connection'
    );
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }

  if (!model.model) return { ok: false, error: '先填模型 ID，例如 deepseek-chat。' };
  if (!model.baseUrl) return { ok: false, error: 'Base URL 是空的：在「高级设置」里填上接口地址。' };
  if (!/^https?:\/\//i.test(model.baseUrl)) {
    return { ok: false, error: 'Base URL 必须以 http:// 或 https:// 开头。' };
  }

  const typedKey = String(p.key || '').trim();
  const saved = p.id ? getModelStore().getRaw(String(p.id)) : null;
  const savedKey = saved ? readSecretKey(modelSecretName(String(p.id))) : '';
  // 2026-11-28 安全修复：已保存的 Key 只允许发往「已保存的那个 Base URL」。
  // 以前这里 typedKey || savedKey 不看地址，用户把供应商切到 Moonshot（预设会
  // 自动改 Base URL）或手填一个中转站，点「测试连接」就会把原供应商的 Key
  // 通过 Authorization 头发给这个尚未保存的地址。
  const normBase = (v) => String(v || '').trim().replace(/\/+$/, '');
  const savedBase = normBase(saved && saved.baseUrl);
  const formBase = normBase(model.baseUrl);
  const canUseSavedKey = Boolean(savedBase) && savedBase === formBase;
  const key = typedKey || (canUseSavedKey ? savedKey : '');
  if (!key) {
    if (savedKey && !canUseSavedKey) {
      return {
        ok: false,
        code: 'base-changed',
        error: 'Base URL 改过了。测试不会把已保存的 Key 发到新地址：请先手填这把 Key，或保存后再测。',
      };
    }
    return {
      ok: false,
      code: 'no-key',
      error: p.id ? '这个模型还没有 Key，先在下面填一把，或先保存再测。' : '先填 API Key 再测试。',
    };
  }

  let body;
  try {
    body = aiGateway.buildTestBody(model);
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_CONNECTION_TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();
  const startedAt = Date.now();

  try {
    const res = await fetch(aiGateway.chatUrl(model), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res || res.ok !== true) {
      const status = res ? res.status : 0;
      let detail = '';
      try {
        const text = await res.text();
        const parsed = JSON.parse(text);
        detail = (parsed && parsed.error && (parsed.error.message || parsed.error.type)) || '';
      } catch (err) {
        /* 错误体不是 JSON */
      }
      return {
        ok: false,
        status,
        message: aiGateway.describeHttpError(status, model.providerLabel, detail),
      };
    }

    let data;
    try {
      data = await res.json();
    } catch (err) {
      return { ok: false, message: '返回的内容不是合法 JSON，检查 Base URL 是不是接口根地址。' };
    }

    const message = data && data.choices && data.choices[0] ? data.choices[0].message : null;
    if (!message) {
      return { ok: false, message: '接口通了，但返回里没有 choices——模型名可能不对。' };
    }
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    const reasoning =
      typeof message.reasoning_content === 'string' ? message.reasoning_content.trim() : '';

    return {
      ok: true,
      model: model.model,
      latencyMs: Date.now() - startedAt,
      sample: (content || reasoning).replace(/\s+/g, ' ').slice(0, 60),
    };
  } catch (err) {
    if (controller.signal.aborted) {
      return {
        ok: false,
        aborted: true,
        message: `连接超时（${TEST_CONNECTION_TIMEOUT_MS / 1000} 秒）。检查网络，或确认 Base URL 能直连。`,
      };
    }
    return { ok: false, message: aiGateway.describeNetworkError(err, model.providerLabel) };
  } finally {
    clearTimeout(timer);
  }
});

ipcMain.handle('pet-models:providers', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return {
    ok: true,
    providers: Object.values(modelRegistry.PROVIDERS),
    tiers: modelRegistry.ART_TIERS.map((id) => ({
      id,
      label: modelRegistry.ART_TIER_LABEL[id],
      required: modelRegistry.requiredArt(id),
      states: id === 'low' ? ['pot'] : modelRegistry.ART_STATES.slice(),
    })),
    states: modelRegistry.ART_STATES.map((id) => ({
      id,
      label: modelRegistry.ART_STATE_LABEL[id],
    })),
  };
});

// 选图 → 立刻复制进 userData。只返回文件名与 URL，不把用户原始路径写进条目。
ipcMain.handle('pet-models:pick-art', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const p = payload || {};
  const id = String(p.id || '');
  const tier = String(p.tier || '');
  const state = String(p.state || '');
  if (!id || !tier || !state) return { ok: false, error: '参数不完整' };

  try {
    const result = await dialog.showOpenDialog(modelCenterWindow || mainWindow, {
      title: '选择立绘',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'webp', 'jpg', 'jpeg'] }],
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return getModelStore().saveArt(id, tier, state, result.filePaths[0]);
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-models:clear-art', (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const p = payload || {};
  return getModelStore().clearArt(String(p.id || ''), String(p.tier || ''), String(p.state || ''));
});

// 自定义立绘：petart://<modelId>/<fileName>
// 只认 models/<id>/art 下的纯文件名，挡掉 ../ 与绝对路径。
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'petart',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
  {
    // DSH 会话里的图片附件（内容寻址存储），只读 ~/.dsh/attachments
    scheme: 'petattach',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

ipcMain.handle('pet-models:key-status', (event, id) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return { ok: true, hasKey: hasSecretKey(modelSecretName(id)) };
});

// 同步：preload 启动时要知道当前模型，才能决定键的命名空间
ipcMain.on('pet-models:active-id', (event) => {
  if (!isTrustedSender(event)) {
    event.returnValue = '';
    return;
  }
  const active = getModelStore().getActiveRaw();
  event.returnValue = active ? active.id : '';
});

// 同步：启动时渲染层要立刻知道「当前模型怎么画」，异步 invoke 会晚一帧，
// 首屏会先闪一下默认立绘。这里同步返回展示用条目（不含 Key 明文，只有 hasKey）。
ipcMain.on('pet-models:active-sync', (event) => {
  if (!isTrustedSender(event)) {
    event.returnValue = null;
    return;
  }
  try {
    const model = getModelStore().getActive();
    event.returnValue = model ? modelWithKeyState(model) : null;
  } catch (err) {
    event.returnValue = null;
  }
});

// --- AI 请求：主进程转发（Key 不出主进程）----------------------------------------
//
// 现状是「一问一答」的非流式请求（渲染层 stream:false + res.json）。
// 所以这里也做非流式代理，不做 SSE —— 流式属于 C 阶段的独立改造，
// 不在多模型这次一起换，避免同时动「Key 归属」和「流式解析」两件高风险的事。
//
// 渲染层只发 { requestId, modelId, body }；主进程按 modelId 取条目与 Key，
// 拼 URL / 鉴权 / max_tokens，再把结果归一化成 { ok, content, reasoning, usage }。

const activeChats = new Map(); // requestId → AbortController
const CHAT_TIMEOUT_MS = 180000;

ipcMain.handle('ai:complete', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const p = payload && typeof payload === 'object' ? payload : {};
  const requestId = String(p.requestId || '');
  const modelId = String(p.modelId || '');

  const store = getModelStore();
  const model = modelId ? store.getRaw(modelId) : store.getActiveRaw();
  if (!model) return { ok: false, error: '模型不存在' };

  const key = readSecretKey(modelSecretName(model.id));
  if (!key) return { ok: false, code: 'no-key', error: '这个模型还没填 API Key' };

  let body;
  try {
    body = aiGateway.buildChatBody(model, p.body);
    body.stream = false;
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const controller = new AbortController();
  if (requestId) activeChats.set(requestId, controller);
  const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);
  if (typeof timer.unref === 'function') timer.unref();

  try {
    const res = await fetch(aiGateway.chatUrl(model), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res || res.ok !== true) {
      const status = res ? res.status : 0;
      let detail = '';
      try {
        const text = await res.text();
        const parsed = JSON.parse(text);
        detail = (parsed && parsed.error && (parsed.error.message || parsed.error.type)) || '';
      } catch (err) {
        /* 错误体不是 JSON */
      }
      return {
        ok: false,
        status,
        message: aiGateway.describeHttpError(status, model.providerLabel, detail),
      };
    }

    let data;
    try {
      data = await res.json();
    } catch (err) {
      return { ok: false, message: '返回的内容看不懂（不是合法 JSON）。' };
    }

    const message = data && data.choices && data.choices[0] ? data.choices[0].message : null;
    const content = message && typeof message.content === 'string' ? message.content : '';
    const reasoning =
      message && typeof message.reasoning_content === 'string'
        ? message.reasoning_content.trim()
        : '';

    return {
      ok: true,
      content,
      reasoning,
      usage: (data && data.usage) || null,
      model: model.model,
      modelId: model.id,
      provider: model.provider,
      requestId,
    };
  } catch (err) {
    const aborted = controller.signal.aborted;
    return {
      ok: false,
      aborted,
      message: aborted
        ? '已停止生成。'
        : aiGateway.describeNetworkError(err, model.providerLabel),
    };
  } finally {
    clearTimeout(timer);
    if (requestId) activeChats.delete(requestId);
  }
});

ipcMain.on('ai:abort', (event, requestId) => {
  if (!isTrustedSender(event)) return;
  const controller = activeChats.get(String(requestId || ''));
  if (controller) controller.abort();
});

/** 余额：只查，不写。没有余额接口的供应商返回 unsupported，不当作错误。 */
ipcMain.handle('ai:balance', async (event, modelId) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const store = getModelStore();
  const model = modelId ? store.getRaw(modelId) : store.getActiveRaw();
  if (!model) return { ok: false, reason: 'no-model', error: '模型不存在' };
  if (!model.balanceUrl) {
    return {
      ok: false,
      reason: 'unsupported',
      error: `${model.providerLabel} 没有提供余额接口`,
      modelId: model.id,
      modelName: model.name,
    };
  }

  const key = readSecretKey(modelSecretName(model.id));
  if (!key) {
    return {
      ok: false,
      reason: 'no-key',
      error: '还没填 API Key',
      modelId: model.id,
      modelName: model.name,
    };
  }

  try {
    const res = await fetch(model.balanceUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    let json = null;
    try {
      json = await res.json();
    } catch (err) {
      /* 非 JSON 返回 */
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: 'http',
        status: res.status,
        error: aiGateway.describeHttpError(res.status, model.providerLabel),
        modelId: model.id,
        modelName: model.name,
      };
    }
    const parsed = aiGateway.parseBalance(model.balanceFormat, json);
    return { ...parsed, modelId: model.id, modelName: model.name };
  } catch (err) {
    return {
      ok: false,
      reason: 'network',
      error: aiGateway.describeNetworkError(err, model.providerLabel),
      modelId: model.id,
      modelName: model.name,
    };
  }
});

// --- 模型级人格：导出 / 导入 -----------------------------------------------------
//
// 只处理 model:<id>: 命名空间下的键；不碰 Key、不碰立绘、不碰机器现场。
// 导入后让桌宠窗口 reload：preload 的存储是内存缓存，不重载就看不到新数据。

const PERSONA_PACK_KIND = 'prompt-pet-persona';

function scopedPersonaData(modelId) {
  const file = readStateFile();
  const data = (file && file.data) || {};
  const prefix = `model:${modelId}:`;
  const out = {};
  for (const key of modelRegistry.SCOPED_KEYS) {
    const value = data[prefix + key];
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

ipcMain.handle('pet-persona:export-model', async (event, modelId) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const model = getModelStore().getRaw(String(modelId || ''));
  if (!model) return { ok: false, error: '模型不存在' };

  try {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const safeName = String(model.name || model.id).replace(/[\\/:*?"<>|]/g, '-');
    const result = await dialog.showSaveDialog(modelCenterWindow || mainWindow, {
      title: '导出人格',
      defaultPath: path.join(app.getPath('downloads'), `prompt-pet-${safeName}-${stamp}.json`),
      filters: [{ name: '人格存档', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };

    const payload = {
      kind: PERSONA_PACK_KIND,
      version: 1,
      modelId: model.id,
      modelName: model.name,
      exportedAt: new Date().toISOString(),
      data: scopedPersonaData(model.id),
    };
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return { ok: true, path: result.filePath, count: Object.keys(payload.data).length };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-persona:import-model', async (event, modelId) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const id = String(modelId || '');
  const model = getModelStore().getRaw(id);
  if (!model) return { ok: false, error: '模型不存在' };

  try {
    const picked = await dialog.showOpenDialog(modelCenterWindow || mainWindow, {
      title: '导入人格',
      properties: ['openFile'],
      filters: [{ name: '人格存档', extensions: ['json'] }],
    });
    if (picked.canceled || !picked.filePaths || !picked.filePaths.length) {
      return { ok: false, canceled: true };
    }

    const raw = fs.readFileSync(picked.filePaths[0], 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.kind !== PERSONA_PACK_KIND || !parsed.data) {
      return { ok: false, error: '这不是 Desktop Pet 的人格存档' };
    }

    const incoming = {};
    for (const key of modelRegistry.SCOPED_KEYS) {
      const value = parsed.data[key];
      if (typeof value === 'string') incoming[key] = value;
    }
    const count = Object.keys(incoming).length;
    if (!count) return { ok: false, error: '存档里没有这个模型能导入的内容' };

    // 先等桌宠把攒着的那一份写掉（preload 120ms 合并写），再覆盖文件
    await new Promise((resolve) => setTimeout(resolve, 300));

    const current = readStateFile() || { version: 1, data: {}, removed: [] };
    const data = { ...(current.data || {}) };
    for (const [key, value] of Object.entries(incoming)) {
      data[`model:${id}:${key}`] = value;
    }
    // 只清掉「这个模型」自己的墓碑；别的模型删过同名键，不能误伤这次导入。
    const prefix = `model:${id}:`;
    const removed = (Array.isArray(current.removed) ? current.removed : []).filter((key) => {
      const text = String(key || '');
      if (!text.startsWith(prefix)) return true;
      return !Object.prototype.hasOwnProperty.call(incoming, text.slice(prefix.length));
    });

    writeStateNow({
      version: STATE_FILE_VERSION,
      data,
      removed,
      updatedAt: Date.now(),
    });

    // 桌宠的 preload 在启动时把存档读进内存，必须重载才能看到新数据
    if (mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        try {
          mainWindow.webContents.reload();
        } catch (err) {
          /* 窗口刚好关闭 */
        }
      }, 80);
    }

    return { ok: true, count, path: picked.filePaths[0] };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

// --- 导出 / 导入人格 -----------------------------------------------------------

ipcMain.handle('pet-persona:export', async (event, payload) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  const text = typeof payload === 'string' ? payload : '';
  if (!text) return { ok: false, error: '没有可导出的内容' };

  try {
    const stamp = new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/[:T]/g, '-');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出人格',
      defaultPath: path.join(
        app.getPath('downloads'),
        `prompt-pet-persona-${stamp}.json`
      ),
      filters: [{ name: '人格存档', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };

    fs.writeFileSync(result.filePath, text, 'utf8');
    return { ok: true, path: result.filePath };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.handle('pet-persona:import', async (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入人格',
      properties: ['openFile'],
      filters: [{ name: '人格存档', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePaths || !result.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    const file = result.filePaths[0];
    const text = fs.readFileSync(file, 'utf8');
    return { ok: true, path: file, text };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

// -----------------------------------------------------------------------------
// 彩蛋：制作者的信（全屏信件窗口）
//
// 为什么单独开一个窗口，而不是在 380×380 的透明气泡里画：
//   1. 它要盖住整块屏幕 —— 桌宠窗口虽然铺满屏幕，但平时是「鼠标穿透」的，
//      临时把穿透关掉会让整块桌面突然挡不住点击，很容易点坏别的东西；
//   2. 它要独占一次点击（点屏幕任何地方都算「展开」），这跟气泡里
//      「只有球和气泡可交互」的判定完全是两套逻辑；
//   3. 关掉就销毁，不留状态，也就不会出现「信件视图忘了重置」这类问题。
//
// 层级：普通窗口层级（不加 alwaysOnTop），同时把桌宠窗口暂时收起来 ——
// 见 DECISIONS D30 的「不要 screen-saver」和下面的实现。
// 关闭只有三条路（Esc / 点纸 / 点空白），三条都会经过 letter:close，
// 不存在「点什么都没反应，只能强杀进程」的状态。
// -----------------------------------------------------------------------------
const LETTER_HTML = path.join(__dirname, 'letter.html');
const LETTER_PRELOAD = path.join(__dirname, 'letter-preload.js');

let letterWindow = null;
let letterUnfolded = false;

function openLetterWindow() {
  if (letterWindow && !letterWindow.isDestroyed()) {
    letterWindow.show();
    letterWindow.focus();
    return { ok: true, reused: true };
  }

  // 铺在「桌宠所在那块屏」的整块 bounds 上，而不是 workArea：
  // 信纸是全屏演出，露出菜单栏 / Dock 会破坏这个氛围。
  // （用桌宠的屏幕而不是鼠标的屏幕：多屏时鼠标可能停在副屏上，
  //   而这张纸是从她手里递出来的，应该出现在她那一边。）
  const base = mainWindow && !mainWindow.isDestroyed()
    ? displayForBounds(mainWindow.getBounds())
    : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) || screen.getPrimaryDisplay();
  const bounds = base ? base.bounds : { x: 0, y: 0, width: 1280, height: 800 };

  letterUnfolded = false;

  letterWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    // 背景不是暗幕，而是「用户自己桌面的模糊」：
    //   transparent + vibrancy：窗口后面的桌面先被系统虚化，
    //   再由 letter.css 压一层暗雾（背景不能是黑的，这是 D37）。
    //   ⚠️ 这两项必须同时给：只要 backgroundColor 是不透明色，
    //   vibrancy 就完全看不见（得到一块纯色板）。
    transparent: true,
    backgroundColor: '#00000000',
    // 'fullscreen-ui'：专给全屏浮层用的材质，模糊半径明显大于 'under-window'
    //（后者连桌面图标和窗口标题都还看得清）。
    // ⚠️ 不要指望这一项压暗背景：实测这台机器上 vibrancy 只给 blur、不给 tint，
    //   'hud' 和 'fullscreen-ui' 测出来的背景亮度完全一样。
    //   暗度是 letter.css 里那层 rgba 的事，改档位改不动（D37 修订）。
    vibrancy: 'fullscreen-ui',
    visualEffectState: 'active', // 失焦也保持模糊（用户可能去看别的窗口再回来）
    // Windows 没有 vibrancy，对应的是 acrylic（Win11 22H2+ 才生效；
    // 不生效时退化成「透明看得到桌面」，仍然是同一套 CSS 能兜住的结果）。
    ...(process.platform === 'win32' ? { backgroundMaterial: 'acrylic' } : {}),
    roundedCorners: false, // 全屏的纸不该被窗口圆角裁掉四个角
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    acceptFirstMouse: true, // macOS：窗口刚弹出就点一下也能直接生效
    webPreferences: {
      preload: LETTER_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: true,
    },
  });

  // ⚠️ 刻意**不**抬到 'screen-saver'（DECISIONS D30）：
  //    那个层级会盖住系统弹窗和输入法面板，出问题时看起来就像整个应用卡死。
  //    桌面宠物那种「永远最上层」是有必要的，一封信没有这个必要。
  //    桌宠窗口本身在这一刻会被收起来（下面 hide），所以也不会压住信纸。
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();

  letterWindow.loadFile(LETTER_HTML);

  letterWindow.once('ready-to-show', () => {
    if (!letterWindow || letterWindow.isDestroyed()) return;
    letterWindow.show();
    letterWindow.focus();
  });

  // 加载失败要看得见 —— 一个黑屏全屏窗口不给线索的话，只能强杀
  letterWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[PromptPet] ❌ 信件窗口加载失败：${code} ${desc} ${url}`);
    if (letterWindow && !letterWindow.isDestroyed()) letterWindow.close();
  });

  letterWindow.on('closed', () => {
    letterWindow = null;
    const payload = { unfolded: letterUnfolded };
    letterUnfolded = false;
    // 信纸收起，她回到原来的位置 —— 位置信息一直存在 pet_pos 里，show 就回来了
    if (mainWindow && !mainWindow.isDestroyed()) {
      // 收起信纸后把注意力交回给她：只 show 不 focus 的话，焦点还留在
      // 用户刚才那个窗口上，桌宠会立刻因为失焦把气泡收起来 ——
      // 于是「……看完了？」这两句话被说进一个关着的对话框。
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.send('pet-letter:closed', payload);
    }
  });

  console.log('[PromptPet] 彩蛋：信件窗口已打开');
  return { ok: true, reused: false };
}

function closeLetterWindow() {
  if (letterWindow && !letterWindow.isDestroyed()) letterWindow.close();
}

ipcMain.handle('pet-letter:open', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  try {
    return openLetterWindow();
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

ipcMain.on('letter:close', () => closeLetterWindow());
ipcMain.on('letter:unfolded', () => {
  letterUnfolded = true;
});

// 托盘 / 快捷键想让渲染进程「打开今天的小结」时走这里。
// 只是转发一个意图，真正的取数、排版都在渲染进程 —— 主进程不碰存档。
function requestDailySummary() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.webContents.send('pet-daily:open');
}

// 小结的「工作台」一栏。
//
// 为什么在这里读而不是让渲染进程自己去翻 ~/.dsh：
//   渲染进程是 file:// 沙箱页面，本来就不该碰用户目录；而且这份解析
//   工作台窗口也要用，放主进程只有一处实现。
// 读失败一律降级成「今天没开工作台」，不弹错误 —— 这一栏不是关键路径。
function readHallToday() {
  try {
    const storages = path.join(os.homedir(), '.dsh', 'storages');
    const sessions = usage.readSessions(path.join(storages, 'session_projcache', 'sessions'));
    const table = workspaces.readTable(path.join(storages, 'workspace.json'));
    return { ok: true, ...daylog.fromSessions(sessions, new Date(), table) };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err),
      today: '',
      count: 0,
      projectCount: 0,
      projects: [],
      rows: [],
      more: 0,
    };
  }
}

ipcMain.handle('pet-daily:hall', (event) => {
  if (!isTrustedSender(event)) return { ok: false, error: '不可信的调用来源' };
  return readHallToday();
});

// -----------------------------------------------------------------------------
// 应用生命周期
// -----------------------------------------------------------------------------

// 单实例锁：避免你反复 npm start 之后桌面上出现一叠球
// （调试时如果需要多开，把下面 4 行注释掉即可）
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) mainWindow.show();
  });

  app.whenReady().then(() => {
    // Windows：Toast 通知的归属和任务栏分组都靠 AppUserModelID。
    //   不设的话通知会显示成 "electron.app.Electron"，点击也无法把窗口拉到前面。
    //   值必须与 package.json 的 build.appId 一致，否则 NSIS 安装的快捷方式对不上。
    if (IS_WIN) app.setAppUserModelId('com.katzegott.promptpet');

    // macOS 的 skipTaskbar 不生效，要显式隐藏 Dock 图标
    if (process.platform === 'darwin' && app.dock) {
      app.dock.hide();
    }

    createWindow();
    bindPowerEvents();
    startBiliService();
    startBiliBridge();

    // 旧单 Key → model:ds（幂等）。放在窗口建好之后、用户第一次聊天之前。
    try {
      ensureSecretMigration();
    } catch (err) {
      console.warn('[PromptPet] Key 迁移失败：' + err.message);
    }

    // 自定义立绘协议：只读 userData/models/<id>/art 下的纯文件名
    try {
      protocol.handle('petart', async (request) => {
        try {
          const url = new URL(request.url);
          const parts = url.pathname.replace(/^\/+/, '').split('/');
          const id = decodeURIComponent(parts[0] || '');
          const name = decodeURIComponent(parts.slice(1).join('/'));
          const file = getModelStore().artFilePath(id, name);
          if (!file) return new Response('bad request', { status: 400 });
          const data = await fs.promises.readFile(file);
          const ext = path.extname(file).toLowerCase();
          const type =
            ext === '.webp'
              ? 'image/webp'
              : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : 'image/png';
          return new Response(data, {
            headers: { 'content-type': type, 'cache-control': 'no-cache' },
          });
        } catch (err) {
          return new Response('not found', { status: 404 });
        }
      });
    } catch (err) {
      console.warn('[PromptPet] 立绘协议注册失败：' + err.message);
    }

    // 会话图片：petattach://a/<sha256 hex>
    try {
      protocol.handle('petattach', async (request) => {
        try {
          const url = new URL(request.url);
          const hex = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
          const file = sessionStore.attachmentPath(hex);
          if (!file) return new Response('not found', { status: 404 });
          const data = await fs.promises.readFile(file);
          // 附件是无扩展名的内容寻址文件，按文件头判断类型
          let type = 'image/png';
          if (data[0] === 0xff && data[1] === 0xd8) type = 'image/jpeg';
          else if (data.slice(0, 3).toString('ascii') === 'GIF') type = 'image/gif';
          else if (data.slice(8, 12).toString('ascii') === 'WEBP') type = 'image/webp';
          return new Response(data, { headers: { 'content-type': type, 'cache-control': 'no-cache' } });
        } catch {
          return new Response('not found', { status: 404 });
        }
      });
    } catch (err) {
      console.warn('[PromptPet] 附件协议注册失败：' + err.message);
    }

    // P0-3：显示器热插拔。只挂一次；回调里自己判断「窗口和当前屏对不对得上」。
    //   · 拔掉副屏 → getDisplayMatching 会给最近的一块屏，窗口重新铺过去；
    //   · 合盖后主屏变了 / 改分辨率 → 同样重新铺，绝不留在屏外。
    {
      const onDisplaysChanged = () => {
        try {
          syncWindowToDisplays();
        } catch (err) {
          console.warn('[PromptPet] 显示器同步失败：' + err.message);
        }
      };
      screen.on('display-added', onDisplaysChanged);
      screen.on('display-removed', onDisplaysChanged);
      screen.on('display-metrics-changed', onDisplaysChanged);
    }
    initReminders(); // 窗口建好之后再读存档：过期项要能 showInactive 出来
    hall.init({
      app,
      getPetWindow: () => mainWindow,
      openBiliPanel: () => createBiliPanelWindow(),
      getBiliBridgeState: () => getBridgeState(),
      setBiliTeamMode: (on) => {
        const team = Boolean(on);
        setBridgeMode(team ? 'team' : 'normal');
        getBiliService().setTeamMode(team);
      },
    });
    // 调试：PET_HALL_AUTO=1 启动后自动打开大厅，方便验证
    if (process.env.PET_HALL_AUTO) {
      setTimeout(() => hall.open(), 1200);
    }
    // 调试：PET_MODEL_CENTER_AUTO=1 自动打开模型中心，方便抓渲染层错误
    if (process.env.PET_MODEL_CENTER_AUTO) {
      setTimeout(() => {
        const win = createModelCenterWindow();
        // 抓一眼实际渲染出来的文本：窗口能不能开是一回事，内容对不对是另一回事
        setTimeout(async () => {
          try {
            const text = await win.webContents.executeJavaScript('document.body.innerText');
            console.log('[模型中心预览]\n' + String(text || '').slice(0, 900));
          } catch (err) {
            console.log('[模型中心预览失败] ' + (err && err.message));
          }
        }, 2600);
      }, 1200);
    }
    createTray();
    registerGlobalShortcuts();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  // [HALL] 清理大厅窗口与 DSH 视图，避免退出时留下子进程/幽灵窗口
  hall.dispose();
  // B 站：先关只读桥，再清本轮计时器
  if (biliBridgeInstance) {
    biliBridgeInstance.stop();
    biliBridgeInstance = null;
  }
  if (biliAuthTimer) { clearInterval(biliAuthTimer); biliAuthTimer = null; }
  if (biliServiceInstance) {
    biliServiceInstance.dispose();
    biliServiceInstance = null;
  }
  // 番茄钟：退出前务必释放休眠锁，否则系统会一直被拦着不睡
  pomoDispose();
  // 剪贴板轮询：停掉，别让定时器拖住退出流程
  clipWatchStop();
  // P0-4：把最后一份状态写掉。渲染进程在 unload 时会先 flush，
  // 这一句兜「主进程被直接退出」的情况。
  flushStateWrite();
});

app.on('before-quit', () => {
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
