# PLAN — 多角色产品化（DS / Kimi / GLM）

> 制定：2026-11-16
> **修订 v2：2026-11-16 17:55（依据素材侧 16:40 版提示词）**
> 依据：用户当日四项决定 —— ① 三角色为主线，白熊娘线作废且不再推进；
> ② 比赛不再是约束；③ 先做代码骨架；④ 三家 provider 的 Key 均已具备。
> 取代：`ROADMAP` §3 的「多角色不做」、`CHARACTER.md`（白熊娘版本，整篇作废）。
> 参考：`/Users/katzegott/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md`（细节最全，本文档只做排序与裁剪）。
>
> **v2 改了什么**：素材侧提示词在 16:40 补入 `§8.5 工作台模式：状态机与显示契约（已定案）`，
> 并新增 `outputs/workbench-anim-review/`（12 个原始 clip + 18 个过渡预览）。
> 本文档据此把 E 阶段拆成 E1（播放层）/ E2（状态机），把 `solo / team` 双模式、
> `terminal` 状态、批准队列、非预设模型回退写进契约，并修正了动画账本的帧数。

---

## 0. 一句话

把「一个写死 DeepSeek 的单角色桌宠」改成**三个角色、三家模型、记忆互不串台**的产品。
顺序是：**先隔离 → 再接引擎 → 再补人格 → 再做场景 → 最后做分工**。

不做这个顺序的调换。没有数据隔离就接第二个角色，只会把三个人的记忆搅成一锅。

---

## 1. 现状核账（2026-11-16 实查，不是估计）

| 项 | 事实 | 影响 |
|---|---|---|
| 版本 | 0.3.1（11-12 发版） | —— |
| 人格 | `src/renderer.js:518` `SYSTEM_PROMPT` 是唯一来源，注释要求「逐字使用」 | 必须改成按角色渲染 |
| 接口 | `renderer.js:487` `API_URL` 写死 `api.deepseek.com`；`495` `CHAT_MODEL` 写死 | 单 provider |
| 状态 | `chat_history` / `favor` / `pet_mood` / `pet_last_seen` / `pet_episodes` / `pet_profile` / 离线计数**全部是全局键** | 直接接第二角色必串台 |
| 存储 | `state-store.js` `MAX_KEYS = 400`，值必须是字符串 | 命名空间可行，不能存对象 |
| 密钥 | `secret-store.js` 是单个 blob（`secret.bin`） | 需要改成按 name 存 |
| 立绘 | `src/assets/pet-*.png` 共 16 张，**画的是鲸鱼娘**（蓝发女仆 + 鳍耳 + 鲸鱼尾） | 正好就是 DS，零成本复用 |
| 大厅 | `src/hall/index.html` 左侧 `.work-scene` 播 3 段 720×1100 竖版 mp4 | 客厅素材是 16:9，需要改布局 |
| 客厅素材 | 工作 8 / 待机 8 / DS看终端 8 / 批准 10，1280×720 | 只在 `!.`/气泡是**烘焙进帧**的 |
| 透明立绘 | GLM、Kimi 各有 idle/work/cheer/sleep/sad × 标准(384×384) + 极致(449×1120) | 尺寸与 `pet-*.png` / `pet-max-*.png` **完全对齐** |

### 1.1 语言与形象的处理（关键，不返工）

0.3.0 曾把台词改写成「白熊娘 / 雪原实习生」，同时删掉了鲸鱼元素。
现在主角色是 DS，处理方式是**只回滚身份描述，不回滚语气**：

- 保留：短句、不撒娇、不叫「主人」、工作模式先读代码 —— 这套语气本来就是 DS 的。
- 改回：`SYSTEM_PROMPT` 的身份段写回 DS（蓝发、鲸鱼鳍耳、鲸鱼尾、深蓝白女仆裙、胸口鲸鱼徽章）。
- 改回：情绪词表、气泡标题、引导文案里被删掉的鳍耳/尾巴动作描写。
- 不需要：重写 66 句离线台词的结构。桶名与 id 语义不动，只替换与「雪原 / 围巾 / 白熊」绑定的句子。

