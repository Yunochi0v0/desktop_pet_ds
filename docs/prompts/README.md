# 提示词 / 招式素材库

从 GitHub 收下来的原创规则与流程，作为工作台「工作流块」「招式库」的素材。

**这不是运行时数据**：应用不会自动读这个目录，删了整个目录也不影响桌宠运行。
它的作用是把「将来要内置什么」先落成看得见、可对照上游更新的文件。

## 两个目录的分工

| 目录 | 体量 | 将来用在哪 |
|---|---|---|
| `nano-rules/` | 每条 30~45 行，1~3 KB | 可以**常驻**（塞进 AGENTS.md 也不会挤爆上下文），或做成「默认偏好」 |
| `agent-skills/` | 每条 250~400 行，9~21 KB | 只能**按需加载**：用户点名、或命中触发信号时才读正文 |

这个分法来自实际测量：`AGENTS.md` 每轮都在上下文里，塞 300 行的 skill 会挤掉真正的对话；
而 35 行的 nano 规则常驻是划算的。

## 已收录

### agent-skills —— [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills)

MIT（见 `licenses/agent-skills-MIT.txt`），抓取时约 11.5 万 star。作者是 Addy Osmani（Google Chrome 团队）。

| 文件 | 它解决什么 |
|---|---|
| `incremental-implementation.md` | 每次只做一小片，做完立刻验，避免一次写 800 行全废 |
| `planning-and-task-breakdown.md` | 把「我想做个记账 App」拆成能一件件做完的任务 |
| `spec-driven-development.md` | 动手前先把需求写成一句话规格，防止边做边改 |
| `debugging-and-error-recovery.md` | 报错时先停手：复现 → 保留证据 → 定位根因，而不是猜着改 |
| `code-review-and-quality.md` | 改完之后的自查清单 |
| `test-driven-development.md` | 先写一个会失败的检查，再让它通过 |
| `git-workflow-and-versioning.md` | 原子提交、提交信息怎么写、什么时候该提交 |
| `context-engineering.md` | 给 AI 什么信息、不给什么，避免把整个仓库倒进去 |
| `opencode-setup.md` | 上游自己的安装说明（见下面「关键发现」） |

### nano-rules —— [ciembor/agent-rules-books](https://github.com/ciembor/agent-rules-books)

MIT（见 `licenses/agent-rules-books-MIT.txt`），约 3.2k star。把经典工程书压成 30 行的可执行规则，
原文格式是 `When to use / Primary bias / Decision rules / Trigger rules / Final checklist`。

| 文件 | 来源书 |
|---|---|
| `clean-code.md` | Clean Code（Robert C. Martin） |
| `refactoring.md` | Refactoring（Martin Fowler） |
| `a-philosophy-of-software-design.md` | A Philosophy of Software Design（John Ousterhout） |
| `the-pragmatic-programmer.md` | The Pragmatic Programmer |
| `code-complete.md` | Code Complete |
| `working-effectively-with-legacy-code.md` | Working Effectively with Legacy Code |

这份列表里 `clean-code.md` 只有 1.2 KB，是全部素材中「单位体积价值」最高的一份。

## 关键发现：`.opencode/skills/` 可以直接用

`agent-skills/opencode-setup.md` 写明这批 skill 的标准落点是：

```
<项目>/.opencode/skills/<skill-name>/SKILL.md
```

和 DeepWorks / DSH 用的是同一套目录结构（本工作区就有 `.opencode/skills/`）。
也就是说将来不必自己发明格式：

- 把 skill 目录放进项目的 `.opencode/skills/`；
- `AGENTS.md` 里只留一句「遇到复杂需求先加载 XX」；
- 细节由 agent 按需读取，不占常驻上下文。

这比把整段规则塞进 AGENTS.md 更省，也更接近上游维护方式。

⚠️ 上游在 `opencode-setup.md` 第 3 行特别注明：**该仓库根目录的 `AGENTS.md` 是仓库自用的，
不要复制到别的项目**。所以只取了 `skills/`，没取它的 AGENTS.md。

## 看过但没收录

| 仓库 | 为什么没收 |
|---|---|
| [wshobson/agents](https://github.com/wshobson/agents)（MIT，4.2 万） | 185 个 skill 里 `developer-essentials` 那 4 个（code-review / debugging / e2e / git）与已收录高度重叠，三份调试流程同时生效会互相打架。需要时再单独取。 |
| [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills)（23 万） | 内容有价值（Karpathy 总结的 LLM 写代码陷阱），但**仓库没有 LICENSE**，不能直接复制，只能参考思路自己重写。 |
| [PatrickJS/awesome-cursorrules](https://github.com/PatrickJS/awesome-cursorrules)（CC0，4.1 万） | 以框架语法约定为主（Next.js / Vue / Python 等），属于「项目技术栈偏好」，不是工作流。 |
| [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) | 靠压缩语言省 token，是表达风格，和流程无关。 |
| [steipete/agent-rules](https://github.com/steipete/agent-rules)（MIT） | 仓库已 archived，内容偏 macOS 开发。 |

## 接入前必须注意

1. **全部是英文原文**，保留原样以便和上游对照。接入产品时要改写或翻译成中文短句 ——
   直接把这 250 行英文塞给中文用户，等于让用户读文档。
2. **这些规则假设「有测试、有 PR、有 CI」**。入门者的项目往往三样都没有，直接照搬会出现
   「要求用户做不存在的事」，然后 agent 卡在那里。接入时要降级：
   - 「跑测试套件」→「跑一次能启动的最小验证」
   - 「开 PR」→「提交一次 commit」
   - 「加 feature flag」→ 直接删掉，入门项目用不上
3. **抓取时间 2026-11-10**，上游更新不会自动同步。要更新就重新拉，不要手工改这些文件，
   否则下次对比 diff 全是噪音。
4. 数量上宁可少：`nano-rules` 6 条 + `agent-skills` 8 条已经覆盖入门者绝大多数翻车场景。
   再加就进入「规则互相矛盾」的区间。
