/**
 * 招式库目录。
 *
 * 这里只放「列表要显示的东西」：标题、一句话摘要、触发词、所属阶段。
 * 正文在 plays/<id>.md，点开才读 —— 全塞进页面没必要，也会拖慢打开。
 *
 * stage 决定分组顺序，和 docs/prompts 里的目录一一对应：
 *   define 想清楚 / build 动手 / debug 卡住 / review 检查 / ship 留痕
 *
 * 共 24 条，每个阶段 4~5 条。上限 30：再多就得加一层分类，用户会找不着。
 * 前 10 条来自 docs/prompts 的上游素材，其余 14 条按同一套方法自己写。
 */
window.HALL_PLAYS = [
  // ---- 想清楚 ----------------------------------------------------------------
  {
    id: 'idea-refine',
    stage: 'define',
    title: '磨想法',
    summary: '把含糊的点子问成能动手的东西',
    triggers: ['我想做', '想做', '点子', '想法', '没想好', '有个主意'],
  },
  {
    id: 'interview-me',
    stage: 'define',
    title: '反问你',
    summary: '一次一个问题，把没说清的需求问出来',
    triggers: ['随便发挥', '你看着办', '帮我做个', '不确定', '都可以'],
  },
  {
    id: 'spec',
    stage: 'define',
    title: '写一句话规格',
    summary: '动手前把输入、输出和完成标准写死',
    triggers: ['需求', '规格', '要求', '验收', '做成什么样'],
  },
  {
    id: 'scope-cut',
    stage: 'define',
    title: '砍范围',
    summary: '先把需求砍到最小可用，再谈加功能',
    triggers: ['太大', '来不及', '时间不够', '先做核心', '砍掉'],
  },
  {
    id: 'plan',
    stage: 'define',
    title: '拆成小任务',
    summary: '把大需求切成能一件件做完的事',
    triggers: ['从哪开始', '先做哪', '拆', '任务', '一步一步'],
  },

  // ---- 动手 ------------------------------------------------------------------
  {
    id: 'skeleton',
    stage: 'build',
    title: '先搭能跑的空壳',
    summary: '接口和流程先通，再往里面填真的',
    triggers: ['从零', '新项目', '还没开始', '搭个', '初始化'],
  },
  {
    id: 'incremental',
    stage: 'build',
    title: '一次只改一小片',
    summary: '改完立刻能跑，出错范围可控',
    triggers: ['开始写', '实现', '继续改', '加功能', '还没跑起来'],
  },
  {
    id: 'context',
    stage: 'build',
    title: '该给 AI 看什么',
    summary: '只喂相关文件，比整个仓库倒进去准',
    triggers: ['项目太大', '整个仓库', '改错文件', '上下文', '看不懂代码'],
  },
  {
    id: 'copy-adapt',
    stage: 'build',
    title: '找现成的改',
    summary: '别从零写，先找到最近的能跑的例子',
    triggers: ['有没有现成', '示例', '参考', '抄一个', '轮子'],
  },
  {
    id: 'deps',
    stage: 'build',
    title: '加依赖前先算账',
    summary: '一行 import 背后是几十兆和一份维护合同',
    triggers: ['装个包', '依赖', 'npm install', '引入库', '插件'],
  },

  // ---- 卡住 ------------------------------------------------------------------
  {
    id: 'debug',
    stage: 'debug',
    title: '报错时先停手',
    summary: '留证据 → 找根因 → 只修一处',
    triggers: ['报错', '错误', 'bug', '不工作', '白屏', '崩', '异常', 'failed'],
  },
  {
    id: 'repro',
    stage: 'debug',
    title: '先稳定复现',
    summary: '复现不出来，就还没开始修',
    triggers: ['复现', '偶尔', '有时候', '时好时坏', '不稳定'],
  },
  {
    id: 'observe',
    stage: 'debug',
    title: '先让它说话',
    summary: '加日志和打印，别靠猜',
    triggers: ['没头绪', '不知道哪错', '看不到', '黑盒', '只能猜'],
  },
  {
    id: 'bisect',
    stage: 'debug',
    title: '二分缩小范围',
    summary: '一半一半地排除，别从头读一遍',
    triggers: ['从哪开始查', '太多可能', '二分', '哪次改的', '什么时候开始的'],
  },
  {
    id: 'rubber-duck',
    stage: 'debug',
    title: '讲一遍',
    summary: '把问题完整说一遍，常常自己就答了',
    triggers: ['想不通', '卡住', '说不清', '理一理', '讲给你听'],
  },

  // ---- 检查 ------------------------------------------------------------------
  {
    id: 'review',
    stage: 'review',
    title: '改完自己先看一遍',
    summary: '按清单自查，重点在边界和错误路径',
    triggers: ['改完了', '看看', '评审', '提交前', '检查'],
  },
  {
    id: 'diff-read',
    stage: 'review',
    title: '只看这次改动',
    summary: '读 diff 不读整个文件，快也准',
    triggers: ['diff', '改了啥', '变动', '看改动', '自查'],
  },
  {
    id: 'edge-cases',
    stage: 'review',
    title: '边界清单',
    summary: '空、零、超长、怪输入、失败各问一遍',
    triggers: ['边界', '空值', '极端', '异常情况', '万一'],
  },
  {
    id: 'tdd',
    stage: 'review',
    title: '先写会失败的检查',
    summary: '把「对不对」变成一条命令',
    triggers: ['测试', '别改坏', '回归', 'test', '保证'],
  },
  {
    id: 'simplify',
    stage: 'review',
    title: '回头删一遍',
    summary: '能删的都删，留下的才看得清',
    triggers: ['太复杂', '精简', '简化', '代码很长', '读不懂'],
  },

  // ---- 留痕 ------------------------------------------------------------------
  {
    id: 'git',
    stage: 'ship',
    title: '什么时候提交',
    summary: '原子提交 + 说清为什么，才回滚得回来',
    triggers: ['提交', 'commit', '回滚', '退回去', '保存一下', '改崩了'],
  },
  {
    id: 'commit-msg',
    stage: 'ship',
    title: '提交说明写为什么',
    summary: '代码说是啥，说明说为什么。此刻只有你知道',
    triggers: ['提交说明', 'commit message', 'message 写什么', '怎么写说明'],
  },
  {
    id: 'rollback',
    stage: 'ship',
    title: '怎么退回去',
    summary: '先分清退文件、退提交、退历史，再动手',
    triggers: ['撤销', '恢复', '搞砸了', '退版本', 'reset'],
  },
  {
    id: 'checklist',
    stage: 'ship',
    title: '交付前五分钟',
    summary: '从零跑一次、看空状态、断网试一次',
    triggers: ['交付', '上线', '发版', '交作业', '完成了'],
  },
];

/** 阶段顺序和中文名，抽屉按这个顺序分组 */
window.HALL_PLAY_STAGES = [
  { id: 'define', label: '想清楚', hint: '只有想法，还没开始写' },
  { id: 'build', label: '动手', hint: '开始改，一小步一小步来' },
  { id: 'debug', label: '卡住', hint: '报错、跑不起来' },
  { id: 'review', label: '检查', hint: '改完了，看看行不行' },
  { id: 'ship', label: '留痕', hint: '该提交、该回滚' },
];
