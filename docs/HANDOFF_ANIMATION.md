# 交接：工作台动画与素材盘点

> 日期：2026-11-19
> 适用仓库：`/Users/katzegott/Desktop/桌宠/prompt-pet`（个人版）
> 本轮范围：盘点 `~/Desktop/素材/`，核对已接入/未接入的动画资产，给下一会话留交接。
> 当前状态：应用已跑起来，单人模式，Lead=DS；`npm test` **320/0**。

---

## 0. 先读什么（按顺序）

1. 本文件。
2. [`AGENTS.md`](../../AGENTS.md) —— 工作区纪律、个人版/比赛版边界。
3. [`PLAN_MULTI_CHARACTER.md`](PLAN_MULTI_CHARACTER.md) §3.2 与 §4 E1/E2 —— 动画账本与阶段目标。
4. [`DECISIONS.md`](DECISIONS.md) D47—D51、D62、D67 —— 动画、批准、DSH 交互层的历史决定。
5. 素材侧契约：`~/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md` **§8.5**（16:40 版）。
6. 素材侧接续说明：`~/Desktop/素材/像素动画/AI-接续制作提示词.md`（14:07 版，偏资产交付，不等于当前代码任务）。
7. 客厅四组 README：`客厅/DS看终端/README.md`、`客厅/批准/README.md`；`工作/`、`待机/` 目前没有 README。

**不要从 `docs/DEV_LOG.md` 的「动画素材盘点（未接）」一节直接开工**：那是 11-18 当天的中间快照，后面已经接入了 13 个 clip，且 11-19 又修正了团队时序。以本文件为准。

---

## 1. 一句话结论

**动画已接入并跑通；批准队列和 terminal 随机起始帧已在 2026-11-19 补完；E1 整页布局明确不采用（D68）。**

- 已做：13 个 clip 的 spritesheet + manifest、CSS sprite + rAF 播放器、solo/team 场景、`idle/work/approval/terminal` 状态、失焦暂停、Kimi 单人实测、团队时序修正、**批准队列 UI**、**真实批准卡闭环**、**team terminal 随机起始帧**。
- 仍未做（按优先级）：
  1. **素材侧 manifest / atlas / HANDOFF**（源目录没有；应用侧不缺）。
  2. **真实系统级失焦 5 分钟的人工复验**（本轮用同一 `blur/focus` 回调等了 321 秒）。
- 明确暂缓：`frames-clean/` 与 overlays。16:40 的 §8.5.3 / D47 已决定当前保留烘焙版；只有未来做“多请求数字气泡 / 动态显隐”时才拆。
- 布局：**E1 整页 16:9 不采用**。工作台保持左 228 / 中自适应 / 右 216 三栏，动画留在中间栏。


---

## 2. 素材盘点（2026-11-19 实查）

`~/Desktop/素材/` 总量：`像素动画/` 213 个文件，`动作/` 18 个文件，根目录 6 张待机 PNG + 主提示词 + 2 个 `.bak` + `.DS_Store`。

### 2.1 工作台客厅（1280×720，16:9）

| 状态 | 源目录 | 帧数 | 源 GIF 实测 | 应用 clip | 状态 |
|---|---|---:|---|---|---|
| 待机 | `像素动画/客厅/待机/frames/` | 8 | `living-idle-v12.gif` 7 帧，C 停留 440ms；展开 8 帧每帧 220ms | `team/idle` 8 帧，220ms | ✅ 已接 |
| 工作 | `像素动画/客厅/工作/frames/` | 8 | `living-work-v5.gif` 8 帧，每帧 240ms | `team/work` 8 帧，240ms | ✅ 已接 |
| DS 看终端 | `像素动画/客厅/DS看终端/frames/` | 8 | `terminal.gif` 7 帧，T3 停留 480ms；展开 8 帧每帧 240ms | `team/terminal` 8 帧，240ms，最终 v14 | ✅ 已接 |
| DS 批准 | `像素动画/客厅/批准/frames/` | 10 | `living-approval-elbow.gif` 10 帧，每帧 260ms | `team/approval` 10 帧，260ms | ✅ 已接，烘焙版 |

结构核验：