> 这条写在这里，是为了避免下一个 AI 看到「白熊娘」残留就整篇重写，白干两天。
>
> **2026-11-17 执行完毕**：`SYSTEM_PROMPT`、离线台词、气泡标题、托盘 tooltip、
> 待办署名与 `CHARACTER.md` 已全部去白熊化；DS 动作词表改为鳍耳/尾巴/湿发。
> 现在搜 `白熊` 只应命中历史决策与评审记录，不应命中 `src/`。

### 1.2 档位与尺寸的真实对应

素材里的「极致 / 标准 / 轻量」不是三种画风，是三种用途：

| 档位 | 素材尺寸 | 代码里对应 | 用途 |
|---|---|---|---|
| 极致 | 449×1120 透明 | `pet-max-*.png`（449—662×1108—1120） | 成长态 / 大屏 |
| 标准 | 384×384 透明 | `pet-*.png`（384×384） | 常规桌宠，**可直接整组替换** |
| 轻量 | 256×256 透明 | `pet-character.png` / `pet-low.png` | 小尺寸、低内存 |

---

## 2. 概念分层（硬规则，进代码前先背下来）

| 概念 | 是什么 | 归属 | 例子 |
|---|---|---|---|
| **Character** | 谁：名字、人格、立绘、记忆、情绪、好感 | 用户 | DS、Kimi、GLM |
| **Duty** | 干什么：Lead / Coder / Tester | 工作流 | 总领、写代码、跑测试 |
| **Model** | 用什么引擎：provider + model id | 配置 | DeepSeek / Moonshot / 智谱 |

1. 一个角色绑定一个 **home model**（角色卡里写死 `provider` + `model`）。
2. **职责只引用角色**，模型由角色的 home model 推导；UI 可同时显示「角色 · 模型」。
3. 不写死任何「职责 → 角色」映射。可以有默认值（Lead = DS），但用户必须能改。
4. **换模型 = 复制角色**：新 id、新角色、空记忆。原地改 `model` 字段一律拒绝。
5. 记忆 / 情绪 / 立绘 / 好感 / 上次见面 **属于角色**；待办、窗口位置、provider 配置、Key **属于全局**。
6. 人格分两套渲染：`persona.chat` 给桌宠，`persona.work` 给工作台。同一身份，不同输出。
7. **工作台任务不改变 favor / emotion / lastSeen**。干活不等于更亲近，否则用户会刷好感。

---

## 3. 资产账本与缺口

### 3.1 桌宠立绘（透明 PNG，可直接用）

| 角色 | 已有（标准 + 极致） | 缺 | 处理 |
|---|---|---|---|
| DS | 现有 16 张鲸鱼娘（常规 + max 全套） | 无 | 直接复用，只改 `SYSTEM_PROMPT` |
| GLM | idle / work / cheer / sleep / sad | high / low / panic / pot / character | `resolveArt` 回退到 idle，D 阶段后再补 |
| Kimi | idle / work / cheer / sleep / sad | 同上 | 同上 |

**回退链必须是**：`当前状态 → idle → 默认角色 idle`。缺图不报错、不阻塞 UI。

### 3.2 工作台动画账本（v2 重写：13 个 clip）

工作台不是「一个客厅动画」，是**两套模式 × 两套片源**。全部 1280×720、16:9。

**单模型（solo）——每个角色独立一套**

| 角色 | idle | work | approval |
|---|---:|---:|---:|
| DS | 9（8 + 补尾首帧） | 9 | 11（10 + 补尾） |
| GLM | 9 | 9 | **6**（见下） |
| Kimi | 9 | 9 | **6**（见下） |

**团队（team）——客厅长桌一套**

| clip | 帧数 | 素材来源 |
|---|---:|---|
| idle | 7 | `客厅/待机`（8 帧，相邻 C,C 合并） |
| work | 8 | `客厅/工作`（8 帧，无相邻重复） |
| terminal | 7 | `客厅/DS看终端`（8 帧，相邻 T3,T3 合并），最终 v14 |
| approval | 10 | `客厅/批准`（10 帧） |

**三个必须处理的事实（v2 新增）**

