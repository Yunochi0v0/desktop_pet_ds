# DEV_LOG.md — 开发日志

> 每个阶段做了什么：完成事项 / 遇到的问题 / 下一步。
> 对应 Vibe Coding 流程的 **RECORD & ITERATE** 阶段。

---

## 2026-10-19 · Phase 1（Electron 基础框架与桌面透明悬浮）

### 完成事项
- [AI-GEN] 初始化项目结构：`package.json`、`.gitignore`、`src/` 目录。
- [AI-GEN] `src/main.js`：创建透明、无边框、始终置顶、隐藏任务栏图标的
  `BrowserWindow`，窗口尺寸铺满工作区；默认开启鼠标穿透并转发鼠标事件。
- [AI-GEN] `src/preload.js`：用 `contextBridge` 暴露 3 个白名单 IPC 方法。
- [AI-GEN] `src/index.html` + `src/style.css`：赛博发光圆球 + `translateY` 呼吸动画。
- [AI-GEN] `src/renderer.js`：命中检测驱动的动态鼠标穿透 + 按住拖拽 + 边界限制。
- [AI-GEN] 项目管理文件：`PROJECT_SCOPE.md`、`PLAN.md`、`DEV_LOG.md`、
  `DECISIONS.md`、`ERROR_LOG.md`、`buildLog.json`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 本机没有 Node.js / npm，AI 无法真正启动 Electron 窗口做自测 | ⏳ 待人工完成（见 `ERROR_LOG.md` #1） |
| 拖拽用 `transform`、呼吸动画也用 `transform`，同一个元素上会互相覆盖 | ✅ 已解决：拆成 `#pet`（拖拽层）+ `.pet-core`（动画层）两级 DOM |
| 透明窗口在 macOS 上因 `transparent + resizable` 出现渲染错乱 | ✅ 已解决：`resizable: false`、`hasShadow: false`、`backgroundColor: '#00000000'` |

### 修正记录（同日追加，Electron 配置核对）

背景：在浏览器里直接打开 `src/index.html` 后，出现「白底 + 浏览器边框」，
并且发现对项目结构的记忆与磁盘不一致。于是做了一轮专项核对与加固。

**核对结果**
| 检查项 | 结果 |
| --- | --- |
| `transparent / frame / alwaysOnTop / skipTaskbar` 四项配置 | ✅ 已全部存在 |
| `setIgnoreMouseEvents(true, { forward: true })` | ✅ 已存在 |
| 接收 IPC 动态取消穿透 | ✅ 已存在 |
| 加载路径 | ✅ 用 `path.join(__dirname, 'index.html')`，比 `loadFile('src/index.html')` 更稳 |
| `package.json` 的 `"main"` | ✅ 为 `"src/main.js"`（对应真实结构；写成 `"main.js"` 会启动失败） |
| `html, body` 背景 | ✅ 已改为 `background: transparent !important` |
| `preload.js` | ⚠️ 用户记忆里没有它，但它**必须存在**，否则穿透失效 |

**本轮代码改动 [AI-GEN]**
- `style.css`：`html/body` 背景改为 `background: transparent !important`，
  并加注释说明「浏览器里的白底是浏览器窗口画的，CSS 改不掉」。
- `main.js`：
  - 新增 `INDEX_HTML` / `PRELOAD_JS` 绝对路径常量，并把 `loadFile` 的路径基准坑写进注释；
  - 新增启动前自检 `checkFiles()`，找不到文件时在终端直接报错；
  - 新增 `did-fail-load` 监听，页面加载失败时打印错误码与原因；
  - `console-message` 监听改为兼容 Electron 35+ 的新签名，避免新版静默失效。
- `index.html`：CSP 显式放行 `file:` 协议，避免 `file://` 页面上 `'self'`
  匹配不到本地资源而导致无样式 / 脚本不执行。

**本轮验证 [AI-GEN 自测]**
用 JavaScriptCore 真实执行 `renderer.js`（mock DOM + 模拟鼠标事件），13 项断言全部通过：
初始位置、悬停进入可交互、移开恢复穿透、命中容差、拖拽跟随、
左上/右下边界钳制、拖拽中保持可交互、松手后不再跟随。详见
`outputs/electron-run-guide.md`。

**仍然待你本人完成 [MANUAL]**
安装 Node.js → `npm install` → `npm start`，然后按 A1–A10 验收。
AI 依旧无法启动真实窗口（本机无 Node.js）。

### 下一步
1. **你本人**安装 Node.js → `npm install` → `npm start`。
2. 按 `PLAN.md` 的 A1–A10 逐条亲手验收，把结论补写在本文件下方。
3. 验收通过后 commit（信息见 `buildLog.json`），再开始 Phase 2。

### Phase 1 人工验收记录（✅ 已确认通过）
```
日期：2026-10-19
环境：由本人自行测试（未提供 macOS / Node / Electron 版本号）

验收结论：✅ 通过 —— 本人在对话中确认「桌宠经过测试，无问题」，允许进入 Phase 2。

说明：本次为整体结论，未逐条勾选 A1–A10。如需完整可追溯的逐条留档，
      请补填下面的空白模板后替换掉本段。
```

### 空白模板（如需逐条留档时填写）
```
日期：
环境：macOS ____ / Windows ____     Node 版本：v____     Electron 版本：____

A1 发光圆球出现在右下角        □ 通过  □ 不通过  备注：
A2 无边框 / 无标题栏          □ 通过  □ 不通过  备注：
A3 任务栏 / Dock 无图标        □ 通过  □ 不通过  备注：
A4 点击透明区域穿透到桌面      □ 通过  □ 不通过  备注：
A5 鼠标悬停球体高亮            □ 通过  □ 不通过  备注：
A6 按住可拖动                  □ 通过  □ 不通过  备注：
A7 无法拖出屏幕可视区域        □ 通过  □ 不通过  备注：
A8 呼吸动画流畅无闪白          □ 通过  □ 不通过  备注：
A9 其他窗口全屏后仍在最上层    □ 通过  □ 不通过  备注：
A10 DevTools Console 无报错    □ 通过  □ 不通过  备注：

验收结论（可进入 Phase 2 / 需要修复）：
```

---

## 2026-10-19 · Phase 2（交互弹窗 / 气泡对话框）

### 完成事项
1. **`src/index.html`**：新增气泡 DOM —— `#bubble`（定位层）> `.bubble-inner`（动画层）>
   标题条（发光小圆点 + "Prompt Pet"）→ `#bubble-input`（textarea）→ 底部状态与
   `#bubble-send` 按钮（`disabled`，title 写明「Phase 3 接入 AI API 后启用」）。
   渲染层刻意拆成「定位层 / 动画层」两层：外层只负责 `translate3d` 跟着球走，
   内层只负责 `scale + opacity` 的淡入动画 —— 放同一层上两个 transform 会互相覆盖。
2. **`src/style.css`**：新增 `--bubble-w: 264px`；气泡完整样式（毛玻璃深色面板、四角
   与球同色系描边、小箭头、输入框与按钮的 hover/focus 态）；`body.bubble-open` 时
   气泡 `opacity: 1 + visibility: visible`；`@media (prefers-reduced-motion)` 里
   一并关掉气泡的过渡动画。
   - 关键：气泡用 `visibility: hidden` 而不是 `display: none`，因为**隐藏时仍保留布局尺寸**，
     JS 才能在显示前就测到 `offsetWidth/offsetHeight`，否则第一次打开会「先在错位置出现再跳一下」。
   - 关键：`.bubble-input` 显式写了 `user-select: text` —— body 上有 `user-select: none`，
     不覆盖的话输入框里没法用鼠标选中文字。
3. **`src/renderer.js`**：Phase 2 的全部交互逻辑（详见下方「两个设计难题」）：
   - 新增 `DRAG_THRESHOLD = 4`、`BUBBLE_GAP = 14`、`press` 状态机；
   - 命中检测扩展为 `isPointInteractive() = 球体 ∪ 打开中的气泡`；
   - `measureBubble()` / `positionBubble()`：默认球左上方 + 右对齐 + 上方放不下翻到下方 +
     最后钳制进屏幕，并切换 `data-arrow` 控制箭头朝向；
   - `openBubble()` / `closeBubble()` / `toggleBubble()`；
   - 三种关闭方式：再次单击球体、ESC、窗口失焦。
   - 拖动球体时会调用 `positionBubble()`，气泡像「长在球上」一样跟随。
4. **`src/preload.js`**：新增第 4 个白名单方法 `focusWindow()`，顶部注释同步更新为 4 个。
5. **`src/main.js`**：新增 `ipcMain.on('pet:focus-window')`，带 `isTrustedSender()` 校验。
6. **文档**：`PLAN.md` 的 Phase 2 从草稿升级为正式验收标准（B1–B10）；
   本文件的 Phase 1 验收结论已填写；`ERROR_LOG.md` 新增 #4；`buildLog.json` 新增 Phase 2 记录。

### 两个必须记下来的设计难题
> 这两个坑是 Phase 2 真正的核心，代码里也都写了注释，详见 `ERROR_LOG.md` #4。

**① 单击和拖拽会互相冲突。**
如果按下鼠标就当拖拽，那用户永远点不开气泡；如果按下就当单击，那用户就没法拖球。
最终方案：按下时**先不决定**，等鼠标位移超过 `DRAG_THRESHOLD`（4px）才「升级」为拖拽；
松开时若从未升级过，才判定为一次单击。这样手抖 1~3px 不会误判成拖拽。

**② 穿透窗口根本收不到「点在桌面上」的那个点击。**
因为窗口默认穿透，事件被转发给桌面了，所以「点击气泡外部关闭」没法用普通的
「监听 document 的 click」来实现。最终方案：换个思路 —— 用户点桌面别处必然导致
桌宠窗口**失去焦点**，那就监听 `window` 的 `blur` 来收起气泡。效果一样，而且更省事。

### AI 自测结果
- 3 个 JS 文件语法解析全 OK；`package.json` / `buildLog.json` JSON 校验通过。
- IPC 通道名 `main.js` 与 `preload.js` 两处**完全一致**（4 条：set-ignore-mouse-events /
  get-bounds / get-pet-size / focus-window）。
- HTML 元素 id ↔ `renderer.js` 引用一一对应（`pet` / `bubble` / `bubble-input`）。
- CSS 类名 `interactive` / `bubble-open` / `dragging` 在 CSS 与 JS 两处都存在。
- 尺寸常量同步：`--pet-size 96` ↔ `PET_SIZE 96`；`--bubble-w 264` ↔ `BUBBLE_FALLBACK.w 264`。
- **JavaScriptCore 真实执行 `renderer.js`（mock DOM + 模拟鼠标事件）：40 项断言全部通过。**
  含 Phase 1 回归 11 项（初始位置 / 悬停穿透切换 / 命中容差 / 拖拽跟随 / 四向边界 /
  松手后不再跟随）+ Phase 2 新增 29 项（单击开合 / 气泡定位与边界 / 穿透联动 /
  ESC 与失焦关闭 / **拖拽不误触气泡** / 边界处气泡翻转与钳制 / 拖动时气泡跟随）。

### 仍然待你本人完成 [MANUAL]
`npm start`，按 `PLAN.md` 的 **B1–B10** 逐条亲手验收。
重点是三条最容易出问题的：
- **B2 / B3**：把球拖到屏幕四个角 + 最顶部，逐个位置点开气泡看位置对不对、有没有被裁掉；
- **B8**：连续快速拖动球 5 次以上，确认气泡**一次都没被误触发**；
- **B10**：关掉气泡后重新验证 Phase 1 的 A4（穿透）和 A7（边界）没被破坏。

AI 依旧无法启动真实窗口（本机无 Node.js / npm），气泡的观感、输入体验、失焦时机
都只能由你本人确认。

### 下一步
1. **你本人** `npm start`，按 B1–B10 逐条验收，把结论补写在本文件下方。
2. 验收通过后 commit（信息见 `buildLog.json` 的 `phase2-002`），再开始 Phase 3（AI API 接入）。
3. Phase 3 才动 `#bubble-send` 按钮（目前刻意留成 `disabled`，避免误以为已经能用）。

### Phase 2 人工验收记录（待你填写）
```
日期：
环境：macOS ____ / Windows ____     Node 版本：v____     Electron 版本：____

B1  单击角色弹出气泡，角色位置不变      □ 通过  □ 不通过  备注：
B2  气泡在角色左上方且不被屏幕边缘裁掉  □ 通过  □ 不通过  备注：
B3  角色贴近屏幕顶部时气泡翻到下方      □ 通过  □ 不通过  备注：
B4  打开后可直接打字，无需先点输入框    □ 通过  □ 不通过  备注：
B5  输入框内可正常选中/删除/换行        □ 通过  □ 不通过  备注：
B6  再次单击角色收起气泡                □ 通过  □ 不通过  备注：
B7  点击气泡以外区域气泡自动收起        □ 通过  □ 不通过  备注：
B8  拖动角色不会误弹出气泡              □ 通过  □ 不通过  备注：
B9  拖动角色时气泡跟随移动              □ 通过  □ 不通过  备注：
B10 气泡收起后穿透/边界仍正常（回归）   □ 通过  □ 不通过  备注：
B11 角色立绘完整，周围透出桌面无空洞    □ 通过  □ 不通过  备注：
B12 悬停角色有品牌蓝高亮，移开消失      □ 通过  □ 不通过  备注：
B13 气泡为 DeepSeek 浅色风格，尾巴指向角色 □ 通过 □ 不通过 备注：
B14 呼吸幅度轻微，不会一直分散注意力    □ 通过  □ 不通过  备注：
B15 弹出气泡有「聊天泡冒出来」的弹出手感 □ 通过 □ 不通过  备注：

验收结论（可进入 Phase 3 / 需要修复）：
```

---

## 2026-10-22 · Phase 2 视觉替换（角色立绘 + DeepSeek 风格气泡）

> 阶段说明：这不改变 Phase 2 的功能范围，只替换视觉呈现。
> 交互逻辑（renderer.js）**一行都没改**，40 项回归断言重跑后依然全部通过。

### 需求
1. 用上传的角色立绘，替换原来的「赛博发光圆球」。
2. 把气泡对话框改成 DeepSeek 风格。

### 一、角色立绘（抠图 + 替换）

**素材处理**：原图是 610×610 的 JPEG，纯白背景。产出
`src/assets/pet-character.png`（256×256 透明 PNG，58.4 KB）。

抠图用的是**从四个角做洪水填充**，而不是「把全图所有接近白色的像素都变透明」。
这个选择很关键 —— 因为这个角色身上有大量白色（女仆头饰的蕾丝、衣领、眼睛高光），
如果按颜色全局去白，这些地方会被一起打穿，角色会变成一堆空洞。
而洪水填充只吃掉**与画布边缘连通**的那片白色，被深色描边围住的内部白色自然就保住了。

处理链：
1. 四角洪水填充（容差 48，JPEG 白底并不纯白，不给容差会填不干净）；
2. 标记色 → 全透明（用亮品红当标记色，因为这个角色是蓝白色系，不可能撞色）；
3. alpha 先**腐蚀 1px** 再轻微羽化 —— 去掉 JPEG 压缩在边缘留下的半透明白环；
4. 按 alpha 自动裁剪（566×601）+ 留 3% 白边，等比缩放居中放进 256×256 画布。

**替换的地方**：
- `index.html`：`.pet-core` 里原来的 `.pet-ring` / `.pet-eye` 两个装饰 div 删掉，
  换成 `<img class="pet-sprite" src="assets/pet-character.png" draggable="false">`。
- `style.css`：`.pet-core` 去掉圆形渐变背景 / 黄色发光边框 / box-shadow，
  变成纯粹的动画容器；新增 `.pet-sprite` 样式。

**两个必须注意的 CSS 细节**：
1. **投影必须用 `drop-shadow` 而不是 `box-shadow`。** `box-shadow` 会画出一个
   方形影子，透明背景的立绘立刻就会「露馅」（角色周围出现一个方框）。
   `drop-shadow` 是沿着立绘的 alpha 轮廓走的，才正确。
2. **`draggable="false"` 不能省。** 否则拖拽时 Chromium 会启动图片的原生拖拽，
   冒出一张半透明的「幽灵图片」，和我们的自定义拖拽打架。

另外：`.pet-sprite` 加了 `transform: scale(1.1)`，因为立绘四周有约 10% 的透明留白，
放大一点让角色更饱满地填满 96px 的命中框。

### 二、DeepSeek 风格气泡

配色取自 DeepSeek 品牌蓝 `#4d6bfe`，整体走「浅色卡片 + 克制阴影」：

| 部位 | 改动 |
| --- | --- |
| 卡片底 | 深色毛玻璃 → 纯白 `#ffffff`，圆角 14px → 16px |
| 边框 | 黄色发光描边 → 极浅灰 `#e6e9f2` |
| 阴影 | 外发光 → 柔和的 `0 10px 30px rgba(23,33,72,.16)` |
| 标题 | 琥珀色 → DeepSeek 蓝，加了 `font-weight: 600` |
| 输入框 | 深色凹槽 → 浅灰 `#f5f7fb`**无边框**，聚焦时才亮起品牌蓝描边 + 3px 光晕 |
| 发送按钮 | 黄色描边胶囊 → 品牌蓝实心胶囊 + 白字 |
| 箭头 | 黄色 → 白色（必须跟卡片底色一致，否则会看到突兀色块） |
| 文案 | 标题改为 `DeepSeek`，placeholder 改为「给 DeepSeek 发送消息」 |

标题条的小圆点保留，颜色换成品牌蓝并加了微光晕。

### 三、新增预览页（不需要 Electron 就能看效果）

`outputs/phase2-preview.html`（249 KB，完全自包含：内联 style.css + base64 角色图）。
用三个「舞台」模拟桌面，分别展示：① 待机状态、② 气泡在角色左上方、
③ 角色贴顶时气泡自动翻到下方。样式直接取真实的 `style.css`，
所以在浏览器里看到的就是 Electron 里会呈现的样子（只少了透明合成）。

### AI 自测结果
- 角色立绘：`RGBA / 256×256 / 58.4 KB`；**四角与最外圈 alpha 全部为 0**（独立用 PIL 逐像素复核）；
  中心像素 `(107,129,187,255)` 证明角色本体没被误删；边缘半透明像素仅 1.47%（正常羽化）。
- 旧球体元素清理干净：`pet-ring` / `pet-eye` / `--neon` 在 HTML 与 CSS 中均已无残留。
- CSS 括号平衡（35/35），关键选择器齐全。
- 尺寸常量仍同步：`--pet-size 96` ↔ `PET_SIZE 96`；`--bubble-w 264` ↔ `BUBBLE_FALLBACK.w 264`。
- CSP 的 `img-src 'self' data: file:` 允许加载本地立绘；`draggable="false"` 已加。
- **重跑 renderer.js 的 40 项断言：仍然 40 通过 / 0 失败**（证明本次纯视觉改动没有影响交互逻辑）。

⚠️ 注意：`deepworks_image_inspect` 工具对这张图报了 `transparent_corners_missing`，
但用 PIL 逐像素复核后确认**四角 alpha 确实为 0（完全透明）**，是工具误报。

### 下一步
- 立绘的**观感**（清晰度、大小是否合适、悬停高亮是否明显）仍需你本人确认。
- Phase 2 的 **B1–B10 仍未验收**，另外新增视觉效果项 **B11–B13**（见 `PLAN.md`）。

---

## 2026-10-22 · UI 调整（第二轮）：放大角色 / 收敛呼吸 / 气泡变聊天泡

### 需求
1. 角色图像放大一倍；
2. 减小呼吸动画的上下移动幅度；
3. 弹出气泡时要有「聊天泡冒出来」的效果；
4. 气泡改成聊天泡的形状；
5. 文本框内显示的文字改为「为什么不问问大肥鱼？」。

### 一、放大一倍：改 `PET_SIZE`，而不是只放大图片

**关键判断**：`renderer.js` 的命中检测、拖拽、边界钳制、气泡定位**全部基于
`PET_SIZE`**。如果只把图片视觉放大（比如给 `<img>` 加 `scale(2)`），
就会出现「角色看着很大、但只能点到中间一小块」的错位 —— 看得见摸不着。

所以正确做法是把尺寸常量整体翻倍：
`main.js` 的 `PET_SIZE 96 → 192`、`style.css` 的 `--pet-size 96px → 192px`、
`renderer.js` 的兜底 `size: 96 → 192`。三处必须同步，否则会出现
「可见大小」和「可点区域」不一致。

其余全部自动跟随：初始位置、四个方向的钳制边界、气泡定位都是从 `PET_SIZE`
算出来的，改一个常量就够。

**清晰度**：素材是 256×256，现在显示 192px（再乘 1.1 的立绘补偿 ≈ 211px），
仍是**缩小**渲染，所以 Retina 下依然锐利，不需要重新导出素材。

### 二、呼吸幅度：-9px → -3px

`@keyframes idle-breathe` 的位移从 9px 压到 3px，缩放从 1.02 收到 1.008。

理由：桌宠是**常驻桌面**的东西，一直待在屏幕角落的眼角余光里。
幅度一大就会变成持续晃动，几分钟就让人烦躁。
现在的幅度只够表达「它是活的」，不会抢注意力。

### 三、气泡「冒出来」的效果

原来是 `translateY(6px) scale(0.97)` 的平淡淡入，现在改成：

```css
transform: translateY(10px) scale(0.2);
transition: transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1);
```

三个要点：
1. **从很小的 scale(0.2) 开始弹** —— 像气泡从一点鼓起来；
2. **贝塞尔曲线的控制点 1.56 会产生「过冲」**（先超过 1 再回弹到 1），
   这就是「啵」的手感来源，没有过冲就只是普通的放大；
3. **`transform-origin` 跟着尾巴方向走**：气泡在角色上方时原点在底部
   （`50% 100%`），在下方时翻到顶部（`50% 0%`），这样它总是**从角色那一侧**长出来。

### 四、气泡形状：从「对话框」改成「聊天泡」

| 部位 | 改动 |
| --- | --- |
| 圆角 | 16px → **22px**（圆润感主要来自这里） |
| 尾巴 | 尖三角形 → **半个圆**（26px 圆形 + `clip-path` 裁掉一半） |
| 尾巴位置 | 居中 → **靠右 80px**（角色在气泡右下方，尾巴要朝那边指） |
| 投影 | `box-shadow` → **`filter: drop-shadow`** |
| 输入框圆角 | 10px → 14px |

**为什么投影必须跟着换**：尾巴现在是一块独立的伪元素。
`box-shadow` 只认元素自己的矩形盒子，会给气泡画一个**方影子**，
而尾巴是「贴上去的」，两者阴影对不上，一眼就看出是两个部件。
`drop-shadow` 是把「气泡 + 尾巴」当成一整个 alpha 轮廓来投影，
边缘才连得上，看起来才是一个完整的泡泡。
（换的时候要记得**删掉 box-shadow**，否则会多出一圈矩形影子。）

### 五、文本框提示文字

`placeholder` 改为「为什么不问问大肥鱼？」。
注意这里改的是 **placeholder**（灰色提示文字），不是预填内容 ——
输入框仍是空的，发送按钮仍然禁用。

### AI 自测结果
- **测试脚本重写：把尺寸参数化**（`SIZE` 一个常量 + 由它推导的初始位置/钳制边界/
  气泡位置），以后改大小不用再手工重推几十个坐标。
- **43 项断言全部通过 / 0 失败**（比之前多 3 项：新增了「气泡翻回 down」
  「翻转后仍完整落在屏幕内」等边界验证）。
- 全部改动点用脚本逐条核对：`--pet-size 192px`、`PET_SIZE 192`、兜底 192、
  呼吸 -3px、过冲贝塞尔、`transform-origin` 双向、圆角 22px、半圆尾巴、
  尾巴靠右、placeholder 文案 —— **10 项全部 ✅**。
- CSS 括号平衡（36/36）；旧的三角形尾巴规则已彻底移除；`box-shadow` 已换 `drop-shadow`。
- 预览页 `outputs/phase2-preview.html` 已按新尺寸（192px）和新气泡形状重新生成。

### 下一步
- **Phase 2 人工验收 B1–B13 仍未做**，本轮又新增 **B14（呼吸幅度）**
  和 **B15（冒出动画）**，见 `PLAN.md`。
- 「冒出来」的动画手感和放大后的整体观感**只能在真实 Electron 窗口里判断**，
  本机此前没有 Node，无法启动（已在 `outputs/electron-run-guide.md` 留了安装说明）。

---

## 2026-10-22 · 首次真实启动（Electron 环境验证）

### 环境
- Node **v24.22.0** / npm **11.19.1**（本机已具备）
- `npm install` → **up to date**（依赖此前已装好，无需重新下载）
  - ⚠️ npm 提示 `electron@33.4.11` 的 postinstall（`node install.js`）未被 allowScripts 覆盖，
    但**二进制实际已经存在**，无需处理。校验方式见下。
- Electron 二进制校验（**不要只看 `MacOS/Electron` 这个 49K 的启动垫片**）：
  - `node_modules/electron/dist` 体积 **242M** ✅
  - `Electron.app/Contents/Frameworks/Electron Framework.framework` 存在 ✅
  - `./node_modules/.bin/electron --version` → **v33.4.11** ✅（这条才是决定性验证）

### 启动过程
- 发现**已经有一个实例在跑**（PID 2560，启动于 17:35:51），
  但它早于本轮改动（17:41–17:46），**跑的是旧的 96px 版本**。
- `main.js:248` 有**单实例锁**，直接再跑一次只会让旧窗口 `show()`，
  **不会**加载新代码 → 必须先退出旧实例。
- 已 `SIGTERM` 旧实例 → 重新启动 → 进程存活，日志只有一行文件自检通过，**无任何报错**：
  ```
  [PromptPet] 文件自检通过：index.html / preload.js 均已找到。
  ```
- 日志里**没有**出现 `[PromptPet] 未检测到 petAPI` 警告 —— 这条警告在自测脚本
  （无 Electron 环境）里每次都会出现，现在没有，**说明 `preload.js` 的 API 注入正常**。

### 截图验证结果（用 `screencapture` 抓真实屏幕）
已验证 ✅：
- 角色立绘正常渲染，**大小明显变大**（192px，与 Dock 图标对比合理）；
- **透明生效** —— 角色后面的桌面 / DeepWorks 界面文字能直接透出来，没有白底方块；
- **立绘没有被裁切** —— 头饰、蕾丝、眼睛、领结、下摆轮廓完整，
  底部那条平边是**原画本来就是半身像**，不是裁剪；
- 角色停在**工作区右下角、Dock 上方**，四周留白充足。

### 发现的一个已知限制（非本轮引入）
- `renderer.js` **没有监听 `resize`**，位置只在启动时按 `pet:get-bounds` 算一次。
- `main.js` 用 `screen.workArea`（刻意避开菜单栏 / Dock，这是对的），
  但**如果启动后再切换 Dock 显示/隐藏**，窗口尺寸和角色位置都不会重算，
  角色可能压在 Dock 上或离边缘过远。
