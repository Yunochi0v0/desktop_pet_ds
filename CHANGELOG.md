# 更新日志

## [0.3.3] - 2026-11-21

### Changed

- **应用显示名从 Prompt Pet 改为 Desktop Pet**：窗口标题、托盘、通知、菜单、
  安装包与快捷方式统一。
- **数据目录保持不变**：`userData` 仍固定为 `Prompt Pet`（`src/main.js` 显式 `setPath`），
  升级后设置、API Key、人格记忆不会丢。
- macOS / Windows 安装包文件名改为 `Desktop-Pet-*`，`appId` 未变。

## [0.3.2] - 2026-11-21

### Fixed

- **Windows：登录页只能填 DSH 地址，网页登录走不通。**
  - 按钮文案从英文 `SIGN IN WITH DEEPSEEK` 改成「用 DeepSeek 账号登录」，
    下面一行明说「会打开默认浏览器」——中文用户不会再把它当成「填地址」的前置步骤。
  - `shell.openExternal` 被安全软件拦掉时**不再中断登录**：授权链接已经推给界面，
    登录页会多出「复制登录链接」，粘到浏览器里可以继续完成授权。
  - 平台请求失败时把 `fetch failed` / 证书错误翻译成可操作的话（检查代理、校准系统时间）。

### Changed

- **工作台字号整体上调一档**：203 处 `font-size` 重排，最小字号 7px → 11px；
  设置项 label 9.5px → 12px，对话框正文 12px → 13.5px。
- **DSH 原生对话区放大 12%**（`setZoomFactor(1.12)`），输入框、消息、DSH 设置一起变大。

## [0.3.1] - 2026-11-12

### Fixed

- **macOS 启动时弹「Prompt Pet 想要访问你的钥匙串」并卡成「没有响应」。**
  原因：API Key 原来用 `safeStorage` 加密，macOS 上它把密钥写进 Keychain，
  item 的 ACL 绑定「由哪个签名的 app 创建」。我们没做代码签名/公证，
  每次打包的 ad-hoc 签名都不同，系统就当成了另一个 app，于是每次启动都要
  重新授权。更糟的是读取走 `ipcRenderer.sendSync`：主进程等用户输密码时，
  渲染进程被同步阻塞，macOS 判定「应用启动无响应」，弹出第三个框。

  改法：
  - macOS / Linux 改用 AES-256-GCM + 机器标识派生密钥（`src/secret-store.js`），
    完全绕开钥匙串，零弹窗；文件拷到别的机器解不开。
  - Windows 继续用 DPAPI（本来就不弹窗）。
  - 启动时只问「有没有存过 key」（`pet-secret:has`），不解密，不阻塞。
  - 旧格式密文在用户下次主动打开设置时读一次并自动迁移，之后不再碰钥匙串。

## [0.3.0] - 2026-11-12

### Changed

- **桌宠的语言统一到白熊娘**（依据 `docs/CHARACTER.md`）。之前离线台词、
  系统提示、好感度档位、引导文案都还是「鲸鱼娘 / 傲娇小女仆」那套，
  跟角色设定是两个人。这次全部换掉：
  - 离线台词库 66 句（16 个桶）重写：搭档口吻、句子更短、不撒娇；
  - `SYSTEM_PROMPT` 重写：白熊娘 / 雪原实习生 / 搭档，明确不用「主人」，
    不提鲸鱼、尾巴、白米饭；
  - 吐槽、待办、猜拳、天气、番茄钟、余额、报错、引导、气泡标题一并改；
  - 好感度四档改为「划清界限 / 公事公办 / 搭上手了 / 留在这儿」；
  - 情绪关键词去掉「大肥鱼 / 白米饭」，换成通用冒犯词与「投喂 / 摸头」。

### Added

- **工作台环境音换成实录素材**（雨 / 海浪 / 壁炉 / 白噪音）。原来四种全是
  Web Audio 实时合成，听感偏电子；现在内置 1.2 MB 实录循环音，
  统一响度、首尾交叉淡化，切换音源不会忽大忽小。
  - 音频经主进程 IPC 读取：`file://` 页面里 `<audio>` 接 Web Audio 会被判成
    CORS 零输出（静音），只有拿字节再 `decodeAudioData` 才稳。
  - 文件缺失或解码失败时自动回退到原来的合成路径，不会静音。
  - 素材来源与许可见 `src/assets/sounds/README.md`。

## [0.2.9] - 2026-11-12

### Added

