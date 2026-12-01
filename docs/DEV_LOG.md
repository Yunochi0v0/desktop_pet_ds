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

### 2026-11-17 模型中心：多模型 / 多供应商 / 分模型人格

用户要求把「填 API Key」改成「切换模型」，并让每个模型的人格、情感、记忆独立。
六项口径已确认，写进 `PLAN_MODEL_CENTER.md` 与 `DECISIONS` D52—D59。

改了什么：
- 新增 `src/model-registry.js`（纯逻辑：条目规范化、校验、立绘回落）与
  `src/model-store.js`（models.json + 立绘复制，原子写 0600）。
- 新增 `src/ai-gateway.js`：请求体拼装、余额解析、错误文案；
  聊天 / 记忆整理 / 意图解析 / 招式推荐全部改走主进程 `ai:complete`。
- `secret.bin` 升级为多条目（`{v:2, entries:{...}}`），旧单 Key 自动迁到 `model:ds`。
- 渲染层存储键走 `model:<id>:` 命名空间；旧键幂等迁到 `model:ds`。
- 设置页「API Key」卡片 → 「模型」卡片 + 「管理模型」按钮；
  「换台机器」人格卡片移入模型中心。
- 新增独立窗口 `model-center.html/js/css` + 专用 preload：
  切换 / 添加 / 编辑模型、Key、token、温度、余额网址、人格、三档立绘上传。
- 余额改由主进程按供应商解析；自定义可填 `balanceUrl`，不填显示「不支持」。
- 工作台人格面板新增「从桌宠模型导入」（快照写入 `.pet/persona.md`）。
- Kimi / GLM 三档待机图落到 `src/assets/models/`。

怎么验的：
- `npm test` 229 pass（新增 `model-registry` 12 项、`model-store` 7 项、
  `ai-gateway` 9 项）。
- `PET_MODEL_CENTER_AUTO=1 npm start`：模型中心窗口打开，列表/表单/立绘区
  文本与交互元素齐全，无渲染层 console error。
- `PET_HALL_AUTO=1 npm start`：工作台正常拉起 DSH，人格区无报错。
- 实查 `userData/models.json`：只有配置，无 Key；`secret.bin` 100 字节；
  旧键已迁出 `model:ds:chat_history` / `favor` / `pet_mood`。

未验（需要真人点一遍）：
- 真实模型添加 / Key 保存 / 聊天 / 余额（需要用户自己的 Key 与网络）；
- 三档立绘上传后的实际显示；
- 工作台导入人格后的 AGENTS.md 内容（需要选定工作区）。

---

## 2026-11-17（晚）· 内置 Kimi / GLM 条目与人格

改了什么：
- 新增 `src/model-presets.js`：DS / Kimi / GLM 三条预置，含 Kimi 与 GLM 的完整
  `persona`（≤8000 字）和 6 句 `offline` 台词。文案来源是
  `~/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md` §5.2.1 / §5.2.2 / §5.2.3。
- `model-store.load()`：首次启动落三条；老 `models.json` 只补缺失条目，
  写 `presetsSeeded: 1`，之后不再重复补。
- `model-registry.normalizeModel()` 新增可选 `offline`（≤24 句、每句 ≤160 字）。
- 渲染层 `pickOfflineLine()`：当前模型带 `offline` 时优先用它，
  不再冒出白熊娘台词；跨模型用完后随机复用，尽量不连续重复。
- 模型中心无需改代码：三条条目自动出现在列表里，Kimi / GLM 显示
  「未配 Key」，填 Key 即可切换使用。
- 文档：`PLAN_MODEL_CENTER` 增 §3.1.1 / §8.1 与两条验收；`DECISIONS` 增 D60。

怎么验的：
- `npm test` **238 pass**（新增 `test/model-presets.test.js` 7 项：
  首装三条、老文件补条目不覆盖、只补一次、人格关键约束、GLM 不是狐娘、
  预置可通过校验、立绘按月/档回落）。
- 真实 userData 启动前只有 `ds`；跑一次 `npm start` 后变成
  `ds / kimi / glm`，`presetsSeeded: 1`，DS 的名称与温度未被改动。
- `PET_MODEL_CENTER_AUTO=1 npm start`：列表出现 Kimi（Moonshot ·
  kimi-k2-0905-preview）与 GLM（智谱 · glm-4.6），均标「未配 Key」，无 console error。
- 备份：改动前 `models.json` 已存到 `.deepworks/tmp/models.json.bak-*`。

未验（需要真人点）：
- 切到 Kimi / GLM 后的实际立绘与聊天口吻（需要先填对应 Key）。
- DS 人格未动，仍是现有白熊娘 `SYSTEM_PROMPT`；设计稿里的「蓝发鲸鱼娘」是另一版，
  本轮没有覆盖 DS 文案。

---

## 2026-11-17（深夜）· 桌宠模式去白熊娘 + 角色名跟随模型

改了什么：
- `SYSTEM_PROMPT` 改回 DS：蓝发、鲸鱼鳍耳、鲸鱼尾、深蓝白女仆裙、鲸鱼徽章；
  动作描写从耳朵/围巾改为鳍耳/尾巴/湿发。语气与输出约束未动。
- `offline-persona.js` 替换 8 句带围巾/耳朵的台词与 1 个「蠢熊」关键词；
  `first-3` 的「站到长毛」改为「站到潮汐都停了」。
- 气泡标题三处、设置页模型卡片 meta、待办旁白署名全部改走 `characterName()`；
  角色名按 `artTemplate` 映射 DS/Kimi/GLM，自定义立绘退回条目 `name`。
- `.todo-say::before` 改为 `attr(data-who)`，署名由 JS 写入。
- 托盘 tooltip `Prompt Pet · 白熊娘` → `Prompt Pet`。
- 未配 Key 时输入框提示改为「未配 Key · 现在是离线台词」；
  切换成功提示 2.5 秒后自动回到这个常态提示。
- `docs/CHARACTER.md` 整篇重写（DS / Kimi / GLM 三角色卡 + 命名规则 + 自检清单）。
- `DECISIONS` 增 D61；`PLAN_MULTI_CHARACTER` §1.1 / §4-D / §7 标注执行完毕。

怎么验的：
- `npm test` 238 pass。
- `npm start` 无 console error；气泡标题为 `DS`，托盘 tooltip 为 `Prompt Pet`。
- `rg "白熊|雪原|围巾" src/` 只剩三处「不要提……」的禁止词，无角色残留。

未验（需要真人点）：
- 切到 Kimi / GLM 后气泡标题、待办署名是否即时变化（需要先配 Key 才能聊）。
- 未配 Key 时输入框提示的实际观感。

---

## 2026-11-17（续）· Kimi / GLM 动作立绘 + 分桶台词 + 彩蛋

改了什么：
- 从 `~/Desktop/素材/动作/` 接入 16 张动作图，落到
  `src/assets/models/{kimi,glm}/{high,max}-{code,cheer,sleep,sad}.png`；
  `PRESET_ART` 补齐五状态，走神 / 慌张继续回落同档待机。
- `model-registry` 新增 `normalizeOffline()`：`offline` 支持字符串数组（旧）与
  分桶对象 + `eggs`（新），带每桶 / 总数 / 单句长度上限。
- `offline-persona` 新增 `pickLineFrom(rawTable, ctx)` 与 `toLineTable()`；
  情绪桶同时认 `low/high` 与 `moodLow/moodHigh`，中午并到 afternoon、傍晚并到 night。
- 预置 Kimi / GLM 各写 39 句台词（11 个桶）+ 5 个彩蛋键：
  Kimi = 嘉豪 / 长笛 / 书 / Kimi / GLM；GLM = 摸鱼 / 铃铛 / 猫 / Kimi / GLM。
- 渲染层新增 `matchModelEgg()`：短句触发、本次运行去重、在线离线都生效；
  `pickOfflineLine` 优先彩蛋，其次分桶，最后 `pickLine`。
- `model-store` 迁移：`presetOfflineVersion: 2`，把旧的平铺 6 句升级为分桶，
  已是分桶的自定义条目不覆盖。
- 文档：`CHARACTER.md` 增 §7（分桶 / 彩蛋 / 动作立绘表），`DECISIONS` 增 D62。
- 顺手修：待办欢呼图原来写死 `pet-cheer.png` / `pet-max-cheer.png`，
  切到 Kimi / GLM 后会冒出 DS 的图；改为 `modelArtFor('high'|'max','cheer')`。

怎么验的：
- `npm test` **242 pass**（新增 4 项：动作立绘映射、分桶结构与彩蛋键、
  按时间 / 情绪 / 意图落桶、旧数组升级且不覆盖自定义）。
- 真实 `userData/models.json` 启动后：`presetOfflineVersion: 2`，
  Kimi / GLM 的 `offline` 均为 12 个键（11 桶 + eggs），彩蛋键完整。
- `npm start` 无 console error。

未验（需要真人点）：
- 切到 Kimi / GLM 后，专注 / 欢呼 / 睡觉 / 难过 四张图的实际显示效果。
- 说「摸鱼」「嘉豪」时彩蛋是否命中且只触发一次。

---

## 2026-11-17（续二）· 猜拳与十连胜彩蛋补 Kimi / GLM 台词

改了什么：
- `model-presets.js` 新增 `PRESET_GAME`：三角色各自的猜拳邀请语、出拳播报、
  赢 / 输 / 平三句，以及十连胜递信的四段台词（stop / give / keep / seen）。
- `model-store.decorate()` 按 `artTemplate` 注入 `game`，不写进 models.json。
- 渲染层：`GAME_LINES` 降级为兜底，新增 `gameTaunt / gameInvite / gameMovesText /
  letterEggLines`；`playRound`、`gameScoreText`、`maybeTriggerLetter`、
  `handleLetterClosed` 全部改为按当前角色取词。
- 顺手：`index.html` 里写死的「出拳吧，本小姐让你先」只是占位，进牌桌就会被
  `renderGameScore()` 覆盖，无需改。

怎么验的：
- `npm test` **243 pass**（新增 1 项：三角色 game 字段完整、DS 可兜底、
  models.json 里没有 game 键）。
- `npm start` 无 console error。
- 代码层确认 `store.get('kimi').game.egg.give` 含「手滑」、
  `glm.game.win` 含「尾巴」、`ds.game.moves` 含「本小姐」。

未验（需要真人点）：
- 切到 Kimi / GLM 连赢十把，实际看到递信文案与读信后的两句回话。

---

## 2026-11-17（续三）· 修复「切标准 / 极致仍显示轻量」+ 立绘裁透明边

现象：切到 Kimi 后点「标准」「极致」，状态行变了，立绘还是 Q 版（轻量图）。

定位（CDP 连渲染进程实测）：
- `state.depth` 已经是 `max`，`state.box` 也变成 210×315，但
  `state.faceSrc` 仍停在 `./assets/models/kimi/low-pot.png`。
- 直接求值：`modelArtFor('max','pot')` = `max-pot.png`（正确），
  但 `currentSpriteSrc()` = `low-pot.png`。
- 根因：`currentSpriteSrc()` 不传 depth 时，`spriteSrcForFace()` 里
  `normalizeDepth(undefined)` 回落到 `DEFAULT_DEPTH = 'low'`，
  于是「当前档位」被悄悄换成了轻量。
  `runMorph()` 里正是无参调用 `currentSpriteSrc()`，所以换档动画结束又把图写回轻量。
- 这个 bug 对所有模型都生效（DS 的轻量与标准同为 Q 版，所以一直没被发现）。

修复：
- `spriteSrcForFace()` / `spriteSrcForDepth()` 的档位兜底改成
  `normalizeDepth(depth || state.depth)`，并写明为什么不能省。

顺带处理立绘尺寸：
- Kimi / GLM 的 max 图是 449×1120 画布、内容只占 68% / 78% 高，
  放进 210×315 画框里人比 DS 小一圈。
- 按「档位」取所有状态的并集 bbox 裁掉透明边（+3% padding），同档共用一张画布，
  避免切状态时人物忽然变大变小。裁完：kimi high 339×398、kimi max 495×951、
  glm high 377×398、glm max 495×959。原图备份在 `.deepworks/tmp/art-backup/`。

怎么验的：
- CDP 依次点击三档，`faceSrc` 分别为 `low-pot.png` / `high-pot.png` / `max-pot.png`，
  画框 192×192 / 190×250 / 210×315；截图三张确认视觉差异明显。
- `npm test` 243 pass；`npm start` 无 console error。

未验：
- 轻量档贴屏幕右边缘时，`.pet-sprite` 的 `scale(1.1)` 仍有约 5% 溢出被裁，
  这是既有行为，与本次改动无关。

---

## 2026-11-17（续四）· 模型中心折叠 Kimi / GLM 的内置人格

改了什么：
- `model-store.decorate()` 注入 `preset`：条目 id 属于 `ds` / `kimi` / `glm`
  且 `personaEdited !== true` 时标出来。
- `model-center`：人格字段改成「字段头 + 锁块 + textarea」；默认 `textarea.hidden = true`，
  显示「内置人格已隐藏 · 共 741 字，切换到这个模型时自动生效」+「查看并编辑」。
  再点一次「恢复隐藏」会丢掉本次编辑，回到条目原文。
- `collectForm()` 在折叠态**不写 persona 键**；`upsert()` 里只要有 `input.persona`
  就把 `personaEdited` 置 true。
- 顺手：DS 的 persona 为空，不折叠（没有可藏的内容）。

怎么验的：
- `npm test` **244 pass**（新增 1 项：折叠态保存后原文不变、preset 仍在；
  提交 persona 后 `personaEdited=true`、`preset=null`）。
- CDP 连模型中心实测：
  - 选 Kimi → `preset=kimi`、textarea 隐藏、锁块显示「共 741 字」、按钮「查看并编辑」；
  - 点开 → 741 字可见、按钮变「恢复隐藏」；再点 → 回到折叠；
  - 折叠态点保存 → `collectForm()` 的输出里**没有 persona 键**，状态「已保存。」，
    磁盘上 Kimi 的 persona 仍 741 字、`personaEdited=false`、`preset=kimi`（保存后仍折叠）。
- 改动前备份：`.deepworks/tmp/models.before-hide.json`。

边界：
- 只是界面折叠。渲染层仍需要人格拼请求，DevTools 里能看到全文。

---

## 2026-11-17（续五）· 内置人格搬回代码，Kimi / GLM 和 DS 一样不落盘

为什么改：
- DS 的人格一直在 `renderer.js` 的 `SYSTEM_PROMPT`，条目里是空的；
  Kimi / GLM 却把 741 / 716 字写进了 `models.json`，两套口径。
- 更麻烦的是老文件里存的是旧版（"不要提白熊"），代码常量已经改过；
  上次的折叠只是把旧文本藏起来，实际发给模型的还是旧那份。

改了什么：
- `model-presets.js`：`presetModels()` 的 `persona` 一律为 `''`；新增
  `PRESET_PERSONA = { ds:'', kimi: KIMI_PERSONA, glm: GLM_PERSONA }`。
- `model-store.decorate()`：注入 `personaBuiltin` / `personaResolved`（用户写的 || 内置），
  `preset` 只用于界面提示。
- `model-store` 迁移 `presetPersonaVersion: 2`：预置条目且没被编辑过 → 清空 persona。
- `renderer.js`：启动与切模型都读 `personaResolved`（DS 仍回落 `SYSTEM_PROMPT`）。
- `hall/main.js`：「从模型导入人格」的 `hasPersona` 与正文都改用 `personaResolved`，
  否则 Kimi / GLM 会显示"还没有独立人格"。
- 模型中心：删掉折叠用的锁块 / 按钮，人格框回到普通 textarea；
  hint 按条目变（预置显示内置字数，DS 说明用默认人格）。

怎么验的：
- `npm test` **245 pass**（新增/改写 2 项：预置条目 persona 为空但 resolved 有值；
  保存不带 persona 不改 resolved，写入覆盖、清空还原）。
- 真实 `models.json` 迁移后：kimi / glm 的 `persona` 都是 0，`resolved` 741 / 716，
  `presetPersonaVersion: 2`。
- CDP 实测：
  - 模型中心选 Kimi → 人格框 0 字、hint「留空 = 使用内置的 Kimi 人格（741 字）」、无锁块；
  - 折叠态（现为普通空框）点保存 → 磁盘上 persona 仍 0、`personaEdited` 未置 true；
  - 切到 Kimi → 渲染层 `state.modelPersona` 741 字，开头「你是 Kimi，住在用户…」；
    切回 DS → 0（走 SYSTEM_PROMPT）。
- 迁移前备份：`.deepworks/tmp/models.before-persona-code.json`。

---

## 2026-11-17（工作台）· DSH 映射框架 + 自绘会话界面

改了什么：
- 新增 `src/hall/dsh-map.js`：注入 DSH 页面，产出 `{sessions, workspaces, active,
  messages, busy, stage, auth, approvals}`，并提供 `openSession/newSession/send/stop/grant/approve`。
- `src/hall/dsh-probe.js`：把主世界的 `postMessage` 转发成 `hall:dsh-map`。
- `src/hall/main.js`：`workbenchMode` 默认 true（视图 detach）；`injectMapper()` +
  3 秒轮询补注入；IPC `hall:map-cmd` / `hall:dsh-map` / `hall:open-native`
  （原生窗口独立打开，不覆盖大厅）。
- `src/hall/index.html`：`.dsh-slot` 内新增 `.wb` 两栏工作台（会话栏 + 消息/输入），
  placeholder 保留给未连接状态。
- `src/hall/renderer.js`：订阅 `hall:map-state` 渲染；Enter 发送、Shift+Enter 换行、
  自动高度、忙闲/停止、授权按钮。
- `src/hall/style.css`：`.wb-*` 一套深色样式（用户后续改 UI 只需动这一段）。

怎么验的（CDP 连大厅与 DSH 页面）：
- 启动 → 自动拉起 DSH（54957）→ 自动完成 6 步授权，`wb-auth` 隐藏；
- 会话列表 5 行（含工作区分组）；打开「大一微积分」→ 12 条消息，用户/助手/时间正确；
- 新建会话 → 发送「只用一句话回答：你现在能做什么？」→ 2 条消息，回复正常显示；
- 发送「用 bash 跑一次 pwd」→ 渲染出 `thought / tool / assistant`
  （`运行命令 Print working directory`）；
- 全程 DSH 视图未挂进窗口，`document.body.dataset.dsh === 'ready'`。

已知：
- 批准卡片没有实测样本（默认权限「工作区内修改」不弹），接口已留；
- 消息是纯文本，markdown 结构会退化。

---

## 2026-11-17（工作台·续）· 界面重做：终端机风 + 严格按手稿排版

改了什么：
- `src/hall/index.html` 全量重写：9 个页面（登录 / 工作 / 设置 / DSH 设置 / 插件 /
  通知 / 本地用量 / 帮助 / 指南）都是独立页，不再用弹窗叠层；旧侧栏
  （`side-title`、`side-text`、`bubble*`、`week-*`、`theme-swatches`）连同主题配色一起删掉。
- 新增 `src/hall/terminal.css`：黑底 `#000`、黄线 `#c9a227`、奶白字 `#f2ead3`，
  `.t76-raise` / `.t76-sink` 两档凹凸，扫描线与暗角，全部挂在 `.t76` 作用域下。
- 新增 `src/hall/ui-router.js`：`window.t76.show/back/entered`，`Esc` 返回，
  会话区折叠，DSH 内置设置与插件页的数据装载。
- 工作页按手稿重排为三栏：左栏＝状态栏 +（虚线）+ 会话区；中间列＝动画 / 对话 /
  对话框（含功能栏右缘的「招式库」）；**右栏＝与左栏等宽的功能栏**，6 项横排
  「图标 + 文字」：通知 / 本地用量 / 工作台设置 / DSH 内置设置 / 帮助(使用指南) /
  DSH 插件；招式库 ≡ 在栏内、对话区高度处贴右缘，点开从右侧拉出 560px 抽屉。
- 主题配色（4 套）与桌宠侧栏相关代码移除；`applyTheme` 变成 no-op（固定 `terminal`）。
- `dsh-map.js`：`readSettings()` 读 DSH「插件」页那 4 项内置配置，读完点回原会话来恢复；
  `main.js` 的状态文案改为按 `toggle` 判定（无开关的显示「可直接配置」）。
- `main.js` 新增 `readDshPluginState()` / `runDshPlugin()` 与 `hall:plugins`、
  `hall:plugin-install`、`hall:plugin-remove`、`hall:dsh-settings` 四个 IPC；
  `preload.js` 同步暴露。
- `renderer.js`：`applyDshStatus` 改为切页（ready → 工作页，否则登录页），
  设置 / 帮助 / 指南 / 通知 / 用量全部改成 `t76.show(<page>)`，
  `openPlays` 改成同窗口抽屉并修掉「状态残留导致点了不开」。
- 折叠态：左栏收成 56px，只留一个 `›` 展开按钮。

怎么验的（CDP 连大厅，`outputs/workbench-terminal-*.png`）：
- 功能栏 6 项逐个点击，页面依次切到 settings / dsh-settings / plugins / usage /
  notices / help，`Esc` 与 `← BACK` 都能回工作页，无 console 错误；
- DSH 设置页显示「已连接 DSH · 21 项内置配置」，4 项各带「可直接配置 / 可读写 / 打开」；
- 插件页 `profile: web · 13 个依赖 · 10 个启用`；
- 招式库抽屉从右侧拉出，`COMBO LIBRARY`、24 条招式、分组与推荐区正常；
- 折叠：`left` 从 228 变 56，状态栏 `display:none`，展开按钮可点回；
- `npm test` 245 pass / 0 fail。

已知：
- 批准卡片仍无实测样本；消息是纯文本，markdown 会退化；
- DSH 官方设置面板（通用 / 模型 / Agent 预设 / 已归档）在 UI 里点不开，
  这一页只映射插件页那 4 项真实配置。

---

## 2026-11-18 · 工作台：手稿补正（动画尺寸 / 折叠 / 抽屉范围 / 曲面屏）

改了什么：
- 动画区：宽度回到上一版（铺满中间列），高度按素材 1280×720 的 16:9 缩到
  `clamp(190px, 28vh, 330px)`（1360×803 下约 215px），动画内容仍按 16:9 居中。
- 会话区折叠：只收会话列表，状态栏（STATUS / 时间 / 状态 / 今天 / 连接 / 专注 /
  回桌面）完整保留；折叠宽度 168px，`#dsh-signal` 在窄栏里缩字号。
- 招式库抽屉：只盖消息区——按 `#dialog-panel` 的实际 rect 写
  `--plays-top` / `--plays-h`，窗口 resize 与会话折叠后重算；动画区、输入框都完整露出。
- 终端机曲面：`feDisplacementMap` + canvas 生成的桶形位移图（`scale=24`，
  边缘最大约 12px，中心 0），`#app` 圆角 18px 裁切，玻璃层加四边压暗、
  顶部/底部弧光、2px 厚边与内阴影。
- 状态栏「今天」在陪伴统计还没到之前显示日期，不再空着。

怎么验的（CDP 连大厅，1360×803）：
- `plays` 与 `dialog-panel` 几何一致：y=257 / h=430，抽屉底 687 = 输入框顶 687；
- 折叠：`leftW=168`，`status display=block`、`.t76-kv display=flex`，
  「专注 / 回桌面」横排可点；
- 动画区宽 916（与对话区左右对齐），高 215；
- `npm test` 245 pass / 0 fail。

截图：`outputs/workbench-terminal-25-work.png`（工作页）、`-26-fold.png`（折叠）、
`-27-plays.png`（抽屉）、`-31-crt-final.png`（曲面）。

---

## 2026-11-18 · 工作台第二轮：分区独立 / 曲面重做 / 去塑料感

改了什么：
- 状态栏与会话区**彻底分区**：左栏不再是一条共用竖框，改成上下两个独立面板
  （各 1px 边框、3px 圆角、中间 10px 缝）；`.t76-status` 改 `flex: 0 0 auto`、
  删掉 `max-height: 46%`，折叠只把会话区压到 52px，状态栏的高度和栏宽都不参与联动。
- 曲面重做：**撤掉整屏 `feDisplacementMap`**（它把边框采样糊了，曲面也没出来），
  改成玻璃层的四边弧形暗边（`radial-gradient` 椭圆，上下各 40px、左右各 34px）
  + 四角 120px 压暗 + 顶部斜向反光 + 中心到边缘的径向压暗。
- 去塑料感：底色从纯黑改深棕 `#0a0804`，`#app` 叠一层 SVG 噪声（overlay，42%），
  面板加暗底渐变与内高光，标题、状态值、顶栏加琥珀辉光。
- 主按钮不再是大块亮黄渐变：发送/完成授权改暗底细框，hover 才点灯；
  专注/回桌面内高光减半、字距加宽。

怎么验的：
- 折叠：`leftW=228`（不再变窄）、`status h=224` 且 KV 行 `display:flex`，
  会话区只剩 52px 的头条；
- 抽屉：`y=257 / h=430`，底部 687 = 输入框顶 687，动画区与输入框完整；
- 截图：`outputs/workbench-terminal-32-zone.png`、`-33-material.png`（当前）、
  `-26-fold.png`（折叠）、`-27-plays.png`（抽屉）；
- `npm test` 245 pass / 0 fail。

备注：辐射终端机样式的检索两次超时（duckduckgo 直连失败），本次按已知的
Pip-Boy 视觉语言（黑底琥珀单色、扫描线、玻璃弧形暗边、辉光字、方角细框）实现。

---

## 2026-11-18 · 工作台第三轮：严格对齐参考图三（C.A.S.E.S // NEXT）

对着用户给的原图逐项改，之前是按印象做的，下面这些才是图里的实际做法：

| 项 | 之前 | 现在（照图） |
|---|---|---|
| 文字颜色 | 奶白 `#f2ead3` | 全暖黄 `#ecda8e`，暗层 `#b6a055`，没有白字 |
| 中文 | 无衬线（PingFang 回退） | 宋体 `Songti SC`，拉丁仍是等宽，小字号自然发虚 |
| 消息 | 圆角气泡，左右对齐 | 全宽卡片，左 3px 亮黄竖线，顶部 `▪ 你 / ▪ DSH / ▪ 工具` |
| 按钮 | 实心黄渐变/暗底块 | 纯描边空心，透明底 + 1px 黄框，hover 才点亮 |
| 输入框 | 实心凹陷 | 虚线描边，跟图里的搜索框一致 |
| 扫描线 | 提亮 3px 周期 0.035 | 压暗 4px 周期 0.16（原来 0.36 会把小字吃掉） |
| 曲面 | 24px 圆角 + 92px 顶暗带 | 12px 圆角 + 四边弧形暗带（顶 42 / 底 42 / 左右 42）+ 四角 220px 压暗 + 球面内暗 |
| 顶栏 | 一行 10px 小字 | `TODAY` 提到 14.5px 粗体宽字距，底部补图三的长划断口点线 |
| 卡片底色 | `#060503` 近黑 | `#1a1a10` 暖褐，对话区 `#14120b` |

同时修掉折叠态的老问题：历史上攒了三套互相打架的折叠规则（56px 窄轨、
竖排按钮、`display:none` 隐藏状态栏），折叠时状态栏会被压到 235px、按钮扁成 22px。
在文件末尾加了一段 `!important` 归一：折叠只把会话区收到 52px，状态栏宽度、
高度、字号、按钮全部与展开态一致。

实测：
- 展开 `status [208×252] / sessions [208×489]`
- 折叠 `status [208×251] / sessions [208×52]`，`back-btn 182×30`，左栏宽 228
- 抽屉 `plays [800,257,560,430]`，底 687 = 输入框顶 687
- 截图 `outputs/workbench-terminal-40-final.png`（主视图）、`-42-drawer.png`、
  `-44-fold-final.png`
- `npm test` 245 pass / 0 fail

注意：本地样式改动必须 `Page.reload` 才会生效，只改 DOM 不刷新会测到旧样式。

补：招式库抽屉原来是旧黑底 + 蓝灰字，跟新配色断层；覆盖 `.plays-panel` / `.plays-head` /
`.plays-item` / 推荐按钮，改成暖褐底 + 黄字 + 描边按钮（截图 `-45-drawer.png`）。

---

## 2026-11-18 · 工作台第四轮：像素字体 / 全英文 / 避开交通灯 / 加大弧面

**先搜了，再改。** 可达的几个源：
- Typodermic 官方页确认：Pip-Boy 系列终端界面用的是 **Monofonto**（1999 首发、
  等宽、现在归 Typodermic 商业授权，不能内置分发）。
- MDN `<feDisplacementMap>` 确认桶形位移的公式与浏览器支持，但整屏位移会重采样发糊，
  继续沿用玻璃层的弧形暗带方案。
- DuckDuckGo / Wikipedia / Fandom 多次超时或 403，Bing 结果被本地化稀释；
  视觉结论以 Typodermic 页面 + 既有 Pip-Boy 语言为准。

替代字体选了 **VT323**（Google Fonts，免费，终端点阵风），woff2 已下载到
`src/hall/fonts/VT323.woff2`（17.9 KB），不依赖用户额外安装、不联网。

改了什么：
1. **顶栏下移**：macOS 交通灯在 `(18,16)`（`trafficLightPosition`），顶栏
   `padding-top: 32px`、`min-height: 59px`；同时修掉 `.t76-work` 写死的
   `grid-template-rows: 32px` —— 它把 59px 的顶栏裁成 32px，TODAY 和状态药丸
   都被切掉一半。改成 `auto minmax(0,1fr)`。
2. **文字回奶白**：`--text: #f4ecd6`、`--text-dim: #cdc3a6`，琥珀只留给边框与描边。
3. **非会话区全英文 + 像素风**：index.html 里 151 段中文文本 + 23 个
   `title/placeholder/aria-label` 全部换成英文；`renderer.js` / `copy.js` 的
   状态药丸、连接态、专注态、空会话提示同步换掉（WORKING / EATING / SLEEPING /
   CONNECTED / FOCUSING / NO SESSIONS）。
   字体 `.t76, .t76 *` 用 VT323，中文自动回退宋体；`.wb-msg` 内单独锁回宋体，
   **会话框里的中文正文不受影响**。
4. **弧面加大**：`#crt-glass` 顶 38 / 底 54 / 左右 62 的弧形暗带，四角压暗半径
   220 → 290，球面内暗 0.34 → 0.46；顶栏文字两端加 5% 渐隐 mask，模拟球面边缘。
5. 顺手修：`html/body` 底色（原来透出旧浅色 `--stage-3`）、状态药丸的亮底块、
   右上 WORKBENCH 几乎不可见、扫描线 0.16 → 0.11（细笔画像素字被切碎）。

实测（1360×803，dpr 2）：
- 顶栏完整：`h=59`，TODAY / 日期 / `//` / 时间 / 状态药丸一行；交通灯区域空出 32px
- 折叠：`status 208×265`、`sessions 208×52`、`back-btn 182×30`，左栏宽 228
- 抽屉：`[800,459,560,430]`，只盖消息区
- 设置页 `innerText` 中文残留 `0`
- `npm test` 245 pass / 0 fail
- 截图 `outputs/workbench-terminal-52-final.png`、`-53-drawer.png`、
  `-54-settings.png`、`-44-fold-final.png`

注：截图里顶部和四角的浅色是 `Page.captureScreenshot` 把窗口圆角外的透明区
合成为白底，不是界面问题。

---

## 2026-11-18 · 工作台第五轮：文字曲率 / 电视横纹 / 二级页面统一 / 设置页可滚动