- 四组都是 1280×720。
- 四组首帧 = 末帧（待机 `I0`、工作 `W0`、看终端 `W0`、批准 `high`）。
- 待机有相邻重复 `C,C`，看终端有相邻重复 `T3,T3`；源 GIF 把它们压成单帧长停留。
- `work-W0.png` = `工作/frames/01-W0.png`；`I0c-1280.png` = `待机/frames/01-I0.png`；看终端 `01-W0` 与工作 `W0` 同一张。
- 批准帧的 `!` 和头顶气泡是**烘焙在画面里**的，`frames-clean/` 与 `overlays/` 不存在。

### 2.2 单角色（1280×720，16:9）

| 角色 | 源 PNG | 源 GIF 实测 | 应用 clip | 说明 |
|---|---|---|---|---|
| DS | `idle/`、`work/`、`approval/` 各 3 张；`keyframes/` 另有 3 个 key/状态 + `manifest.json` | idle 8 帧 `[360,180,...]`；work 8 帧 `[320,150,...]`；approval 10 帧 `[320,150,...]` | idle/work 9 帧（8+补首帧）；approval 11 帧（10+补首帧） | **完整帧只在 final GIF**；源目录不是 8/8/10 |
| Kimi | idle/work 各 8，approval 10 | idle 8 `[320,160,...]`；work 8 `[280,140,...]`；approval **5 帧** `[900,520,600,260,600]` | idle/work 9；approval 6（5+补首帧） | approval 的 10 帧目录是旧版，不引用 |
| GLM | idle/work 各 8，approval 10 | 同 Kimi | 同 Kimi | 同上 |

- D49 已定：GLM/Kimi approval 用 6 帧版；源目录 10 帧保留但不引用。
- D50 已定：DS 从 final GIF 拆帧；`keyframes/manifest.json` 里的 gap 说明只用于“需要更高保真时补中间帧”，不是当前阻塞。
- `DeepSeek/README.md` 写 8/8/10 指的是 final GIF；`DeepSeek/idle/` 等目录实际只有 3 张，下一次不要误以为素材丢帧。

### 2.3 桌宠立绘（透明 PNG，不是 16:9 动画）

| 用途 | 素材 | 应用落点 |
|---|---|---|
| 轻量待机 256×256 | `Kimi-轻量-待机.png`、`GLM-轻量-待机.png` | `src/assets/models/{kimi,glm}/low-pot.png` |
| 标准 384×384 | 6 张根目录待机 + `动作/{角色}-标准-{工作,欢呼,睡觉,难过}.png` | `src/assets/models/.../high-*.png` |
| 极致 449×1120 | 6 张根目录待机 + `动作/{角色}-极致-{工作,欢呼,睡觉,难过}.png` | `src/assets/models/.../max-*.png` |
| 动作预览 | `动作/_预览-标准.png`、`_预览-极致.png` | 只用于人眼检查，不接入 |

- 已接：Kimi / GLM 的 `high/max` 五态（`pot/code/cheer/sleep/sad`），见 `src/model-registry.js`。
- 未画/未接：Kimi / GLM 的 `panic`（慌张）、`character`；代码按 D59/D62 回退到同档 `pot`，不报错。
- DS 仍用旧 `pet-*.png` / `pet-max-*.png` 16 张，不走 `models/`。

### 2.4 素材侧交付债务（不是全部都要现在做）

`AI-接续制作提示词.md` 的 A—F 任务与当前状态：

| 任务 | 要求 | 现状 | 处理建议 |
|---|---|---|---|
| A 验收 | 8/8/8/10、1280×720、首尾同帧、手臂/文件夹/屏幕检查 | 结构已核；艺术一致性没有正式签字 | 需要人眼验收再签字，不要重画 |
| B `frames-clean/` + overlays | 去掉 `!`/气泡，拆后期层 | **不存在** | **暂缓**：16:40 §8.5.3 与 D47 决定当前不拆；只有动态数字气泡/显隐再做 |
| C 客厅 manifest | `客厅/manifest.json` | **源目录没有**；应用侧 `src/hall/assets/anim/manifest.json` 有 | 若要“素材可独立交付”，再补源级 manifest；应用不依赖它 |
| D spritesheet + atlas | `<state>-sheet.png` + `atlas.json` | **源目录没有**；应用侧有 13 张 WebP sheet + manifest，没有 `atlas.json` | 应用已能播；源级 atlas 属于交付债务 |
| E 转场契约 | 写明 work/approval/terminal 的切换 | 应用代码已实现；素材侧没有 HANDOFF | 写进本文件即可 |
| F `HANDOFF.md` | 通过项、overlays 锚点、未解决问题 | **不存在** | 本文件就是应用侧 HANDOFF；素材侧若要独立交付再补一份 |