1. **DS 没有逐帧 PNG**。`DeepSeek/` 下只有 3 个关键帧/状态 + `keyframes/manifest.json`（明确写着 3 个 gap 待补）+ 3 个成品 GIF。单模型 DS 要进 sprite 播放，必须先从 `ds-idle-final.gif` / `ds-work-final.gif` / `ds-approval-final.gif` 拆帧。GIF 是 256 色，拆完要先比对一帧，确认阶梯色带可接受；不行就得重出中间帧。
2. **素材帧序是乒乓，review 的 clip 是去重版**。例：`待机` 原始 `I0 A B C C B A I0`（8 帧），review clip 7 帧。manifest 必须用**素材原始帧序 + 每帧 ms**，否则 C 的停留少一拍，动画会显得急。
3. **GLM / Kimi 的 approval 有两套**：素材目录 10 帧、`workbench-anim-review/clips` 6 帧。以 **6 帧版**为准（预览已按 6 帧做节奏），素材里的 10 帧标为旧版。提示词 §8.5.4 写的「GLM/Kimi approval 6」指的就是这套。

**不做 `frames-clean/` 拆层（D47 保留）**：提示词 16:40 版已同步改成「当前不拆 clean 帧」，只在未来做多请求数字气泡时再拆。

**manifest 字段**：`state` / `frames[]` / `ms` / `loop` / `firstLastSame` / `overlay`。代码只读 manifest，不在 UI 里写死文件名。

---

## 4. 分阶段执行

顺序按用户选择排定。**每个阶段都能独立跑、独立回滚，做完再做下一个。**

### B · 代码骨架（第一个做，2—3 天）

**目标**：三角色能来回切，记忆/情绪/好感互不串台，旧数据一条不丢。

**改哪些文件**

| 文件 | 改动 |
|---|---|
| `src/character-presets.js`（新建） | 内置三张角色卡：id / name / home model / persona.chat / persona.work / art 映射 |
| `src/renderer.js` | `state` 加 `characterId`；`charKey(id, key)`；所有读写改走 `char:<id>:*`；`switchCharacter()`；`resolveArt()` |
| `src/state-store.js` | 不动。键名即命名空间，值仍是字符串 |
| `src/main.js` | 无需改动（切换全在渲染层） |
| `src/index.html` | 设置页加「角色」区（三张卡 + 当前态） |

**`switchCharacter(id)` 的顺序不能改**

1. 取消进行中的请求（`state.abort`）；
2. `store.flush()`；
3. 加载新角色的 history / favor / mood / episodes / profile；
4. 重置 `face`、重绘立绘；
5. 提示「已切换到 X」；
6. 切换期间禁止发送。

**迁移（幂等，跑两次结果一样）**

- 旧键 → `char:default:<key>`；`active_character` 不存在则写 `default`；
- `default` 角色 = DS，`id` 不改；
- 迁移前写 `state.json.bak`，只留一个版本；
- 迁移失败不阻塞启动，记一次错误。

**验收（必须实测，不接受「看起来对」）**

- [ ] 两个角色来回切三次，A 的聊天记录不出现在 B 里，切回 A 原样在；
- [ ] 重启后 `active_character` 仍是上次那个；
- [ ] 删掉 `state.json` 模拟新用户，启动后自动落 `default`，不报错；
- [ ] 单测：`charKey`、迁移幂等、隔离（写 A 读 B 为空）、立绘回退三档；
- [ ] `npm test` 全绿，`npm start` 无 console error。

**风险**：`state` 是单例，改造面大。
**缓解**：先加 `characterId` 字段，再逐个函数替换，每步跑测试；不一次性重写 `renderer.js`。

---

### C · Provider 与 Key（2—3 天）

**目标**：三家 provider 真跑通，Key 不进渲染进程。

- `providers.json`（三家预设 = 代码常量；自定义存 `userData/`）；
- `secret.get/set/clear/list(name)`，旧单 blob 迁移到 `provider:deepseek`；
- 主进程 `ipcMain.handle('ai:chat')` **流式转发**（`webContents.send` 分块）；
- 设置页：provider 下拉 + Key + 「测试连接」（`ai:test` 最小请求）；
- 错误映射：401/403 用不了钥匙｜429 太密并读 `Retry-After`｜5xx 重试 1 次｜网络写明 provider 名｜超时保留已收内容；
- CSP 收紧到 `connect-src 'self' file:`。