**用户反馈**：屏幕最边缘的字发虚；要像老电视那样加横向条纹；功能栏字太小；
其他页面有被遮住的地方；设置与帮助的文字要中文（英文只是艺术手段）；设置页滚不动。

### 改了什么

1. **边缘字发虚 → 用曲率代替渐隐**
   - 删掉 `.t76-top` 上那条 `mask-image`（5% 处 alpha 0.35，最左边的字必然发虚）。
   - 新增 `ui-router.js` 的 `t76CurveTexts()`：把 TODAY / WORKBENCH / 页面标题按字符拆成
     `.t76-ch`，按字符中心到屏幕中心的归一化距离算 `rotateY`（最大 4.5°）、
     `translateY`（最大 1.6px）、`scaleX`（最小 0.94），中间不动、边缘微微内扣。
     切页、resize、字体加载完成后都会重算。
   - 玻璃层左右暗带从 62px / 0.97 重压降到 52px / 0.42，四角 290px / 0.97 → 190px / 0.42，
     球面内暗 0.46 → 0.26。边缘不再"压黑文字"，弧度交给文字曲率 + 上下带表达。

2. **老电视横纹**：新增 `.t76-bands` 覆盖层（z 8985，在扫描线之下，不挡事件）：
   2px 黑 / 5px 周期的隔行条纹 + 一条 8.5s 循环下移的荧光带 + 顶部 24px 亮带。

3. **功能栏字号**：11px → 15.5px，图标 12 → 16px，`padding` 9px → 12px，
   `HELP / GUIDE` 的副标签 9 → 10.5px。

4. **二级页面被遮挡**：所有 `.t76-doc-head` 的 `padding-top` 改成 32px（与顶栏一致），
   高度 59px，`← BACK` 实测在 `y=34`，交通灯（`y≈16`，底边 22）不再压住它。
   正文 `padding` 改成 `22px 30px 64px`，给四周弧面留出空间。

5. **二级页面统一成主页面风格**
   - 头部：渐变底 + 虚线装饰 + 19px 标题（原来 13px 小标题）。
   - 表格：细实线表头 + 虚线行分隔，干掉斑马纹和圆角。
   - `h3` 前面加 `// `，`kbd` 改成方角暗底。
   - `.setting-row` 旧的白色 0.08 边 + 11px 圆角 → `#241d08` 方角暗卡。
   - 分段控件选中态从"整块填满黄油 + 黑字"改成描边 + 亮字 + 内发光。
   - 滑杆从系统白条改成 4px 暗轨 + 方块滑块；滚动条全站换成暗金细条。
   - 专注浮条（旧的蓝白胶囊）改成方角终端牌。
   - 用量页卡片去掉圆角，空的一周显示"最近 7 天还没有调用记录"。

6. **设置页滚不动**：根因是 `.settings-card { overflow: visible !important }`
   覆盖了 `.t76-doc-body { overflow: auto }`。改成
   `.t76-doc-body.settings-card { overflow-y: auto !important }`，并补回
   `padding: 22px 30px 56px`（原来 `padding: 0 !important` 让内容贴着边）。
   实测 `scrollHeight 1709 / clientHeight 731`，能滚到底（第 08 诊断段）。

7. **文案中文化**（用户确认：所有二级页面一起改，功能栏标签保留英文做铭牌）
   - 设置页 8 个分区：`连接 / 提醒 / 环境音 / 脚本钩子 / 免打扰 / 人格 / 记忆 / 诊断`，
     每个标题后面保留一个英文小字（LINK / ALERTS / …）当装饰。
   - 帮助页整篇重写为中文（连接、区域说明表、会话、招式库、DSH 配置、快捷键）。
   - 通知、用量、DSH 配置、插件、人格指南的说明文字一并改中文。
   - 去掉 `.t76-doc` 上的 `text-transform: uppercase` —— 它会把正文里的
     `dsh web --no-open` 变成 `DSH WEB ——NO-OPEN`，也会把中文标题里的英文全大写。

8. **顺手修的真 bug**：`#settings` 里有两个 `id="btn-persona-cancel"`
   （编辑器的"收起"和确认框的"取消"），`getElementById` 只拿到第一个，
   所以确认框的取消按钮是死的，而点"收起"会顺带把人格开关取消掉。
   确认框那个改成 `btn-persona-confirm-cancel` 并在 `renderer.js` 里重新绑定。

### 实测（1360×803，dpr 2）
- 顶栏 `[0,0,1360,64]`，`.t76-tag` 首字 `rotateY -3.53deg`，`mask: none`
- 二级页头部 `h=72`，`← BACK` 在 `[28,34,69,26]`
- 设置页 `overflow-y: auto`，`1709 / 731`，滚到底能看到 08 诊断
- 帮助页 `scrollHeight 1214 / clientHeight 731`，中文 433 字 / 残余英文 97 字（DSH、⌘J 等）
- 招式库：`[801,289,559,398]`，列表内滚动，推荐区 88px
- `Runtime.exceptionThrown` 0 条；`npm test` 245 pass / 0 fail
- 截图：`outputs/workbench-terminal-72-main.png`、`-73-settings.png`、
  `-62-settings-bottom.png`、`-74-help.png`、`-70-drawer.png`、`-65-usage.png`

---

## 2026-11-18 · 工作台第七轮：DSH 设置页重做 / 多工作区会话 / 公式 / 按钮 / 登录页

### 1. DSH 设置页（原来只映射 4 项、点开没反应）

根因有两层：
- 旧实现是在**隐藏的 WebContentsView** 里点 DSH 的「插件」页再抓 DOM。
  视图不在前台时 `innerText` 返回空串，`[aria-label="设置"]` 也不存在，
  所以「打开」永远没反应、条目也只剩硬编码的 4 个。
- DSH 的官方设置面板实际读的是 profile 覆盖层
  `~/.dsh/profiles/web/cordis.patch.yml`（`ui-theme` / `ui-chat` /
  `agent-default-model` / `agent-preset-registry` …）。

改法：主进程直接读写这份 YAML（js-yaml 已在 node_modules 里）。
新增 `hall:dsh-config` / `hall:dsh-config-set`：
- 列表按 DSH 官方的 11 个分区排：账号与余额、通用设置、模型、内置插件、
  Agent 预设、会话日志、插件、终端、Agent 循环、子智能体、网页搜索。
- 账号与余额：读 `.credentials.yaml` 判断是否登录；当前模型从配置里读。
- 通用设置：主题（深色 / 浅色）可直接切，写 `ui-theme.config.preference`。
- 模型：provider + model 可写 `agent-default-model.config`。
- 内置插件：列出 `package.json` 里的 10 个 bundle。
- Agent 预设：写 `agent-preset-registry.config.default`。
- 其余 6 项在 profile 里没有覆盖，显示「由 DSH 内置默认值控制」，
  并给「在 DSH 中打开」——走 `hall:open-native` 开一个原生 DSH 窗口。
- 写盘前备份成 `cordis.patch.yml.bak`，保留文件头部注释，写完提示重启 DSH。

实测：切 light → 读回 light → 切回 dark，YAML 里 `preference` 跟着变，
`.bak` 已生成；页面 11 个分区全部渲染。

### 2. 会话列表只显示默认工作区

DSH 侧边栏一次只渲染当前工作区，纯 DOM 抓取永远只有一组。
改成主进程读 `~/.dsh/storages/session_projcache/sessions/*.json`
（每条带 title / workingDirectory / lastPromptAt），再用
`workspace.json` 把目录对到工作区标题；只列注册表里的工作区。
`hall:session-index` 每 15s 刷一次。

跨工作区点击：`openSession` 的入参从字符串改成 `{id, ws}`，
先把目标工作区展开（轮询 `aria-expanded`），等会话行渲染出来再点。
顺带修了两个真 bug：
- `preload.mapCmd` 用 `String(arg)` 把对象压成 `[object Object]`；
- 主进程 `hall:map-cmd` 又 `JSON.stringify(String(arg))` 压了一次。
  两处都改成对象原样过 IPC。

实测：分组为 默认工作区 / 桌宠 / 计算机编程 / 烤箱——项目制课程 / 线代，
点「大一微积分英文授课答疑」能切过去，消息 40 条。

### 3. 数学公式乱码

DSH 用 KaTeX，一道公式在 DOM 里有两份（MathML + katex-html），
`markdown.innerText` 会把每个 span 拆成一行，于是变成「x / ′ / = / r」。
改 `dsh-map.readBlock()`：先把每个 `.katex` 换回
`annotation[encoding="application/x-tex"]` 里的 TeX（包成 `$…$` / `$$…$$`），
丢掉 `<math>`，再按块级标签补换行。
渲染端 `fillMessage()` 同时认 `$…$`、`$$…$$`、`\(…\)`、`\[…\]`，
公式整段等宽显示、不拆行（`white-space: nowrap` / 块级 `pre-wrap`）。

### 4. 按钮去塑料感

`.primary` 原来是「金色渐变 + 内高光 + 外阴影」。现在全部按钮
（primary / ghost / t76-btn / 发送 / 推荐 / 配色分段）统一成：
方角、透明底、1px 描边、等宽字；主按钮外面加 `[ … ]` 括号，
hover 只换描边和字色，active 才是实心反白（平色，不是渐变）。

### 5. 登录页 = macOS Terminal

重写登录区的结构与样式：
- 平的 #121211 背景，登录页关掉玻璃弧面和横纹；
- 顶部 34px 的标题条（顺手让开交通灯）；
- `Last login: <时间> on ttys001` → `user@host ~ % ./prompt-pet --workbench`
  → 输出几行 → `$ tail -f system.log` → 提示符 + 闪烁光标；
- 原来的金色大按钮改成命令链接 `› 开始连接`；
- 卡片、描边、阴影全部去掉，中文回落到宋体，英文用 SF Mono。

### 实测
- `npm test` 245 pass / 0 fail
- 重载后 `Runtime.exceptionThrown` 0 条
- 截图：`outputs/workbench-terminal-80-sessions.png`（多工作区）、
  `-84-dshset.png` / `-90-dshset-mid.png`（DSH 设置页）、
  `-87-math.png`（公式）、`-88-login.png`（终端风登录）、
  `-82-settings.png`（按钮）

### 遗留
- 公式目前显示的是 LaTeX 源码，没有真正排版：项目里没有 KaTeX，
  要排版得把它（约 1MB 字体 + 一个 JS）内置进来，属于新增依赖，待定。
- DSH 设置里 6 个「默认值」分区只能看不能改，profile 里没有它们的键。

## 2026-11-18 · 工作台第八轮：直读 DSH 会话日志 / 真表格 / KaTeX / 折叠 / 导航 / 统计 / 附件

### 换了数据源：不再抓 DOM
上一轮靠 `dsh-map.js` 抓 DSH 页面的 `innerText`，只拿得到「当前打开的 40 条」，
表格被压成逐行文字、公式变成一列碎片。这轮改为**主进程直接读 DSH 的会话日志**：

- `~/.dsh/sessions/<cwd 编码>/<session-id>/session.v4.jsonl.zstd`
- Electron 45 的 Node 24 自带 `zlib.zstdDecompressSync`，9MB 日志解压出 28MB / 11330 行事件
- 新模块 `src/hall/session-store.js`：`listSessions / readDetail / archiveSession / removeSession / attachmentPath`
- 事件 → 对话块：`user/message`（含图片）、`assistant/message` 的 `reasoning / tool-call / text`、
  `tool/result` 按 `callId` 回填
- 过滤 DSH 自己注入的 user 消息（`<system-reminder>`、`Time sampled while preparing turn …`）

好处：AI 的**原始 markdown** 拿到了，格式与 DSH 一致；历史完整；不用打开 DSH 也能读任意工作区的会话。

### 渲染
- `src/hall/rich.js`（新）：GFM 表格、围栏代码块、列表、引用、标题、分隔线、行内/块级公式
- 内置 KaTeX 0.16.22 到 `src/hall/vendor/katex/`（min.js + min.css + 20 个 woff2，592KB）
- 表格单元格里的 `$…$` 可能含竖线（`$\ln|x|$`），`splitRow` 按数学环境切分
- 消息区改版：用户靠右实心块 + 图片缩略图；AI 靠左一条竖线；思考与工具合并成 `<details>`，
  默认折叠，**展开时才建 DOM**（一条会话上千次调用，全量建会卡死）
- 分页：默认渲染最近 12 轮，顶部「加载更早的 N 轮」

### 其余改动
- 右侧轮次导航：每轮一个刻度，hover 显示首句，点击跳到该轮（必要时先补分页）
- 底部统计条：`N 轮 N 步 · X tok/s` / `1.1M tok · 缓存命中 96%` / `上下文 4%`（数据来自 projcache）
- 会话列表：默认过滤 `archivedSessionIds`，面板头加 `ARCH` 开关；每行 `⋯` 菜单（归档/取消归档、
  在 DSH 中打开、删除）；顶栏 `SYNC` 强制重读注册表
- 归档写 `workspace.json`（先 `.bak`）；删除把会话目录移进 `~/.Trash` 并清 projcache 记录
- 附件：`ATTACH` 按钮 / 粘贴 / 拖放；图片走 `mapCmd('attach')` → `File` + 合成 paste 事件进 DSH 编辑器，
  文本类（.md/.txt/.json/…）直接读成文本，以「【附件 文件名】」代码块拼进消息
- 附件显示：`petattach://a/<sha256>` 自定义协议，按文件头判断 png/jpeg/gif/webp
- 登录页回退玻璃卡片版（大标题 + SYSTEM LOG + 页脚），按钮沿用终端描边风
- DSH 设置：删掉主题切换；`bash-sandbox / agent-loop / subagent / web / session-log-deepseek`
  五个 entry 的字段改成可编辑，写入 `cordis.patch.yml`，附「还原上一次写入」

### 实测
- `npm test` 245 pass / 0 fail
- 大一微积分：19 轮 / 19 步 / 1.1M tok / 缓存命中 96% / 上下文 4%，与 DSH 原生统计条一致
- 表格：5 个表格 / 50 个单元格，KaTeX 在单元格内正常排版
- 附件链路：内容寻址存储的图片 → DSH 编辑器 → 发送 → 日志里出现 `image` content，
  AI 回答「附件收到了，是一张『3. 公式对照』的对照表」（已确认模型真的看到图）
- 归档往返：`10/17 → 9/17`，`workspace.json` 备份生成
- 删除：目录移到 `~/.Trash/<id>-<ts>`，projcache 记录一并清掉
- 截图：`outputs/workbench-terminal-92-thread.png`、`-93-table.png`、`-94-thread.png`、
  `-95-login.png`、`-96-dshset.png`、`-97-dshset-edit.png`、`-98-attach.png`、`-99-thread-top.png`

### 遗留
- DSH 设置里那五个 entry 是只写 `id` 的 patch（不知道插件包名），
  需要重启 DSH 才能确认是否命中；命中不了就用页面上的「还原上一次写入」回滚。
- 会话消息的 `at` 在个别记录上比本地时间晚十几分钟（DSH 侧时间戳口径待核）。
- 删除会话后若 DSH 还开着，它可能把内存状态写回 projcache，需要再点一次 SYNC。

---

## 2026-11-18 · 工作台第九轮（模型选择 / 工作区新建 / 滚动导航 / 弹出缓动 / 动画区尺寸）

### 改了什么

**1. 输入栏下方的模型选择（位置对齐 DSH）**
- `index.html`：`t76-compose` 里 `.t76-compose-row` 之后加 `.wb-modelbar`，一行 `MODEL <名字> | <推理等级> ▾`。
- `dsh-map.js`：新增 `modelState / modelCatalog / modelPick` 三条命令。
  目录从 DSH 的模型菜单 DOM 里读（内置 provider 不在 `cordis.patch.yml` 里，只读配置会漏掉 DeepSeek）。
  切换就是把那一项「点掉」，再核对触发器上的 `data-provider-id / data-model-id` 有没有真的变。
- **关键坑**：DSH 视图是 0×0 的隐藏窗口，`getBoundingClientRect` 全是垃圾（菜单报 8×8），
  pointer 序列时灵时不灵。最终改成直接调用 React 挂在节点上的 `__reactProps$*.onClick`
  （菜单项都是无参闭包 `() => choose({provider, model})`），270ms 稳定成功。
- 切换失败时把 DSH 的 toast 文本透传回工作台，显示在菜单底部
  （常见是 `当前会话已被其他窗口占用`）。

**2. 各工作区自己的「新建会话」**
- `dsh-map.js` 的 `newSession` 支持 `{ws}`：在工作区行上找 `button[aria-label*="新建会话"]`。
- `renderSessions` 的每个工作区分组头右侧加 `+`（hover 才显形），点击在**该工作区**新建。
- 刚建出来的会话还没落盘（`sessionListMetadata.blank`），索引里没有 →
  渲染层按 `state.active` 补一行「新会话 · 刚刚」，挂在刚才那个工作区分组下。

**3. 导航数字跟着滚动走**
- `syncNavToScroll()`：用 `requestAnimationFrame` 节流，按每个 `.wb-turn` 相对滚动容器顶部的位置
  找当前轮，更新 `.is-active` / `.is-passed`，必要时把刻度滚进可视区。
- 实测：滚到顶 `active=7`（只渲染了 8—19 轮）、滚到 45% `active=11`，`passed` 同步。

**4. 弹出缓动**
- 对话：末尾 3 轮加 `.is-enter`，`t76-turn-in` 0.34s + 55ms 阶梯，只上浮 10px。
- 菜单：`.wb-menu` 从右上 `t76-pop-down`，模型菜单从输入栏向上 `t76-pop-up`（0.2s）。
- `prefers-reduced-motion` 下全部关掉。

**5. 动画区尺寸（按素材）**
- 素材在 `~/Desktop/素材/像素动画/客厅/`：待机 / 工作 / 批准 / DS看终端，都是 **1280×720**。
- 用 ffmpeg 转成 640×360 的动图 WebP（`flags=neighbor`），四个共约 2MB，
  放在 `src/hall/assets/anim/{idle,work,approval,terminal}.webp`。
- 容器高度用 JS 跟着左栏 STATUS 面板量：`--anim-h = #status-rail 的高度`，
  **长边（宽度）不动、短边（高度）不超过状态栏**；素材 `object-fit: contain` 居中，不裁人物，
  左右留白画成终端网格。
- 状态映射：授权中 → approval；DSH 没进主界面 → terminal；忙 → work；其余 → idle。

### 实测
- `npm test` 245 pass / 0 fail
- 动画区 `916×272`，状态栏 `208×272`（一致）
- 模型目录：4 组 11 项（DeepSeek 账号 / DeepSeek / Kimi / 智谱 GLM），当前项带圆点
- 模型切换 `deepseek-flash → deepseek-v4-pro → glm-4-plus → 还原`，均 268ms 成功
- 工作区「线代」点 `+`：`sessionSync` 16 → 17，active 变「新会话」，出现在线代分组下
- 导航：`active` 随滚动 18 → 7 → 11 变化，`passed` 同步
- 截图：`outputs/workbench-terminal-102-layout.png`、`-103-model-row.png`、`-105-model-menu.png`、
  `-106-model-switched.png`、`-107-ws-new.png`、`-108-full.png`、`-109-nav-top.png`、`-110-nav-mid.png`、
  `-111-model-hover.png`

### 遗留
- 切换模型会被 DSH 的会话写锁挡住：DSH 桌面版同时开着同一条会话时返回
  `当前会话已被其他窗口占用`。这是 DSH 的互斥设计，工作台只能把原因显示出来。
- 新建的空会话在列表里只活到下一次索引刷新（落盘后由真实记录接管）；5 分钟后仍未发消息会消失。
- 动画区高度直接等于 STATUS 面板，窗口拉很矮时对话区会跟着变窄，需要时再考虑加下限。

---

## 2026-11-18 · 工作台第十轮（推理等级切换）

### 改了什么
- 模型菜单从「一屏塞满目录」改成分屏，跟 DSH 主菜单同构：
  `root`（两行入口：模型 / 推理等级）→ `模型` 列表屏 → `推理等级` 档位屏，各带 `‹ BACK`。
- `dsh-map.js` 新增 `effortCatalog` / `effortPick` 两条命令：
  推理等级是同一个浮层的另一屏（点「推理等级」行后**原地**换成单选项，不新开菜单）。
- 渲染层 `renderModelScreen(screen)` 管三屏切换；档位屏按需懒加载（`effortCatalog`），
  换模型后作废档位列表（不同模型支持的档位不一样）。
- 菜单目录加 60 秒缓存：第二次点开 4ms 出，不再每次都开关一遍 DSH 菜单。
- 档位右侧补一句人话：`Off 不思考` / `Low 快` / `High 默认` / `Max 最慢最准` / `Default 模型默认`。

### 踩到的坑（都写进代码注释了）
1. **换屏会连 `aria-label` 一起换**：root 与档位屏叫「模型与推理等级」，模型列表屏叫「模型」。
   一开始按固定 label 找，drill 之后什么都读不到。
2. **root 屏的「模型」行自带 `[data-provider-id][data-model-id]`**，所以不能靠「有没有 data-model 节点」
   判断是不是模型列表屏——那样会连「模型」行都不点，目录只读回当前一个。
3. **不能用行数判屏**：`glm-4-plus` 这类不支持推理等级的模型，root 屏只有「模型」一行，
   按「两行」判定就会把 root 当列表屏，结果切到 glm 之后再选别的模型一律失败。
   最终判据：`aria-label === '模型'` → 列表屏；有 `menuitemradio` → 档位屏；其余 → root。
4. 换屏后 React 分批挂载，刚切过去时 DOM 里可能只有 1 项；改成「项数连续两次一样」再读。

### 实测
- 档位目录：DeepSeek 为 `Off / Low / High / Max`；Kimi 为 `Default / Low / High / Max`（无 Off）。
- 切换耗时：`Max 359ms`、`High 358ms`、`Low 356ms`、`Default 430ms`，全部 `ok:true`。
- 模型切换（顺带复验）：`glm-4-plus 431ms`、`kimi-k3 385ms`、`deepseek-flash 369ms` 均成功，
  跨 provider 正常；切到 Kimi 后行内显示 `kimi-k3 Default`，切回 `DeepSeek-V4.1-Flash High`。
- 菜单打开：首次 486ms，缓存命中 4ms。
- `npm test` 245 pass / 0 fail；启动日志无 error。
- 截图：`outputs/workbench-terminal-112-model-root.png`（两行入口）、
  `-113-effort-menu.png`（推理等级四档）、`-114-effort-max.png`（切到 Max）、`-115-kimi.png`。

### 遗留
- 推理等级同样受 DSH 会话写锁约束（桌面版占着同一条会话时切不动）。
- 缓存 60 秒内如果 DSH 侧换了 provider 配置，工作台要等缓存过期才看到新条目；点 SYNC 不影响这块。

---

## 2026-11-18 · 插件页「打开插件市场」改成真的打开 DSH

### 原来为什么是假的
`plugins-market` 原来的实现是 `t76.show('work')` + `mapCmd('openPlugins')`：
`openPlugins` 去点 DSH 的「插件」按钮，可那个 DSH 视图是**挂在后台的 0×0 隐藏视图**，
点了用户什么也看不见 —— 等于按钮没功能。

### 改法
- `hall:open-native` 支持参数：`openNative('plugins')`。
  新建（或复用）独立的 1180×820 DSH 窗口 → 等加载 → 自动点「插件」→ 自动切到「插件市场」标签。
- 新增 `clearOnboarding()`：每个新 DSH 窗口都要自己走一遍 6 步授权引导
  （状态按 webContents 算，cookie 里没有），引导层盖在界面上，不点掉界面就看不见。
  判定「导完没导完」用页面里还有没有引导文案，不能用「找不到按钮」——
  页面刚加载、React 还没渲染时也找不到按钮，会误判成已通过。
- 引导按钮只认**原生 `el.click()`**：它的 `__reactProps` 里没有 onClick（模型菜单那种才需要调闭包）。
- 点「插件」和 tab 用轮询 tick（最多 16 次 × 500ms），等面板渲染出来再点市场标签。
- 「在 DSH 中打开」（设置页）也顺手接上清引导，不再停在那 6 屏。

### 实测
- 点「打开插件市场」→ 新窗口 1180×788，标题「插件」，tab `插件市场 aria-selected=true`。
- 引导自动走完（01/06 → 无），不用手动点。
- 窗口已存在时再点：focus 并重新切到市场标签，不会重复开窗（DSH target 始终 2 个：隐藏视图 + 该窗口）。
- `npm test` 245 pass / 0 fail；启动日志无 error。
- 截图：`outputs/workbench-terminal-116-plugin-market.png`。

### 遗留
- 新窗口里也会带上桌宠注入的 dshwv 浮层（鲸鱼娘），因为注入脚本对所有 DSH webContents 生效；
  功能不受影响，要干净得给注入加一道「只对隐藏视图生效」的判断。
- 引导是自动点击，6 步大约要 5—8 秒才看到界面，窗口会先停在授权页一下。

---

## 2026-11-18 · 团队模式第一步：打开 DSH 子智能体模型路由 + 工作台 TEAM 页

### 先说结论：真的卡在哪
团队模式不是「工作台写个配置就能跑」。Lead 派 Coder/Tester 走的是 DSH 的 `subagent`，
而 DSH 里有一个开关决定「Agent 能不能给子智能体换模型」。实测它**原本是关的**：

- 位置：DSH → 插件 → 已安装 → 子智能体
- 关着时：`子智能体使用配置的默认模型或继承父 Agent 的模型` —— 三个职责共用一个模型
- 顺手读到：最大递归深度 = 1、并行上限 = 8（跟文档要求一致）

### 这次做了什么

**1. 打开开关并授权 9 条路由**

在 DSH 界面里开「允许 Agent 为子智能体选择模型」，勾选三家文本模型，保存。落盘位置：

```yaml
# ~/.dsh/profiles/web/cordis.patch.yml
- id: subagent-model-selection-settings
  name: "@deepseek-ai/dsh-tool-subagent/model-selection-settings"
  config:
    enabled: true
    allowedModels:
      - provider: deepseek-official   # deepseek-flash / deepseek-v4-pro
      - provider: deepseek-account    # 同上两条
      - provider: moonshotai-cn       # kimi-k3 / kimi-k3.1-pro / kimi-k2.6
      - provider: glm                 # glm-4-plus / glm-4-flash
```

两个视觉模型（`glm-4v-plus` / `glm-4v-flash`）没勾。reload 后复查仍是 9/11，
说明真写进去了。**只影响新会话**：已经开着的会话还按旧策略走。

**2. 新模块 `src/hall/team-bindings.js`**

- 存 `<userData>/bindings.json`：`{ version, mode: solo|team, bindings: { lead|coder|tester: { character, provider, model } } }`
- 为什么每个职责单独存 provider + model：桌宠角色说 `deepseek-chat` / `kimi-k2-0905-preview` / `glm-4.6`，
  DSH 那边能调的是 `deepseek-flash` / `kimi-k3` / `glm-4-plus`，**两套名字对不上**，
  必须显式映射，不能拿角色的 model 字段直接当 DSH 路由。
- 文件坏了回默认值，不连累启动；写入走原子写。

**3. 预检（直接读 DSH 的 patch 文件，不依赖 DSH 在线）**

- `parseSubagentPolicy` / `parseProviders`：自己写的小解析器，只认这两段
- Key 检查：`apiKeyEnv` → 环境变量或 `~/.dsh/.credentials.yaml` 的 `refs` 键名
- 工作区可写：`fs.accessSync(W_OK)`；前端拿不到当前会话目录时，主进程退回最近一条会话的 cwd
- 四种结果：开关没开 / 路由不在白名单 / 缺 Key / 工作区不可写，每条都给出修复方向

**4. 工作台新页面 `TEAM`**（功能栏 PLUGINS 下面）

- 三行矩阵：`LEAD / CODER / TESTER` × 角色下拉 × 模型下拉
- 换角色自动带出该角色的默认路由（DS→deepseek-flash、Kimi→kimi-k3、GLM→glm-4-plus）；
  默认那条不在白名单里就退到第一条能用的
- 模型下拉只列白名单里的 9 条，按 provider 分组；`deepseek-flash` 在两个 provider 下重名，收起时带后缀区分
- 单人 / 团队切换即时写盘；每次改动都重跑预检

### 实测
- `npm test` 261 pass / 0 fail（新增 `test/team-bindings.test.js` 16 条）
- 单人模式：2 项检查（开关、工作区）全绿
- 团队模式：8 项全绿 —— 开关 / 三条路由 / 三个 provider 的 Key / 工作区
- 改 TESTER 角色 GLM→DS：模型自动变 `deepseek-official/deepseek-flash`，`bindings.json` 同步，改回 GLM 也正常
- 截图：`outputs/workbench-terminal-124-team-solo.png`、`-125-team-mode.png`

### 遗留 / 下一步
- **只有配置，还没有执行**。`bindings.json` 目前没有任何地方消费：真正「Lead 拆任务 → 派 Coder → 派 Tester → 汇总」
  （文档 §8.3）还没接，那需要在 Lead 会话里注入任务单、等子 Agent 完成通知、做状态机。
- 动了白名单要**开新会话**才生效；老会话记着旧的精确路由表。
- 两个视觉模型没授权，将来要做「看图」类任务得回去补勾。

---

## 2026-11-18 · 团队模式第二步：真的跑通 Lead/Coder/Tester

### 先说最大的发现：DSH 自己就有 Team 模式

翻 `app.asar` 的时候发现的，之前一直以为是「要自己写调度」：

| 包 | 给模型的东西 |
|---|---|
| `dsh-tool-agent-team` | `team_task_create` / `list` / `get` / `update` 四个任务板工具 |
| `dsh-tool-subagent-control` | `send_message` / `wait_agent` / `list_agents` / `interrupt_agent` |
| `dsh-tool-subagent` | `subagent`（可带 provider+model）、`subagent_fork` |

`dsh-base` 的 `cordis.patch.yml` 里这几行**已经全部挂载**。缺的只是「给这个会话打开 Team 模式」。

开关的位置也查清了：**就在模型菜单 root 屏里**，第三个元素是一行 switch：

```html
<button role="switch" aria-label="启用智能体团队协作" aria-checked="false">
```

打开后 Lead 就多了任务板和队友工具；关掉不删任务和子代理，只是工具不再对模型可见。

**所以执行编排不该由工作台写。** 工作台只做三件事：把任务单塞进去、盯忙闲、记账。
写一套自己的调度器等于绕过 DSH 又造一个 DSH，还丢了权限和审计。

### 第二个坎：白名单只管「能勾」，会话才管「能用」

第一次跑通了流程，但 Lead 诚实地报错：

```
subagent 显式给 provider moonshotai-cn / kimi-k3 直接被拒：
child LLM route "moonshotai-cn/kimi-k3" is not allowed for this Session
本会话只授权 deepseek-official 一个 provider
```

去读 `dsh-tool-subagent/src/model-selection-settings.ts` 才明白：

```js
ctx.on('agent/created', async ({ agent }) => {
  ...
  } else if (target.firstLiveSeq === 0 && ...) {
    allowedModels = current.enabled ? current.allowedModels : undefined
  }
  if (allowedModels !== undefined) target.append('subagent/model-selection-policy', { allowedModels })
})
```

策略**只在会话第一次被 agent 打开时写一次**，而且要求当时全局开关是开的。推论：