- 影响很小（重启即恢复），**建议留到 Phase 3 顺手修**：
  主进程监听 `screen.on('display-metrics-changed')` 后重新下发 bounds 即可。

### 环境小知识（写下来免得下次再踩）
- 真实屏幕 **1512×982**（Retina 3024×1964），窗口用的是 **workArea**（约 1512×905，随 Dock 变化），
  所以「窗口尺寸」≠「屏幕尺寸」，两套坐标不要混用。
- `osascript` 的 `click at {x,y}` 会报 **-25208**（终端没有「辅助功能」权限），
  因此**无法用脚本模拟点击**打开气泡 —— 交互类验收（冒出动画）只能由人来点。

### 下一步（**需要你亲手做**）
- 打开气泡：**单击右下角的角色**，然后照着 `outputs/phase2-guide.md` 的 **B1–B15** 逐条看。
- 想退出应用：角色没有 Dock 图标，先单击角色让窗口拿到焦点，再按 **⌘Q**；
  或者用「活动监视器」结束 `Electron`。

---

## 2026-10-22 · Phase 3：DeepSeek 接入（BYOK）+ 思考特效 + 结果渲染

### 目标与硬约束（先写在这，免得自己越界）
- 一个目标：把气泡里的文字发给 DeepSeek，把回答显示回气泡。
- 两条硬约束：
  1. 项目**只有一张立绘**，所以「思考中」**只能**靠 CSS 动画 / 光效 ——
     任何切换 `src` 的差分图写法，一律不写。
  2. 思考特效**不要**霓虹 / 扫描线 / 故障感：桌宠是浅色 DeepSeek 风格，
     赛博朋克会直接跟它打架。

### 一、密钥（BYOK：由使用者自己填）
- 存哪：`localStorage['deepseek_api_key']`；请求头 `Authorization: Bearer <key>`。
- 界面上**只显示掩码**（`sk-…后4位`），保存 / 清除都有明确文案。
- 日志里**永远不打印 key**，只打一个布尔：`已有 API key=否`。
- 设置页的「清除」按钮类名是 `.bubble-ghost` ——
  **特意不叫 `.bubble-link`**：那个类名是 Markdown 链接在用的，
  借来当按钮会把「蓝字 + 灰 URL」的链接样式污染到按钮上。

### 二、为什么让渲染进程直接 fetch，而不走主进程代理
一开始我也倾向「密钥只留主进程」（这是 `DECISIONS.md` D4 的原话），
实测之后改了主意 —— 用 curl 带 `Origin: null` 打真实接口：

| 探针 | 结果 |
| --- | --- |
| `access-control-allow-origin` | 回 `null`（不是 `*`，但 `file://` 页面的 Origin 恰好也是 `null`） |
| `access-control-allow-headers` | 放行 `authorization, content-type` |
| `access-control-allow-methods` | 放行 `POST` |
| 不带 key 直接 POST | `401 Authentication Fails` |

结论：**预检能过，渲染进程可以直接 fetch**，不需要主进程代理。
既然不代理，key 就只能待在渲染进程手上 ——
于是 D4 的「只留主进程」在这一阶段被推翻，改存 localStorage。
理由与取舍写进了 `DECISIONS.md` 的 D7 / D8。

### 三、CSP 是最坑的一环（详见 `ERROR_LOG.md` #9）
`index.html` 原来的 CSP 里**没有 `connect-src`**，
结果 `fetch` 被 CSP 直接拦掉，而报错长得**像网络不通**。
这种错最难查：代码没错、网络也没错，是策略在拦。
修法是显式写一条：

    connect-src 'self' file: https://api.deepseek.com;

并且启动时把「当前真正生效的 connect-src」打印出来，
以后再有人动 CSP，终端里立刻能看见。

### 四、思考特效（只用一张图）
- 角色：`.pet-sprite.thinking` 轻微摇摆 + `.pet-core::before` 光晕呼吸。
- 气泡：状态行改成「正在思考」，发送按钮禁用。
- 全局：`body.thinking` 调一点点氛围。
- ⚠️ 踩了个大坑：动画会**整体覆盖** `transform`，
  而 `.pet-sprite` 常态是 `scale(1.1)` —— keyframes 里必须每帧写回 `scale(1.1)`，
  否则一进入思考角色就「缩一下」（详见 `ERROR_LOG.md` #10）。
- `prefers-reduced-motion: reduce` 时不播思考动画（可访问性）。

### 五、结果渲染
- 安全顺序：**先整体 `escapeHtml`**，再做白名单式 Markdown 替换。
  反过来（先替换再转义）等于把用户输入当 HTML 用，必出 XSS。
- 支持：粗体、行内代码、代码块、标题、有序 / 无序列表、引用、链接。
- 链接渲染成「蓝色文字 + 灰色 URL」，**不生成可点击的 `<a>`** ——
  桌宠是常驻悬浮窗，误点链接弹出浏览器很烦。
- 用户输入、错误提示、系统提示一律用 `textContent`。

### 六、其他实现选择
| 决定 | 原因 |
| --- | --- |
| Enter 换行、⌘/Ctrl+Enter 发送 | 允许粘贴多行代码；`isComposing` 判断避免中文输入法打字中误发 |
| `state.sending` 期间拦截重复发送 + 禁用按钮 | 「请求不会重复发送」是课程明确要求 |
| 只保留最近 10 轮（20 条）历史 | 上下文有用但会无限涨 token，10 轮够用 |
| 气泡宽度 264px → **300px** | 回答里带代码时 264 太窄；同步改 `BUBBLE_FALLBACK.w` 与测试常量 |
| 复制三级兜底 | 主进程 `clipboard` → `navigator.clipboard` → `execCommand('copy')` |
| 错误文案分档 | 401/403 说饭卡、402 说余额、429 说歇一会儿、超时说等太久、断网说网络不通 |

### AI 自测结果
- **Node 回归测试 148 项全部通过 / 0 失败**（`.deepworks/tmp/test-renderer.mjs`；
  Phase 3.5 追加后已扩充到 190 项）。
  它用 `node:vm` 真实执行 `renderer.js`（mock DOM / localStorage / fetch /
  定时器 / `AbortController`），覆盖 Phase 1 + Phase 2 的全部回归项，
  外加 Phase 3 新增的密钥、请求、错误映射、超时、去重、Markdown、
  复制兜底、localStorage 不可用时的降级路径。
- **Electron 端到端自检通过**（`.deepworks/tmp/e2e-electron.js`）：
  require 真实的 `main.js`（窗口配置、IPC handler、preload 全是真的），
  窗口在 `ready-to-show` 后立刻 `hide()`，**整个过程不打扰桌面**。

  | 检查项 | 结果 |
  | --- | --- |
  | 新增节点（齿轮 / 双视图 / 消息列表 / key 输入 / 状态行） | 全部存在 ✅ |
  | 初始视图 | 聊天页可见、设置页隐藏、标题 `DeepSeek` ✅ |
  | 真正生效的 CSP | 已含 `connect-src 'self' file: https://api.deepseek.com` ✅ |
  | `file://` 下的 localStorage | 可用 ✅ |
  | preload 暴露的 API | 6 个（含 `copyText`）✅ |
  | 剪贴板 IPC 往返 | 写入成功，`clipboard.readText()` 读回一致 ✅ |
  | 真实请求（故意用假 key） | **HTTP 401** + `Authentication Fails` ✅ —— 说明请求真的出得去 |
  | 思考类名开关 | 加上 / 移除都正常 ✅ |
  | 立绘 `src` | 全程 `assets/pet-character.png`，**没被动过** ✅ |
  | CSS 是否真的加载 | `body` 计算样式 `overflow: hidden`、气泡宽度实测 `300px` ✅ |
  | 渲染进程 console error | **0 条** ✅ |

- 这一轮修掉的真实问题（详见 `ERROR_LOG.md` #9–#13）：
  CSP 少 `connect-src`、动画吞掉 `scale(1.1)`、`[hidden]` 被 `display:flex` 压过、
  视图切换后没重测气泡导致内容点不动、测试里 mock 定时器不自动跑导致复制按钮卡死。

### 交付物（AI 生成）
- `outputs/phase3-guide.md` —— 按 **C1–C15** 逐条的验收指南：每条写清「怎么操作 / 应该看到什么」，
  外加 API Key 申请步骤、7 条真实踩坑的排错表、AI 已验证与未验证的分界、Human-only Gate 与已知限制。
- `outputs/phase3-preview.html` —— **自包含预览页**（154.6 KB，双击即开，不用装 Electron 也不用 key）。
  它不是重画的假界面：真实的 `style.css` + `renderer.js` + 立绘（转 base64）被内联进同一个文件，
  所以悬停高亮、单击开合、拖拽跟随、齿轮切设置页、未配置 key 的提示、Markdown 渲染**都是真代码在跑**。
  三处必要改动（内联、data URI、CSP 放宽 `unsafe-inline`）都写在页面顶部的说明卡里。
  由 `.deepworks/tmp/make-phase3-preview.mjs` 生成（读源文件 → 替换外链 → 追加预览专用假桌面与说明卡），
  生成后自检 10 项全通过（含「无残留外链」「`<html>`/`<body>` 各只出现一次」）。

### 预览页的真机自检（`.deepworks/tmp/e2e-preview.js`）
在隐藏的 Electron 窗口里加载预览页，**故意不加载 preload**（这正是浏览器里打开它的处境），
按真人的操作顺序派发真实鼠标事件：

| 操作 | 结果 |
| --- | --- |
| 说明卡 / 假桌面是否渲染 | ✅ 都存在 |
| 立绘是否内联 base64 | ✅ 是（自包含） |
| `renderer.js` 是否真的在执行 | ✅ 角色被摆到右下角 `translate3d(668px,400px)`，并打印 `Phase 3 ready` |
| 悬停角色 | ✅ `body.interactive` 生效 |
| 单击角色 | ✅ `body.bubble-open` 生效，气泡定位到 `(560px,213px)` |
| 点齿轮 | ✅ 切到设置页（聊天页 `hidden=true`） |
| **未配置 key 时发送** | ✅ 出现「要先给大肥鱼买白饭吃的饭卡（API key）呦～」，**且没有发出任何请求** |
| 发送后输入框清空、按钮回到禁用 | ✅ 预期行为 |
| console error | ✅ **0 条** |

> 自检脚本自己也踩了两个坑（顺手记一下，省得下次再绕）：
> `interactive` / `bubble-open` 是加在 **`body`** 上的，不在 `#pet` / `#bubble` 元素上；
> 角色开气泡走的是 **`mousedown` + `window` 上的 `mouseup`**（为了区分单击和拖拽），
> 只派发一个 `click` 是打不开的。另外命中检测监听在 **`window`** 上，事件要派发到 `window`。

### 下一步（**需要你亲手做**）
- 申请自己的 DeepSeek API Key 填进设置页（AI 不会也不能替你申请）。
- `npm start`，按 `outputs/phase3-guide.md` 的 **C1–C15** 逐条验收，
  并用 **3 个真实问题**跑通，然后故意制造一次真实错误写进 `ERROR_LOG.md`。
- 已知未修（本阶段刻意不动）：换显示器后窗口尺寸 / 位置不重算，
  仍留作后续修（`screen.on('display-metrics-changed')`）。

---

## 附带任务（非 Phase 计划内）：角色照片修复

用户另给了一张 195×230 的低清角色照（头顶铁盆 + 围裙 DeepSeek 鲸鱼图标），要求变清晰、抠成透明、
保留图标不变形，成果留作以后用。**未改动本项目任何源码**，只新增 `outputs/` 成品与 `tools/photo-restore/` 脚本。

- 方案：Real-ESRGAN anime 6B（ONNX）**先** 4× 超分 195×230 → 780×920（CPU 1.6s），
  再 isnet-anime 抠图（`threshold 0.5 / feather 1.2 / shrink 0.06`，柔边）。
  顺序不可颠倒：抠图模型只吃 RGB，喂 RGBA 会丢 alpha。
- 关键取舍：**柔边 + 阈值偏移收缩** 优于硬二值 + MinFilter —— 后者会留 1px 背景混色带并造出台阶。
  缩放透明图走 premultiply，否则半透明边缘会把背景色混进来形成灰边。
- 验证：图标 7 倍特写确认鲸鱼形状按原结构重建未变形；铁盆完整；透明图四角 alpha=0；
  连通域检查孤立背景碎片 **0**；白/深/灰三底合成均干净；预览页真机自检 8 项通过、console 0 报错。
- 成品：`outputs/pet-photo-4x-clear.png`、`pet-character-cutout.png`(662×788)、
  `pet-character-512.png`、`pet-character-256.png`、`photo-fix-preview.html`、`photo-restore-notes.md`。
- 坑：Hugging Face 直连大文件会被 CDN 截断成 16~17KB 残件（本次两个模型都遇到过，靠文件长度校验才发现）；
  改从 GitHub Release 下 168MB 的抠图模型速度正常。
- 待用户决定：是否把 `pet-character-256.png` 覆盖到 `src/assets/pet-character.png`（**AI 没有动这个文件**）。

### 追加：三视图 → 正面透明立绘

用户又给了一张 2048×1152 的三角色三视图（正面/侧面/背面，近纯白背景），要求截取正面并去掉背景。

- 定位靠数据：按非白像素列直方图分连续段得 正面 x 269–672 / 侧面 825–1300 / 背面 1364–1765，取正面按包围盒 +14px 裁切（432×1144）。
- **关键判断**：背景虽近纯白，但角色有白围裙、白袖、白长袜，**亮度阈值会把衣服抠穿**，必须用抠图模型；且细长图直接缩进固定的 1024×1024 会被纵向压扁，故先补白成正方形再推理（`cutout.py --pad`），mask 拿到后裁回。
- 验证：四角 alpha=0；内部空洞 2156px（0.47%）逐块定位确认全在**发丝缝隙与两腿之间**（应透明的区域），衣物上无穿孔；白/深/灰三底合成无白边黑边。
- 成品：`outputs/front-view-crop.png`(432×1144)、`front-view-cutout.png`(412×1116)、`front-view-512.png`、`front-view-256.png`。
- 新脚本：`tools/photo-restore/cutout.py`、`tools/photo-restore/square_fit.py`（同样未改动项目源码）。

## 2026-10-22 · Phase 3.5：思考深度 ↔ 三档立绘差分 + 动态画框

### 需求起点（先记一个事实，免得日后自欺）
用户说「改一下现在已有的下拉框」，但我先 `grep` 了一遍
（`深度|depth|reasoning|effort`）：**代码里根本没有这个下拉框**，
设置页只有 API Key。所以这不是「改造」，是**从零建一条链路** ——
下拉框、持久化、换图、尺寸联动，全部新写。

同时，Phase 3 白纸黑字写过的「禁止切换 `src` 的差分图」被用户的新需求推翻了。
我没有偷偷改代码了事，而是：
1. 把 `index.html` / `style.css` 里那句「永远不换图」的注释**改写**成新规则；
2. 在 `DECISIONS.md` 新增 **D10**（部分推翻 D9），把「为什么现在可以换图」写清楚；
3. 在 `PLAN.md` 的旧约束下面加一条指向 Phase 3.5 的说明 —— **保留原文**，不抹掉历史。

### 一、数据与持久化
- `DEPTHS = { low: {w:192,h:192,src:'./assets/pet-low.png',…}, high: {210×280}, max: {240×360} }`
  —— 尺寸和图片路径放在**同一张表**里，避免「换了图忘了改框」。
- 键：`localStorage['pet_thinking_depth']`，值 `low|high|max`。
- `readDepth()` 只认这三个值，别的（脏数据、null、抛异常）统统回落 `low`。
- `writeDepth()` 写完**立刻读回校验**：读不回来就说明这台机器存不住，
  状态行会说「本次生效，但没能记住」，而不是假装成功。

### 二、几何：`state.size`（单值）→ `state.box {w,h}`
原来所有位置计算都写死「96 / 192」这种半边与全宽，换成长方形必须逐处改：
`isPointOnPet`、`placeAtBottomRight`、`positionBubble`、`movePetTo` 全部改成
`box.w` / `box.h` 分开算；气泡箭头在 up / down 两种朝向下用的也是 `box.w`。
- 贴边 margin 仍是「画框尺寸的 5%」，但**上限按 240/360 算**，因为切换瞬间
  `scale(1.1)` 的溢出（360 高时单侧约 18px）必须被 margin 吃掉。
- 视口封顶：`BOX_VIEWPORT_LIMIT = {w:0.4, h:0.52}`，**必须**与 CSS 的
  `max-width: 40vw; max-height: 52vh` 一致 —— 两处不同步，JS 算出来的框
  会和实际渲染的框对不上，表现为「点不到角色」。测试里显式断言了这一对。

### 三、换档流程 `applyDepth()`（顺序很关键）
换图 → 改画框变量（`--pet-w` / `--pet-h` / `--tail-x`）→ **保住脚底中点**重摆 →
气泡重排 → 刷新穿透区 → 同步下拉框和状态行 → （可选）写盘。
- 「保脚底中点」是体感的关键：只改尺寸不重摆，角色会以左上角为锚点往上顶，
  看起来像被拽走。现在三档切换，脚底与投影纹丝不动。
- `init()` 里新增 **步骤 1.5**：在 `placeAtBottomRight()` **之前**就 `applyDepth(readDepth())`。
  顺序反了的话，会先按 192 摆一次、再按实际档位摆一次 —— 开场一帧可见的跳动。

### 四、两个真实踩到的坑
1. **CSP 没有 `'unsafe-inline'`，注入 `<style>` 直接被拒。**
   想在测试里关掉过渡只能走 CSSOM：`styleEl.sheet.insertRule(...)`。
   这个坑是 Electron 端到端自检里踩到的，不是猜的。
2. **隐藏窗口会节流 CSS 过渡。** `#pet { transition: width/height .18s }`
   在 `win.hide()` 的窗口里不推进，`getBoundingClientRect()` 读到的是旧值，
   测试就会误报「尺寸没变」。解法：测量前 `insertRule('#pet{transition:none !important}')`
   再强制一次 `offsetWidth` 同步布局。

### 五、验证（数字说话）
- 回归：`node .deepworks/tmp/test-renderer.mjs` → **190 通过 / 0 失败**
  （新增「场景 D」42 条：默认档、换档换图、写盘读回、`--tail-x`、脚底不动、
  新框命中、气泡重排、思考中换档类名保留、小屏封顶 200×208、脏值兜底、
  重启恢复、localStorage 不可用降级）。
- 端到端（真实 Electron 窗口）：三张图 `naturalWidth` 均 256；初始 low / 192×192；
  切 max 后 `src=./assets/pet-max.png`、`rect 240×360`、`--pet-w/h=240/360px`、
  `stored=max`、思考中类名保留；命中测试 240×360 全中、底部右侧均未出屏；
  测完复原用户原档位。`problems: []`。
- 视觉：设置页截图排版正常（自绘下拉箭头、状态行 274×34）；
  用真实九头身立绘临时占位截图，确认 240×360 里立绘不超屏、脚贴地、尾巴对准中线。

### 六、诚实的偏离与限制
- **偏离**：下拉框 `change` 即生效即保存，不等「保存」按钮（按钮仍然只管 API Key）。
  理由：这类即时预览型控件，等保存会让人觉得「选了没反应」；反过来，
  选了却不存，下次启动又变回去更容易挨骂。
- **限制**：三张占位图现在都是同一张 Q 版（`pet-character.png` 的副本），
  所以三档在视觉上只差「画框大小」。真实差异要等用户覆盖同名文件。
- **限制**：方形立绘塞进 240×360 竖框时 `contain` 会留白；已加
  `object-position: 50% 100%` 让图贴底，但根治办法是**紧裁到 alpha 边界**。

## 2026-10-22 · Phase 3.6：思考深度真正接入请求（chat ↔ reasoner）

### 起点：被问到「这按钮不是摆设吧」
上一轮的实现里，下拉框确实只换立绘，请求永远 `deepseek-chat`。
所以「轻量 / 标准」对答案没有任何影响 —— 用户追问「能不能真的影响思考」，
答案是「现在不能」，然后被要求做出来。这条要写清楚，别把补救说成新功能。

### 关键事实：DeepSeek 没有 `reasoning_effort`
先确认参数表：Chat Completions 只有 model / messages / temperature / max_tokens / stream …
没有 OpenAI o 系列那种「思考档位」。所以「三档思考」只能靠三根杠杆组合：

| 杠杆 | 做法 |
| --- | --- |
| 模型 | 轻/标准 `deepseek-chat`，极致 `deepseek-reasoner`（真会先推理） |
| 预算 | 600 / 1600 / 16000 tokens（reasoner 的推理 token 也算在里面，所以给足） |
| 提示 | system 末尾追加「本次回答的详细程度」要求（三句话内 / 结论+要点 / 先完整推演） |

`temperature` 只在前两档出现：**reasoner 不接受采样参数，带上去直接 400**，
所以拼请求时按档位判断「有没有这个字段」，而不是发出去再兜错。

### 一、请求层
- 新增 `buildPayload(text, depth)`：唯一生成请求体的地方，测试可以直接断言它。
- `requestDeepSeek` 在**发请求那一刻**把档位钉住（`depthAtSend`）：
  用户中途换档，不能让 reasoner 的结果被当成 chat 的结果展示。
- 超时按档位取：前两档 60s，极致 180s；报错文案里的秒数也跟着档位走
  （之前写死「60 秒」，极致档会把用户吓一跳）。
- 解析响应时多读一个 `reasoning_content`（只有 reasoner 有）。
  新增一个边界：**只有推理、没有正文**时给专门文案，不能当成功。

### 二、展示层
- `appendReasoning()` 用 `<details>` 折叠块，标题「思考过程 · N 字（点开看）」，
  内容一律 `textContent`（模型输出不是可信 HTML），默认收起。
- 发送时的状态提示按档位变：极致档是「正在深度推理…（极致档会多想一会儿）」。

### 三、两个只有截图才能发现的布局坑
1. **展开后「看不到推理」**：消息区是固定高度内部滚动的，details 展开只是把
   内容长到视口外。修法：`toggle` 时按**rect 差值**把这块滚到顶部 ——
   一开始用 `offsetTop`，结果多滚了一个标题的高度（`offsetTop` 相对 offsetParent，
   消息区不是定位元素）。这个差值是截图里「摘要行不见了」暴露出来的。
2. **最后一行被切一半**：`max-height: 132px` 配上 `line-height: 1.65`，
   正好在行中间断开。改成 `line-height: 18px` + `max-height: 124px`
   （124 − 16 padding = 108 = 6 行），切边问题消失。

### 四、验证
- 单测：**214 通过 / 0 失败**。新增「场景 E」24 条，覆盖三档请求体的
  model / max_tokens / temperature 存在性 / system 尾注、超时 60s 与 180s、
  思考过程渲染在回答之前、只有推理无正文的文案、在途请求不被换档影响。
- 真实窗口（stub fetch，不打真实网络）：抓到的三档请求体分别是
  `chat/600/0.6`、`chat/1600/0.35`、`reasoner/16000/无 temperature`；
  `.msg-think` 真的渲染、展开后消息区 scrollHeight 435 → 477；`problems: []`。
- 截图：极致档展开态可读（6 行推理 + 上下滚动），回答紧随其后。

### 五、诚实的限制
- 三档差异的**本质是「换了模型」**，不是「同一个模型想得更久」；
  文档与答辩口径都要这么说，否则就是错的。
- 极致档更贵更慢；推理 token 也计费。日常用轻量/标准更划算。
- 推理过程不进历史（回传会让 reasoner 400），多轮追问时它只看到自己上轮的结论。
- 没做流式：极致档的等待是「一次性变长」，没有逐字/逐句的推理直播。
  真要做推理直播得改 `stream: true`，那是另一件事。

## 2026-10-22 · Phase 3.7（三档立绘替换 + 变身动画）

### 完成事项
- [AI-GEN] 立绘替换：`pet-high.png` = `pet-character-cutout.png`（662×788，戴饭盆的 Q 版），
  `pet-max.png` = `front-view-cutout.png`（412×1116，九头身）；`pet-low.png` 保持原样。
- [AI-GEN] 变身动画（`renderer.js`）：`runMorph()` 两段式 —— 收起 170ms → 暗场换图/换框 →
  弹出 330ms；`.pet-core` 由 WAAPI 驱动，不碰 `<img>` 自己的呼吸/摇摆。
- [AI-GEN] 稳定性：`preloadSprite()` 预解码下一张图（避免换图闪空）；
  `settleAnimation()` 定时兜底 + `cancel()`（窗口被节流时也不至于卡在半透明）；
  `cancelMorph()` + `morphSeq` 让连点切换只保留最后一次。
- [AI-GEN] 降级：`prefers-reduced-motion` / 无 WAAPI / 启动恢复 → 直接换图。
- [AI-GEN] `style.css`：`.pet-core { transform-origin: 50% 100% }`（缩放钉住脚底）+
  `body.transforming .pet-core::before` 的 `morph-halo` 光晕扩散。
- [AI-GEN] 测试：`test-renderer.mjs` 新增场景 F（25 条），总数 214 → **239 通过 / 0 失败**。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 隐藏窗口里 WAAPI 卡在中间帧，e2e 读到 `opacity: 0`、`transforming` 摘不掉 | ✅ 自检脚本加 `webContents.setBackgroundThrottling(false)`；产品代码里另有定时兜底 |
| 连点切换时两个 `runMorph` 会互相覆盖 `src` | ✅ `cancelMorph()` + 序号校验，只有最后一次能走到换图 |
| 换图瞬间会先露出空画框 | ✅ 收起的同时并行 `decode()` 下一张，等它好了再换 |
| 先换画框会让旧立绘被拉变形 | ✅ 画框与 `src` 放在同一帧（暗场）执行 |
| 定时兜底与真动画的先后不确定 | ✅ 兜底先到就 `cancel()`，回归基准样式而不是停在半透明 |

### 下一步
- 人工验收：三档观感是否「越深越完整」；变身节奏是否偏慢/偏快；极致档立绘是否偏窄。
- Phase 4：会话持久化 / 多轮上下文裁剪。

## 2026-10-22 · Phase 3.8（变身动画放慢 + 旧图退场/新图淡入）

### 完成事项
- [AI-GEN] `MORPH_OUT_MS` 170 → **380**，`MORPH_IN_MS` 330 → **460**（总时长约 0.84s）。
- [AI-GEN] 旧图改为「上浮退场」：`translateY(0 → -8px)` + `scale 1 → 0.97` + 淡出，
  缓动用 `ease-in`（主动离开）；新图改为纯「淡入」：从下方 10px 归位，`ease-out`。
- [AI-GEN] 去掉弹出过冲（1.025），只保留很轻的 0.985 → 1 缩放，避免又变回「弹跳」。
- [AI-GEN] 修换图时序：换 `src` 时旧动画的 `fill: forwards`(opacity 0) 仍然压着，
  新图动画建好后才 `cancel()` 旧动画，杜绝「cancel 先恢复不透明 → 闪一帧旧图」。