**已知难点**：流式从渲染层搬到主进程，是本次最大的回归风险（停止生成 / 超时 / 中断）。
**缓解**：保留渲染层直连作为临时降级路径，用常量开关控制；跑通后再删。

**验收**

- [ ] 三家各配一次 Key，`ai:test` 返回 `{ok:true, latencyMs}`；
- [ ] 三角色分别走自己的 home model，日志里能看到 provider 与 model；
- [ ] 401 / 429 / 断网 三种错误文案正确，不静默换模型；
- [ ] `state.json`、日志、导出包里搜不到任何 Key 片段。

---

### D · 内容补齐（2—3 天）

**目标**：三个角色说话是三个人，不是三个皮肤。

| 角色 | persona.chat 要点 | 离线台词 |
|---|---|---|
| DS | 短句、直接、不卖萌；工作模式先读代码 | ✅ 2026-11-17：66 句保留结构，已替换雪原/围巾/白熊句，动作改鳍耳/尾巴 |
| Kimi | 安静、书卷气、记性好；「嘉豪模式」只持续一两句，说完自己先破功 | 新写 30 句 |
| GLM | 平时慢半拍、爱逗熟人；交付时一板一眼 | 新写 30 句 |

边界（写进 `CHARACTER.md` 重写稿）：

- Kimi × GLM 是「关系很好的搭档/室友」：**可以并肩、递东西、互怼，不写恋人称呼、告白、占有欲、身体亲密**。产品文本不确认也不否认。
- Kimi 的「嘉豪」是喜剧节拍，不是主性格；工作时不出现。
- GLM 的摸鱼是休息梗，不是逃避任务；截止前自己切回正经模式。
- 对用户不毒舌；对装腔作势的人最多 deadpan 一句。

**验收**

- [ ] 三角色各聊 5 轮，去掉名字也能看出是谁在说话；
- [ ] 工作模式的 prompt 里不含桌宠撒娇语气；
- [ ] 无 Key 时三角色各有 ≥20 句离线台词且不重复。

---

### A · 工作台资产规范化（1—2 天，可与 B 并行）

**v2 扩大范围**：不再只做客厅四组，要做 **13 个 clip** 的 manifest。

- 单模型 9 个：DS / GLM / Kimi × idle / work / approval；
- 团队 4 个：idle / work / terminal / approval；
- `manifest.json`：`{ state, dir, frames[], ms, loop, firstLastSame, overlay, size }`，每个 clip 一份；
- **DS 先拆帧**：`ds-{idle,work,approval}-final.gif` → PNG，抽一帧与 `keyframes/*-1280.png` 比对色带；不可接受则回退到「重出中间帧」；
- **帧序用素材原始序列**（乒乓 + 相邻重复帧），不要用 `workbench-anim-review/clips` 的去重版；ms 逐帧写，重复帧就是停留；
- `*-sheet.png` 横向雪碧图 + 压缩（`pngquant` / webp，单帧目标 < 300KB）；
- 不拆 `frames-clean`，不做 overlays。

**验收**：代码只读 manifest 就能播；改帧率只改 json，不改 js；DS 拆帧后与 GIF 逐帧比对，肉眼无色带。

---

### E1 · 工作台播放层（2 天）

**目标**：用 manifest 驱动 sprite 播放，替换现在的 3 个竖版 mp4。

- 布局：客厅 16:9 做**整页背景**；右侧信息栏改成**半透明浮层**，不再并排两栏；
  **禁止 `object-fit: cover`**——会把 GLM/Kimi 裁掉，用等比 contain + 上下信息区；
- 播放器：CSS sprite + `requestAnimationFrame` 读 manifest，**不用 GIF**；
- 预加载下一状态首帧；窗口不可见/最小化暂停，回来从当前帧继续；
- 回退链：`当前状态 → idle → 默认角色 idle`，不黑屏、不报错、不阻塞；
- 对齐 `PRODUCT_REVIEW` B3 的能耗：不可见即停。

**验收**：失焦 5 分钟回来动画继续、状态正确、CPU 不持续飙高；切状态无白屏；GLM/Kimi 不被裁切。