- 打开开关**之前**建的会话，永远没有这份授权（不是配置没生效，是先天没有）；
- 有授权也是当时那一份，后来往白名单加模型，老会话不会补。

这就是 DSH 那句「仅影响新会话」的真正含义 —— 两层，比字面意思更严格。

实测验证（直接读会话日志里的 `subagent/model-selection-policy`）：

| 会话 | 建立时间 | 授权 |
|---|---|---|
| `session-ec3a64b5…` | 开开关之后 | 9 条路由 |
| `session-e609143d…` | 开开关之前 | 无 |
| `session-f428118a…`（终端一词含义）| 早已存在 | 无 |

### 这次做了什么

**1. `dsh-map.js` 的团队开关**

- `teamSwitch()` / `teamIsOn()` / `readTeamState()` / `teamToggle(want)`
- `cmd('teamState')`（开菜单读一次再关，约 250ms）、`cmd('teamToggle','on'|'off')`（约 370ms）
- 关闭时如果已经跑过模型请求，DSH 会弹确认框 → `confirmTeamOff()` 在 dialog 里找「确认/停用」

**2. `src/hall/team-brief.js`（新）**

按模式产两种任务单：

- `solo`：用户原话 + 产物目录。**不塞任何团队指令** —— 单人模式下模型会去找根本不存在的队友。
- `team`：任务 + 你是谁（含 Lead 自己的 provider/model）+ 你手上的人（每个职责的名字、模型、说话口径）+ 怎么派（provider 和 model 必须一起给）+ 硬规则。
- 人格只取**工作口径**（判断风格），不搬桌宠那套撒娇/叹气。
- 同一个角色兼任两职时点出「和你是同一个角色」，否则 Lead 会当两个人派。
- 缺路由时写「没配路线」，不编造 provider。

**3. `src/hall/team-runner.js`（新）**

主进程执行器，状态机 `queued → running → waiting → done/failed/cancelled`：

- 先预检（不过就不发）
- 派发 `mapCmd('send')`，25 秒内没变忙就当没送进去
- 重试只针对**派发失败**，最多 2 次；任务本身的失败由 Lead 重试
- 盯忙闲，超时 30 分钟；取消走 `cmd('stop')`
- 完成后等 1.2 秒再取最后一条 assistant 消息当汇总（忙闲比消息早变）
- 每次跑完记一行 `<userData>/team-runs.jsonl`（任务文本截断 200 字）

**4. 会话级授权检查**

- `session-store.readSessionPolicy(id)`：直读日志找 `subagent/model-selection-policy`
- `checkTeam` 新增一项「这个会话的模型授权」：绑定的路由不在里面就红，并说明「换个新会话」
- 读不到日志时**不误报**（返回 null 就跳过这一项）

**5. TEAM 页加了任务区**

任务输入框（⌘/Ctrl+Enter 开跑）+ `[ 开始 ]` / `取消` + 状态行 + 汇总输出 + 「将发到：<会话名>」+「团队协作 · 已开」。

**6. 顺手修掉一个列表噪音**

Lead 派出去的 Coder/Tester 也会写 projcache，于是会话列表里冒出「你是 Coder「coder」…」这种标题。
DSH 给主会话的 id 是 `session-<uuid>`，子会话是裸 uuid —— `listSessions` 按这个前缀过滤。

### 实测（真跑，不是模拟）

任务：在 `outputs/` 建 `team-demo/`，写 `squares.md`（1—5 平方表）和 `README.md`。

- 88 秒跑完，状态 `queued → running → waiting → done`
- 产物真的落盘：`squares.md`（102 字节，5 行表全对）、`README.md`（72 字节）
- Lead 建了 task-1 / task-2，owner 分别是 coder / tester，串行依赖
- **模型验证**（读子会话日志的 `request/header.config`）：

  | 角色 | 会话 | provider | model |
  |---|---|---|---|
  | Coder | `16bf9f92…` | `moonshotai-cn` | `kimi-k3` |
  | Tester | `1a73335f…` | `glm` | `glm-4-plus` |

  即 M6 判据「Lead=DS、Coder=Kimi、Tester=GLM 跑通一个任务」达成。

- `npm test` 288 pass / 0 fail（新增 `team-brief` 11 条、`team-runner` 12 条、会话授权 5 条）
- 截图：`outputs/workbench-terminal-126-team-run.png`（空任务区）、`-127-team-done.png`（跑完）、`-128-team-ready.png`（9 项全绿）、`-129-team-old-session.png`（老会话红一条）

### 遗留
- **老会话救不回来**。要么换新会话，要么等 DSH 提供「给已有会话补授权」的入口。
- 白名单加了模型，已存在的会话不会补；预检能报出来，但没有一键修。
- 工作台不读任务板投影，`team_task_*` 的进度只在 DSH 自己的菜单里看；TEAM 页只有粗粒度状态。
- 取消只调 `cmd('stop')` 停主会话，已派出去的子 Agent 要等它自己结束（DSH 的 `interrupt_agent` 只有模型能调）。
- 团队任务会往会话里写消息，跟用户自己聊天混在一起；目前没法标记「这是团队任务」。

---

## 2026-11-18 · 取消真能停了 + 帮助页重写

### 取消为什么之前停不干净

点 STOP 只停主会话。Lead 停了，已经派出去的 Coder/Tester 各自是独立的 activation，
会自顾自跑完 —— 这就是「点了取消它还在动」。

DSH 其实留了口子，藏在 `dsh-subagent/src/index.ts`：

```ts
@Remote({ name: 'interruptByUser', resources: { session: childSessionId => childSessionId } })
interruptByUser(childSessionId: SessionId): SubagentInterruptReceipt
```

注释写得很清楚：这是 `SubagentInterruptAuthority` 里的 `{ kind: 'user' }`，**trusted host operation**。
模型用的 `interrupt_agent` 走的是 `{ kind: 'ancestor' }`，只有创建者能调；用户这条是另一条路。

### 怎么调

`@Remote` 方法挂在 `dsh-subagent` 的 Typert 面上，客户端调用走
`ctx.connection.rpc.call('/api', endpoint, ...)` → 实际是一个同源 POST。所以格式是：

```
POST /api/subagents/interruptByUser
{ "type":"client-request", "rpcId":"<uuid>", "method":"subagents/interruptByUser",
  "payload": { "args": { "childSessionId": "<id>" } } }
→ { "result": { "ok": true, "value": { "accepted": true } } }
```

踩到的三个坑：

1. **namespace 是 `subagents`，不是 `subagent`**。`subagent/interrupt`、`subagent.interrupt` 全是 404。
2. **payload 要多包一层 `args`**，直接给 `{ childSessionId }` 会被拒：
   `gateway/internal: Remote payload must contain exactly one plain-object args field`。
3. **`accepted: true` 只代表请求被收下**，不保证目标存在或在跑 —— 对已结束的子 Agent 也返回 true。

因为工作台本来就在 DSH 页里跑脚本（`dsh-map.js`），同源 fetch 自动带 cookie，
不需要另做鉴权，也不用碰主进程的网络层。

### 一轮中断不够

第一次改完实测：子 Agent 日志里确实出现了

```
turn/end { "turn": 1, "reason": { "kind": "aborted", "reason": { "kind": "user" } } }
```

但紧接着又出现 `turn/start { "turn": 2 }`，还带着一条
`Agent lead sent a message: 你刚才被中断了，task-3 仍是 in_progress...`

Lead 被「任务没做完」这句叫醒了，转头把队友又拎起来。所以 `stopEverything()`
改成三轮：停 Lead → 打断队友 → 再停一次 Lead，最多三轮。

改完重测：子 Agent 只有 `turn/1`，`aborted/user`，**没有 turn/2**，父会话也没再派新的。

### 这次的改动

| 位置 | 改了什么 |
|---|---|
| `session-store.js` | `readLiveChildren(id)` / `liveChildrenFromLog(text)`：从日志里取最后一轮 `subagent/catalog` 的 childId |
| `dsh-map.js` | `cmd('interruptChildren', ids)`：逐个 POST，返回 `{ok, accepted, results}` |
| `main.js` | `stopEverything()`：三轮「停—断—再停」；`hall:stop-all`；`hall:team-cancel` 也带上它 |
| `preload.js` | `stopAll()` |
| `renderer.js` | STOP 按钮改走 `stopAll()`，提示「已停手，打断 x/y 个队友」 |
| `session-store.js` | `listSessions` 过滤子会话（主会话 id 是 `session-<uuid>`，子会话是裸 uuid） |
| `ui-router.js` | `newTeamSession()`：新建会话 → 等列表跟上 → 开团队 → 顺手把工作台切到团队模式 |
| `index.html` | TEAM 页加「新建会话并开团队」 |
| `index.html` | **帮助页整块重写**，9 节：连接 / 工作台 / 会话 / 模型与推理等级 / 团队模式（5 小节）/ 招式库 / DSH 配置与插件 / 快捷键 / 出问题时 |

### 为什么必须有「新建会话并开团队」

会话级授权（`subagent/model-selection-policy`）只在会话第一次被 agent 打开时写，
老会话永远没有，而且没有补救接口。预检能报出来，但报出来也没用 —— 只能换会话。
所以把这个动作做成一键：新建 → 开开关 → 重查 → 切团队模式，一次点完。

提示语按结果分支：DSH 那边开关没开成功就说没开成功，不假装成功。

### 验证

- `npm test` **294 pass / 0 fail**（新增 `test/session-children.test.js` 6 条）
- 真跑一条团队任务 → 出现 Coder 子会话 → 点「取消」：
  - runner 状态 6 秒内变「已取消」
  - 子会话日志：`turn/end reason = aborted/user`，之后无新 turn
  - `stopAll()` 返回 `{stoppedNow:true, children:1, accepted:1, failed:0}`
- 一键新建：新会话建好、`teamToggle` 打开、预检 8 项全绿、`mode` 自动切到 team
- 删掉了两个测试会话（进废纸篓）：`session-58307601…`（取消测试）、`session-fbafd4a9…`（质数表测试）
- 截图：`outputs/workbench-terminal-130-help.png`（帮助页）、`-131-team-new.png`（一键新建）、
  `-132-running.png`（跑着）、`-133-cancelled.png`（已取消）

### 遗留
- `readLiveChildren` 靠「最后一条 turn/start 之后的 catalog」判断，如果 Lead 在**同一轮里**
  反复派同一个名字的队友，只会看到一条（childId 相同，其实是同一个 Agent，无妨）。
- 直接点对话区的 STOP（不是 TEAM 页的取消）不会通知 team-runner，
  那一轮的执行记录会记成「完成」而不是「取消」。
- 打断是火-and-forget：`accepted: true` 之后不再等它真的停下，日志里可能还有一两个 step 收尾。

---

## 2026-11-18 · 主对话成为唯一入口

### 之前哪里别扭

团队模式做出来以后，任务要在 TEAM 页下面那个框里写，跟平时的对话是两个地方。
而且单人模式下 TEAM 页照样显示三个职责的矩阵和一整个任务框 —— 那套东西在单人模式里一条都不成立，
摆在那儿只会让人以为"没生效"。

### 改了什么

**1. 主对话发出去就派任务**

`renderer.js` 的 `send()` 先问 `window.__wbTakeSend(payload)`：

- 返回 `false`（单人模式）→ 照旧 `cmd('send')`
- 返回 `true`（团队模式）→ 那条已经包成任务单交给 Lead 了，别再发原话

`ui-router.js` 里 `takeSend()` 负责打包和调用 `hallAPI.teamRun`，跟 TEAM 页那个「开始」共用同一份逻辑
（`startTeamRun` 现在直接调 `takeSend`，不再自己写一遍）。

附件顺序没变：先 `attach` 图片，再决定走哪条路。文档类附件本来就拼进正文，所以团队任务单里会带着文档内容。

**2. 模式徽标**

`#compose-panel` 的标题行加 `#wb-mode-badge`：

- 单人 → `单人`，低调描边
- 团队 → `团队 DS→KIMI→GLM`，实心亮色

点一下跳 TEAM 页。`paintTeamMode()` 负责同步，`saveTeam()` 之后也会重画。

**3. 单人模式收起矩阵**

`paintTeamMode()` 里按 `team.mode` 控制 `#team-matrix` / `#team-run` 的 `hidden`，
换成 `#team-solo` 那段说明。预检一直留着 —— 单人模式下它也显示连接和工作区状态。

**4. 主对话里的状态行**

`#wb-runline`：`TEAM · 跑着`、`TEAM · 完成`，运行中带「取消」。终态且当前是单人模式时，
前缀会变成「上一轮团队任务 · 」，避免让人以为刚发的那条进了团队。

### 踩的坑：`busy` 读错了信号

改完第一版，从主对话发团队任务，25 秒后报「发出去了但 DSH 没开始跑」—— 但会话日志里任务明明跑完了。

根因是我把 `readBusy` 改成了「现查」：

```js
readBusy: async () => {
  const res = await runMapCmd('state');   // ← dsh-map.js 里根本没有 state 这个命令
  return Boolean(res && res.busy);
}
```

`cmd('state')` 落到 default 返回 `false`，包成 `{ok:false}`，于是永远是「不忙」。

改成读 `lastMapState.busy` 也不对：那是 3 秒一帧的快照，字段会滞后，实测在跑着的时候读到 `false`。

最后一查，页面里其实有两条信号：

- `dsh-map.js` 的 `snapshot().busy` → 3 秒节流快照
- `dsh-probe.js` 盯 `[aria-label="停止生成"]` 按钮 → 250ms 防抖，走 `hall:dsh-event` → `dshBusy`

**用 `dshBusy`**。它一直是桌宠动画的状态源，在真实生成状态上比快照可靠得多。

顺带把 `team-runner.js` 的 `busyState()` 改成 async —— 这样 `readBusy` 将来要现查也不会踩「Promise 恒为真」的坑。

### 帮助页

- 05 节从「团队模式」改成「单人模式与团队模式」：加了对照表、模式徽标、为什么单人模式收起矩阵、
  任务单里自动带什么、预检九项、状态行、取消、产物位置
- 新增 10 节「保姆级：从零跑一个团队任务」：10 步 + 6 条常见岔路
- 另写了 `docs/GUIDE_TEAM.md` 作为可分享/可打印的完整版

### 验证

- 团队模式从主对话发任务 → 排队 → 跑着 → 完成（约 9 秒），`outputs/team-ok.md` 生成
- 单人模式发消息 → 走普通路径，不产生团队 run
- 切模式时矩阵/说明块/徽标三处同步，`npm test` 294/0
- 截图：`outputs/workbench-terminal-137-solo-badge.png`、`-139-team-on.png`、`-140-team-badge.png`、
  `-143-team-runline.png`、`-144-help-new.png`、`-145-guide-bottom.png`、`-146-team-page-final.png`

---

## 2026-11-18 · TEAM 页去掉任务框，模式切换搬进来

### 为什么

任务已经统一在主对话发了（上一轮改的），TEAM 页底下那个 textarea + 「开始」按钮就成了第二个入口 ——
留着只会让人犹豫「到底在哪发」。而且它占着页面上最显眼的一块。

### 改了什么

- 删掉 `#team-run-task`（textarea）和 `#team-run-start`（开始按钮），`startTeamRun()` 和它的 ⌘/回车监听一并删掉
- 单人/团队切换从顶部 toolbar 搬进这块空白，做成两个大按钮（`.wb-mode-row` / `.wb-mode-opt`），
  每个下面一行说明：单人「一个模型直接回答，不拆解、不派队友」，团队「Lead 拆解，Coder 写，Tester 验，最后汇总」
- 这块（`#team-run`）现在**永远显示**。不能再按模式整体隐藏 —— 它是切回团队的唯一入口，
  藏起来就死锁了。改成只切内部：solo 时隐藏「将发到」和状态区，团队时显示
- 「团队协作 · 已开」从底部栏移到标题行，和「将发到」并排
- TEAM 页的状态只在 `live` 或 `failed` 时显示，完成/取消那种旧账不再挂在这儿（主对话的状态行有）
- toolbar 现在只剩：重新检查、新建会话并开团队（模式徽标后来移到对话顶栏）

### SYNC

顺手补了 tooltip。它做的是 `loadSessionIndex(true)` + `loadDetail(detailId, true)`：
从 `~/.dsh` 把会话列表和当前会话的消息重读一遍。纯读，不重启 DSH、不改数据。
帮助页 02 节也补了一段说明（连同 NATIVE VIEW）。

### 验证

- 页面上已无 textarea / 开始按钮，模式块两个按钮可切换
- 切单人：矩阵隐藏、状态区隐藏、solo 说明出现，模式按钮仍在（能切回）
- 切团队：全部恢复，`团队协作 · 已开` 正常读出
- 主对话派发链路不受影响（`takeSend` 未改）
- 截图：`outputs/workbench-terminal-152-mode-box.png`、`-153-mode-box2.png`、`-154-mode-solo.png`、`-155-mode-final.png`

---

## 2026-11-18 · 模式徽标移到顶栏 + 动画素材盘点

### 改了什么

- `#wb-mode-badge` 从 INPUT 标题行（ATTACH 左边）移到对话顶栏，放在 SYNC 左边
- 团队模式只显示「团队」，不再把 `DS→KIMI→GLM` 塞进 18px 高的徽标；单人仍显示「单人」
- 启动时读绑定失败会退避重试（8 次），读不到就先显示「—」，避免把「单人」当事实画出去
- 帮助页 05、10 和 `docs/GUIDE_TEAM.md` 的「输入框右上角」统一改成「对话区顶栏、SYNC 左边」

### 验证

- 顶栏顺序：`[团队] [SYNC] [NATIVE VIEW]`，同一行，徽标 `x=946 / SYNC x=992`
- 单人态：`[单人]`，透明底；团队态：`[团队]`，实心亮色
- INPUT 标题行只剩 ATTACH
- 主对话派发链路未改；`npm test` 294/0；无 JS 报错
- 截图：`outputs/workbench-terminal-159-top-badge.png`、`-160-top-badge-solo.png`

### 动画素材盘点（未接）

> 这是 11-18 的中间快照；11-19 已接入并修正团队时序，以 `docs/HANDOFF_ANIMATION.md` 为准。

- 工作台动画已在第九轮接入：`src/hall/assets/anim/{idle,work,approval,terminal}.webp`，
  640×360，来源就是 `素材/像素动画/客厅/` 的四组帧
- 素材侧现状：客厅 工作 8 / 待机 8 / 看终端 8 / 批准 10，单角色 DS/Kimi/GLM 各三状态，
  另有 1280×720 源帧和 GIF；桌宠本体的 Kimi/GLM 三档立绘与动作已在 `src/assets/models/`
- 接入前缺口：客厅无 `manifest.json` / `atlas.json` / spritesheet / `frames-clean` / `overlays` / `HANDOFF.md`；
  批准帧的 `!` 和气泡是烘焙的；DS 单角色只有 3 张关键帧，8/10 帧只在 GIF 里；
  待机与看终端的 GIF 因重复帧被压成 7 帧，接帧序列时要按 GIF 的实际时长展开

---

## 2026-11-18 · 工作台动画接入：manifest + 序列帧

### 依据

接入契约在 `素材/Prompt-Pet-多模型多角色-实现提示词.md` §8.5，不在 `素材/像素动画/` 里。
预览产物在 `Desktop/备用/桌宠/outputs/workbench-anim-review/`，但只有 GIF，没有 manifest。
因此按 §8.5 自己生成 manifest 和 spritesheet，**没有改素材源**。

### 资源

- 新增 `scripts/build-anim-assets.py` 和 `npm run anim:build`：读 `~/Desktop/素材/像素动画/`，生成 13 张 1280×720
  无损 WebP spritesheet + `manifest.json` + `manifest.js`（file:// 页面用 script 加载）
- 场景：`team/{idle,work,terminal,approval}`、`ds|kimi|glm/{idle,work,approval}`
- 单角色 idle/work 8 帧 + 首帧回环；DS approval 10 + 首帧；Kimi/GLM approval 用最终
  5 帧 clip + 首帧（6 帧），按 §8.5「以实际 clip 为准」
- 团队 idle/work/terminal 各 8 帧、approval 10 帧，首尾同帧
- 旧的 640×360 `anim/{idle,work,approval,terminal}.webp` 保留但不再被代码引用

### 播放器

- `renderer.js` 用 CSS sprite + requestAnimationFrame 读 manifest，不再用 GIF
- 单人：按 `modelCur.provider/model/name` 选 DS/Kimi/GLM 房间；非预设回退 DS
- 团队：客厅；`work ↔ terminal` 硬切，其他状态 150ms crossfade
- 状态：`state.approvals` > `busy` > `idle`；`terminal` 只给团队非预设模型
- 修复旧映射：之前 `stage === 'auth'` 被当成 approval（那是登录授权页），现在看真正的批准队列
- 窗口失焦/隐藏暂停，回来从当前相位继续；`prefers-reduced-motion` 去掉过渡
- 16:9 取景框按容器短边等比计算，不拉伸、不裁人物

### 验证

- `npm test` 297/0（当时；11-19 加团队时序断言后 298/0）
- 13 张 sheet 全部能在页面加载，尺寸 10240—14080×720
- 单人真实短消息：`ds/idle → ds/work → ds/idle`，截图 `outputs/workbench-anim-165-solo-work.png`
- 单人场景截图 `-163-solo-ds.png`；团队恢复 `-164-team-restored.png`
- 失焦 900ms 背景位置不变，聚焦后继续
- 批准态用 DSH 页面临时 DOM 夹具实测：`ds/idle → ds/approval → ds/idle`，夹具已移除；截图 `-168-approval.png`


---

## 2026-11-19 · 素材盘点与动画时序修正

### 盘点

- `~/Desktop/素材/像素动画/` 213 个文件，`动作/` 18 个文件；客厅四组 8/8/8/10，单角色 DS 源目录只有 3 张/状态，完整帧在 final GIF。
- 应用侧 13 个 clip、13 张 WebP、约 43MB；Kimi/GLM 动作立绘已在 `src/assets/models/`。
- 素材侧仍缺 `客厅/manifest.json`、`atlas.json`、`frames-clean/`、`overlays/`、`HANDOFF.md`；
  但 `frames-clean`/overlays 按 16:40 §8.5.3 与 D47 **暂缓**，不是当前阻塞。
- 契约要求「整页 16:9 背景 + 半透明浮层」，当前仍是三栏、动画在中间 916×272 条里；
  下一会话先确认是否按 E1 改。
- 团队批准队列 UI 未做；动画只对 `state.approvals` 反应，`dsh-map.js` 已有 approve/deny 入口。

### 修正

- 团队 clip 时效之前统一 260ms，慢于源 GIF；改为 idle 220ms、work/terminal 240ms、approval 260ms。
- `test/anim-manifest.test.js` 新增团队时序断言；`npm test` **298/0**。
- Kimi 单人场景实测：`kimi-k3` + `kimi/idle.webp`，截图 `outputs/workbench-anim-166-kimi-solo.png`。
- 交接文档：`docs/HANDOFF_ANIMATION.md`。

---

## 2026-11-19 · 职责行改为按模型显示 + 看终端按模型触发

**改了什么**
- 团队职责矩阵第一格：从「角色名 + 角色下拉」改成只读的大模型品牌
  （DeepSeek / Kimi / GLM / 其他 provider 原名），型号只留在右侧下拉。
- 角色降级为内部人格字段，界面不再暴露；D69。
- 新增 `src/hall/model-variant.js`（`variantOf` / `isPreset`），单人房间和
  团队看终端共用一份归类规则。
- 「DS 看终端」从看 `character` 改成看 `provider/model`：三职责任一归不到
  三档预设、且团队忙时，演 `team/terminal`。
- 帮助页第 2 步文案同步；`test/model-variant.test.js` 8 项。

**怎么验的**
- 矩阵渲染：LEAD=DeepSeek / CODER=Kimi / TESTER=GLM，右侧下拉仍是
  `deepseek-flash · DeepSeek`、`kimi-k3`、`glm-4-plus`，截图
  `outputs/workbench-anim-172-model-brand.png`。
- 归类：`lead:ds / coder:kimi / tester:glm`；把 tester 临时改成
  `ark/doubao-pro` 后变 `other`，恢复后回 `glm`。
- `npm test` **318/0**。

---

## 2026-11-19 · 批准队列 + terminal 随机起始帧（E1 不采用）

### 决定

- **E1 整页 16:9 不采用**，工作台保留三栏、动画留在中间条里（D68）。
  用户明确要求不改动画位置；右栏入口和左栏会话密度都不适合为整页背景重排。

### 改动

- 新增 `src/hall/approval-queue.js`（纯逻辑）：`planQueue` 只放行第一张未提交的卡，
  `pruneSubmitted` 清掉消失/过期的提交标记，`formatApprovalText` 压平并截断正文。
- 新增 `src/hall/anim-cycle.js`（纯逻辑）：`offsetForIndex` / `frameIndexAt` / `pickStartIndex`。
- 工作台对话区顶部新增 `#wb-approval`：标签、`第 1 / N 张`、正文（2 行截断）、批准/拒绝、
  NATIVE VIEW；同一时间只显示一张，点完立刻让位给下一张。
- `dsh-map.js`：
  - 真实批准卡实测是 `.ImxglW_root > .ImxglW_card > [拒绝][允许一次]`，**没有 `role="dialog"`**；
    改为从「允许」按钮向上找含拒绝按钮且正文足够的祖先，老选择器留作兜底；
  - 每张卡生成稳定 `key`（正文 djb2 + 同文本序号），`approve/deny` 优先按 key 定位，
    避免 DSH 删掉第一张后索引前移点错卡。
- `renderer.js`：
  - `animWantState` 改用队列口径（还有几张没点），点完最后一张立刻回 work/idle；
  - 团队 `terminal` 每次进入随机起始帧，段内仍按 manifest 顺序循环；
  - 动画与队列共用同一份 `approvalPlan`。

### 验证

- `npm test` **310/0**（新增 `approval-queue` 7 项、`anim-cycle` 5 项）。
- 夹具链路：两张假卡 → 只显示第一张、`第 1 / 2 张`、后面 1 张排队；
  批准第一张 → 点中 `pet-fixture-1:approve`、推进到第二张；拒绝 → UI 隐藏、动画回 `team/idle`。
- **真实卡**：让 Lead 写工作区外文件触发 `danger-full-access` 批准卡，
  工作台显示完整正文并切 `team/approval`；点「批准」后 DSH 卡消失、命令执行、
  文件写入成功、动画回 `team/idle`。截图 `outputs/workbench-anim-169-real-approval.png`。
- terminal 随机起始帧：伪造未知队友 + busy，进入 4 次，起始帧分别为 0/3/1/4，
  之后按顺序循环（每次 12 个采样点）。验证后已恢复 bindings 与 composer 状态。
- 失焦：`blur` 后背景位置冻结，10 秒内 `TaskDuration` 只增长 21µs、`ScriptDuration` 为 0；
  321 秒后 `focus`，动画从当前相位继续（6 个不同位置），堆内存稳定在 2.1MB。
- GLM 单人：`glm-4-plus` + `glm/idle.webp`，徽标「单人」，截图 `outputs/workbench-anim-170-glm-solo.png`；
  截图后已切回团队 / DS。
- 冷启动复验：重启 Electron 后新 `dsh-map.js` 正式注入，夹具卡能识别、能拒绝、能清空；
  hall 两个新模块均加载，无报错。

---

## 2026-11-19 · 工作台五项改造（门/字号/文案/角色名/模型下拉）

### 改了什么

- **气闸门 + 中央齿轮**（`src/hall/index.html`、`terminal.css`、`renderer.js`）
  - `#wb-vault` 叠在 `.t76-anim` 上：上下导轨、两个状态灯、两扇门、中缝、铭牌。
  - 换模型 / 单人↔团队时：关门 860ms → 换 clip → 停 120ms → 开门 780ms；
    门撞停带轻微回弹。
  - 关门态中央是**独立整圆齿轮**（inline SVG，18 齿、R94/R73、20° 等分），
    合拢必为正圆；`z-index` 高于中缝，合拢时压住缝。
  - 开门态门不消失，停在两侧空白带，各露 13% 门宽（≈59px）；首帧用
    `data-boot` 跳过「从中间滑开」。
  - 兜底：`paintAnim` 正常路径自愈回 open；换帧异常 1.88s 强制开门。
- **字号**（`terminal.css`）：全表 8/9/10px 统一 +1（8→9、9→10、10→11），
  一次性正则映射避免链式连跳；备份在 `.deepworks/tmp/terminal.css.bak`。
- **登录文案**（`index.html` + `renderer.js` + 主窗口 `index.html`）：
  「先连上你的 DeepSeek Harness」。
- **角色名**（`src/renderer.js` `CHARACTER_BY_TEMPLATE`）：
  DS → 大肥鱼、GLM → 嘎拉嘛、Kimi 不变；模型中心条目名（DeepSeek/Kimi/GLM）不动。
- **团队模型选择**（`ui-router.js` + `terminal.css`）：原生 `<select>` 换成
  自定义 `.wb-team-route` 下拉（深色、分组、勾选、Escape/点空白关闭）；
  第一格改成只读品牌（D69）。

### 怎么验的

- `npm test` **318/0**。
- 门：关门态 `transform` = 0、开门态 = −397.59px（容器 914 宽），
  齿轮 closed 时 opacity 1 / open 时 0；手动写 `closed` 再触发重绘，门自动回到 open。
- 实机（正常 `npm start`，无调试端口）：托盘、三组快捷键、天气都正常；
  工作台门停在两侧空白带，字号明显变大，团队页第一列 DeepSeek/Kimi/GLM、
  下拉展开为暗色分组菜单。
- 角色名：⌃⌥P 显示桌宠后 `#bubble-title` 文本为「大肥鱼」。
- 登录文案：主窗口与工作台 `#onboard-title` 均为「先连上你的 DeepSeek Harness」。
- 截图：`outputs/workbench-vault-4-gear.png` → `-5-gear.png` → `-7-gear-final.png`
  （齿轮迭代）、`-8-open-edge.png`（门停两侧）、`workbench-live-1/2.png`（实机）、
  `workbench-live-matrix.png` / `workbench-live-dropdown.png`（团队页与下拉）。

---

## 2026-11-19 · 门带半齿轮 / 添加工作区 / 三态状态栏 / Windows 同步

### 改了什么

- **门**（`index.html`、`terminal.css`）
  - 开门露出 13% → **22% 门宽**（914px 容器约 100px），`translateX(±78%)`，
    `data-boot` 与 shut/open 关键帧首尾同步改到 78%。
  - 删除独立 `.wb-vault-gear` 整圆层，齿轮 SVG 复制进两扇门：
    左门 `right: calc(var(--vault-wheel) / -2)` + `clip-path: inset(0 50% 0 0)`，
    右门对称；`--vault-wheel: clamp(104px, 40%, 152px)`。
  - 门 `z-index: 2`、seam `z-index: 1`，合拢时齿轮压住中缝。
- **状态栏**（`renderer.js`）：新增 `hallApprovalPending`、`statusLabel()`、
  `paintStatusLabel()`；顶部徽标与 `#meta-state` 统一显示
  `请求批准 / 工作 / 空闲`，`renderApprovals` 里同步批准数。
- **添加工作区**
  - `workspaces.js` 新增 `add(file, dir)`：校验目录、去重、原子写、补 `global.workspaceIds`。
  - 主进程 `hall:pick-workspace`：`dialog.showOpenDialog`（openDirectory + createDirectory）
    选择后直接登记，返回 `{ok,id,title,existed,restartHint}`。
  - preload 暴露 `pickWorkspace()`；左栏新增 `WS` 按钮，成功后 `loadSessionIndex(true)` + toast。
  - 新增 `test/workspaces.test.js` 4 项。