- **工作台新增「同步桌面版配置」**（连接诊断区）。DSH 用 profile 隔离配置：
  桌面版是 `~/.dsh/profiles/desktop`，工作台跑的是 `dsh web` = `profiles/web`，
  两边互不相通；而且桌面版 profile 被 Electron 壳独占（`dsh --profile desktop`
  直接报 `managed exclusively by the Electron application`），没法"刷新"过去。
  这个按钮把桌面版的配置搬过来：

  1. 备份工作台原有配置到 `profiles/web/.sync-backup/<时间>/`
  2. `package.json` 的 bundles 与插件依赖对齐桌面版
  3. 合并 `cordis.patch.yml`——模型 provider（如智谱 GLM、Kimi）就在这一份里
  4. 跑 `dsh plugin --profile web install` 装依赖
  5. 重启 DSH 服务

  失败会自动回滚，不会留下半套配置。同步是"复制"不是"引用"：桌面版以后再
  加模型/装插件，再点一次即可。

## [0.2.8] - 2026-11-12

### Fixed

- **macOS 用户从 dmg 打开报「"Prompt Pet" 已损坏，无法打开。你应该推出磁盘映像」**。
  根因：没有开发者证书时 `mac.identity: null` 会跳过签名，但 Electron 自带的
  可执行文件是 linker-signed（`Identifier=Electron`、`flags=0x20002 adhoc,linker-signed`），
  我们往 bundle 里写了 asar、改了 Info.plist，签名与内容不再匹配：

  ```
  codesign --verify --deep --strict
  → code has no resources but signature indicates they must be present
  ```

  Gatekeeper 把"签名无效"判成最严重的那一档，给的就是"已损坏"，连
  「仍要打开」都不给。

  现在打包结束自动 ad-hoc 重签（`scripts/after-pack.js`）：
  `codesign --verify` 通过、Identifier 正确变成 `com.katzegott.promptpet`，
  用户侧提示降级为「无法验证开发者」，可在「系统设置 → 隐私与安全性」放行。
  有 Developer ID 证书时该脚本自动让路，不影响将来的公证流程。

## [0.2.7] - 2026-11-12

### Fixed

- **DSH 账号登录必定失败，界面报 `HTTP 422`**。根因是平台要求
  `/auth-api/v0/dsh/*` 的每个请求都带客户端身份头，而我们一个都没发：
  `x-client-bundle-id`、`x-client-platform`、`x-client-version`、
  `x-client-locale`、`x-client-timezone-offset`。
  实测对照：
  - 不带 → `422 {"detail":[{"loc":"header.x-client-platform"}]}`
  - 带上 → `200 {"code":0,"data":{"biz_code":1,"biz_msg":"INVALID_CODE"}}`（假 code 的正常反应）

  也就是说：**422 是「缺请求头」，不是「授权码无效」，更不是 Cookie 问题**。
  授权浏览器、本地回调、PKCE 都是好的，卡在最后一步换 token。
- **平台报错只显示状态码**：`platformCall` 以前把响应体整个丢掉，只剩
  「平台返回 HTTP 422」。现在会解析 `detail[].loc` 并拼进错误信息
  （如「平台返回 HTTP 422（header.x-client-platform）」），缺字段能一眼看见。

### Added

- 工作台诊断区新增「DSH 开发者工具」按钮，DSH 视图里也支持 `F12` /
  `Ctrl+Shift+I`（mac 是 `⌘⇧I`）打开。以前 WebContentsView 没有菜单栏，
  用户根本看不到 Network 面板。

## [0.2.6] - 2026-11-12

### Fixed