---

### E2 · 工作台状态机（3 天）

**目标**：把 `solo / team`、`idle / work / approval / terminal` 落到代码，照提示词 §8.5 执行。

| 规则 | 实现 |
|---|---|
| 模式 | `bindings.json` 的 `mode: solo \| team`；solo 忽略 coder/tester 绑定，残留不报错 |
| 单模型 | 每个角色播自己的 idle / work / approval |
| 团队 | 客厅一套 idle / work / terminal / approval |
| 批准 | 优先级高于 work；团队**只由 DS 演**，GLM/Kimi 保持 work，其余请求进 UI 队列，不叠两个气泡 |
| 单模型非预设 | 一律用 **DS 的 idle/work/approval**，不播 terminal（UI 可显示真实模型名） |
| 团队非预设 | 通用 terminal，**每次进入随机选起始帧**再顺序循环；不套 DS 形象 |
| `work ↔ terminal` | 共用 W0，双向硬切，不加 crossfade |
| 循环 | 所有循环 clip 首帧 = 末帧；DS approval 用 11 帧（10+补尾） |
| 其他切换 | 120—180ms crossfade；禁止旋转旧手臂/半透明叠图/新旧帧叠化 |
| 批准出口 | 回 work（任务未完）或 idle（已结束），不停在批准最后一帧 |

**验收**：`idle → work → approval → work → idle` 全程无白屏无重影；团队 `work ↔ terminal` 硬切无跳帧；团队批准只有 DS 动、另外两人继续工作；单模型非预设不出现 terminal。

---

### F · DSH 后台化 + 职责矩阵（5—7 天）

**F0 · 架构对齐（2—3 天，v2 新增）**

- 现状：`src/hall/main.js:862` 创建 `WebContentsView`，`:772` `addChildView` 到大厅窗口，
  把 DSH 界面盖在「笔记本屏幕」矩形上（`D43` 处理过它的显隐）。
- 提示词 §8.5.0 要求：**DSH 作为后台进程运行，前台不嵌 DSH 默认界面**。
  → 要移除 `addChildView`，前台自己承载场景、状态、批准与输出。
- **交互层（2026-11-16 已定，D51）**：移除嵌入后，大厅底部放**输入条**，
  上方可折叠**日志浮层**；DSH 视图降级为**按需呼出的侧抽屉**，默认不显示。
  批准走 UI 队列，不走 DSH 原生弹窗。
- 启动顺序：DSH 健康检查通过 → 显示前台；未就绪显示「后台未连接」+ 重试，不白屏、不假装在跑。
- 退出顺序：停任务/子 Agent → 停前台 → 停 DSH，避免孤儿进程。

**F1 · 职责矩阵（3—4 天）**

- `bindings.json`：`mode: solo | team` + `lead / coder / tester → 角色 id`；
- 预检：每个角色的 provider 有 Key、模型在 DSH 路由白名单、工作区可写；失败禁用「开始」并给修复路径，不静默降级；
- 一个 Lead 会话，Coder/Tester 是 `subagent`（`maxDepth = 1`），Coder → Tester 串行；
- `AGENTS.md` 只写 Lead 的 `persona.work`，不要把三个角色都塞进去；
- 工作台任务不改 favor / emotion / lastSeen。

**验收**：Lead=DS、Coder=Kimi、Tester=GLM 跑通一个小任务，产物落 `outputs/`；DSH 崩溃后前台显示「后台未连接」并能重启；退出后无残留进程。

---

### G · 角色包（2—3 天）

- `.petchar`（zip）：`manifest.json` + `character.json` + `persona.*.md` + `memory.json` + `emotion.json` + `art/`；
- 校验：拒绝 `..`、绝对路径、符号链接；只允许 json/md/png/webp/jpg；单文件 ≤10MB、总包 ≤50MB；未知高版本拒绝；
- 桌宠 ↔ 工作台往返，v1 `prompt-pet-persona` 兼容落到 `default`。

**验收**：导出 → 换机导入 → 记忆与人格在；导入第三方包不崩、不越权。

---

## 5. 里程碑

