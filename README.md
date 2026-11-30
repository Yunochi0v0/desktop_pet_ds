<div align="center">

<img src="docs/images/hero.jpg" width="760" alt="Desktop Pet：桌面上的角色与聊天气泡" />

# Desktop Pet

**一只住在桌面上的 AI 桌宠。**

不挡鼠标，不抢 Dock，不打断你手头的事。<br>
点一下聊天，切一下看待办和天气；它会记得你，也会在你排计划时悄悄看一眼你最近累不累。

![platform](https://img.shields.io/badge/platform-macOS%20arm64%20%7C%20Windows%20x64-000000?style=flat-square)
![electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)
![tests](https://img.shields.io/badge/tests-526%20passing-brightgreen?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

</div>

---

## 它是什么

Desktop Pet 不是网页聊天框，也不是代码编辑器。它是一只**透明、置顶、可以拖来拖去**的桌面角色：

- 鼠标移到角色以外的地方，**点击直接穿透**，不挡桌面图标和窗口；
- 单击角色打开气泡，聊天、待办、天气都在同一个小窗里；
- 拖到屏幕边缘松手，会带一点惯性滑行；下次启动还在原来的位置；
- 不占 Dock / 任务栏，退出用托盘菜单或快捷键。

它可以是只陪你说话的桌宠，也可以是你每天真正会打开的待办本。

**角色、人格、记忆、好感都是按模型隔离的。** 内置三套角色：

| 角色 | 模型 | 默认人格 |
| --- | --- | --- |
| 大肥鱼 | DeepSeek | 蓝发鲸鱼娘，语气直接，偶尔犯困 |
| Kimi | Moonshot（Kimi） | 安静、慢半拍，喜欢月亮和长笛 |
| 嘎拉嘛 | 智谱（GLM） | 眼罩、铃铛、毒舌，嘴硬心软 |

每个角色都有轻量 / 标准 / 极致三档立绘；同一档里还会根据待机、走神、难过、睡觉、专注、欢呼切换表情。也可以在模型中心添加自己的模型、供应商和立绘。

---

## 现在能做什么

### 聊天

- 点一下角色打开气泡，直接输入问题；回答支持 Markdown、代码块和复制。
- 每个模型有自己的 API Key、人格、聊天记录、好感和记忆，换模型不会串。
- 支持 DeepSeek / Moonshot / 智谱，也可以填自定义 OpenAI 兼容接口。
- 没配 Key 时会用本地台词，不会对着你沉默。
- 设置里可以查余额、切三档立绘、改人格；模型相关操作集中在独立的「模型中心」。

### 待办与计划

![待办窗口](docs/images/plan.jpg)

- 四象限待办：重要且紧急 / 重要不紧急 / 不重要但紧急 / 都不占。
- 说一句「明天下午三点交报告」就能带截止时间建待办；也能直接说「帮我排这周」。
- 每天默认最多 5 件，防止计划排得比人能做的还多。
- 每个待办都有截止时间、提醒和来源；完成后进入本周统计。
- 数据存成**每周一个 Markdown 文件**，手改也生效；跨周会提示把没做完的挪过来。
- 周报 / 月报自动生成，删除的计划进 30 天删除记录，不会当场消失。
- 计划窗口里可以排「本周安排」：每天几段、每段做什么；勾掉一段会同步到 Markdown，也会让桌宠欢呼一下。
- 做计划时会参考你最近的对话和完成率，**悄悄调整工作量**：状态低就少排一点，状态高就多给一点。计划已经排好后，如果积极性变化很大，它会按当前人格的口吻问你要不要改，而不是直接替你重排。

### 天气、番茄钟与提醒

![天气](docs/images/weather.jpg)

- 天气页有晴 / 云 / 雨 / 雪 / 雾 / 雷暴六类背景动效，支持常用城市和全球检索。
- 番茄钟一个按钮开始 / 停止，专注结束自动进入 5 分钟休息，倒计时显示在角色头顶。
- 延时提醒支持「20 分钟后提醒我喝水」这类说法；主进程计时，重启不丢，休眠醒来会补发。
- 待办截止、番茄钟、休息、长时间没动，都会用气泡或系统通知提醒；可以设勿扰时段。

### 记忆、邮件与截图

- **记忆**：短期对话 + 每日摘要 + 可手改的「关于我」；按模型隔离，能查看、单条遗忘、整体暂停。
- **纠正**：你说「你记错了」，它会记住并带进之后的对话。
- **收件箱**：最多 5 个邮箱，支持 QQ / 163 / iCloud 和自填 IMAP；只读最近邮件，把「谁要你做什么、什么时候」提炼成待办草稿。草稿会标出来自哪个邮箱，收下才进待办。
- **截图识字**：macOS 上可以直接读剪贴板里的截图，识别成待办；检测到密码 / 验证码会整张跳过。
- 邮件不删除、不标已读、不下载附件；邮箱密码存在本机加密文件里。

### 工作台（可选）

点气泡里的「工作台」，或按 `⌃⌥H`，会打开一个完整窗口：左边是房间、角色、专注和设置，右边嵌入本机的 DSH（DeepSeek Harness）对话。

不用它也能正常用桌宠；没装 DSH 时工作台右侧会给出安装入口，不会影响聊天、待办和天气。

---

## 模型中心

![模型中心](docs/images/models.jpg)

设置页的「模型」按钮会打开独立窗口：

- 添加 / 切换模型，填供应商、模型 ID、API Key；
- 每个模型单独设置最大输出、温度、人格和立绘；
- 内置 DeepSeek / Kimi / GLM 三条，开箱即用；
- 支持自定义供应商和 OpenAI 兼容接口；
- 可按模型导出 / 导入人格存档：聊天、好感、情绪、画像、待办都会带走，但不含 Key 和立绘；
- 每个模型可以单独查余额、测试连接。

---

## 下载与安装

当前源码版本是 **0.3.3**。

- macOS：Apple Silicon（arm64），macOS 13+
- Windows：x64，Windows 10+
- Linux 未验证

> 仓库 Releases 里目前能直接下到的是旧版 **v0.2.5**；0.3.3 的安装包在 GitHub Actions 的 **Build** 产物里（需要登录 GitHub 才能下载 Artifacts），也可以按下面的「从源码运行」自己打包。

### macOS

下载 arm64 的 zip，解压后把 `Desktop Pet.app` 拖进 Applications。

应用**未做 Apple 公证**，首次打开会被 Gatekeeper 拦下：

- macOS 14 及以前：右键点图标 →「打开」→ 弹窗里再点「打开」；
- macOS 15 起：双击被拦后，去「系统设置 → 隐私与安全性」，在页面底部点「仍要打开」；
- 或者执行：`xattr -dr com.apple.quarantine "/Applications/Desktop Pet.app"`。

### Windows

- `setup` 安装版：可选安装目录，创建桌面 / 开始菜单快捷方式；
- `portable` 便携版：解压即用。

未做代码签名，SmartScreen 可能提示「Windows 已保护你的电脑」，点「更多信息」→「仍要运行」。

启动后任务栏没有图标，桌宠直接出现在屏幕角落；托盘图标可显示 / 隐藏 / 退出。

---

## 从源码运行

要求：Node.js 22+，一个可用的模型 API Key。

```bash
git clone https://github.com/Yunochi0v0/desktop_pet_ds.git
cd desktop_pet_ds
npm install
npm start
```

首次启动：

1. 点气泡右上角的 **⚙️** 齿轮；
2. 打开「模型」，填 API Key；
3. 回气泡随便问一句。

调试模式（打开 DevTools）：

```bash
npm run dev
```

跑测试：

```bash
npm test
```

当前 **526 项测试全过**（`node --test`）。

打包：

```bash
npm run pack       # macOS .app
npm run dist:win   # Windows setup + portable
```

macOS 上打 Windows 包不需要 wine；打包细节见 `.github/workflows/build.yml`。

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

macOS 上快捷键是 `⌃⌥`；Windows 上对应 `Ctrl+Alt`。

---

## 数据与隐私

- API Key 存在本机的加密文件（`secret.bin`）里，不写进 `models.json`，不进仓库。
- 聊天记录、好感、记忆、待办、时间表都在本机；项目没有账号体系，也没有遥测。
- 邮件是只读的：不删除、不标已读、不下载附件；每个邮箱的凭据单独保存，断开时清掉对应草稿。
- 删除的待办先进入 30 天删除记录，归档文件保留 365 天；这些都可以在本地直接看到。

---

## 技术栈

**Electron 45 + 原生 HTML / CSS / JS，零构建步骤。**

- 主进程负责窗口、托盘、快捷键、网络请求和文件读写；
- `preload` + `contextBridge` 暴露白名单 API，渲染进程默认 `nodeIntegration: false`；
- 立绘动画分层：外层负责定位，内层负责呼吸 / 点击压缩 / 欢呼，互不覆盖；
- 工作台用 `WebContentsView` 把 DSH 作为原生层铺在右侧，不用 iframe；
- 纯逻辑模块（时间解析、计划合并、邮件账号、积极性、周统计）都拆出来做 `node:test` 单测。

```
src/
├── main.js              # 主进程：窗口、托盘、提醒、IPC
├── preload.js           # petAPI 白名单
├── renderer.js          # 桌宠状态机、气泡、聊天、待办、天气
├── index.html / style.css
├── assets/              # 三套角色立绘与动画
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

- [PRODUCT_REVIEW.md](docs/PRODUCT_REVIEW.md) — 产品现状与不合格项
- [ROADMAP.md](docs/ROADMAP.md) — 已完成 / 不做什么
- [DECISIONS.md](docs/DECISIONS.md) — 技术选型与理由
- [DEV_LOG.md](docs/DEV_LOG.md) — 逐日开发记录
- [HANDOFF_2026-11-29.md](docs/HANDOFF_2026-11-29.md) — 最近一次交接

---

## 已知限制

- **未签名、未公证**：首次打开需要手动放行；要消除这一步需要 Apple 开发者证书。
- **架构有限**：macOS 只提供 arm64，Windows 只提供 x64。
- **Windows 未长期真机验证**：透明窗口的鼠标穿透在 Windows 上走主进程轮询，多显示器 / 高 DPI 可能还需要微调。
- **天气需要联网**：数据来自 Open-Meteo。
- **工作台依赖 DSH**：需要本机安装并登录过 DSH；桌宠本身不依赖。
- **人格是软约束**：写进提示词的人格不能保证模型 100% 遵守。
- **没有自动更新**：升级需要重新下载安装包。

---

## License

[MIT](LICENSE) © 2026 katzegott

立绘素材由本项目使用 AI 图像生成工具产出。
