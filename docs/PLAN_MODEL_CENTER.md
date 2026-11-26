# PLAN — 模型中心（多模型 / 多供应商 / 分模型人格）

> 制定：2026-11-17
> 依据：用户当日决定（见 §2），在 `PLAN_MULTI_CHARACTER.md` 的基础上把隔离单位
> 从「固定三角色」升级为「用户可任意添加的模型条目」。
> 关系：**不取代** B/C 阶段的技术结论（隔离、主进程密钥、流式转发），
> 而是把「角色 = 模型」的 1:1 约束放宽为「模型条目 = 一套人格/情感/记忆」。

---

## 0. 一句话

把设置页的「API Key」卡片换成一个「模型」按钮；点进去是一个独立窗口，
在里面添加模型（供应商、模型名、Key、最大输出 token、三档立绘）、切换模型、
按模型导入导出人格。每个模型的人格、情感、记忆、统计完全独立，但共用同一套底层逻辑。

---

## 1. 与现有计划的关系

| 现有计划 | 本方案怎么处理 |
|---|---|
| `PLAN_MULTI_CHARACTER` B 阶段 `char:<id>:` 隔离 | 命名空间从 `char:` 改为 `model:`；`default` 仍映射 DS，迁移口径不变 |
| B 阶段「角色 = 模型严格 1:1」（§8 第 8 条） | **作废**。模型条目是用户添加的，形象与人格模板是添加时选的属性 |
| C 阶段「Key 不进渲染进程、主进程流式转发」 | 保留并**提前**做，因为多模型必须按条目取 Key |
| G 阶段角色包（`.petchar`） | 本期只做「人格存档 JSON」，不含立绘与 Key；完整角色包仍留 G |
| D 阶段三角色台词 | 不变。DS / Kimi / GLM 仍是内置人格模板 |
| E 阶段工作台动画 | 不变。工作台按模型的形象映射沿用现有 `solo/team` 契约 |

---

## 2. 已定口径（2026-11-17 用户确认）

| # | 问题 | 结论 |
|---|---|---|
| 1 | 轻量/标准/极致三档的定位 | **拆开**：三档只决定立绘；模型名、最大输出 token、温度在模型条目里单独设 |
| 2 | 模型中心放哪 | **独立窗口**；设置页只留一个「模型」按钮 |
| 3 | 新模型的人格/情感/记忆初始值 | **选人格模板（DS/Kimi/GLM/空白），记忆空白** |
| 4 | 自定义立绘必填项 | 轻量 1 张；标准/极致必填「待机」；其余状态可选，缺则回落同档待机 |
| 5 | 余额查询 | 内置三家走各自接口；**自定义供应商可填余额接口地址** |
| 6 | 工作台导入模型人格 | **快照导入**，之后两边独立 |

补充口径（本方案默认，用户可随时改）：

- **预设模型识别靠手动选，不靠模型名猜**。添加模型时选「形象模板：DS / Kimi / GLM / 自定义」。
  选了自定义但没上传立绘 → 立绘回落到 DS；选 DS/Kimi/GLM → 用内置三档立绘。
- **思考深度控件保留，但只切立绘与画框**；回答风格（简短/周全/严谨的提示词）仍跟档位，温度与推理开关跟模型条目。
- **钱包页显示当前模型余额**；模型中心每个条目另有「查余额」。
- **删除模型**先禁用，二期再做；本期只允许「切换」与「编辑」，避免误删记忆。

---

## 3. 数据模型

### 3.1 模型条目 `userData/models.json`

```json
{
  "version": 1,
  "activeId": "ds",
  "models": [
    {
      "id": "ds",
      "name": "DeepSeek",
      "provider": "deepseek",
      "providerLabel": "DeepSeek",
      "model": "deepseek-chat",
      "maxTokens": 1600,
      "temperature": 0.35,
      "reasoning": false,
      "baseUrl": "https://api.deepseek.com",
      "balanceUrl": "https://api.deepseek.com/user/balance",
      "balanceFormat": "deepseek",
      "artTemplate": "ds",
      "art": { "low": "", "high": { "pot": "", "idle": "" }, "max": { "pot": "", "idle": "" } },
      "persona": "",
      "offline": [],
      "createdAt": 1763380000000,
      "updatedAt": 1763380000000
    }
  ]
}
```