| # | 里程碑 | 完成标志 | 累计工时 |
|---|---|---|---:|
| M1 | 骨架通 | 三角色可切，记忆隔离，旧数据迁移 | 3 天 |
| M2 | 引擎通 | 三家模型真跑，Key 不出主进程 | 6 天 |
| M3 | 人格通 | 三角色是三个人 | 9 天 |
| M4 | 动画通 | 13 个 clip 都由 manifest 驱动（含 DS 拆帧） | 11 天 |
| M5 | 播放层通 | 16:9 整页 + 浮层 + rAF，能耗不升 | 13 天 |
| M6 | 状态机通 | solo/team、四状态、批准队列、terminal 回退 | 16 天 |
| M7 | 分工通 | DSH 后台化 + Lead/Coder/Tester 跑通一个任务 | 22 天 |
| M8 | 可携带 | 角色包往返 | 25 天 |

---

## 6. 明确不做

| 不做 | 理由 |
|---|---|
| 白熊娘相关的一切（立绘、视频、台词） | 角色线已作废，不再投入 |
| 真 Live2D | 成本 5—8 天，收益低于「有用」（D25 仍然成立） |
| 三个 DSH 窗口 / 模型群聊投票 | 一个会话一个 Lead，Coder/Tester 是子 Agent |
| 重写 `/api`、复刻 DSH 客户端 | 那是别人的产品 |
| 跨角色自动共享记忆 | 共享档案必须用户显式开启 |
| 动画帧的 `frames-clean` 拆层 | 见 §3.2，语义不需要 |
| 账号体系 / 云同步 / 自动更新 | 单人项目，运维成本远超收益 |
| 在比赛版做这套改造 | 比赛已不是约束，也不动快照 |

---

## 7. 文档债务（本次一并处理）

| 文件 | 问题 | 处理 |
|---|---|---|
| `ROADMAP.md` | 停在 11-10；§3 写「多角色不做」 | 顶部指向本文档；§3 该行标作废 |
| `CHARACTER.md` | 整篇是白熊娘 | ✅ 2026-11-17 已重写为三张角色卡 |
| `AGENTS.md` | 「P0-0 暂停、不许出图」已失效 | 改为「角色已定案：三角色」 |
| `DECISIONS.md` | 缺本次决定 | 追加 D44—D50 |

---

## 8. 决定与待确认

**已定（2026-11-16 用户确认）**

| # | 问题 | 结论 |
|---|---|---|
| 1 | 移除 DSH 嵌入后，hall 里怎么发消息/看输出 | **输入条 + 可折叠日志浮层**；DSH 视图改成按需呼出的**侧抽屉**，默认不显示（D51） |
| 4 | 团队批准「只由 DS 演」是否固定 | **固定**。GLM/Kimi 不套 DS 的批准动作 |
| 5 | solo / team 双模式是否一起做 | **一起做**。E2 一次交付两套状态机，F 只做编排 |

**待确认（有默认值，可随时改，不阻塞开工）**

| # | 问题 | 默认 |
|---|---|---|
| 2 | GLM / Kimi 的 approval 用哪套 | **6 帧**（review clip 版），素材 10 帧标旧版 |
| 3 | DS 的逐帧 PNG 从哪来 | 从 final GIF 拆帧；先比对色带，不行再补中间帧 |
| 6 | `terminal` 的通用形象用什么 | 先用团队 terminal 占位，不套 DS 脸 |
| 7 | solo/team 的切换入口放哪 | 大厅右上角「模式」开关 + 设置页同步 |
| 8 | 角色与模型是否严格 1:1 | 严格 1:1；换模型复制角色 |

---

## 9. 下一个动作

按 §4 的 B 阶段开工，第一件事是：

1. 建 `src/character-presets.js`，把三张角色卡写进去（DS 的 identity 先原样搬现有 `SYSTEM_PROMPT`）；
2. 在 `renderer.js` 加 `charKey()` 与迁移函数，先不接 UI；
3. 跑单测验证隔离，再动切换 UI。

B 阶段不碰 Provider、不碰动画、不碰工作台。做完 M1 再开 C。
A 可与 B 并行，但 **A 的 DS 拆帧要等 §8 第 3 条确认后再动手**。
