# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.2.1] - 2026-11-11

### Fixed

- **装了 DSH 也连不上（Windows）**：「dsh 路径」以前只接受可执行文件，
  用户填的是安装目录（`C:\Users\…\deepseek-harness`）就会被直接拒绝，
  之后没有任何兜底能定位到 dsh，界面一直停在「未找到」，看起来像登录失败。
  - 路径框现在接受目录，自动在 `bin/`、`cli/bin/`、`runtime/cli/bin/`、
    `resources/runtime/cli/bin/`、`node_modules/.bin/` 里找
  - 新增四级兜底：手填路径 → 已知安装位置 → PATH → 系统命令（`where dsh`）
- **macOS 同一处问题**：从 Finder 启动的桌宠拿不到终端 PATH，
  用 nvm / pnpm / volta 装的 dsh 明明能跑却找不到。
  现在会跑一次登录 shell 的 `command -v dsh` 兜底。
- 诊断面板新增「dsh 来源」，直接说明是在哪一级找到的；
  保存路径时立刻解析并回报，目录里没有 dsh 会明确说「已记住这个路径，但里面没找到」。

## [Unreleased]

### Fixed

- 大厅「工作中」状态卡死：探针的 `busy=false` 信号一旦丢失（视图重建、渲染进程重连），状态会永久停在工作中。
  - 空闲判定改为可重排的自愈轮询，guard 命中只推迟、不终止
  - 生成信号持续超过 12 分钟视为失效，强制恢复空闲计时
  - 新视图注入探针时重置 `dshBusy`，避免旧视图的 `busy=true` 残留

## [0.2.0] - 2026-11-11

### Added

- **离线人格兜底**：没填 Key 或请求失败时走本地台词库，不再沉默或只报错
- **首启引导**：3 步卡片（点我说话 / 右键看我 / 填饭卡）+ 悬停 800ms 提示，只弹一次
- **每日小结**：切天自动翻页，统计消息数、好感差值、猜拳战绩、待办完成与相处时长；21 点后打开气泡会邀请你看一次
- **小结工作台栏**：工作台左栏显示今天的会话与耗时（读 DSH 会话缓存）
- **隐藏彩蛋**：猜拳十连胜会收到一封「制作人的信」，折叠态纸背朝外，展开后可 Esc 收好；看过之后「其他」里留一个重读入口
- **工作台缺后端引导**：没装 DSH 时给出下载页按钮和「我已安装，重试」，不再报「连接失败」

### Changed

- 存储从 `localStorage` 迁到 `userData/state.json`，API Key 改走 `safeStorage`；设置里可导出/导入人格
- 窗口位置改为记住显示器与坐标，拔掉副屏会回到主屏
- 桌宠在副屏被拖出边缘时会换屏，托盘提供兜底入口

### Fixed

- 首次启动在没有存档的机器上会读到空状态，导致好感与见面次数归零
- 工作台在找不到 `dsh` 命令时误报「连接失败」，即使已经填过地址

## [0.1.1] - 2026-11-09

### Added

- Windows x64 支持：安装版（NSIS）与免安装版（portable）
- Windows 托盘图标（16px）与左键单击显示/隐藏
- Windows 全局快捷键 `Ctrl+Alt+P` / `Ctrl+Alt+H` / `Ctrl+Alt+Q`

### Changed

- 桌宠鼠标穿透在 Windows 上改为主进程光标轮询实现，复用同一套命中检测
- 打开应用改为 `cmd /c start`，并补充 Windows 应用别名（calc / notepad / explorer / ms-settings 等）
- 路径别名、写入红线、回收站语义按平台分支；Windows 不再套用 `.Trash`
- 输入法降层级逻辑仅保留在 macOS
- 工作台支持 Windows 下的 `dsh`（`.cmd` / `.exe` 垫片），停服改用 `taskkill /T /F`
- 安装包文件名统一为连字符形式

### Fixed

- 拖拽桌宠时鼠标移出窗口（多显示器）会丢失 `mouseup`，导致窗口一直不穿透并挡住桌面

## [0.1.0] - 2026-11-09

### Added

- 首个版本：桌宠气泡对话、姿态动画、天气、工作台（DSH 集成）
- macOS Apple Silicon 安装包（dmg / zip），ad-hoc 签名、未公证
- 托盘菜单、全局快捷键 `⌃⌥P` / `⌃⌥H` / `⌃⌥Q`