- `id`：稳定标识，创建后不改；用于命名空间与 secret 键。
- `provider`：`deepseek | moonshot | zhipu | custom`，只用于选默认 baseUrl / 余额格式。
- `artTemplate`：`ds | kimi | glm | custom`。`custom` 且 `art` 为空 → 回落 DS。
- `art`：存 `userData/models/<id>/art/` 下的文件名，不存绝对路径；
  空字符串表示缺失，按 §4 回落。
- `persona`：这个模型自己的 system prompt（≤8000 字）。空字符串 = 沿用桌宠现有
  `SYSTEM_PROMPT`（DS），所以 DS 条目留空。
- `offline`：没配 Key 时的离线台词（≤24 句、每句 ≤160 字）。为空 = 走原有台词库。
- **不含 Key**。Key 走 `secret-store`，键名 `model:<id>`。

### 3.1.1 内置预置条目（2026-11-17 起）

`src/model-presets.js` 提供三条预置：`ds` / `kimi` / `glm`。

- 首次启动直接落三条，`activeId` 仍是 `ds`；
- 老用户的 `models.json` 只有 `ds` 时，**只补缺失的** `kimi` / `glm`，
  不覆盖已有的名称、token、温度；
- 文件里写 `presetsSeeded: 1` 做一次性标记：用户之后删掉的条目不会自己长回来；
- Kimi / GLM 的 `artTemplate` 分别是 `kimi` / `glm`，用
  `src/assets/models/{kimi,glm}/{low,high,max}-pot.png`，**不需要上传立绘**；
- 三条内置人格**都不写进 `persona`**：DS 沿用渲染层的 `SYSTEM_PROMPT`，
  Kimi / GLM 存在 `model-presets.js` 的 `PRESET_PERSONA`；
  条目里的 `persona` 只放用户自己写的那份，留空即用内置（见 D66）。
  文案来源是 `~/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md` §5.2.1 / §5.2.2；
- Kimi / GLM 的 `offline` 是**分桶对象**（11 个桶 + `eggs` 关键词彩蛋），
  各 39 句；在线 / 离线都会用彩蛋，离线还会按时间 / 情绪 / 意图挑桶。
  数组形式仍兼容（旧条目或手填），只做随机去重。
- 动作立绘：Kimi / GLM 的标准与极致各有 待机 / 难过 / 睡觉 / 专注 / 欢呼 五张；
  2026-11-19 补了走神：GLM 两档 + Kimi 标准档（`high-idle` / `max-idle`），
  Kimi 极致档用三视图重画的用户成图（无棱镜、无彩虹）；慌张仍未画。轻量只有一张待机。

### 3.2 密钥

- 复用 `userData/secret.bin` + `safeStorage`，从「单 blob」升级为「多条目」；
- 旧单 blob 迁移为 `model:ds`，原键 `deepseek_api_key` 的明文迁移后删除；
- 渲染层只能通过 `pet-secret:get/set/clear/has(name)` 访问，且**只在主进程发请求时用**，
  渲染层不再拿 Key 明文。

### 3.3 运行时数据命名空间

```
model:<id>:chat_history
model:<id>:favor
model:<id>:pet_mood
model:<id>:pet_last_seen
model:<id>:pet_episodes
model:<id>:pet_profile
model:<id>:pet_todos
model:<id>:pet_offline_used
model:<id>:pet_offline_turns
model:<id>:pet_daily / pet_daily_prev
model:<id>:pet_game_streak
model:<id>:pet_letter_seen
```

不进命名空间的（机器现场，全模型共用）：