- **Windows**
  - `hall/main.js` 窗口加 `autoHideMenuBar: true`。
  - `hall/renderer.js` 启动时 `PlatformKeys.localizeShortcuts(document.body, IS_MAC)`，
    帮助页 `⌃⌥H / ⌃⌥P` 在 Windows 显示为 `Ctrl+Alt+H / Ctrl+Alt+P`。
  - `bootModel` 重试从 12×1.5s 放宽到 60×2s（约 2 分钟），失败日志每 10 次一条。

### 怎么验的

- `npm test` **316/0**（36 个文件；新增 workspaces 4 项）。
- 门：开门态 `matrix(1,0,0,1,-356.46,0)`（≈78%）；关门态 `0`；
  截图 `outputs/door-half-open.png`（两侧各一片半齿轮）、`outputs/door-half-closed.png`（整圆）。
- 状态栏：`#state-pill b` 与 `#meta-state` 均为「空闲」。
- 添加工作区：点 `WS` 后系统目录选择器出现（按钮文案「添加为工作区」），
  Esc 取消后按钮恢复可用；截图 `outputs/ws-dialog.png`。
- Windows 产物：`npx electron-builder --win dir --x64` 成功，
  `dist/win-unpacked/Prompt Pet.exe`（249MB），asar 内含 `src/hall/workspaces.js` 与
  `src/shared/platform-keys.js`；本机无 wine，未生成 nsis 安装器。

### 2026-11-19 · 专注模式动画区被撑大（修复）

- 现象：点 FOCUS 后动画区高度从 272px 涨到左栏整栏高度（约 700px），门和齿轮比例全变。
- 原因：`syncAnimHeight()` 把 `#status-rail` 的总高度当作 `--anim-h`，而专注卡片是临时插进
  状态栏的，一展开就把 rail 撑高，`ResizeObserver` 跟着把动画区拉长。
- 修法：算高度时减掉 `#focus-card` 的 `offsetHeight` 与上下 margin。
- 实测：展开卡片 → `--anim-h` 272px；开始专注 → 272px（门 closed、齿轮正常）；
  结束专注 → 272px、门 open。截图 `outputs/focus-fixed.png`。

### 2026-11-19 · 动画区：拆门 → CRT 换台 + 两侧墙

- 删除 `#wb-vault`（两扇门、齿轮 SVG、警示条、导轨、铭牌、门缝、状态灯）及全部 CSS/JS。
- 新增 `.t76-anim-wall.left/right`：砖缝（两条 repeating-linear-gradient）、竖管、
  呼吸壁灯（4.6s）、踢脚板、墙脚反光线；墙上不显示文字。
- 切换：`crtShut()` 给舞台加 `.is-crt-shut`（`scaleY 0.014` + 提亮）+ 给容器加 `.is-crt`
  （墙断电），260ms 后换 clip，120ms 后复位；兜底 `260+120+900` 强制复位。
- 专注：`crtHold(true)` 加 `.is-dim`（压暗）并 `animPause()`，不再遮挡画面。
- 修两个切换丢失场景的问题：
  1. 切换途中目标又变（换模式时模型回退）→ `finish()` 里比对 `animScene` 与目标，补一次；
  2. `data-wb-mode` 落到 body 后没人重绘 → 加 `MutationObserver` 监听并 `paintAnim()`。
- 验证：单人 `kimi/idle` ↔ 团队 `team/idle` 来回切换正常；
  CRT 关机态 `outputs/crt-switch-2.png`（画面压成亮线、墙变暗）；
  专注压暗 `outputs/crt-focus-dim.png`；墙面效果 `outputs/crt-wall-2.png`。
- `npm test` **316/0**。

### 2026-11-19 · 第二十二轮：墙上角色物件 / 退出登录 / 开机动画

**墙上的角色物件**
- `renderer.js` 新增 `WALL_ICON_SVG`（6 个 24×24 纯线条）、`WALL_SINGLE`、`WALL_TEAM_POOL`
  与 `paintWallIcons(scene)`；`paintAnim()` 取到 scene 后调用。
- 单人：DS=米饭/小鲸鱼，Kimi=月亮/长笛，GLM=眼罩/一筐鸡蛋。
- 团队：每次进入从鲸鱼/眼罩/长笛里随机抽两件，左右各一；退出团队即丢弃，下次重抽。
- `index.html` 两墙各加 `.t76-anim-icon`；`terminal.css` 54px、金色线条、淡光斑、260ms 淡入。
- 眼罩按立绘还原：黑色蕾丝眼罩、白色蕾丝虚线边、中央 × 缝线、右侧小铃铛。

**退出登录（DSH）**
- `credentials.js` 新增 `removeAccountGrant()`：只删 account grant，保留 device id 与 API Key。
- `main.js` 新增 `hall:sign-out`：删 grant → `signedOut = true` → 停服务 → 销毁视图 →
  清 `dshUrl` → `unconfigured`；`ensureDshServer()` 在 `signedOut` 时直接返回。
- 重新登录 / 保存 Key / 填地址 / 重连 / 重新探测都会清掉 `signedOut`。
- `preload.js` 暴露 `signOut()`；`ui-router.js` 新增 `t76.reset()`（同时清 `entered`）。
- 设置页 01 连接新增账号行：状态 + 「退出登录」，4 秒内二次点击确认；退出后回登录页并提示。

**开机动画**
- `index.html` 新增 `#wb-boot`：亮线 + `PROMPT PET / WORKBENCH // BOOT` + 三行状态 + 进度条。
- 动效：`scaleY(0.006) → 1`（420ms）、逐行 `is-on`（380/520/660ms）、1000ms 切页、
  1040ms 淡出、1380ms 移除；`prefers-reduced-motion` 直接跳过。
- `applyDshStatus('ready')`：`!bootPlayed && !t76.entered` 时先播动画，结束再 `show('work')`；
  退出登录把 `bootPlayed` 重置，重新登录会再播一次。

**怎么验的**
- `npm test` **320/0**（新增 `test/credentials.test.js` 4 项：删 grant 保留 key/device、
  无记录不动文件、空文件安全、write→remove 往返）。
- 图标：DS 米饭+鲸鱼 `outputs/workbench-r22.png`；Kimi 月亮+长笛 `outputs/wall-icons-kimi.png`；
  GLM 眼罩+蛋篮 `outputs/wall-icons-glm.png`；六件对比 `outputs/wall-icons-all.png`。
- 团队随机：三次进入分别是 `eyepatch+whale` / `flute+whale` / `flute+whale`；
  截图 `outputs/wall-icons-team-1.png`。
- 退出登录：先备份 `~/.dsh/.credentials.yaml`，实测后 `page=login`、`entered=false`、
  `dsh=unconfigured`、凭证里 `deepseek-account-platform/default` 0 条、DSH 进程已停；
  截图 `outputs/signout-login.png`。随后恢复凭证并 `reconnect()`，DSH 重新 ready，
  模型回到 `DeepSeek-V4.1-Flash`。
- 开机动画：`outputs/boot-1.png`（关机只剩一条亮线）、`outputs/boot-3.png`（三行状态）、
  `outputs/boot-6.png`（工作台）。

## 2026-11-19 · 挂件浮动 / GLM 铃铛 / 登录 CTA 对齐（第二十三轮）

**改了什么**
- 墙上挂件从「淡入后静止」改成**常驻上下浮动**：`@keyframes t76-wall-float`，幅度 ±9px；
  左 `top: 12%`、右 `top: 24%` 一高一矮；6.4s / 7.8s 双周期，右墙
  `animation-delay: -2.8s` 错开相位；淡入只保留 opacity，
  `prefers-reduced-motion` 下 `animation: none`。
- 鲸鱼重画：原版对称椭圆 + 居中大分叉尾，读起来就是一条普通小鱼；改成钝头、下颌鼓、
  上翘短尾、两股更长的喷水，尾尖收到 x≤19.7。
- GLM 第二件照立绘改：先看 `~/Desktop/素材/GLM-极致-待机.png` 眼罩右侧，确认是
  **圆球小铃铛**（球体 + 顶部提梁 + 腰下横缝 + 中间竖口），把鸡蛋换成铃铛；
  `WALL_SINGLE.glm = ['eyepatch', 'bell']`，团队池不变（鲸鱼/眼罩/长笛）。
- 登录页「开始连接」：`.t76 .primary` 是 28px 定高，被 `.login-cta` 的 `padding: 10px 18px`
  撑爆，文字贴到框底。`.login-cta` 加 `height: auto; line-height: 1.3`，高度回到 38.25px。

**怎么验的**
- CDP 量测 CTA：左右间距 56/56，上下 11.5/12.3，按钮高 38.25px。
- `getComputedStyle`：两墙 `animationName = t76-wall-float`，时长 6.4s / 7.8s；
  间隔 1.5s 取两次 transform（左 -3.29 → -8.79，右 +8.95 → +4.50），确认在动；
  两墙 `getBoundingClientRect().top` 相差 42.5px（101.2 / 143.7）。
- 实图：`outputs/workbench-r24.png`（左高右低 + ±9px 浮动，GLM 房间）、
  `outputs/workbench-r23.png`（DS 墙上实际 54px 效果）、
  `outputs/wall-icons-glm.png`（GLM 眼罩+铃铛）、`outputs/login-cta-r23.png`（CTA 居中）、
  `outputs/wall-icons-all.png`（六件 120px 对比）。
- `npm test` **320/0**（本轮无新增用例，只改样式与图标）。

## 2026-11-19 · GLM 立绘重抠：去白/紫描边（第二十四轮）

**起因**
用户反馈 GLM 极致档立绘上有「紫色阴影」。查 `~/Desktop/素材/GLM-*.png`：素材是白底
（偏冷紫）出图后硬抠，alpha 基本只有 0 / 255，混了底色的浅灰紫像素被**烘焙进轮廓内侧**
1—3px（`(224,224,224)` / `(192,192,224)` 这类）。桌宠常驻深色桌面时，这圈边就是一层紫晕。
另有一层叠加因素：`style.css` 的 `.pet-sprite` 常态 `drop-shadow(0 5px 10px rgba(20,30,70,.42))`
是深蓝紫投影，会把紫边继续放大。

**改了什么**
- 新增一次性处理脚本逻辑（本次在 `.deepworks/tmp/glm/` 走通，未进仓库）：
  1. `alpha < 6` 归零，清掉与主体不相连的碎点（雾点）；
  2. BFS 算「到背景的距离」，取 `dist <= 3` 的边缘带；
  3. 带内比内侧明显更亮的像素（luma 差 > 12）判为底混色：换成内侧真实色；
     差 > 40 且 alpha > 120 的再压到 55% alpha，让它变柔边而不是硬白边；
  4. 边缘带里近白偏紫（luma > 140 且 b > g + 6）把蓝通道收到 `g + 5`。
- **分档策略**（关键）：极致档是写实立绘、无设计描边 → 全量处理；标准 / 轻量是
  **贴纸风 Q 版、白描边是原设计** → 只做「去紫 + 清碎点」，不做亮度替换和 alpha 衰减。
  第一版没区分，把 Q 版的白色贴纸边削薄了，看图后返工。
- 重出 11 张：`max-pot/high-pot/low-pot` 从素材原图（极致 449×1120 / 标准 384×384 /
  轻量 256×256）重新抠；`max-{cheer,code,sad,sleep}`、`high-{cheer,code,sad,sleep}`
  没有对应原图，直接在现有 PNG 上去边。
- 画布规则照旧：裁内容 bbox 后居中（max 495×959、high 377×398、low 254×272），
  **内容尺寸与原来逐像素一致**（433×875 / 269×376 / 237×254），立绘在窗口里不会跳位置。
- 素材原图只读，未改动；旧文件备份在 `.deepworks/tmp/bak-glm/`。

**怎么验的**
- 边缘色统计：GLM 极致 `(192,192,224)` 这类偏紫边缘像素 48 → 0；纯白边大幅减少。
- 内容 bbox 对照：`max-pot` 仍是 `(31,42,464,917)`，与改前一致。
- 对比图：`outputs/glm-cutout/before-after.png`（三档前后，深底）；成品
  `outputs/glm-cutout/glm-max.png` / `glm-high.png` / `glm-low.png`。
- 重启应用（`npm start`）无报错，渲染进程就绪。

## 2026-11-19 · Kimi / GLM 走神立绘（第二十五轮）

**背景**
DS 的两档走神（`pet-idle.png` / `pet-max-idle.png`）是既有素材，神态语言是
「眼睛半睁失焦 + 嘴微张 + 头侧『…』气泡」，服装与站姿同待机。
Kimi / GLM 之前只有待机 / 难过 / 睡觉 / 专注 / 欢呼，走神按规则回落待机
（`model-registry.js` 的 PRESET_ART）。`~/Desktop/素材/` 里也只有待机与那四个动作，
没有走神原图。

**怎么做的**
- 用 `deepworks_image_edit` 以同档待机图为参考做表情重绘，prompt 明确锁定
  角色、发色、头饰（GLM 的猫耳眼罩铃铛 / Kimi 的蕾丝头巾）、服装、站姿、白描边，
  只改眼神 + 加「…」气泡。
- 生成背景不稳定（黑底 / 白底 / 绿幕 / 透明都出现过），统一走
  `.deepworks/tmp/gen/make_asset.py`：
  黑底 flood fill、绿幕按连通块面积清（<40px 的绿保留，避免吃掉 Kimi 彩虹缎带）、
  白底只做兜底、右下角与主体不相连的孤岛判为水印删掉、边缘去绿 / 去黑边。
- 按「主体（不含气泡）高度 + 脚底中轴」对齐到同档画布，保证切状态不跳位。

**接入**
- 新增 `assets/models/glm/high-idle.png`、`glm/max-idle.png`、`kimi/high-idle.png`，
  写进 `PRESET_ART`；`glm.high/max` 与 `kimi.high` 的 `idle` 不再回落待机。
- Kimi 极致档走神**故意没接**：AI 重绘那版角色偏瘦小，等用户给三视图重画。
  该档 `idle` 仍回落 `max-pot.png`，测试里也钉住了这条。
- 更新测试：`model-registry.test.js`（Kimi idle 新路径 + max 回落）、
  `model-presets.test.js`（GLM 两档、Kimi 标准档 idle 新路径、panic 仍回落）。
  `npm test` **320/0**。
- Electron 内预加载三张新图，尺寸 `377×398` / `495×959` / `377×398` 全部正常。

**产物**
- 对照图：`outputs/glm-kimi-idle/preview.png`；单张 `glm-high-idle.png` /
  `glm-max-idle.png` / `kimi-high-idle.png`（同目录）。
- 生成原图留在 `outputs/imagegen/`，处理脚本在 `.deepworks/tmp/gen/`。

### 补记：Kimi 极致档走神改用用户成图

第一版 AI 重绘的人物偏瘦、也仍带着参照图的举手动作；用户自己出了一版
（双手自然垂放、长笛挂腰侧、无棱镜、无彩虹、「…」气泡在左上），直接用这一版。

- 处理：`make_asset.py` 白底转透明、删右下角水印、缩放到 495×951（与同档待机同画布），
  主体高 757、脚底 y=854 对齐，bbox `(58,97,437,854)`。
- 没有做横向拉伸（用户认可的成图，保持原比例）；代价是切走神时人物看着比待机窄一档。
- 覆盖 `assets/models/kimi/max-idle.png`；测试仍是走新图，`npm test` 320/0。
- `kimi/max-pot.png` 保持原样（举手 + 彩虹）：用户确认待机版有彩虹没问题（D74）。

## 2026-11-19 · 人格 × 团队隔离；工作台后台常驻；批准/完成推到桌宠（第二十六轮）

**起因**
用户提出三件事：①团队模式下人格导入/迁移会不会冲突；②工作台导入人格与记忆后，
桌宠侧模型也该知道「我在那边干过活」；③工作台还在跑时回桌宠，任务要能继续，
批准请求与完成要在桌宠聊天框弹出来。

**一、确认冲突，并加闸门**
- 复核结论：磁盘路径分离（人格 `.pet/` + AGENTS 块；团队 `bindings.json`），
  真正的冲突是三点 —— 人格块会被团队 Lead 读到、人格工作区与团队会话 cwd 可能不同、
  `AGENTS.md` 整文件读写没有并发保护，迁移/清空会在任务中途改指令。
- 新增 `src/hall/persona-guard.js`：团队模式开着 → 拒（`team-mode`）；
  团队任务 `queued/running/waiting` 且同工作区 → 拒（`team-busy`）。
- 接入 `hall:persona-import-model` / `persona-apply` / `persona-disable` /
  `hall:migrate-persona`（源与目标都查）/ `hall:clear-workspace`；新增
  `hall:persona-guard` 给设置页，团队模式或任务在跑时导入按钮变灰并写明原因。
- 实测：团队开关打开后 `personaImportModel('kimi')` 与 `migratePersona(临时目录)`
  都返回 `team-mode`，目标目录没有被写入；关掉团队后 `personaGuard` 恢复 `allowed: true`。

**二、工作台导入 → 桌宠留一条粗粒度记忆**
- 导入成功后主进程发 `pet:hall-event {kind:'work-memory'}`；
  桌宠只写一条 `pet_episodes`（topic=工作台，importance 0.6），不进聊天流。

**三、回桌宠不再等于停摆**
- `hall:close` 与窗口 X 改为 `hide()`：DSH 视图、映射循环、探针、团队执行器都留在后台；
  `setBackgroundThrottling(false)` 关掉隐藏窗口的节流；有活跃团队任务时不排 10 分钟停服。
- 新增事件推送：批准卡按 `approval.key` diff、团队终态按 `run.id+status` 去重，
  经 `pet:hall-event` 到桌宠；桌宠 `showInactive()`（不抢焦点）+ `.msg--hall` 靛蓝消息。
- 实测：打开工作台 → `hallAPI.close()` → 大厅与 DSH 两个 target 仍在（视图没销毁）、
  桌宠窗口显示；再按 ⌃⌥H 复用原窗口（`document.hasFocus() === true`）。

**测试**
- 新增 `test/persona-guard.test.js` 8 项（模式拦截、忙碌拦截、终态放行、尾斜杠归一）。
- `npm test` **328/0**。

**未实测**
- 真实批准卡弹到桌宠：没有制造需要授权的工具调用，链路（dsh-map → watchApprovals →
  notifyPet → preload → appendMessage）只做了代码走查 + preload/preload 订阅确认。
- 团队终态提示同理（需要一次真实团队任务）。

## 2026-11-19 · 桌面胶囊三态 + 团队模式统一（第二十七轮）

**改动**
- 胶囊新增两种状态：「工作台 · 工作中」「工作台 · 申请权限」（多张卡带 ×N）；
  批准卡排序在专注计时之前，样式用琥珀色 `[data-tone="alert"]` 与工作的青色分开。
- busy 由主进程合成 `dshBusy || 团队 run 活跃`：团队里 Lead 等队友时也算「工作中」。
- 文案/优先级抽到 `src/hall-chip-content.js`，新增 12 项单测。
- 批准卡推给桌宠的文本改用 `label`（去掉「拒绝/允许一次」按钮文字），提示更干净。
- 修 bug：`petSnapshot()` 读 `lastMapState`（局部变量）抛错被静默吞掉，
  胶囊一直停在初始文案。改为模块级 `approvalCount`；`pushPetState` 失败改为打日志。
- `onDshBusy` / `hall:dsh-map` / `pushTeamRun` 三个变化点都会推一次桌宠状态（300ms 节流）。

**实测（CDP，假 DOM 注入，不消耗模型额度）**
- DSH 页面注入 `aria-label="停止生成"` 按钮 → 胶囊「工作台 · 工作中」（busy / 青色）。
- 注入一张带「拒绝 / 允许一次」的卡片 → 胶囊「工作台 · 申请权限」（alert / 琥珀），
  同时桌宠聊天流出现 1 条 `.msg--hall`：「工作台在等你点一下批准：Agent 请求执行 npm publish，需要你的批准。」
  —— 上一轮没跑通的批准提示链路，这次顺带验证了。
- 两种注入都在**团队模式开着**的情况下复测通过。
- 移除卡片/按钮后回到「工作台 · 待命中」。

**测试**
- 新增 `test/hall-chip-content.test.js` 12 项；`npm test` **340/0**。

## 2026-11-19 · 情感系统改版：参考亲密度 + 心结 + 事件输入（第二十八轮）

**一、亲密度降级为「参考线索」**
- 范围 `0~100` → `-50~100`，老存档原值沿用（0–100 是子集）。
- 四档保留，但文案从「句子更短 / 话更少」改成描述关系区间；真正的语气
  由「长期关系记忆 > 刚刚发生的事 > 参考亲密度」决定，写进 BEHAVIOR_RULES 与注入块。
- 数值、档位、注入文案全部搬进 `src/affection.js`（11 项单测）。

**二、心结（tension）**
- 新键 `pet_tension`：吵架（insult）/ 冷落（neglect）时写入，24 小时自动失效。
- 注入为「还没消化的心结」块，位置在亲密度之后、心情之前 —— 分数再高也可以冷着。
- 人格导出包含它；「清空聊天记忆」也会清掉它（重新认识就别再记仇）。

**三、事件输入**
- 新函数 `speakEvent(kind, {scene})`：把行为事件包装成 `（…）` 的 user 轮，
  system 里追加「这不是文字消息，而是主人对你做的事」，要求只说一句台词。
- 首批接入：久别（启动时 > 8 小时没互动）、被甩飞（落地时）。
- 同类事件 30 秒冷却、对话进行中不插嘴、失败静默；台词会打开气泡（`openBubblePassive`）。

**四、实测**
- 骂「你真笨熊」：`model:glm:favor` 48 → 36，心结写入，回复转冷；
- 隔 9 小时启动：不说输入框，直接「……回来了啊。（没抬头，尾巴尖动了一下）」；
- 恢复 favor 48、清心结、mood 回基线后，表情回到 pot。

**测试**
- 新增 `test/affection.test.js` 11 项；`npm test` **351/0**。

**事故记录**
- 清理测试数据时把 `model:glm:chat_history` 整段清空（含测试前约 2 条），
  episodes / profile / 关系记忆未受影响；已向用户说明。

## 2026-11-19 · 人格系统合并 + 情感跨模式同步（第二十九轮）

**做了什么**
- 工作台 06 人格 + 07 记忆合并为「人格系统」，四张卡片；
  诊断从 08 顺延为 07。
- 新增「桌宠模式人格」：选模型 → 人格快照写进工作区，可选连带记忆。
- 记忆、情感两张卡在未启用桌宠模式人格时灰掉。
- 情感：工作台对话按同一套关键词规则计入好感度，双向回写。

**关键修复**
- 启用桌宠人格时 `apply` 误把 `level` 当成工作台内人格的开关，
  会把默认「说话方式」段一起写进去。新增 `wsPersonaOn` 字段区分两者。
- 主进程不能直接写 state.json（渲染层 120ms 合并写盘会覆盖），
  改成 `pet:sync-request` / `pet:sync-result` 请求-应答。

**怎么验的**
- 设置页截图确认四张卡、锁定态、角色下拉宽度；
- 启用/取消各一次，检查 AGENTS.md 块与 config；
- 在 DSH 里发「谢谢」，好感度 46 → 56，工作台显示 +10；
- 写两条 memory.log 后点同步，桌宠 episodes 4 条。

**测试**
- `npm test` **359/0**（新增 `test/persona-compose.test.js` 5 项、
  `test/affection.test.js` 3 项）。

## 2026-11-19 · 人格系统改成分步向导（第三十轮）

**做了什么**
- 两张人格卡都改成向导：工作台内人格 3 步、桌宠模式人格 4 步；
- 一次只显示一步，下一步才出现，上一步可回；
- 「连带记忆 / 同步到桌宠 / 情感」移进桌宠人格向导第 2 步；
- 记忆卡只在启用桌宠人格后出现（`hidden`，不再灰着占位）；
- 顶部步骤条 + 完成态（已启用 / 重新设置 / 关闭）。

**改了什么行为**
- 选「轻量/完整」不再立即写文件，确认后才写；
- 「轻量」的 `data-level` 从 `light` 改成 `tone`（旧值后端不认，等于没生效）。

**为什么不做会话级**
DSH 只按目录读 AGENTS.md，会话存档是 zstd 压缩的 JSONL，界面无系统提示入口；
硬做只能在会话里插一条用户可见的消息，不算真正的会话级。用户确认退回工作区级。

**怎么验的**
- CDP 逐步点击，检查每一步的 visible/hidden 与步骤条；
- 走完工作台内人格 → 确认 → 完成态显示行号 1–53；
- 走完桌宠人格 → 确认 → 完成态「已启用 · Kimi」、记忆卡出现、AGENTS 只有一个块；
- 两个都关闭 → 回第 1 步、记忆卡隐藏、AGENTS 被删。

**测试** 359/0（本轮只改渲染层与样式，无新增单测）。

## 2026-11-19 · 破坏性事故与修复（第三十一轮）

**现象**
用户登录后浏览器显示「登录成功 可以关闭这个页面了」，但工作台看起来没连上 DSH：
左栏会话空、顶栏 NO SESSION、中间对话区空白、动画区没有角色。

**两个独立原因**

1. **`hall/renderer.js` 被写成残缺版本**
   - 21:53 写入后只剩 3459 行（完整版 5641 行），缺 86 个函数：
     `renderSessions` / `sessionRow` / `loadSessionIndex` / `renderThread` / `send` /
     `renderApprovals` / `animStart` / `crtShut` / `renderModelScreen` / `refreshUsage` 等；
   - 表现就是「连上了但工作台是个空壳」；
   - 恢复方式：以 `.deepworks/tmp/bak-r23/renderer.js`（16:21，完整）为基底，
     把第三十轮的人格向导两段（工作台内人格 1124–1918、桌宠模式人格）按新结构合并回去，
     结果 5987 行、203 个函数、`node --check` 通过；
   - 现版备份：`.deepworks/tmp/bak-r30-fixed/renderer.js`。

2. **登录结果页在换 token 之前就说「成功」**
   - `dsh-login.js` 的本地回调一拿到 code 就 `end(resultPage(true, '登录成功'))`，
     之后才 `auth_exchange`；exchange 失败时浏览器照样显示成功；
   - 已改成：拿到 code 只 resolve，页面挂住；exchange 成功才 return 成功页，
     失败 return「登录没有完成」+ 原因；顺带给 title/message 加了 HTML 转义。

**核实过的事实**
- token 早在 22:22 就写进了 `~/.dsh/.credentials.yaml`（`deepseek-account-platform/default`，64 字符），
  DSH 也确实被拉起（LINK = DSH ONLINE）；
- `~/.dsh/sessions` 下 96 个会话都在（default-workspace 22 个、线代 53 个）。

**怎么验的**
- 修复后工作台：会话列表 9 行、当前会话「未命名会话」、消息 1 条、
  动画层 `assets/anim/ds/idle.webp`、模型 DeepSeek-V4.1-Flash；
- 人格两卡向导逐步骤点过：1→2→1、桌宠 1→2→1，未启用时记忆卡仍为 hidden；
- `npm test` 359/0。

**教训**
改大文件不要用「读一部分 → 整体覆盖写」。`read` 有 2000 行上限，
基于截断内容 write 回去等于删掉后半段。后续一律用 edit/apply_patch 做局部替换。

## 2026-11-19 · 桌宠人格的工作区列表 / 档位搬家 / DS 进下拉（第三十二轮）

**改了什么**
1. 桌宠模式人格第 3 步：`选择文件夹` 按钮 → 和卡 A 一样的列表
   （活跃时间、会话数、空标记、切到其他文件夹）。
2. 工作台内人格第 1 步：删掉「轻量/完整」和「仅本工作区/包含上级目录」两行。
   - 前者移到桌宠人格第 1 步（新增 `petLevel`）；
   - 后者是死代码，文案还写错了（后端 `scope` 是 AGENTS.md / AGENTS.local.md），直接删。
3. 桌宠人格角色下拉：列出全部模型，没填人格的标「未填人格」并禁用；
   `PRESET_PERSONA.ds` 补上 DS 人格（531 字，与 renderer 的 SYSTEM_PROMPT 一致）。
4. 换账号 / 改 dsh 路径 / 手动重启：不再用固定 500ms 猜进程退干净没有，
   改成 `stopDshServer()` 返回 Promise（等 exit，6 秒兜底）后再 `ensureDshServer()`。
   顺带修掉 `dshStarting` 卡住导致新启动被挡住的问题（登录后 DSH 永不重启的一种成因）。

**怎么验的**
- 列表：`default-workspace | 55 分钟前活跃 · 15 次会话 | 空`，共 5 行 + 「切到其他文件夹…」；
- DS + 轻量 → AGENTS.md 三段（你是谁 / 说话方式 / 示例），`level=tone`；
- 切完整 → 出现【工作模式】，`level=full`；
- 关闭 → AGENTS.md 被删、`enabled=false`、记忆卡隐藏；
- 角色下拉：DeepSeek / Kimi / GLM（桌宠当前）；
- 卡 A 第 1 步不再有 seg 按钮；
- `npm test` 364/0（新增 `persona-ds-sync.test.js` 5 项，改了 model-presets 里 DS 那条断言）。

**Windows**
- 本轮修的登录 / 重启问题都在共用代码里，Windows 构建同源，自动带上；
- Windows 特有风险已收口：`taskkill` 收进程树比 500ms 慢（改为等 exit）、
  `shell.openExternal` 被安全软件拦时现在会明确报错而不是静默失败。

## 2026-11-19 · 人格系统收尾：去掉快照导入、指南重写、窗口可拖（第三十三轮）

**改了什么**
1. 工作台内人格第 1 步删掉「从模型快照导入」（下拉 + 导入按钮）。
   后端 `hall:persona-import-model` 与 `hallAPI.personaImportModel` 保留，只是不再有入口。
2. 「怎么用」从「编辑人格 · 导出人格包 · 导入人格包」那一行挪到 **06 人格系统标题右侧**。
3. `docs/人格迁移使用指南.md` 整篇重写为「人格系统使用指南」：
   托管块原理 → 两张卡分工 → 卡 A 三步（含 8 套预设、编辑器按钮逐条说明）→
   卡 B 四步（角色/档位/记忆/好感/工作区）→ 记忆卡 → 写到哪（含 snapshots）→
   人格包 → 12 条常见问题 → 手写人格 → 边界。旧版讲的「迁入 / 复制到 / 搬到」已经不存在，全部替换。
4. **工作台可以拖了**：`.t76-top` 加 `-webkit-app-region: drag`。
   原因是 macOS 用 `titleBarStyle: 'hiddenInset'`（没有原生标题栏），
   而 `.titlebar` 那段 CSS 对应的 HTML 早就不存在了 —— 整页没有任何 drag 区域，窗口真的拖不动。
   顶栏里没有按钮（只有 TODAY / 时间 / 状态 / WORKBENCH 文字），设成 drag 不会吃掉点击。
5. README 里「面板右侧的使用说明」改成「06 人格系统标题右侧的怎么用」。

