<div align="center">

<img src="docs/images/hero.jpg" width="760" alt="Desktop Pet：桌面上的角色与聊天气泡" />

# Desktop Pet

**一只住在桌面上的 AI 桌宠。**

透明、置顶，鼠标移到角色以外就点穿。<br>
点一下打开气泡，聊天、待办、天气都在里面。

![platform](https://img.shields.io/badge/platform-macOS%20arm64%20%7C%20Windows%20x64-000000?style=flat-square)
![electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)
![tests](https://img.shields.io/badge/tests-526%20passing-brightgreen?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

</div>

---

## 桌面上多了一只角色

Desktop Pet 是一只透明、置顶、可以拖来拖去的桌面角色。

鼠标移到角色以外的地方，点击会直接落到桌面上，不挡图标和窗口。单击角色打开气泡，聊天、待办、天气都在同一个小窗里。拖到屏幕边缘松手，它会带一点惯性滑行，下次启动还在原来的位置。不占 Dock，也不抢任务栏；退出用托盘菜单或快捷键。

内置三套角色：

| 角色 | 模型 | 默认人格 |
| --- | --- | --- |
| 大肥鱼 | DeepSeek | 蓝发鲸鱼娘，语气直接，偶尔犯困 |
| Kimi | Moonshot（Kimi） | 安静、慢半拍，喜欢月亮和长笛 |
| 嘎拉嘛 | 智谱（GLM） | 眼罩、铃铛、毒舌，嘴硬心软 |

每套角色有轻量、标准、极致三档立绘。同一档里会根据待机、走神、难过、睡觉、专注、欢呼换表情。也可以在模型中心加自己的模型、供应商和立绘。

---

## 聊天

点一下角色就能说话，回答支持 Markdown、代码块和复制。

每个模型有自己的 API Key、人格、聊天记录、好感和记忆，换模型不会串。内置 DeepSeek、Moonshot、智谱，也能填自定义 OpenAI 兼容接口。没配 Key 的时候它会用本地台词，不会一直转圈。

设置里可以查余额、切立绘、改人格；模型相关的操作集中在独立的模型中心。

---

## 待办

![待办窗口](docs/images/plan.jpg)

四象限分「重要且紧急 / 重要不紧急 / 不重要但紧急 / 都不占」。说一句「明天下午三点交报告」就能带截止时间建待办，也能直接说「帮我排这周」。

每天默认最多 5 件，省得计划排得比人能做的还多。每个待办有截止时间、提醒和来源，完成后进本周统计。

数据是每周一个 Markdown 文件，手改也生效。跨周会提示把没做完的挪过来；周报、月报自动生成；删掉的任务先在删除记录里放 30 天。

计划窗口里还能排「本周安排」：每天几段、每段做什么。勾掉一段会同步回 Markdown，桌宠也会欢呼一下。

做计划时会参考最近的对话和完成率，但不会把这件事摆到界面上。状态低就少排一点，状态高就多给一点。计划已经排好之后，如果积极性变化很大，它会按当前人格的口吻问你要不要改，不会直接替你重排。

---

## 天气、番茄钟和提醒

![天气](docs/images/weather.jpg)

天气页有晴、云、雨、雪、雾、雷暴六类背景，支持常用城市和全球检索。

番茄钟一个按钮开始或停止，专注结束自动进 5 分钟休息，倒计时挂在角色头顶。

延时提醒支持「20 分钟后提醒我喝水」这种说法。计时在主进程里，重启不丢，休眠醒来会补发。待办截止、番茄钟、休息、长时间没动都会提醒，也可以设勿扰时段。

---

## 记忆、邮件和截图

记忆分短期对话、每日摘要和一份可手改的「关于我」，按模型隔离。能查看、单条遗忘，也能整体暂停。你说「你记错了」，它会记住，并带进之后的对话。

收件箱最多接 5 个邮箱，支持 QQ、163、iCloud 和自填 IMAP。它只读最近的邮件，把「谁要你做什么、什么时候」提炼成待办草稿；草稿会标出来自哪个邮箱，收下才进待办。

macOS 上可以直接读剪贴板里的截图，识别成待办。检测到密码、验证码会整张跳过。

邮件不删除、不标已读、不下载附件；邮箱密码存在本机的加密文件里。

---

## 工作台

工作台是坐下来写东西时用的窗口。点气泡里的「工作台」，或者按 `⌃⌥H`。

左边是房间、角色和状态。角色的动作跟着 DSH 走：空闲、工作中、等批准，各是各的动作；团队任务在跑时，队友会出现在客厅。左栏上方是时间、状态和今天陪了多久，下面是专注计时和回桌面的按钮。

右边是 DSH 的对话区，直接嵌在本机窗口里，输入、文件、插件、终端都走 DSH 原本的能力。工作台自己只做窗口、房间和状态映射，不重写一套对话。

打开工作台时，它会拉起本机的 DSH，沿用你已经登录的账号。要是 DSH 已经单独开着，它会让你先把那个关掉，因为两个实例会抢同一份 `~/.dsh`。

工作台可以给当前目录挂一段人格和记忆：人格写进 `AGENTS.md` 的受管块，记忆放在工作区的 `.pet/memory.log`。换工作区就换一套，不会混在一起；关掉工作台，受管块不会跟着消失。

专注可以设 25 或 50 分钟，结束后有休息提示。关掉窗口，会话还在；DSH 空闲一段时间后会自己退出。

它是个可选功能。没装 DSH 也能正常用聊天、待办和天气，只是工作台右侧会给你一个安装入口。

---

## 模型中心

![模型中心](docs/images/models.jpg)

设置页的「模型」按钮会打开独立窗口。

在这里加模型、切模型，填供应商、模型 ID 和 API Key；每个模型单独设最大输出、温度、人格和立绘。内置 DeepSeek、Kimi、GLM 三条，也支持自定义供应商和 OpenAI 兼容接口。

人格存档按模型导出、导入，聊天、好感、情绪、画像、待办都会带走，但不含 Key 和立绘。每个模型可以单独查余额、测试连接。

---

## 下载

当前源码版本是 **0.3.3**。

- macOS：Apple Silicon（arm64），macOS 13+
- Windows：x64，Windows 10+
- Linux 未验证

> Releases 里目前能直接下到的是旧版 **v0.2.5**。0.3.3 的安装包在 GitHub Actions 的 **Build** 产物里，需要登录 GitHub 才能下载 Artifacts；也可以按下面的「从源码运行」自己打包。

### macOS

下载 arm64 的 zip，解压后把 `Desktop Pet.app` 拖进 Applications。

应用没有做 Apple 公证，第一次打开会被 Gatekeeper 拦下：

- macOS 14 及以前：右键点图标，选「打开」，弹窗里再点一次「打开」；
- macOS 15 起：双击被拦后，去「系统设置 → 隐私与安全性」，在页面底部点「仍要打开」；
- 或者执行：`xattr -dr com.apple.quarantine "/Applications/Desktop Pet.app"`。

### Windows

`setup` 是安装版，可以选目录，建桌面和开始菜单快捷方式；`portable` 解压即用。

没有代码签名，SmartScreen 可能提示「Windows 已保护你的电脑」。点「更多信息」，再点「仍要运行」。

启动后任务栏没有图标，桌宠直接出现在屏幕角落。托盘图标可以显示、隐藏和退出。

---

## 从源码运行

要求 Node.js 22+，以及一个可用的模型 API Key。

```bash
git clone https://github.com/Yunochi0v0/desktop_pet_ds.git
cd desktop_pet_ds
npm install
npm start
```

第一次启动：

1. 点气泡右上角的齿轮；
2. 打开「模型」，填 API Key；
3. 回气泡随便问一句。

调试模式会打开 DevTools：

```bash
npm run dev
```

跑测试：

```bash
npm test
```

当前 526 项测试全过（`node --test`）。

打包：

```bash
npm run pack       # macOS .app
npm run dist:win   # Windows setup + portable
```

macOS 上打 Windows 包不需要 wine。打包细节在 `.github/workflows/build.yml`。

---

## 快捷键

| 操作 | 效果 |
| --- | --- |
| 单击角色 | 开关气泡 |
| 按住拖动 | 移动，松手有惯性 |
| 右键 | 开关气泡 |
| `⌃⌥P` | 显示 / 隐藏桌宠 |
| `⌃⌥H` | 打开 / 聚焦工作台 |
| `⌃⌥Q` | 退出 |

macOS 上是 `⌃⌥`，Windows 上对应 `Ctrl+Alt`。

---

## 数据放在哪

API Key 在本机的加密文件 `secret.bin` 里，不写进 `models.json`，也不进仓库。

聊天记录、好感、记忆、待办、时间表都在本机。项目没有账号体系，也没有遥测。

邮件是只读的：不删除、不标已读、不下载附件。每个邮箱的凭据单独保存，断开时清掉对应草稿。

删掉的待办先在删除记录里放 30 天，归档文件保留 365 天。这些都能在本地直接看到。

---

## 技术栈

Electron 45 + 原生 HTML / CSS / JS，没有构建步骤。

主进程管窗口、托盘、快捷键、网络请求和文件读写；`preload` 通过 `contextBridge` 暴露白名单 API，渲染进程默认 `nodeIntegration: false`。

立绘动画分成两层：外层负责定位，内层负责呼吸、点击压缩和欢呼，互不覆盖。工作台用 `WebContentsView` 把 DSH 作为原生层铺在右侧，不用 iframe。

时间解析、计划合并、邮件账号、积极性、周统计这些纯逻辑都拆成了单独模块，用 `node:test` 跑单测。

```
src/
├── main.js              # 主进程：窗口、托盘、提醒、IPC
├── preload.js           # petAPI 白名单
├── renderer.js          # 桌宠状态机、气泡、聊天、待办、天气
├── index.html / style.css
├── assets/              # 三套角色立绘与动画
├── hall/                # 工作台窗口、房间和 DSH 状态映射
├── model-center.*       # 模型中心
├── plan-window.*        # 待办窗口
├── affection.js         # 好感 / 心结 / 自然冷却
├── motivation.js        # 隐藏积极性 → 计划工作量
├── plan-store.js        # 周计划 Markdown 解析与合并
├── plan-service.js      # 计划读写、归档、提醒同步
├── schedule-format.js   # 时间表 Markdown
├── week-completion.js   # 本周完成分桶
├── mail-service.js      # IMAP 收信
└── mail-accounts.js     # 多邮箱账号
```

更多产品取舍和开发记录在 [`docs/`](docs/)：

- [PRODUCT_REVIEW.md](docs/PRODUCT_REVIEW.md)：产品现状与不合格项
- [ROADMAP.md](docs/ROADMAP.md)：已完成和明确不做的事
- [DECISIONS.md](docs/DECISIONS.md)：技术选型与理由
- [DEV_LOG.md](docs/DEV_LOG.md)：逐日开发记录
- [HANDOFF_2026-11-29.md](docs/HANDOFF_2026-11-29.md)：最近一次交接

---

## 已知限制

- 没有签名和公证，第一次打开需要手动放行。要消掉这一步，得有 Apple 开发者证书。
- 架构有限：macOS 只有 arm64，Windows 只有 x64。
- Windows 上透明窗口的鼠标穿透靠主进程轮询，多显示器和高 DPI 还需要更多真机验证。
- 天气要联网，数据来自 Open-Meteo。
- 工作台依赖 DSH，需要本机装好并登录过。桌宠本身不依赖它。
- 人格是提示词约束，不能保证模型每次都照做。
- 没有自动更新，升级要重新下载安装包。

---

## License

[MIT](LICENSE) © 2026 katzegott

立绘素材由本项目使用 AI 图像生成工具产出。