- `pet_pos`、`pet_onboarded`、`pet_letter_seen` 的「已看过」判定按模型走，
  但 `pet_onboarded` 是引导标记，保持全局；
- `pet_speech`、`pet_clip_roast`、`pet_power_aware`、`pet_weather_location`、`pet_thinking_depth`；
- `pet_bubble_expanded`。

迁移：旧键 → `model:ds:<key>`；`models.json` 不存在则写入内置 DS 条目；
`state.json.bak` 只留一份；迁移幂等。

---

## 4. 立绘矩阵与回落

三档 = 轻量 / 标准 / 极致，只决定显示哪套图与画框尺寸。

| 档位 | 必填 | 可选状态 |
|---|---|---|
| 轻量 | 待机（1 张） | 无（保持单图，与现状一致） |
| 标准 | 待机 | 走神 idle / 难过 sad / 睡觉 sleep / 专注 code / 慌张 panic / 欢呼 cheer |
| 极致 | 待机 | 同上 |

- 「待机」对应现有 `pot`（常态）。
- 标准/极致缺某状态 → 用**同档待机**替代；不要再跨档回落。
- 若整个 `artTemplate = custom` 但立绘为空 → 用 DS 的对应档与状态。
- 上传要求：PNG / WebP，透明背景，单张 ≤ 5MB；标准档建议 384×384，
  极致档保持与 `pet-max*.png` 相同的脸宽比例（上传页给示意框，不做强制裁剪）。

---

## 5. UI

### 5.1 设置页

- 删除「API Key」卡片，替换为一张「模型」卡片：
  - 当前模型名 + 形象缩略图；
  - 主按钮「管理模型」→ 打开独立窗口；
  - 次按钮「切换」→ 展开当前可用模型列表（只切，不编辑）。
- 「换台机器」卡片从设置页移入模型中心（按当前模型导入/导出）。

### 5.2 模型中心窗口

- 顶部：当前模型、切换下拉；
- 左栏：模型列表（内置三家 + 自定义）；
- 右栏两个区：
  1. **切换模型**：列出条目、当前项高亮、点一下即切换；人格导入/导出按钮放在这里；
  2. **加入新模型**：名称、供应商、模型名、Base URL、Key、最大输出 token、
     温度（可选）、**人格文本（可选，留空沿用桌宠现有 SYSTEM_PROMPT）**、
     余额接口地址（可选）、形象模板、三档立绘上传。
- 保存前校验：必填项、必填立绘、Key 非空；不通过不允许保存。

### 5.3 工作台

- 人格面板增加「从模型导入」：列出桌宠侧模型条目；
- 选中后把该模型当前人格文本**快照**写入工作区托管块；
- 导入后不建立同步关系；面板显示「来源：模型名 · 导入时间」。

---

## 6. 请求层

- 所有聊天请求改走主进程 `ai:complete`（**非流式**，与现状一致），渲染层只发
  `{ requestId, modelId, body }`；
- 主进程按 `modelId` 取条目与 Key，拼 `baseUrl + /chat/completions`；
- 停止 / 切模型用 `ai:abort` 取消当前请求；
- **流式转发不在本期做**：现有桌宠本来就是 `stream:false` + `res.json()`，
  同时改「Key 归属」和「流式解析」会让回归面翻倍；流式作为 C 阶段独立项。
- 错误映射：401/403 钥匙无效、429 频率限制并读 `Retry-After`、5xx 重试 1 次、
  网络错误写明供应商名、超时保留已收内容；
- `maxTokens` 取模型条目，不再取档位；档位不再改 `model`；
- `reasoning` 为真的条目才请求并展示 `reasoning_content`；
- CSP 收紧到 `connect-src 'self' file:`，主进程请求不受 CSP 限制。

---

## 7. 余额