**怎么验的**
- DOM：`#persona-model-select` / `#btn-persona-model-import` 都不存在；`#btn-open-guide` 只有 1 个，父节点是 `.t76-sec-head`；
- 顶栏 `getComputedStyle(.t76-top)['-webkit-app-region'] === 'drag'`，`elementFromPoint(600,20)` 命中的就是顶栏；
- 点「怎么用」→ 弹窗打开，H1「人格系统使用指南」，10 个二级标题齐全；
- `npm test` 364/0。

## 2026-11-19 · 诊断里的「尺寸异常 0×0」（第三十四轮）

**症状**：设置 → 07 诊断，「视图」一行是 `尺寸异常 0×0`（截图确认，其它行都正常）。

**原因**：切到设置页时工作台被 `hidden`，`#dsh-slot` 量出来 0×0，
`sendBounds()` 把这个 0 上报给主进程，覆盖了 `lastBounds`。
原生视图随之缩成 0×0 —— 它是靠「缩没」来消失的，而诊断一看尺寸就报异常。
真正该走的 `hall:set-dsh-visible` 只有页内遮罩在用，路由切页从没调过。

**改了什么**
1. `sendBounds()`：矩形 <2px 直接 return，不再上报（保留上次有效值）。
2. 新增 `applyDshVisibility()`（当前页是 work 且没有遮罩才显示），
   `suppressDsh` / `restoreDsh` 走它；`ui-router.js` 切页时 `dispatchEvent('t76:page')` 触发。
3. 诊断文案：「隐藏中（有面板打开）」→「隐藏中（不在工作台页）」；
   `diagnostics.js` 与渲染层两处同步，`test/diagnostics.test.js` 那条断言跟着改。
4. `window load` 时主动对齐一次显隐。

**怎么验的**
- 设置页：诊断显示「隐藏中（不在工作台页）」，没有任何「尺寸异常」行；
- 回工作台：`hallAPI.diagnostics()` 返回 `hidden:false`，`236,344 795×382`；
- 设置 ↔ 工作台来回切，在 DSH 页面里种的 `window.__t76` 不变 → 页面没重载，只是 detach/attach；
- `npm test` 364/0。

## 2026-11-19 · 打包 0.3.1（mac + win，第三十四轮后）

**Mac**
- `npm run pack` → `dist/mac-arm64/Prompt Pet.app`，`after-pack.js` 做 ad-hoc 重签
  （无证书环境，避免 Gatekeeper 报「已损坏」，用户可在隐私与安全性里放行）。
- `npm run dist`（`--prepackaged`）→ `Prompt-Pet-0.3.1-arm64.dmg` / `.zip` + blockmap。
- 挂载校验：dmg 内 app 存在、`codesign --verify --deep --strict` 通过、`CFBundleShortVersionString = 0.3.1`。

**Windows**
- `npm run dist:win` 在这台 mac 上**不需要 wine**（electron-builder 26 的 nsis 有 darwin 版），
  直接产出 `Prompt-Pet-0.3.1-setup-x64.exe`（nsis）与 `Prompt-Pet-0.3.1-portable-x64.exe`。
- `dist/win-unpacked/` 为免安装目录版，可整目录拷到 Windows 直接运行。
- 两个 exe 文件头为 `MZ`（PE），未签名（无证书），首次运行 Windows SmartScreen 会拦一次。

**顺手修的一个打包缺口**
`docs/人格迁移使用指南.md` 一直没进包 —— `guide.js` 的候选路径里有
`process.resourcesPath/docs`，但构建时没人把文件放进去，打包版点「怎么用」必然找不到。
在 `package.json` 的 `build.extraResources` 里把它复制到 `resources/docs/`，
代码不用改（候选路径早就留好了）。mac 与 win 产物里都已确认存在该文件。

**验证**
- 两个平台的 `app.asar` 里都能找到 `applyDshVisibility` / `t76:page`（确认打进去的是最新代码）；
- `resources/docs/人格迁移使用指南.md` 两平台都在；
- `npm test` 364/0。

## 2026-11-20 · 外部 DSH 阻塞态 + 退出彻底（第三十五轮）

**1. DSH 开着时工作台可用性**
- 新增 `src/hall/dsh-external.js`：进程扫描找「不是我起的」DSH
  （macOS/Linux `ps`，Windows `tasklist`），按 pgid 排除我们自己的 dsh 进程组。
- `ensureDshServer()` 在 spawn 之前检测；命中返回 `blocked` 状态，不启动服务。
- 登录页整页换成阻塞提示（eyebrow「连接被占用」/ 标题「先把 DSH 关掉」/
  原因带 PID / 按钮「我已关闭，重试」/ SYSTEM LOG `> DSH OCCUPIED`），
  重试复用 `hall:recheck-backend`。
- 工作页占位卡也加了 `blocked` 分支，信号灯显示 `DSH BUSY`。

**2. 退出不彻底**
- 根因：`appQuitting` 只在 `dispose()`（will-quit）里置真，而 hallWindow 的 close
  要靠它才放行 —— 互相等，quit 永远走不完。
- 修法：`init()` 里 `app.on('before-quit', () => appQuitting = true)`。
- 补 `forceKillDshTree()`：退出路径直接对整个 dsh 进程组 SIGKILL，
  不再指望 5 秒后那个定时器（应用都退了，定时器不会执行）。

**怎么验的**
- DSH 桌面端运行中打开工作台 → `dsh=blocked`，登录页提示正确（截图 `r35-blocked2.png`）；
- 「我已关闭，重试」点击后仍 blocked（DSH 还开着），按钮恢复可点，不崩；
- ⌃⌥Q → electron 进程 0、残留 `dsh web` 0、调试端口关闭；
- 修复前同机复现：6 个 `/Applications/Prompt Pet.app` 进程全在；
- `npm test` 373/0（新增 `test/dsh-external.test.js` 9 项）。

## 2026-11-26 · 赛后收尾 + 可复现构建（B0）

**比赛收尾**
- 比赛版快照已删除；比赛材料归档到 `~/Desktop/桌宠-比赛归档/`（83M / 34 个文件）。
- 删除工作区内 `outputs/desktop-pet-competition`、`outputs/competition-build`、
  `outputs/DesktopPet-demo`、`outputs/screenshots-competition`、`docs/competition`、
  `outputs/反馈与修复-润色版.md`、`prompt-pet/docs/COMPETITION.md`。
- `AGENTS.md` 去掉双版本对照 / 同步规则 / 比赛信息，改成单一开发线 + 归档只读；
  `docs/HANDOFF_ANIMATION.md` 的「不要改比赛版」改成「归档只读」。

**B0 可复现构建**
- `docs/人格迁移使用指南.md` 移进仓库（原来 `extraResources.from` 指向仓库外，干净检出打不出包）。
- `package.json` 的 `extraResources.from` 改成 `docs/人格迁移使用指南.md`。
- `src/hall/main.js` 的 `locateGuide()` 增加 `path.join(appRoot, 'docs')`，开发态能找到；
  打包仍走 `Resources/docs`。
- `.github/workflows/build.yml`：两个 job 的 `npm ci` 后加 `npm test`；删掉 macOS 多余的
  Ad-hoc sign 步（`after-pack.js` 已签）；`--prepackaged` 路径改成 `dist/mac-arm64/Desktop Pet.app`。
- README 的 0.2.2 包名、`Prompt Pet.app`、`../docs` 链接、Key 存储说明全部更新到
  0.3.3 / Desktop Pet。

**验证**
- `npm test`：380/0。
- `node --check src/hall/main.js`、YAML 解析通过。
- `npm run pack` 成功；`dist/mac-arm64/Desktop Pet.app/Contents/Resources/docs/人格迁移使用指南.md`
  存在（13KB）。
- `npm run dist` 的 zip 生成成功；dmg 因本会话沙箱禁用 `hdiutil`
  （`hdiutil: create failed - 操作不被允许`）失败，不是配置问题。
- 本会话仍起不了 Electron，未点 UI；B0 只动构建与文档，无运行时行为变化。

## 2026-11-26 · B1：模型中心「测试连接」+ 首启直达

**为什么**
模型中心原来 12 项平铺，第一次配模型要同时理解 Base URL、temperature、立绘；
桌宠首启第 3 步只让用户「设置 → 管理模型」，最后一步按了只关卡片，没有下一步。

**改了什么**
- 模型中心分成两层：快速连接（名称 / 供应商 / 模型 ID / API Key + 测试连接）常驻；
  Base URL、采样参数、人格、余额、形象模板、立绘收进「高级设置」。
- 新建模型时按供应商自动带出默认 Base URL / 模型 ID / 余额地址（Base URL 现在藏在高级里，
  不自动填用户会以为不用填）。自定义供应商自动展开高级；保存报错字段在高级区时也自动展开。
- 新增主进程 `pet-models:test`：20 秒超时；支持未保存草稿和临时 Key，不落盘、不切模型；
  请求只带一条「只回复 OK」的消息，不带人格、工具和上下文。`buildTestBody` 加了 2 项单测。
- Key 提示明确「测试不会保存」；新建模型测试成功后提示点「创建模型」保存。
- 桌宠首启第 3 步主按钮改成「去连接」，点击直接调用 `models.openCenter()`；打不开时状态栏报原因。

**怎么验的**
- `npm test`：382/0（新增 2 项 `buildTestBody`）。
- `node --check`：`src/main.js`、`src/ai-gateway.js`、`src/model-center.js`、
  `src/model-center-preload.js`、`src/renderer.js` 全通过。
- DOM 静态检查：`src/model-center.html` 33 个 id 无重复，`model-center.js` 的
  `getElementById` 引用全部存在，CSS 花括号 94/94。
- 用 mock `window.modelAPI` 在浏览器里跑同一份 CSS/JS：快速区布局正常；测试成功显示
  「连接成功 · 0.6s · 回复：OK」，401 显示错误文案；高级区展开后 Base URL 自动为
  `https://api.deepseek.com/v1`。
- 未在真实 Electron 里点过，也未用真实 Key 测过；需要 `npm start` 后补一次。

**B1 补丁（同日）：Kimi 预置迁到 kimi-k3**
- 真机点「测试连接」时发现 `kimi-k2-0905-preview` 返回「Not found the model or Permission denied」；
  Moonshot 已下线全部 K2 preview / `kimi-latest`，官方建议迁到 `kimi-k3`。
- 预置条目与 `PROVIDERS.moonshot.defaultModel` 改成 `kimi-k3`；K3 是常驻推理模型，
  预置条目 `reasoning: true`，聊天不再发被平台锁死的 `temperature`。
- `models.json` 增加 `presetModelVersion: 1` 迁移：只改「还停在旧出厂值」的 `kimi` 预置条目，
  用户自己建的同名模型不动；已经是 `kimi-k3` 但没勾推理的也补上 `reasoning: true`。
- 「测试连接」请求本身不再带 `temperature`，避免 kimi-k3 / o 系列这类锁定采样参数的模型直接 400。
- `npm test`：383/0（新增迁移测试）。

## 2026-11-26 · B2：工作台会话切换 / 列表复用 / 隐藏停服

**为什么**
工作台有三个会影响「消息到底发到哪」和「回到工作台还是不是原来那一屏」的问题：
切会话只看点击、不等 DSH 真正切过去；每 3 秒一次的状态推送把整个会话列表重画；
「隐藏 10 分钟停 DSH」的计时器被 hide() 取消，实际上永远不会触发。

**改了什么**
- 切会话确认：`sessionRow` 改为 `await cmd('openSession')`，只有 DSH 的 active 行真的变了
  才 `loadDetail`；切换期间给行加 `data-switching` 并禁止再次点击。失败弹 `showToast`，
  不再把新会话日志盖到旧会话上。
- `dsh-map.js` 的 `openSession` 不再 `row.click(); return true;`：点击后等 3 秒，确认
  `aria-selected` 的 active 行变成目标会话才返回成功；失败时把 DSH 的 toast 文本带回。
  找不到会话/缺少 id 也返回明确的 `{ ok:false, message }`。
- `apply()` 在 `switchingId` 非空时不再自动 `loadDetail`，避免切换途中抢读；切换成功后
  先本地改 `state.active`，再读日志，消除「旧行高亮 + 新会话正文」的瞬态。
- 会话列表改成按 id 复用：`sessionRowEls` / `sessionHeadEls` 缓存行和工作区标题，
  `renderSessions()` 只更新文本、active、归档标记，再按目标顺序移动节点；不再
  `rail.textContent = ''` 全量重建。滚动位置、焦点、展开的「⋯」菜单不再每 3 秒被重置。
- 归档/删除失败从 `console.warn` 改成 `showToast`，带上主进程返回的 `message`；
  新建会话失败也补了提示。
- 隐藏停服：`hide()` 不再 `cancelDshIdleStop()`，改成排 10 分钟计时；`open()` 和
  `show` 事件取消计时。计时到点时若仍隐藏，再检查「团队任务 / dshBusy / 待批卡 /
  另开的 DSH 原生窗口」，任一成立就顺延 15 秒再看，全部没有才 `stopDshServer()`。
  这样 D76「回桌宠后台继续跑」仍然成立，只是隐藏很久且确实空闲时才回收。

**怎么验的**
- `npm test`：383/0。
- `node --check`：`src/hall/main.js`、`src/hall/renderer.js`、`src/hall/dsh-map.js` 全通过。
- `git diff --check`：无空白错误。
- 本会话起不了 Electron（沙箱禁止写 userData），以下需要 `npm start` 手点：
  1) 点另一个会话，DSH 拒绝时是否提示、是否还停在旧会话；
  2) 停留 10 秒看左侧列表滚动位置/焦点是否不再跳；
  3) 隐藏工作台 10 分钟后 DSH 是否退出，重新打开是否自动重启。

## 2026-11-28 · 清单前段：停止生成 / 状态备份 / 模型管理 / 余额入口 / Key 收口

**问题**
- 发送后没有停止入口，关气泡也会把请求丢在后台跑满 180 秒；被 abort 的一轮还会补一句离线台词。
- state.json 是原子写，但没有上一份备份；文件坏了只能从空状态开始。
- 模型中心只能新建/编辑，不能删除或排序；余额失败只说「没配 Key」，没有去配置的入口。
- 主进程仍通过 `pet-secret:get` 把 Key 明文同步给渲染层，和「Key 不进渲染层」的目标相反。

**改了什么**
- 停止生成：`abortCurrentRequest()` 统一清 sending / abort / timeout / thinking，发送按钮在
  请求中变成「停止」；`onSend` 收到 `aborted` 直接返回，不再写离线台词；关气泡也会停止。
- 状态备份：新增 `src/state-file.js`，原子写 + 写前 `.bak` + 读失败回退修复；`main.js`
  的 `readStateFile` / `writeStateNow` 委托给它。
- 模型管理：`model-store.remove/reorder`，模型中心底部「上移 / 下移 / 删除模型」；
  删除同时清 Key 和立绘，至少保留一个模型。
- 余额入口：钱包页脚「去模型中心」。
- 命名：气泡标题默认「大肥鱼」，不再先闪 `DS`。
- Key 收口：删除渲染层的 `readKey` / `maskKey` 与主进程 `pet-secret:get`；只保留
  `secret.has` 和一次性旧明文迁移，发送前只判断 `state.hasModelKey`。

**怎么验的**
- `npm test`：389/0（新增 state-file 3 项、model-store 3 项）。
- `node --check`：renderer / main / preload / model-center / model-store 通过。
- 模型中心用 `/tmp/mc-preview2` + mock API 预览：快速区、高级区、管理区都正常渲染。
- 仍需 `npm start` 手点：停止按钮、模型删除/排序、旧 Key 迁移后的首次发送。

## 2026-11-28 · 清单后段：工作台 IA / DSH 版本检查 / 日常入口

**问题**
- 工作台右栏 7 个一级按钮 + 招式库，低频的用量/配置/插件/帮助和每天用的通知/设置/团队混在一起。
- DSH 版本只在诊断里显示一个字符串，用户不知道「这个版本能不能用工作台」；DSH 升级改 DOM 后，第一个坏掉的往往是看不到原因的按钮。
- 桌宠能聊天、待办、天气、番茄、小结，但入口分散，缺少一个「今天」的收口。

**改了什么**
- 右栏只常驻 ALERTS / SETTINGS / TEAM + MORE；USAGE、DSH CONFIG、PLUGINS、HELP 收进 MORE 二级，点外面 / Esc / 选中任一项收起。
- 新增 `src/hall/dsh-version.js`：从 `dsh --version` 里解析 `0.2.2-rc.5` 这类字符串，按 0.2.2 做软兼容检查；诊断页新增「版本适配」一行，低于版本标红但不阻止连接。
- 「其他」抽屉新增「☀️ 今天」，直接打开今日小结；小结里新增时段问候和三个动作：看待办、专注 25 分、看天气。这样早上看天气/待办、白天开番茄、晚上看小结走同一个入口。

**怎么验的**
- `npm test`：393/0（新增 dsh-version 4 项）。
- `node --check`：renderer / hall main / hall renderer / ui-router / dsh-version 通过。
- `git diff --check`：无空白错误。
- 未实机点工作台 MORE（本会话起不了 Electron）；建议 `npm start` 后点一次 MORE、诊断页、桌宠「其他 → 今天」。

## 2026-11-28 · Windows 桌宠右键菜单

**问题**
- Windows 没有 macOS 菜单栏，托盘图标又常被折叠进系统托盘溢出区；用户找不到退出入口。

**改了什么**
- 托盘菜单抽成 `buildAppMenuTemplate()`，托盘与 Windows 桌宠右键共用同一套动作：
  显示/隐藏桌宠、打开工作台大厅、移到鼠标所在显示器、今天的小结、退出程序。
- 新增 `pet:show-menu` IPC 与 preload `showPetMenu()`；Windows 上右键桌宠球直接弹菜单。
- macOS 分支不改：右键仍然开关气泡。

**怎么验的**
- `node --check`：main / preload / renderer 通过。
- `npm test`：393/0。
- 本会话起不了 Windows Electron，需在 Windows 上右键桌宠确认菜单能弹出、退出能真正结束进程。

## 2026-11-28 · 审计清单 P0/P1：窗口导航锁 / 测试连接 Key / 团队与模型数据完整性

**问题**
- 桌宠和模型中心没有导航锁：拖入一个本地 HTML 就能让 preload 继续注入，进而改 Base URL、把已保存 Key 发走、读聊天/记忆、调文件操作。
- 模型中心「测试连接」在 Base URL 已被改动时仍会带出已保存 Key，等于把 Key 发给未保存的新地址。
- 窗口失焦会中止正在生成的回答；停止后立刻重发时，旧请求的 `finally` 会清掉新请求的锁和计时器。
- 工作台空闲停服后不重启、团队「停止」会被 runner 记成 done、团队派发阻塞并吞正文、连接失败按钮又回登录页。
- 删模型只删条目/立绘，`model:<id>:*` 的聊天/画像/待办永久留在 state.json；`secret.bin` 直接覆盖写，坏了会被当成空表。
- 模型中心未保存改动点一下左栏就丢；删除 active 模型顺延到不合法条目；active 上传单张立绘可绕过校验。

**改了什么**
- 导航锁：`lockLocalWindow()` 管住桌宠/模型中心（拒绝新窗口、只允许当前 URL），两个 preload 在 document 捕获阶段拦 dragover/drop。
- 测试连接：只有表单 Base URL 与已保存条目一致才允许使用已保存 Key；改过地址时要求手填临时 Key，否则返回 `base-changed`。
- 停止/重发：`state.sendSeq` 代际号贯穿 `onSend` 的每个 await 与 `finally`；`abortCurrentRequest()` 推进代际；blur 只收界面不 abort；切模型同时作废旧余额回包。
- 工作台：停服置 `unconfigured` 并在 `open()` 重新启动；团队 STOP 走 `teamCancel`；`hall:team-run` 立即返回 queued，失败把正文还给输入框；`commit()` 确认 DSH 真的接收；连接失败按钮改 `settings`；无会话时给中文空态 +「新建会话」。
- 数据完整性：`state-store.deletePrefix()` 清模型命名空间并写墓碑，`pet-models:delete` 广播 `deletedId`；`secret.bin` 改 tmp + rename + `.bak`，解密失败拒绝覆盖；模型中心 dirty 确认；active 模型立绘上传/清除先校验，失败回滚。
- 可访问性：输入提示对比度提高，`/ :focus-visible` 焦点环恢复。

**怎么验的**
- `npm test`：395/0（新增 deletePrefix、active 立绘回滚测试）。
- `node --check`：main / preload / renderer / state-store / model-store / model-center / hall main / hall renderer / dsh-map / ui-router 全部通过。
- `git diff --check`：无空白错误。
- 本会话起不了 Electron，以下必须 `npm start` 手点：拖 HTML 到桌宠/模型中心不应导航；改 Base URL 后测试连接应要求手填 Key；失焦后回答应继续；停止后立刻重发不应双请求；工作台无会话空态、连接失败按钮、团队停止/派发；删模型后 state.json 不再有该命名空间。

## 2026-11-28 · P2 第一批：跨午夜 / 旧 Key / 状态 tombstone / 退出入口 / 崩溃恢复

**问题**
- 跨午夜时 `bumpDaily` 只累加，定时器被系统睡眠错过就会把 0 点后的第一句记到昨天。
- 旧明文 Key 迁移写了 `currentModelId !== 'ds'` 就 return，停在 Kimi/GLM 的用户永远迁不走。
- state-store 超限 trim 掉键后不写墓碑，下一次 `getItem` 会从 localStorage 把它读回来。
- 工作台文案写「数据不出本机」但聊天会发往模型供应商；版本号硬编码 `v1.0`；设置里没有应用级退出。
- 桌宠渲染进程崩溃后窗口还在但页面空白，用户只能强退。
- Windows 便携版把 `%TEMP%` 解包目录写进登录项；插件安装的 pnpm 子进程在退出时没人收。
- 同名工作区用标题做 key，会共用标题节点、`+` 可能建错工作区。

**改了什么**
- 每日累计：`bumpDaily` / `syncDailyFavor` 写入前检查 `Daily.dayKey(Date.now())`，跨天先 `loadDailyDay()`。
- 旧 Key：`migrateLegacyKey()` 去掉「只在 DS 下执行」的保护；旧键只属于 DS，停在任何模型都应迁。
- state-store：`trim()` 丢弃键时写 `removed` 墓碑并清 native 镜像。
- 工作台：登录页脚改「会话记录存在本机」，版本从 `hall:get-config` 注入；设置 01 新增「退出 Desktop Pet」二次确认；连接失败文案不再硬编码 ⌘Q。
- 桌宠：`render-process-gone` 限 3 次、1 秒后重载；`before-quit` 后不再重载。
- 便携版：`isPortableBuild()` 让自启返回 `reason:'portable'` 并给出文案；插件子进程提到模块级 `pluginChild`，`dispose()` 里 SIGKILL。
- 同名工作区：`ensureSessionHead` 用 `workspaceId || title` 做 key，分组/排序/清理同步改。
- 模型中心：列表 `li role=option` 加 `tabindex=0`，支持 ↑/↓ 移动焦点、Enter/Space 选择。
- 工作台加 CSP：只允许本地脚本/样式、`petart:` 图片、本机 127.0.0.1 连接。

**怎么验的**
- `npm test`：396/0（新增 trim 墓碑测试）。
- `node --check`：renderer / state-store / model-center / hall main / hall renderer / hall preload / main 全部通过。
- `git diff --check`：无空白错误。
- 本会话起不了 Electron；待手点：停在 Kimi 时旧 Key 是否迁移、新建/切换/↑↓ 模型、设置里退出、同名工作区、CSP 下工作台是否正常加载。

## 2026-11-28 · P2：隐藏时暂停常驻动画与睡眠巡检

- 桌宠窗口被隐藏/最小化后，`document.hidden` 为真：停掉 1 秒一次的睡眠巡检，并给 `body` 加 `is-asleep`，CSS 暂停所有装饰动画。
- 重新可见时恢复巡检并立刻补一次 `checkSleepDeadline()`，不会因为隐藏期间「该睡没睡」而错乱。
- 桌宠正常显示在桌面上时 `document.hidden` 为 false，行为不变。
- `npm test` 396/0；`node --check src/renderer.js` 通过；本会话起不了 Electron，未手点。

## 2026-11-28 · P2：自动整理记忆可关 / 人格导入墓碑只清本模型

- 设置 → 记忆管理新增「自动整理记忆」开关，默认开。关掉后 `noteMemoryProgress` 不再发起每 6 轮一次的压缩请求，只保留原始聊天；开关存 `pet_memory_auto`，属于本机偏好，不按模型隔离。
- 人格导入的 `removed` 过滤原来会把所有 `model:*:` 前缀剥掉再比对，B 模型的墓碑会误命中 A 模型导入的同名键；改为只处理 `model:<id>:` 前缀。
- `npm test` 396/0；`node --check src/main.js`、`node --check src/renderer.js` 通过。
- 本会话起不了 Electron；待手点：设置里关掉开关后连续聊 6 轮不应有额外请求；导入人格后别的模型记忆不应被清。

## 2026-11-28 · P2：DSH 版本横幅 / CI 权限收窄

- 工作台启动时异步跑一次 `dsh --version`，把结果随 `hall:dsh-status` 推到界面；版本低于 `0.2.2` 时在工作页顶部常驻一条黄色横幅，写明当前版本和「按钮可能点了没反应」，不阻断连接。
- 诊断页仍保留原有的「版本适配」行；两条路径共用 `dshVersionCache`，不会重复跑命令。
- CI 顶层权限从 `contents: write` 收窄到 `contents: read`，只在两个构建 job 上单独给 `contents: write`，release 步骤仍可用。
- `npm test` 396/0；`node --check` hall main / hall renderer 通过；YAML 解析通过；本会话起不了 Electron，未看实际横幅。

## 2026-11-28 · 实机检查（CDP）：设置标题换行 / 模型按钮禁用态 / 旧品牌

- 通过 `--remote-debugging-port=9222` 连真实 Electron，确认桌宠气泡、设置、模型中心、工作台 blocked 页能正常渲染；图片资源无 404。
- 发现设置页「记忆管理」标题右侧的「记忆 8 条 · 她记得 0 件事 · 最近 5 轮会带给模型」在 300px 气泡里被 `overflow:hidden` 截断，且与标题挤在同一行；`.settings-card-head` 改为可换行，长摘要落到下一行。
- 模型中心「上移 / 下移 / 删除模型」的 `disabled` 状态没有视觉反馈；补 `.btn:disabled` 的 0.42 透明度与 `not-allowed`。
- 工作台登录页左上角仍写 `PROMPT PET`，与实际应用名不一致；改成 `DESKTOP PET`。DSH 被占用时的「⌘Q / 托盘退出」改为平台无关的「菜单或托盘退出，或关掉运行它的终端」。
- 实测：DeepSeek 真实 Key「测试连接」成功 0.5s；新建模型草稿卡正常；未保存修改切模型会拦截；隐藏暂停的 body class 可正确切换；停止按钮在发送中显示「停止」。
- `npm test` 396/0；`node --check` hall main / hall renderer / main 通过；`git diff --check` 干净。

## 2026-11-28 · 实机检查（二）：模型列表键盘焦点

- 实机按 ↑/↓ 能切换模型，但 `selectModel()` 重绘列表后旧节点被移除，`requestAnimationFrame` 里再聚焦时焦点已经落回 body。
- 改成 `state.pendingFocusId`：按键时记下目标 id，`renderList()` 建完新节点后统一聚焦，再清空标记。
- 实测：DeepSeek 上按 ↓ 后 `document.activeElement` 是 Kimi 的 `li[data-model-id="kimi"]`，表单同步切到 Kimi；`npm test` 396/0。

## 2026-11-28 · 实机检查（三）：工作台控制台噪声

- 用 CDP 抓 `Log.entryAdded` + `Runtime.exceptionThrown` 重载工作台，发现 DSH 没连上时 `modelState` 每轮都打一条 `[工作台] modelState 失败：DSH 还没连上`，几秒内十几条，把真正的错误淹掉。
- `refreshModel()` 改为对该预期失败静默（`cmd(..., { quiet: true })`）；`bootModel` 仍按原来的 2 秒重试，最终失败才打一条总结。
- 重载后三个页面（桌宠 / 模型中心 / 工作台）控制台均无 warning / exception。
- `npm test` 396/0；`node --check src/hall/renderer.js` 通过。

## 2026-11-28 · 优化 3/5：可读性与发送键

- 工作台正文 +1px：会话正文 14.5→15.5、工具/思考 13→14、设置说明与 `setting-row small` 12.5→13.5、空态提示 11.5→12.5、帮助页段落 14→15；标签（时间、来源、按钮、侧栏）保持原字号。
- 桌宠改为 Enter 发送、Shift+Enter 换行；⌘/Ctrl+Enter 继续兼容。中文输入法 `isComposing` 保护不变。
- 输入框提示、桌宠帮助注释同步为「Enter 发送 · Shift+↵ 换行」；工作台 placeholder 改为中文。
- `npm test` 396/0；`node --check src/renderer.js` 通过；`git diff --check` 干净。未重启 Electron，实际字号和回车行为待下一次手点。

## 2026-11-28 · 优化 4/8：设置收成 5 区 + 删模型记忆选项

- 工作台设置从 7 个区块收成 5 个：01 应用（连接 + 诊断与修复 + 退出）、02 提醒与环境（回复提醒 + 环境音）、03 脚本钩子、04 免打扰、05 人格系统。
- 「DSH 设置」不再只能从右栏 MORE 进；01 应用区新增「打开 DSH 设置」入口，走同一个 `t76.show('dsh-settings')` + `loadDshSettings()`。
- 模型中心删除模型新增「连这个模型的聊天、好感和记忆一起删」勾选，默认不勾；不勾时主进程不再广播 `deletedId`，`model:<id>:*` 保留在本机。勾选时仍走原来的 `stateStore.deleteModelData()`。
- 删除确认框按勾选状态写出不同后果；删完重置勾选。
- `npm test` 396/0；`node --check` ui-router / model-center / main / preload 通过；HTML 结构检查 322 个 id 无重复、无标签错位。

## 2026-11-28 · 优化 6/8/10：目标 host、记忆说明、hall IPC 来源校验

- 模型中心「测试连接」旁显示 `目标：<host>`；Base URL 是非本机 `http://` 时在高级区显示明文风险提示（不阻断，只提醒）。
- 记忆卡说明改成「好感由日常对话的语气累积，清聊天和情节记忆不会把它归零；它没有进度条，只作为她说话时的参考」。
- 工作台 `hall:*` 的敏感写入口统一加 `isHallSender(event)`：保存 API Key、设置 dsh 路径、装插件、打开工作区文件夹、应用/保存人格、保存钩子、改/还原 DSH 配置、退出应用、团队派发/取消/停止全部。不可信来源返回「不可信的调用来源」。
- `npm test` 396/0；`node --check` hall main / model-center 通过；`git diff --check` 干净。

## 2026-11-28 · 优化 9：长会话日志异步解压

- `src/hall/session-store.js` 的 `readDetail()` 改为 async，zstd 解压从 `zstdDecompressSync` 换成 promisify 后的 `zlib.zstdDecompress`，不再在主进程事件循环里同步解压整份长日志。
- `src/hall/main.js` 的 `hall:session-detail` 改为 async + await；缓存命中/文件缺失仍按原样返回。
- 验证：`npm test` 396/0；`node --check` session-store / hall main 通过。

## 2026-11-29 · P0：计划文件成为待办唯一事实来源