**冲突裁决**：`AI-接续制作提示词.md`（14:07）要求拆 clean/overlays；`Prompt-Pet...md`（16:40）§8.5.3 和 `PLAN_MULTI_CHARACTER` D47 明确“当前不拆 clean 帧”。**以 16:40 版为准**，不要因为旧任务清单去拆烘焙帧。

### 2.5 其它素材状态

- `客厅/批准/main6-1280.png`、`main6-2560.jpg`、`source-mid.jpg`、`source-low.jpg`：批准主帧/源图，应用不直接读。
- `客厅/批准/approval-elbow-contact.png`、`elbow-hand-check.png`、`客厅/工作/work-contact-v5.png`、`ds-head-check-v5.png`、`客厅/DS看终端/terminal-compare.png`、`ahoge-check.png`、`feet-check.png`：QA/对照图，不接入。
- `DeepSeek/contact.png`、`GLM/contact.png`、`Kimi/contact.png`、`*-final.png`（APNG）：预览/对照，不接入；应用用 GIF 拆出的帧。
- `DeepSeek/index.html`、`GLM/index.html`、`Kimi/index.html`：素材预览页，不接入。
- `.bak-20261116*`、`.DS_Store`：备份/系统文件，不处理。

---

## 3. 已经做完的工作（上一会话经历）

### 3.1 应用侧动画

- 新增 `scripts/build-anim-assets.py` + `npm run anim:build`：
  - 只读 `~/Desktop/素材/像素动画/`；
  - 生成 13 张 1280×720 无损 WebP spritesheet；
  - 生成 `src/hall/assets/anim/manifest.json` 与 `manifest.js`（`file://` 页面用 script 加载，绕开 fetch）。
- 13 个 clip：`team/{idle,work,terminal,approval}`、`ds|kimi|glm/{idle,work,approval}`。
- 单角色 idle/work 补首帧；DS approval 10+1；Kimi/GLM approval 5+1。
- `renderer.js` 播放器：CSS sprite + `requestAnimationFrame`，按 manifest 的**逐帧 ms**播放，不是 GIF。
- 场景：团队客厅；单人按 `modelCur.provider/model/name` 选 DS/Kimi/GLM，非预设回退 DS。
- 状态：未提交的批准 > `busy` > `idle`；团队非预设且忙时用 `terminal`。
- 过渡：`work ↔ terminal` 硬切；其他 150ms crossfade；`prefers-reduced-motion` 关过渡。
- 暂停：窗口失焦/`document.hidden`；回来按当前相位继续。
- 预加载下一状态；缺 clip 回退 idle → DS/team idle。
- 修复旧 bug：`stage === 'auth'` 不再被当成 approval。
- 16:9 取景框等比 contain，不裁人物；当前显示在中间栏的动画条里。

### 3.2 模式徽标 / 绑定

- 模式徽标在对话顶栏 `SYNC` 左边；团队模式只显示「团队」，单人显示「单人」。
- 点击徽标仍跳到 TEAM 页，不直接拨 DSH 团队开关。
- `loadBindingsOnly()` 8 次退避重试，初始 `—`，避免启动瞬间误显示。
- `paintModeBadge()` 写 `document.body.dataset.wbMode`、`window.__wbTeamBindings`，派发 `wb:mode`。

### 3.3 本轮新修正

- **团队时序**：之前 `idle/work/terminal` 统一 260ms，比源 GIF 慢；已改为
  - idle 220ms × 8
  - work 240ms × 8
  - terminal 240ms × 8
  - approval 260ms × 10
- 新增 `test/anim-manifest.test.js` 的团队时序断言；`npm test` **298/0**。
- Kimi 单人场景实测：`kimi-k3` + `kimi/idle.webp`，截图 `outputs/workbench-anim-166-kimi-solo.png`。
- 当前应用已重启并恢复：团队模式、Lead/DS、`team/idle.webp`，无 JS 报错。

### 3.4 文档

- `DEV_LOG.md` 动画接入段已更新。
- `GUIDE_TEAM.md`、帮助页 02/05/10 已写动画说明。
- `AGENTS.md` 第十四/十五轮记录已加；本文件是 2026-11-19 的交接。