- [AI-GEN] 光晕 `morph-halo` 620ms → 900ms，盖住整段动作。
- [AI-GEN] 测试：场景 F 断言同步更新（380/460/合计 840/上浮终点/淡入中间帧），
  总数 239 → **242 通过 / 0 失败**；e2e 等待时间放宽到 1.5s。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| `out.cancel()` 放在换 `src` 之前，旧图会闪一帧不透明 | ✅ 换图 → 建新动画 → 再 cancel |
| 截图逐帧看不清真实曲线（capturePage 有明显延迟） | ✅ 改用页面内每 50ms 采样 computed opacity |
| 旧截图目录里混着上一轮的帧，拼图顺序错乱 | ✅ 新截图用 `morph2-` 前缀并按毫秒排序 |

### 实测时间线（毫秒 / opacity）
`1→1.00 104→0.90 206→0.61 308→0.21 359→0.05 410→0.25(新图) 512→0.84 665→0.99 716→1.00 868→摘除 transforming`

### 下一步
- 人工确认 0.84s 的节奏（想更慢可到 1.0–1.1s，改两个常量即可）；
- Phase 4：会话持久化 / 多轮上下文裁剪。

## 2026-10-22 · Phase 3.9（System Prompt 换成鲸鱼娘正式版）

### 完成事项
- [AI-GEN] `SYSTEM_PROMPT` 整体替换为用户提供的正式人设，逐字（751 字 / 21 行），
  保留【核心性格】【对话风格】【场景反应示例】的分段与空行。
- [AI-GEN] 注释同步：标明「逐字使用、不要改写、模板字符串换行即原样换行」。
- [AI-GEN] 测试新增 5 条人设哨兵（签名句、核心段落、示例段、旧占位不得残留、长度下限），
  总数 242 → **247 通过 / 0 失败**。
- [AI-GEN] 深度档尾注（`【本次回答的详细程度】`）保持不变 —— 它属于 3.6 的请求参数层。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 人设要求「不超过两三句话」，与极致档「给步骤/推演」冲突 | ⚠️ 保留两层：人设管语气、尾注管信息量；若观感不好再收敛尾注 |
| 旧测试只断言 system 非空，改坏了也不会红 | ✅ 换成签名句 + 长度双重断言 |

### 下一步
- 人工试聊 3–5 轮：检查是否「嫌弃但不抛弃」、是否真的控制在 2–3 句、被叫「大肥鱼」是否炸毛。
- 若极致档回答被压得太短，再决定是否把人设的「两三句话」限定为闲聊场景。

## 2026-10-22 · Phase 3.10（修输入法候选词被遮）

### 完成事项
- [AI-GEN] 定位根因：窗口 `'screen-saver'` 层级盖住了输入法候选词面板（系统窗口，非 DOM）。
- [AI-GEN] `main.js`：新增 `setImeFriendly()` + IPC `pet:set-ime-friendly`，
  打字时 `setAlwaysOnTop(false)`，结束恢复 `screen-saver`；`win.on('blur')` 兜底恢复；
  BrowserWindow 显式补 `focusable: true`。
- [AI-GEN] `preload.js`：白名单新增 `setImeFriendly(on)`（6 → 7 个方法）。
- [AI-GEN] `renderer.js`：两个输入框 focus/blur 驱动该开关；切换输入框延后判断；
  收气泡、窗口 blur 无条件关闭。
- [AI-GEN] `style.css`：`.bubble-inner` 底部 padding 12 → 16，显式 `overflow: visible`。
- [AI-GEN] 测试：单测 247 → **255 通过 / 0 失败**；e2e 新增 `ime` 探针
  （focused → `alwaysOnTop:false`，blurred → `true`），`problems: []`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 一开始想用 `focusin` 委托，但 mock 不冒泡，且 `focus` 本身不冒泡 | ✅ 直接绑到两个输入框 |
| 降层级后桌宠会被别的窗口压住 | ✅ 只在打字期间；失焦/收气泡立刻恢复 |

### 下一步
- 用真机拼音输入法验收一次（自动化无法绘制系统候选词面板）。

## 2026-10-22 · Phase 3.11（气泡标题改名）

### 完成事项
- [AI-GEN] `index.html` 标题默认文本 `DeepSeek` → `吃白饭的大肥鱼`。
- [AI-GEN] `renderer.js` 里 `setPanel()` 的复位值同步改掉（否则从设置页返回会变回旧名）。
- [AI-GEN] 样式零改动：仍是 `.bubble-title`（12px / 600 / 品牌蓝 / 0.02em）。
- [AI-GEN] 测试断言同步；单测 **255 通过 / 0 失败**，e2e 标题读回新文案、`problems: []`。
- [AI-GEN] 截图验收 `outputs/phase3.11-title.png`：标题宽 86px，不挤压齿轮。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 只改 HTML 时，进出设置页会变回 `DeepSeek` | ✅ 两处一起改 |

## 2026-10-22 · Phase 3.12（本地记忆 + 好感度 + 桌面控制）

### 完成事项
- [AI-GEN] **记忆**：`chat_history` 存 `{role, content}`；本地最多 40 条（20 轮），
  注入只取最近 10 条（5 轮）；`buildPayload()` 用它拼 `messages`，重启后仍在。
- [AI-GEN] **好感度**：`favor` 初始 50、范围 0–100，每成功聊一轮 +1；
  以「系统隐藏设定」整段拼进 system（在人设之后、深度尾注之前）。
  失败 / 超时 / 没 key 都不加；请求体用的是**涨之前**的值。
- [AI-GEN] **清空记忆**：设置页新增「清空聊天记忆」，只清 `chat_history`，
  好感度保留；同时清空气泡日志并追加一条 notice，避免「记录清了、屏幕还挂着」。
- [AI-GEN] **设置页信息行**：`记忆 N 条 · 好感度 M/100`，每轮成功与清空后即时刷新。
- [AI-GEN] **边缘吸附**：拖拽松手时距屏幕边 < 30px 就贴边（260ms 过渡）；
  只对拖拽生效，单击不吸附；`prefers-reduced-motion` 下直接贴边。
- [AI-GEN] **系统托盘**：`assets/icon.png`（由立绘缩放 64×64，托盘显示 18×18），
  右键「显示/隐藏桌宠」「退出程序」；隐藏前先关 IME 友好模式，
  再显示时恢复置顶 + 全工作区可见 + 鼠标穿透。
- [AI-GEN] 测试：单测 **291 通过 / 0 失败**（场景 I：IME；场景 J：记忆/好感度/吸附）；
  e2e 新增 `memory` 探针，实测 `msgCounts [2,4,6]`、`favorInjected [50,51,52]`、
  落盘 `favor=53`、清空后 `history=0` 但 `favor=53`、`snapToZero=true`，`problems: []`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| e2e 里先点「清空」再测推理折叠块，导致断言拿到空日志 | ✅ 调换顺序：先测渲染，再点清空 |
| 测试脚本把 `favor`/`chat_history` 写进真实用户目录 | ✅ 收尾统一 `removeItem`，复查四项存储均为 `null` |
| 托盘图标只给 64px 源图，Retina 下略糊 | ⚠️ 可接受；要更清晰直接换 128/256px 源图，代码会缩到 18 |

### 下一步
- 人工验收：真机拼音输入法、托盘显示/隐藏、拖到屏幕边松手、聊两轮后重启看记忆是否还在。
- 若觉得「每轮 +1」太慢，改 `FAVOR_PER_CHAT` 一处即可。

## 2026-10-22 · Phase 3.12 补丁（缩小标准 / 极致立绘）

### 完成事项
- [AI-GEN] `DEPTHS.high` 210×280 → **190×250**；`DEPTHS.max` 240×360 → **210×315**。
  轻量档 192×192 不动。画框缩小后立绘按 `contain` 等比缩，命中框、投影、
  气泡尾巴偏移（`--tail-x` 107px → 92px）全部跟着算，不需要额外改 CSS。
- [AI-GEN] 同步设置页下拉框文案、`--pet-w/--pet-h` 注释、`#pet` 过渡注释。
- [AI-GEN] 单测期望值跟随更新（画框 / CSS 变量 / 尾巴偏移 / 命中点），
  **291 通过 / 0 失败**；e2e 实测 `rect 210×315`、`rendered 231×347`（scale 1.1 后）、
  `hitTest.bottomInside/rightInside` 均为 true，`problems: []`。
- [AI-GEN] 三档对比图：`outputs/phase3.12-sprite-sizes.png`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 旧单测在「画框底部 y+340」处断言命中，缩小后该点已落到框外 | ✅ 改成 `y+296`（新框内、旧方框外） |
| 尾巴偏移写死 107px 的断言 | ✅ 公式不变，期望值改 92px |

### 下一步
- 人工看一眼实际桌面上三档大小是否顺眼；还想更小/更大只改 `DEPTHS` 两个数字。

## 2026-10-22 · Phase 3.13（好感度养成化）

### 完成事项
- [AI-GEN] **数值隐藏**：`updateMemoryStatus()` 只写 `记忆 N 条`；index.html 首帧文案、
  清空按钮 title、清空后的 notice 全部去掉「好感度」字样；无进度条、无数字。
- [AI-GEN] **讨好暴击**：`FAVOR_BOOST_WORDS`（白米饭 / 红烧肉 / 大肥鱼真棒 / 辛苦了 / 投喂）
  命中 +10，多个词命中仍只 +10；`includes` 匹配，不做分词。
- [AI-GEN] **自然衰减**：未命中 -1；`settleFavorForMessage()` 在 `onSend()` 里、
  发请求之前结算并 `writeFavor()`，本次请求的 system 立刻用新值。
- [AI-GEN] **边界**：沿用 `clampFavor()`，0–100 双向夹紧。
- [AI-GEN] **四档联动**：`favorTier()` → 极度烦躁(<30) / 日常嫌弃(30–59) /
  日常傲娇(60–84) / 傲娇巅峰(≥85)；`favorSystemBlock()` 注入数值 + 档位 + 语气要求，
  并明确「不要在回复里提到好感度、数值、档位」。
- [AI-GEN] 删掉旧的「每成功一轮 +1」（`FAVOR_PER_CHAT` 已移除）。
- [AI-GEN] 测试：新增场景 K（讨好/叠加/上下限/四档边界/无 key 不结算/界面不泄漏），
  单测 **315 通过 / 0 失败**；e2e 实测 `favorInjected [49,48,47]`、`favorStored 47`、
  `statusText 记忆 6 条`、清空后 `记忆 0 条` 且 favor 不变，`problems: []`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 旧断言认为默认 50 是「傲娇」 | ✅ 按需求 30–59 是「日常嫌弃」，默认 50 就该是嫌弃 |
| 旧 e2e 用 `【系统隐藏设定】` 精确匹配 | ✅ 文案加了「· 只在后台生效」，断言改为前缀匹配 |
| 清空按钮 title / notice 还在提「好感度」 | ✅ 一并删掉，避免从 UI 泄漏系统存在 |

### 下一步
- 人工连发 4 次讨好词 + 6 句普通对话，确认四档语气的落差够明显。
- 若「傲娇巅峰」太难到，可把 `FAVOR_BOOST_DELTA` 调到 15；不建议改分档边界。

## 2026-10-23 · Phase 3.14（右键查余额）

### 完成事项
- [AI-GEN] `#bubble` 新增第三个视图 `#view-wallet`（`#wallet-text` + 一行提示），
  和聊天/设置视图用 `hidden` 互斥；`setPanel()` 支持 `'wallet'`。
- [AI-GEN] `#pet` 绑定 `contextmenu`：`preventDefault()` + `stopPropagation()`，
  立刻打开气泡并显示「（翻找钱包中...）」，再 `GET https://api.deepseek.com/user/balance`。
- [AI-GEN] 三分支文案：成功 `¥110.00`（读 `balance_infos[0]`，兼容顶层字段）/
  没 key `连钥匙都没给我…`（不发请求）/ 网络或 HTTP 错误 `网络出问题了…`。
- [AI-GEN] 无自动关闭定时器：加载态停留 6 秒仍不消失；只有 10 秒请求超时会把加载态换成报错。
- [AI-GEN] 左键语义：钱包开着时点球 → 切回聊天并聚焦输入框；关气泡时 `resetWalletView()` 退回聊天。
- [AI-GEN] 连点右键用 `state.balanceSeq` 丢弃过期结果；查询不写记忆、不动好感度。
- [AI-GEN] 测试：新增场景 L（preventDefault / 加载态 >5s / 成功 / 无 key / 401 / 网络异常 /
  连点竞态 / 左键切回 / 关气泡复位 / 币种格式化 / 静态结构），单测 **362 通过 / 0 失败**；
  e2e 实测 `defaultPrevented true`、`loadingText（翻找钱包中...）`、
  `resultText …¥110.00…`、`call GET + Bearer`、左键后 `inputFocused true`、
  无 key `newCalls 0`，`problems: []`。
- [AI-GEN] 截图：`outputs/phase3.14-wallet.png`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 全局已有 `window.contextmenu` 拦截，担心右键收不到 | ✅ 拦截只 `preventDefault` 不 `stopPropagation`，`#pet` 的监听照常先触发 |
| 聊天框聚焦时右键，输入法会挂在钱包视图上 | ✅ `focusPanel()` 在 wallet 分支里 blur 输入框并退出输入法友好模式 |
| 气泡在隐藏状态下 `measureBubble()` 会量到 0 | ✅ `closeBubble()` 用不测量的 `resetWalletView()` 复位视图 |
| 连点右键时旧请求可能盖掉新文案 | ✅ `balanceSeq` + `state.panel` 双重校验，过期结果直接丢弃 |

### 下一步
- 用真实 key 点一次右键，确认 `¥` 金额与官网余额一致；余额为 0 时也应显示 `¥0.00`。
- 若想让加载态更久/更短，只改 `BALANCE_TIMEOUT_MS`（默认 10 秒）。

## 2026-10-23 · Phase 3.15（拖拽惯性 + 撞墙 Q 弹）

### 完成事项
- [AI-GEN] 拖拽时按 `performance.now()` 采样最后几次 mousemove（`FLING_SAMPLE_KEEP = 6`），
  松手用「最后两帧坐标差 / 时间差」算速度，单位 px/ms。
- [AI-GEN] 三个兜底：`dt < 4ms` 往前并帧（防高刷屏除零炸出天文数字）、
  最后一个采样距松手 `> 120ms` 直接判 0（手停住了）、
  矢量限速 `FLING_MAX_SPEED = 3.0`（只缩短、不改方向）。
- [AI-GEN] 惯性主循环 `stepFling()`：rAF 驱动，按真实 dt 做 `0.915^(dt/16.667)` 指数衰减，
  所以 60Hz / 120Hz 屏幕的滑行距离一致；`dt` 上限 48ms，切后台回来不会瞬移。
- [AI-GEN] 撞墙：位置夹紧 + 法向速度 `*= -0.55`；撞击强度在反向之前取（否则永远是 0.55 倍）；
  低于 `FLING_STOP_SPEED = 0.04` 直接归零，避免贴边抖动。
- [AI-GEN] Q 弹：撞左/右墙播 `impact-x`（`scale(0.88, 1.12)`，横向压扁），
  撞顶/底边播 `impact-y`（`scale(1.1, 0.9)`，需求指定值）；460ms 回弹含过冲，
  冷却 80ms 防撞角连播，`triggerImpact()` 先摘类 + 强制重排保证能重播。
- [AI-GEN] 动画挂在 `.pet-core` 而不是 `#pet`：`#pet` 的 transform 被 rAF 的 `translate3d` 独占，
  写 scale 会把位移覆盖掉。CSS 用同名 `animation` 覆盖 `idle-breathe`，互不干扰。
- [AI-GEN] 与原吸附的优先级：先 `startFling()`，返回 false（太慢 / 减少动态效果）才 `snapToNearestEdge()`；
  滑行自然停止后 `endFling(true)` 再走一次吸附。按下宠物 / 窗口失焦 / 中断都会 `stopFling()` 立即停住。
- [AI-GEN] 滑行每帧 `refreshIgnore()`：宠物从鼠标底下飞过时能被一把抓住；
  `setIgnoreMouse` 内部去重，不会每帧发 IPC。
- [AI-GEN] `prefers-reduced-motion: reduce` 时完全不甩、不挤压，CSS 再兜一层 `animation: none`。
- [AI-GEN] 测试：新增场景 M（12 组断言），单测 **402 通过 / 0 失败**；
  真机探针 `.deepworks/tmp/e2e-fling.js`：松手后 `flinging true`、撞右墙夹在 `1320`、
  `impactX true`、反弹后 `settled.x 1038`、1.2 秒后自动停下且类名摘除、`problems: []`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| `#pet` 的 transform 已被 rAF 的 `translate3d` 独占，再写 scale 会丢位移 | ✅ 挤压动画改挂 `.pet-core`，用更高特异性的 `animation` 覆盖 `idle-breathe` |
| 高刷屏上两个 mousemove 可能同一帧到达，`dt≈0` 会让速度爆表 | ✅ `dt < 4ms` 时向前并帧，仍不够就放弃（速度 0） |
| 拖到位停一下再松手，采样还停在旧位置，宠儿会莫名飞出去 | ✅ 最后采样超过 120ms 直接判速度 0 |
| 惯性滑行与 CSS 吸附过渡同时存在会互相抢 transform | ✅ 两条路径互斥：`startFling()` 成功即移除 `.snapping`，失败才吸附 |
| 撞角时 x/y 两轴同时命中会连播两次挤压 | ✅ 80ms 冷却 + `hitX` 优先 |
| Node 单测环境没有 `performance` / `requestAnimationFrame` | ✅ 全部做 typeof 守卫，并给 harness 加可选可控时钟（`clock: true`） |

### 下一步
- `npm start` 亲手甩几次：确认甩出方向跟手、撞墙 Q 弹不糊、贴边吸附没有变迟钝。
- 想更「黏」一点就调大 `FLING_FRICTION`（0.915 → 0.93），想更「飘」就调小。
- 若觉得反弹太远，调 `FLING_BOUNCE`（0.55 → 0.45）。

## 2026-10-23 · Phase 3.16（四张基础表情 + 状态机）

### 完成事项
- [AI-GEN] 抠图：`idle.jpg` / `sad.jpg` / `sleep.jpg` 三张白底 JPG 边缘 flood fill 去背
  （`NEUTRAL_MIN=232`、`SAT_MAX=16`、0.7px 高斯羽化），保留抱枕、Z 字气泡、水珠、聊天泡，
  右下角水印矩形整块清成透明；`pot` 由 `pet-high.png`（头顶铁盆的全身图）统一处理。
  四张全部 384×384、内容长边 360、底对齐，切换时不忽大忽小。
- [AI-GEN] 职责拆分：`PET_FACES` 决定「显示哪张」，`DEPTHS` 只决定画框尺寸 + 模型参数。
  `applyDepth()` 的 morph / 直切两条分支都改成重贴当前表情，档位不再抢 `src`。
- [AI-GEN] `setPetImage(src, { animate, instant })`：同图判重 → 自增 `imageSeq` → 预解码 →
  解码完成才写 `src`；过期结果直接丢弃，解决连点换表情时的「慢图盖快图」和首帧露白。
- [AI-GEN] `updateBaseState()` 是唯一的表情决策点：`airborne`（甩飞中）→ pot；
  `sleeping` → sleep；否则 favor `<20` → sad、`<40` → idle、`≥40` → pot。
  好感度结算、每轮对话结束、入睡、醒来、起滑、落地都会调它，优先级不会散落在各处。
- [AI-GEN] 睡眠：`SLEEP_AFTER_MS = 60s`，每秒巡检一次；`press.active` / `dragging` /
  `fling.active` / `airborne` / `sending` 都不算「闲着」，不会睡。
  巡检抽成 `checkSleepDeadline()`，因为单测沙箱里没有 `setInterval`，需要能手动触发。
- [AI-GEN] 唤醒：`onMouseDown` 里就 `wakeUp()`（不等松手，否则睡姿会多留几十毫秒）；
  松手若是「单击」→ `showWakeLine()` 打开气泡并说「啧，干嘛吵醒我？」，
  5 秒冷却；`wakeLineAt === 0` 表示还没说过 —— 不能用 `nowMs()` 直接相减，
  否则页面刚开 3 秒时第一句会被误判成冷却中。
- [AI-GEN] 甩飞：`startFling()` 成功即 `airborne = true` 强制 pot（`instant`，空中不能等解码），
  `endFling()` 落地再 `updateBaseState()` 恢复；中途抓住同样走 `endFling(false)`。
- [AI-GEN] 顺带修了一个真实场景的坑：`onMouseDown` 现在会用事件坐标刷新 `state.pointer`。
  原先只靠 `mousemove` 维护，触控板轻点 / 脚本直按可能让松手时误判「不在宠物上」，
  于是唤醒不出台词。
- [AI-GEN] CSS：换表情 180ms `face-in`（只动 opacity，绝不碰 transform / filter，
  免得和 thinking 摇头、立绘 scale(1.1)、悬停高亮打架）；睡眠挂 `.pet-core` 的
  `sleep-breathe`（4.8s、2px），`prefers-reduced-motion` 下两者都 `animation: none`。
- [AI-GEN] 测试：单测 **440 通过 / 0 失败**（新增场景 N：三段好感度阈值、同图判重、
  60s 入睡、睡眠优先级、戳醒 + 台词 + 冷却、甩飞 pot / 落地恢复、忙碌时不睡）；
  真机探针 `.deepworks/tmp/e2e-faces.js`：四张图 `naturalSize 384×384`、`complete true`、
  同一渲染尺寸 `192×192`、`sleep-breathe` 生效、戳醒后台词入气泡，`problems: []`，
  截图存在 `.deepworks/tmp/faces/`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 档位立绘和表情都想写同一个 `<img>.src` | ✅ 拆权：档位只管画框，表情只管图片 |
| 直接改 `src` 会有解码空帧，连点还会「慢图盖快图」 | ✅ `setPetImage` 预解码 + `imageSeq` 自增校验 |
| 睡姿动画和 `thinking` / `impact` 抢 `.pet-sprite` 的 transform | ✅ 睡眠动画挂 `.pet-core`，换表情只动 opacity |
| 第一句「干嘛吵醒我」被 5 秒冷却吃掉 | ✅ 用 `wakeLineAt === 0` 表示「从没说过」，不再拿 `nowMs()` 硬减 |
| 没有先 `mousemove` 的点击，松手时 `state.pointer` 是旧值 | ✅ `onMouseDown` 用事件坐标刷新 `state.pointer` |
| `pet-high.png` 的盆太宽，按长边缩放后角色显小 | ✅ 四张统一 384 画布 + 内容长边 360，底对齐；视觉差异来自「盆盖住头」，不是尺寸 |

### 下一步
- `npm start` 亲手走一遍：60 秒入睡 → 戳醒 → 连发消息把好感压到 19 → 甩飞。
- 若觉得睡得太快 / 太慢，只改 `SLEEP_AFTER_MS`；阈值改 `FAVOR_SAD_BELOW` / `FAVOR_IDLE_BELOW`。
- 想恢复「三档立绘」，把 `applyDepth()` 里的 `spriteSrcForFace(state.face)` 换回 `DEPTHS[next].src` 即可。

### 修正（同日）：表情包只作用于「标准」档
- [AI-GEN] 需求澄清：只有标准档（`high`）换四张表情；轻量（`low`）和极致（`max`）
  必须保持改动前的样子 —— 仍是 `pet-low.png` / `pet-max.png`，不参与睡眠、好感度、
  甩飞的表情切换。
- [AI-GEN] 新增 `FACE_PACK_DEPTH = 'high'`、`usesFacePack(depth)`、`spriteSrcForDepth(depth)`、
  `currentSpriteSrc(face, depth)`：把所有「该显示哪张图」收敛成一个函数。
  标准档走表情，其余档位走 `DEPTHS[].src`，两套规则不会同时生效。
- [AI-GEN] `applyFace()` 只在标准档挂 `sleeping` 类、只在标准档做换图淡入；
  非标准档仍会更新 `state.face`（切回标准档时立刻对得上），但视觉不变。
- [AI-GEN] `checkSleepDeadline()` 在非标准档直接返回：轻量 / 极致没有自动睡眠，
  也不会出现「干嘛吵醒我」的台词。
- [AI-GEN] `applyDepth()` 的 morph / 直切两条分支、以及 `runMorph()` 暗场写图，
  统一改为 `currentSpriteSrc()`。轻量 / 极致换档行为和 Phase 3.15 完全一致。
- [AI-GEN] `index.html` 首帧 src 恢复 `assets/pet-low.png`（默认档是轻量），
  注释写清「标准档才用表情图」。
- [AI-GEN] 测试：451 通过 / 0 失败。新增场景「轻量 / 极致保持原样」：
  好感 0 不换图、不入睡、不挂 sleeping 类、甩飞不换 pot、切极致仍是 pet-max、
  切回标准立刻显示当前表情（favor 10 -> sad）。真机探针新增四项：
  `lowKeepsOwnArt` / `maxKeepsOwnArt` / `backToHighUsesFace` /
  `sameRenderSizeAcrossDepth`，全部 true，`problems: []`。
- ⚠️ 默认档仍是 `low`（轻量）。想看到四张表情，需要在设置里把「思考深度」切到「标准」。

## 2026-10-23 · Phase 3.17（极致档的九头身表情包）

### 完成事项
- [AI-GEN] 生成三张九头身差分（1024×1536，参考图 `pet-max.png`）：抱枕抱膝睡姿、
  死鱼眼 + 省略号气泡、含泪 + 汗滴。角色特征（蓝发 / 女仆装 / 鲸鱼尾 / 白色贴纸描边 /
  头顶光环）三张保持一致，动作幅度对齐标准档的 Q 版四表情。
- [AI-GEN] 后处理脚本 `.deepworks/tmp/maxpack.py`：从四边 flood fill 近中性白
  （`NEUTRAL_MIN=234`、`SAT_MAX=14`、0.8px 羽化），右下角 `DeepWorks AI` 水印整块清空，
  再用连通块面积过滤掉残留的孤立碎块（<160px）。
  先验证过抱枕 / 围裙 / 白丝袜这些「白底上的白」没有被 flood fill 吃掉。
- [AI-GEN] 尺度对齐（这是本阶段最容易翻车的地方）：
  以 `pet-max.png` 的脸宽 **76px** 为基准。站姿（哭泣 / 无语）按内容高度 1108 归一 ——
  它们和参考图是同一种构图，归一后角色大小与 `pet-max` 一致；
  坐姿（抱枕）如果也按高度归一，头部会比站姿大 1.6 倍（生成时模型把角色画「近」了），
  所以改成按脸宽对齐，再取 h88（比严格同头大 16%），坐姿填满画布下半屏又不至于突变。
- [AI-GEN] 画布保持竖长（aspect 0.37–0.46 < 画框的 0.667），所以在 `object-fit: contain`
  下始终是「高度受限」，与 `pet-max.png` 用同一条缩放规则 —— 不需要改 CSS。