- 新增 `src/plan-store.js`：本周 md 的解析 / 渲染 / 三方合并（`merge3`）/ sha 校验写盘，非任务行一个字节不动；ISO 周、`@截止`、`!0..!3` 四象限、`^id`。
- 新增 `src/plan-service.js`：`load/save` 把渲染层数组与本周文件接起来，渲染层继续用 `completed`，文件里存 `done`。
- `src/main.js`：`plan:load` / `plan:save` / `plan:reveal` / `plan:files` / `plan:read` / `plan:open`，全部走 `isTrustedSender`；`plan:save` / `plan:load` 顺手用 `syncTodoReminders()` 把有 `dueAt` 的待办挂到现有 `ReminderScheduler`，完成/删除/改期按 id 撤销。
- 新增「我的计划」窗口：`src/plan-window.html` + `plan-window.js` + `plan-window-preload.js`，四象限 2×2、点色点换象限、归档/日记/关于我三个页签、右上角「打开文件夹」。
- 渲染层：`normalizeTodo` 补 `dueAt/dueHasTime/priority/source/...`，id 统一成字符串；`persistTodos` 除 localStorage 外串行写本周文件；`deleteTodo` 记删除队列；待办头部加「我的计划」入口；未完成按 象限→截止→创建时间 排序，左侧色点标轻重缓急。
- 新增 `src/journal-store.js`：小结写 `日记/YYYY-MM-DD.md` 的自动块（保留块外文字），14 天挪进 `归档/日记/`，再 30 天真删；`openDailySummary()` 时落一份。
- 验证：`npm test` **429/0**（新增 plan-store 21、plan-service 6、journal-store 6）；`node --check` main / renderer / preload / plan-window 通过。**未跑 `npm start`**：本会话沙箱禁止 Electron 写 `~/Library/Application Support`，桌面点选与窗口验收待下一次手工。

### 2026-11-29 真机验收（CDP 连真实 Electron）

- 起 `electron . --remote-debugging-port=9333`，从桌宠窗口与「我的计划」窗口两边点：
  - 老待办 `{id,text,completed}` 自动迁进本周 md（`stat=1/1`），id 原样保留；
  - 新建待办 → 文件出现 `@截止 !0 ^id`，气泡行带 `todo-item--p0`，`todo-reminders.json` 出现映射；
  - 计划窗口四格数量正确，点色点 0→1、勾选框 → 文件 `!1` / `[x]` 与 `stat` 同步；
  - 归档 / 日记 / 关于我三个页签分别列出周文件、日记、空态文案；
  - 勾完待办，提醒映射自动清空（撤销生效）；
  - 看小结时写 `日记/YYYY-MM-DD.md` 自动块，块外文字保留。
- 当场修掉两个问题：① 别处手写的任务行在保存时被补上 `!1`（`plan-service.save` 现在只回写渲染层改过/新建的行）；② 一个窗口改完，另一个窗口不刷新（主进程 `broadcastPlan` + 两边 `plan:changed` 订阅）。
- 回归：`npm test` **430/0**；测试产生的待办、日记与提醒映射已清掉，用户原有「你好」与本周文件恢复原样。

## 2026-11-29 · UI 改版：「今天」窗口（待办 / 小结 / 日记 / 回顾合一）

- 用户反馈三条：① 待办和四象限的 UI 太丑；② 一个页面有多个入口（今天→待办 / 直接进待办）不好；③ 待办、小结、日记、四象限要整合到一起。
- 参考：GSD Task Manager 的设计契约（"a quiet desk, not a cockpit"；四象限各自成族、颜色只指代象限、象限在标题与卡片上各说一次）；Things 3 / Linear / Sunsama 的今日视图（安静、低噪、一行一件事）。链接见 `PLAN_TODO_MEMORY.md` §6.1。
- 新增 `src/plan-window.css`；`src/plan-window.html` / `plan-window.js` 重写成一张桌面：
  - 左：四象限 2×2，各自的色点与计数，行 = 圆圈勾选 + 文字 + 截止；拖动换象限，每格右上角「+」就地添加；
  - 右上：今天的数字（聊天 / 好感 / 待办 / 相处），由桌宠渲染层算好、随 `plan:open` 带过来，主进程只缓存；
  - 右下：日记，直接写，650ms 防抖存进当天 md 的 `<!-- pet:note:start -->` 块，不动自动小结块；
  - 底部：「往期与归档」抽屉，日记 / 计划 / 归档 / 关于我只读回看。
- `journal-store.js` 新增 `readDay` / `writeNote`（note 块夹在 `pet:note` 标记里，和 `pet:auto` 互不覆盖）；主进程新增 `journal:day` / `journal:note`；`planDirFor` 支持 `archive`。
- 气泡「今天」页：页签由「待办」改名「今天」；待办按四个象限分组（小圆点 + 分组标题）；头部显示日期与未完成件数；「我的计划」按钮从头部挪到底部，改成「打开今天 →」，全应用只留这一个入口。
- 顺手：`planOpen(summary)` 之前把参数吞掉了，窗口永远收不到小结数字，已修。
- 验证（CDP 连真实 Electron，demo 数据仅测试用、已还原）：
  - 四格数量 2/3/1/1 正确，逾期时间显示为暖红；
  - `moveTask` 0→1 后文件写入 `!1`，气泡同步；
  - 勾掉一条写 `[x]`、`stat` 变 `1/7`，桌宠列表立刻出现同一条已完成；
  - 日记输入 1 秒后落盘 `日记/2026-11-29.md`，重启窗口仍读回；回顾抽屉能列出并打开该文件；
  - 注入一份小结 payload 后，数字卡显示 4 项（聊天 18 句 / 好感 +3 / 完成 2 件 / 相处 2 小时 10 分钟）。
- `npm test` **434/0**（新增 journal-store 随手记 4 项）；`node --check` main / renderer / preload / plan-window 通过；测试数据已清，本周文件恢复为只有「你好」。
- 截图：`docs/images/plan-today-window.png`（整页）、`docs/images/plan-today-bubble.png`（气泡缩略版）。

## 2026-11-29 · 「今天」第二版：小窗装全部、浅色主题、三张图

- 用户反馈（附两张截图）：① 所有内容都要能在小气泡里看，详情再开大窗，气泡是唯一入口；② 所有桌宠模式的配色改成聊天页那种浅色雾蓝；③ 待办数据要有柱状 / 折线 / 饼图。
- 小窗「今天」页重排：今天的数字 → 快速添加 → 本周完成（柱状）+ 还没做（环形）→ 按象限分组的待办 → 日记（三行，防抖落盘）→ 页脚「展开看全部 →」。页签仍叫「今天」，标题回到角色名。
- 配色：删掉 `#bubble.bubble--todo` 的深色皮肤，改用与聊天页同一套白玻璃 + 雾蓝渐变；待办控件、分组、日记全部换成浅色；窗口 `plan-window.css` 同步换成浅色变量（模型中心仍是原来的深色，不动）。
- 图表：新增 `src/today-charts.js`（零依赖，直接拼 SVG）：`bar(values,{highlight})`、`line(values)`、`donut(segments,{size})`。气泡放柱状 + 环形，大窗加折线；柱状可 hover 看「周几：几件」。
- 数据：md 里只有 `[x]`，没有完成时间，重启后图表会归零。主进程 `PlanService` 增加 `计划/.done-at.json` 小账本：`load()` 补 `completedAt`、`save()` 记下勾选时间、保留 120 天；窗口与气泡共用。
- 入口：气泡页脚「展开看全部 →」是打开大窗的唯一按钮；聊天里的「看看我的今天」只切气泡页，不再直接开窗。
- 验证（CDP + demo 数据，已还原）：
  - 气泡里数字、两张图、分组待办、日记、页脚都在；页脚不再被气泡裁掉（面板上限 500，气泡上限 580）。
  - 大窗 `980×780` 下日记与「往期与归档」都完整可见；四象限、数字、柱状/折线/环形齐全。
  - 勾选后写 `[x]`、账本记时间；重启后 `completedAt` 能从账本读回（新增单测）。
  - `npm test` **438/0**（新增 today-charts 3 项、plan-service 完成时间 1 项）。
- 截图更新：`docs/images/plan-today-bubble.png`、`docs/images/plan-today-window.png`（demo 数据仅用于展示图表，已还原本周文件与账本）。

## 2026-11-29 · 待办"一句话带时间"（补 P0 验收）

- P0 验收要求「说『明天下午三点交报告』→ 本周文件里出现 `@2026-11-30 15:00`」，之前只有输入框纯文本，这条没跑通。
- 新增 `src/todo-parse.js`（纯函数，UMD）：从一句话里抽「文字 / 截止 / 优先级」。
  - 日期：今天、明天、后天、大后天、周几 / 下周几 / 本周几、几月几号、`2026-11-30`；
  - 时刻：上午/下午/晚上/中午/凌晨 + 几点几分（`三点`、`15:30`、`9 点` 都认），没说哪天而时间已过就顺延到明天；
  - 只有日期没有时刻 → 算到那天 23:59，显示成 `11-30`；
  - 行尾 `!0..!3` 与 `@YYYY-MM-DD HH:mm` 仍然保留，优先级和截止都能手写。
- 气泡与「今天」窗口的快速添加都接上：`addTodo` / `addItem` 先过一遍解析，文字里不再残留「明天下午三点」。
- 截止时间改成可点的标签：点一下原地变 `datetime-local`，回车保存、Esc 取消、清空表示去掉截止；气泡和大窗两处都做了，改完提醒会跟着重建。
- 验证（CDP 连真实 Electron，测试数据已还原、提醒映射已清空）：
  - `明天下午三点交报告` → `- [ ] 交报告 @2026-11-30 15:00 !1 ^id`；
  - `周五前回邮件 !0` → `@2026-12-04 !0`，落在「重要且紧急」；
  - 点标签改成 `2026-12-05 09:30` → 文件同步成 `@2026-12-05 09:30`；
  - 窗口里 `后天上午十点体检` → `@2026-12-01 10:00`。
- `npm test` **445/0**（新增 todo-parse 7 项）。

## 2026-11-29 · 跨周提醒：上周没做完的，问一句再挪

- 之前跨周会「看不见」上周没做完的事：新一周文件是空的，旧任务留在上周文件里。
- 现在 `PlanService.load()` 会顺手只读上周文件，把未完成的带成 `carry`（最多 20 条），不自动挪、也不改上周文件。
- 气泡「今天」页顶部出现一条提示：「上周还有 N 件没做完，要挪到本周吗？」两个按钮：
  - 「挪到本周」→ 用新 id 写进本周文件（保留优先级和截止），旧文件原样；
  - 「留在上周」→ 只在本地记住这一周不再问（`pet_carry_seen` = weekKey）。
- 验证：造一个 W47 文件带 1 条未完成 → 重启出现提示 → 点「挪到本周」→ W48 多一行、W47 未变、提示消失。
- `npm test` **446/0**（新增跨周 1 项）。

## 2026-11-29 · 周报自动生成（本地模板）

- 补 P0 验收里「7 天后自动出一段周总结」：新增 `src/weekly-store.js`，每周第一次打开时给上一周写
  `日记/<周>-周报.md`，已经写过就跳过。
- 内容只读数字、不调模型、不引用原话：完成 N/M（百分比）、周一到周日每天完成几件、写了几篇日记、一句结论
  （排太多 / 刚好 / 后半周没动）。
- 完成时间从 `计划/.done-at.json` 读；手写 `[x]` 没有时间戳就算不出分布，只影响「每天」那一行。
- 验证：造 W47 文件（2 完成 / 1 未完成）→ 重启 → 生成 `2026-W47-周报.md`（完成 2/3，67%）。
- `npm test` **448/0**（新增 weekly-store 2 项）。

## 2026-11-29 · 聊天里的待办指令 + 提醒端到端

- 聊天里加了一小组**待办口语指令**，命中就直接回、不进模型、不写聊天记忆：
  - 「今天还有哪几件」→ 列未完成的前 6 条，带截止；
  - 「把交报告挪到周五」→ 改截止，回「挪好了：交报告 → 12-04」；
  - 「删掉整理照片」→ 删；「完成看牙医」→ 勾掉。
- 匹配很窄：只认「今天…哪几件/哪些/要做什么」和「把…挪到…」「删掉…」「完成…」，普通聊天不受影响。
- 顺手做了提醒的端到端验证：插一条 25 秒后的待办 → 主进程调度 → 渲染层 `pet:reminder` 收到
  `{items:[{text:'待办：提醒测试'}]}`，说明「文件 → 提醒映射 → 调度 → 气泡」整条通。
- `npm test` 448/0（这轮没加新测试；渲染层指令靠 CDP 手验）。

## 2026-11-29 · 月度归档与一年清理

- 新增 `src/archive-store.js`：每次打开时检查上个月的周文件，有就压成 `计划/YYYY-MM.md`
  （每周一行：完成 / 总数 / 完成率 + 一句结论），然后把周文件移进 `归档/计划/YYYY-MM/`。
- 只搬统计，不搬任务正文；月报写失败不会删原文件（先复制再删）。
- 清理：归档里满一年的文件由 `cleanupArchive` 真删，空目录一起收掉。
- 「我的计划」窗口的「归档」页改成递归列子目录，归档后的周文件还能点开看（`plan:files` / `plan:read` 支持一层子路径，仍做目录逃逸校验）。
- 验证：`PET_PLAN_DIR=/tmp/pet-arch` 里放一个 2026-W44（周一起于 10-26）→ 启动后生成 `计划/2026-10.md`（W44 1/2，50%），原文件进 `归档/计划/2026-10/`。
- `npm test` **450/0**（新增 archive-store 2 项）。

## 2026-11-29 · 记忆线第一步：全局对话摘要 + 记忆文件

- 记忆是全局的：不管在聊天、今天还是天气页说话，都进同一份对话摘要。
- 复用原来的「每 6 轮整理记忆」：整理时把「今天已有的摘要 + 最近这段对话」一起交给模型，
  让它输出 100—200 字的当天摘要，写进 `记忆/对话/YYYY-MM-DD.md`（只留结论和约定，不存原文）。
- `记忆/关于我.md` 成为长期画像的第一份：模型更新的 profile 会写回这里；启动时若文件里有内容，以文件为准。
- 「我的计划」大窗的抽屉新增「记忆」页：列出每天的摘要，可以点开看、单条删（✕）、一键清空；正文里的
  `<!-- pet:plan -->` / `<!-- pet:digest -->` 注释不再显示给用户。
- 验证：真实调用一次模型 → 生成 `2026-11-29.md`（约 150 字，只写「他说明天要交报告、让我提醒」这类结论，
  没有原话）；抽屉里能列出、打开、删除；测试后已清空。
- `npm test` **454/0**（新增 memory-store 4 项）。

## 2026-11-29 · 周报的「观察」交给模型

- 周报原来只有数字，现在每周第一次打开时，如果上周周报只有数字，就让模型补 3—4 行观察：
  输入是「周报数字 + 那一周每天的对话摘要」，输出只归纳、不逐条复述、不引用原话。
- 观察块用 `<!-- pet:obs:start -->` / `<!-- pet:obs:end -->` 包起来，写进 `日记/<周>-周报.md`；
  已经有观察块就跳过，失败静默（没 Key / 断网都不影响任何功能）。
- 中间踩了一次语气问题：第一版用了第三人称「他」、还逐条复述摘要；prompt 里补了
  「用『你』称呼」「只归纳，不逐条复述」才正常。
- 验证：造 W47 周报 + 两天的对话摘要 → 启动后周报末尾出现 3 行观察
  （「你周二情绪低落，但当晚就给自己定了次日的具体目标」这类），测试文件已删。
- `npm test` **454/0**。

## 2026-11-29 · 「关于我」可以在窗里直接改

- 大窗抽屉「记忆」页点开 `记忆/关于我.md` 时，不再只读：给一个编辑框 + 保存按钮，写回同一份文件。
- 保存后 `state.profile` 要到下次启动才刷新（文件优先），避免和聊天中途的注入打架。
- 验证：写入「他喜欢安静，怕吵」→ 打开窗口 → 改成「…最近在赶周报」→ 文件同步；测试文件已删。
- `npm test` **454/0**（这轮没加新测试，UI 走 CDP 手验）。

## 2026-11-29 · 表达参数第一版（四个旋钮）

- 新增 `src/express-params.js`：主动程度（0/1/2）、回复长度（0/1/2）、免打扰时段、称呼；只影响「怎么说」，
  不碰人格 prompt。参数存 `userData/express.json`。
- 聊天里说出「话短点」「以后叫我阿鱼」「晚上十一点以后别打扰我」「别老提醒我」时，不直接改，
  先在设置页弹一张待确认卡（「好 / 不用」）；点「好」才写盘。
- 注入：`buildPayload` 在记忆块后加一个「他调过的说话方式」块，只写改过的项。
- 免打扰对到点提醒生效：`syncTodoReminders` 用 `deferOutOfQuiet` 把夜里的提醒顺延到时段结束；
  改参数后会重排一次。主进程在 `plan:save` / `plan:load` 时也会读同一份参数。
- 「少主动」时 `speakEvent`（久别、被甩飞、看终端这类搭话）直接不开口；到点提醒不受影响。
- 验证：CDP 说「话短点」→ 设置页出现「以后回复短一点」→ 点好 → `express.json` 写入 `length: 0`，
  注入块变成「回复长度：尽量短…」；测试文件已删。
- `npm test` **459/0**（express-params 5 项）。

## 2026-11-29 · 最近 8 周完成率趋势

- 大窗「这一周」卡片底部加一条小折线：读 `日记/*-周报.md` 里的「完成 N/M（P%）」，
  取最近 8 周，标出「上週 → 这週」。
- 折线固定 0—100 的纵轴，不然 50/60/70 三条会顶到天花板；少于两周时显示「还没有第二周的周报」。
- 验证：造 W45/W46/W47 三份周报（50%/60%/70%）→ 窗口显示 70%（上周 60%），测试文件已删。
- `npm test` **459/0**。

## 2026-11-29 · 补两个小口子 + 邮箱接入设计

- 「恢复默认」：设置 → 记忆 → 表达参数那一行右侧，一键回到四个默认值（主动正常、长度正常、
  22:00—08:00、不设称呼）。改过的项会在这里显示成一行摘要。
- 「先别记」：设置 → 记忆 → 开关。打开后 `distillMemory` 直接返回，不写摘要也不写情节记忆；
  聊天里说「先别记」「可以记了」也能切换（本地处理，不发给模型、不进聊天记忆）。
- 新增 `docs/PLAN_EMAIL.md`：邮箱接入的设计 + 给用户的完整操作教程（选 QQ → 开 IMAP →
  拿 16 位授权码 → 测试连接 → 选读取范围 → 断开），并写死只读、不读附件、只发允许字段的边界。
  原则是**每个用户连自己的邮箱**，软件不内置任何账号；开发测试只认环境变量，不进仓库。
- 验证：CDP 里说「先别记」→ 开关变开、`state.memoryPause` 为 true；说「可以记了」恢复；
  设置页出现「正常 · 正常 · 22:00—08:00 · 叫你「阿鱼」」→ 点恢复默认后回到默认且整行隐藏。
- `npm test` **459/0**。

## 2026-11-29 · 邮箱 P2-a：设置页入口、教程、测试连接

- 设置页新增「邮箱」卡：状态（未连接/已连接）、内嵌「怎么拿 16 位授权码」教程、
  地址 + 授权码 + 读取范围（3/7/14/30 天）、「测试连接」「连接」；连上后显示掩码地址、
  上次同步、立即同步、断开连接（二次确认）。
- 新增 `src/mail-service.js`（imapflow + mailparser）：`validateConfig` / `maskAddress` /
  `classifyError` / `testConnection`（只列收件箱、不读信）/ `fetchRecent`（只读、最近 N 天、
  最多 12 封、正文截 600 字）。凭据写进 `secret.bin` 的 `mail:qq` 条目，元信息写 `userData/mail.json`。
- 这是应用第一次有**运行时依赖**：`imapflow@2.12.2`、`mailparser@3.15.0`（都 MIT，只在主进程侧）。
- 错误一律翻成中文短语（授权码不对 / 连不上 / 加密握手失败 / 账号被限流），不把堆栈给渲染层。
- 实测：填假地址 + 假授权码 → 「授权码不对，或 IMAP 服务没开」（真实连了一次 imap.qq.com 被拒）；
  真连接成功路径要等测试小号的授权码，**尚未实测**。
- `npm test` **463/0**（新增 mail-service 4 项）。

## 2026-11-29 · 邮箱 P2-b：同步、模型提炼、草稿进「今天」

- 设置页「立即同步」→ 主进程只读最近 7 天收件箱（最多 12 封）→ 渲染层调模型提炼成
  `{drafts:[{title,due,from,why}]}`（广告/订阅/验证码跳过，最多 5 条）→ 存
  `localStorage.pet_mail_drafts`。
- 「今天」页顶部出现「从邮件来（N）」：每条一行（标题 + 发件人 + 截止 + 「收下」「不要」）；
  「收下」写成 `source:'mail'` 的待办（标题、截止、来源），「不要」只删草稿。
- 启动 8 秒后，如果已连邮箱且上次同步超过 6 小时，安静拉一次；失败不打扰。
- 用三封假邮件实测：许老师「12月2日前交实习证明」、房东「12月5日前房租」被提炼成 2 条草稿，
  京东促销被跳过；收下后写进 W48 文件 `@2026-11-30 18:00` 一类。
- 真邮箱的同步/提炼仍未实测（要测试小号授权码）；错误路径已验证。
- 草稿是**建议**不是自动待办：不点收下不会进四象限，也不会进周报统计。

## 2026-11-29 · 邮箱 P2-c：163 / iCloud 适配、邮件记录、周报一行

- `src/mail-service.js` 加 `PROVIDERS`（QQ / 163 / iCloud，同一套 993 SSL 授权码认证），
  设置页加「邮箱服务商」下拉；连接时把 provider 一起存进 `secret.bin`，状态里显示「12***@qq.com · QQ 邮箱」。
- 收下草稿时写 `记忆/邮件/YYYY-MM-DD.md`（`<!-- pet:mail:start/end -->` 块，去重、上限 20 行，
  只记标题与发件人，不存正文）；新 IPC `mail:digest`，渲染层在提炼出草稿后调用。
- 周报多一行「邮件：有 N 天的记录」（`countMailDays` 数这 7 天的邮件文件）；没有记录就不写。
- `npm test` **465/0**（新增 provider 1 项、周报邮件行 1 项）。

## 2026-11-29 · 邮箱真机实测（测试小号）

- 用测试账号 + 授权码通过环境变量启动（不写盘、不进 secret.bin）：连接成功，状态显示「31***@qq.com · QQ 邮箱」。
- 最近 7 天同步到 2 封（PolyU 密码通知、GitHub PR 通知），真 IMAP 链路通。
- 原来只搜 `seen:false`，多数邮箱全是已读 → 永远 0 封；改成读最近 N 天（不筛已读），
  重复交给草稿去重（标题 / 已有待办）。
- 这 2 封都被模型正确判成「无需他本人动作」，草稿 0 条——不是失败，是跳过。
- 测试数据（mail.json 元信息、草稿、临时环境文件）已清掉。

## 2026-11-29 · 截图 → 待办（P3）

- 「今天」页加「从截图读」：读系统剪贴板里的图，调用本机 `mac-ocr`（Apple Vision，离线），
  认完立刻删临时文件；剪贴板原图不动。
- Electron 45 的主进程 `clipboard` 换成了 Promise 接口，且**没有 `readImage`**：
  要先 `await clipboard.has('image/png')`，再 `await clipboard.read('image/png')` 拿到
  `ClipboardItem[]`，`item.getType('image/png')` 是 Blob，`arrayBuffer()` 才转成 Buffer。
  这一步踩了两次空（`readImage is not a function`）。
- 隐私：识别文本里出现「密码 / 验证码 / password / captcha / otp」就整张跳过，
  不送模型、不落盘，提示「我不看也不记」；文字少于 4 个非空白字符当没认出。
- 提炼：模型从 OCR 文字里挑「要你做 / 有截止」的事，草稿带 `kind:'shot'`，
  进「今天」页顶部「从截图来」，收下才写成 `source:'shot'` 的待办。
- 修「12月3日」被模型猜成 2024 年：草稿截止若落在过去，往后滚年直到未来（最多两年）；
  prompt 里补当前日期。
- 实测：造一张「请于 12 月 3 日前把实习证明交到教务处」→ 认出 38 字 → 1 条草稿
  「交实习证明到教务处」`@2026-12-03 23:59`；收下后写进周文件、来源 `shot`；
  验证码截图被正确拒绝。
- `mac-ocr` 未加进依赖（用户自己 `npm i -g mac-ocr`，没有就提示）；打包版以后可以把
  universal binary 放进 resources。
- `npm test` **468/0**（新增 shot-text 3 项）。

## 2026-11-29 · 撤销授权码实测 + mac-ocr 随包内置

- 用户手动关闭 IMAP 后，用旧授权码重试：`mailTest` 与 `mailSync` 都返回
  「授权码不对，或 IMAP 服务没开」（code `auth`），没有崩溃。撤销路径闭环。
- `mac-ocr`（universal binary，2.4MB）vendor 到 `vendor/mac-ocr/`，附 MIT LICENSE；
  `package.json` 的 `build.mac.extraResources` 把它放到 `resources/mac-ocr`。
- `findMacOcr()` 查找顺序：`MAC_OCR_PATH` → 打包后的 `process.resourcesPath/mac-ocr`
  → 开发时的 `vendor/mac-ocr/mac-ocr` → Homebrew / npm 全局。dev 与打包版都不再要求用户装。
- 实测：用 vendored 二进制识别「请在周五前把报告发给张老师」，`shot:read` 返回 13 字。

### 打包实测（同日）
- `npm run pack` 出的 `dist/mac-arm64/Desktop Pet.app` 里确认有
  `Contents/Resources/mac-ocr`（universal，可执行）。
- 用 `env -u ELECTRON_RUN_AS_NODE "…/Desktop Pet" --remote-debugging-port=9334` 起打包版
  （本机环境默认 `ELECTRON_RUN_AS_NODE=1`，不 unset 会当 node 跑并报 "bad option"），
  CDP 调 `api.shotRead()` 识别「12月6日前把报销单交给财务」→ 原样返回，说明找不到全局
  `mac-ocr` 时走的是包里的二进制。
- 撤销授权码实测：关掉 IMAP 后用旧码跑 `mailTest` / `mailSync` → `auth` 中文提示、不崩。

## 2026-11-29 · 「今天」改名「待办」、记忆开关字号、Windows 包

- 用户指出「先别记」一行比「自动整理记忆」大一号：第二个开关漏了 `memory-auto-row` 类，
  `b` 落到浏览器默认 16px 粗体。补类并加 `line-height`，两行现在同为 13px/600 + 11.5px 说明。
- 按用户要求把页面名「今天」改成「待办」：页签、面板标题、窗口标题与 `<h1>`、
  底部入口「打开待办 →」、区域 aria-label；「今天的数字」改「今日数字」。
  日记里的「今天想记点什么」等语义文案保持不动。
- Windows 交叉打包：`npm run pack:win` 产出 `dist/win-unpacked/Desktop Pet.exe`（x64），
  `resources` 里只有 `app.asar + docs`，没有 mac-ocr（`mac.extraResources` 只对 mac 生效）。
- 截图识字依赖 macOS Vision，Windows 上不露「从截图读」按钮（`api.platform !== 'darwin'` 时隐藏）。
- `npm test` 468/0。

- `npm run dist:win` 也跑通（mac 上交叉打 Windows，不需要 wine）：
  `dist/Desktop-Pet-0.3.3-setup-x64.exe`（约 176MB）与
  `dist/Desktop-Pet-0.3.3-portable-x64.exe`（约 164MB），未签名，首次运行会被 SmartScreen 拦。
- 未在真 Windows 上启动过这两个包；只确认了文件产出与 `win-unpacked` 结构。

## 2026-11-29 · 方案复核与自查修复

对照 `PLAN_TODO_MEMORY.md` 复核后，修了 6 个自查出来的问题：

1. **改期/改文案后提醒不更新**（`src/main.js` 的 `syncTodoReminders` 原来只要该 id
   已有映射就 `continue`）。抽出纯函数 `src/todo-reminders.js` 的 `plan()`，
   比较 due / 实际触发点 / 文案，任一变化就取消旧提醒、重排新的；旧格式（裸 rid 字符串）
   也能迁移与取消。补 7 项单测。
2. **「先别记」时周报观察仍会调模型写记忆**：`maybeWriteWeeklyObservation()` 开头加
   `state.memoryPause` 判断。
3. **「先别记」时邮件记录仍写 `记忆/邮件/`**：`onMailSync` 写摘要前也看 `memoryPause`。
4. **手改「关于我」会被下一次自动画像覆盖**：主进程新增 `记忆/.profile-auto` 记录
   「自动写过的版本」；`memory:profile-set` 带 `source`，只有 `auto` 才盖章。
   蒸馏前比 `文件文本 !== auto 标记`，不一致就整段跳过、保留人手写的内容。
5. **断开邮箱后「从邮件来」草稿还留着**：断开成功时一并清空草稿并重绘。
6. **手动改 `计划/*.md` 要重启才生效**：主进程 `fs.watch` 监听 `计划/`，
   400ms 防抖后重读、重排提醒、广播给两个窗口；两个窗口在写盘期间忽略广播，
   避免吞掉本地未落盘的编辑。

新增/更新测试：`test/todo-reminders.test.js` 7 项、`test/memory-store.test.js`
「自动画像版本标记」1 项；`npm test` **476/0**。

## 2026-11-29 · 记忆按模型隔离

用户再次强调：记忆是全局使用的，不只在待办里；且不同模型各有一份。

- `src/memory-store.js` 增加 `baseDir(root, model)`：摘要与「关于我」落到
  `记忆/模型/<slug>/`；`ensureModelBase()` 在第一次访问时把旧的根目录
  `关于我.md`、`.profile-auto`、`对话/*.md` 搬进当前模型。
- 主进程记忆 IPC（day / digest / digest-delete / digest-clear / profile-get /
  profile-set / weekly:pending / memory:list）都接收模型 id；没带时用当前激活模型。
- 渲染层所有记忆调用都带上 `state.activeModelId`；localStorage 的 episodes/画像
  原本就按模型命名空间隔离，无需改动。
- 大窗「回顾 → 记忆」改成走 `memory:list`：显示「当前模型」、只列这一份摘要与画像，
  可单条忘掉、清空本模型的摘要、直接编辑「关于我」。
- 测试：`test/memory-store.test.js` 加 2 项（两模型互不覆盖、旧目录迁移）；
  `npm test` **478/0**。

## 2026-11-29 · 待办补四项：上限、放置追问、删除归档、记忆降权

- **每天 5 件上限**：`addTodo`（气泡）与 `addItem`（大窗）数当天新建的条数，
  第 6 件弹一句「今天已经记了 5 件了，还要再加一件吗？」，确认才加。
- **放置追问**：过期 3 天以上、当天还没问过的待办，在「待办」页顶部出一条
  琥珀色提示「「…」放了 3 天以上，还做吗？」，三个动作：再给三天（截止推到三天后）、
  删掉、先放着（今天不再问）。用 `localStorage.pet_stale_seen` 记「问过哪一天」。
- **删除归档**：`PlanService.archiveDeleted()` 把删掉的条目写进
  `归档/计划/删除记录/YYYY-MM-DD.md`（带原截止），`cleanupDeleted()` 清掉 30 天前的文件；
  删除不再是一去不回。
