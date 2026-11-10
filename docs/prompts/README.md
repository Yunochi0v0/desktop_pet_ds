# 提示词素材

从 GitHub 收下来的规则和流程，将来做工作台「招式库」用。
应用不读这里，删了也不影响桌宠运行。

## 怎么分的

按「你现在卡在哪」分五步，一步一个文件夹：

| 文件夹 | 什么时候用 | 现有 |
|---|---|---|
| `plays/define/` | 只有想法，还没开始写 | 4 条 |
| `plays/build/` | 开始动手，一小步一小步改 | 2 条 |
| `plays/debug/` | 报错了、跑不起来 | 1 条 |
| `plays/review/` | 改完了，看看写得行不行 | 2 条 |
| `plays/ship/` | 该提交、该回滚、该交付 | 1 条 |
| `rules/` | 不算招式，是写代码时的基本要求 | 6 条 |

## rules/：可以常驻的基本规则

只有 1~2 KB，塞进 `AGENTS.md` 也不心疼。带 ✅ 的 3 条建议默认常驻，其余按需：

| 文件 | 讲什么 |
|---|---|
| ✅ `clean-code.md` | 命名说清意图，函数只做一件事 |
| ✅ `refactoring.md` | 有测试保护才重构，一次只改一种东西 |
| ✅ `working-effectively-with-legacy-code.md` | 改旧代码前先能观测它 |
| `a-philosophy-of-software-design.md` | 模块怎么切、接口怎么收 |
| `the-pragmatic-programmer.md` | 够用就好、别重复、早点给人看 |
| `code-complete.md` | 边界条件和防御式编程清单 |

## plays/：要的时候才加载的流程

每条 9~21 KB，太长，不能常驻。用户点名或命中情况时才读：

| 文件 | 干什么 | 什么时候用 |
|---|---|---|
| `define/idea-refine.md` | 把模糊想法磨成能说清的东西 | 「我想做个…但没想好」 |
| `define/interview-me.md` | 反过来问你几个问题，把需求问清楚 | 「你随便发挥」 |
| `define/spec-driven-development.md` | 先写一句话规格再动手 | 需求还模糊就想开写 |
| `define/planning-and-task-breakdown.md` | 把大需求拆成能一件件做完的事 | 「这个太大了」 |
| `build/incremental-implementation.md` | 一次只改一小片，改完立刻能跑 | 真开始改文件 |
| `build/context-engineering.md` | 该把哪些文件给 AI 看 | 项目大、它老改错文件 |
| `debug/debugging-and-error-recovery.md` | 停手 → 留证据 → 找根因 | 贴了报错、改完还不对 |
| `review/code-review-and-quality.md` | 改完按清单自查 | 「能提交了吗」 |
| `review/test-driven-development.md` | 先写一个会失败的检查 | 这段以后还要改 |
| `ship/git-workflow-and-versioning.md` | 什么时候提交、怎么退回去 | 「先存一下」「改崩了」 |

## 数量

- 招式库已到 **24 条**，落在 `src/hall/plays/`，每个阶段 4~5 条。
- 每条正文的第一个代码块就是**可粘贴的提示词模版**，详情页的「复制提示词」只复制它；
  其余文字是解释，不参与复制。
- 其中前 10 条对应这里的 `plays/` 原文；另外 14 条是按同一套方法自己写的中文
  （上游没有对应篇目），所以 `docs/prompts/` 里只有 10 篇英文原文。
- 上界 **30 条**。再往上就得多加一层分类，用户会找不着。
- 分好类以后，用户每次只面对「这一个阶段里的 4~5 个」，不是 24 个一起摆出来。

## 用之前要知道

1. **都是英文原文**，保留原样方便和上游对照，接入时要改写成中文短句。
2. 这些规则默认你有测试、有 PR、有 CI。新手项目通常没有，接入时要降级：
   「跑测试套件」→「跑一次能启动的最小验证」，「开 PR」→「提交一次 commit」。
3. 来源和许可：

| 来源 | 许可 | 收了什么 |
|---|---|---|
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | MIT | 8 条流程 |
| [ciembor/agent-rules-books](https://github.com/ciembor/agent-rules-books) | MIT | 6 条短规则 |

许可原文在 `licenses/`。抓取时间 2026-11-10，上游更新不会自动同步。

另外 `reference/opencode-setup.md` 说明这些 skill 的标准位置是 `.opencode/skills/`，
和 DeepWorks 用的同一套结构，将来可以直接放进去，不用自创格式。