- [AI-GEN] 代码：新增 `PET_MAX_FACES`（pot 直接复用 `pet-max.png`）+ `FACE_PACKS` 表；
  `spriteSrcForFace(face, depth)` 改成按档位取包（合法性仍以 `PET_FACES` 的键集合为准）；
  `usesFacePack(depth)` 改为查表；`FACE_PACK_DEPTH` 从 `'high'` 改为 `['high','max']`。
  其余状态机（60 秒入睡、好感度分档、甩飞铁盆、唤醒台词）一行没改，天然对 max 生效。
- [AI-GEN] 测试：单测 **465 通过 / 0 失败**（新增：极致档四种表情各自的图源、
  极致档 60 秒入睡、极致四张文件存在性检查 —— 漏文件在单测里不会报错，所以显式查盘）；
  真机探针 `e2e-faces.js` **19 项 checks 全 true**，新增
  `maxUsesOwnPack` / `maxIdleAt30` / `maxSadAt10` / `maxSleepAt61s` /
  `maxSpritesLoaded` / `maxSameRenderBox`，`problems: []`。
  截图 `.deepworks/tmp/faces/07-max.png` … `07d-max-sleep.png`。
  `e2e-electron.js`、`e2e-fling.js` 均无回归。
- [AI-GEN] 顺手清掉两条过期注释：`applyFace()` / `checkSleepDeadline()` 里原本写
  「轻量 / 极致都不参与表情」，现在极致已经进表，改成「没有表情包的档位（轻量）」。
  代码逻辑本来就靠 `usesFacePack()` 查表，行为没变，只是别把后来的人带沟里。
- [AI-GEN] 真机拼图复核（四态裁切并排）：三张站姿的头顶高度、脚底基线、头部宽度一致；
  睡姿头部宽度与站姿相差不到 5%，落在地面同一条基线上，切表情没有「忽大忽小」。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 生成图右下角带 `DeepWorks AI` 水印，且抠底时靠 flood fill 删不掉灰字 | ✅ 按坐标整块清空 alpha（0.70w × 0.90h 起），再删孤立碎块 |
| 白色抱枕 / 围裙 / 白丝袜和白色背景连在一起，flood fill 可能漏进去 | ✅ 只吃「与四边连通 + 近中性白」，枕头有描边挡着；抠完在深色底上逐块复核 |
| 睡姿是坐姿，按高度归一后头部比站姿大 1.6 倍，切表情会突然变大 | ✅ 改按脸宽对齐；再按 h88 给一点余量 |
| 站姿的两张脸宽检测不一致（无语比哭泣测得宽 17%） | ✅ 站姿改用「内容高度归一」（同构图），只有坐姿用脸宽 |
| 极致的差分尺寸各不相同（413×1120 / 449×1120 / 514×1108） | ✅ 都是竖长图，`contain` 下同样高度受限，渲染尺寸一致（探针 `maxSameRenderBox` 210×315） |

### 下一步
- 切到「极致」亲手走一遍：好感 30 → 死鱼眼、好感 19 → 含泪、闲置 60 秒 → 抱枕睡姿 → 戳醒。
- 觉得坐姿还是偏小就把 `maxpack.py` 的 `head_px` 从 88 调到 100 重新导出；
  想严格同头就用 76。
- 想给轻量档也加表情包：生成四张 256×256 后放进 `FACE_PACKS.low` 即可，其余逻辑不用动。

## 2026-10-23 · 素材：敲代码差分（标准 + 极致，备用，未接入）

### 完成事项
- [AI-GEN] 以 `pet-idle.png`（Q 版）和 `pet-max.png`（九头身）为参考各生成一张
  「努力敲代码」差分：抱着打开的笔记本、双手飞快敲键盘、屏幕蓝光打脸、
  专注微皱眉 + 汗滴、头边飘 `</>` 符号。1024×1024 / 1024×1536。
- [AI-GEN] 抠图：沿用 `NEUTRAL_MIN=234` 的边缘 flood fill + 水印块清空 + 孤立碎块剔除，
  四张图的白裙 / 围裙 / 白丝袜 / 枕头都没被吃掉，也没有漏出内部透明洞。
- [AI-GEN] 尺度对齐：
  - 标准档（`.deepworks/tmp/qpack.py`）：内容长边 360、底对齐 372、水平居中，
    落到 384×384 —— 顶边 12、底边 372 与 `pet-idle.png` 完全一致，宽度 286（原来是 308，
    抱电脑收拢了手臂）。
  - 极致档（`.deepworks/tmp/maxcode.py`）：内容高度 1108、画布 529×1120，
    脸部肤色块宽 **76px**，和 `pet-max.png` 一模一样，切表情不会换头。
- [AI-GEN] 极致档多两步返工：
  1. 第一版头身比画成了 8.5 头身（脸宽 66 → 归一后 48），比参考小 35%，
     重生成时把「头身比必须与参考一致、约 7.5 头身、不要拉长腿」写成硬约束；
  2. 参考图边缘是干净线稿，生成图却带一圈白色贴纸描边，
     于是加了 `strip_outline()`：只剥「与透明背景连通的白色」（阈值放到
     `min>=205 / sat<=28`，因为描边往里过渡到浅灰），白裙白袜被线稿包住所以不受影响。
  剥掉 16294 个像素后，深色底上的亮边消失，与 `pet-max` 系列一致。
- [AI-GEN] 交付在 `outputs/imagegen/code-cut/`：`pet-code.png`（384×384）、
  `pet-max-code.png`（529×1120）、`_preview-light.png` / `_preview-dark.png`。
  试错版本（头太小 / 头太大）移至 `.deepworks/tmp/code-variants/`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 极致档第一版头身比画成 8.5 头身，头部比参考小 35%（按高度归一时暴露） | ✅ 生成时写死「头身比与参考一致」，第二版脸宽 74 |
| 第二版头身比对了，但多出白色贴纸描边（参考图没有） | ✅ 追加 `strip_outline()`，剥连通白边 |
| 第三版去掉描边后头又画大了（脸宽 106，超参考 39%），缩回去会变矮 | ✅ 放弃该版，改用「比例正确的第二版 + 后期剥边」 |
| 剥边后仍有 1200 个浅灰边缘像素，深色底上留一圈亮边 | ✅ 放宽剥边阈值（232/14 → 205/28），残留降到 816（正常抗锯齿） |

### 下一步
- 想启用：把两张图拷进 `prompt-pet/src/assets/`，在 `PET_FACES` / `PET_MAX_FACES`
  里各加一个 `code` 键（图源已按同尺度导出，不需要改 `spriteSrcForFace`），
  再决定 `updateBaseState()` 里什么条件进这个表情（例如 `sending` 期间）。

## 2026-10-23 · Phase 3.18（番茄钟：专注 / 休息 + 头顶倒计时）

### 完成事项
- [AI-GEN] `src/main.js`：新增番茄钟状态机（`idle → focusing → resting → idle`）。
  计时用**绝对 `endsAt`**而不是累加 `setInterval` 次数 —— 窗口被隐藏、系统睡眠、
  主进程被挂起都会让 interval 漂，绝对时间每次 tick 自愈。
  专注期间挂 `powerSaveBlocker.start('prevent-app-suspension')`（休息 / 停止 / 退出释放），
  新增 `pomodoro:start|stop|state` 三个 IPC，全部走 `isTrustedSender` 校验。
  `ready-to-show` 补推一次快照，`will-quit` 调 `pomoDispose()` 防止 blocker 泄漏。
- [AI-GEN] `src/preload.js`：只暴露 `pomodoroStart/Stop/State` + `onPomodoroTick/Done`，
  phase 走白名单（只允许 `focusing|resting`），回调返回 unsubscribe，不把 IPC event 透给页面。
- [AI-GEN] `src/renderer.js`：
  - `state.pomodoro` 接入 `updateBaseState()`，优先级放在 `airborne` 之后、
    睡眠之前（专注 → `code`，休息 → `sleep`）；
  - `checkSleepDeadline()` 在计时期间直接 return，否则 60 秒睡眠巡检会把睡姿从番茄钟手里抢走；
  - `applyPomodoroSnapshot()` 只在 **phase 变化**时才重算表情 —— 每秒 tick 都走一遍
    `updateBaseState()` 属于白白读写 DOM；
  - 新增 `#pomo-chip` 渲染 / 定位：跟拖拽、甩飞、吸附联动；气泡在上方时让到脚下；
  - 归零用复用气泡的大号模式（`.bubble--big`），8 秒后自动复位；
  - 右键改为打开 `#pet-menu`（五项），原「右键查余额」抽成 `refreshBalance()`
    并降级为菜单项；菜单计入命中检测，Escape / 点外部 / 窗口失焦都会收起。
- [AI-GEN] `src/index.html` / `src/style.css`：胶囊用 `visibility` 而非 `display:none`
  （否则量不到 `offsetWidth` 没法摆位）；菜单 `z-index: 3` 盖在气泡之上；
  `prefers-reduced-motion` 下关掉弹出动画。
- [AI-GEN] 素材接入：两张「敲代码」差分拷进 `src/assets/`，注册 `code` 表情键。
- [AI-GEN] 最关键的一条约束：**轻量档不换图**。`usesFacePack('low') === false` +
  `setPetImage()` 的判重，让 `focusing` 期间 `<img src>` 一个字节都不改 ——
  只有 `pet.dataset.face` 变了。单测与真机探针都专门盯这一点。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 胶囊在气泡打开时让到脚下，却压在小腿上（截图一看就穿帮） | ✅ 立绘常态 `scale(1.1)`，实际绘制比画框上下各高约 5%；定位改为按 `box.h * 0.1 / 2` 的溢出量再退 |
| 气泡用 `display:none` 时 `offsetWidth` 为 0，胶囊永远摆到 (0,0) | ✅ 胶囊与菜单统一用 `visibility: hidden`，保留盒模型 |
| 右键改菜单后，Phase 3.14 的 6 条单测与 `e2e-electron.js` 的钱包段全红 | ✅ 断言改成「右键 → 菜单出现 → 点「查余额」→ 钱包」，并补菜单项数量 / 自动收起断言 |
| vm 单测里 mock 元素没有 `querySelector/contains`，菜单逻辑一开就抛错 | ✅ 三处加能力检测（`typeof ... === 'function'`），真机行为不变 |
| 归零大对话框 8 秒后要收回去，但用户可能正在打字 | ✅ `bigDialogTimer` 只改 `.bubble--big` 类，不关闭气泡、不抢焦点 |

### 测试
- 单测 `node .deepworks/tmp/test-renderer.mjs`：**520 通过 / 0 失败**。
  新增场景：标准档专注换 `pet-code.png`、休息换 `pet-sleep.png`、停止回 `pet-pot.png`、
  计时期间不入睡、胶囊文案与显隐、归零台词、`bubble--big`、轻量档三次「图完全不变」、
  极致档 `pet-max-code.png`、HTML / 主进程静态结构断言。
- 真机 `e2e-pomodoro.js`：**29 项 checks 全 true**，`problems: []`。
  `POMO_FOCUS_MS=3000 POMO_REST_MS=2000` 跑完一轮，截图在 `.deepworks/tmp/pomo/01…08`。
  额外验证：`pet-code.png` 解码后 `naturalWidth > 0`、倒计时真的在减少、
  胶囊与气泡**交集面积为 0**、胶囊整体落在绘制外框之外。
- `e2e-electron.js`（钱包改成走菜单后）`problems: []`；
  `e2e-fling.js` / `e2e-faces.js` 无回归。

### 下一步
- 人工验收重点：轻量档开专注，盯住角色**别动**；三档各开一次看表情；归零台词与字号。
- 如果觉得 25 分钟太长，`POMO_FOCUS_MS` 只用于自检，正式时长直接改
  `POMO_DEFAULT_FOCUS_MS`；要加「长休息（15 分钟）」就在 `pomoFinish()` 里数轮次。

## 2026-10-23 · Phase 3.19（极致档被击飞差分：铁盆 + 慌张）

### 完成事项
- [AI-GEN] 素材：以 `pet-max.png` 为参考做 image edit，生成「不锈钢盆倒扣在头上、
  双手扶盆沿、瞪眼张嘴脸红 + 一滴汗」的差分。两版候选：
  A 版挺直站立（双手像「举着盆」），B 版后仰单脚离地（更像被扔出去），选 B。
  后处理走既有 `maxpack.py auto`（白底 flood-fill + 去右下角水印 + 内容高度对齐 1108px），
  产出 `src/assets/pet-max-panic.png`（521×1108 RGBA，722 KB）。
- [AI-GEN] `src/renderer.js`：`PET_MAX_FACES.panic` + `FACE_PANIC`；
  `updateBaseState()` 的 airborne 分支从 `FACE_POT` 改为 `FACE_PANIC`。
  关键点：**不做档位分支**。`applyFace()` 用 `PET_FACES[face]` 查表，标准档没有 panic
  就自动回落 pot（Q 版 pot 本来就顶着铁盆），轻量档继续走「只记录、不换图」。
  为此给 `PET_FACES` 补了 `panic: './assets/pet-pot.png'`，让 `data-face` 能如实记为 `panic`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 第一版 A 构图「头大身短」，头身比接近 6.5，和 max 档的 7.5 头身不一致 | ✅ 重出 B 版，提示词里点名「head-to-body ratio IDENTICAL / about 7.5 heads」，并在提示词里禁掉白描边贴纸边 |
| 真机 `capturePage()` 截到的是过期帧（角色还是 Q 版），但 `readState()` 明明已是 max | ✅ 窗口 `hide()` 后 compositor 不重新合成；改成 `showInactive()`，截图前再等 220ms |
| e2e 里甩飞 200ms 就落地，`滑行途中仍是铁盆差分` 断言偶发失败 | ✅ 窗口默认在右下角，往右甩立刻撞墙；改成往左上甩（`startFling(-1.9, -0.35)`） |

### 测试
- 单测 `node .deepworks/tmp/test-renderer.mjs`：**538 通过 / 0 失败**。
  新增：极致档 `startFling` → `pet-max-panic.png` / face `panic`；
  落地回 `pet-max-idle.png`；睡眠中被甩仍显示铁盆；轻量档仍 `pet-low.png`；
  PNG 头部校验（1108 高、color type 6、<1MB）。
- 真机 `e2e-panic.js`：**17/17 checks**，`problems: []`。
  覆盖：解码成功（`naturalWidth=521`）、绘制高度不超过 315 画框、
  滑行中不回弹、标准档仍 `pet-pot.png`、轻量档 src 零变化。
  截图 `.deepworks/tmp/panic/01…04`。
- 回归：`e2e-pomodoro.js` / `e2e-electron.js` / `e2e-fling.js` / `e2e-faces.js` 未受影响
  （只新增了一个表情键与一条分支）。

### 下一步
- 人工验收：极致档甩一次，看离手瞬间是否换成铁盆慌张；落地是否立刻恢复。
- 如果嫌铁盆「太亮」或想换搪瓷盆（带蓝边 / 掉漆），重跑一次 image edit 即可，
  后处理与代码都不用动。

---

## Phase 3.20 · 设置面板重排（2026-10-23）

### 这次只动了 UI
功能逻辑一行没改：保存 key、清 key、切档、清记忆、Esc 返回都还是原路径。
改的是「五个控件平铺一列」的版面 —— 拆成两张卡片、文案各留一句、按钮各归其位。

### 改了哪些文件
- `src/index.html`：`#view-settings` 重写为
  `section.settings-card`（API 与模型）× 1 + `section.settings-card`（记忆管理）× 1
  + `.settings-actions`。所有 id 原样保留。
- `src/style.css`：文件末尾新增「Phase 3.20」区块（卡片 / 标题行 / 字段 /
  统一 36px 控件 / 文字链 / 危险按钮 / 底部主按钮）；
  删掉已无引用的 `.bubble-label` 与 `.bubble-ghost`；
  设置页的 `data-kind="ok"` 改回灰字。
- `src/renderer.js`：三处文案 + 一个小函数：
  - `defaultDepthText()`：`当前：轻量 · chat · 192×192` → `直答模式，不展示推理过程`；
  - `showApplied()`：`极致 · reasoner · 210×315 / 已生效并记住…` → `已记住 · 会展示推理过程`；
  - `refreshKeyStatus()`：`已经存好饭卡了（…），点「保存」可以换一张。`
    → `已保存：sk-12…6f1b（输入新 Key 可覆盖）`；
  - `maskKey()`：短 key 的兜底从 `'已保存'` 改成 `'sk-…'`，
    否则文案会变成「已保存：已保存」；
  - 顺手删掉不再被引用的 `shortModelName()`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 「清空聊天记忆」原来一点就清，没有二次确认 | ✅ 不加确认弹窗（会改动交互逻辑、也要改 e2e）；改用视觉防误触：红描边 + 5% 浅红底（不实心）、`align-self:flex-start` 与说明文字隔开、hover 才加深、active 缩 1.5% |
| 删掉左下角「清除」会连带删掉「清空 Key」这个功能 | ✅ 保留能力、降级形态：提示行右侧一条 `text-decoration-color: transparent` 的文字链，hover 才变红。真要彻底移除，删 HTML 里 `#key-clear` 那三行即可（`renderer.js` 有 `if (keyClear)` 判空） |
| `#memory-status` 后面要加「最近 5 轮会带给模型」，但单测断言 `textContent === '记忆 N 条'` | ✅ 说明做成静态 `<span>`，只有 `#memory-status` 由 JS 写，断言原样通过 |
| 旧截图脚本直接给 `capturePage()` 传 rect，截出来偏到屏幕下半截 | ✅ 改成整窗 capture 后按 `rect × 设备像素比` 裁剪，见 `.deepworks/tmp/shot-settings-v2.js` |

### 测试
- 单测：**538 通过 / 0 失败**（只改了 2 条断言的期望，都是本次删掉的重复文案）。
- 真机：`e2e-electron` `problems: []`；`e2e-pomodoro` 29/29；
  `e2e-faces` 全 true（低档 `faceSwap:false` 是设计如此）；
  `e2e-fling`、`e2e-panic`（17/17）全部 `problems: []`。
- 视觉：`.deepworks/tmp/work/settings-no-key.png`（470 → 454px 高，一屏放得下）、
  `settings-with-key.png`（`记忆 12 条 · 最近 5 轮会带给模型` 最长情况不换行、不挤压标题）。

### 下一步
- 人工验收排版；若想让「记忆 N 条」独占一行，把 `.settings-card-meta` 的
  `flex-direction` 改成 `column` 即可（一行 CSS）。

---

## Phase 3.21 · 剪贴板吐槽 + 语音播报（2026-10-23）

### 完成事项
- [AI-GEN] **剪贴板监听（主进程）**：`CLIP_POLL_MS = 3000` 轮询，
  `classifyClipboard()` 只分 `error` / `code` 两类，`> 20000` 字直接忽略，
  `clipFingerprint = kind|length|前 120 字` 配 `CLIP_SEEN_LIMIT = 30` 去重。
  IPC 只走两条：`clipboard:set-watch`（渲染 → 主，开关）+
  `clipboard:hint`（主 → 渲染，`{kind, text: 前 2000 字, at}`）。
  **不把整段剪贴板送进渲染进程**，也不落盘 —— 隐私边界只到「长度 + 前 120 字指纹」。
- [AI-GEN] **被动气泡**：`showRoast()` 走 `openBubblePassive()`，不聚焦输入框、
  不改 `state.panel`；`ROAST_VISIBLE_MS = 8000` 自动收起；
  `appendMessage('roast', line)` 只加 `.msg--roast`，不加复制按钮、不走 Markdown。
- [AI-GEN] **TTS**：`speakText()` → `stripMarkdownForSpeech()` →
  `clipForSpeech(plain, 200)`；`rate 1.12` / `pitch 1.28`；`zh-CN` 声音优先
  （macOS 实测 180 个 voice，命中「婷婷」）。无引擎返回 `false` + 状态行警告。
- [AI-GEN] **设置页第三张卡片「声音与提醒」**：`pet_speech` 默认 `off`、
  `pet_clip_roast` 默认 `on`，两个下拉即时生效并持久化。
- [AI-GEN] **设置页几何修正**：`fitSettingsHeight()` 里扣掉气泡外壳
  `chrome = bubbleH - viewH`（量不到兜底 72），真机 `maxHeight 517px`、
  气泡 `y=2 h=579`、角色 `y=595`、重叠 0。
- [AI-GEN] **设置页结构**：三卡片包进 `.settings-scroll`（可滚），
  `.settings-actions` 移出滚动区固定在底部；`#view-settings` 自身 `overflow:hidden`。
- [AI-GEN] **紧凑化**：卡片 gap 12→11、padding `11px 12px 11px`→`11px 12px 10px`、
  控件 32→31px、actions padding 6→5px —— 把 867px 窗口下最后 12px 溢出清零
  （`clientH 466 / scrollH 466`）。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| **Electron 45 起主进程 `clipboard` 变成 Promise 接口**，`readText()` 返回 Promise、`availableFormats` 不存在；旧代码 `typeof text === 'string'` 判假 → `classifyClipboard` 永远是 `null`，e2e 一条 hint 都收不到 | ✅ 加 `readClipboardText()` / `writeClipboardText()` 兼容层（`typeof v.then === 'function'` 再 `await`）；`clipPollOnce` 改 async，用 `clipWatch.busy` 防 3s 定时器叠跑；`pet:copy-text` 改 async 并回读写回 `selfWritten` |
| 启动瞬间剪贴板里已有的旧内容会被当成「刚复制」立刻吐槽 | ✅ `clipWatch.seeded`：启动先异步读一次播种 `lastText`，播种完成前轮询直接 return |
| 设置页气泡盖住角色（气泡总高 614 > 可用 581） | ✅ `fitSettingsHeight()` 扣掉 `chrome`（标题栏 + padding），见上；真机复测 `petOverlap = 0` |
| 气泡封顶后三张卡片在 867px 窗口里仍溢出 12px，「剪贴板吐槽」那行被切一半 | ✅ 结构上把 actions 移出滚动区（按钮不再滚走）+ 紧凑化 11px；最终 `clientH === scrollH`，不需要滚动 |
| 真机 `capturePage()` 同一进程连拍多张会出现「幽灵方块」（旧帧残留合成） | ✅ 截图脚本独立启动、`showInactive()` 后等 500~700ms 只拍一次；按 `rect × (图像宽/innerWidth)` 裁 |
| e2e 沿用真实 userData，`pet_speech` / `pet_clip_roast` 被上一轮测试改过的值残留 | ✅ e2e 开头 `removeItem` 三个键 + `webContents.reload()`，再断言默认值 |
| 单测 harness 里 `offsetHeight` 为 0 让 `chrome` 算成 `NaN` | ✅ 兜底 72，并在单测里补了「量不到布局」的用例 |
| 单测新增段落用了已存在的同名 `const`（`hv` / `hn`）导致整个文件语法错误 | ✅ 改名 `hz21` / `hnoeng`；单测是单文件脚本，重复 `const` 直接 SyntaxError，不报行号以外的线索 |

### 测试
- 单测 `node .deepworks/tmp/test-renderer.mjs`：**582 通过 / 0 失败**。
  新增「场景 K：Phase 3.21」：两开关默认值 / 启动时通知主进程 / hint → `.msg--roast`
  气泡 / 不抢焦点（`focusCalls` 不变）/ 台词取自 `ROAST_LINES` / 无复制按钮 /
  指纹去重 / `fireTimers()` 8s 自动收起 / 设置页时静默 / 高度封顶 /
  关掉后 `setClipboardWatch(false)` 且忽略 hint / TTS 参数（`rate` `pitch` `voice`
  `lang` `text`）/ `stripMarkdownForSpeech` + `clipForSpeech` 纯函数 /
  无引擎机器 `speakText === false` + 状态行警告。
- 真机 `e2e-roast.js`：**37/37 checks**，`problems: []`。
  覆盖：默认开关值、复制报错 4.2s 内被动弹气泡且 `focusCalls` 不变、
  `ROAST_LINES` 命中、同内容不重复、600+ 字代码换 `code` 台词、关掉后停轮询、
  TTS 参数与中文声音、设置页几何（三卡片 / `settingsOuterOverflow === 'hidden'` /
  `scrollerRect` 与 `actionsRect` 不重叠 / 可滚动）。
  截图 `.deepworks/tmp/roast/01…06`。
- 回归（串行跑，单实例锁）：`e2e-electron` `problems: []`、
  `e2e-pomodoro` 29/29、`e2e-faces` 全 true、`e2e-fling` `problems: []`、
  `e2e-panic` 17/17。

### 下一步
- 人工验收两件事：复制报错时她「自己冒出来」的时机是否自然（3s 轮询 + 台词）；
  语音音色是否够「傲娇小女孩」（嫌太尖就把 `SPEECH_PITCH` 从 1.28 降到 1.15）。
- 想扩台词库只改 `ROAST_LINES`；想加「复制链接」类别，在 `classifyClipboard` 里
  加一条 `kind` + 渲染端 `ROAST_LINES` 补一组即可，其余管道不用动。

## Phase 3.22 · 猜拳小游戏（2026-10-23）

### 完成事项
- [AI-GEN] **牌桌视图**（`#view-game`）：比分行 + `✕` + 判定行（`role=status aria-live=polite`）
  + 台词行 + 三张手牌 + 收尾两按钮。复用气泡外壳，右键菜单 / 穿透 / 拖拽零改动。
- [AI-GEN] **判定与台词**：`GAME_BEATS` 查表 + `GAME_LINES`（三条需求原文，一字不改）；
  表情 `GAME_FACE = { win: sad, lose: pot, draw: idle }`。
- [AI-GEN] **好感联动**：胜 +3 / 负 −1 / 平 0，走既有 `writeFavor()`，夹 0..100。
- [AI-GEN] **牌局锁菜单**：`lockMenuForGame()` 置灰五项 + 顶部提示，
  只留「停止计时」；`handlePetMenuAction()` 里第二道闸防代码误触。
- [AI-GEN] **不抢面板**：`showBigDialog()` 牌局中只写聊天记录；
  `checkSleepDeadline()` 牌局中不入睡；`updateBaseState()` 游戏分支优先于番茄钟 / 好感度。
- [AI-GEN] **等高约束**：`.game-hands` / `.game-actions` 同 `min-height: 62px`、
  `.game-line` 38px（两行），真机两态 `bubbleRect.h` 完全相等。
- [AI-GEN] **三路退出**：ESC / ✕ / 【不玩了】→ `endGame(true)`；
  关气泡 → `resetGameView()` 把表情交还好感度状态机。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 手牌区 / 结果区都写了 `display:flex`，把 UA 的 `[hidden]{display:none}` 压过 → 「手牌和［再来一局］同时可见」 | ✅ 显式补 `.game-hands[hidden]` / `.game-actions[hidden]` / `.bubble-gear[hidden]`；e2e 用 `getComputedStyle().display` 断言，不只看 `hidden` 属性 |
