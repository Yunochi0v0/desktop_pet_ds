# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Fixed

- 大厅「工作中」状态卡死：探针的 `busy=false` 信号一旦丢失（视图重建、渲染进程重连），状态会永久停在工作中。
  - 空闲判定改为可重排的自愈轮询，guard 命中只推迟、不终止
  - 生成信号持续超过 12 分钟视为失效，强制恢复空闲计时
  - 新视图注入探针时重置 `dshBusy`，避免旧视图的 `busy=true` 残留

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
