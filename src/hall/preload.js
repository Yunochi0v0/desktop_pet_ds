'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hallAPI', {
  /** 真实平台，渲染层据此决定快捷键显示 Ctrl/Alt 还是 ⌘/⌥ */
  platform: process.env.PET_FORCE_PLATFORM || process.platform,

  /** 把显示器屏幕区域的矩形告诉主进程，用来放置 WebContentsView */
  setDshBounds(rect) {
    ipcRenderer.send('hall:set-dsh-bounds', rect);
  },

  openBiliPanel() {
    return ipcRenderer.invoke('hall:open-bili-panel');
  },

  getBiliBridgeState() {
    return ipcRenderer.invoke('hall:bili-state');
  },

  getConfig() {
    return ipcRenderer.invoke('hall:get-config');
  },

  setDshUrl(url) {
    return ipcRenderer.invoke('hall:set-dsh-url', String(url || ''));
  },

  /** 选一个文件夹并登记成新的工作区（选择 + 写入一次完成） */
  pickWorkspace() {
    return ipcRenderer.invoke('hall:pick-workspace');
  },

  /** 打开工作台后端（DSH）的官网下载页 */
  openBackendDownload() {
    return ipcRenderer.invoke('hall:open-backend-download');
  },

  /** 读一个内置环境音的原始字节（MP3） */
  readSound(kind) {
    return ipcRenderer.invoke('hall:read-sound', String(kind || ''));
  },

  /** 把 DSH 桌面版的插件与模型配置同步到工作台用的 profile */
  syncDesktopProfile() {
    return ipcRenderer.invoke('hall:sync-desktop-profile');
  },

  onSyncProgress(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:sync-progress', fn);
    return () => ipcRenderer.removeListener('hall:sync-progress', fn);
  },

  /** 打开 DSH 页面的开发者工具（看 Network / Console） */
  openDshDevTools() {
    return ipcRenderer.invoke('hall:open-dsh-devtools');
  },

  /** 装完回来重新探测，不用重启应用 */
  recheckBackend() {
    return ipcRenderer.invoke('hall:recheck-backend');
  },

  /** 检查是否已有可用的 DeepSeek 凭证 */
  getOnboarding() {
    return ipcRenderer.invoke('hall:get-onboarding');
  },

  /** 把用户自己的 API Key 写进 DSH 凭证，并重启自建服务 */
  saveApiKey(key) {
    return ipcRenderer.invoke('hall:save-api-key', String(key || ''));
  },

  /** 走 DeepSeek 账号授权（会打开系统浏览器），完成后自动写入凭证 */
  startLogin() {
    return ipcRenderer.invoke('hall:start-login');
  },

  cancelLogin() {
    return ipcRenderer.invoke('hall:cancel-login');
  },

  /** 复制文本到系统剪贴板（登录页「复制登录链接」用） */
  copyText(text) {
    return ipcRenderer.invoke('hall:copy-text', String(text || ''));
  },

  /** 账号已登录时，删除不再使用的 API Key */
  removeApiKey() {
    return ipcRenderer.invoke('hall:remove-api-key');
  },

  /** 退出 DeepSeek 账号：断开 DSH 并回到登录界面 */
  signOut() {
    return ipcRenderer.invoke('hall:sign-out');
  },

  /** 退出整个 Desktop Pet（工作台 + 桌宠），不是只退出登录 */
  quitApp() {
    return ipcRenderer.invoke('hall:quit-app');
  },

  onLoginStatus(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:login-status', fn);
    return () => ipcRenderer.removeListener('hall:login-status', fn);
  },

  // ---- 人格系统 ----

  /** 读取当前工作区的人格状态（开关、位置、行号） */
  personaStatus() {
    return ipcRenderer.invoke('hall:persona-status');
  },

  /** 此刻能不能改人格（团队模式 / 团队任务在跑时为 false，按钮要变灰） */
  personaGuard() {
    return ipcRenderer.invoke('hall:persona-guard');
  },

  /** 应用人格：level = off | tone | full，scope = team | private */
  personaApply(payload) {
    return ipcRenderer.invoke('hall:persona-apply', payload || {});
  },

  /** 读当前人格正文（persona.md + AGENTS.md 里已写入的那段） */
  personaText() {
    return ipcRenderer.invoke('hall:persona-text');
  },

  /** 保存自定义人格正文；开启中会立刻同步到 AGENTS.md */
  personaSave(text) {
    return ipcRenderer.invoke('hall:persona-save', { text: String(text || '') });
  },

  personaPresets() {
    return ipcRenderer.invoke('hall:persona-presets');
  },

  /** 桌宠里有独立人格文本的模型（用于「从模型导入」下拉） */
  personaModelOptions() {
    return ipcRenderer.invoke('hall:persona-model-options');
  },

  /** 把某个模型的人格快照写进当前工作区（一次性，不建立同步） */
  personaImportModel(modelId) {
    return ipcRenderer.invoke('hall:persona-import-model', { modelId: String(modelId || '') });
  },

  /** 行级 diff：预览人格写入 AGENTS.md 的效果 */
  diffText(before, after) {
    return ipcRenderer.invoke('hall:diff-text', { before: String(before || ''), after: String(after || '') });
  },

  /** 在 Finder / 资源管理器里打开某个工作区 */
  openWorkspaceFolder(folder) {
    return ipcRenderer.invoke('hall:open-workspace-folder', { path: String(folder || '') });
  },

  /** 关闭人格并移除托管块 */
  personaDisable() {
    return ipcRenderer.invoke('hall:persona-disable');
  },

  // ---- 桌宠模式人格 / 记忆同步 / 情感同步（D79）----
  petPersonaStatus() {
    return ipcRenderer.invoke('hall:pet-persona-status');
  },

  petPersonaApply(payload) {
    return ipcRenderer.invoke('hall:pet-persona-apply', payload || {});
  },

  petPersonaDisable() {
    return ipcRenderer.invoke('hall:pet-persona-disable');
  },

  /** 工作台记忆 → 桌宠（只有启用桌宠模式人格后才有去处） */
  petMemorySync() {
    return ipcRenderer.invoke('hall:pet-memory-sync');
  },

  affectionStatus() {
    return ipcRenderer.invoke('hall:affection-status');
  },

  affectionEnable(enabled) {
    return ipcRenderer.invoke('hall:affection-enable', { enabled: Boolean(enabled) });
  },

  onAffectionChanged(handler) {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('hall:affection-changed', listener);
    return () => ipcRenderer.removeListener('hall:affection-changed', listener);
  },

  /** DSH 里已注册的工作区，以及每个目录的人格状态 */
  workspaces() {
    return ipcRenderer.invoke('hall:workspaces');
  },

  /** 把人格切到某个已有工作区 */
  useWorkspace(target) {
    return ipcRenderer.invoke('hall:use-workspace', { path: String(target || '') });
  },

  /** 选择人格所在的工作区目录 */
  chooseWorkspace() {
    return ipcRenderer.invoke('hall:choose-workspace');
  },

  /** 只选择文件夹，不切换；配合 migratePersona 使用 */
  pickFolder() {
    return ipcRenderer.invoke('hall:pick-folder');
  },

  /**
   * 把某个工作区的人格系统搬到另一个工作区。
   * mode: 'copy' 源保留 / 'move' 搬走后清空源
   * options.from 源工作区（默认当前）；options.activate 迁完是否切过去
   */
  migratePersona(target, mode, options = {}) {
    return ipcRenderer.invoke('hall:migrate-persona', {
      path: String(target || ''),
      mode: mode === 'move' ? 'move' : 'copy',
      from: options.from || '',
      activate: options.activate !== false,
    });
  },

  /** 清空某个工作区的人格与记忆，台词保留 */
  clearWorkspace(target) {
    return ipcRenderer.invoke('hall:clear-workspace', { path: String(target || '') });
  },

  // ---- 记忆 ----

  memoryStatus() {
    return ipcRenderer.invoke('hall:memory-status');
  },

  memorySet(enabled) {
    return ipcRenderer.invoke('hall:memory-set', { enabled: Boolean(enabled) });
  },

  memorySync() {
    return ipcRenderer.invoke('hall:memory-sync');
  },

  /** 忘掉单条记忆（按 id） */
  memoryRemove(id) {
    return ipcRenderer.invoke('hall:memory-remove', { id: String(id || '') });
  },

  /** 编辑单条记忆的正文 */
  memoryUpdate(id, text) {
    return ipcRenderer.invoke('hall:memory-update', { id: String(id || ''), text: String(text || '') });
  },

  /** 撤销刚才的删除（把原行加回去） */
  memoryUndo(line) {
    return ipcRenderer.invoke('hall:memory-undo', { line: String(line || '') });
  },

  memoryExport() {
    return ipcRenderer.invoke('hall:memory-export');
  },

  memoryImport() {
    return ipcRenderer.invoke('hall:memory-import');
  },

  // ---- 诊断 ----

  /** dsh 路径、版本、端口、最近日志与可复制的诊断文本 */
  diagnostics() {
    return ipcRenderer.invoke('hall:diagnostics');
  },

  /** 手动指定 dsh 可执行文件路径；空串恢复自动查找 */
  setDshBin(value) {
    return ipcRenderer.invoke('hall:set-dsh-bin', String(value || ''));
  },

  /** 停掉当前服务并重新拉起 */
  restartDsh() {
    return ipcRenderer.invoke('hall:restart-dsh');
  },

  /** 通过主进程写系统剪贴板（file:// 下 navigator.clipboard 不一定可用） */
  // ---- 统计 / 场景 / 提醒 / 台词 ----

  /** 今日陪伴、对话次数、最长专注与最近 7 天 */
  stats() {
    return ipcRenderer.invoke('hall:stats');
  },

  /** 手动切场景：work | eat | sleep */
  setState(next) {
    return ipcRenderer.invoke('hall:set-state', String(next || ''));
  },

  getNotifyMode() {
    return ipcRenderer.invoke('hall:get-notify-mode');
  },

  setNotifyMode(mode) {
    return ipcRenderer.invoke('hall:set-notify-mode', String(mode || ''));
  },

  // ---- 主题 / 环境音 / 勿扰 ----

  setTheme(theme) {
    return ipcRenderer.invoke('hall:set-theme', String(theme || ''));
  },

  setSound(payload) {
    return ipcRenderer.invoke('hall:set-sound', payload || {});
  },

  setDnd(payload) {
    return ipcRenderer.invoke('hall:set-dnd', payload || {});
  },

  // ---- 通知中心 ----

  notices() {
    return ipcRenderer.invoke('hall:notices');
  },

  markNoticesRead() {
    return ipcRenderer.invoke('hall:notices-read');
  },

  clearNotices() {
    return ipcRenderer.invoke('hall:notices-clear');
  },

  // ---- 专注模式 ----

  focusStart(minutes) {
    return ipcRenderer.invoke('hall:focus-start', { minutes });
  },

  focusPause() {
    return ipcRenderer.invoke('hall:focus-pause');
  },

  focusResume() {
    return ipcRenderer.invoke('hall:focus-resume');
  },

  focusStop() {
    return ipcRenderer.invoke('hall:focus-stop');
  },

  focusSkipBreak() {
    return ipcRenderer.invoke('hall:focus-skip-break');
  },

  focusState() {
    return ipcRenderer.invoke('hall:focus-state');
  },

  // ---- 本地用量 / 最近会话 ----

  usage() {
    return ipcRenderer.invoke('hall:usage');
  },

  // 独立小窗口：用量 / 通知 / 招式库
  openPanel(name, ctx) {
    return ipcRenderer.invoke('hall:open-panel', String(name || ''), ctx || {});
  },

  closePanel(name) {
    return ipcRenderer.invoke('hall:close-panel', String(name || ''));
  },

  copyText(text) {
    return ipcRenderer.invoke('hall:copy-text', { text: String(text || '') });
  },

  // ---- 脚本钩子 ----

  hooksGet() {
    return ipcRenderer.invoke('hall:hooks-get');
  },

  hooksSave(hooks) {
    return ipcRenderer.invoke('hall:hooks-save', { hooks: Array.isArray(hooks) ? hooks : [] });
  },

  hooksTest(id) {
    return ipcRenderer.invoke('hall:hooks-test', { id: String(id || '') });
  },

  /** 当前工作区 .pet/quotes.json 里的自定义台词 */
  quotes() {
    return ipcRenderer.invoke('hall:quotes');
  },

  openLog() {
    return ipcRenderer.invoke('hall:open-log');
  },

  focusWindow() {
    return ipcRenderer.invoke('hall:focus-window');
  },

  // ---- 人格包 ----

  exportPack() {
    return ipcRenderer.invoke('hall:pack-export');
  },

  pickPack() {
    return ipcRenderer.invoke('hall:pack-pick');
  },

  applyPack(payload) {
    return ipcRenderer.invoke('hall:pack-apply', payload || {});
  },

  /** 取人格迁移使用说明的 HTML（由大厅弹窗渲染） */
  guide() {
    return ipcRenderer.invoke('hall:guide');
  },

  /** 是否由桌宠自动启动 `dsh web` */
  setAutoStart(enabled) {
    return ipcRenderer.invoke('hall:set-auto-start', Boolean(enabled));
  },

  reconnect() {
    return ipcRenderer.invoke('hall:reconnect');
  },

  getState() {
    return ipcRenderer.invoke('hall:get-state');
  },

  close() {
    ipcRenderer.send('hall:close');
  },

  /** 主进程要矩形时回调：视图刚创建、窗口从隐藏变可见都会问一次 */
  onRequestBounds(cb) {
    ipcRenderer.on('hall:request-bounds', () => cb());
  },

  /** 打开设置面板时临时隐藏 DSH 视图，避免原生层盖住面板 */
  setDshVisible(visible) {
    ipcRenderer.send('hall:set-dsh-visible', Boolean(visible));
  },

  // ---- 招式库 ----

  /** 读一条招式的正文：返回 { ok, text, html }，html 已由主进程渲染好 */
  playText(id) {
    return ipcRenderer.invoke('hall:play-text', String(id || ''));
  },

  /** 推荐用的现场信号：最近会话标题、项目路径、技术栈、改动文件 */
  playSignals() {
    return ipcRenderer.invoke('hall:play-signals');
  },

  /** 让模型从招式里挑 3 个。走桌宠的密钥，15 秒超时 */
  recommend(payload) {
    return ipcRenderer.invoke('hall:recommend', payload || {});
  },

  onState(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:state', fn);
    return () => ipcRenderer.removeListener('hall:state', fn);
  },

  onDshStatus(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:dsh-status', fn);
    return () => ipcRenderer.removeListener('hall:dsh-status', fn);
  },

  // ---- 工作台映射（自绘 UI ← DSH 页面快照）----

  /** 主进程推来的 DSH 快照：会话列表、当前消息、忙闲、批准 */
  onMapState(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:map-state', fn);
    return () => ipcRenderer.removeListener('hall:map-state', fn);
  },

  /** 把用户操作送回 DSH 页面（openSession / send / newSession / stop / approve…） */
  mapCmd(name, arg) {
    // 对象参数（openSession 的 {id, ws}）要原样过 IPC，String() 会变成 [object Object]
    const value = arg && typeof arg === 'object' ? arg : arg == null ? '' : String(arg);
    return ipcRenderer.invoke('hall:map-cmd', String(name || ''), value);
  },

  /** 另开一个独立的 DSH 原生窗口（不覆盖大厅）；target='plugins' 时顺便点开插件市场 */
  openNative(target) {
    return ipcRenderer.invoke('hall:open-native', target == null ? '' : String(target));
  },

  /** 团队职责绑定：读 / 写 / 预检 */
  teamGet() {
    return ipcRenderer.invoke('hall:team-get');
  },
  teamSet(bindings) {
    return ipcRenderer.invoke('hall:team-set', { bindings });
  },
  teamCheck(payload) {
    return ipcRenderer.invoke('hall:team-check', payload && typeof payload === 'object' ? payload : {});
  },

  /** 团队任务：开跑 / 取消 / 查状态 / 预览任务单 */
  teamRun(payload) {
    return ipcRenderer.invoke('hall:team-run', payload && typeof payload === 'object' ? payload : {});
  },
  teamCancel() {
    return ipcRenderer.invoke('hall:team-cancel');
  },
  stopAll() {
    return ipcRenderer.invoke('hall:stop-all');
  },
  teamRunState() {
    return ipcRenderer.invoke('hall:team-run-state');
  },
  teamPreview(payload) {
    return ipcRenderer.invoke('hall:team-preview', payload && typeof payload === 'object' ? payload : {});
  },
  onTeamRun(listener) {
    if (typeof listener !== 'function') return () => {};
    const wrapped = (_event, run) => listener(run);
    ipcRenderer.on('hall:team-run', wrapped);
    return () => ipcRenderer.removeListener('hall:team-run', wrapped);
  },

  /** 读 DSH 内置设置的条目（自绘页用，旧的 DOM 映射接口） */
  dshSettings() {
    return ipcRenderer.invoke('hall:dsh-settings');
  },
  /** DSH 官方设置：直接读 profile 的 cordis.patch.yml */
  dshConfig() {
    return ipcRenderer.invoke('hall:dsh-config');
  },
  dshConfigSet(patch) {
    return ipcRenderer.invoke('hall:dsh-config-set', patch);
  },
  /** 把 cordis.patch.yml 还原到上一次写入前（写错时的逃生门） */
  dshConfigRestore() {
    return ipcRenderer.invoke('hall:dsh-config-restore');
  },

  /** 打开 DSH 里某一项设置的原生面板 */
  sessionIndex() {
    return ipcRenderer.invoke('hall:session-index');
  },
  /** 手动同步 DSH 的会话列表（归档状态一起刷新） */
  sessionSync() {
    return ipcRenderer.invoke('hall:session-sync');
  },
  /** 单个会话的完整对话（原始 markdown + 思考 + 工具调用） */
  sessionDetail(id) {
    return ipcRenderer.invoke('hall:session-detail', String(id || ''));
  },
  /** 归档 / 取消归档（写 DSH 的 workspace.json） */
  sessionArchive(id, archived) {
    return ipcRenderer.invoke('hall:session-archive', { id: String(id || ''), archived: Boolean(archived) });
  },
  /** 删除：会话目录移进废纸篓 */
  sessionDelete(id) {
    return ipcRenderer.invoke('hall:session-delete', String(id || ''));
  },
  openDshSection(name) {
    return ipcRenderer.invoke('hall:map-cmd', 'openSection', String(name || ''));
  },

  /** DSH 插件：读 / 装 / 卸（profile = web） */
  listPlugins() {
    return ipcRenderer.invoke('hall:plugins');
  },

  installPlugin(name) {
    return ipcRenderer.invoke('hall:plugin-install', String(name || ''));
  },

  removePlugin(name) {
    return ipcRenderer.invoke('hall:plugin-remove', String(name || ''));
  },

  /** 'workbench' = 自绘；'native' = 露出 DSH 原页面 */
  setViewMode(mode) {
    ipcRenderer.send('hall:view-mode', String(mode || ''));
  },

  /** 主进程推来的轻提示：答完了、连接异常之类 */
  onNotify(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:notify', fn);
    return () => ipcRenderer.removeListener('hall:notify', fn);
  },

  /** 桌宠发来的提醒：工作台模式下用 alert 弹一下 */
  onPetAlert(listener) {
    const fn = (_event, text) => listener(String(text || ''));
    ipcRenderer.on('pet:hall-alert', fn);
    return () => ipcRenderer.removeListener('pet:hall-alert', fn);
  },

  /** 通知中心新增一条 */
  onNotice(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:notice', fn);
    return () => ipcRenderer.removeListener('hall:notice', fn);
  },

  /** 通知被全部读过（比如打开了通知窗口），大厅把红点灭掉 */
  onNoticesRead(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:notices-read-state', fn);
    return () => ipcRenderer.removeListener('hall:notices-read-state', fn);
  },

  /** 专注模式状态变化 */
  onFocus(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:focus', fn);
    return () => ipcRenderer.removeListener('hall:focus', fn);
  },

  /** 脚本钩子跑完一条 */
  onHooksResult(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:hooks-result', fn);
    return () => ipcRenderer.removeListener('hall:hooks-result', fn);
  },

  /** 主题切换（主进程是唯一真源，命令面板也会改） */
  onTheme(listener) {
    const fn = (_event, payload) => listener(payload);
    ipcRenderer.on('hall:theme', fn);
    return () => ipcRenderer.removeListener('hall:theme', fn);
  },
});