| 面板高度变化会让 `measureBubble()` 的命中框过期 →「按钮看得见点不动」 | ✅ 两区同高 + 台词行留两行；`e2e` 断言手牌态与结果态 `bubbleRect.h` 相等 |
| `updateBaseState` 里游戏分支若排在番茄钟之后，牌桌上表情会被 `code` 抢走 | ✅ 顺序固定为 `airborne > game > pomodoro > sleep/favor` |
| `showBigDialog()` 会 `setPanel('chat')` + 抢焦点，番茄钟到点直接把牌桌顶掉 | ✅ 牌局中改为 `appendMessage()` + `return false`，不换面板不抢焦点 |
| 牌局中还能右键开番茄钟 / 查余额，等于中途把面板换走 | ✅ `lockMenuForGame()` 置灰 + `handlePetMenuAction()` 顶部守卫（`pomodoro-stop` 除外） |
| 点球关气泡后表情停在上一局的 `sad` | ✅ `closeBubble()` 调 `resetGameView()`，随后 `updateBaseState()` 重算 |
| 单测新增段落与已有场景撞名 `hg` → 整个文件 `SyntaxError: Identifier 'hg' has already been declared` | ✅ 改名 `hz22`；单测是单文件脚本，重复 `const` 直接崩 |
| 单测 harness 的 mock 元素在 `_doc` 回填范围外（手牌 / 菜单项是后建的），`focus()` 静默失败 → 「焦点在哪」永远拿到 null | ✅ 回填循环改成 `els + handButtons + menuItems` 一起遍历 |
| 真机里窗口隐藏时 Chromium 不更新 `document.activeElement`，「焦点落在手牌」两条断言恒假 | ✅ 这类断言只留在单测；e2e 改验「三张手牌可点 + `aria-label` 正确」 |
| 真机截图脚本先开气泡再 `show()`，窗口一显示触发 `blur` → renderer 收起气泡，牌局当场没了（拍出来只有角色） | ✅ 顺序改成 `show()` + `focus()` → 再右键开牌桌 → 截图；窗口全程不 `hide()` |
| `e2e-pomodoro` 断言「菜单项 5 个」被新加的猜拳项打破 | ✅ 改成 6 个并重跑 29/29 |

### 测试
- 单测 `node .deepworks/tmp/test-renderer.mjs`：**681 通过 / 0 失败**。
  新增「场景 L：Phase 3.22」：静态结构（`data-hand` × 3、两处 `[hidden]` 兜底、两区同高）/
  9 组判定表 / 三条台词原文 / 进牌桌（标题、齿轮隐藏、手牌与结果区互斥、邀请语、`pot`）/
  出拳（文案、台词、比分、`dataset.kind`、表情、好感 +3 落盘、同局不可重复、
  不写 `history`、无 `fetch`、无消息）/ 再来一局（复位且比分保留）/
  好感封顶 100 与保底 0 / 菜单锁定（四项置灰、`stop` 可点、焦点落在 `stop`、
  置灰项代码触发无效、重复点猜拳不清零）/ 番茄钟到点不抢面板 + 提醒进记录 /
  牌局中不入睡 / ESC 与关气泡两路退出（表情复位）/ 语音念出输的那句 /
  退出后菜单恢复。
- 真机 `e2e-game.js`：**143/143 checks**，`problems: []`。
  覆盖：右键菜单有入口、牌桌几何（气泡不压角色）、手牌态与结果态 `bubbleRect.h` 相等、
  至少集齐胜 / 负 / 平各一局（每局校验文案格式、表情图、立绘解码、好感增量、
  不写聊天记录、不发消息）、菜单锁定与置灰项点击无效、番茄钟在跑时开牌桌
  （胶囊继续倒计时、到点不抢面板、提醒是原文、停钟后牌局还在）、
  ESC 退出、点球退出。截图 `.deepworks/tmp/game/01-board.png` /
  `02-result.png` / `03-menu-locked.png`。
- 回归（串行跑，单实例锁）：`e2e-pomodoro` 29/29（菜单项 5→6）、
  `e2e-roast` 37/37、`e2e-electron` / `e2e-faces` / `e2e-fling` / `e2e-panic` 均 exit 0。

### 下一步
- 人工验收看两件事：牌桌留白（等高的代价）是否能接受；台词语气是否够欠揍。
- 想加「三局两胜」「连胜彩蛋」只动 `state.game` 与 `playRound()`，视图与菜单锁不用碰。

## Phase 3.23 · 欢呼差分接入（2026-10-23）

### 完成事项
- [AI-GEN] **新差分**：`assets/pet-cheer.png`（384×384，标准档）、
  `assets/pet-max-cheer.png`（599×1120，极致档）。双手举起 + 闭眼笑。
- [AI-GEN] **去水印**：模型在右下角画了「DeepWorks AI」白字 + 阴影。
  实测矩形内零彩色像素 → 整块填背景色（250 / 252），
  比按亮度阈值抠字干净（第一版把围裙和丝袜涂白了，还留个白方块）。
- [AI-GEN] **抠图**：标准档 flood fill 近中性白（保留白描边，384 画布 / 内容长边 360）；
  极致档 isnet-anime 蒙版 + `--ttest`（边缘过渡带 1.437%），crop bbox 后缩到高 1120。
- [AI-GEN] **接入点**（`renderer.js`）：`POMO_CHEER_MS = 3000`、`PET_FACES.cheer`、
  `PET_MAX_FACES.cheer`、`FACE_CHEER`、`GAME_FACE.lose: cheer`、
  `state.cheerUntil / cheerTimer`、`showCheer()` / `clearCheer()`。
- [AI-GEN] **优先级**：`updateBaseState()` 新第三层 `airborne > game > cheer > pomodoro > sleep/favor`；
  欢呼只在 `phase !== POMO_FOCUS` 时生效。
- [AI-GEN] **三个清理点**：`onPomodoroDone()` 播 3 秒；
  `applyPomodoroSnapshot()` 见到新开 FOCUS 立刻 `clearCheer()`；
  `stopPomodoro()` 手动停止也 `clearCheer()`（半路放弃不庆祝）。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 水印按亮度阈值抠，第一版把围裙 / 丝袜一起涂白，还留了个白方块 | ✅ 先扫矩形内是否有彩色像素（结果 0），确认是纯灰白水印 → 整块填背景色 |
| 极致档原图是 1024×1536，直接缩到高 1120 会带一圈白边 | ✅ `--ttest` 抠图后按 alpha bbox crop，再缩高度（成品 599×1120） |
| 用 `setTimeout` 的布尔量做「正在欢呼」，后台节流时会忘了复位 | ✅ 改成 `cheerUntil` 时间戳，`updateBaseState()` 每次按 `nowMs()` 重算；定时器只负责到点触发一次重算 |
| 欢呼若排在游戏之后但不判 `phase`，刚开专注会出现「先举 3 秒手再换 code」 | ✅ 窗口内加 `phase !== POMO_FOCUS` + 开专注时主动 `clearCheer()` |
| `e2e-pomodoro` 断言「归零 3 秒后回睡姿」，但 `POMO_REST_MS` 默认 2000 → 休息早就结束了，观测不到 | ✅ 测试固定 `POMO_REST_MS=5000`，并补 `sleeping` 字段与 `06b-cheer-gone` 截图断言 |
| 牌局里 `pomoDone` 触发 `showCheer`，会把她「为番茄钟欢呼」的脸盖到牌桌上 | ✅ cheer 排在 game 之后；单测断言牌桌上仍是 `state.game.face`，随后 `clearCheer()` |
| 单测里 `Date.now` 与真实时钟耦合，无法直接跳到 3 秒后 | ✅ harness 用 `hT.ev('clearCheer(); updateBaseState()')` 模拟窗口结束，只验「清除后的落点」 |

### 测试
- 单测 `node .deepworks/tmp/test-renderer.mjs`：**694 通过 / 0 失败**
  （更新 `pomoSrc.cheer`、专注结束先 cheer 再回落、窗口内新开专注立刻 code、
  手动停止不欢呼、`pomoStops` 1→2、猜拳 lose 表情与 `src`、`FACE_PACKS[*].cheer` 齐全）。
- 真机 `e2e-pomodoro.js`：**35/35**，`problems: []`
  （`POMO_FOCUS_MS=3000 POMO_REST_MS=5000`；`06-focus-done` 欢呼 / `06b-cheer-gone` 睡姿 /
  `07-rest-done` 回常态 / `08-stopped` 不庆祝）。
- 真机 `e2e-game.js`：全绿（`FACE_SRC.lose` 改 `pet-cheer.png`）。
- 回归串行跑：`e2e-faces` / `e2e-electron` / `e2e-roast` / `e2e-fling` / `e2e-panic` 全部 exit 0 且 `problems: []`。
- 视觉确认截图：`.deepworks/tmp/pomo/06*.png`、`.deepworks/tmp/cheer/cheer-high.png` / `cheer-max-full.png`。

### 下一步
- 人工验收重点：3 秒窗口够不够看清、专注结束到睡姿的切换会不会显得「刚伸完懒腰就睡」。
- 想把欢呼扩展到「讨好 +10」「连胜」只需再调 `showCheer()`，界面不动。

## Phase 3.32 / 3.33 · 情绪分层 + 三层记忆（2026-11-05）

### 完成事项
- [AI-GEN] **情绪层**（`renderer.js`）：新增 `MOOD_STORAGE_KEY`、`MOOD_EVENTS`、
  `MOOD_HALF_LIFE_MS = 20min`、`decayMood()` / `currentMood()` / `moodLabel()` /
  `applyMoodEvent()`。情绪存 `{ v, a, at }`，读取时先衰减到此刻。
- [AI-GEN] **关系 / 情绪拆分**：`favor` 只做长期关系；`settleFavorForMessage()` 改成
  「先判事件，再分别落关系层和情绪层」；新增 `MOOD_FAVOR_DELTA`（冒犯 -6、敷衍 -3、
  投喂/夸奖 +10）。`nudgeFavor()` 成为关系层唯一的加减入口。
- [AI-GEN] **事件判定**：`detectUserEvent()` 规则兜底 —— 先判「大肥鱼真棒」这类组合，
  再判冒犯 / 投喂 / 夸奖 / 敷衍；敷衍只在整句 ≤3 字时成立，避免误伤正常长句。
- [AI-GEN] **情境块**：`sceneSystemBlock()` 注入时间、时段、天气、番茄钟状态、
  上次互动间隔（≥8 小时）、连续敷衍（≥3 条）、刚被吵醒。
- [AI-GEN] **表达规则**：`BEHAVIOR_RULES` 明确「语气服从人设、信息量服从详细程度」，
  并禁止用 Markdown 标题跟用户说话；历史消息只给 user 加 `（昨天 23:40）` 前缀。
- [AI-GEN] **三层记忆**：`pet_episodes`（情节，最多 40 条）+ `pet_profile`（画像）。
  `distillMemory()` 每 6 轮后台压缩一次，`recallEpisodes()` 用中文二字组 +
  重要性 + 新鲜度召回 top-4；请求带 `X-Pet-Task: memory-distill` 便于排查/隔离。
- [AI-GEN] **记忆 UI**：设置页新增「看看她记得什么」折叠区，可展开查看画像与情节，
  每条支持单条「忘掉」。
- [AI-GEN] **清空语义**：清空聊天与情节记忆，但保留一句关系摘要，避免「莫名对你好」。
- [AI-GEN] **视觉**：`body[data-mood]` 驱动 `.pet-core::before` 光晕（生气暖红 / 开心慢呼吸），
  只改 `background` / `opacity` / `animation`，不碰 `transform` / `filter`。

### 遇到的问题
| 问题 | 状态 |
| --- | --- |
| 一维 favor 同时承担「关系」和「此刻心情」，一次 +10 就变脸、三天不理没反应 | ✅ 拆成 favor + mood，mood 带 20 分钟半衰期 |
| 关键词 `includes('辛苦了')` 会把「你辛苦了但还是个废物」判成夸奖 | ⚠️ 规则兜底仍可能误判；已在 `detectUserEvent` 里先处理组合词，后续可接模型分类 |
| 后台蒸馏请求混进测试的 `fetchCalls`，`lastBody()` 拿到整理器 prompt | ✅ 请求加 `X-Pet-Task: memory-distill`，测试按 header 过滤 |
| 测试 mock 的 `style` 只有 `{}`，走到 `applyBubbleExpanded(false)` 的 `removeProperty` 就崩 | ✅ 给 mock 补 `setProperty / removeProperty / getPropertyValue`（测试基建，非产品代码） |
| 情绪光晕若改 `transform` 会和呼吸 / 挤压 / thinking 抢同名属性 | ✅ 只动 `.pet-core::before` 的 `background / opacity / animation` |
| 蒸馏每 6 轮一次，测试里会多出网络请求 | ✅ 设计即如此；`setTimeout` 不阻塞，失败静默，测试已隔离 |

### 测试
- 渲染进程单测：**696 通过 / 0 失败**（更新 4 处「记忆 N 条」文案、1 处时间前缀、
  1 处 `lastBody` 过滤蒸馏请求、2 处 mock style）。
- 新增冒烟 `node .deepworks/tmp/smoke.js`：事件判定 / 半衰期 / 情绪标签 / 相对时间 /
  历史前缀 / 二字组召回 / 蒸馏 JSON 容错 / `buildPayload` 七段装配 / 冒犯事件落情绪，全部通过。
- 未执行真机 e2e（需要 GUI）：建议人工验证「叫大肥鱼 → 炸毛 + 红晕 + 好感下降」
  与「关掉重开 → 情绪已衰减回基线」。

### 下一步（需要手动调整的部分）
- 记忆压缩阈值（`MEMORY_DISTILL_EVERY = 6`）和召回条数（`EPISODE_RECALL_LIMIT = 4`）
  需要按真实聊天密度调；调之前先看设置页里记住的事是否「太碎」或「太稀」。
- 事件词表（`MOOD_EVENT_WORDS`）是人工维护的，误判时直接加/删词，不必改逻辑。


## 2026-11-09 · 工作台体验优化（个人版）

按 `outputs/工作台优化与新功能方案.md` 的第二章落地，不包含新功能板块。

### 布局与窗口

- 侧栏宽度收成一个 `--side-w` 变量，断点 1240 / 1000 / 720；窗口最小尺寸从 1080×700 降到 720×620，13 寸屏左右分屏可用。
- 1000 以下进入紧凑模式：侧栏 208px、隐藏副文案、标题降号，场景视频保留。
- 设置从全屏遮罩改成右侧抽屉：1240 以上并排（侧栏让到 360、抽屉 400），DSH 同步缩窄而不是隐藏；1240 以下全屏覆盖并临时隐藏原生层。
- 笔记本外壳宽度改为「按可用高度反算」，1240 以下收起键盘面（推近档），屏幕实际可用面积明显增加。

### 性能与可靠性

- 三段场景视频改为 `preload="none"` + `data-src`，只加载当前状态，离开即释放解码器；`prefers-reduced-motion` 下只显示封面。
- `resize` 兜底从 30ms 拉长到 120ms，避免和 renderer 的 rAF 抢同一帧。
- 新增 `logger.js`：console 双写 `userData/logs/hall.log`，2MB × 3 轮转，写盘前脱敏 token / sk- / Bearer。
- 新增 `diagnostics.js` 与「连接诊断」面板：dsh 路径、版本、端口、凭证、最近 60 行日志；支持重新连接、重启服务、手动指定 dsh 路径、复制诊断。

### 交互

- 记忆面板从「最近 4 条」改为全部条目 + 滚动 + 单条遗忘（`memory.removeEntry`），删完同步 AGENTS 摘要块。
- 状态文案抽到 `copy.js`，按时段挑句子并在会话内避免连续重复。
- DSH 生成结束且工作台失焦时，发送窗口内提示与系统通知（持续 3 秒以上、30 秒冷却）。
- 快捷键：`⌘,` 设置、`⌘R` 重连、`Esc` 逐层关闭；说明弹窗的 Esc 不再连带关闭设置。

### 结构

- 新增 `test/`：用 `node:test` 覆盖 lifecycle / workspaces / memory / diagnostics，`npm test` 16 项通过。
- 删除 `onSubmit` 里永远不会命中的旧判断。

### 回退：设置面板改回居中卡片

- 右侧抽屉没有达到预期：宽屏把 DSH 挤窄后对话区不敷使用，窄屏还要反复隐藏原生层，操作比原来更绕。
- 恢复为改动前的居中卡片 + 全屏遮罩；打开时临时 `setDshVisible(false)`，关闭后恢复。
- 卡片补了 `max-height` 与内部滚动，避免新增的诊断区在长内容下溢出。
- 同步移除 `settings-open`、`--drawer-w`、抽屉断点和 `btn-settings-close`。

## 2026-11-09 · 第一梯队新功能（陪伴感基础设施）

按方案第三章第一梯队实现；设置面板保持上一轮回退后的居中卡片。

### 陪伴统计

- 新增 `stats.js`：按本地日期聚合陪伴时长、对话次数、最长专注，保留最近 90 天。
- 口径写死为「窗口可见 + 最近 5 分钟有提交或生成」，60 秒一个 tick，单次最多记 10 分钟，避免休眠回来一次性补记几小时。
- 侧栏新增 TODAY 与本周 7 天柱状图，配一句和昨天对比的总结。

### 答完提醒

- 三档：通知 + 气泡（默认）/ 仅气泡 / 关闭，存进 `hall-config.json`。
- 长任务（≥2 分钟）提示实际耗时；窗口内气泡可点击回到工作台。

### 台词库

- `copy.js` 增加首次打开、隔了两天回来、连续工作 2 小时、周末四种特殊台词，只在 work 态出现。
- 支持 `<workspace>/.pet/quotes.json` 自定义：字符串或 `{ title, text }`，标题转义后再渲染。
- 同一状态每 30 分钟换一句，避免长时间盯着同一行。

### 快捷键与命令面板

- `⌘1/2/3` 手动切场景：20 分钟内不被空闲判定覆盖，下一次提交或生成自动恢复。
- `⌘⇧F` 专注布局：隐藏侧栏、场景背景和键盘面，只留放大的工作台。
- `⌘K` 命令面板：切场景、重连、重启、设置、诊断、工作区、导出人格包 / 记忆、打开日志、专注布局。

### 记忆 2.0

- 搜索、按类型筛选、单条编辑（保留原日期与类型）、删除后 15 秒内撤销。
- 记忆单独导出 / 导入 JSON，按日期 + 类型 + 正文去重，不覆盖已有条目。

### 诊断补充

- 增加 DSH 启动耗时与当前页面的 cookie 数量。

### 测试

- 新增 `test/stats.test.js`（13 项）与记忆的编辑 / 导入 / 导出 / 撤销（5 项）；`npm test` 29 项通过。

## 2026-11-09 · 人格系统迁入

- 新增 `src/hall/migrate.js`：把源工作区的人格开关/档位、自定义人格、记忆条目、台词复制到目标工作区，并按目标路径重新渲染 `AGENTS.md` 人格块与记忆块。
- 两种方式：`copy` 原处保留（默认）；`move` 目标写成功后再清空源的人格块、`.pet/persona.md`、`memory.log`、`memory.json`、`quotes.json`，避免中途失败丢数据。
- 目标已有人格时先备份 `persona.md` 为 `persona.md.bak-<时间戳>`；记忆按日期 + 类型 + 正文去重追加，不覆盖已有条目；目标已有 `quotes.json` 时不覆盖。
- UI：人格区的工作区列表，非当前项出现「迁入」，点击展开「复制过去 / 搬走 / 取消」；底部「切到其他文件夹…」旁新增「迁入到…」，可直接选列表外的文件夹（走复制）。
- 迁完自动切换过去，`config.workspaceDir` 落盘；DSH 自己的会话目录不受影响。
- 新增 `test/migrate.test.js` 5 项（复制、搬走、备份与去重、非法目标、人格关闭时只搬配置），`npm test` 39 项通过。

## 2026-11-09 · 工作区管理改成可点选的列表

- 列表每行显示名字、父目录和现状：`人格 · 完整` / `人格 · 仅语气` / `N 条记忆`，都没有就标「空」；顶部提示改成「还有 N 个空工作区」。
- 点击某一行不再直接切换，而是选中它并在列表下方展开操作条：
  - 切换到这里（只换落点）
  - 复制到…（目标列表 = 其他工作区 + 其他文件夹…）
  - 搬到…（同上，清空源）
  - 清空（移除人格块、自定义人格、记忆；台词保留）
- 新增 `hall:clear-workspace` 与 `migrate.clearWorkspace()`；`hall:migrate-persona` 支持 `from` 与 `activate`，从任意工作区复制/搬到任意目标，且默认不切换过去。
- 修掉一个点击问题：列表重绘后原节点脱离文档，文档级「点外面关闭」会误判，导致点一下就收起；现在列表与操作条的点击都阻止冒泡。
- 使用说明 `docs/人格迁移使用指南.md` 增加「先选一个方式」「同一台电脑上换工作区」两节，并区分人格包与同机迁入在开关上的差异。
- `test/migrate.test.js` 增加清空用例，`npm test` 40 项通过。

## 2026-11-09 · 第二梯队（差异化功能）

按方案第三章第二梯队实现，六项全部落地。

### 专注模式（番茄钟）

- 计时放主进程，`src/hall/focus.js` 只做纯状态机：idle → work → break(5 分钟) → idle，支持暂停 / 继续 / 提前结束 / 跳过休息。
- 25 / 50 分钟两档；开始后 `body.focus-mode` 收起侧栏、标题栏和笔记本外壳，DSH 占满窗口，顶部只留「专注中 mm:ss · 结束」。
- 到点：桌宠切 `eat` 休息 5 分钟，提醒按「通知 + 气泡 / 仅气泡 / 关闭」走；完成轮数写进 `hall-stats.json` 的 `poms`，侧栏显示「今天 N 轮」。
- 专注期间空闲判定只推迟、不执行，避免 60 秒没提交就把场景切走。

### 人格编辑器与预设

- 新增 `hall:persona-text / persona-save / persona-presets / diff-text`：面板里直接读 `.pet/persona.md` 编辑，保存时同步 AGENTS.md 托管块。
- `src/hall/diff.js` 行级 LCS，保存前预览 AGENTS.md 会变成什么样，带 +/− 行和统计；超过 600 行退化为整体替换，避免拖死界面。
- 三套预设（深夜工作室 / 白天搭档 / 毒舌模式）点一下填入编辑器，不直接落盘；65536 字节预算实时显示。

### 工作区看板

- `workspaces.inspect()` 补：目录 mtime、是否 git、最近一次提交（`git log -1`，1.2 秒超时）、DSH 会话数。
- 会话数按 `~/.dsh/sessions` 的路径转义规则（`/` → `-`，非安全字符 → `~HEX`）匹配 `session-*` 目录；读不到返回 `null`。
- 所有字段都可失败，读不到就少显示一个数字，不影响列表。
- 列表行显示「8 分钟前活跃 · git · 2 小时前 · 12 次会话」；动作条区分「切换到这里」（只改人格落点）与「打开文件夹」，并写明 DSH 的会话列表不跟着切。

### 环境音

- 纯 Web Audio 合成：雨声 / 白噪音用白噪声 + 低通，海浪 / 壁炉用布朗噪声 + 慢速 LFO，不加载音频文件、不联网。
- 音量 0–100；随场景联动：work 正常、eat 压低、sleep 淡出；配置存 `hall-config.json`。
- 恢复配置时若被自动播放策略拦住，等第一次点击再启动。

### 通知中心与勿扰

- `src/hall/notices.js`：答完、休息、连接异常、记忆写入各记一条，保留 7 天 / 最多 120 条，存 `hall-notices.json`。
- 标题栏铃铛显示未读红点，面板打开即标已读，可一键清空；同一条消息 60 秒内只记一次。
- 勿扰时段（默认 23:30–08:00，支持跨午夜）只拦系统通知，气泡和历史照常。

### 主题

- 深夜 / 清晨 / 雨天 / 咖啡馆四套纯配色：只改 `--a1/--a2/--stage-*`，不动视频；侧栏抬头跟着显示「清晨 · 工作室」。
- 主题存 `hall-config.json`，设置和命令面板都能切。

### 测试

- 新增 `test/focus.test.js`（8）、`test/notices.test.js`（11）、`test/presets.test.js`（6）、工作区巡检（3）、统计 `poms`（1）；`npm test` 69 项通过。
- 真实主进程端到端：专注 start / pause / resume / stop、通知读写、主题落盘、人格 apply → 编辑器保存 → AGENTS.md 实际写入、diff、工作区列表，全部通过。
- `PET_HALL_AUTO=1` 冒烟启动、拉起 DSH、截图，无报错。

## 2026-11-09 · 第三梯队（先实测，再决定）

按方案第三章第三梯队处理。先花了半天实测 DSH 存储，结论：

- `~/.dsh/storages/session_projcache/sessions/session-*.json` 是**明文**快照，含
  `identity.createdAt/cwd`、`rows.title`、`rows.sessionListMetadata.lastPromptAt`、
  `rows.tokenUsage.totals`（输入 / 输出 / 缓存读写）、`rows.sessionStats`（turns / steps / llmMs）、
  `rows.modelSelection.lastUsed`。稳定、可读，够做用量与最近会话。
- 正文在 `session.v4.jsonl.zstd`，zstd 压缩、内容就是聊天记录。**不读**。
- `dsh web` 没有 `--resume` 参数（只有 `dsh tui --resume <session>`），
  所以在 Hall 里无法可靠跳回某个会话。

### 13. 本地用量面板

- 新增 `src/hall/usage.js`：只读 projcache 的快照，坏文件跳过，结构不认识返回空。
- 标题栏柱状图按钮打开浮层：今日 / 累计 token、7 日柱状图、模型分布、最近 8 个会话。
- 口径写在面板底部：只统计还能读到缓存的会话，按最后一次活跃时间归日；
  DSH 缓存没有单价，所以不估费用（方案里「费用」一栏明确留空）。
- 真实数据验证：本机 28 个会话、2 个模型，聚合正常。

### 14. 最近会话（降级版）

- 不尝试注入 DSH、不抓 DOM。最近会话按 `lastPromptAt` 排序，显示标题、工作区、时间、token。
- 点击复制 `dsh tui --resume <session-id>`，粘到终端就能接着聊；
  面板上写明「点击复制续接命令」，没有假装能一键跳转。

### 15. 脚本钩子

- 新增 `src/hall/hooks.js`（校验 + 事件）与主进程执行器：
  - 事件：答完 / 提交 / 切场景 / 专注结束；接在 `notifyDone`、`onSubmit`、`setState`、专注到点上。
  - 参数只走 `PET_EVENT` / `PET_STATE` / `PET_WORKSPACE`，不把会话内容拼进命令行。
  - 20 秒超时（SIGKILL，退出码记 124）、输出截断 4KB、同一钩子不并发、最多 10 条。
  - 失败或超时写进通知中心，成功不打扰。
- 设置面板里管理：添加 / 启停 / 试跑 / 删除，黄色提示写明「以你的身份运行」。
- 默认 `hooks: []`，不预置任何命令——这就是「白名单」的落地方式。

### 16. 多窗口 / 多工作区并行（未做）

- 方案本身建议个人版不做，成本 L。实际卡点：DSH 是单实例服务，工作区与会话由它自己管理，
  再开一个 Hall 只能共享同一个 DSH，切工作区仍然要回到 DSH 界面；多开只会多一份视频解码和内存。