- **Windows 工作台一直显示「dsh 路径 未找到 / 服务 missing」**：探测链路有两个洞。
  ① 候选目录扫描只看 `%LOCALAPPDATA%\Programs`，产品目录直接放在
  `%LOCALAPPDATA%` 下（中间还夹版本目录）时一处也碰不到；现在把
  `%LOCALAPPDATA%`、`%APPDATA%` 也纳入扫描根。
  ② 目录递归默认深度 3，而官方结构 `resources\runtime\cli\bin\` 在第 4 层，
  带版本目录时在第 5 层；现在默认 5。
  另外新增两级兜底：注册表（见下）与进程表（`Get-CimInstance Win32_Process`），
  dsh 正在运行时直接拿到它的可执行路径。
- **诊断面板看不到「找过哪些地方」**：现在 `dsh 路径` 未找到时会显示试过多少处，
  「复制诊断」里也逐条列出（含 configured / candidate / candidate-dir / path / registry / system / process）。
- **Windows 上 `.cmd` 路径含空格时根本起不来**：npm 全局垫片
  （`...\DeepSeek Harness\...\dsh.cmd`）交给 `cmd.exe` 时，旧的
  `['/c', bin, ...args]` 会被 cmd 剥掉首尾引号再拆词，
  `C:\Program` / `Files\...` 两段直接报「不是内部或外部命令」。
  改成 `cmd.exe /d /s /c ""<cmd>" "<arg>"..."` + `windowsVerbatimArguments`。
- **新增注册表兜底（Windows）**：读
  `HKCU\Software\DeepSeekHarness\Command` 的 `Directory`（DSH 自己写的命令目录），
  再用 `HKCU\Environment` 里的**最新** PATH 重扫。这解决「装完 DSH 但桌宠
  早就开着」的情况 —— 进程里的 PATH 是旧的，`where dsh` 永远查不到。
- **macOS 也补了目录兜底**：`/Applications`、`~/Applications` 下被改名或
  挪位置的 `*Harness*.app` 现在能扫到（之前只认一条写死的绝对路径）。
- 调试截图 `PET_HALL_SHOT` 的延迟 2.2 秒 → 4.5 秒：DSH 前端加载慢，早截
  会得到黑图，容易被误判成「视图没渲染」。
- **「未找到」结果被缓存 60 秒**：改成 10 秒，装好 dsh 或填好路径后不用干等一分钟。
- **关闭桌宠气泡时的 `aria-hidden` 警告**：现在先把焦点从气泡里移走再隐藏，
  避免 Chromium 报 "descendant retained focus"。

### Changed

- 「用量」数字来自 `~/.dsh/storages/` 里的历史缓存文件，**不依赖 DSH 服务是否在跑**；
  面板上「服务状态 missing」和「能看到用量」并不矛盾。诊断面板保持两项分开显示。

## [0.2.5] - 2026-11-11

### Fixed

- **桌宠窗口里设置页下方一大块白色，把设置内容挡住**：放大对话框时气泡固定
  86vh（≈745px），而设置页被单独压到「角色头顶剩下多少」的高度（230～280px），
  多出来的部分就是那块纯白。现在设置页撑满气泡，气泡高度统一按可用空间收敛，
  内容超了就在卡片区内部滚动。

### Changed

- **用量、通知、招式库改成独立小窗口**：这三处原来画在页面里，得先把 DSH 视图
  藏起来才能看见，而藏视图会让 DSH 里正在跑的对话中断。现在它们是系统层级的
  小窗口，天然盖在 DSH 上面，打开不再打断对话。
- **招式库改为从屏幕下方抽出**：不再把笔记本屏幕上移。弹窗横向与笔记本屏幕对齐，
  底边贴工作台底边，顶边落在屏幕区域下 44% 处。
- **打开设置或使用指南时自动收起招式库**：招式库是独立窗口，会盖在它们上面；
  反过来按 ⌘J 打开招式库时，也会先收掉正开着的设置/指南。
- **快捷键说明按平台显示**：Windows / Linux 上指南、命令面板、按钮提示里的
  `⌘ ⌃ ⌥ ⇧` 自动变成 `Ctrl+ / Alt+ / Shift+`（例如 `⌘J` → `Ctrl+J`、
  `⌃⌥H` → `Ctrl+Alt+H`），macOS 保持不变。按键功能本来两平台通用。

## [0.2.4] - 2026-11-11

### Fixed

- **用量卡、通知卡被 DSH 页面切掉一块**：原生视图永远画在 HTML 上面。
  现在这类浮层打开时收起视图、关掉再放回；多个浮层叠加用一份计数，
  不会出现「关了一个就把视图放回来、结果又被另一个压住」。
- **招式库抽屉被 DSH 页面压住下半截**：视图按抽屉上沿裁剪，
  抽屉整块可点，屏幕里也还看得见 DSH——不整个隐藏，避免一开抽屉就黑屏。
- **通知卡被招式库抽屉盖住底部**：抬到抽屉之上（`z-index` 55 → 85）。

## [0.2.3] - 2026-11-11

### Fixed

- **Windows 装了官方 DSH 桌面端，工作台仍提示「需要一个会话工具」**：
  已知安装位置只试了 `dsh.cmd`，而 Windows 版桌面端内置的是 `dsh.exe`，
  于是「装了、也登录了」的用户一直被当成没装。
  - 候选位同时覆盖 `.exe` / `.cmd` / `.bat`
  - 安装目录被改名时，改为扫 `Programs` 下名字像 DSH 的目录，不再依赖写死的名字
- 诊断的「dsh 来源」在未找到时补上「已试 N 处」，
  一眼能分清是机器上真的没装，还是找的地方不对。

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

## [0.2.2] - 2026-11-11

### Fixed

- **Windows 工作台里看不到 DSH 窗口**（用量正常，就是屏幕区域空着）：
  隐藏/显示原先用 `setVisible()`，Windows 上来回切几次之后原生视图可能不再绘制，
  表现就是「打开过一次设置，之后再也没见过 DSH」。改用置零 bounds 表达隐藏，
  两个平台走同一条路径。
- 窗口从隐藏变为可见时主动向页面要一次矩形，避免视图停在 `0×0`。
- 诊断面板新增「视图」一行：隐藏中 / 没有位置 / 尺寸异常 / 加载失败 / 实际坐标与尺寸，
  把三种完全不同的「看不到」区分开。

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
