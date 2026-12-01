// =============================================================================
// Prompt Pet - Phase 1（桌宠）+ Phase 2（交互气泡）+ Phase 3（AI 接入）
// [AI-GEN] preload：主进程与渲染进程之间唯一的「安全通道」
//
// 为什么需要它？
//   contextIsolation: true + nodeIntegration: false 之后，renderer.js 里没有
//   require，也拿不到 ipcRenderer。preload 在两者之间开一道受控的小门，
//   只暴露明确允许的方法（白名单），其他能力一律不给。
//
//   ⚠️ Phase 3 没有新增「发请求」的通道，是有意的：
//      DeepSeek 接口实测支持浏览器跨域（预检返回 access-control-allow-origin: null，
//      正好匹配 file:// 页面的不透明来源），所以请求由渲染进程自己用 fetch 发即可。
//      渲染进程仍然拿不到 Node，预加载暴露面没有扩大。
// =============================================================================

'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const { createStateStore } = require('./state-store');

// -----------------------------------------------------------------------------
// P0-4：状态存储（userData/state.json）
//
// 为什么在 preload 里建：渲染进程的所有读写都是同步的，而文件只能由主进程写。
// 这里在启动时用 sendSync 把整个存档读进内存，之后渲染进程的 getItem 就是查表，
// 写入先攒 120ms 再一次性交给主进程 —— 既保持同步语义，又不会把磁盘写爆。
//
// ⚠️ deepseek_api_key 被排除在迁移之外：Key 走 safeStorage 加密（见 pet-secret:*），
//    明文密钥绝不能落进 state.json。
// -----------------------------------------------------------------------------
let nativeStorage = null;
try {
  nativeStorage = window.localStorage;
} catch (err) {
  nativeStorage = null; // 隐私模式 / 特殊环境：退化为「只有文件」
}

// 当前模型 ID：启动时从主进程同步读一次，切换模型时更新。
// 只用于「哪些键要加 model:<id>: 前缀」，不是安全边界。
let activeModelId = (function readActiveModelId() {
  try {
    return String(ipcRenderer.sendSync('pet-models:active-id') || '') || 'ds';
  } catch (err) {
    return 'ds';
  }
})();

/**
 * 哪些键属于「这个模型自己的东西」。
 * 与 src/model-registry.js 的 SCOPED_KEYS 保持一致（preload 不能 require 它，
 * 因为 preload 在沙箱外但仍不该把整个注册表塞进页面上下文）。
 */
const SCOPED_KEYS = new Set([
  'chat_history',
  'favor',
  'pet_mood',
  'pet_last_seen',
  'pet_episodes',
  'pet_profile',
  'pet_todos',
  'pet_offline_used',
  'pet_offline_turns',
  'pet_offline_hint',
  'pet_daily',
  'pet_daily_prev',
  'pet_summary_invited',
  'pet_game_streak',
  'pet_corrections',
  'pet_privacy_ok',
]);

function scopedKey(key) {
  const k = String(key == null ? '' : key);
  return SCOPED_KEYS.has(k) ? `model:${activeModelId}:${k}` : k;
}

const fileStore = createStateStore({
  load: () => ipcRenderer.sendSync('pet-state:read'),
  save: (payload) => ipcRenderer.send('pet-state:write', payload),
  native: nativeStorage,
  skipKeys: ['deepseek_api_key'],
  schedule: (fn) => setTimeout(fn, 120),
});

// 关窗 / 刷新前把攒着的那一份写掉，否则最后几十毫秒的改动会丢
try {
  window.addEventListener('beforeunload', () => fileStore.flush());
} catch (err) {
  /* 极端环境下没有 window，忽略 */
}

// 旧键迁移（幂等）：chat_history → model:ds:chat_history。
// 旧数据都属于 DS（DEFAULT_MODEL_ID），所以目标固定为 ds，与当前模型无关。
// 目标已存在时不覆盖；旧键保留作备份，不进 snapshot，也不会再被读写。
(function migrateLegacyKeys() {
  try {
    for (const key of SCOPED_KEYS) {
      const target = `model:ds:${key}`;
      if (fileStore.getItem(target) != null) continue;
      const legacy = fileStore.getItem(key);
      if (legacy != null) fileStore.setItem(target, legacy);
    }
  } catch (err) {
    /* 迁移失败不阻塞启动：下次启动会再试 */
  }
})();