- 没有做半成品。想推进需要先定语义（是不是允许两个 DSH 实例、端口怎么分），再单独设计。

### 测试

- 新增 `test/usage.test.js`（6）、`test/hooks.test.js`（6）；`npm test` 82 项通过。
- 真实主进程端到端：`usage` 读到 28 个会话 / 2 个模型，`copyText` 成功，
  `hooksSave` → `hooksTest` 真实执行 `echo hook-ok` 退出码 0、输出正确，空命令被拒。
- 离屏截图确认用量浮层、脚本钩子区块、添加与试跑输出。
- 顺手修掉重复注册的 `hall:copy-text`（旧 handler 与新调用签名不一致，会直接崩 IPC 注册）。

## 2026-11-09 · 脚本钩子加预设

第一版要求用户自己会写 shell，等于把这个功能藏起来了一半。补一层预设，但守住原来那条线。

### 做法

- 新增 `src/hall/hook-presets.js`：5 条候选命令 + 平台范围，纯常量，不进配置。
- `hall:hooks-get` / `hooks-save` 带上 `presets`，按 `process.platform` 过滤。
- 界面上是「常用预设」两列卡片，点一下才写进 `config.hooks`；已添加的同命令置灰显示「已添加」。
- **默认配置仍然是空数组**。预设是候选清单，不是默认开启——「不预置命令」这条没破。

### 5 条预设

| 名字 | 事件 | 做什么 |
|---|---|---|
| 答完说一声 | done | `say "答完了"` |
| 答完响一声 | done | `afplay /System/Library/Sounds/Glass.aiff` |
| 记录提交时间 | submit | 追加时间 + 工作区到 `~/.prompt-pet/hook-log.txt` |
| 专注结束提醒 | focus-end | `osascript` 弹系统通知 |
| 记录场景切换 | state | 追加时间 + 场景到 `~/.prompt-pet/state-log.txt` |

每条都在当前机器上实测过：`sh -n` 语法检查、日志类用临时 HOME 真实执行（含空格路径），
`afplay` 的音频文件确认存在，试跑拿到退出码 0。

### 顺手处理的两件事

- **Windows 不开放钩子**：执行走 `$SHELL -lc`，Windows 上没有可信的登录 shell，
  与其留一个点了就 `ENOENT` 的入口，不如整块隐藏（`supported: false`）。打包目标里有 win，
  所以这个判断要留着。
- 预设只暴露 `id/name/desc/event/command`，内部的 `platforms` 不下发到界面。

### 测试

- 新增 `test/hook-presets.test.js`（7）：事件与命令合法、id/命令不重复、平台过滤、能直接进 `normalize`、不漏内部字段。
- `npm test` 89 项通过。
- 真实主进程端到端：默认 0 条 → 界面 5 张卡 → 点一下写入并持久化 → 置灰「已添加」→ 重复点击不增加 → 试跑退出码 0。

## 2026-11-10 · 桌宠与工作台的联动

之前两边的体感是「两个程序共用一张脸」：进工作台，球凭空消失，深色窗口跳出来；
关掉工作台，球也是瞬间冒出来。更要紧的是状态不通——桌宠根本不知道你在工作台里干活。

### 交接：让切换看起来像「移动」，不是「替换」

- **进**：球先 170ms 缩到 0.88 并淡出，主进程才 `hide()`；大厅窗口 `setOpacity` 0→1
  用 220ms 淡入。两者叠在一起，中间没有空白。
- **回**：大厅关闭后 `showPet()` 发 `pet:arrive`，球从 0.9 弹回 1。
- 球的离场用 CSS 独立的 `scale` 属性，不碰 `transform`——`#pet` 的 transform 归 JS 做
  `translate3d` 定位，抢了会破坏拖拽。
- `setOpacity` 并非所有平台都支持：不支持就**完全不做淡入**，绝不能把窗口永久留在
  opacity 0（那等于窗口消失了）。

### 状态互通：桌宠得看得见工作台在干嘛

- hall 在 `pushState` / `pushFocus` / `pushDshStatus` 时顺带 `pushPetState()`。
- 只推粗粒度：场景（work/eat/sleep）、DSH 状态、专注阶段 + 剩余毫秒。
  **不推会话内容、不推提问正文**，和钩子那边一条原则。
- 桌面上是一条小胶囊，默认贴脚下（头顶留给桌宠自己的 pomo-chip）：
  - 专注中：`工作台 · 专注 12:30`，亮色
  - 休息中：`工作台 · 休息 04:59`，亮色
  - 待命：`工作台 · 待命中`，灰一档，不抢眼
  - 空闲：不显示
- 两个胶囊真的撞上时（都在脚下），hall-chip 自动让开一格。

### 入口与文案

- 一开始标题栏也放了一颗「回桌面」，用下来是重复入口：侧栏底部那颗才是主要出口。
  删掉标题栏那颗，只保留侧栏底部。
- 侧栏底部的「回到桌宠」统一成「回桌面」。
- 三个图标（通知 / 用量 / 设置）统一成同尺寸 SVG + flex 居中。之前只有铃铛单独写了居中，
  另两个靠字体基线自己漂；设置还是 `⚙` 字符，和 SVG 的视觉大小本就不一致。
  统一后实测三个按钮 y=11/h=26、内部 SVG y=17.5/h=13，完全对齐。
- 顺手合并了重复的 `.back-btn` 规则（同特异性、后定义覆盖前者，之前标题栏那颗
  其实一直在吃侧栏的样式）。

### 验证

- 真实应用端到端（`PET_HALL_AUTO=1`）：打开后球隐藏且带离场 class、大厅 opacity 到 1、
  胶囊文本与 tone 正确、arrive 动画播完复位、点「回桌面」后球可见且状态干净。
- `npm test` 89 项仍通过。

### 没做的两件事

- **两套番茄钟合并**：桌宠的 `pomodoro` 和大厅的 `focus` 是两个状态机。要合得先把
  桌宠的「计时」和「表现/奖励文案」拆开，风险不小，单独做。
- **内容互通**：桌宠聊天走自有 API，工作台走 DSH 会话，两条历史不在一个数据层。
  打通成本远大于收益，先放着。

---

## 2026-11-10 · 人格预设扩到八套，区块可折叠

### 完成事项
- [AI-GEN] 预设从三套扩到八套，**原有三套一套没删**（深夜工作室 / 白天搭档 / 毒舌模式），
  追加五套能力型：编程搭档、数学推导、讲解老师、写作打磨、资料查证。
  顺序上前三套排在前面，老面孔不被新增的挤到后面。
- [AI-GEN] 预设列表改成两列网格（`repeat(2, minmax(0, 1fr))`），八张卡正好四行，
  不再因为描述长短不同而折得宽窄不齐。
- [AI-GEN] 预设区加一行动态说明：「内置预设 · 共 8 套，点一下填入」，套数由
  `personaPresets()` 返回的数组长度算出来，以后加减预设不用改文案。
- [AI-GEN] 人格区块默认收起：标题行是 `<button id="btn-persona-toggle" aria-expanded>` +
  箭头，正文包进 `#persona-body`；`.is-collapsed .persona-body { display: none }`。
  点「编辑人格」会自动展开，免得点了没反应。
- [AI-GEN] `test/presets.test.js` 改为断言八套：原有三套必须存在（防止扩列时误删）、
  新增五套必须存在、前三套顺序固定。

### 遇到的问题
- 第一版扩列时把「白天搭档」当成和「深夜工作室」重复给删了，理解偏了需求。
  实际是「保留已有三套 + 新增五套」。教训：改既有清单前先 `git show HEAD:` 确认原样。
- 八套用 flex-wrap 折行后卡片宽窄不齐，改成 grid 两列才整齐。

### 验证
- 真实应用端到端：默认收起（`bodyVisible: false`、aria `false`）、展开后正文可见且
  箭头翻转、预设 `count: 8`、名称与顺序正确、说明文案为「共 8 套」、
  网格 `columns: 2 / rows: 4`、点第一套填入 590 字节正文并提示「已填入」。
- `npm test` 89 项通过；`node --check` 通过。

### 下一步
- 若以后再加预设，直接把条目插到 `PRESETS` 末尾（保持前三个位置），
  改 `test/presets.test.js` 的数量断言即可，界面会自动跟着变。

---

## 2026-11-10 · 桌宠体验三件套：位置记忆 / 开机自启 / 锁屏作息

### 为什么先做这三件
- 位置记忆：以前每次启动无条件回右下角（`placeAtBottomRight()`），
  用户每天第一件事就是把它再拖回去。
- 开机自启：全仓没有 `setLoginItemSettings`，每次都要手动打开。
- 锁屏作息：睡眠是「60 秒没交互」推断的，系统锁屏 / 合盖时页面不知道，
  会出现「锁屏界面背后还睁着眼」「解锁回来不会自己醒」。

### 完成事项
- [AI-GEN] 位置记忆（渲染进程）：`pet_pos` 存 `{x, y, vw, vh}`，
  读回时按视口比例换算再 clamp；原来贴右 / 下边的换算后继续贴边。
  写盘走 400ms 防抖（`savePetPosSoon`），拖拽松手、甩飞落地、换档位时触发。
  resize 时先同步 `state.bounds` 再夹位置，避免球停在屏幕外拖不回来。
- [AI-GEN] 开机自启（主进程）：`pet:autostart-state` / `pet:autostart-set`
  两个 IPC。**只对 `app.isPackaged` 开放** —— 开发态设置会把 Electron.app
  本身写进登录项，卸载项目后就是个坏启动项，所以直接返回 `supported:false`。
  界面永远显示「读回的真实状态」，读回和请求不一致时明确说系统没接受，
  不假装成功。
- [AI-GEN] 锁屏作息（主进程 + 渲染进程）：主进程 `powerMonitor` 的
  `lock-screen / unlock-screen / suspend / resume` 转成 `pet:power`；
  渲染进程锁屏就 `enterSleep()` 并掐断正在播的语音，解锁则 `wakeUp()` +
  被动说一句（不抢焦点、8 秒自动收）。系统休眠离开超过 10 分钟才说话，
  合盖几秒不唠叨。开关存 `pet_power_aware`，可整体关掉。
- [AI-GEN] 设置页新增「启动与系统」卡片：开机自启（select，开发态禁用 +
  黄色说明）、锁屏作息（select，即时生效并落盘）。
- [AI-GEN] `sayPassive()`：通用「被动说一句」，不写聊天记录、不抢焦点；
  在设置页 / 钱包页 / 牌桌上不插话，用户正开着气泡时也不挤走内容。

### 遇到的问题
- 第一版把位置保存挂在 `applyDepth` 的 `applyBox` 里无条件调用，
  而启动时 `applyDepth(readDepth())` 早于 `restorePetPos()`，
  会把记忆位置覆盖成 (0,0)。改为只在用户主动换档位（`opts.persist`）时保存。
- e2e 复用同一个 userData 目录时，第二轮启动已经是上次的位置，
  「起点是右下角」这条断言失去意义。脚本开头先 `clearStorageData` 再 reload。

### 验证
- 真实 Electron 端到端（`.deepworks/tmp/pet-system-e2e.js`，独立 userData）：
  初始 1280×595（右下角）→ 拖到 370×280 → 写盘一致 → 重载后仍是 370×280；
  自启 dev 态 `supported:false` + 界面 disabled + 说明文案；
  锁屏开关默认 on，关闭后落盘 `'0'`，再发 lock/unlock 不再插话；
  解锁问候出现 1 条被动气泡。8 项断言全绿，渲染进程无报错。
- `npm test` 89 项通过；`node --check` 三个文件通过。

### 已知边界
- 位置记忆仍在主显示器的工作区内 —— 窗口尺寸由主屏 workArea 决定，
  球走不出主屏。多显示器支持是下一步（需要按光标所在 display 建窗 +
  监听 display 增删 / 分辨率变化）。
- 开机自启在未签名的 macOS 上可能被系统拦下；界面按读回值显示真实结果，
  不会谎报成功。

---

## 2026-11-10 · 延时提醒（「20 分钟后提醒我喝水」）

### 为什么放在主进程
- 渲染进程在后台会被节流，锁屏一阵子回来，页面里的 `setTimeout`
  会把积压的定时器一次性补发，几条提醒挤在一起响。
- 到点需要把隐藏的桌宠 `showInactive()` 叫出来，窗口不可见时还要发系统通知 ——
  这两件事只有主进程能做。
- 解析逻辑抽到 `src/reminder.js` 的纯函数里，才能在 `node --test` 下覆盖
  中文数字、组合时长、跨天顺延这些容易算错的地方。

### 完成事项
- [AI-GEN] `src/reminder.js`：`parse()` 支持相对时间（`20 分钟后` / `一个半小时后` /
  `1 小时 30 分钟`）、绝对钟点（`明天上午 9 点` / `15:30`）、列表、按序号取消、
  清空。已过的钟点自动顺延到下一次。
- [AI-GEN] 口语宽容：省掉「后」的「20 分钟提醒我喝水」也认，但只对强动词
  （提醒我 / 叫我 / 通知我）生效；「记得」是弱动词，必须和时间同现，
  避免「我记得这件事」被当成指令。
- [AI-GEN] `ReminderScheduler`：`reminders.json` 原子写（tmp + rename），
  重启恢复；过期 24 小时内的补发一次，更久的丢弃；同一 flush 窗口内到点的
  合并成一次回调，不连弹；上限 20 条 / 最短 10 秒 / 最长 7 天。
- [AI-GEN] 主进程：`pet:reminder-try` 一句话进、一句话出；到点先
  `showInactive()` 再推 `pet:reminder`，窗口本来不可见时补一条系统通知；
  `powerMonitor` 的 `resume` 里重排一次，休眠期间的过期提醒立刻补发。
- [AI-GEN] 渲染进程：`onSend` 在本地系统指令之前拦截，命中就不写 `state.history`、
  不花 token；到点弹被动气泡（不抢焦点、8 秒自动收）+ 轻抖一下
  （`#pet.is-alert`，仍然只动 `scale`，不碰 `transform`）；语音开启时念一句。
- [AI-GEN] `test/reminder.test.js` 16 项：中文数字、组合时长、两种语序、跨天顺延、
  闲聊不误拦、合并回调、重启恢复、过期丢弃、内容截断。

### 遇到的问题
- e2e 里「通过输入框发送」一开始没产生消息：发送按钮在空输入时是 `disabled`，
  程序化 `.click()` 不会派发事件。改成先 `dispatchEvent(new Event('input'))`
  让按钮启用，再点 —— 顺带证明了按钮的禁用态是有效的。
- 「20 分钟提醒我喝水」第一版返回 `ask`（缺「后」），实际口语经常省略。
  放宽为强动词 + 时长即可，但弱动词（记得）不放宽。

### 验证
- 真实 Electron 端到端（`.deepworks/tmp/pet-reminder-e2e.js`，独立 userData）：
  添加 → 列表 → 查看 → 清空；「今天天气不错，提醒他带伞」不误拦；
  输入框发送被拦截且只产生 1 条待触发提醒；11 秒后被动气泡出现
  「提醒你：关火」，触发后列表归零。9 项断言全绿，渲染进程无报错。
- `npm test` 105 项通过（新增 16）；`node --check` 三个文件通过。

### 已知边界
- 只认常见表达；「每隔 20 分钟提醒我」「明天早上」这类复杂语序会退回聊天，
  由模型追问，不会硬猜。
- 提醒只在本地，不跨设备；应用彻底退出后不会响（没有做常驻后台进程）。

---

## 2026-11-10 · 产品评审定稿，确定下一阶段为「产品化改造」

### 改了什么
- 新增 `PRODUCT_REVIEW.md`：从"能不能给陌生人用"的角度审了一遍，结论是
  自用工具 85 分、对外产品 40—45 分；主要卡在 4 个结构性点
  （无 Key 即死路、依赖外部安装、记忆在 localStorage、窗口位置不记忆）。
- 新增 `ROADMAP.md`：P0 四条（离线人格 / 首启引导 / 多屏+位置 / 状态迁移），
  以及明确的「不做」清单（Live2D、新玩法、账号、云同步、自动更新）。
- `DECISIONS.md` 追加 D23—D26：离线兜底、状态迁移、不做 Live2D、工作台后端可替换。
- 根 `AGENTS.md` 改为"主开发线"口径：个人版主开发、比赛版做快照；AI 开工前必读
  上面三份文档。

### 没改什么
- 本轮**不动代码**，只落文档与决策；P0-1 从下一次会话开始。

### 验证
- 文档内引用的行号逐条用 `grep -n` 核对过（见 `PRODUCT_REVIEW.md` 附录）。
- 确认现状：全仓无 `POSITION` / 位置持久化；`getPrimaryDisplay` 两处；
  默认 `setIgnoreMouseEvents(true)` 两处；renderer 8769 行。

---

## 2026-11-10 · 工作台招式库（⌘J 抽屉 + 推荐）

### 三个绕不开的架构事实（决定了实现方式）
1. **DSH 是 `WebContentsView`**，属于原生层，任何 DOM（包括抽屉）都盖不住它。
   所以打开抽屉时必须 `setVisible(false)`，关闭时恢复。样式表里早有这句注释：
   「侧栏内提示：只占侧栏宽度，永远不会伸到 DSH 原生层上面」。
2. **不能用 `transform` 移动含 DSH 的容器**：原生视图的位置靠
   `getBoundingClientRect` 同步，而 `ResizeObserver` 只看尺寸。transform 让视觉动了、
   视图留在原地。这也是为什么抽屉只能靠「藏起 DSH」而不是「把 DSH 顶上去」。
3. **拿不到对话正文**：`session_projcache/sessions/*.json` 只有标题、cwd、token 元数据，
   正文在 `.jsonl.zstd` 里，Node 没有内置解压。所以推荐只用标题 + 项目信息。

### 完成事项
- [AI-GEN] `src/hall/plays/catalog.js`：10 条招式的 id / 阶段 / 标题 / 摘要 / 触发词。
- [AI-GEN] `src/hall/plays/*.md`：10 篇中文正文（英文原文仍在 `docs/prompts/` 对照上游）。
- [AI-GEN] 抽屉：`top: 48px` 起、`translateY(102%) → 0`、300ms；标题栏留出，
  其余全部让给抽屉。`⌘J` 开、`Esc` 关、点 ✕ 关。
- [AI-GEN] 主进程：`hall:play-text`（id 走白名单正则，路径跳不出 plays 目录）、
  `hall:play-signals`、`hall:recommend`；`hall:copy-text` 上限 4000 → 20000（正文比命令长）。
- [AI-GEN] 推荐两层：
  - 本地：会话标题 + 技术栈 + `git status` 文件名，按触发词打分，命中就立刻出，不花钱；
  - 模型：只有本地一条都没命中才调，走 `hall → 主进程 → 桌宠渲染进程（key 只在那里）→ 回`，
    15 秒超时、结果不落盘。
- [AI-GEN] 选目录的逻辑修过一次：一开始直接用最近会话的 cwd，结果用户没选工作区时
  会去看 `~/Documents/deepseek-harness/default-workspace`（不是 git 仓库），
  推荐永远没信号。改成「工作台 workspace 优先，没有 .git 就退回最近会话的 cwd」。
- [AI-GEN] `test/plays.test.js` 6 项：id 唯一、阶段合法、每阶段非空、正文存在且非空壳、
  没有把英文原文章节直接塞进来。

### 验证
- 真实 Electron（`.deepworks/tmp/plays-e2e.js`，独立 userData + 临时 git 改动）7 项全绿：
  抽屉打开 / 10 条 5 组 / 详情 520 字含标题 / 复制 621 字 / 推荐命中
  「先写会失败的检查 · 提到「test」」/ 关闭复原 / 渲染进程无报错。
- `npm test` 111 项通过（新增 6）；`node --check` 五个文件通过。

### 已知边界
- 目前 10 条，目标 20~24（每阶段 4~5 条）。补条目只改 `catalog.js` + 加一个 md，
  抽屉和推荐都不用动。
- 点招式只复制到剪贴板，不自动写进 DSH 输入框：跨 view 注入别人的页面在 DSH 更新时必坏。
- 模型推荐需要桌宠在运行且有 API 密钥；没有就退回本地结果。

### 调整：改成从键盘区升起（同日）
- 用户反馈「整个页面太大」。第一版是全窗口抽屉，把 DSH 整块藏掉，确实压迫。
- 现在：打开时屏幕缩矮 196px、键盘面从 140px 长到 296px，面板（252px）贴在键盘区上，
  宽度等于笔记本宽度、底部对齐，上方露出 44px 键帽。**DSH 不再隐藏**，缩小后仍可用。
- 两个坑：
  1. 一开始给 lid/deck 加了 `transition: height`，`placePlaysSheet()` 在
     `requestAnimationFrame` 里量到的是过渡中间态，面板被摆到半空中。去掉过渡后正常
     （顺带避免 DSH 每帧重排）。
  2. 面板高度写死 240 在 982 高的窗口里只显示两条半，改成按键盘区实际高度算
     （`deck.height - 44`，夹在 200~360），并给列表加底部渐隐，避免「一刀切断」的观感。
- 位置仍然由 `getBoundingClientRect()` 写入内联样式：笔记本是居中 + 按窗口缩放的，
  写死 left/top 换个窗口尺寸就对不上；窗口 resize 时会重新贴一次。

### 再调整：屏幕以下整条 + 左右分栏 + 扩到 24 条（同日）
- 用户要求「区域改成屏幕以下的所有区域」。现在面板上沿贴屏幕底边（盖住转轴 6px 不露缝）、
  下沿到窗口底、左右和屏幕同宽；DSH 缩小后仍可见可用。
- 屏幕高度用 `100vh - 500px` 反算：laptop 垂直居中、margin-bottom 150 参与居中，
  屏幕底到窗口底 = (100vh - lid高 + 150) / 2，所以任何窗口高度下抽屉都是 325px 左右，
  列表不会忽多忽少（之前按键盘面算，换窗口高度就会忽高忽低）。
- 布局改成左右两栏：左列表可滚，右栏常驻推荐。原来推荐是顶部一条一次性提示，
  24 条之后列表很长，推荐藏起来等于没有。
- 招式从 10 条扩到 24 条，每个阶段 4~5 条。前 10 条对应 docs/prompts 的上游素材，
  新增 14 条按同一套方法自己写中文，正文 350~600 字，结构和旧条目一致。
- 顺手：`#btn-plays` 的 title 从「⌘K」改成「⌘J」（实际快捷键一直是 ⌘J）；
  详情正文限宽 660px（面板 750 宽，铺满一行 50 多个字读起来累）。
- 验证：`npm test` 111 项通过；e2e 10 项通过，其中新增三项
  `layoutOk`（实测 top=502 = lidBottom-6，height=305 = winH-top，左右同宽）、
  `railsOk`（mainRight=sideLeft，侧栏 262px）、`dshAlive`（is-plays 时 slot 还有 257px 高）。

### 修正：打开抽屉不动屏幕（同日）
- 上一版擅自把屏幕缩矮了 196px。用户明确要求「不要改变笔记本屏幕的大小」。
- 现在屏幕完全保持原尺寸（1.505 比例、位置不变），抽屉严格占「屏幕底边 → 窗口底」：
  高度就等于剩下的空间，不做保底撑高——撑高会伸出窗口，底部内容反而看不到。
- 代价：窗口不够高时抽屉就矮。800 高的窗口约 210px，一屏两条；
  窗口拉高抽屉跟着变高（laptop 垂直居中，屏幕下沿随之下移，屏幕本身不变形）。
- e2e 加 `screenUntouched`：打开前后 lid 高度必须完全一致（实测 498 = 498）。

### 布局：左中右三栏（同日）
- 最左是竖排标题轨（56px）：`writing-mode: vertical-rl` + `text-orientation: upright`，
  「招式库」从上往下、「24 条」贴底、关闭按钮最底。原来顶部那条表头删掉了，
  在 210px 高的抽屉里省下 50px 给列表。
- 中间招式栏自适应，右边推荐栏 262px 不变。三栏都是从 `屏幕以下` 那块里切，
  屏幕尺寸依旧不动（`screenUntouched` 实测 498 = 498）。
- 顺手删掉窄窗口下「侧栏挪到下面」的媒体查询：用户要的是固定左中右。

### 招式卡补提示词模版（同日）
- 问题：24 条正文原本只有「什么时候用 / 怎么做 / 反例」这类说明，复制按钮复制的是整段说明，
  粘给 AI 完全没用。用户指出这很严重。
- 现在每条正文的第一个代码块就是**可直接粘贴的提示词模版**，放在标题下面，打开第一眼就能看到；
  「复制提示词」只复制这段。没有代码块的条目 prompt 返回空，按钮退回「复制正文」兜底。
- 说明段落从 `**什么时候用**：` 改成 `## 什么时候用` 小标题，避免模版后面跟着一行没标题的粗体。
- 单测加「每条正文都有可复制的提示词模版」；e2e 的 `copyOk` 改成校验
  「剪贴板长度 == 模版长度、不含说明文字、按钮文案是复制提示词、模版在首屏 180px 内」。

### 打开抽屉时屏幕上移（同日）
- 用户要求给抽屉腾空间，但不许改屏幕尺寸。
- 两层都要改：`.monitor-area` 和它里面的 `.monitor-unit` 都是 flex 居中，
  只改外层只上移 11px；两层都改成 `flex-start` 后，屏幕顶到标题栏下方（lidTop 106 → 54）。
- 屏幕尺寸完全不变（e2e 实测 498 = 498），抽屉 209 → 261（807 高的窗口）；
  窗口更高时抽屉跟着变大（982 高约 436）。
- 尺寸没变 ResizeObserver 不触发，所以 openPlays / closePlays 里手动调 `scheduleBounds()`，
  否则 DSH 视图会留在原地错开。

### 工作台指南弹窗（同日）
- 入口放在顶栏，紧挨设置左边：问号图标，`title` 是「使用指南」。
- 内容按位置分九节（顶栏 / 中间屏幕 / 底栏 / 专注面板 / 通知中心 / 用量面板 / 招式面板 / 设置抽屉 / 键盘），
  每节一张表写好「按钮 / 在哪 / 做什么」，共 47 行、8 张表。
- 设置那节只写提醒、主题、环境音、钩子、勿扰、DSH 连接与诊断，人格 / 记忆 / 人格包一律不提（按用户要求）。
- 内容直接写在 index.html 里，不读 docs/ 文件：现有「使用说明」靠 `hall:guide` 找 Markdown，
  打包后一旦 docs/ 没带进去就会打不开，而指南属于 UI 说明，跟布局一起改更合适。
- 交互：`Esc` 只关指南、不连带关掉下面的设置（`stopImmediatePropagation`，且 z-index 130 压在最上层）；
  点遮罩、点 ✕ 也能关；打开时焦点给正文，方向键 / PageDown 可直接滚。
- 自检 `help-e2e.js` 8 项：入口在顶栏且顶栏共 5 个按钮、弹窗尺寸在窗口内 / 可滚 / 8 表 47 行、
  37 个按钮名和 7 个快捷键全部覆盖、全文不出现「人格 / 记忆 / 人格包」、
  Esc 先关指南且设置仍开着、再按一次才关设置、✕ 与遮罩都能关、无渲染错误。