- **记忆降权**：episodes 召回时，90 天没被想起过的条目权重减半（只影响这一轮排序，不改存档）；
  召回命中时同时写 `lastHit`。
- 测试：`test/plan-service.test.js` 加 2 项（删除归档、30 天清理）；
  `npm test` **480/0**。

## 2026-11-29 · 隐私先问、纠正、清空计划、截图回落

- **第三方隐私先问**：`src/privacy.js` 从摘要/画像里挑「姓 + 称谓」（许老师、张医生、房东），
  整理记忆前弹一次「要连别人的事一起记吗？」，答过当天不再问；拒绝就不写摘要、画像和情节记忆。
- **纠正**：`src/corrections.js` 认「你记错/不是这样/说错了/别记这个」，
  `onSend` 里记一条（按模型隔离，最多 10 条）；聊天 system、整理记忆、周报观察三处都带上，
  并在 prompt 里写明「以他的说法为准」。
- **清空计划**：大窗「回顾 → 计划」加「清空本周未完成（先归档）」，
  走 `PlanService.clearPending()`：先把每条写进 30 天删除归档，再删行，完成后广播刷新；
  已完成的条目不动。
- **截图回落**：没有本机 OCR 时，`shot:read` 把 PNG 以 base64 交回渲染层，
  由当前模型读图；读出的文字仍过一遍密码/验证码拦截，再进草稿。
- 测试：`test/privacy.test.js` 3 项、`test/corrections.test.js` 3 项；`npm test` **486/0**。

## 2026-11-29 · 每日对话摘要保留 180 天

- `memory-store.cleanupDigests({root, model, keepDays})`：只删 `对话/YYYY-MM-DD.md` 里 180 天前的，
  手写文件和当天的都保留；`memory:list` 打开时顺手跑一次。
- 再往前的结论已经在周报和月报里，每日摘要留着只会让记忆越来越重。
- 测试：`test/memory-store.test.js` 加 1 项（旧删、新留、别的文件不动）；`npm test` **487/0**。

## 2026-11-29 · 真邮箱验收、打包版实机、排计划

- **真邮箱**：用 QQ 测试号的授权码连接成功（状态 `31***@qq.com · QQ 邮箱`），
  同步最近 7 天 2 封（PolyU 密码通知、GitHub PR），模型判定都无需动作、草稿 0 条；
  授权码只经环境变量与 `secret.bin` 传递，没有写进仓库或日志。
- **打包版**：`npm run pack` 出的 `dist/mac-arm64/Desktop Pet.app` 实机启动正常；
  内置的 `resources/mac-ocr` 能认出剪贴板截图（38 字，含「12 月 3 日」）；
  邮箱状态、已存 Key、提醒都在打包版里正常读回。
- **邮件记录保留期**：`memory-store.cleanupMail` 只留最近 180 天，挂在打开记忆页时清理；
  测试 1 项，`npm test` **488/0**。
- **对话里排计划**：`tryPlanIntent` 认「帮我排一下今天/这周」，把未完成的任务交给当前模型，
  要求按四象限与截止返回 JSON（id/priority/due/note），确认后改象限与截止并广播两个窗口；
  实测三件：写周报升到重要且紧急、房租提前、看书降级，确认后落盘。
- **晚上的收尾**：21:00 后每次启动/每分钟检查一次，一天只一次，用「聊了几句 / 勾了几件 / 还剩几件」
  让她主动说一句；「少主动」时不说。
- **画像热更新**：大窗改完「关于我」，主进程广播 `memory:profile-changed`，桌宠下一句就用新版本，
  不用重启。

## 2026-11-29 · 排计划接上画像、纠正与完成率

- `tryPlanIntent` 不再只看截止：新增 `planContext()` 读「关于我」、最近纠正、`weekly:trend` 的完成率和免打扰时段。
- 每天上限按最近几周完成率自动收：`<45%` 给 2 件、`<65%` 给 3 件、其余 5 件。
- prompt 写明：画像说「难事放上午」就排 09:00—12:00；说「晚上效率低」就不排 18:00 后的动脑任务；免打扰时段内不排。
- 实测（画像：晚上效率低、难事放上午）：写周报从「今天 20:00」被改到「明天 10:00」，房租留明天，看论文顺延到后天上午。
- `src/preload.js` 给气泡侧补 `weeklyTrend()`；「帮我排这周」也认了（此前只认「排一下」）。

## 2026-11-29 · 从零拆计划

- 新增 `tryGeneratePlan()`：认「帮我规划/拆一下…」「把…拆成步骤」，模型输出 `{goal, steps:[{title,priority,due,why}]}`，3—8 步。
- 规则与排计划共用：画像作息、最近纠正、每天上限、免打扰时段；确认前只给草案。
- 实测「帮我规划下周毕业设计初稿，周三前交导师」→ 6 步，难事在上午、12-02 收尾；确认后写成 `source:'plan'` 的待办。
- 修 `parsePlanJson`：不再写死 `items` 数组，改为通用对象解析并剥 ```json 围栏/尾逗号。

## 2026-11-29 · 收尾口径

- 邮件附件：用户拍板不读（附件完全不下），`PLAN_EMAIL.md` 的清单已改。
- CI：仓库里的 `build.yml` 仍是回退后的版本；恢复 CI 需要带 `workflow` scope 的 token，暂时不做。
- 方案状态：P0/P1/P2/P3 全部标成已完成；P2 的「撤销授权码」已实测（auth，不崩），P3 的「视觉模型回落」已实现。
- 草稿多一个「拆成步骤」：邮件/截图只给了一件事时，也能让她把它拆成几步（复用 `tryGeneratePlan`，确认后才写）。

## 2026-11-29 · 新待办必须带时间

- 气泡与「待办」大窗的快速添加都要求时间：解析不到 `@` 截止就拦下并提示「写上时间再存」；确实没有截止的，勾「没有截止时间 / 无截止」再存。
- 移除聊天页「其他」抽屉里的「☀️ 今天」快捷按钮（页签「待办」已是入口）。
- 顺手清掉测试遗留的重复「你好」。

## 2026-11-29 · 日期选择与邮件可见性

- 快速添加前面加日期选择（默认今天）；话里没写日期就用它，写了时间仍以话为准；只选日期 = 当天 23:59 截止，不算「逾期」。
- 邮箱设置卡新增「这次读到 N 封 / 不需要你做」与「上一次看到的邮件」列表（标题 + 要你做/不用动）；要你做的事仍在「待办」页顶部变成草稿。
- 同步后不再自动跳走，留在设置页看结果；草稿行多一个「拆成步骤」。

## 2026-11-29 · 学校 / 企业邮箱

- 邮箱服务商新增「学校 / 其他邮箱」：自填 IMAP 服务器（只留主机名，自动去掉 `imaps://` 与路径），端口固定 993 SSL。
- 选自定义时隐藏 QQ 授权码教程，地址/密码提示改成「学校邮箱地址」「客户端专用密码或授权码」。
- 认证方式仍只有「邮箱地址 + 密码/授权码」：需要 OAuth 的 Microsoft 365 学校邮箱连不上。

## 2026-11-29 · 天津大学邮箱实测

- 学校邮箱 `liu94258@tju.edu.cn`：MX 指向网易企业邮，IMAP 用学校地址 `imap.tju.edu.cn:993`，客户端授权码登录成功；收件箱 25 封，最近 7 天 7 封。
- 提炼出 2 条：Seminar 作业（12/06 23:59）、习概期末考试（12/14 14:00，6B-515/514）；其余 5 封是课程知识库/课程调整通知，不生成。
- 修：邮件草稿不再把过期日期滚到下一年（那会把上周的课程通知变成明年的待办）；只有截图补年份。
- 修：气泡里资料变高后重新摆放，避免停在屏幕左边。

## 2026-11-29 · 整周安排（多任务）

- 新增 `tryScheduleIntent`：识别「帮我安排这周/排一下」，把未完成待办 + 邮件/截图草稿一起排成 7 天时间表（具体时段 + 具体动作）。
- 规则：截止前完成、每天 ≤3 小时、避开免打扰、参考画像与纠正；考试类提前留复习段。
- 结果存 `计划/安排-YYYY-Www.md`（IPC `plan:write-schedule`），聊天里给简表；单件「拆成步骤」保留。
- 草稿行去掉「拆成步骤」按钮：那是单件拆解，容易和整周安排混淆。

## 2026-11-29 · 待办页「本周安排」与 SMART 排程

- 待办页新增「本周安排」栏：显示已排的时间表；「让桌宠排」先勾选要排的待办/草稿，再生成。
- 排程按 SMART 优化：一次性任务合并为 1—2 段，持续性任务每天固定 30—60 分钟并写清章节/数量；短日期补年份；同一天按时间排序。
- summary 改用桌宠口吻（角色人格），不再像客服模板。

- 大窗「待办」页补上「本周安排」横栏（七天卡片 + 让桌宠排）；从窗口点按钮会打开气泡的勾选列表，排完两侧同步刷新。

## 2026-11-29 · 「让她自己排」

- 待办页加主按钮「让她自己排」：自动同步邮箱 → 合并待办/邮件/截图草稿 → 按 SMART 排 7 天 → 确认卡（可取消、可逐段勾掉）→ 写入。
- 确认后才写安排文件与带时间的待办；到点走现有提醒。计划生成的待办不会被下一次自己排重复纳入。

## 2026-11-29 · 日计划、长计划与「她知道安排」

- 本周安排按天展开：勾掉做完的、删掉某段，气泡与大窗都能改，进度显示在日期后。
- 长计划：一句话生成 3—6 个阶段，之后每周只排当前阶段；安排栏顶部显示阶段进度。
- 聊天里带上本周安排上下文，可直接问安排、改期、删除。

## 2026-11-29 · 计划偏好与历史

- 设置新增「计划偏好」：每天最多、偏好时段、周末；存 `pet_plan_prefs`，排程优先遵守。
- 记录每段完成/未完成（`pet_plan_history`，300 条上限）；错过 ≥2 次的安排在 prompt 里要求拆小、提前。
- 大窗展开某天可改时间/文字、删除；改动写回安排文件。

## 2026-11-29 · 计划跨窗口同步与自查修复

- 修 bug：大窗改了安排却不落盘（preload 调错了 IPC 名 `plan:schedule-save`，主进程是 `plan:write-schedule`）。
- 修 bug：小窗排的计划在大窗不刷新。现在任何一次安排变更都会广播 `plan:schedule-changed`，两个窗口即时重画；大窗「本周安排」还加了「刷新」按钮兜底。
- 自查另修：错过结算改在启动时也跑一次（不再只在打开待办时）；大窗改时间补上结束时间，并保证 end ≥ start。

## 2026-11-29 · 修复「排不了」

- 原因：`buildSchedule` 里先用了 `prefs`（周末过滤）后声明，触发 `ReferenceError: Cannot access 'prefs' before initialization`，整个排程中断。
- 修法：把 `const prefs = readPlanPrefs()` 提到日期循环之前。复测：点「让她自己排」能出确认卡（14 段），控制台无异常。

## 2026-11-29 · 计划不再漏进四象限

- 原因：`source: plan` 只存在内存里，md 不存 source；重启后全部变回 manual，四象限就出现了。
- 修法：`PlanService` 增加 `.plan-todos.json` 记录哪些 id 是计划生成的；`load()` 给它们补回 `source: plan`；保存时同步维护。渲染层另按 `pet_plan_todo_ids` 兜底标记。
- 同时把计划任务从「今天哪几件」、放置追问、过期提醒里排除。`npm test` 489/0。

## 2026-11-29 · 修跨年还原与备份频率

- `scheduleFromMarkdown` 还原时按「离今天最近的那一年」判断：W01 含去年 12 月、W53 含明年 1 月都不再错位。
- 安排备份改成「一天最多一份」（按日期命名，已存在就跳过），勾选/改字不再刷出大量文件。
- 邮件通知：确认目前只读 IMAP 邮件，不读系统通知（需额外权限，未做）；计划只用待办 + 邮件草稿。

## 2026-11-29 · 邮件分三类：要做 / 固定安排 / 只是通知

- 提炼 prompt 从「只挑要做的」改成三分：`action`（要你做）、`event`（有时间的停水/会议/考试）、`info`（推荐/通知）。
- `action` 仍进草稿，收下后进四象限；`event` 存 `pet_mail_events`，在「本周安排」顶部显示「固定安排」，并在排程 prompt 里要求避开这些时段；`info` 只存 `pet_mail_info`，不进待办也不排。
- 实测四封假邮件：停水、组会 → 固定安排；软件推荐 → 通知；催作业 → 草稿。

## 2026-11-29 · 邮件简报三选一、收邮件入口前移、去掉「让她自己排」

- 邮件提炼多给一句 `brief`（何时/何地/何人/何事）和一个建议象限 `priority`；草稿行显示简报，按钮「收下 / 她定 / 不要」。
- 「收邮件」按钮从设置移到待办页顶部（与「从截图读」并排），设置页只留账号连接。
- 去掉「让她自己排」入口，只保留「选着排」：先勾待办，再让桌宠排；`startAutoPlan` 不再挂在 UI 上。
- 待办页空态文案同步改掉。

## 2026-11-29 · 计划恢复、收下选象限、折叠与放大

- 修：`renderTodayPlan` 里调用不存在的 `writeSchedule`（应为 `saveSchedule`），导致恢复计划时抛错。
- 新：安排文件/缓存丢了时，用「待办里 source=plan 且带时间」的条目自动拼回时间表（`recoverScheduleFromTodos`）。
- 新：手动「收下」先问「放哪一格？」，四个象限按钮选完再入格；「她定」仍按模型建议。
- 新：小窗「本周安排」可「收起 / 展开」，状态存 `pet_plan_fold`。
- 改：放大气泡不再钉死高度，内容少时不留底部空白。
- `npm test` 489/0。

## 2026-11-29 · 多邮箱账号（列表 + 各自凭据 + 草稿标来源）

- 新增 `src/mail-accounts.js`：`mail.json` v2 迁移、账号增删、id 生成、多账号结果合并，全是纯逻辑；老版单账号自动迁成 id `qq`，凭据键仍是 `mail:qq`，不搬密文。
- 主进程邮箱段重写：最多 5 个账号，每个凭据写 `secret.bin` 的 `mail:<id>`；`mail:status` 返回账号列表，`mail:connect` 同地址复用 id，`mail:sync({id?})` 可单个或全部，`mail:disconnect({id?})` 只断指定账号；同步合并后按时间倒序、最多 30 封，每封带 `accountId/accountLabel`。
- 设置页邮箱卡改成账号列表：一行一个邮箱，显示服务商、上次同步、上次封数，连不上时显示原因；行内「同步/断开」，底部「全部同步/添加邮箱/全部断开」；添加表单可取消。
- 渲染层：邮件草稿与「上一次看到的邮件」都显示来源邮箱（掩码），收下的待办 `sourceRef` 带来源；断开单个账号只清该账号的草稿。
- 提炼 prompt 增加 `account` 字段，正文每封带「邮箱：」，模型回填后渲染层还会按发件人兜底匹配。
- 新增 `test/mail-accounts.test.js` 8 项；`npm test` **497/0**。
- 实机（CDP 连 Electron）：迁移后状态显示「已连接 1 个」，老账号正常；添加/取消表单、账号行、错误态渲染正常；`mailSync({id:'qq'})` 真实读到 7 封并带来源标签；完整 `syncMailAndDraft` 跑通，seen 列表带来源。截图 `/tmp/pet-mail-ui-real.png`。

## 2026-11-29 · 待办审计修复（P0/P1/P2/P3）

- 归档：月初不再把「当前周」当上月归档（如 12-01 时 W49 周一是 11-30）；补跨月测试。
- 跨周：计划变更广播改成 `{items, weekKey, carry}`；本地缓存记 `pet_todos_week`；新周空文件不再把上周缓存复制进来，换周时清空旧缓存并保留 createdAt/sourceRef。
- 提醒：`PlanService.current()` 带上 items，免打扰变更/一键清空能真正重排/取消；主进程每 6 小时重跑一次待办提醒，超过 7 天或提醒条数满的会在进入窗口后补挂。
- 合并：内存删除、磁盘改过时保留磁盘那一条并报冲突，不再把外部编辑删掉；写盘成功后才记删除归档。
- 归档抽屉：`plan:files` 递归所有子目录，`PLAN_REL_RE` 允许多级路径，`归档/计划/YYYY-MM/` 与 `归档/计划/删除记录/` 能列出并打开。
- 统计：四象限只显示用户任务，饼图/本周柱状/空态/总件数/全部完成欢呼都排除 `source=plan` 的隐藏计划任务。
- 计划窗口「今天完成」改成「本周完成」；`markPlanMisses` 用本地日期，不再被 UTC 时区推后一天。
- 日期：`parseDue` 校验 0—23/0—59，非法时分不再滚到次日；TodoParse 非法日期/时刻不吞原文，`endOfDay` 用本地 23:59:59.999；日期型截止就地编辑不再凭空变成带时刻。
- 其他：`.done-at.json` 清理取消勾选/已删除的旧时间；同 id 重复行合并成一条；超长任务先截断再算 id；过期提醒补发后从存档删掉，第二次重启不再弹。
- 新增 10 项回归测试；`npm test` **507/0**。CDP 实测：当前周归档不再消失、归档深路径可读、计划窗口统计文案、换周广播清空缓存并显示 carry、重启后待办仍在。

## 2026-11-29 · 每日计划完成计入「这一周」

- 问题：时间块的完成只写 `pet_schedule` 的 `done`，主窗口和计划窗口的「这一周」都只统计待办的 `completedAt`，勾完每日计划柱子仍是 0；计划窗口的「本周完成」还会被 `loadSummary()` 用待办完成数覆盖一次。
- 新增 `src/week-completion.js`：按本地日期分 7 桶，统计「已完成时间块 + 已完成待办」，时间块优先用 `doneAt`，老数据按排期当天 12:00 兜底；同一时间块和它生成的 `source=plan` 待办只算一次。
- 主窗口与计划窗口都改用它画「这一周」；时间块勾选时写 `doneAt` 并立即重画图表，`onSchedule` 同步刷新。计划窗口的统计统一取 `weekBuckets().total`。
- 两个窗口的时间表改以 `localStorage.pet_schedule` 为准，主窗口同时镜像到文件存档；修掉「在待办窗勾了、主窗图表不动」的双存储分叉。本地日期也统一，不再用 UTC 的 `toISOString().slice(0,10)`。
- 时间块生成待办时写入 `b.todoId`，去重时有稳定关联；删除 `renderer.js` 里重复的 `scheduleEveningCheck` 死代码。
- 新增 `test/week-completion.test.js` 5 项；`npm test` **512/0**。
- 实机（CDP）：真实 11-29 时间块勾选后，主窗口「本周完成」和计划窗口都从 1 变 2；在待办窗取消勾选，主窗口同步回到 1，再勾回 2；重启后仍保留。

## 2026-11-29 · 时间表六项优化（完成状态落盘、双向同步、去重与拆分）

- 新增 `src/schedule-format.js`：统一「本周安排」Markdown 的读写。每个时间块写成 `- [x] 10:00–11:00 任务 · 动作 <!-- pet:schedule doneAt=... todoId=... -->`，人看不受影响，程序能还原完成状态、勾选时间和关联待办；旧格式仍可读。
- 主窗口与计划窗口都改用这个模块；计划窗口原先 `scheduleSave` 把 `(text, weekKey)` 传反，导致它一直没真正写过 Markdown，这次一并修掉。
- 计划窗口启动时若本地时间表丢了，会从 `安排-YYYY-Www.md` 恢复完成状态；主窗口原本就有这条兜底。
- 时间块与待办双向同步：勾时间块会勾上它对应的 `source=plan` 待办（显式 `todoId` 优先，老数据按开始时间 ±5 分钟 + 文本前缀），取消显式绑定的块也会取消待办；反过来勾/取消待办会更新对应时间块并落盘。手动待办不会因为同名被自动勾掉。
- 计划目录的文件监听只对 `YYYY-Www.md` 反应，安排表写入不再触发「重新读计划并广播」，避免刚同步的待办被内存旧列表冲掉。
- 手动待办与时间块按「文本 + 开始时间」去重，避免同一天同一件事既算时间块又算待办。
- 「本周完成」拆开显示：`本周完成 N 件（计划 A 段 · 待办 B 件）`；主窗口图表标题也显示 `计划 A 段 · 待办 B 件`。
- 老时间块没有 `doneAt` 时仍按排期当天 12:00 计，不伪造精确时间；下次勾选会写入真实时间。
- 新增 `test/schedule-format.test.js` 4 项，`week-completion` 补 2 项；`npm test` **518/0**。
- CDP 实测：主窗口勾时间块后 `安排-2026-W48.md` 出现 `[x]` 与 `doneAt`；计划窗口勾选同样落盘；清掉本地时间表后能从 Markdown 还原完成状态；计划窗口勾选后主窗口对应 plan 待办自动完成；两窗统计都显示「计划 1 段」。

## 2026-11-29 · 待办/天气顶部齿轮与计划完成欢呼

- 顶部齿轮不再只在聊天页出现：待办、天气同样保留设置入口，点开进设置；牌桌和小结页仍隐藏。
- 修 `showTodoCheer()` 只设状态不重画的问题：勾掉任务时桌宠可能停在旧图，要等下一次无关状态变化才看到欢呼。现在设置完立即 `updateBaseState()`，四象限任务完成立刻切 Q 版/九头身欢呼。
- 每日计划也接入欢呼：主窗口勾时间块直接欢呼；计划窗口勾选后由主进程在 `plan:write-schedule` 里比较前后 `[x]` 数量，带 `{celebrate:true}` 广播给主窗口，主窗补一段 4.2 秒 Q 版欢呼。主窗口本地勾选用 1.6 秒 guard 防止 IPC 再叠一次。
- 该广播仍兼容旧的无 payload 调用；计划窗口收到 payload 直接忽略。
- 欢呼图改为按「当前模型 + 当前档位」取：DS 极致用 `pet-max-cheer.png`，标准用 `pet-cheer.png`，Kimi / GLM 各自取自己的 `max-cheer` / `high-cheer`；轻量档回落到标准档欢呼，不再跨档错用。
- `npm test` **518/0**；`node --check` 通过。CDP 实测：待办/天气右上角齿轮可见且能进设置；DS 极致下勾四象限任务，桌宠切 `pet-max-cheer.png`（修复前固定取 `pet-cheer.png`）；主窗勾今日时间块切当前档欢呼；计划窗勾同一块，主窗在 0.6 秒内切到当前档欢呼。

## 2026-11-29 · 恢复 GitHub Actions 双平台构建