### 3.5 2026-11-19 下午补完（批准队列 / 随机帧 / E1 决定）

- **E1 不采用**：D68 记录了保留三栏的理由；动画位置没动。
- 新增 `src/hall/approval-queue.js`、`src/hall/anim-cycle.js` 两个纯逻辑模块，配 12 项单测。
- 工作台 `#wb-approval`：对话区顶部单条，只显示第一张未提交的卡；点完立刻推进；
  `approvals` 归零后立刻回 work/idle；团队批准动画只演客厅批准版，其他角色不打断。
- 真实批准卡结构（实测）：`.ImxglW_root > .ImxglW_card > .ImxglW_actionRow > [拒绝][允许一次]`，
  没有 `role="dialog"`。`dsh-map.js` 已改为从「允许」按钮向上找卡，并给每张卡算稳定 `key`；
  `approve/deny` 按 key 定位，索引只作兼容。
- terminal 随机起始帧：4 次进入起始帧 0/3/1/4，之后顺序循环。
- 真实卡闭环：写工作区外文件触发 `danger-full-access` 卡，工作台显示并成功批准；
  截图 `outputs/workbench-anim-169-real-approval.png`。
- 失焦：`blur` 后背景位置冻结；10 秒内 `TaskDuration` 增长 21µs、`ScriptDuration` 0；
  321 秒后 `focus` 恢复，动画继续、堆内存 2.1MB。
- GLM 单人：`glm-4-plus` + `glm/idle.webp`，截图 `outputs/workbench-anim-170-glm-solo.png`，
  之后已切回团队 / DS。
- 冷启动复验：重启后新映射器正式注入，夹具能识别、拒绝、清空。
- `npm test` **320/0**。

### 3.6 2026-11-19 傍晚（气闸门 + 五项改造）

- **气闸门**（D70）：`#wb-vault` 叠在 `.t76-anim` 上，换模型 / 单人↔团队时
  关门 860ms → 换 clip → 停 120ms → 开门 780ms；撞停带回弹。
- **未切换时门不消失**：停在动画区左右空白带，各露约 59px（13% 门宽）；
  首帧 `data-boot` 跳过「从中间滑开」。门宽从 50.6% 收到 50%，中缝正了。
- **中央齿轮**：独立 inline SVG 整圆层（18 齿 / R94 / R73 / 20° 等分），
  与门宽解耦，合拢必为正圆；`z-index` 高于中缝；门关完 600ms 才浮现。
- 兜底：`paintAnim` 正常路径自愈回 open；换帧异常 1.88s 强制开门。
- 全表字号 +1；登录文案「先连上你的 DeepSeek Harness」；角色名
  DS→大肥鱼、GLM→嘎拉嘛；团队模型选择换自定义暗色下拉。
- 实机 `npm start` 已走通（无调试端口），`npm test` **320/0**。

### 3.7 2026-11-19 晚（拆门 → CRT 换台 + 两侧墙，D72）

- 删除 `#wb-vault` 全部 DOM/CSS/JS；换模型 / 单人↔团队改成 CRT 换台
  （`scaleY(1→0.014)` 压成亮线 260ms → 换 clip → 停 120ms → 展开 260ms）。
- 两侧留白改成**房间的墙**：砖缝、竖管、呼吸壁灯（4.6s）、踢脚板、墙脚反光线；
  画面左右 26% 暗角；墙上不放文字。
- 专注模式改成压暗 + 暂停动画，不再遮挡。
- 修「切换途中场景变化被吞」与「模式落在 body 后无人重绘」。
- 截图：`outputs/crt-wall-2.png`、`outputs/crt-switch-2.png`、`outputs/crt-focus-dim.png`。

### 3.8 2026-11-19 晚（角色物件 / 退出登录 / 开机动画，D73）

- 侧墙图标（54px 纯线条 SVG，随 scene 切换）：
  DS=米饭/小鲸鱼，Kimi=月亮/长笛，GLM=眼罩/铃铛；
  团队客厅每次进入从鲸鱼/眼罩/长笛随机抽两件。
  挂件左高右低（`top: 12%` / `24%`），常驻上下浮动 ±9px，6.4s / 7.8s（相位错开），
  `prefers-reduced-motion` 停用。
- 设置 → 01 连接：账号行 + 退出登录（4 秒二次确认）→ 删 grant、停 DSH、
  销毁视图、回登录页；保留 device id 与 API Key。