contextBridge.exposeInMainWorld('petAPI', {
  /** 真实平台，渲染层据此决定快捷键显示 Ctrl/Alt 还是 ⌘/⌥ */
  platform: process.env.PET_FORCE_PLATFORM || process.platform,

  /**
   * P0-4：文件存储。语义与 localStorage 一致（getItem / setItem / removeItem），
   * 但数据落在 userData/state.json，清 Chromium 缓存不会丢。
   * 另外提供 snapshot / replaceAll 给「导出 / 导入人格」用。
   */
  stateStore: {
    available: true,
    getItem: (key) => fileStore.getItem(scopedKey(key)),
    setItem: (key, value) => fileStore.setItem(scopedKey(key), value),
    removeItem: (key) => fileStore.removeItem(scopedKey(key)),
    // 模型被删：清掉它自己的命名空间，别把聊天/画像/待办留在 state.json 里。
    // 只接受模型 id，拼成 model:<id>: 前缀；这里不做文件操作，不担心路径穿越。
    deleteModelData: (id) => {
      const safe = String(id || '').trim();
      if (!safe) return 0;
      return fileStore.deletePrefix(`model:${safe}:`);
    },
    // 导出只给「当前模型自己的东西」，且把前缀还原成原名，
    // 这样导入到另一个模型时不需要知道命名空间规则。
    snapshot: () => {
      const out = {};
      const raw = fileStore.snapshot();
      const prefix = `model:${activeModelId}:`;
      for (const [key, value] of Object.entries(raw)) {
        if (key.startsWith(prefix)) {
          const name = key.slice(prefix.length);
          if (SCOPED_KEYS.has(name)) out[name] = value;
        }
      }
      return out;
    },
    replaceAll: (obj, replace) => {
      if (!obj || typeof obj !== 'object') return false;
      const payload = {};
      for (const [key, value] of Object.entries(obj)) {
        if (!SCOPED_KEYS.has(key)) continue;
        payload[scopedKey(key)] = value;
      }
      return fileStore.replaceAll(payload, replace);
    },
    flush: () => fileStore.flush(),
    stats: () => fileStore.stats(),
    // 切换模型：之后所有读写自动落到新命名空间
    setActiveModel: (id) => {
      const next = String(id || '').trim();
      if (!next) return false;
      activeModelId = next;
      return true;
    },
    activeModel: () => activeModelId,
  },

  /**
   * API Key。存在 userData/secret.bin，按模型分条目（model:<id>）。
   * Windows 用 DPAPI；macOS / Linux 用本机派生的 AES-GCM 密钥
   * （不用钥匙串，所以不会每次启动都弹授权框）。
   * 启动时只用 has() 判存在、不解密；解密只发生在用户明确要读某一条时。
   */
  secret: {
    /** 只问「有没有存过」，不解密 —— 启动时用它，不会触发系统弹窗 */
    has: (name) => {
      try {
        return ipcRenderer.sendSync('pet-secret:has', name) === true;
      } catch (err) {
        return false;
      }
    },
    set: (value, name) => {
      try {
        return (
          ipcRenderer.sendSync('pet-secret:set', String(value == null ? '' : value), name) === true
        );
      } catch (err) {
        return false;
      }
    },
    clear: (name) => {
      try {
        return ipcRenderer.sendSync('pet-secret:clear', name) === true;
      } catch (err) {
        return false;
      }
    },
  },

  /**
   * AI 请求：Key 与供应商地址都在主进程，渲染层只发对话体。
   * 返回 { ok, content, reasoning, usage } 或 { ok:false, message, code }。
   */
  ai: {
    complete: (payload) => ipcRenderer.invoke('ai:complete', payload),
    abort: (requestId) => ipcRenderer.send('ai:abort', requestId),
    balance: (modelId) => ipcRenderer.invoke('ai:balance', modelId),
  },

  /**
   * 模型中心：条目读写、切换、立绘、余额。
   * Key 不在这里读写 —— 配置 Key 直接用上面的 secret.set(value, `model:<id>`)。
   */
  models: {
    list: () => ipcRenderer.invoke('pet-models:list'),
    get: (id) => ipcRenderer.invoke('pet-models:get', id),
    getActive: () => ipcRenderer.invoke('pet-models:get-active'),
    /** 同步版本：启动首屏用，避免先闪一下默认立绘 */
    activeSync: () => {
      try {
        return ipcRenderer.sendSync('pet-models:active-sync') || null;
      } catch (err) {
        return null;
      }
    },
    setActive: (id) => ipcRenderer.invoke('pet-models:set-active', id),
    save: (input) => ipcRenderer.invoke('pet-models:save', input),
    providers: () => ipcRenderer.invoke('pet-models:providers'),
    openCenter: () => ipcRenderer.invoke('pet-models:open-center'),
    pickArt: (payload) => ipcRenderer.invoke('pet-models:pick-art', payload),
    clearArt: (payload) => ipcRenderer.invoke('pet-models:clear-art', payload),
    keyStatus: (id) => ipcRenderer.invoke('pet-models:key-status', id),
    balance: (id) => ipcRenderer.invoke('ai:balance', id),
    onChanged(handler) {
      const listener = (_event, payload) => {
        if (typeof handler !== 'function') return;
        const next = payload && payload.activeId ? String(payload.activeId) : '';
        if (next) activeModelId = next;
        handler(payload || {});
      };
      ipcRenderer.on('pet-models:changed', listener);
      return () => ipcRenderer.removeListener('pet-models:changed', listener);
    },
  },

  /**
   * P0-4：导出 / 导入人格。内容由渲染进程拼好（它才知道哪些键算「人格」），
   * 这里只负责弹系统对话框读写文件。
   * @param {string} text JSON 字符串
   * @returns {Promise<{ok: boolean, path?: string, canceled?: boolean, error?: string}>}
   */
  exportPersona(text) {
    return ipcRenderer.invoke('pet-persona:export', String(text == null ? '' : text));
  },

  /** @returns {Promise<{ok: boolean, path?: string, text?: string, canceled?: boolean, error?: string}>} */
  importPersona() {
    return ipcRenderer.invoke('pet-persona:import');
  },

  // ---------------------------------------------------------------------------
  // 彩蛋：制作者的信
  // ---------------------------------------------------------------------------

  /**
   * 打开全屏信件窗口（主进程负责创建 / 复用 / 铺屏）。
   * @returns {Promise<{ok: boolean, reused?: boolean, error?: string}>}
   */
  openLetter() {
    return ipcRenderer.invoke('pet-letter:open');
  },

  /**
   * 信件窗口关闭时回调一次，带上「有没有展开过」——
   * 渲染进程据此写 pet_letter_seen，彩蛋就不再来第二次。
   * @param {(payload: {unfolded: boolean}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onLetterClosed(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload || { unfolded: false });
    };
    ipcRenderer.on('pet-letter:closed', listener);
    return () => ipcRenderer.removeListener('pet-letter:closed', listener);
  },

  /**
   * 托盘点了「今天的小结」。
   * @param {() => void} handler
   * @returns {() => void} 取消订阅
   */
  onOpenDaily(handler) {
    const listener = () => {
      if (typeof handler === 'function') handler();
    };
    ipcRenderer.on('pet-daily:open', listener);
    return () => ipcRenderer.removeListener('pet-daily:open', listener);
  },

  /**
   * 小结里的「工作台」一栏：今天动过的会话 / 工作区。
   *
   * 为什么不让渲染进程自己读 ~/.dsh：渲染进程是沙箱页面，不该碰用户目录；
   * 而且这份解析工作台窗口也在用，主进程只有一份实现。
   * 读不到缓存也返回 ok:true 且 count:0 —— 那是「今天没开工作台」，不是错误。
   * @returns {Promise<{ok: boolean, count: number, projectCount: number,
   *   projects: Array, rows: Array<{id: string, title: string, project: string,
   *   at: number, time: string, named: boolean}>, more: number, error?: string}>}
   */
  getDailyHall() {
    return ipcRenderer.invoke('pet-daily:hall');
  },

  /**
   * 切换鼠标穿透。
   * @param {boolean} ignore true = 穿透（点到的是下面的桌面）；false = 桌宠可交互
   */
  setIgnoreMouseEvents(ignore) {
    ipcRenderer.send('pet:set-ignore-mouse-events', Boolean(ignore));
  },

  /**
   * Windows 专用：主进程轮询到的全局光标位置（已换算成窗口内坐标）。
   * Windows 的透明窗口在穿透状态下收不到 mousemove，靠这条推送补位；
   * macOS 不会推送，订阅了也只是永远不触发。
   * @param {(pos: {x: number, y: number}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onCursorPosition(handler) {
    const listener = (_event, pos) => {
      if (typeof handler === 'function') handler(pos);
    };
    ipcRenderer.on('pet:cursor-position', listener);
    return () => ipcRenderer.removeListener('pet:cursor-position', listener);
  },

  /**
   * 获取桌宠可活动区域（等价于窗口尺寸），用于拖拽边界限制与气泡定位。
   * @returns {Promise<{ width: number, height: number }>}
   */
  getBounds() {
    return ipcRenderer.invoke('pet:get-bounds');
  },

  // ---------------------------------------------------------------------------
  // P0-3：多显示器
  // ---------------------------------------------------------------------------

  /**
   * 拖到屏幕边缘时请求「跟到相邻的那块屏」。
   * 有没有邻屏由主进程判断（显示器拓扑只有系统知道），失败就返回 ok:false，
   * 渲染进程把球夹在边上即可，不需要重试。
   * @param {'left'|'right'|'up'|'down'} direction
   * @returns {Promise<{ok: boolean, direction?: string, width?: number, height?: number, reason?: string}>}
   */
  handoffDisplay(direction) {
    return ipcRenderer.invoke('pet:handoff-display', String(direction || ''));
  },

  /**
   * 窗口换屏 / 分辨率变化后的新可用区域。
   * 渲染进程收到后要更新 state.bounds 并把球夹回可视区。
   * @param {(info: {width: number, height: number, displayId: number|string}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onAreaChanged(handler) {
    const listener = (_event, info) => {
      if (typeof handler === 'function') handler(info);
    };
    ipcRenderer.on('pet:area-changed', listener);
    return () => ipcRenderer.removeListener('pet:area-changed', listener);
  },

  /**
   * 获取球体直径，保证 JS 命中检测与 CSS 尺寸永远一致。
   * @returns {Promise<number>}
   */
  getPetSize() {
    return ipcRenderer.invoke('pet:get-pet-size');
  },

  /**
   * 进入工作台大厅。
   * 主进程会隐藏桌宠窗口；关掉大厅后桌宠自动回来（hall 的 closed 里 showPet）。
   * 不返回 Promise：打开窗口是「点火即忘」的操作，失败也只体现在大厅自己的状态里。
   */
  openHall() {
    ipcRenderer.send('pet:open-hall');
  },

  /**
   * B 站接入（只读底座）。
   * 面板是独立窗口；桌宠这边只拿快照、开关、手动看一条。
   */
  bili: {
    getState() {
      return ipcRenderer.invoke('bili:get-state');
    },
    saveSettings(patch) {
      return ipcRenderer.invoke('bili:save-settings', patch);
    },
    watchOne(payload) {
      return ipcRenderer.invoke('bili:watch-one', payload);
    },
    requestWatch(payload) {
      return ipcRenderer.invoke('bili:request-watch', payload);
    },
    answerPermission(payload) {
      return ipcRenderer.invoke('bili:answer-permission', payload);
    },
    stopWatch() {
      return ipcRenderer.invoke('bili:stop-watch');
    },
    frames(payload) {
      return ipcRenderer.invoke('bili:frames', payload);
    },
    comment(input) {
      return ipcRenderer.invoke('bili:comment', input);
    },
    dynamic(input) {
      return ipcRenderer.invoke('bili:dynamic', input);
    },
    removeComment(input) {
      return ipcRenderer.invoke('bili:remove-comment', input);
    },
    removeDynamic(input) {
      return ipcRenderer.invoke('bili:remove-dynamic', input);
    },
    pullInbox() {
      return ipcRenderer.invoke('bili:pull-inbox');
    },
    replyInbox(input) {
      return ipcRenderer.invoke('bili:reply-inbox', input);
    },
    ignoreInbox(input) {
      return ipcRenderer.invoke('bili:ignore-inbox', input);
    },
    openPanel() {
      return ipcRenderer.invoke('bili:open-panel');
    },
    openSettings() {
      return ipcRenderer.invoke('bili:open-settings');
    },
    login() {
      return ipcRenderer.invoke('bili:login');
    },
    logout() {
      return ipcRenderer.invoke('bili:logout');
    },
    account() {
      return ipcRenderer.invoke('bili:account');
    },
    openVideo(bv) {
      return ipcRenderer.invoke('bili:open-external', bv);
    },
    onState(cb) {
      const fn = (_event, state) => {
        try {
          cb(state);
        } catch (err) {
          /* 渲染层自己的错，不影响事件链 */
        }
      };
      ipcRenderer.on('bili:state', fn);
      return () => ipcRenderer.removeListener('bili:state', fn);
    },
  },

  /**
   * Windows：在桌宠球上弹出与托盘一致的应用菜单（显示/隐藏、大厅、换屏、小结、退出）。
   * macOS 不调用，右键仍由渲染层开关气泡。
   * @returns {Promise<boolean>}
   */
  showPetMenu() {
    return ipcRenderer.invoke('pet:show-menu');
  },

  /**
   * [AI-GEN] Phase 3.26：获取「日期 + 实时天气」。
   * 网络请求在主进程完成，渲染进程只拿到归一化后的数据：
   *   { ok, date, dateISO, weekday, location, weather: { temperature, windSpeed, condition, kind, ... } }
   * 失败时 ok=false，天气页显示“天气获取失败”。
   *
   * Phase 3.28：options 可选，{ name, latitude, longitude } 指定查询城市；
   * 不传（或坐标非法）时主进程退回默认城市。
   * @param {{ name?: string, latitude?: number, longitude?: number }} [options]
   * @returns {Promise<object>}
   */
  getWeatherAndDate(options) {
    return ipcRenderer.invoke('get-weather-and-date', options);
  },

  /**
   * [AI-GEN] Phase 3.28：把城市名检索成经纬度候选。
   * 数据源是 Open-Meteo 的免费地名接口，主进程代发，渲染进程不直接联网。
   *   { ok, query, results: [{ id, name, admin1, country, latitude, longitude, label }] }
   * @param {string} query 用户输入的城市名，例如「杭州」
   * @returns {Promise<object>}
   */
  searchLocation(query) {
    return ipcRenderer.invoke('search-location', query);
  },

  /**
   * 让桌宠窗口获得焦点（Phase 2 新增）。
   * 两个作用：① 气泡打开后能立刻用键盘打字，不必先点一下输入框；
   *          ② 之后用户点桌面别处会让窗口失焦，从而触发 blur 收起气泡。
   */
  focusWindow() {
    ipcRenderer.send('pet:focus-window');
  },

  /**
   * 输入法友好模式（Phase 3.10 新增）。
   *
   * 输入框聚焦时传 true：主进程把窗口从 'screen-saver' 降到普通层级，
   * 让 macOS 的候选词面板不被这块透明全屏窗口盖住；失焦时传 false 恢复置顶。
   * 只接受布尔值，避免渲染进程拿它当通用「改窗口参数」的通道。
   *
   * @param {boolean} on true = 正在用输入法输入
   */
  setImeFriendly(on) {
    ipcRenderer.send('pet:set-ime-friendly', Boolean(on));
  },

  /**
   * 把一段文本写进系统剪贴板（Phase 3 新增，给回答下面的「一键复制」用）。
   *
   * 为什么不直接在渲染进程用 navigator.clipboard？
   *   Clipboard API 要求「安全上下文」。file:// 页面在这一点上不可靠，
   *   一旦判定为非安全上下文，navigator.clipboard 直接是 undefined。
   *   主进程的 clipboard 模块没有这个限制，所以在 Electron 里以它为主，
   *   渲染进程那边再保留 navigator.clipboard / execCommand 两级兜底
   *   （这样在浏览器里打开的预览页也能复制）。
   *
   * @param {string} text 要复制的文本（回答的原始 Markdown）
   * @returns {Promise<boolean>} 是否写入成功
   */
  copyText(text) {
    return ipcRenderer.invoke('pet:copy-text', String(text == null ? '' : text));
  },

  /**
   * 把渲染进程的自检信息报给主进程，由主进程打到终端（Phase 3 新增）。
   * 只有「localStorage 能不能用 / 有没有存过 key」这几个布尔值，
   * 不含 key 本身 —— 日志是给人看的，绝不把密钥写进日志。
   * @param {{localStorage: boolean, hasKey: boolean, cspConnect?: string}} info
   */
  reportReady(info) {
    ipcRenderer.send('pet:renderer-ready', info);
  },

  // ---------------------------------------------------------------------------
  // Phase 3.18：番茄钟
  //
  // 计时器住主进程（渲染进程会被系统节流），这里只做「问状态 / 下命令 / 收推送」。
  // 两条推送都是**只把数据交出去**，不暴露 event 对象 —— 渲染进程拿不到
  // sender，也就没法反向操作其它窗口。
  // ---------------------------------------------------------------------------

  /**
   * 开始一轮计时。
   * @param {'focusing'|'resting'} phase
   * @returns {Promise<{phase: string, remainingMs: number, totalMs: number}>}
   */
  pomodoroStart(phase) {
    return ipcRenderer.invoke(
      'pomodoro:start',
      phase === 'resting' ? 'resting' : 'focusing'
    );
  },

  /** 停止计时，回到 idle */
  pomodoroStop() {
    return ipcRenderer.invoke('pomodoro:stop');
  },

  /** 当前状态（窗口重开 / 首屏兜底用） */
  pomodoroState() {
    return ipcRenderer.invoke('pomodoro:state');
  },

  /**
   * 每秒一次的剩余时间推送。
   * @param {(snapshot: {phase: string, remainingMs: number, totalMs: number}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onPomodoroTick(handler) {
    const listener = (_event, snapshot) => {
      if (typeof handler === 'function') handler(snapshot);
    };
    ipcRenderer.on('pomodoro:tick', listener);
    return () => ipcRenderer.removeListener('pomodoro:tick', listener);
  },

  /**
   * 一轮结束时推送一次。
   * @param {(payload: {finished: string, next: string, phase: string, remainingMs: number, totalMs: number}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onPomodoroDone(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('pomodoro:done', listener);
    return () => ipcRenderer.removeListener('pomodoro:done', listener);
  },

  // ---------------------------------------------------------------------------
  // 工作台联动（Phase 4）
  //   桌宠只知道「工作台此时此刻在做什么」这一层粗粒度状态，
  //   拿不到会话内容、拿不到提问正文。
  // ---------------------------------------------------------------------------

  /**
   * 工作台状态推送：场景（work/eat/sleep）、DSH 连接状态、专注剩余时间。
   * 每秒最多一次，只用来画桌面上的小状态条。
   * @param {(info: {state: string, dsh: string, dshMessage: string,
   *                 focus: {phase: string, remainingMs: number, durationMs: number}}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onHallState(handler) {
    const listener = (_event, info) => {
      if (typeof handler === 'function') handler(info);
    };
    ipcRenderer.on('pet:hall-state', listener);
    return () => ipcRenderer.removeListener('pet:hall-state', listener);
  },

  /**
   * 工作台事件：批准请求 / 团队任务结束 / 工作台导入人格（工作记忆）。
   * 主进程在推送前会把桌宠窗口 showInactive 出来，这里只负责往聊天流里写。
   */
  onHallEvent(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('pet:hall-event', listener);
    return () => ipcRenderer.removeListener('pet:hall-event', listener);
  },

  /**
   * 工作台 ↔ 桌宠的同步请求（D79：记忆读写、好感度读写）。
   * 只有渲染层持有 state-store，主进程改文件会被合并写覆盖，
   * 所以主进程发请求过来，在这里执行完把结果回传。
   */
  onSyncRequest(handler) {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, msg) => {
      const id = msg && msg.id;
      Promise.resolve()
        .then(() => handler(msg))
        .then((res) => {
          ipcRenderer.send('pet:sync-result', { id, ok: true, ...(res || {}) });
        })
        .catch((err) => {
          ipcRenderer.send('pet:sync-result', { id, ok: false, message: err && err.message ? err.message : '处理失败' });
        });
    };
    ipcRenderer.on('pet:sync-request', listener);
    return () => ipcRenderer.removeListener('pet:sync-request', listener);
  },

  /**
   * 要进工作台了：球先缩下去再被隐藏（主进程 170ms 后才 hide）。
   * 收到就加一个离场动画，别等窗口自己消失。
   * @param {() => void} handler
   * @returns {() => void} 取消订阅
   */
  onDepart(handler) {
    const listener = () => {
      if (typeof handler === 'function') handler();
    };
    ipcRenderer.on('pet:depart', listener);
    return () => ipcRenderer.removeListener('pet:depart', listener);
  },

  /**
   * 从工作台回来了：球弹一下再定格，接住窗口关闭后的空档。
   * @param {() => void} handler
   * @returns {() => void} 取消订阅
   */
  onArrive(handler) {
    const listener = () => {
      if (typeof handler === 'function') handler();
    };
    ipcRenderer.on('pet:arrive', listener);
    return () => ipcRenderer.removeListener('pet:arrive', listener);
  },

  // ---------------------------------------------------------------------------
  // Phase 5：开机自启 + 系统电源事件
  // ---------------------------------------------------------------------------

  /**
   * 读真实的登录项状态。开发态会返回 { supported:false, reason:'dev' }。
   * @returns {Promise<{supported: boolean, enabled: boolean, reason: string}>}
   */
  autostartState() {
    return ipcRenderer.invoke('pet:autostart-state');
  },

  /**
   * 设置开机自启，返回读回的最终状态（不信主进程的「成功」，只信读回值）。
   * @param {boolean} on
   * @returns {Promise<{supported: boolean, enabled: boolean, reason: string}>}
   */
  setAutostart(on) {
    return ipcRenderer.invoke('pet:autostart-set', on === true);
  },

  /**
   * 系统电源事件：lock / unlock / suspend / resume。
   * 锁屏了就睡，解锁回来打个招呼；系统休眠同理。
   * @param {(payload: {kind: string, at: number}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onPowerEvent(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('pet:power', listener);
    return () => ipcRenderer.removeListener('pet:power', listener);
  },

  // ---------------------------------------------------------------------------
  // Phase 5.1：延时提醒
  // ---------------------------------------------------------------------------

  /**
   * 试着把一句话当提醒指令处理。
   * 解析和执行都在主进程，渲染进程只负责「值不值得问一句」。
   * @param {string} text
   * @returns {Promise<{matched: boolean, reply: string}>}
   */
  reminderTry(text) {
    return ipcRenderer.invoke('pet:reminder-try', String(text == null ? '' : text));
  },

  /**
   * 当前未触发的提醒，按时间升序。
   * @returns {Promise<Array<{id: string, text: string, dueAt: number, createdAt: number}>>}
   */
  reminderList() {
    return ipcRenderer.invoke('pet:reminder-list');
  },

  /**
   * 到点提醒：主进程已经把她叫出来了，这里只管说话。
   * @param {(payload: {items: Array<{id: string, text: string, dueAt: number}>}) => void} handler
   * @returns {() => void} 取消订阅
   */
  /**
   * 工作台的招式库要挑 3 个招式，需要借用这里的 API 密钥。
   * 请求由主进程转发过来，算完必须原路回一个结果。
   * @param {(payload: {requestId: string, payload: object}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onRecommend(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('pet:recommend', listener);
    return () => ipcRenderer.removeListener('pet:recommend', listener);
  },

  /** 把推荐结果交回主进程，再由它送到工作台 */
  recommendReply(requestId, result) {
    ipcRenderer.send('pet:recommend-result', {
      requestId: String(requestId || ''),
      result: result || { ok: false, message: '空结果' },
    });
  },

  onReminderFired(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('pet:reminder', listener);
    return () => ipcRenderer.removeListener('pet:reminder', listener);
  },

  // ---------------------------------------------------------------------------
  // Phase 3.21：剪贴板监听
  //   开关在主进程（它才拿得到系统剪贴板），渲染进程只说「开 / 关」。
  //   命中时主进程推一条 { kind, text, at }，渲染进程决定说什么。
  // ---------------------------------------------------------------------------

  /**
   * 开 / 关剪贴板轮询。关掉后主进程立刻停表，不再读剪贴板。
   * @param {boolean} on
   */
  setClipboardWatch(on) {
    ipcRenderer.send('clipboard:set-watch', on === true);
  },

  /**
   * 剪贴板命中推送。
   * @param {(payload: {kind: 'error'|'code', text: string, at: number}) => void} handler
   * @returns {() => void} 取消订阅
   */
  onClipboardHint(handler) {
    const listener = (_event, payload) => {
      if (typeof handler === 'function') handler(payload);
    };
    ipcRenderer.on('clipboard:hint', listener);
    return () => ipcRenderer.removeListener('clipboard:hint', listener);
  },

  // ---------------------------------------------------------------------------
  // [AI-GEN] Phase 4：系统级助理（文件 / 应用 / 网页）
  //
  // 这里只是把 7 个固定通道包一层，**不暴露 ipcRenderer 本体**：
  // 渲染进程没法自己拼 channel，也就没法调用白名单之外的任何主进程能力。
  //
  // 所有方法都返回 { ok: true, ... } 或 { ok: false, error: string }，
  // 不会把异常抛到页面里（主进程已经统一兜住了）。
  // ---------------------------------------------------------------------------

  /**
   * 在指定目录下按文件名搜索；不传目录时主进程默认搜家目录。
   * @param {string} dirPath 目录（支持 ~ / 桌面 / 中文别名）
   * @param {string} keyword 文件名关键词（支持 * ? 通配）
   * @returns {Promise<{ok: boolean, start?: string, results?: Array<object>, error?: string}>}
   */
  findFile(dirPath, keyword) {
    return ipcRenderer.invoke('sys-find-file', dirPath, keyword);
  },

  /**
   * 新建空文件（父目录不存在会自动创建；已存在则失败，绝不覆盖）。
   * @param {string} fullPath
   * @returns {Promise<{ok: boolean, path?: string, error?: string}>}
   */
  createFile(fullPath) {
    return ipcRenderer.invoke('sys-create-file', fullPath);
  },

  /**
   * 新建文件夹（父目录不存在会自动创建；已存在则失败，绝不覆盖）。
   * 与 createFile 共用主进程红线，同样要过二次确认。
   * @param {string} fullPath
   * @returns {Promise<{ok: boolean, path?: string, isDir?: boolean, error?: string}>}
   */
  createDir(fullPath) {
    return ipcRenderer.invoke('sys-create-dir', fullPath);
  },

  /**
   * 移动 / 重命名。
   * @param {string} oldPath
   * @param {string} newPath 纯文件名时相对源文件所在目录
   * @returns {Promise<{ok: boolean, from?: string, to?: string, error?: string}>}
   */
  moveFile(oldPath, newPath) {
    return ipcRenderer.invoke('sys-move-file', oldPath, newPath);
  },

  /**
   * 移入系统回收箱（shell.trashItem）。
   * ⚠️ 主进程没有任何 fs.unlink 路径，删除不可逆的物理删除在这里不存在。
   * @param {string} fullPath
   * @returns {Promise<{ok: boolean, path?: string, error?: string}>}
   */
  trashFile(fullPath) {
    return ipcRenderer.invoke('sys-trash-file', fullPath);
  },

  /**
   * 打开 macOS 应用。
   * @param {string} appName 例如「计算器」「Visual Studio Code」
   * @returns {Promise<{ok: boolean, app?: string, error?: string}>}
   */
  openApp(appName) {
    return ipcRenderer.invoke('sys-open-app', appName);
  },

  /**
   * 打开网页（只允许 http / https）。
   * @param {string} url
   * @returns {Promise<{ok: boolean, url?: string, error?: string}>}
   */
  openUrl(url) {
    return ipcRenderer.invoke('sys-open-url', url);
  },

  /**
   * 当前系统时间。
   * @returns {Promise<{ok: boolean, date: string, clock: string, weekday: string, ...}>}
   */
  getTime() {
    return ipcRenderer.invoke('sys-get-time');
  },

  /**
   * 解析用户输入的路径（展开 ~ / 中文别名 / 相对路径），只读、不写盘。
   * 确认气泡用它显示绝对路径，解析规则和真正执行时一致。
   * @param {string} rawPath
   * @param {string} [baseDir] 相对路径基准（移动/重命名时传源文件所在目录）
   * @returns {Promise<{ok: boolean, path?: string, dir?: string, error?: string}>}
   */
  resolvePath(rawPath, baseDir, sourcePath) {
    return ipcRenderer.invoke('sys-resolve-path', rawPath, baseDir, sourcePath);
  },

  // ---- P0：计划文件（本周 md） ----
  /** 读本周计划；文件不存在时主进程会建模板 */
  planLoad() {
    return ipcRenderer.invoke('plan:load');
  },

  /** 写回待办；todos 是完整数组，deletes 是本次删掉的 id */
  planSave(todos, deletes) {
    return ipcRenderer.invoke('plan:save', todos, deletes);
  },

  /** 在 Finder / 资源管理器里定位计划文件夹 */
  mailStatus() {
    return ipcRenderer.invoke('mail:status');
  },

  mailTest(cfg) {
    return ipcRenderer.invoke('mail:test', cfg || {});
  },

  mailConnect(cfg) {
    return ipcRenderer.invoke('mail:connect', cfg || {});
  },

  mailDisconnect(payload) {
    return ipcRenderer.invoke('mail:disconnect', payload || {});
  },

  mailSync(payload) {
    return ipcRenderer.invoke('mail:sync', payload || {});
  },

  shotRead() {
    return ipcRenderer.invoke('shot:read');
  },

  mailDigest(payload) {
    return ipcRenderer.invoke('mail:digest', payload || {});
  },

  expressGet() {
    return ipcRenderer.invoke('express:get');
  },

  expressSet(patch) {
    return ipcRenderer.invoke('express:set', patch || {});
  },

  weeklyPending(model) {
    return ipcRenderer.invoke('weekly:pending', String(model || ''));
  },

  weeklyObserve(week, text) {
    return ipcRenderer.invoke('weekly:observe', String(week == null ? '' : week), String(text == null ? '' : text));
  },

  memoryDay(day, model) {
    return ipcRenderer.invoke('memory:day', String(day == null ? '' : day), String(model || ''));
  },

  memoryDigestDelete(day, model) {
    return ipcRenderer.invoke('memory:digest-delete', String(day == null ? '' : day), String(model || ''));
  },

  memoryDigestClear(model) {
    return ipcRenderer.invoke('memory:digest-clear', String(model || ''));
  },

  memoryProfileGet(model) {
    return ipcRenderer.invoke('memory:profile-get', String(model || ''));
  },

  memoryProfileSet(text, source, model) {
    return ipcRenderer.invoke('memory:profile-set', String(text == null ? '' : text), source === 'auto' ? 'auto' : 'user', String(model || ''));
  },

  memoryDigest(day, text, model) {
    return ipcRenderer.invoke('memory:digest', String(day == null ? '' : day), String(text == null ? '' : text), String(model || ''));
  },

  planReveal() {
    return ipcRenderer.invoke('plan:reveal');
  },

  /** 把模型排好的周安排写到「计划/安排-YYYY-Www.md」 */
  alert(text) {
    return ipcRenderer.invoke('pet:alert', text);
  },
  scheduleRead(weekKey) {
    return ipcRenderer.invoke('plan:read-schedule', weekKey);
  },
  notifySchedule() {
    return ipcRenderer.invoke('plan:schedule-sync');
  },
  onSchedule(cb) {
    ipcRenderer.on('plan:schedule-changed', (event, payload) => {
      try { cb(payload || {}); } catch (err) {}
    });
  },
  scheduleSave(text, weekKey) {
    return ipcRenderer.invoke('plan:write-schedule', String(weekKey || ''), String(text || ''));
  },

  /** 读当天的日记（自动小结块与随手记分开返回） */
  journalDay() {
    return ipcRenderer.invoke('journal:day');
  },

  /** 只写随手记块，不动自动小结 */
  journalNote(text) {
    return ipcRenderer.invoke('journal:note', text);
  },

  /** 打开「今天」窗口；小结数字随请求带过去 */
  planOpen(summary) {
    return ipcRenderer.invoke('plan:open', summary);
  },

  /** 最近几周的完成率（排计划时要看「上次排多了没有」） */
  weeklyTrend() {
    return ipcRenderer.invoke('weekly:trend');
  },

  /** 「关于我」在大窗里被改：桌宠这边马上用新版本，不用重启 */
  onProfileChanged(cb) {
    const fn = (_event, payload) => {
      try {
        cb(payload);
      } catch (err) {
        /* 渲染层自己的错，不影响事件链 */
      }
    };
    ipcRenderer.on('memory:profile-changed', fn);
    return () => ipcRenderer.removeListener('memory:profile-changed', fn);
  },

  /** 另一个窗口改了计划：监听最新列表 */
  onPlanOpenPicker(cb) {
    ipcRenderer.on('plan:open-picker', () => cb());
  },

  onPlanChanged(cb) {
    const fn = (_event, items) => {
      try {
        cb(items);
      } catch (err) {
        /* 渲染层自己的错，不影响事件链 */
      }
    };
    ipcRenderer.on('plan:changed', fn);
    return () => ipcRenderer.removeListener('plan:changed', fn);
  },

  /** 把当天小结写进日记文件（自动块，不碰用户写的内容） */
  journalWrite(summary) {
    return ipcRenderer.invoke('journal:write', summary);
  },
});

// -----------------------------------------------------------------------------
// 拖放安全：窗口不接受「把文件/链接拖进来导航」
//
// 主进程已经用 will-navigate 拦导航，这里再挡一层默认拖放行为。否则用户拖一张
// 图片/HTML 进来，Chromium 可能先把页面导航走，再触发 will-navigate，体验上已经
// 闪了一下；而且拖放落到输入框时也不该变成「打开文件」。
// -----------------------------------------------------------------------------
function blockDropNavigation() {
  const stop = (event) => {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  };
  ['dragover', 'drop'].forEach((type) => {
    document.addEventListener(type, stop, true);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', blockDropNavigation, { once: true });
} else {
  blockDropNavigation();
}
