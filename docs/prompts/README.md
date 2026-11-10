# 招式库素材（分类版）

从 GitHub 收下来的规则与流程，作为工作台「工作流块 / 招式库」的素材。

**不是运行时数据**：应用不会自动读这里，删了也不影响桌宠运行。
保留原文是为了将来能和上游对比更新。

分类信息集中在 [`catalog.json`](catalog.json)（机器可读），图谱见下（人可读）。
**改分类只动 catalog，不要动原文**，否则下次 diff 上游全是噪音。

## 目录结构

```
docs/prompts/
├── catalog.json          分类清单：阶段 / 触发信号 / 是否常驻 / 上游地址 / 许可
├── rules/                短规则，1.2~2.5 KB —— 可以常驻，成本极低
├── plays/                完整流程，9~21 KB —— 只能按需加载
│   ├── define/           想清楚：要做什么
│   ├── build/            动手：怎么改
│   ├── debug/            卡住：为什么不对
│   ├── review/           检查：这样行不行
│   └── ship/             留痕：怎么记住这一版
├── reference/            上游自带的安装说明
└── licenses/             两份 MIT 原文
```

分类维度是**阶段**而不是来源，理由很简单：用户来点招式时，脑子里的问题是
「我卡在哪」，不是「这条出自哪本书」。按阶段分组，界面直接对上。

## 数量结论：招式 8 个，上限 10；常驻规则 3 条

### 为什么是 8

| 数量 | 实际表现 |
|---|---|
| 1~4 | 覆盖不了场景，遇到问题没招可用 |
| **5~10** | **最优区间**：按阶段能找到，又不至于挑花眼 |
| 11~15 | 开始互相重叠（怎么分 spec 和 plan？review 和 tdd？），需要解释区别，解释又占地方 |
| >15 | 变成菜单迷宫，单条命中率下降，用户干脆不用 |

四个具体依据：

1. **界面负荷**：面对超过 8 个并列选项，新手开始随机点；过 12 个基本不看。
2. **上下文成本**：清单要常驻 AGENTS.md。每条约「名称 15 字 + 触发 10 字」，
   20 条就是 500~600 字，占掉工作流块一半以上预算，模型还会机械照搬。
3. **区分成本**：库越大，边界越模糊。8 条时用户不用理解区别，10 条以上必须先读说明。
4. **维护成本**：每条都要翻译、改写、跟上游。使用频率却不随数量增长——
   一次会话平均只调 1~2 次，14 条的维护量换不来 14 条的使用率。

### 当前 8 条的分配

| 阶段 | 招式 |
|---|---|
| 想清楚（2） | 写一句话规格 · 拆成小任务 |
| 动手（2） | 一次只改一小片 · 该给 AI 看什么 |
| 卡住（1） | 报错时先停手 |
| 检查（2） | 改完自查 · 先写会失败的检查 |
| 留痕（1） | 什么时候提交、怎么回滚 |

前 3 个阶段各留 1~2 个，是刻意的不对称：**「卡住」只留一个**，因为新手在报错时
最需要的是唯一一条明确路径，给两个选项等于让他再选一次。
「留痕」也只有一个，因为提交这件事没有分支。

### 如果将来只能留 5 个

砍到骨架：**写规格 → 增量实现 → 调试 → 自查 → 提交**。
这五个串起来就是一条完整的入门流水线，砍掉的是「拆任务、上下文、TDD」这类
可以并入相邻招式的部分。

### 常驻规则只留 3 条

`rules/` 里有 6 份，但只有 3 份标记为 `primary`（命名与函数大小、什么时候该重构、
改旧代码先立测试）。原因：常驻 = 每轮都在上下文里，3 条已经把「写代码的基本品味」
说清楚了，再多人就开始跳过。

另外 3 份（模块怎么切、务实原则、写代码的自查项）标 `optional`，
用户主动问「怎么分文件」「要不要现在就做完美」时才加载。

**所以最终形态：用户看得见的招式 8 个，后台常驻规则 3 条，合计 11 个能力，
但界面上只需要摆 8 个按钮。**

## 收录清单

### rules/（常驻短规则，来自 [ciembor/agent-rules-books](https://github.com/ciembor/agent-rules-books)，MIT）

| 文件 | 常驻 | 价值 |
|---|---|---|
| `clean-code.md` | ✅ | 命名说清意图、函数只做一件事；1.2 KB，性价比最高 |
| `refactoring.md` | ✅ | 有测试保护才重构，一次只动一种变化 |
| `working-effectively-with-legacy-code.md` | ✅ | 先给旧代码加观测手段，再改 |
| `a-philosophy-of-software-design.md` | — | 深模块、少暴露 |
| `the-pragmatic-programmer.md` | — | 够用就好、别重复、早点给人看 |
| `code-complete.md` | — | 边界条件与防御式编程清单 |

### plays/（按需流程，来自 [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills)，MIT）

| 文件 | 阶段 | 触发信号 |
|---|---|---|
| `define/spec-driven-development.md` | 想清楚 | 「我想做个…」「需求还很模糊」 |
| `define/planning-and-task-breakdown.md` | 想清楚 | 「这个太大了」「从哪开始」 |
| `build/incremental-implementation.md` | 动手 | 「开始写」「还没跑起来」 |
| `build/context-engineering.md` | 动手 | 「项目太大」「它老改错文件」 |
| `debug/debugging-and-error-recovery.md` | 卡住 | 「贴了报错」「改完还是不对」 |
| `review/code-review-and-quality.md` | 检查 | 「改完了」「能提交吗」 |
| `review/test-driven-development.md` | 检查 | 「别改坏了」「加测试」 |
| `ship/git-workflow-and-versioning.md` | 留痕 | 「先存一下」「怎么退回去」 |

## 关键发现：`.opencode/skills/` 可直接用

[`reference/opencode-setup.md`](reference/opencode-setup.md) 写明上游的标准落点：

```
<项目>/.opencode/skills/<skill-name>/SKILL.md
```

和 DeepWorks / DSH 是同一套结构（本工作区就有 `.opencode/skills/`）。所以落地不必自创格式：
目录放进项目 → `AGENTS.md` 只写一句「复杂需求先加载 XX」→ 细节按需读。

⚠️ 上游注明：**它仓库根目录的 AGENTS.md 是自用配置，不要复制到别的项目**。所以只取了 `skills/`。

## 看过但没收录

| 仓库 | 原因 |
|---|---|
| [wshobson/agents](https://github.com/wshobson/agents)（MIT） | `developer-essentials` 的 4 个与已收录高度重叠，三份调试流程会打架 |
| [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) | **无 LICENSE**，只能参考思路，不能复制 |
| [PatrickJS/awesome-cursorrules](https://github.com/PatrickJS/awesome-cursorrules)（CC0） | 框架语法约定，属于技术栈偏好，不是工作流 |
| [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) | 压缩语言省 token，是表达风格 |
| [steipete/agent-rules](https://github.com/steipete/agent-rules)（MIT） | 已归档，偏 macOS 开发 |

## 接入前必须注意

1. **全是英文原文**。接入时要改写或翻译成中文短句，否则等于让用户读英文文档。
2. **这些规则假设「有测试、有 PR、有 CI」**。入门项目往往三样都没有，直接照搬会出现
   「要求用户做不存在的事」。降级方式：
   - 「跑测试套件」→「跑一次能启动的最小验证」
   - 「开 PR」→「提交一次 commit」
   - 「加 feature flag」→ 删掉
3. **抓取时间 2026-11-10**，上游更新不会自动同步。要更新就重拉，别手改。