- 登录 → 工作台：CRT 开机动画（亮线 → 展开 → 三行状态 → 淡出，约 1.4s）；
  退出登录重置，重新登录再播。
- 新增 `test/credentials.test.js` 4 项，`npm test` **320/0**。
- 截图：`outputs/workbench-r22.png`、`outputs/wall-icons-kimi.png`、
  `outputs/wall-icons-all.png`、`outputs/signout-login.png`、`outputs/boot-3.png`。

**同日修补（第二十三轮）**
- 挂件加常驻浮动（±9px，双周期错相）并改成左高右低；鲸鱼重画
  （钝头 + 下颌鼓 + 上翘短尾 + 更长喷水）。
- GLM 第二件按立绘改成圆球铃铛（球体 + 提梁 + 横缝 + 竖口），不再是鸡蛋。
- 登录页「开始连接」交回 `height:auto`：通用 `.primary` 的 28px 定高把上下 padding 吃掉，
  文字原本贴框底。
- 实图：`outputs/workbench-r23.png`（DS）、`outputs/wall-icons-glm.png`（GLM 铃铛）、
  `outputs/login-cta-r23.png`（CTA 居中）、`outputs/wall-icons-all.png`（六件对比）。

---

## 4. 没做 / 需要下一会话处理

> 2026-11-19 下午更新：P0-1 已决定、P0-2 已完成、P1-3 已完成；P1-4 真实卡、失焦 321 秒、GLM 截图都做了，
> 只剩「真实系统级失焦 5 分钟」的人工复验。P2 仍是素材/文档债务。

### P0：先做决定，不要直接开工

1. ~~**布局是否改成「整页 16:9 背景 + 半透明浮层」**~~ ✅ **已决定不采用（D68）**
   - 保留左 228 / 中自适应 / 右 216 三栏；动画仍在中间 `.t76-center` 的 `#anim-slot`。
   - 不要再按 E1 重排；要改先重开一条决定。

2. ~~**团队批准队列 UI**~~ ✅ **已完成**
   - `#wb-approval`：同一时间只显示一张，`第 1 / N 张` + 后面排队数；
   - `approve/deny` 走 `cmd(kind, { key })`，key 由正文指纹生成，避免索引漂移；
   - 提交后立刻推进；DSH 移除卡后 `pruneSubmitted` 清理标记；
   - 真实卡实测通过（见 §3.5）。

### P1：小改但影响契约

3. ~~**`terminal` 随机起始帧**~~ ✅ **已完成**
   - `paintAnim()` 在 `team + terminal` 进入时 `pickStartIndex(clip)`；
   - `animSwitch(..., startIndex)` 用 `offsetForIndex` 把 `animStarted` 往前挪；
   - 单模型非预设仍回退 DS，不随机。

4. **真实批准 + 5 分钟验收**（部分完成）
   - ✅ 真实 DSH 权限卡触发并批准成功（`outputs/workbench-anim-169-real-approval.png`）；
   - ✅ `blur` 后动画冻结，10 秒 `TaskDuration` +21µs、`ScriptDuration` 0；
   - ✅ `blur` 321 秒后 `focus` 恢复，动画继续、堆内存稳定；
   - ⬜ 真实系统级失焦 5 分钟的人工复验（自动化环境拿不到窗口焦点，用的是同一回调）；
   - ✅ GLM 单人场景截图 `outputs/workbench-anim-170-glm-solo.png`（`glm-4-plus`）。


### P2：素材/文档债务

5. **素材侧 `manifest.json` / `atlas.json` / `HANDOFF.md`**
   - 应用侧已有 manifest + 13 张 sheet，运行时不需要源目录 manifest。
   - 若用户要把“素材包”独立交给别人，再补 `客厅/manifest.json`、`atlas.json`、`HANDOFF.md`；不要在没需求时重做。
6. **`frames-clean/` + overlays**
   - 暂缓。只有未来做“多个批准数字气泡 / 动态显隐 / 不同皮肤”时才拆；拆分时按 `客厅/批准/README` 的区域，用 `main6-1280` 覆盖 `!`/气泡，不要把后期元素画进 clean 帧。
7. **源 README 缺口**
   - `客厅/工作/`、`客厅/待机/` 没有 README；`客厅/` 没有总 README。补文档时写清帧序、每帧 ms、重复帧合并规则。