- 恢复 `.github/workflows/build.yml`：顶层 `contents: read`，windows / macos job 各自 `contents: write`，两个 job 都先跑 `npm test`。
- 第一次跑暴露 4 个跨平台测试问题：DS 人格 CRLF 比对、删除记录用 UTC 构造本地时间、两处路径没按平台 normalize；测试改为换行归一、本地时间构造、`path.resolve` / `path.join` 比较。
- `macos-14` runner 已不可用，改用 `macos-15`。
- electron-builder 在 CI 里默认尝试发布，Windows 构建完包后因没有 `GH_TOKEN` 失败；三个构建命令都加 `--publish never`，产物交给 `upload-artifact`。
- macOS 的 zip 由 electron-builder 内置 7zip 压缩时会卡住数分钟，改为 `--mac dir` 后用系统 `ditto` 打包；macOS 产物从 dmg+zip 收敛为 arm64 zip。
- 最终 `Build` run [46271616543](https://github.com/Yunochi0v0/desktop_pet_ds/actions/runs/46271616543) 双平台通过：`windows-build`（setup + portable）与 `macos-build`（arm64 zip）均已上传 artifact；tag push 时仍会自动挂到 Release。
- `npm test` 518/0。


## 2026-11-30 · 好感降温、完成奖励与隐藏积极性

- 好感不再按聊天句数扣：`FAVOR_DAILY_DELTA` 改为 0；新增 5 分钟自然冷却，只在「一阵没互动」时每 5 分钟 -1，最低到 20，不会开机/睡醒一口气补扣。`FAVOR_DECAY_MS` / `FAVOR_DECAY_FLOOR` / `decayFavorStep()` 放在 `src/affection.js`，渲染层只负责定时与落盘。
- 完成奖励：四象限待办完成 +2（原有）；每日计划时间块完成 +1，走 `celebratePlanBlock()` 的防重 guard，主窗本地勾选与计划窗广播不会重复加。
- 新增 `src/motivation.js`（纯逻辑）与 `test/motivation.test.js`：
  - 只看用户最近 48 小时、最多 24 句话，最近 5 句权重更高；否定词先剥离；完成率只做 ±8 小幅修正。
  - 输出隐藏的 low / normal / high，并映射为计划工作量：低档每日 cap -1、总段数≤10、拆步骤 3—5；常规≤14、3—8；高档 cap +1、≤16、5—8。
  - 单句最多 ±10，避免一句牢骚把人设打死；分数差 ≥15 且跨档才触发「要不要改计划」。
- 计划生成接入：`planContext()` 计算积极性，`tryGeneratePlan` / `buildSchedule` / `tryPlanIntent` 使用对应 cap、步骤数与总段数；当前这句话也会纳入分析（不再只看历史）。成功后记下 `planScore/planLevel` 基准。
- 计划已存在时：成功回复后 `maybeAskPlanAdjust()` 检查基准变化；若跨档且幅度够大，按当前人格提示词生成一句询问（≤90 字），提供「加一点 / 松一点」与「先不改」，同方向 6 小时内不再重复问；模型不可用时退回两套不同的固定文案。旧版本生成的本周计划没有基准，第一次说话时用「说这句话之前」的状态补基准，避免升级后永远不问。
- 顺手修 `test/plan-service.test.js` 的日期依赖：测试里 `again` 固定用测试的 now，不再用真实时间，避免跑到周一后当前周变化导致假失败。
- `npm test` **526/0**；`node --check` 全部通过。
- CDP 实测：普通聊天不再扣好感；6 分钟无互动只掉 1 点、下一次 tick 不重复扣、到 20 停住；计划块完成 +1；`noteMotivation` 能从「有精神」判 high、从「撑不住」判 low 并把 pending 置为 up/down；计划问句真实模型输出两种不同口吻（加量/放松），按钮和取消路径正常。


## 2026-11-30 · 跨模型共享「完成证据」

- 新增 `src/work-habits.js`（纯逻辑，`window.WorkHabits`）：只记录用户真的勾掉的待办和时间块，存在全局 `localStorage.pet_work_habits`，不属于任何一个模型。
- 记录点：主窗口 `toggleTodo`、主窗口时间块 checkbox、计划窗口 `toggle`、计划窗口时间块 checkbox；取消勾选会按 ref 撤掉，避免「完成过」变成永久事实。
- 计划窗口也直接读写同一个 key；两边用同一个 `ref` 规则（`todo:<id>` / `plan:<week>:<date>:<start>:<task>`），不会各记一套。
- `planContext()` 只在排计划时汇总最近 28 天：完成数量、活跃天数、常完成的星期/时段、按时率（30 分钟宽限）、中位提前量、四象限主项；输出一段聚合提示，**不带具体任务名**。
- 这段提示只注入 `tryGeneratePlan`、`buildSchedule`、`tryLongPlan`、`tryPlanIntent` 的规划 prompt；聊天、记忆、人格 prompt 不读它，也不在界面显示分数或「共享证据」。
- 新增 `test/work-habits.test.js` 7 项（幂等/排序、坏数据/上限、撤销、汇总、空记录、28 天外、待办+时间块去重）；`npm test` **533/0**。
- CDP 实测：完成临时待办会写 `kind:'todo'` 记录，再取消会删掉；计划窗口完成/取消时间块同样写/删 `kind:'plan'`；`await planContext()` 能读到聚合行，`SYSTEM_PROMPT` 不包含共享证据。

## 2026-11-30 · 错过日期的未完成询问

- 之前只有 `scheduleEveningCheck()`：21 点后检查**当天**的段落，而且只在打开待办页时启动；21 点前关程序、第二天才开，就永远不会问。`markPlanMisses()` 还会在启动加载时把过去的未完成段落静默记成 missed 并 `closed=true`。
- 新增启动检查 `bootMissedCheck()`：启动 1.5 秒后按本地日期找 `date < 今天` 且还有未完成段落的日子，直接发一条询问，不再依赖 21 点定时器或用户先打开待办页。
- 询问用 `appendLocalConfirm` 挂两个真按钮：「✅ 顺延到今天」和「🗑 删掉」。顺延只移动未完成的段到今天（同一时间已有同名段则不重复加），已完成的段留在原日期；删除也只删未完成的段，已完成的保留。
- 用 `pet_plan_missed_asked` 保证一天只主动问一次；被问过但没选的日期加 `awaiting`，`markPlanMisses()` 会跳过它，避免「问了但被静默关账」。用户选完后清 `awaiting`、记一次 missed、关掉旧日期。
- 21 点的当天检查也补上了同样的两个按钮：「顺延到明天 / 取消」，不再只发一句无法操作的文字。
- `npm test` **533/0**；`node --check` 通过。CDP 模拟 11-28 一段未完成 + 一段已完成：启动检查弹出询问，点顺延后未完成段移到 11-30，已完成段仍留在 11-28，旧日期 `closed=true`；测试后已恢复真实时间表与计划历史。


## 2026-12-01 · B 站接入 P1：只读底座

- 新增 `src/bili/`：`config.js`（设置归一化、角色名、硬上限）、`store.js`（按模型分文件的历史/活动 JSONL + 原子写）、`runner.js`（只读命令白名单、argv 校验、JSON 解析）、`service.js`（快照、限额、watchOne/stopWatch）、`panel.html|css|js|preload.js`（独立「她的 B 站」小窗）。
- 桌宠入口：`#quick-actions` 加「B 站」按钮，单击弹菜单（开关 / 她的 B 站）；设置页加 B 站卡（开关、时间窗、每日上限、三个角色名）；主进程加 `bili:*` IPC 和面板窗口；preload 暴露 `api.bili`。
- 立绘：`updateBaseState()` 在牌局之后、番茄钟之前加 `state.biliWatching` → `FACE_CODE`（抱笔记本），不新画素材。
- 限额与安全：P1 只放只读命令，写命令一律 `read-only-denied`；每日上限按模型各记，超出直接拒绝；CLI 失败保留原始事件但面板显示可读文案；独立窗口 IPC 走 `isTrustedSender` 白名单。
- `npm test` **552/0**（新增 `bili-config` / `bili-runner` / `bili-store` / `bili-service` 共 19 项）。
- 真实 Electron（`env -u ELECTRON_RUN_AS_NODE npm start -- --remote-debugging-port=9222`）点过：按钮菜单开合、开关落盘、设置卡保存/清空、面板打开并显示三个角色名与今日剩余；无网络时点「让她看一条」显示「这次没连上 B 站：网络没连上，或者插件没跑起来。」，未写假数据。实测后已删除用户目录里的 B 站测试状态文件。

## 2026-12-01 · B 站接入 P2：定时醒来 + 许可卡

- 新增 `src/bili/schedule.js`：按时间窗均匀算目标点（wakes 1 放中点、2 放 1/3 与 2/3），到点后 15 分钟内补触发，支持跨 24:00 的窗口由前一天补触发；`markFired` 去重并只留最近 40 个。
- 新增 `src/bili/intent.js`：聊天指令解析（`去B站看看`、`看会儿B站`、`在B站搜X`、`看 BV…`、`别看了`），普通提问如「B站是什么」不劫持。
- `src/bili/store.js` 增加 `bili-wake.json`（fired / muteDay / lastOutcome）；`service.js` 增加 30 秒 `tick`、`askPermission` / `answerPermission` / `requestWatch`，到点掷骰、用户空闲 >10 分钟跳过、许可 10 分钟过期、「今天都别问」当天生效。
- `main.js` 注入 `powerMonitor.getSystemIdleTime`，新增 `bili:request-watch` / `bili:answer-permission`；`preload.js` 暴露 `requestWatch` / `answerPermission`；`renderer.js` 在聊天流渲染三按钮许可卡（去吧 / 今天都别问 / 今天不看了），菜单状态「等你许可」、入口黄点，聊天指令放在本地指令之前。
- 实测：真实 Electron 用当前时间造时间窗，30 秒内弹卡；点「今天都别问」后卡片禁用、当天不再弹；「去B站看看」在开关关着时用她的语气提醒；「别看了」能停；开启后「帮我搜猫猫的B站」在无网络环境返回可读失败，不写假数据。实测后已删除用户目录里的 B 站测试状态文件。
- `npm test` **571/0**（新增 `bili-schedule` 7 项、`bili-intent` 6 项、P2 服务 6 项）；`node --check` 通过。

## 2026-12-01 · B 站设置改成独立窗口，UI 对齐待办

- 桌宠设置页不再内联 B 站表单，只留「打开 B 站设置」；新增 `src/bili/settings.html|css|js|settings-preload.js`，760×760 独立 BrowserWindow，像模型中心一样点进去。
- 设置窗口放开关、时间窗、每日上限、三个角色名；末尾单列「这些仍归插件管」（账号/Cookie、兴趣与作息、分享/监听、自主活动/运行），并提供「插件配置位置」直接定位 `~/.dsh/bili-whale.config.json`。
- 设置窗口与「她的 B 站」面板统一改成待办页配色：浅蓝玻璃底、`#4d6bfe` 强调色、`#26324a` 文字；`panel.css` 末尾覆盖旧的深紫变量。
- 主进程新增 `bili:open-settings` / `bili:plugin-folder`，设置窗口加入 `isTrustedSender` 与 `bili:state` 广播；preload 暴露 `bili.openSettings()`。
- 实测：从桌宠设置页入口打开独立窗口，回填默认值；保存后显示「已保存」；面板显示浅色皮肤，开关关闭时按钮显示「先打开开关」。`npm test` 571/0。

## 2026-12-01 · B 站半成品收尾 + R1 认证/HTTP/WBI

- 收尾：删掉 `runner.js` 里已无调用方的 CLI 写命令（`WRITE_ACTIONS/buildWriteArgs/runWrite`）；`config.js` 删除 `pluginBackup` 与插件 `persona.name` 兜底，角色名只认设置和 `大肥鱼/Kimi/嘎拉嘛`；设置窗口删掉「这些仍归插件管 / 插件配置位置」，改成「账号与登录 / 数据和边界」；`renderer.js` 清掉已不存在元素的内联 B 站设置函数和监听。
- R1：新增 `src/bili/client/wbi.js`（mixinKey + wts/w_rid）、`http.js`（只允许 `api/passport/www.bilibili.com`、串行队列、15s 超时、-101/-412 可读错误、WBI key 缓存）、`credentials.js`（`safeStorage` 密文、0600、原子写）、`auth.js`（登录/退出/nav 校验）。
- 主进程：独立 B 站登录窗口（`passport.bilibili.com`，内存 `bili-login` partition，登录后轮询 cookie，`nav` 校验成功才落盘并自动关窗）；新增 `bili:login/logout/account`；设置窗口「账号与登录」卡可登录/退出并显示昵称与 UID。
- 测试：新增 `bili-wbi` 5 项、`bili-http` 5 项、`bili-credentials` 4 项、`bili-auth` 6 项，共 20 项；`npm test` **592/0**。
- 实测：设置窗口账号卡显示「未登录」，点「登录 B 站」打开官方登录页（二维码/密码/短信都在），窗口尺寸 1120×820；真实扫码未做，留给用户。

## 2026-12-01 · R2 只读迁到 native

- 新增 `src/bili/client/video.js`：WBI 搜索 `x/web-interface/wbi/search/type`、首页推荐 `.../feed/rcmd`、`view`、`player/wbi/v2` 字幕、`x/v2/reply` 热评；字幕/热评失败只跳过，不拖垮视频。
- `http.js`：字幕 CDN `aisubtitle.hdslb.com` 进白名单；未登录 `nav` 返回 `code:-101` 但带 `wbi_img` 时不再抛登录失效（只有业务请求才抛）。
- `service.js`：默认 `backend:'native'`；`watchOne` 走 native 的 `search/feed → detail`，事件记 `subtitleCount/commentCount/backend`；错误映射 `not-logged-in/risk/network/no-video`；`backend:'cli'` 保留到 R4。
- 面板底部按 `snapshot.backend` 显示「直连 B 站 · 已登录/未登录」。
- 测试：新增 `test/bili-video.test.js` 5 项、service native 2 项、http 匿名 nav 1 项；`npm test` **600/0**。
- 实测：真实网络 `view` 返回 `-412`（B 站风控），未做真人登录后的成功链路；错误会以可读文案进面板，不会写假数据。

## 2026-12-01 · R3 原生写层

- 新增 `src/bili/client/write.js`：评论/二级回复、发动态、删评论、删动态、回读确认；每个写请求带 csrf，没有凭据抛 `BiliAuthError`。
- `service.js`：加 `comment/reply/dynamic/removeComment/removeDynamic`；写前检查开关、每日限额、30 分钟发送间隔、10 分钟内同内容去重；写后回读，公开动作写 `bili-public.json`；`-412`/`BiliRiskError` 后写操作停 1 小时（`risk-cooldown`）；`snapshot` 带 `capabilities.write` 与 `writeBlockedUntil`。
- 主进程：`getBiliWriteClient()` 只在主进程解密 csrf/uid；新增 `bili:comment|dynamic|remove-comment|remove-dynamic` IPC，`preload.js` 暴露对应方法。
- 测试：service 写层 6 项；`npm test` **606/0**。
- 实测：真实 Electron 中 `capabilities.write=true`；开关关着时写请求返回 `disabled`；未登录不会真正发起请求。真实发评论/动态需登录后复测。
- 面板：「今天她说的」列出今天发过的评论/动态（`snapshot.models[].sent`），每条带「撤回」，二次确认后调 `bili:remove-comment` / `bili:remove-dynamic`。
- 实测：面板能显示两条 seeded 记录与撤回按钮；真实撤回需登录后复测。
- 未完成：收件箱、代回、聊天写指令。

## 2026-12-01 · R3 收件箱与代回

- 新增 `src/bili/client/inbox.js`：`x/msgfeed/reply|at` 拉取、按 id 去重、正文优先 `source_content/target_reply_content`、`latestReply` 回读楼层；收件箱 title 不可靠，只用来发现「有人找」。
- `service.js`：`pullInbox` 按 `bili-public.json` 的 rpid/dynId 找内容作者；`replyInbox` 在跨模型代回时由程序加「这条是「<作者名>」发的，我替她回你」，并记 `contentAuthorModelId/replyAuthorModelId`；`ignoreInbox` 标记忽略；不自动回复，作者不在线只挂 pending。
- 面板：新增「谁找过她」，可拉取、展开输入框代回、忽略；收件箱条目显示「回复/@我 · 待回/已回/已忽略」。
- 测试：`test/bili-inbox.test.js` 4 项；`npm test` **610/0**。
- 未完成：聊天写指令（「去评论/发动态」）、真实登录后的收件箱/代回复测。

## 2026-12-01 · R3 聊天写指令

- `intent.js`：新增「发条动态：…」「在 BV… 下评论：…」「评论 BV… …」「看看谁找过我 / 收件箱」；都在「BV 就 watch」之前判断，避免评论被当成观看。
- `renderer.js`：`tryBiliIntent` 增加 inbox/comment/dynamic 分支，调 `api.bili.pullInbox/comment/dynamic`，成功回「评论好了 / 动态发好了」，未登录回「要先登录 B 站」，不假装成功。
- 测试：意图测试新增 1 项；`npm test` **611/0**。
- 实测：聊天输入「发条动态：今天风很大」→ 因为未登录，回复「要先登录 B 站，才能发内容。」；开关关闭时先提示开开关。


## 2026-12-01 · R4 切断插件

- 删除 `src/bili/runner.js`、`test/bili-runner.test.js`；`service.js` 不再 require runner，不再读 `~/.dsh/bili-whale.config.json`，不再接受 `backend/readImpl/cliPath/pluginConfigPath`。
- `service.js` 只创建原生 video/write/inbox 客户端；`discover` 只走 `discoverNative`；`watchOne` 去掉 CLI 分支和 `cli-failed`，只保留 `not-logged-in/risk/network/no-video/watch-failed`；`snapshot` 删 `backend/plugin`，`capabilities.read` 只看 native。
- 主进程 `getBiliService()` 删 `backend:'native'` 参数；面板改按 `capabilities.read` 显示「直连 B 站 · 已登录/未登录」。
- `test/bili-service.test.js` 改用 native 假客户端（feed/search/detail），删掉 CLI 断言；`npm test` **606/0**。
- 验证：`git grep -n "bili\.mjs|bili-whale|dsh-bili|backend: 'cli'" src test` 无结果；真实 Electron 启动后 `snapshot` 无 `backend/plugin` 字段，`capabilities.read/write=true`，面板能打开；插件目录未被读取。


## 2026-12-01 · R5 工作台只读桥

- 新增 `src/bili/bridge.js`：只绑 `127.0.0.1` 的 `GET /read`，token 每次启动轮换并落 `~/.dsh/bili-bridge/token`（0600）；校验 `Host`；只白名单 `search/recommend/view/subtitles/comments/inbox/likes/check-dynamic`；任何 POST 404；团队禁用写 403 `TEAM_DISABLED`；每次成功读更新 `state.json` 的 `activeUntil/port`。
- `service.readBridge`：只读动作走原生 `video/inbox` 客户端，不写 `bili-history`、不记事件、不动计数。
- 主进程 app ready 启动桥，并安装 `~/.dsh/skills/bili-readonly/SKILL.md`（版本 1，端口/token 路径写进 skill，每次启动按当前端口重写）。
- 工作台：`#func-rail` 加 `#btn-bili`，点击开「她的 B 站」；每秒轮询 `state.json`，`activeUntil` 未过就亮绿点；团队禁用时置灰、hover「团队模式下不开放 B 站」；团队 run 开始/结束自动 `setBridgeDisabled`。
- 测试：`test/bili-bridge.test.js` 5 项（401/404/403/activeUntil/token 0600）、`test/bili-skill.test.js` 2 项；`npm test` **613/0**。
- 实测：真实 Electron 启动后桥监听随机端口，`GET /read?action=recommend` 返回 8 条推荐（无需登录）；`search&keyword=猫` 返回结果；无 token 401、POST 404、团队禁用 403；工作台按钮 DOM 存在且轮询到绿点/置灰。
- 未做：R6 文案/空态/文档打磨；真实登录后的收件箱与写操作复测。


## 2026-12-01 · 修「B 站设置」按钮无响应

- 现象：设置页点「打开 B 站设置」没有任何反应。
- 原因：`src/renderer.js` 只取了 `#bili-open-settings` 的 DOM 引用，`bindEvents()` 里没有给它绑 `click`，所以按钮是死的；主进程 `bili:open-settings` 和设置窗口本身正常。
- 修复：补上点击监听，调 `api.bili.openSettings()`，失败时打 warn；已在真实 Electron 里点按钮验证，能打开「B 站设置」独立窗口并回填默认值。


## 2026-12-01 · 兴趣归模型中心 + B 站行为设置补齐

- 模型条目新增 `interests: {like, dislike, keywords}`（`src/model-registry.js` 归一化，最多各 12 条、每条 24 字）。
- 模型中心「高级设置」新增三行：喜欢 / 不喜欢 / 搜索关键词，逗号或换行分隔；保存进 `models.json`，只属于该模型。
- 日常聊天：`buildPayload` 增加「称呼」与「兴趣」块——有 `ownerTitle` 就用它称呼；兴趣只作自然偏好，不硬拽话题。
- B 站：`service.discover` 优先用该模型的喜欢/关键词 `search`，再用 `feed` 兜底；标题命中「不喜欢」的直接过滤。没有兴趣时回退全局默认。
- B 站设置新增「醒来节奏」（跳过概率、最短间隔、单次时长）、「写操作」（自动评论/动态、分享、最短间隔、重复小时）、「称呼」（怎么叫你、怎么自称）；`minGapMin`、`duplicateHours`、`shareEnabled` 都接进服务层，`selfClaim` 用于代回前缀。
- 修复：B 站设置里一个内联 `style` 被 CSP 拦；改成 `.grid-gap-top`。
- 测试：`bili-service` 新增「优先用该模型兴趣词搜索」1 项，`bili-config` 新增新字段归一化 1 项；`npm test` **615/0**。
- 实测：模型中心保存「猫、Live2D、日语音乐 / 带货、标题党 / 桌宠开发」后写入 `models.json`；B 站设置回填 30/10/30、自动开关、30/24、称呼，保存后 `bili-settings.json` 写入 `skipChance/ownerTitle/shareEnabled`；测试值已还原。


## 2026-12-01 · B 站角色名支持自定义模型

- `bili/config.js` 的 `normalizeCharacters` 不再只遍历 `ds/kimi/glm`，保留任意 `[A-Za-z0-9_-]` 模型 id 的角色名；`characterName` 增加「模型显示名」兜底。
- B 站设置「B 站角色名」从固定三行改成 `#name-list` 动态渲染，遍历 `snapshot.models`；模型中心以后加的新模型会自动多一行，没填时先用模型名。
- `service.models()` 用模型显示名兜底，面板标签与设置窗口一致；保存时把动态行的名字一起写回 `characters`。
- 测试：config 新增「自定义模型名不被裁掉」1 项、service 新增「自定义模型出现在面板并用模型名兜底」1 项；`npm test` **617/0**。


## 2026-12-01 · R6 空态与文案收尾

- 面板「今天的推荐（P2 后放）」占位删除，改成「她的口味」：按当前模型显示喜欢/不喜欢标签；没填兴趣时提示去模型中心高级设置。
- 面板底部去掉旧 CLI 分支的「没找到 B 站插件」，统一显示「只读模式 · 直连 B 站 · 已登录/未登录/当前不可用」。
- `service.models()` 透出 `interests`，面板不再自己猜。
- `npm test` **617/0**。
- 真实登录复测仍待用户扫码；登录窗口已打开 `https://passport.bilibili.com/login`。


## 2026-12-01 · 真实 B 站登录与只读链路实测

- 用户在官方登录窗口扫码成功，`nav` 返回 `Yunochi_0v0_贰番机`（mid 3493125016259337）。
- 重启 Electron 后 `bili.account()` 仍为已登录；`bili-credentials.bin` 595 字节，`safeStorage` 加密。
- 真实 `watchOne` 成功：`BV1WU426gEqU`，标题/UP/时长/封面/2 条字幕/20 条热评都拿到；今日视频计数 1，活动流写入 `bili-events-ds.jsonl`。
- `pullInbox` 真实调用成功，返回 0 条（当前没有回复/@）。
- 安全修复：`auth.status()` 不再返回 `cookieHeader`，避免经 `bili:account` 暴露到渲染层；`test/bili-auth.test.js` 断言序列化结果不含 `SESSDATA`。
- 未做真实写操作（评论/动态）——需要用户明确同意后发一条并立即撤回。
- `npm test` **617/0**。


## 2026-12-01 · 真实评论发送与撤回

- 经用户确认，在 `BV1WU426gEqU` 下真实发送评论「测试一下，马上撤回。」，返回 `rpid 325721821744`，回读成功。
- 立即调用 `removeComment` 删除；随后通过工作台只读桥 `action=comments` 拉取该视频评论，确认列表中已无此 rpid。
- 撤回不返还每日评论额度（当日 comments 计数保留 1），符合「计数不回收」的设计。
- 测试产生的 `bili-history.ds.json`、`bili-events-ds.jsonl`、`bili-inbox.json`、`bili-public.json` 已删除；开关已还原为关闭。
- 真实动态未测；`npm test` **617/0**。


## 2026-12-01 · 分模型隔离实测

- 真实登录下让 Kimi 看 `3D桌宠制作全流程｜从0到1做出你的专属桌宠`，拿到 2 条字幕、20 条热评。
- 状态里只有 `kimi.videos=1`，DS/GLM 仍为 0，按模型分文件计数与活动流正常。
- 测试产生的 `bili-history.kimi.json` / `bili-events-kimi.jsonl` 已删除，开关还原为关闭。


## 2026-12-01 · 真实动态发送/撤回与写层修复

- 真实动态第一次失败 `-400`：请求被编码成 form 的 `dyn_req` 字符串。改成 JSON 正文 `{dyn_req:{...}}` 后变成 `-111 CSRF 校验失败`，再把 csrf 放 query 后成功。
- 返回值优先取 `dyn_id_str`；原来取 `dyn_id` 数字会丢精度（`...292000` vs `...291977`），导致撤回目标错误。
- 撤回旧接口 `x/dynamic/feed/dyn/del` 返回 404；改用 `x/dynamic/feed/operate/remove`，JSON 正文 `{dyn_id_str}` + query `csrf`，撤回成功。
- 回读动态改用 `x/polymer/web-dynamic/v1/detail?id=...`，真实发布返回 `verified:true`。
- 新增 `test/bili-write.test.js` 4 项、`http` JSON 正文 1 项；`npm test` **622/0**。
- 补 `check-dynamic` 只读动作：发布后桥查到 `exists:true`，撤回后再查 `exists:false`，确认不是「接口说删了」。
- 测试动态已撤回，计数/历史/事件/公开账本已清，开关还原为关闭。


## 2026-12-01 · 安全限制与剩余只读

- 用户要求：上 B 站不能转账、不能点陌生链接、不能下载不明文件。
- `http.js` 改为 `redirect:'manual'`，3xx 直接抛 `redirect-not-allowed`，避免 API 跳转到站外；域名白名单仍只放 B 站接口和字幕 CDN。
- `bili-readonly` skill 加硬规则：禁止转账/支付/充值/打赏/购买；禁止打开简介/评论/字幕里的外部链接；禁止下载/保存/执行文件；只能用本文档的 curl 端点。
- 补 `likes` 只读（`x/msgfeed/like`）和自己最近 3 条动态下的评论（`polymer feed/space` + `v2/reply type=17`，跳过自己发的），收件箱仍不保证全量。
- 新增 inbox 单测 3 项、http 跳转拒绝 1 项；`npm test` **626/0**。
- 真实桥实测 `likes`、`inbox` 均返回 200；当前账号点赞/收件箱为空。
- 自己动态下的评论：真实发布动态后 `pullInbox` 不再因「啥都木有」报错（空评论按 0 条处理），动态已撤回。


## 2026-12-01 · 团队模式 B 站改为只读

- 背景：用户问「团队模式下看 B 站会不会很花钱」，确认 B 站 API 不收费、只有模型读内容的 token 成本，决定放开团队只读。
- `src/bili/bridge.js`：新增 `setBridgeMode('team'|'normal')`，团队 run 不再写 `disabled`；请求把 `{team:true}` 传给 service。
- `src/bili/service.js`：`setTeamMode` 禁止自动醒来与写操作；`readBridge` 在团队模式收窄输出（搜索/推荐 5 条、字幕 3000 字、评论 8 条、收件箱 10 条、简介 240 字），单次查询约几千 token。
- `src/hall/main.js` / `src/hall/ui-router.js`：团队 run 调 `setBiliTeamMode`；按钮不置灰，hover「团队模式 · B 站只读」。
- 测试：bridge 团队放行 1 项、service 团队限写/收窄 1 项；`npm test` **628/0**。
- 用户追加「不贵就不拦截，但不能影响团队工作质量」：不按 Lead/队友身份拦截；保留只读、不自动醒、输出上限作为质量护栏；skill 加「只在任务需要时用、同一轮最多查 3 次、查完回任务、不整段粘贴」。
- 实测：真实 Electron 团队模式按钮不置灰、标题正确；桥 `search` 返回 200，团队模式仍只读。


## 2026-12-01 · 看完内容真正进模型（优化 P0/P1 部分）

- 用户要求「结合插件和清单优化」；插件审计结论：插件的 `debrief` 准备了字幕/热评/抽帧，自动动态用了字幕文本，但互动轮次没有强校验模型真读。
- 新增 `src/bili/digest.js`：把视频压成标题/简介/字幕（≤6000 字）/前 5 条热评；无字幕明确说没有，不用标题冒充内容。
- 聊天里「看 BV…」成功后，不再只回「好，我去看」：调用当前模型生成 1–2 句真实反应，写进聊天和当天记忆（追加，不覆盖）。
- 修复团队模式被冲掉：桥读成功后保留 `mode:'team'`，不再覆盖成 `read`。
- 桥读加 15 秒超时；同一 BV 的 `detail` 加 5 分钟缓存，`view/subtitles/comments` 不再各自全量拉三遍。
- 账号每 6 小时刷新一次：启动 1.5 秒后一次，之后每小时；只有 `login-expired` 才清本地凭据，网络失败不动 Cookie。
- 测试新增 digest 4 项、团队模式断言、detail 缓存断言；`npm test` **633/0**。
- 真实 Electron（GLM）看 `BV1WU426gEqU`：先回「好，我去看…」，约 10 秒后回「……熊二拿黄豆当咖啡豆还理直气壮的…」——确认字幕进了模型；第一次 `max_tokens:160` 只回「光」，已改 500。
- 尚未接自动评论/自动动态（P0.2）；测试数据已清，开关还原关闭。


## 2026-12-01 · 看完反应去 AI 味：短、偏、允许沉默

- 用户指出 GLM 的观后感「AI 味重、不像角色」。参考角色扮演/去 AI 味写作的常见做法：
  - 不写总结、不升华、不面面俱到；只抓一个点，允许偏见；
  - 用动作/半句话代替完整论述；沉默也是反应；
  - 句长和动作密度按角色示例来，不统一成「评价—转折—结论」。
- `src/bili/digest.js` 的 `reflectionPrompt` 重写：明确「不是观后感/不是汇报」；允许只输出 `<skip>`；禁止总结、复述标题、升华、评论腔（「说实话/不过/其实/说到底」）；要求按人格示例的节奏。
- 新增 `normalizeReflection`：`<skip>`、空、纯标点都视为「这次不说话」；renderer 不再补「看完了但没组织出想说的话」这种固定句。
- `max_tokens` 从 160 → 500 → 1200：GLM 是推理模型，前两档会把预算耗在推理上，只吐出「光」或「（把」；1200 后正常。
- 真实 GLM 复核：看 Rickroll MV 后回「（按住铃铛，尾巴慢慢甩了一下） ……被钓了。但确实好听。」——有动作、有角色判断、两句收住。
- 另补：`writeBlockedUntil` 从内存改为写入 `bili-settings.json`，重启后仍保留风控冷却；面板历史从 5 条扩到 10 条。
- `npm test` **634/0**。


## 2026-12-01 · 定时醒来也会说话；公开评论/动态自动发

- 定时/面板看完一条不再「静默计数」：`service.lastWatch` 带 `{at,modelId,bv,title,manual,video}`；渲染层看到新的非手动 `lastWatch` 就打开气泡、说「我去看会儿 B 站」，再走同一套反应/分享流程。聊天指令仍走手动路径，不会双份。
- 新增 `sharePrompt`：公开评论 20–60 字、动态 1–2 句，像随手留一句；不总结、不推荐、不提问、不 @；不想写输出 `<skip>`。
- 看完后按设置自动分享：
  - `autoWrite.comment` 为真且有评论额度 → 生成一句评论并调用 `bili:comment`，成功后回「留了一句：…」。
  - `autoWrite.dynamic` 为真、分享开关开、且有动态额度 → 生成一条动态并调用 `bili:dynamic`，成功后回「发了条动态：…」。
  - 团队模式、未登录、额度用完都直接跳过；失败不打扰用户。
- 服务层公开写仍受每日上限、间隔、去重、风控冷却和回读约束。
- 测试：sharePrompt 1 项、lastWatch manual 1 项；`npm test` **636/0**。
- 说明：自动分享会真的发到账号上（受限额）；本轮没有再次真发测试，评论链路此前已真发真删验证过。


## 2026-12-01 · 评论门槛与“自己发 / 先问我”两种模式

- 评论门槛：`sharePrompt` 明确要求先判断「这条视频是不是真的让你觉得好、有反应、值得留一句」；一般/不喜欢/没看完/只是“还行”输出 `<skip>`，并写明“多数时候跳过是正常的”。不再默认每看一条都留评。
- 发送模式：`autoWrite.mode` 新增，`auto`（自己发，不问）/ `ask`（写好了先给用户看）。默认 `auto`，保持原有行为。
- 设置窗口「写操作」新增两张模式卡；`settings.js` 读写 `autoWrite.mode`，非法值回落 `auto`。
- `ask` 模式下 `autoBiliShare` 不直接发，而是在聊天流里弹出确认卡：显示评论/动态预览，按钮「发 / 不发」；发成功回「留了一句：…」/「发了条动态：…」，失败回错误；同一时间只保留一张确认卡，新卡替换旧卡。
- 确认卡捕获当时的 `modelId` 与 `video.bv`，中途切模型/换视频不会发错账号或视频。
- 测试：`bili-config` 模式默认/切换/非法值 1 项、`bili-digest` 评论门槛 1 项；`npm test` **638/0**。
- 实测：设置窗口切到「先问我」保存成功，读回 `autoWrite.mode='ask'`；真实看一条时模型判断“不值得”，没有生成评论，符合新门槛；未真发。


## 2026-12-01 · 三个模型的 AI 娘兴趣预设

- `src/model-presets.js` 的 DS / Kimi / GLM 出厂条目加入 `interests`：喜欢 12 条、不喜欢 10 条、搜索关键词 10 条；三份都包含 `AI娘小剧场`、`vibe coding`、`Agent`、`DSH`、`大模型拟人`。
- 定位仍是「AI 娘」，不是三个人格：DS 偏干饭/摸鱼/海，GLM 偏黑猫/书茶/反内卷，Kimi 偏长笛/星夜/长内容；AI 要素是共同底色。
- `src/model-store.js` 新增 `presetInterestsVersion=1` 迁移：只给「喜欢/不喜欢/关键词」三项全空的内置模型补出厂值；用户填过任意一条就完全不动。
- 实测：重启后 `models.json` 写入 `presetInterestsVersion:1`，三个模型各 12/10/10 条；模型中心高级设置直接显示，GLM 显示「摸鱼学、黑猫与铃铛、…、AI娘小剧场、vibe coding 翻车、DSH 工作台观察」。
- 测试：presets 1 项、store 迁移 1 项；`npm test` **640/0**。

## 2026-12-01 · 推送前最后一轮 bug 修复

- **桥重启残留**：只读桥启动时会把上一进程的 `mode:'team'`、`disabled`、`activeUntil` 一起读回来，导致重启后按钮仍置灰、输出仍按团队收窄。启动时统一重置为 `normal / disabled:false / activeUntil:0`。
- **签名没进串行队列**：`http.request()` 先 `await wbiKeys()` 再入队，并发签名请求会并行拉 `nav`，破坏串行约定。改为整段签名+发送都在同一个 `enqueue` 任务里；对外 `http.nav()` 也入队，内部 `wbiKeys()` 走 `navRaw()` 避免自锁。
- **“先问我”卡片发送被自动开关拦住**：用户点“发”属于手动操作，但请求没带 `manual:true`，关掉自动评论/动态后会被 `auto-off` 拒绝。卡片发送现在显式带 `manual:true`。
- **评论去重对 BV 不生效**：自动分享只传 `bv`，去重检查却用空 `oid` 比较，等于没去重。改为先解析出 `oid` 再查重。
- 补回归测试：桥重启重置、并发签名不并行 nav、BV 去重、手动发送绕过自动开关；`npm test` **644/0**。
- 实机验证：手动把桥状态写成 `team + disabled` 后重启，状态恢复 `normal/disabled:false`，`/health` 200；登录凭据保留，测试设置已还原。


## 2026-12-01 · 视频文本材料包：弹幕热区 / 简介 / 分P

- 推送前最后过一遍 B 站功能，先修掉 4 个真 bug：桥启动会把上一进程的 `team/disabled` 状态带回来；HTTP 签名在串行队列外并发拉 `nav`；`ask` 模式确认卡点「发」没带 `manual`；评论去重先查空 oid 导致 BV 自动分享绕过去重。
- 补上插件 `debrief` 同级的文本材料：
  - `src/bili/client/video.js` 新增 `comment.bilibili.com` 弹幕 XML 解析（最多 400 条）与 `danmaku()`；`view()` 带分P、时长、800 字简介；`detail()` 尽力拉弹幕。
  - `src/bili/digest.js` 新增 `danmakuHot()`：按 30 秒分桶，取弹幕最多的 3 个时间点，每点 4 条样本；`buildDigest()` 增加时长、分P、弹幕热区，并明确「弹幕只是观众反应，不是视频内容」。
  - `src/bili/service.js` 的桥 `view` 返回热区；`compactVideo` 剥离原始弹幕/字幕/评论数组，避免桥 JSON 膨胀；观看事件记 `danmakuCount`。
- 测试：弹幕 XML 解析、text 响应、分桶热区；全量 **646/0**。真实桥 `view BV1WU426gEqU` 取到 400 条弹幕、2 条字幕、15 条热评。
- 抽帧没有做：本机没有 ffmpeg，`ai.complete` 也没有接图片输入；按约定保留为可选增强，不影响当前文本层的“看过”深度。

- 补两个质量点：弹幕 XML 往往按时间排序，原来只取前 400 条会让「热区」全挤在片头；现在最多扫描 2 万条，再按全片均匀抽 400 条。面板「最近在看」也补上「N 字幕 · N 评论 · N 弹幕」。`npm test` **647/0**。


## 2026-12-01 · 抽帧：用 B 站分镜雪碧图，不依赖 ffmpeg

- `src/bili/client/video.js` 新增 `frames()`：调 `x/player/videoshot` 拿分镜雪碧图（每张 10×10 小格，480×270/格），最多取片头/中间/片尾 3 张；`http` 新增 `bytes:true` 与 `bimp.hdslb.com` 白名单。
- 主进程 `bili:frames` 用 `nativeImage` 把每张雪碧图裁 2 格，共 6 帧、JPEG 72，作为 `data:image/jpeg` 给渲染层；帧结果缓存 10 分钟，避免同一 BV 反复下载 3MB。
- `biliReflect` 先尝试带图请求；GLM 明确 400（只收 text）、Kimi 收图但空回复、DS 能读图。遇到 400/422 或空回复，按模型记 `biliVisionOff` 并退回纯文本，不会因为抽帧把整次反应弄丢。
- 实测：`BV1WU426gEqU` 取到 6 帧，单帧 4–40KB；GLM 退回后仍能根据字幕回「……黄豆当咖啡豆。难怪光头强头发少。」；DS 直接读图认出「第12集 / 咖啡的故事 / 本集编剧：万秦」。
- 抽帧是低清分镜，不是原始画质；只作辅助，不承诺看清字幕细节。`npm test` **649/0**。
