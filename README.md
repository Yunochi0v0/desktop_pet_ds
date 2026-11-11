<div align="center">

<img src="docs/images/character.png" width="200" alt="Prompt Pet 桌宠立绘" />

# Prompt Pet · 代码精灵

**一个常驻桌面、完全不挡你干活的透明桌宠。**
会聊天、会吐槽、会陪你专注计时，还能顺手看看今天天气。

![platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-000000?style=flat-square)
![electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)
![no build](https://img.shields.io/badge/build-none-brightgreen?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)

</div>

---

## 这是什么

写代码时想问 AI 一句话，却要先切窗口、开网页、登录——心流断一次，状态回不来。

Prompt Pet 把这件事压缩成**点一下桌上那个小东西**。

它以一个透明悬浮球的形式待在屏幕角落：

- 点击旁边 = 点的就是桌面图标，**完全穿透**，不挡任何操作
- 永远置顶，不会被其他窗口盖住
- 不占 Dock，不占任务栏
- 只是安静待着，需要时戳一下

技术上是 Electron 全屏透明窗口 + 原生 HTML/CSS/JS，**没有任何构建步骤**——改完代码 `npm start` 就是最新版本。

需要坐下来正经干活时，点桌宠快捷条右侧的 **工作台**：它会打开一个完整窗口，右边嵌着 DSH（DeepSeek 的编码工具）的对话，左边是状态和人格面板。

**桌宠负责「随手问一句」，工作台负责「一直写下去」。**

## 下载与安装

从 [Releases](https://github.com/Yunochi0v0/desktop_pet_ds/releases) 下载对应平台的安装包。

### 系统要求

| 平台 | 要求 |
|---|---|
| macOS | **13 或更高版本，Apple 芯片（M 系列）** |
| Windows | Windows 10 或更高版本，x64（ARM 设备未测试） |

**先确认一下机型，再下载。** 目前的 macOS 包只提供 `arm64` 构建：

- Apple 芯片（M1 / M2 / M3 / M4）→ 可以正常用
- Intel Mac → **跑不起来**（本项目不提供 x86_64 构建）

Windows 包只有 `x64` 构建，ARM 版 Windows 未做测试。

### macOS（Apple Silicon）

下载 `Prompt-Pet-0.2.0-arm64.dmg`，双击挂载，把 `Prompt Pet.app` 拖进 Applications。

本版本**未做 Apple 公证**，首次打开会被 Gatekeeper 拦下：

- macOS 14 及以前：右键点图标 →「打开」→ 弹窗里再点「打开」
- macOS 15 起：双击被拦后，去「系统设置 → 隐私与安全性」，在页面底部点「仍要打开」
- 或者直接在终端执行：`xattr -dr com.apple.quarantine "/Applications/Prompt Pet.app"`

### Windows（x64）

两个文件任选其一：

- `Prompt-Pet-0.2.0-setup-x64.exe`：安装版，可选安装目录、创建桌面快捷方式
- `Prompt-Pet-0.2.0-portable-x64.exe`：免安装版，双击直接运行

> 免安装版每次运行会解压到临时目录，**开机自启不稳定**（路径每次不同）。想让它开机就在，用安装版。

首次运行 Windows SmartScreen 可能提示「Windows 已保护你的电脑」（未做代码签名），点「更多信息」→「仍要运行」即可。

启动后 **任务栏里没有图标、也不会弹窗口**——桌宠直接出现在屏幕角落，右下角托盘多一个图标（左键单击显示/隐藏，右键出菜单）。这是刻意设计，不是没启动。退出用托盘菜单或 `Ctrl+Alt+Q`。

**工作台右侧需要一个会话后端（DSH）。** 没装也能正常启动：左边的时间、专注和陪伴统计照常工作，右侧会给出下载入口，装完点「我已安装，重试」即可接上，不用重启。

<!-- 截图：聊天 -->
<div align="center">
  <img src="docs/images/chat.png" width="640" alt="气泡对话" />
</div>

---

## 特性

### 桌面交互

| 能力 | 说明 |
| --- | --- |
| 鼠标穿透 | 靠 `setIgnoreMouseEvents(true, { forward: true })` 实现；球体附近才接管鼠标 |
| 拖拽 + 惯性 | 甩出去会滑行、减速，撞到边缘有 Q 弹反馈 |
| 点击 Q 弹 | 单击时角色会「压扁 → 拉长 → 回弹」，独立的缩放层承载，不干扰定位与呼吸动画 |
| 待机呼吸 | 身体轻微起伏、脚下投影呼吸，不是一张死图 |
| 状态机 | 待机 / 睡眠 / 思考 / 变身，四态切换各有专属立绘 |
| 位置记忆 | 拖到哪儿松手，下次启动就还在那儿；换分辨率时按比例换算，再夹回屏幕内 |
| 开机自启 | 设置里一行开关；只对安装版开放，开发态置灰并写明原因 |
| 锁屏作息 | 锁屏就睡、解锁回来说一句；系统休眠同理，可整体关掉 |

### AI 对话

| 能力 | 说明 |
| --- | --- |
| 气泡聊天 | 点击弹出气泡，输入的问题直接发给 DeepSeek |
| 三档思考深度 | 轻量 / 标准 / 极致，对应三套不同立绘差分，切换时有变身动画 |
| 三层记忆 | 短期对话 + 情节记忆 + 用户画像；设置页可查看、可单条遗忘 |
| 余额查询 | 对话框「其他」里的「余额」，一点就查，不用去后台翻页面 |
| 剪贴板吐槽 + 语音 | 检测到代码片段时的碎碎念，可开关语音播报 |

### 生产力工具

| 能力 | 说明 |
| --- | --- |
| 待办清单 | 气泡第二页，本地持久化 |
| 番茄钟 | 一个按钮开始 / 停止，专注结束自动接 5 分钟休息，倒计时显示在头顶 |
| 今日天气 | 气泡第三页，六类天气各自配套背景动效（晴 / 云 / 雨 / 雪 / 雾 / 雷暴） |
| 延时提醒 | 说「20 分钟后提醒我喝水」就行；主进程计时、重启不丢、休眠醒来补发；可查列表、按序号取消 |
| 地区选择 | 8 个常用城市一键切换，也支持全球任意城市检索 |

### 工作台

| 能力 | 说明 |
| --- | --- |
| 一键进入 | 桌宠快捷条的「工作台」，或 `⌃⌥H`；右边是 DSH 对话，左边是状态与设置 |
| 免配置启动 | 复用 `~/.dsh` 的登录态，自动拉起 `dsh web --no-open --port 0`，从输出里取带 token 的地址 |
| 人格注入 | 写进当前工作区的 `AGENTS.md`（或 `AGENTS.local.md`），两档强度：仅语气 / 完整 |
| 长期记忆 | 稳定偏好以 `- [日期] (类型) 内容` 追加进 `.pet/memory.log`，可逐条遗忘 |
| 人格包 | 导出 `.petpack.json`，换机器或换工作区时导入；只带人格和记忆，不带开关 |
| 多工作区 | 读 DSH 的工作区注册表，一眼看清人格落在哪个文件夹 |
| 人格管理 | 工作区列表直接显示每个文件夹的人格档位与记忆条数，没有内容的标「空」；点一行可切换落点、复制到…、搬到…、清空，也能迁到列表外的文件夹 |
| 内置说明 | 「使用说明」直接读仓库里的 Markdown，弹窗里看，改文档不用改代码 |
| 工作台指南 | 顶栏问号打开，按位置把每个按钮讲一遍：顶栏、屏幕、底栏、专注、通知、用量、招式库、设置、快捷键。内容写在页面里，打包漏了 `docs/` 也打得开；<kbd>Esc</kbd> 逐层关 |
| 分屏 / 窄窗口 | 窗口最小 720 宽；1240 以下自动收起键盘面、推近镜头，13 寸屏左右分屏也能用 |
| 连接诊断 | 设置里显示 dsh 路径、版本、端口、凭证、启动耗时、cookie 数与最近日志，可重连 / 重启 / 手动指定路径 |
| 答完提醒 | 工作台失焦时 DSH 答完会提醒，可设为通知 + 气泡 / 仅气泡 / 关闭；长任务会报耗时 |
| 陪伴统计 | 侧栏显示今日陪伴、对话次数与本周 7 天柱状图；只累计窗口可见且最近 5 分钟有输入或生成的时间 |
| 台词库 | 按时段和状态挑句，同一状态 30 分钟换一句；可在 `.pet/quotes.json` 写自己的台词 |
| 命令面板 | `⌘K` 切换场景、重连、重启、工作区、导出人格包 / 记忆、打开日志、专注布局 |
| 记忆管理 | 搜索、按类型筛选、单条编辑、删除后 15 秒内撤销，记忆可单独导入 / 导出 |
| 专注模式 | 25 / 50 分钟番茄钟；开始后收起侧栏与外壳，DSH 占满窗口；到点提醒休息，桌宠自动去吃饭，完成轮数记进统计 |
| 人格编辑器 | 面板里直接改人格正文，保存前看 AGENTS.md 的逐行 diff；内置八套预设（深夜 / 白天 / 毒舌 + 编程 / 数学 / 讲解 / 写作 / 查证），点一下填入再改 |
| 工作区看板 | 每个工作区显示最后活跃、是否 git、最近提交、DSH 会话数；「切换落点」和「打开文件夹」分开 |
| 环境音 | 雨声 / 海浪 / 白噪音 / 壁炉，本地 Web Audio 合成，无音频文件、不联网；随场景淡入淡出 |
| 通知中心 | 答完、休息、连接异常、记忆写入都留一条记录；可设勿扰时段，只冒泡不弹系统通知 |
| 主题 | 深夜 / 清晨 / 雨天 / 咖啡馆四套配色，只换颜色不动视频 |
| 本地用量 | 今日 / 本周 token、模型分布、最近 8 个会话；点会话复制续接命令。只读 DSH 会话缓存，不算费用 |
| 招式库 | `⌘J` 从屏幕下方推出，占满「屏幕以下」整条，屏幕保持原尺寸、DSH 不受影响；打开时屏幕整体上移给抽屉腾地方（尺寸不变）。最左是竖排标题轨，中间 24 条按「想清楚 / 动手 / 卡住 / 检查 / 留痕」分组，右边常驻推荐。点开就是一段可直接粘贴的提示词模版，「复制提示词」只复制这段。推荐先按会话标题、技术栈、改动文件本地打分，拿不准才调模型 |
| 脚本钩子 | 答完 / 提交 / 切场景 / 专注结束时跑命令；5 个常用预设一键添加，也能自己写；默认一条都不跑 |
| 桌面联动 | 进工作台时球缩下去、窗口淡入，回来时球弹一下；桌面上显示工作台状态（专注倒计时 / DSH 待命） |

### 彩蛋

- 猜拳小游戏，输了会被击飞
- 关系（长期好感）和情绪（此刻心情）分开计算：情绪会自己衰减，生气会消，被冷落会别扭
- 她会记得你做过的事，也会根据「现在几点、外面什么天气、你多久没来」调整语气

---

## 截图

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/quick-actions.png" alt="对话框里的「其他」抽屉" /><br />
      <sub>默认只有一个「其他」入口，番茄钟 / 猜拳 / 余额收在里面；待办和天气在顶部页签</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/weather.png" alt="天气页" /><br />
      <sub>天气页：晴天背景，实时数据</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/weather-rain.png" alt="雨天动效" /><br />
      <sub>雨天：44 层雨滴各自独立下落</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/location.png" alt="地区选择" /><br />
      <sub>地区选择：常用城市 + 全球检索</sub>
    </td>
  </tr>
</table>

---

## 快速开始

**环境要求**

- macOS（在 macOS 26 上开发与验证；其他平台理论上可运行但未做深度测试）
- Node.js 22 或更高
- 一个 DeepSeek API Key（[在这里申请](https://platform.deepseek.com/api_keys)）

```bash
git clone <your-repo-url>
cd prompt-pet
npm install
npm start
```

首次启动后：

1. 点对话框右上角的 **⚙️ 齿轮**
2. 填入你的 API Key
3. 回到气泡，随便问一句试试

调试模式（打开 DevTools）：

```bash
npm run dev
```

---

## 工作台（Hall）

<div align="center">
  <img src="docs/images/hall.png" width="920" alt="工作台：左边是状态与设置，右边是 DSH 对话" />
</div>

点桌宠快捷条上的 **工作台**（或按 `⌃⌥H`）打开。左边是房间、时间和状态，右边是完整的 DSH 对话界面——不是 iframe，而是把 DSH 作为原生层铺在窗口右侧。

### 它自己拉起 DSH

不需要先开终端。窗口打开时在后台执行：

```bash
dsh web --no-open --port 0
```

`--port 0` 让系统分配端口，`--no-open` 表示不要弹浏览器。启动后从 stdout 抓出带一次性 token 的地址，交给右侧的 `WebContentsView`。

- token 每次启动都不同，**只放内存，不写盘**
- 登录态复用 `~/.dsh`，不会重复登录
- 关掉工作台不会立刻杀进程，空闲 10 分钟才停；再打开会重新拉起
- 断线自动重连，退避 1 → 2 → 4 → 8 → 16 → 30 秒，8 次后停下等你处理

如果你的 DSH 装在别处，或者想连一个已经在跑的服务，可以在设置里手填地址。

连不上时不用猜：设置拉到最下面有「连接诊断」，能看到 dsh 路径、版本、端口、凭证是否存在和最近 60 行日志，也可以直接重连、重启服务，或手动指定 dsh 路径。

### 人格：写进你正在用的那个文件夹

开启后，人格会以一段带标记的块写进当前工作区的 `AGENTS.md`：

| 作用域 | 位置 |
| --- | --- |
| 项目共用 | `AGENTS.md` |
| 只有我 | `AGENTS.local.md` |

强度分两档：「仅语气」只管说话风格和用词；「完整」再加上工作方式与取舍偏好。

写文件而不是写进 system prompt，是因为 **Cursor、Claude Code 这些工具也读 `AGENTS.md`**——人格跟着文件夹走，不是只在这一个应用里生效。

关闭时只会移除自己那段托管块，不会动你手写的内容；如果文件因此变空，会被删掉。

人格区块默认收起（只留一行「人格 · 已开启/未启用」），因为设置面板里它下面的内容最长；点标题那一行展开，展开后调档位、记忆和迁移都在原位。

<div align="center">
  <img src="docs/images/hall-persona.png" width="520" alt="人格面板：工作区、开关、档位、记忆与迁移" />
</div>

### 记忆：跟着人格走

稳定的偏好（「命名用下划线」「别写分号」）由模型自己决定要不要记，格式固定：

```
- [2026-11-06] (preference) 提交信息用中文，动词开头
```

落点是工作区下的 `.pet/memory.log`。人格换文件时，记忆块会跟着搬；人格关掉，记忆也一起撤走——不会在 `AGENTS.md` 里留下孤儿块。设置里的记忆面板支持搜索、按类型筛选、单条编辑、删除后撤销，也能单独导出 / 导入 JSON。

面板里能看到全部条目（列表可滚动），点每条右侧的 `×` 可以单条遗忘；删完会同步更新 `AGENTS.md` 里的摘要块。

### 迁移：一个文件就够

「导出人格包」写出一个 `.petpack.json`：

```json
{
  "format": "prompt-pet/persona-pack",
  "version": 1,
  "createdAt": "2026-11-06T10:31:00.000Z",
  "name": "深夜工作室",
  "persona": "<人格正文>",
  "memory": [{ "at": "2026-11-06", "kind": "preference", "text": "..." }]
}
```

它**只带人格和记忆**：开关状态、档位、作用域、`AGENTS.md` 原文都不在里面——这些属于「这台机器上的这个文件夹」，不该跟着人跑。

导入时人格整份覆盖，记忆按 `日期 | 类型 | 内容` 去重后追加，不改变当前开关。

### 多工作区：先看清落在哪

工作台会读 DSH 的工作区注册表（`~/.dsh/storages/workspace.json`），列出这台机器上所有工作区，并标出每个目录当前有没有人格、记了几条。

切换工作区只改**人格和记忆写到哪**；DSH 那边的会话目录是它自己管的，不受影响。

### 说明就写在仓库里

面板右侧的「使用说明」是一个弹窗，内容直接读 [人格迁移使用指南](../docs/人格迁移使用指南.md)。改文档不用改代码，重新点开就是新的。

<div align="center">
  <img src="docs/images/hall-guide.png" width="620" alt="使用说明弹窗" />
</div>

---

## 关于 API Key

**仓库里不存在任何密钥。** 这一点是刻意的设计：

- API Key 只保存在你本机的 `localStorage`，路径在 `~/Library/Application Support/Prompt Pet/` 下
- 请求由主进程发起，Key 不经过渲染进程的 DOM
- `.gitignore` 已排除 `.env`，项目本身也不需要 `.env`

所以这个仓库可以放心公开——**没有 Key 的人跑起来只会得到一个不会说话的桌宠**。

⚠️ 如果你自己改了代码、想把 Key 写进配置文件，请务必先确认它已被 `.gitignore` 覆盖。

---

## 操作方式

| 操作 | 效果 |
| --- | --- |
| 单击桌宠 | 开关气泡 |
| 按住拖动 | 移动，松手有惯性滑行 |
| 右键 | 开关对话框 |
| `⌃⌥P` | 显示 / 隐藏桌宠（全局） |
| `⌃⌥H` | 打开 / 聚焦工作台（全局） |
| `⌃⌥Q` | 退出程序（全局） |

> 快捷键可以在 `src/main.js` 的 `registerGlobalShortcuts()` 里改。

工作台内还有一组：`⌘,` 设置、`⌘K` 命令面板、`⌘R` 重连 DSH、`⌘1/2/3` 手动切场景、`⌘⇧F` 专注布局、`Esc` 逐层关闭。

---

## 项目结构

```
prompt-pet/
├── src/
│   ├── main.js          # 主进程：窗口、托盘、快捷键、网络请求、IPC
│   ├── preload.js       # contextBridge 白名单，渲染进程唯一出口
│   ├── reminder.js      # 延时提醒：中文时间解析 + 主进程调度（可单测）
│   ├── renderer.js      # 渲染进程：状态机、气泡、拖拽、天气、番茄钟
│   ├── index.html       # 单页结构 + CSP
│   ├── style.css        # 全部样式：立绘动画、气泡、快捷操作条、天气动效
│   ├── assets/          # 立绘差分、图标
│   └── hall/            # 工作台：独立窗口 + 嵌入 DSH
│       ├── main.js      # 窗口、DSH 进程、WebContentsView、IPC
│       ├── preload.js   # hallAPI 白名单
│       ├── renderer.js  # 状态机、设置面板、人格 / 记忆 / 迁移 UI
│       ├── index.html   # 大厅结构 + CSP
│       ├── style.css    # 大厅与弹窗样式
│       ├── guide.js     # 使用说明：Markdown → 弹窗
│       ├── markdown.js  # 极简 Markdown 渲染
│       ├── persona.js   # 人格注入与开关
│       ├── memory.js    # 长期记忆
│       ├── pack.js      # 人格包导入 / 导出
│       ├── workspaces.js # DSH 工作区注册表
│       ├── lifecycle.js # 重连退避、窗口位置、空闲停止
│       ├── dsh-probe.js # 观察「提交 / 生成中」
│       ├── copy.js      # 台词库：按时段挑状态文案
│       ├── logger.js    # 本地日志：脱敏、轮转、诊断用
│       ├── diagnostics.js # 连接诊断：版本、端口、可复制文本
│       ├── stats.js     # 陪伴统计：按天聚合、7 天柱状图
│       ├── dsh-login.js # 账号授权
│       └── credentials.js # 读取 / 写入 DSH 凭证
├── test/                # node:test：lifecycle / workspaces / memory / stats / diagnostics
├── docs/
│   ├── images/          # README 截图
│   ├── PROJECT_SCOPE.md # DEFINE 阶段：要做什么、不做什么
│   ├── PLAN.md          # 各 Phase 的目标与验收标准
│   ├── DECISIONS.md     # 关键技术取舍与原因
│   ├── DEV_LOG.md       # 逐阶段开发记录
│   └── ERROR_LOG.md     # 踩过的坑与修法
├── package.json
└── LICENSE
```

---

## 技术栈与取舍

**Electron 45 + 原生 HTML/CSS/JS，零构建步骤。**

| 选择 | 原因 |
| --- | --- |
| 不引入 React / Vue | 项目规模小，框架只会增加复杂度和出错面；省掉打包环节，改完直接生效 |
| 全屏透明窗口 + CSS 定位 | 比「小窗口跟随鼠标」简单得多，也给气泡留足空间 |
| `setIgnoreMouseEvents(true, { forward: true })` | 官方穿透方案，且穿透时仍能收到 `mousemove`，才能实现"靠近才接管" |
| 动画分层 | `#pet` 只管 `translate3d` 定位、`.pet-core` 管呼吸与冲击、`#pet-duang` 管点击缩放——三者分开，谁也不覆盖谁 |
| 嵌 DSH 用 `WebContentsView` | 原生层能把第三方网页精确铺在右侧，也不受大厅页面 CSP 限制；代价是会盖住 HTML，所以打开设置面板时临时 `setVisible(false)`，关闭再恢复 |
| 一次性 token 只放内存 | 每次 `dsh web` 启动的地址都不同，写盘既没意义，又会把凭证留在磁盘上 |
| preload + contextBridge | `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`，两侧渲染进程都碰不到 Node；导航锁死在允许的源内 |

更完整的决策记录见 [docs/DECISIONS.md](docs/DECISIONS.md)。

---

## 已知限制

- **未签名、未公证**：Release 里的 `.app` 只做了 ad-hoc 签名（Apple Silicon 的硬性要求），首次打开需要手动放行，见上方「下载与安装」。要消除这一步需要 Apple 开发者证书并公证。
- **架构有限制**：macOS 只提供 Apple Silicon（arm64）包；Windows 只提供 x64 包。
- **Windows 版未经真机长期验证**：透明窗口的鼠标穿透改成了主进程轮询光标，基础功能可用，但多显示器 / 高 DPI 缩放下可能还需要微调。
- **托盘图标可能不显示**：macOS 26 上，未用开发者证书签名的进程创建的 `NSStatusItem` 可能只占位不绘制。因此额外提供了 `⌃⌥P` / `⌃⌥Q` 两个全局快捷键作为兜底。
- **天气与地区检索**依赖 [Open-Meteo](https://open-meteo.com/)（免密钥），需要联网。
- **工作台依赖 DSH**：需要本机装有 `dsh` CLI 并登录过一次。没装也能打开工作台，只是右侧为空，可以在设置里手填地址去连别的实例。
- **人格是软约束**：写进 `AGENTS.md` 只是告诉模型该怎么说话、怎么做，它仍可能不完全遵守——这是提示词层面的约定，不是强制。
- **没有开机自启**：需要手动把 app 拖进「系统设置 → 通用 → 登录项」；应用内还没做开关。
- **仅 macOS 深度测试**：代码里有平台判断，但 Windows / Linux 未验证。

---

## 文档

这个项目是严格按 Phase 迭代做的，每个阶段都有目标、验收标准和事后复盘：

- [PROJECT_SCOPE.md](docs/PROJECT_SCOPE.md) — 为什么做这个、明确不做什么
- [PLAN.md](docs/PLAN.md) — 每个 Phase 要交付什么
- [DECISIONS.md](docs/DECISIONS.md) — 技术选型的理由
- [DEV_LOG.md](docs/DEV_LOG.md) — 逐阶段开发日志
- [ERROR_LOG.md](docs/ERROR_LOG.md) — 遇到的问题与解决方案

---

## License

[MIT](LICENSE) © 2026 katzegott

立绘素材由本项目使用 AI 图像生成工具产出。