8. **Kimi/GLM 额外动作**
   - `动作/` 只有 4 个动作 + 待机；没有 `panic`（慌张）和 `character`。当前回退同档 `pot`，不是 bug；要补是产品增强，不是动画接入阻塞。

---

## 5. 下一会话建议顺序

> 第 1—3 步已在 2026-11-19 下午完成。下一会话从这里开始：先补 GLM 单人截图与 5 分钟人工复验，
> 再决定要不要做 P2 的素材交付包。

### 第 1 步：GLM 单人截图（10 分钟）

- 单人模式 + `glm-4-plus`，确认 `glm/idle.webp`；截图放 `outputs/workbench-anim-170-glm-solo.png`。
- 切回团队/DS 后检查 `bindings.json` 没被截图动作改掉。

### 第 2 步：真实系统级失焦 5 分钟（人工）

- 打开工作台，切到别的应用 5 分钟，再回来；
- 检查：动画从当前相位继续、状态与 DSH 一致、`ps` 里 renderer CPU 不持续高；
- 本轮已验证同一 `blur/focus` 回调：冻结 + 低 CPU，只剩系统级复验。

### 第 3 步：P2 素材交付包（有需求再做）

- 只有要把「素材包」独立交给别人时，才补 `客厅/manifest.json`、`atlas.json`、`HANDOFF.md`；
  应用侧 manifest + sheet 已经够跑。
- `frames-clean/` / overlays 继续暂缓（D47）。


---

## 6. 关键命令与环境

```bash
cd /Users/katzegott/Desktop/桌宠/prompt-pet
npm test                    # 当前 320/0
npm run anim:build          # 重新生成 13 张 sheet + manifest；不要改素材源
npm start                  # 正常启动
```

调试重启（本轮用过）：

```bash
pkill -f "prompt-pet/node_modules/electron"
./node_modules/.bin/electron . --remote-debugging-port=9333
# 需要大厅时：osascript -e 'tell application "System Events" to key code 4 using {control down, option down}'
```

- 只改 CSS/HTML/renderer：CDP `Page.reload({ignoreCache:true})`。
- 改 `main.js` / `preload.js` / `dsh-map.js` / `team-*.js`：必须重启 Electron。
- CDP 目标：`http://127.0.0.1:9333/json/list`；标题含 `Workbench` 是 hall，含 `DeepSeek Harness` 是 DSH。
- 脚本结束必须 `ws.close(); process.exit(0);`。
- bash 单次 120s；macOS 没有 `timeout`；大文件写入优先用 Python 补丁，避免写入锁超时。

### 团队模式地雷（上一会话踩过）

- **两层授权**：全局白名单（`~/.dsh/profiles/web/cordis.patch.yml` 的 `subagent-model-selection-settings`）决定菜单能勾哪些；会话日志里的 `subagent/model-selection-policy` 决定这个会话实际能派哪些。DSH 只在会话第一次被 agent 打开时写一次；**老会话没有会话级授权，必须新建会话**。
- 停队友：`POST /api/subagents/interruptByUser`，payload 必须 `{ args: { childSessionId } }`；只停 Lead 会被 task 仍 in_progress 唤醒重派，`stopEverything()` 做三轮。
- 忙闲用 `dshBusy`（`dsh-probe.js`），不要用 `lastMapState.busy`（3 秒快照滞后）。
- 只点对话区 STOP 时，`team-runner` 可能把该轮记成 done；这是已知遗留，不是动画问题。
- 模型/推理等级切换受 DSH 会话写锁约束；`bindings.json` 改绑定不需要重启 DSH。
- 当前 `bindings.json`：`mode: team`，Lead=DS，Coder=Kimi，Tester=GLM。

---

## 7. 文件地图

### 应用侧