- `balanceFormat`：
  - `deepseek`：`balance_infos[0].total_balance`；
  - `moonshot`：`data.available_balance`；
  - `zhipu`：解析 `data.balance` / `data.available`，取不到显示原始摘要；
  - `custom`：用户填 `balanceUrl`，按 `deepseek → moonshot → 通用字段` 顺序尝试解析；
- 未填 `balanceUrl` 的自定义供应商：钱包页显示「该供应商未提供余额接口」，
  不报错、不弹窗；
- 钱包页只查**当前模型**；模型中心每个条目可单独「查余额」。

---

## 8. 人格导入 / 导出

- 只针对**当前模型**：导出文件带 `{ kind, version, modelId, modelName, exportedAt, data }`；
- `data` 只含该模型命名空间下的：聊天记录、好感、情绪、情节、画像、待办、离线计数、每日小结；
- **不含** Key、立绘、窗口位置、引导标记；
- 导入只写当前模型的命名空间，`replaceAll(data, false)`，不覆盖其他模型；
- 文件格式沿用 `prompt-pet-persona` v1，新增可选 `modelId` 字段；旧文件导入到当前模型。

### 8.1 内置人格文案（Kimi / GLM）

- 来源：`~/Desktop/素材/Prompt-Pet-多模型多角色-实现提示词.md`
  §5.2.1（Kimi「嘉豪 B 版」）、§5.2.2（GLM「C 混合版」）、§5.2.3（关系分寸）；
- Kimi：安静、书卷气、偶尔「嘉豪」式装酷且自己先破功；工作时收起玩梗；
- GLM：黑猫女仆（**不是狐娘**），平时懒散爱摸鱼，截止前自己切回正经；
- 两人关系写成「关系很好的搭档」，不确认恋爱关系，不写告白/吃醋/占有欲；
- 文案存在 `src/model-presets.js` 的 `PRESET_PERSONA`，与代码同版本，**不落盘**；
  模型中心的人格框对预置条目是空的，留空就用内置那份；
  用户填了才会写进自己那份 `models.json`，并把内置整份覆盖掉。

---

## 9. 验收

- [ ] 添加两个自定义模型，各配 Key，分别聊天，历史/好感/情绪互不串台；
- [ ] 切回旧模型，聊天记录与立绘原样恢复；重启后 `activeId` 不变；
- [ ] 自定义模型上传「轻量 + 标准-待机 + 极致-待机」后保存成功；
- [ ] 缺「标准-睡觉」时显示标准-待机，不缺图、不黑屏；
- [ ] 自定义模型不传立绘 → 显示 DS 对应档；
- [ ] 只提供轻量 + 标准-待机、缺极致-待机 → 保存被拒并指出缺哪张；
- [ ] 切到预置 Kimi / GLM：立绘、人格、离线台词一起换，DS 的聊天记录不跟着走；
- [ ] 预置条目列表里显示「未配 Key」，填 Key 后能正常聊天；
- [ ] 余额：DS/Kimi/GLM 各查一次；自定义填网址能查；不填显示不支持；
- [ ] 导出当前模型人格 → 切到另一个模型导入 → 只有当前模型变化；
- [ ] 工作台「从模型导入」写入托管块，重开工作台仍在；
- [ ] `state.json`、`models.json`、导出包里搜不到 Key 片段；
- [ ] `npm test` 全绿，`npm start` 无 console error。

---

## 10. 明确不做（本期）

| 不做 | 理由 |
|---|---|
| 删除模型 / 模型排序 | 先保证不误删记忆；二期再加「停用」 |
| 每个模型独立的工作台绑定 | 工作台仍按工作区绑定，本期只加快照导入 |
| 模型级独立离线台词表 | 台词仍按人格模板走，D 阶段再拆 |
| 跨模型共享记忆 | 必须用户显式开启，不在本期 |
| 完整 `.petchar` 角色包 | 留 G 阶段；本期只导人格 JSON |
| 自动从模型名猜供应商 | 手动选更可靠，避免 `kimi-k2` 之类命名差异 |
