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

contextBridge.exposeInMainWorld('petAPI', {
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
});