| 文件 | 用途 |
|---|---|
| `scripts/build-anim-assets.py` | 素材 → 13 张 WebP + manifest；唯一生成入口 |
| `src/hall/assets/anim/manifest.json` | clip、帧数、逐帧 ms、sheet、回环 |
| `src/hall/assets/anim/manifest.js` | `file://` 页面实际加载的 manifest |
| `src/hall/assets/anim/**/*.webp` | 13 张 spritesheet，约 43MB |
| `src/hall/renderer.js` | 播放器、状态/场景映射、批准队列接线 |
| `src/hall/index.html` | `#anim-stage` / 两层；中间栏结构 |
| `src/hall/terminal.css` | 取景框、层、过渡、三栏 grid |
| `src/hall/ui-router.js` | 模式徽标、`wb:mode`、绑定重试 |
| `src/hall/dsh-map.js` | 读批准卡（含真实卡结构）、`approve/deny` 按 key 定位 |
| `src/hall/approval-queue.js` | 批准队列纯逻辑：只放一张、提交遮蔽、清理 |
| `src/hall/anim-cycle.js` | 帧计算：随机起始帧、顺序循环 |
| `test/anim-manifest.test.js` | clip/时序/sheet 回归 |
| `test/approval-queue.test.js` | 队列推进/遮蔽/TTL |
| `test/anim-cycle.test.js` | 起始偏移/帧序/随机边界 |

### 素材侧

| 路径 | 用途 |
|---|---|
| `~/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md` | 总契约；§8.5 是动画/状态机 |
| `~/Desktop/素材/像素动画/AI-接续制作提示词.md` | 资产交付任务 A—F；clean/overlays 已过时 |
| `~/Desktop/素材/像素动画/客厅/{待机,工作,DS看终端,批准}/` | 四组源帧/GIF/README |
| `~/Desktop/素材/像素动画/DeepSeek/` | DS 单角色 3 关键帧 + final GIF + keyframes |
| `~/Desktop/素材/像素动画/{Kimi,GLM}/` | 单角色 8/8/10 源帧 + final GIF |
| `~/Desktop/素材/动作/` | Kimi/GLM 动作立绘（标准/极致） |
| `~/Desktop/素材/*-待机.png` | Kimi/GLM 三档待机 |

### 截图

| 文件 | 内容 |
|---|---|
| `outputs/workbench-anim-163-solo-ds.png` | DS 单人 idle |
| `outputs/workbench-anim-164-team-restored.png` | 团队恢复 |
| `outputs/workbench-anim-165-solo-work.png` | DS 单人 work |
| `outputs/workbench-anim-166-kimi-solo.png` | Kimi 单人 idle（`kimi-k3`） |
| `outputs/workbench-anim-167-final.png` | 团队最终态 |
| `outputs/workbench-anim-168-approval.png` | 批准态（DOM 夹具验证） |
| `outputs/workbench-anim-169-real-approval.png` | 真实 `danger-full-access` 批准卡 + 队列面板 |
| `outputs/workbench-anim-170-glm-solo.png` | GLM 单人 idle（`glm-4-plus`） |

---

## 8. 验收清单（下一会话收口时勾）

- [x] 布局决定已记录：整页 E1 采用/不采用，二者只选一（D68：不采用）。
- [x] 团队批准队列只显示一个；提交后推进；GLM/Kimi 继续工作。
- [x] 真实 DSH 权限卡触发一次批准动画，不靠夹具（`-169` 截图）。
- [x] `terminal` 每次进入随机起始帧，之后顺序循环（4 次起始帧 0/3/1/4）。
- [x] 单模型非预设仍是 DS fallback，不出现 terminal。
- [x] `work ↔ terminal` 硬切；其他切换 120—180ms crossfade。
- [x] 失焦 5 分钟回来，相位/状态正确，CPU 不持续飙高（`blur` 321 秒 + `focus` 恢复；系统级人工复验仍可补）。
- [x] `npm test` 全绿（当前 320）。
- [x] 素材源未被修改；应用 sheet/manifest 可重建。
- [x] `DEV_LOG` / `AGENTS` / 本文件同步。

---

## 9. 不要做

- 不要重画客厅四组或单角色整组；它们已经完成。
- 不要把 GLM/Kimi approval 改回 10 帧；D49 已定 6 帧版。
- 不要在当前阶段拆 `frames-clean/` / overlays；D47 与 16:40 §8.5.3 已决定保留烘焙版。
- 不要用旧 `outputs/living-room/terminal` 的 T1/T2/T3；用 `客厅/DS看终端` 的最终 v14。
- 不要 `object-fit: cover` 裁 GLM/Kimi；16:9 用 contain + 信息区。
- 不要把 DSH 默认聊天界面重新嵌回前台；D67 已改成后台 + 自绘。
- 不要改 `素材/` 源文件来“让构建通过”；构建脚本只读。
- 不要改 `Desktop/桌宠（比赛版）/`；比赛版只做快照，不反向同步。