### 修：DSH 原生层压住弹窗（同日）
- 现象：打开工作台指南，右半边被 DSH 的白色页面盖住，弹窗只剩左半截能看。
- 原因：DSH 是 `WebContentsView` 原生视图，永远绘制在窗口自身 webContents 之上，
  DOM 的 `z-index` 再大也压不住它。之前招式库能显示，是因为它长在屏幕之外，不是靠覆盖。
- 修法：接上已有的 `hall:set-dsh-visible`，遮罩打开时 `setVisible(false)`，关闭时恢复。
- 遮罩会叠（设置 → 指南、设置 → 使用说明 → 指南），直接调绝对开关会互相踩：
  关掉上层时把 DSH 放回来，正好盖住下层的设置。改成引用计数 `suppressDsh/restoreDsh`，
  只有最后一个遮罩关掉才恢复；设置、使用说明、工作台指南、引导层四处都接进这套计数。
- 顺手补了两处漏账：`btn-open-key` 原来直接 `settings.hidden = true`，不走 `closeSettings`，
  设置那层抑制永远不还（之后再关设置 DSH 就不回来了）；现在改走 `closeSettings`。
  设置里保存地址失败时多余的那次 `setDshVisible(false)` 也删掉了。
- 兜底：窗口关闭时复位 `dshViewHidden`。否则「弹窗开着直接关工作台」再打开，
  新视图一起手就是不可见的，看起来像白屏。
- 验证：help-e2e 11 项通过，其中新增/加强的是
  `dshHiddenOk`（开指南时 `getVisible()` 为 false）、`dshBackOk`（Esc 后回到 true）、
  `stackOk`（设置+指南叠着时关指南，DSH 仍藏着、设置还在）、`unwoundOk`（再关设置才恢复）、
  `reopenOk`（弹窗开着关窗口再开，DSH 正常可见）。

### 修：睡觉视频左上角残留「豆包 AI生成」水印（同日）
- 现象：工作台左侧的睡觉画面，左上角偶尔浮出「豆包」两个字。
- 定位：水印不在右下角（那里 09:44 那版已经裁掉了），而在**左上角**，
  只出现在第 15—27 帧（约 0.6—1.1 秒），淡入淡出；循环播放时每 4.1 秒闪一次。
  所以按 0 帧、末帧、底部条带抽帧都看不到，必须逐帧扫。
- 检测方法：对 91 帧取**中位数干净底图**，逐帧做差，把差分图放大 10 倍后用 macOS Vision
  跑 OCR。原始素材能稳定读出「豆包 AI生成」，位置 x 48—252、y 34—98。
  另一条 `eat-loop.mp4` / `work-loop.mp4` 用同样方法扫描，零命中（它们的水印在右下角，已被裁掉）。
- 修法：水印带里有一条亮蓝色窗帘缝（x 150—200），用 `delogo` 会把这条竖线抹平，所以没用它。
  改成**固定 mask + 沿 x 方向的水平插值 inpaint**：mask 由 13 帧的平均差分（阈值 5）得到，
  膨胀 5px、羽化 1.2px；只对 15—27 帧生效，其余帧原样。
  水平插值天然保留竖向结构（亮窗帘缝两侧都亮，插值后仍是亮），笔画像被擦掉。
- 编码：重新编码为 720×1100 / 91 帧 / 4.128205s（沿用原始 18200000/825641 的精确帧率），
  CRF 18，无音轨。未修改的帧相对原片 PSNR 41—42dB，只有重编码损失。
- 验证：修复后重跑差分 OCR，15—27 帧全部 `NO_TEXT`（对照帧同样 `NO_TEXT`，排除误报）；
  在工作台里把播放头停到 0.72/0.82/0.92/1.02 秒分别截图，左上角干净。

---

## 2026-11-10 · P0 产品化四条（P0-1 / P0-2 / P0-3 / P0-4）

> 依据：`PRODUCT_REVIEW.md` §5 与 `ROADMAP.md` §1。P0-0（角色与素材）按约定暂停，本次不碰。

### P0-1 离线人格兜底（`src/offline-persona.js` + `renderer.js`）

- **台词与逻辑分离**：66 句台词按 7 个桶组织（morning / noon / afternoon / evening / night /
  moodLow / moodHigh / food / tired / work / praise / insult / hello / thanks / fallback / first），
  每桶 ≥4 句。挑选顺序是「意图关键词 → 明显情绪 → 时段 → 兜底」，最近说过的 14 条不重复。
  角色定稿后只替换 `TABLE`，`renderer.js` 一行不用改（`DECISIONS` D31）。
- **入口改造**：`onSend()` 在没 Key 时不再甩「先买饭卡」，而是走 `runOfflineReply()`；
  请求失败（断网 / 超时 / 5xx）同样降级到本地台词 + 状态栏提示；
  401/403 仍先给红字（那是「钥匙拿错了」，必须让人知道），再补一句台词。
- **边界**（D23）：离线对话**不写 `chat_history`**，只累计 `pet_offline_turns` 与最近台词 id，
  避免下一轮接 AI 时模型以为自己说过这些台词。情绪与好感照常结算。
- 设置页文案同步：`还没填饭卡：能聊，但只有几句本地台词；填了就能好好回答。`
- 验收：`npm test` 新增 `test/offline-persona.test.js`（11 条，含「3 轮不重复」硬判据）。

### P0-2 首启引导 + 悬停提示（`index.html` / `onboarding.css` / `renderer.js`）

- 新增 `#pet-guide`（3 步卡片）与 `#pet-hint`（悬停 800ms 的「点我」）。
  两者都跟着球走（位置写入口仍是 `applyTransform`，与 `pomo-chip` 同一套做法）。
- 样式单独放 `onboarding.css`（`style.css` 已 3700 行，不想再往里塞一次性 UI）。
- 引导卡是可交互区域（`isPointInteractive` 认它），否则「下一步」会点到桌面；
  卡片与球之间那条 12px 的缝也算可交互，避免鼠标移过去时闪一下穿透。
- 完成 / 跳过 / Esc 都会写 `pet_onboarded=1`，之后不再出现。
- 引导期间不显示「点我」（`showPetHint` 内部判断 `state.guideOpen`）。
- 验收（CDP 实测）：全新 userData 启动 3 秒后 `is-on`、step=0；
  三次「下一步」文案依次为「我是你的桌面搭档…→ 想翻钱包、改设置、看待办…→ 想让我答得聪明点…」；
  结束后 `pet_onboarded=1`；球心派发 `mousemove` 后 950ms `#pet-hint.is-on`。

### P0-3 多显示器 + 位置记忆（`main.js` / `preload.js` / `renderer.js`）

- 主进程：`pickInitialDisplay()` 按「存档 displayId → 存档几何位置最近的屏 → 主屏」选屏；
  `window.json` 存 `displayId + workArea`；`applyDisplay()` 统一负责铺窗 + 通知渲染进程。
- 热插拔：`screen` 的 `display-added / display-removed / display-metrics-changed` 都走
  `syncWindowToDisplays()` —— 窗口和当前屏对不上就重新铺，绝不留在屏外。
- 拖拽换屏：球被推出窗口边缘 28px 后，渲染进程发 `pet:handoff-display`；
  主进程用 `getDisplayNearestPoint` 判断有没有邻屏。坐标换算的关键是
  **换屏后把 `press.offsetX/offsetY` 改写成新屏坐标系下说得通的值**（右换屏 → offset=0，
  左换屏 → offset≈球宽），否则球会弹到别处。两次换屏之间 600ms 冷却。
- 托盘新增「移到鼠标所在显示器」：触控板拖不到边、副屏在上下方时用。
- 两个 `getPrimaryDisplay()` 都清掉了：`pet:get-bounds` 的兜底改成「鼠标所在屏」。
- 验收：单屏环境下 `handoffDisplay('right')` 返回 `{ok:false, reason:'no-neighbor'}`，
  球停在边上不跳；`window.json` 正确写入 `displayId=1 / workArea`。
  ⚠️ **真实双屏拖拽、拔屏回退本机无法验证**，已写进 `ROADMAP` 的待验项。

### P0-4 状态迁移 + Key 加密 + 导出/导入（`src/state-store.js` / `main.js` / `preload.js` / `renderer.js`）

- 新模块 `src/state-store.js`：同步读（preload 启动时一次性 `sendSync` 读进内存）、
  攒 120ms 合并写、墓碑（删掉的键不会被 localStorage 的旧值复活）、
  `snapshot/replaceAll` 给导出导入用。不 require electron，所以能在 `node:test` 里直接测。
- 主进程：`pet-state:read`（同步）/`pet-state:write`（200ms 合并 + `.tmp → rename` 原子写 + 0600）；
  `userData/state.json` 的键结构是 `{ version, data, removed, updatedAt }`。
- 渲染进程：`localStorage.` 全部替换为 `store.`（60 余处），`hasLocalStorage()` 保留原名
  但语义改成「有没有可持久化的 store」，避免牵动几十个调用点。
- Key：`userData/secret.bin`，主进程用 `safeStorage.encryptString` 加密（0600）。
  `readKey()` 先读加密区，读到旧明文就**顺手加密迁走并删除明文**；
  `state.json` 的迁移明确排除 `deepseek_api_key`。
- 设置页新增「换台机器」卡片：导出 / 导入人格（`chat_history / favor / pet_mood /
  pet_last_seen / pet_episodes / pet_profile / pet_todos / 深度 / 语音 / 剪贴板吐槽`）；
  不含 API Key；导入前二次确认，成功后整页 reload（逐项热更新等于把 init 再写一遍）。
- 验收（CDP 实测）：
  - `state.json` 落盘内容正确（`pet_onboarded / pet_offline_* / favor / pet_mood`）；
  - 删掉 `state.json` 重启 → `migrated=2, writeCount=1, dirty=false`，数据从 localStorage 迁回；
  - 写入明文 `deepseek_api_key` 后 reload → localStorage 明文为 `null`，
    `secret.get()` 返回原值，状态栏显示打码 Key，`secret.bin` 为二进制、权限 0600；
  - `npm test` 新增 `test/state-store.test.js`（11 条：迁移、skipKeys、墓碑、合并写、
    落盘失败重试、坏文件容错、导入覆盖）。
- 已知取舍：`secret.bin` 在系统没有钥匙串能力时（少数 Linux 桌面）退化为 0600 明文文件，
  并在终端打印警告 —— 不假装加密。

### 总计

- 新增文件：`src/offline-persona.js`、`src/state-store.js`、`src/onboarding.css`、
  `test/offline-persona.test.js`、`test/state-store.test.js`。
- `npm test`：112 → 134 条，全绿。
- 自动化冒烟（独立 userData + CDP 远程调试）：不填 Key 连聊 3 轮、三步引导走完、
  悬停提示出现、文件落盘与迁移、明文 Key 迁入加密区 —— 均有返回值记录在上文。
- **尚未由人手动点过**（`AGENTS.md` §4.1 要求）：设置页「导出人格 / 导入人格」的系统对话框只有
  「按钮存在且可点」这一级验证，真机弹窗与写盘路径待你亲手确认。

---

## 2026-11-10 · 每日小结 + 彩蛋「十连胜的那封信」

> 需求：①做每日小结；②做隐藏彩蛋 —— 猜拳十连胜后，她在对话框里说有封信，
> 用户确认后全屏弹出那张纸，先是上下三折的折叠态，点一下展开（要有纸纹和折痕）。
> 正文先不写死，等作者给稿。

### 一、每日小结

- 新增 `src/daily-summary.js`（纯函数，无 DOM，可单测）：
  `dayKey`（本地日期，不用 toISOString —— 东八区半夜会串天）、`rollDay`（跨天开新的一天并留下昨天）、
  `bump`（白名单字段）、`markFavor`（起点只写一次）、`buildSummary`（整理成 rows）。
- 渲染进程：`store` 里存 `pet_daily` / `pet_daily_prev`；挂点四处 ——
  发消息（chats）、`nudgeFavor`（好感首末值）、猜拳结算（胜负平）、待办完成（todosDone）。
- 新视图 `#view-summary`：日期 + 四条数字 + 她的评语槽位（现在是空的，`SUMMARY_COMMENT`）。
  Esc 先回聊天、再按一次才收气泡（和设置页 / 牌桌同一个心智）。
- 入口：托盘「今天的小结」；21 点之后**第一次打开气泡**时她主动问一句，一天一次。
  不挂在发消息路径上 —— 否则她会抢在回答之前先问小结，顺序是反的。
- 测试 `test/daily-summary.test.js` 11 条：本地日期、跨天、白名单、好感差值正负、
  空的一天、时长格式。其中「59 秒不该显示成 1 分钟」这条一开始没过（用了 round），改成 floor 后通过。

### 二、彩蛋：十连胜的那封信

- 触发：猜拳**玩家连胜 10 局**。连胜存在 `pet_game_streak`，输或平立即归零。
- **可达性修正**：真随机下十连胜 ≈ 1/59049（`DECISIONS` D30 算过的账）。
  所以从第 7 连胜起她让棋 —— `chooseFishHand()` 直接出被玩家克的那一手。
  实测：连胜预设为 6 后再打一拳，`game-moves` 显示「你出了[石头]，本小姐出了[剪刀]」，
  判定 `win`。看完信之后立刻恢复真随机。
- 第 10 局结束后 1.1 秒（让判定和那句不服气先站住），她收牌、切回聊天页：
  「……停。」→「十把。你赢了十把。……制作者留了封信给我……要看吗？」
  两个按钮：**给我看** / **先放着**（`appendChoice()` 新增，点完即销毁按钮）。
- 「给我看」→ 主进程开新窗口 `letter.html`：
  - 铺在**桌宠所在那块屏**的整块 bounds（不是鼠标屏、不是 workArea）；
  - **不加 alwaysOnTop('screen-saver')**（D30 点名的坑），改为打开期间 `mainWindow.hide()`，
    关掉再 `show()` —— 纸在最上面，但不会盖住系统弹窗；
  - 失败可退出：Esc / 点纸 / 点空白三条路都走 `letter:close`。
- 纸：`letter.css` 纯 CSS ——
  - 三折用 `rotateX(±180deg)` 绕折痕翻过去，折叠态只看见中折（一折高）；
  - 纸纤维是内联 SVG `feTurbulence` 噪点 + 两组错位的 repeaing-linear-gradient，没有图片素材；
  - 折痕 `.crease` 住在中折内部并被 `overflow:hidden` 裁切（第一版画在纸外，
    折叠态会在纸上方露出一条灰带 —— 像贴图，不像纸）；
  - 上下两折各自补上折痕的另一半（贴着自己边的 inset 阴影），展开后是一条完整的折痕；
  - 折叠态下缘压一枚蜡封，展开时淡出。
- 内容：`src/letter-content.js` 三段（抬头 / 正文 / 落款）。**现在是占位草稿**，
  作者原文到位后整块替换，其余文件不用动。
- 关闭后：`pet_letter_seen=1`，她补两句（「……看完了？」「他写的东西，你别太当真。」），
  之后这个彩蛋不再触发（`pet_game_streak` 继续记，但邀请只发一次）。

### 三、验证

- `npm test`：134 → **145 条全绿**。
- 实机（独立 userData + CDP）走完整条链：
  十连胜 → 递信（按钮可见、消息区自动滚到底）→ 点「给我看」→ 信纸折叠 → 点击 → 展开 → Esc →
  `pet_letter_seen=1` 且她说了后两句话 → 打开今日小结，数字为「10 胜 · 好感 +30」。
  截图在 `outputs/easter-egg-demo/`（01 递信 / 02 折叠 / 03 展开 / 04 看完 / 05 小结）。
- 修掉的两个 bug：
  1. 选项按钮加在 `appendMessage` 已经滚到底之后，所以落在可视区下面 ——
     「她问了却没给按钮」。补一次 `scrollTop = scrollHeight`。
  2. 信件窗口一开，桌宠窗口失焦、气泡自动收起，导致「看完了」两句话被说进一个关着的对话框。
     改成关闭时若气泡是收起的就先 `openBubble()`。
- 已知未做：纸不能存成本地文件；没有「她缩小淡出」的转场；双屏下的信纸位置只按桌宠那块屏，未实测。

---

## 2026-11-10 · 每日小结 + 彩蛋（第二轮，按用户反馈）

### 改了什么

| # | 要求 | 落地 |
|---|---|---|
| 1 | 小结加「工作台」一栏 | 新增 `src/hall/daylog.js`（纯函数）+ `main.js` 的 `pet-daily:hall` + 小结卡片里的工作台区块 |
| 2 | 小结每日零点自动刷新 | `renderer.js` 的 `scheduleDailyRollover()` / `rollDailyAtMidnight()` |
| 3 | 信纸背景改成桌面模糊 | `main.js` 窗口 `vibrancy: 'under-window'` + `letter.css` 透明底 + 淡雾 |
| 4 | 折叠后朝外的是纸背 | `letter.html` 中折拆成正/背两块面，`letter.css` 的 `.mid-flip` 翻面 |
| 5 | 台词不许「加戏」，她不知道信的内容 | `maybeTriggerLetter()` / `handleLetterClosed()` 全部重写那几句 |
| 6 | 触发即不可再触发 + 「其他」里可重读 | `pet_letter_seen` 提前到递信时写；`#quick-letter` → `runQuickAction('letter')` |
| 7 | 引导只在第一次打开时弹 | `maybeStartOnboarding()` 在决定弹出时就写 `pet_onboarded` |

### 顺带修的

- 三折展开后有两条横向明暗断层（每折各跑一遍整张纸的渐变）→ 纸纹抽成 `--paper-fx`，
  删掉全局渐变，明暗交给每折自己的底色；
- 折痕 34px 太宽 → 20px；
- 提示语原来钉在 `3vh`，正好被 Dock 盖住（等于不存在）→ `max(96px, 10vh)`；
- 「其他」抽屉四个按钮横排时会挤成「专注 …」→ 允许换行 + 两列；
- `buildSummary` 的星期跟着 `ts` 而不是 `day.date`，跨零点瞬间会出现「11-09 · 周二」。

### 怎么验的

独立 `--user-data-dir=/tmp/pp-v3` + CDP，真实数据（`~/.dsh` 里今天的 41 个会话）：

- 信纸：`openLetter` → 折叠态截图（纸背空白、蜡封压在折痕上）→ 点击 → `folded=false` 展开截图；
  `screencapture` 全屏截图确认背景是**桌面模糊**（不是暗幕），提示语在 Dock 之上可见。
- 彩蛋：清 `pet_letter_seen` → `maybeTriggerLetter(10)` 返回 `true` 且当场写入 `seen=1` →
  再调一次返回 `false`；气泡里出现「喏，给你的。我没拆。」+「拆开看 / 先放着」。
- 看完：展开 → 关闭 → 她说「别看我。里面写了什么，我一点都不知道。」，气泡自动重开。
- 小结：`getDailyHall()` 返回 41 个会话 / 1 个工作区；卡片渲染出三条明细 + 「还有 39 个会话」。
- 跨零点：伪造 `pet_daily` 为 11-09 并 `renderDailySummary()`（显示 11-09 / 5 行）→
  `rollDailyAtMidnight()` → 显示 11-10 / 1 行，`pet_daily_prev` 已写入。
- 引导：第二次启动 `store.getItem('pet_onboarded') === '1'`、`state.guideOpen === false`。
- `npm test`：**152 pass / 0 fail**（145 + `daylog` 7 条）。

### 仍未做

- 纸存成本地文件；双屏下信纸位置（本机单屏）。
- 「其他 → 那封信」目前对所有用户可见（不管看过没看过）。用户要求的是「再次弹出」，
  所以没有按 `pet_letter_seen` 隐藏；如果希望「没触发过的人看不到这个入口」，加一行判断即可。

---

## 2026-11-11 · 信纸背景与入口可见性（按用户给的参考图）

### 改了什么

| 要求 | 落地 |
|---|---|
| 背景模糊程度照「工作台指南」那张图 | `vibrancy` 换 `fullscreen-ui`；暗度改由 CSS 承担（均匀 0.72 + 边缘暗角）；去掉会造成亮环的单层径向渐变 |
| 没触发过彩蛋的人看不到「那封信」 | 按钮默认 `hidden`，新增 `syncQuickLetter()` 按 `pet_letter_seen` 显示 |

### 过程中查清的两件事

1. **vibrancy 只给 blur，不给 tint。** 用不同 α 的暗雾叠同一张壁纸，测出的亮度严格等于
   「壁纸 × (1−α)」，`hud` 和 `fullscreen-ui` 两种材质结果完全一样 ——
   说明系统材质自带的深浅没有参与合成。所以换材质档位压不暗，暗度只能写在 CSS 里。
2. **「信纸窗口会自己关掉」不是 bug。** 之前记的那个怪现象，这次在 `letter:close` 的 IPC
   入口打印了 `unfolded` 和页面标题，抓到 `key:Escape/Escape/27/trusted` ——
   `isTrusted: true`，是真实的键盘事件。是我调试时不断弹窗，用户自己按 Esc 关的。
   （临时加的 400ms「展开后不许马上关」守卫已按此结论撤掉，不留无用的复杂度。）

### 顺带修的（都是从截图里看出来的）

- **纸没有投影**：`.letter::after` 的 `z-index:-1` 逃到了 `.stage` 背景之后。
  给 `.letter` 加 `isolation: isolate` 把它关回内部，深色底上的纸才有「压在上面」的感觉。
- **纸周围一圈亮环**：`radial-gradient` 写成了「中心浅、四周深」，纸正落在中心，
  于是形成紧贴纸边的一圈光晕。改成均匀层 + 独立边缘暗角。
- **展开后三折像三张纸**：折痕的亮边在展开态成了发光裂缝，上下两折贴缝一侧的 inset 阴影
  又各压了一道沟，两边一叠就是硬缝。展开态压到 `opacity .32`、收掉亮边、
  去掉贴缝侧的阴影，只保留左右竖边。
- **「Esc 收好」压在纸上**：展开后纸是三折高度，底边已经到屏幕下沿附近，
  提示语留在原位就印在纸上。展开态单独下移到 `bottom: max(18px, 2.4vh)`。

### 怎么验的

- `npm test`：152 pass / 0 fail（无新增用例，纯样式与显示开关）。
- 独立实例（`/tmp/pp-v4` + `--inspect`），全屏 `screencapture` 逐版对比背景亮度：
  `under-window 0.30` → luma 149；`hud 0.34` → 140；`fullscreen-ui 0.50` → 110；
  最终 `fullscreen-ui 0.72` → **68**（参考图约 20，那是工作台本身是深色的缘故）。
- 折叠态 / 展开态各截一张全屏图（`outputs/easter-egg-demo/01`、`02`）。
- 入口显隐：`store.setItem('pet_letter_seen','0')` → `quick-letter.hidden === true`，
  抽屉里只剩 0 个多余空位；置回 `'1'` → 恢复显示。
- 抽屉布局实测无截断：四个胶囊 `scrollWidth === clientWidth === 126`。

## 2026-11-11 · 工作台缺后端的下载引导

**改了什么**
- `src/hall/backend-meta.js`（新）：后端名字、官网下载页、`allowedHosts` 白名单都只在这里写一次。
- `src/hall/main.js`：`ensureDshServer()` 找不到命令时不再一律报错 ——
  填过地址就直接连（服务可能在另一台机器上），从没配过才是 `missing`；
  新增 `hall:open-backend-download`（`shell.openExternal` + 失败写剪贴板）和 `hall:recheck-backend`（重探，不重启）；
  `hall:get-config` 下发 `backend` 字段，渲染层不硬编码名字。
- `src/hall/preload.js`：暴露 `openBackendDownload()` / `recheckBackend()`。
- `src/hall/index.html` + `style.css`：占位页按钮包进 `.ph-actions`，加 ghost 次要按钮 `.ph-btn--ghost`。
- `src/hall/renderer.js`：`applyDshStatus` 增 `missing` 分支（文案 + 两个按钮），
  `phBtn` 按 `dataset.mode` 分派「打开设置 / 打开下载页」，`phBtn2` 走重探并给 2 秒「正在检查…」。

**怎么验的**
- 先核实链接再动手：`dsh-latest-macos-arm64.dmg` 200 / 269 MB、`macos-x64.dmg` 200、
  `windows-x64.exe` 200 / 293 MB、`windows-arm64.exe` 404；`www.deepseek.com/download` 200 且正文有 DSH 桌面端与 macOS 13+ 要求。
- 起测试实例（`--user-data-dir=/tmp/pp-hall --remote-debugging-port=9335`），用 CDP 调 `petAPI.openHall()` 打开工作台；
  本机装了 dsh 会直接 ready，所以强制 `applyDshStatus({status:'missing'})` 看占位页。
- 文案与按钮：`ph-title` = 「这半边需要一个会话工具」，`ph-btn` = 「下载 DSH」（`dataset.mode='download'`），
  `ph-btn-2` 可见、文案「我已安装，重试」。
- 点下载：`window.hallAPI.openBackendDownload()` → `{ok:true, url:'https://www.deepseek.com/download'}`，系统浏览器正常拉起。
- 点重试：`body.dataset.dsh` 从 `missing` 变 `ready`，`#placeholder` 隐藏，按钮文案复位。
- `npm test` 152 pass / 0 fail；`node --check` 四个改动文件均通过。
- 清理：停测试实例、删 `/tmp/pp-hall`、确认无残留 `dsh web --no-open` 进程。

**已知局限**
- 本机装了 dsh，`missing` 只能靠强制注入状态验证，没有端到端跑过「全新机器没有 dsh」的完整启动路径。
  逻辑分支很短（`!bin && !manual`），风险低，但真机分发前建议在一台没装过的 Mac 上过一遍。

## 2026-11-11 · Windows 适配与 CI 出包

**背景**：macOS 上打 NSIS 安装器需要 wine，本机没有、也不打算装。
改为 GitHub Actions 的 `windows-latest` 出包，产物回本地发给对方。

**代码适配（4 处，都是 Windows 上会静默出错的）**
- `app.setAppUserModelId('com.katzegott.promptpet')`：不设的话 toast 显示成 `electron.app.Electron`，
  点击通知也拉不起窗口。值必须与 `build.appId` 一致。
- 系统通知补 `icon`：Windows toast 用这个图标，macOS 忽略。
- `hall/main.js` 的 hook 在 Windows 走 `cmd.exe /d /s /c`：原来固定 `spawn(process.env.SHELL || '/bin/sh', ['-lc', …])`，
  Windows 上没有 `/bin/sh`，直接 ENOENT。
- `workspaces.sessionKey` 去掉 `path.resolve`：它是平台相关的，Windows 上把 `/Users/...` 解析成 `C:\Users\...`，
  同一个工作区算出两个 key，会话数永远读成 0。改为纯字符串归一化，macOS 结果不变。

