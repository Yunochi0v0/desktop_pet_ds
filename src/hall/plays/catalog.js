/**
 * 招式库目录。
 *
 * 这里只放「列表要显示的东西」：标题、一句话摘要、触发词、所属阶段。
 * 正文在 plays/<id>.md，点开才读 —— 10 条正文加起来 500 多行，全塞进页面没必要。
 *
 * stage 决定分组顺序，和 docs/prompts 里的目录一一对应：
 *   define 想清楚 / build 动手 / debug 卡住 / review 检查 / ship 留痕
 */
window.HALL_PLAYS = [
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
    id: 'plan',
    stage: 'define',
    title: '拆成小任务',
    summary: '把大需求切成能一件件做完的事',
    triggers: ['太大了', '从哪开始', '先做哪', '拆', '任务'],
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
    id: 'debug',
    stage: 'debug',
    title: '报错时先停手',
    summary: '留证据 → 找根因 → 只修一处',
    triggers: ['报错', '错误', 'bug', '不工作', '白屏', '崩', '异常', 'failed'],
  },
  {
    id: 'review',
    stage: 'review',
    title: '改完自己先看一遍',
    summary: '按清单自查，重点在边界和错误路径',
    triggers: ['改完了', '看看', '评审', '提交前', '检查'],
  },
  {
    id: 'tdd',
    stage: 'review',
    title: '先写会失败的检查',
    summary: '把「对不对」变成一条命令',
    triggers: ['测试', '别改坏', '回归', 'test', '保证'],
  },
  {
    id: 'git',
    stage: 'ship',
    title: '什么时候提交',
    summary: '原子提交 + 说清为什么，才回滚得回来',
    triggers: ['提交', 'commit', '回滚', '退回去', '保存一下', '改崩了'],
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