已确认不需要改的：`setIgnoreMouseEvents(true, { forward: true })` 在 Electron 45 的 d.ts 里标了
`@platform darwin,win32`，动态穿透在 Windows 上成立；快捷键本来就是 `Control+Alt+P/H/Q`；
托盘尺寸与字体已有 `IS_WIN` 分支。

**CI 三次才通过**
1. 第一次：`workspaces.test.js` 的「会话目录名按 DSH 规则转义」在 Windows 上失败 —— 就是上面那条 `path.resolve`。
2. 第二次：测试全绿、两个 exe 都打出来了，最后一步 `⨯ GitHub Personal Access Token is not set` ——
   CI 环境下 electron-builder 会隐式 publish。
3. 第三次：加 `--publish never`，success。

**产物（都在工作区 `outputs/`）**
- `Prompt-Pet-0.2.0-setup-x64.exe` 123 MB（NSIS，可选目录、建快捷方式）
- `Prompt-Pet-0.2.0-portable-x64.exe` 113 MB（免安装）
- `Prompt-Pet-0.2.0-arm64.dmg` 115 MB（macOS，本机打）

**局限**：没有 Windows 机器，exe 只验证了「CI 构建成功 + 产物解出」，
没实际双击运行过。首次真机测试要重点看：托盘图标、点击穿透、工作台能否拉起 `dsh`。

## 2026-11-11 · 修「装了 DSH 也连不上」（0.2.1）

**报障**：Windows 用户截图 —— 诊断里「dsh 路径：未找到」「服务状态：missing」，
但「凭证文件：已就绪」，路径框里填着 `C:\Users\lenovo\Documents\deepseek-harness`。
他的结论是「登录了也连不上」，实际是桌宠根本没找到 dsh。

**两个根因**
1. `hall:set-dsh-bin` 要求 `isFile()`，用户填目录 → 被拒 → 配置没保存。
2. `resolveDshBinary` 只查几条硬编码路径 + PATH，没有 `where dsh` 兜底。
   目录里有什么也不管 —— 而 dsh 恰好藏在 `resources\runtime\cli\bin\` 这种深处。

**改法**
- 新增 `src/hall/dsh-locate.js`：四级兜底（手填 → 已知安装位 → PATH → 系统命令），
  目录递归深度 3 / 最多 300 个目录，跳过 `node_modules`、`dist`、`.git` 等。
- `main.js` 的 `resolveDshBinary` 变薄，只做 60 秒缓存 + 日志；
  `reconnect` / `restart-dsh` / `recheck-backend` / `set-dsh-bin` 都会清缓存。
- `set-dsh-bin` 接受目录；Windows 上拒绝 `.ps1`（spawn 起不来）；保存后立刻解析并回报。
- 诊断新增「dsh 来源」，`diagnostics.SOURCE_LABEL` 给中文说明。
- 前端 placeholder 从 `/usr/local/bin/dsh` 改成「dsh 可执行文件，或 DSH 的安装目录」，
  目录命中时 toast 说「已在这个目录里找到 dsh」。

**mac 版同样问题**：Finder 启动的 Electron 不继承终端 PATH，nvm/pnpm 装的 dsh 找不到。
第 4 级用 `zsh -lc 'command -v dsh'` 兜底。

**怎么验的**
- `npm test` → 162 pass（新增 10 条，含 Windows 目录结构、PATH 命中、兜底落空）
- 本机实测：自动查找命中 app 内的 dsh；填 `/Applications/DeepSeek Harness.app` 命中 `configured-dir`
- `npm start` 起一次，托盘 / 快捷键 / 渲染进程就绪，无异常
- 局限：Windows 端只有 CI 构建，运行时行为仍需真机确认

## 2026-11-11 · 修「用量有、工作台看不到 DSH 窗口」（0.2.2）

**报障**：Windows 用户能看到 DSH 用量，但笔记本屏幕区域是空的。用量来自主进程
直接读 DSH 的 HTTP 接口，与视图无关 —— 所以这条恰恰证明服务是好的，问题在原生视图。

**改动**
- `applyDshBounds()` 接管可见性：`dshViewHidden` 或没有矩形时置 `{0,0,0,0}`，
  否则设回 `lastBounds`；不再调用 `setVisible()`（Windows 上反复切会停止绘制）。
- `hall:set-dsh-visible` 只改标志 + `applyDshBounds()`。
- 新增 `requestDshBounds()`：视图创建后、窗口 `show` 时各问前端要一次矩形；
  preload 暴露 `onRequestBounds`，前端用 `scheduleBounds` 回应。
- `lastLoadError` 记录 `did-fail-load`，诊断里显示。
- 诊断新增「视图」行（`diagnostics.describeView` + 前端 `diagViewLabel`）。

**怎么验的**
- `npm test` → 163 pass（新增 describeView 用例）
- macOS 实测：启动后按 ⌃⌥H 打开工作台，笔记本屏幕里正常渲染 DSH 页面（截图确认）；
  dsh 由 `candidate` 级找到（app 内置 CLI），无手填路径
- Windows 端只有 CI 构建，真机待确认；若仍空，诊断「视图」一行会直接指出
  是「没有位置」「尺寸异常」还是「加载失败」——
  这一条是本次特意加的，下一次报障不必再猜

## 2026-11-11 · 0.2.3：Windows 装了 DSH 仍提示没装

- 现象：用户在设置里登录成功（浏览器显示「登录成功」），工作台右侧仍是
  「这半边需要一个会话工具 / 下载 DSH」——不是空白，是 `missing` 状态。
- 根因：`expandCandidates` 的 Windows 候选只拼了 `dsh.cmd`，而官方桌面端
  装的是 `resources\runtime\cli\bin\dsh.exe`，四级兜底里的「已知安装位置」
  等于没覆盖安装包用户。
- 改：候选同时试 `.exe`/`.cmd`/`.bat`；新增 `expandCandidateDirs`，
  扫 `Programs` / `Program Files` 下名字含 deepseek|dsh|harness 的目录，
  安装目录改名也能命中（source=`candidate-dir`）。
- 诊断「dsh 来源」未找到时补「已试 N 处」，下次报障可判断是没装还是找错。
- 实测：`npm test` 166 pass；mac 上 `resolveDshBinary({})` 仍 `candidate` 命中
  `.app` 内 CLI（tried 1）。Windows 待用户真机确认。

## 2026-11-11 · 0.2.4：三处遮挡

- 现象：① 本地用量卡被横切一块；② 招式库抽屉下半截被压住；③ 通知卡底部被盖。
- 根因：`WebContentsView` 是原生图层，永远在渲染层之上；原来只有设置/引导/
  说明三个面板会 `suppressDsh()`，用量、通知、招式库都没有。
- 改：
  - 新增 `trackOverlay(el)`：用 MutationObserver 盯 `[hidden]`，自动
    suppress/restore；同一帧里多次变化合并成一次判断，避免视图闪一下。
    挂在 `#notice-pop`、`#usage-pop` 上。
  - 招式库不走隐藏：`sendBounds()` 里按抽屉上沿裁剪视图高度，
    屏幕保持可见，抽屉不再被压住。
  - `.notice-pop` / `.usage-pop` z-index 55 → 85，高于抽屉的 70。
- 实测（macOS，CDP 驱动工作台）：三个浮层分别打开截图，均完整无切口；
  抽屉打开时屏幕仍显示 DSH；`npm test` 166 pass。
- Windows 待真机确认。

## 2026-11-11 · 0.2.5：用量 / 通知 / 招式库改成独立小窗口

- 现象：打开这三处页面时，DSH 里正在跑的对话会中断；
  `hall-notices.json` 里堆了一批「DSH 页面崩溃，正在重连…」。
- 根因：DSH 是 `WebContentsView`，原生图层永远压在 HTML 之上。旧实现用
  `setBounds({0,0,0,0})` 表达"隐藏"，而 Chromium 会因此停掉那块合成 surface，
  页面里正在走的请求/对话就被掐断——不是崩溃，是我们自己把它藏没了。
- 改：
  - 新增 `src/hall/panels.js` + `src/hall/panel/`：用量、通知、招式库各自是
    独立 `BrowserWindow`（`parent`=工作台、无边框、透明、不可移动、
    `skipTaskbar`、三者互斥）。系统层级天然盖在原生视图上，不用动视图。
  - `main.js`：`applyDshBounds` 里的隐藏改成 `detachDshView()` /
    `attachDshView()`（`removeChildView` / `addChildView`），视图只是离开窗口，
    `webContents` 照常跑，对话不中断。
  - 新增 `hall:open-panel` / `hall:close-panel` / `hall:panel-close`；
    工作台 `resize`/`move` 时 `repositionAll`，`closed` 时 `closeAll`。
  - 招式库取消"打开时笔记本屏幕上移"，改为从屏幕下方抽出：横向对齐
    **笔记本屏幕区域**（`dsh-slot` 的 x/width，不是整个工作台——左边还有
    笔记本栏），底边贴工作台底边，顶边 = 屏幕区域顶部 + 屏高 × 56%。
- 实测（macOS，CDP 驱动）：工作台 contentBounds `1360×803`，招式库弹窗
  实际 `{x:713, y:436, w:715, h:434}`，左右边与 DSH 屏幕对齐；内容区
  `scrollHeight 1537 / clientHeight 386` 可正常滚动；反复开关后
  `hall-notices.json` 无新增崩溃（最后一条停在 22:24，本轮操作 22:47—22:48）；
  关闭后 DSH 视图完整恢复；`npm test` 166 pass。
- 待 Windows 真机确认：透明 + `parent` 子窗口 + `skipTaskbar` 的表现
  （Windows 上 `roundedCorners` 与透明窗口阴影无效，视觉会略糙，功能不受影响）。

### 2026-11-11 补：设置 / 指南打开时收起招式库

招式库是独立窗口（系统层级），会盖在设置抽屉和使用指南上面。改成：

- `openSettings` / `openGuide` / `openHelp` 开头先 `closePlays()`；
- 反过来也堵上：`openPlays` 开头先关掉已打开的遮罩（⌘J 能绕过遮罩直接开抽屉）。

实测（CDP 驱动，macOS）：抽屉开着点顶栏问号 → 抽屉窗口消失、指南完整；抽屉开着点设置 →
窗口消失、设置表单完整；设置开着按 ⌘J → 设置关闭、抽屉打开（`settingsHidden:true`）。
`npm test` 166 pass。

### 2026-11-11 补：快捷键文案按平台显示

问题：指南、命令面板、顶栏按钮 title、桌宠输入框提示里全是 ⌘ ⌃ ⌥ ⇧，
Windows 用户看不到 Ctrl / Alt，对着说明按不出来。

改：

- 新增 `src/shared/platform-keys.js`：`toPlatformKeys()` 把 mac 符号换成
  `Ctrl+ / Alt+ / Shift+`（先处理「⌘/Ctrl」双写，避免变成 `Ctrl+Ctrl`），
  `localizeShortcuts()` 遍历 DOM 文本节点和 `title` 属性做一次性替换。
- 两个 preload 暴露 `platform`（读 `process.platform`，可用 `PET_FORCE_PLATFORM`
  覆盖，只为调试）；两侧 renderer 据此决定是否替换。
- 静态文案（指南表格、顶栏 title、桌宠窗口提示）在脚本末尾统一替换；
  命令面板 hint、专注布局 toast、指南正文（从 md 渲染）在生成处替换。
- 新增 5 条单测覆盖替换规则（含 `⌘/Ctrl` 边界）。

实测：

- `PET_FORCE_PLATFORM=win32` 起实例：指南显示 `Ctrl+J` / `Ctrl+,` / `Ctrl+Shift+F`，
  顶栏 title 为「招式库（Ctrl+J）」，命令面板为 `Ctrl+1/2/3`、`Ctrl+R`、`Ctrl+Shift+F`，
  桌宠输入框为「↩ 换行 · Ctrl+↵ 发送」；两个窗口遍历文本与 title，mac 符号残留 0。
- 正常启动（darwin）：仍显示 `⌘J` / `⌘,` / `⌘⇧F`，未被误替换。
- `npm test` 171 pass。

注意：按键盘的功能本来就兼容两平台（`e.metaKey || e.ctrlKey`），这次只改显示。
Windows 上 `Ctrl+Alt+P/H/Q` 是全局快捷键，个别输入法会占用 `Ctrl+Alt` 组合，
真机若发现冲突再议。

### 2026-11-11 0.2.5 出包

内容：设置页白块修复 + 0.2.4 之后的三项改动（独立小窗口 / 招式库从下方抽出 /
快捷键文案按平台显示）。

设置白块：`fitSettingsHeight()` 原来只压视图（max-height 230～280px），气泡在放大态
却是固定 86vh（745px），多出来的部分就是那块白底。现在视图 `flex: 1 1 auto` 撑满
气泡，气泡高度统一交给 `reflowBubble()` 的 `--bubble-fit-h`。

实测（macOS，本机）：

- 放大态点齿轮进设置：inner 745.6 / 视图 683.6 / 滚动区 631，内容 684 → 无空档，
  底部只差 padding（截图 `.deepworks/tmp/p-settings-fix-s.png`）。
- 手动把 `--bubble-fit-h` 压到 352：inner 352 / 视图 290 / 滚动区 239，
  设置区跟着气泡一起缩，不再留白。
- 默认态（--bubble-h auto）同理，气泡被 `--bubble-max-h` 卡住后视图撑满。

出包：

- `npm run pack` + `npm run dist` → `dist/Prompt-Pet-0.2.5-arm64.dmg`（115 MB）。
  挂载校验：版本 0.2.5、appId `com.katzegott.promptpet`、含 `src/shared/platform-keys.js`。
- CI `build-windows` 跑 commit `c4e621c` 成功（2 分 42 秒），
  产物 `Prompt-Pet-0.2.5-setup-x64.exe`（122.7 MB）。
- Release `v0.2.5` 已发布，两个安装包都挂上；顺手删掉 electron-builder 多建的
  空 draft（只有一个 blockmap 的那个）。
- 本地留档：`outputs/Prompt-Pet-0.2.5-arm64.dmg`、`outputs/Prompt-Pet-0.2.5-setup-x64.exe`。

### 2026-11-12 dsh 接入链路复查（Windows 静态 / macOS 实测）

用户反馈「dsh 自检测好像没用」。分两路查：Windows 只能静态审 + 单测，macOS 直接跑。

先纠正一个前提：上一轮加的修复**没有发到用户手上** —— push 时 GitHub token 已失效
（401），0.2.6 没出包。用户装的是 0.2.5，里面仍是旧探测逻辑，所以"看不到变化"是必然的。

macOS 实测（本机 DSH 0.2.2-rc.1）：

- `resolveDshBinary()` 命中 `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`，0ms，source=candidate。
- 手动跑 `dsh web --no-open --port 0`，输出 `dsh web: http://127.0.0.1:50837/?token=…`；带 token 请求 303，不带 token 401 → 鉴权链路正常。
- `PET_HALL_AUTO=1 PET_HALL_SHOT=… electron .`：日志依次出现
  `[Hall] dsh 路径（candidate）` → `[Hall] 启动 DSH` → `[Hall] DSH 已就绪`，4.5 秒后截图右侧已渲染出 DSH 主界面。
  **结论：mac 侧接入没有 bug**（2.2 秒那张黑图只是 SPA 没加载完，已把调试截图延迟改成 4.5 秒）。

Windows 静态审查，找到两个真问题：

1. `expandCandidateDirs` 有 `if (!isWin) return []`，mac 完全没有目录兜底；Windows 则漏了
   `%LOCALAPPDATA%`/`%APPDATA%` 根（上一轮已补）。`findInDir` 深度 3 不够第 4/5 层（已改 5）。
2. `spawn('cmd.exe', ['/c', bin, ...args])` 对含空格的 `.cmd` 路径不可靠 —— cmd 会剥掉
   首尾引号再按空格拆词。`C:\Program Files\...` 必挂。改成 `/d /s /c ""<cmd>" "<arg>"…"`
   + `windowsVerbatimArguments: true`（`src/hall/cmd-shim.js`，有单测）。

3. 新增注册表兜底：读 `HKCU\Software\DeepSeekHarness\Command` 的 `Directory`
   （依据是 DSH 自带的 `runtime/cli/command-path.ps1`，它把命令目录写在这个 key 下，
   并且该目录里一定有 `dsh.cmd`）。再用 `HKCU\Environment` 的最新 PATH 重扫 ——
   进程启动后 PATH 不会跟着系统更新，这是「装完 DSH、桌宠早就开着」时查不到的根因之一。

测试：183 pass / 0 fail（新增 cmd-shim 4 条、darwin 目录扫描 1 条、reg 解析 3 条、
LOCALAPPDATA 根 / 深度 / tried 明细 / 进程探测各 1 条）。

遗留：Windows 真实安装路径仍待用户机器确认（`(Get-Command dsh).Source`）。

### 2026-11-12 0.2.6 出包（本地直发，未走 GitHub）

用户要求先不上传 GitHub，直接给安装包。

- `version` 0.2.5 → 0.2.6，CHANGELOG 的 `[未发布]` 段落改为 `[0.2.6] - 2026-11-12`。
- macOS：`npm run pack` + `npm run dist`，产出 `Prompt-Pet-0.2.6-arm64.dmg`（115 MB）。
  挂载校验：`CFBundleShortVersionString=0.2.6`、`CFBundleIdentifier=com.katzegott.promptpet`、
  asar 内含 `src/hall/cmd-shim.js` 与 `src/shared/platform-keys.js`。
- Windows：本机没有 wine，`--win nsis` 默认走 rcedit 会失败。改用
  `-c.win.signExecutable=false`（只跳过签名，保留图标与版本信息；electron-builder 26 的
  rcedit 是跨平台二进制，不需要 wine）。产出 `Prompt-Pet-0.2.6-setup-x64.exe`（123.5 MB）。
  校验：安装器 PE 元数据含 `ProductName=Prompt Pet`、`FileVersion=0.2.6`、`CompanyName`；
  `win-unpacked` 的 `Prompt Pet.exe` 同样带元数据；asar 内新文件齐全。
- 两个包都复制到 `outputs/`（会话产物目录）直发，不走 Release。

### 2026-11-12 DSH 账号登录 422 定位（真机反馈：浏览器登录回来报 HTTP 422）

现象：Windows 用户在浏览器完成 DSH 授权后回到工作台，界面显示 `HTTP 422`，
只能改装 API Key 才可用。

排查路径（没有靠猜，直接问平台）：

1. 先读我们自己的实现 `src/hall/dsh-login.js`：auth_init → 浏览器授权 → 本地
   `127.0.0.1:<随机端口>/oauth/callback` 收 code → auth_exchange 换 token。
2. 读 DSH 官方实现（`app.asar` 里的 `dsh-deepseek-account-platform`）对比字段，
   发现两边 `auth_init` / `auth_exchange` 的 body **完全一致** —— 说明不是字段名写错。
3. 但官方在 `dsh-deepseek-account` 里有一组 `platformClientHeaders`：
   `x-client-bundle-id` / `x-client-platform` / `x-client-version` /
   `x-client-locale` / `x-client-timezone-offset`。我们一个都没发。
4. 直接对平台做对照实验（假参数，不涉及任何账号）：
   - `auth_init` 不带这批头 → **200**（初始化不校验）
   - `auth_exchange` 不带 → **422**，body：`{"detail":[{"loc":"header.x-client-platform"}]}`
   - 只补上这批头，同样的假 code → **200**，`biz_msg: INVALID_CODE`

结论：422 = 缺请求头。和 Cookie、partition、OAuth 回调、Origin/Referer 都无关
（这是我们主进程 `fetch` 发的请求，压根不经过页面，DevTools 的 Network 里看不到）。

修复：
- `dsh-login.js` 新增 `clientHeaders()`，照抄官方取值（桌面端 `desktop-win` /
  `desktop-mac`，其余 `web`；时区偏移用「相对 UTC 的秒数」）。
- `platformCall()` 现在解析错误响应体，`describeHttpError()` 会把
  `detail[].loc` 拼进消息，缺哪个字段直接可读。
- 顺手补了排查设施：工作台诊断区「DSH 开发者工具」按钮 + DSH 视图内
  `F12` / `Ctrl+Shift+I`（mac `⌘⇧I`）。

测试：187 pass / 0 fail（新增 `test/dsh-login.test.js` 4 条）。
实测：用修好的 `clientHeaders()` 真发 `auth_init` → 200 且拿到 `authorize_url`。

### 2026-11-12 macOS「已损坏，无法打开」真因（0.2.5 用户反馈）

截图报错：`"Prompt Pet" 已损坏，无法打开。你应该推出磁盘映像。`
（dmg 名 `Prompt-Pet-0.2.5-arm64.dmg`，微信下载）

查证（直接对 0.2.5 / 0.2.7 的 dmg 做签名校验）：

```
codesign -dv --verbose=4  → Identifier=Electron
                            flags=0x20002(adhoc,linker-signed)
codesign --verify --deep --strict
  → code has no resources but signature indicates they must be present
```

结论：**不是"没打签名"，是签名和内容不匹配**。

- `mac.identity: null`（本机无开发者证书）让 electron-builder 跳过重签；
- app 里那个可执行文件仍是 Electron 出厂的 linker-signed 版本，Identifier
  还是 `Electron`；
- 我们把 app.asar、Info.plist、图标写进去之后，签名覆盖的内容变了，
  codesign 判定签名无效；
- Gatekeeper 对"签名损坏"给的是最狠的文案「已损坏」，连
  「仍要打开」的入口都没有，用户只能"推出磁盘映像"。

修复（0.2.8）：新增 `scripts/after-pack.js`，打包结束时做一次 ad-hoc 重签
（`codesign --force --deep --sign -`），并当场 `codesign --verify --deep --strict`。
实测新 dmg：verify 通过、`Identifier=com.katzegott.promptpet`、`flags=0x2(adhoc)`。
这不会让 Gatekeeper 完全放行（那需要 Developer ID + 公证），但报错从
「已损坏」降级为「无法验证开发者」，用户在「系统设置 → 隐私与安全性」
可以放行。

老版本用户自救：拖进「应用程序」后执行
`xattr -cr "/Applications/Prompt Pet.app"`，再打开。

### 2026-11-12 工作台看不到桌面版新加的模型 / 插件（profile 隔离）

现象：用户在 DSH 桌面版里加了两个模型（moonshotai-cn、智谱 GLM）并装了若干插件，
Prompt Pet 工作台里的 DSH 完全看不到，点「重启服务」也没用。

查证：

```
dsh --profile desktop web --no-open --port 0
→ error: profile "desktop" is managed exclusively by the Electron application
```

- 桌面版 = `~/.dsh/profiles/desktop`：`package.json` 的 `dsh.profile.bundles`
  有 11 个 bundle、13 个插件依赖（dshmarket / dsh-context / boot-suite /
  whale-widget / media-gen / …），`cordis.patch.yml` 里配了 `llm-pi-ai` 的
  providers（moonshotai-cn、glm 全家桶）和 `agent-default-model`。
- 工作台跑的是 `dsh web` = `~/.dsh/profiles/web`：bundles 只有
  `dsh-base` + `dsh-web-app`，`dependencies` 为空，patch 只有主题/横幅。
- 官方明确禁止 CLI boot `desktop` profile（上面的报错），所以「刷新」不可能跨过去。

处理（已在本机执行，非代码改动）：
1. 备份 web profile → `.deepworks/tmp/web-profile-bak`
2. `web/package.json` 的 bundles/dependencies 对齐 desktop
3. `dsh plugin --profile web install`（1m11s，102 个包）
4. `web/cordis.patch.yml` 合并 desktop 的配置（保留 web 的 ui-theme=dark）
5. 实测 `dsh --profile web --no-open --port 0`：303 带 token / 401 不带，
   插件日志正常（billion-context、chat-wallpaper 等加载）

注意：这是"复制"不是"引用"，桌面版以后再加模型/装插件，需要重新同步一次。

### 2026-11-12 工作台「同步桌面版配置」（0.2.9）

把上面那次手工同步做成按钮：`src/hall/sync-profile.js`。

- `splitPatchBlocks()`：只认行首 `- id:`，块内原样保留，不解析 YAML
  （避免把 `!!js` 之类的标记吃掉，也不引第三方依赖）。
- `mergePatch()`：桌面版为基准，工作台独有条目（如 ui-theme=dark）追加在后；
  同 id 以桌面版为准——模型是在桌面版加的，那边才是真相。
- `buildProfilePackage()`：bundles 去重、依赖照搬，name 固定 `dsh-profile-web`。
- 每次同步先备份到 `profiles/web/.sync-backup/<时间>/`；`dsh plugin --profile web
  install` 失败时整段回滚。
- 主进程先 `stopDshServer()` 再改 node_modules（安装会替换目录），
  完事不管成败都 `ensureDshServer()` 重新拉起。

实测（本机真实 profile）：备份 → 合并 → 安装 → 完成，0.4s（依赖已装，幂等）；
返回「已同步 11 个 bundle、13 个插件依赖」。测试 193 pass（新增 6 条）。

### 2026-11-12 语言统一 + 环境音换实录（0.3.0）

语言：`CHARACTER.md` 定的是白熊娘（搭档、不撒娇、句子短、无鲸鱼元素），
但代码里还留着鲸鱼娘那套 —— 离线台词 66 句、`SYSTEM_PROMPT`、好感度四档、
问答/引导/托盘/气泡标题。全部重写；情绪词表去掉「大肥鱼 / 白米饭」。
`offline-persona.js` 的桶名与 id 语义不变，renderer 逻辑一行没动。

环境音：原来是 filtered noise + LFO 合成。换成 moodist 的实录素材
（同目录 README 有来源与许可标注），ffmpeg 做了响度归一（-21/-22/-24 LUFS）
与单声道压缩，总 1.2 MB。

两个坑记一下：
1. hall 是 `loadFile` 的 file:// 页面，`fetch` 读不了本地文件；
2. `<audio>` 接 `createMediaElementSource` 在 file:// 下会被判 CORS 零输出（静音）。
   所以改成主进程 `fs.readFileSync` 经 IPC 回传字节，渲染层 `decodeAudioData`。

实测：4 个音源全部解码成功（21.8s / 60s / 9.5s / 60s），RMS 0.029—0.068，
说明不是静音且响度接近。测试 193 pass。

### 2026-11-12 macOS 钥匙串弹窗 + 启动无响应（0.3.1）

用户在 0.3.0 截图里有三个叠在一起的框：Gatekeeper 两个（未公证，属预期）、
外加一个「应用没有响应」。第三个不是 Gatekeeper 造成的。

真凶：`safeStorage` 在 macOS 把密钥存 Keychain，ACL 绑定签名；ad-hoc 每次打包
都变，于是每次启动都要输登录密码。而启动路径 `refreshKeyStatus()` → `readKey()`
→ `ipcRenderer.sendSync('pet-secret:get')`，主进程卡在等密码，渲染进程同步阻塞，
macOS 就报「启动无响应」。

改：`secret-store.js`（AES-256-GCM + PBKDF2 of IOPlatformUUID），Windows 保留 DPAPI；
新增 `pet-secret:has`（只 stat）；启动用 light 模式不解密；旧密文迁移到新格式。
测试 201 pass。
