// =============================================================================
// Prompt Pet · Hall · 脚本钩子预设
//
// 目的只有一个：让不懂 shell 的人也能用上钩子，同时不破坏「默认不跑任何命令」。
//
// 这里的东西只是「候选清单」，不写进配置。
// 用户在界面上点一下，才会真的作为一条 hook 存进 config.hooks。
// 所以空配置 = 一条命令都不执行，这条边界没变。
//
// platforms 用来过滤：say / afplay / osascript 是 macOS 独有的，
// 在别的系统上列出来只会让用户点一下报 command not found。
// =============================================================================

'use strict';

const { validateCommand, EVENT_IDS, MAX_COMMAND } = require('./hooks');

const PRESETS = [
  {
    id: 'say-done',
    name: '答完说一声',
    desc: '用系统语音念一句话。跑长任务时可以切出去，不用一直盯着屏幕。',
    event: 'done',
    command: 'say "答完了"',
    platforms: ['darwin'],
  },
  {
    id: 'chime-done',
    name: '答完响一声',
    desc: '比语音低调，只放一声系统提示音，戴耳机时也不吵。',
    event: 'done',
    command: 'afplay /System/Library/Sounds/Glass.aiff',
    platforms: ['darwin'],
  },
  {
    id: 'log-submit',
    name: '记录提交时间',
    desc: '每次提问往日志里记一行时间和工作区。攒几天就能回看自己的节奏。',
    event: 'submit',
    command: "mkdir -p ~/.prompt-pet && printf '%s %s\\n' \"$(date '+%F %H:%M')\" \"$PET_WORKSPACE\" >> ~/.prompt-pet/hook-log.txt",
    platforms: ['darwin', 'linux'],
  },
  {
    id: 'notify-focus',
    name: '专注结束提醒',
    desc: '弹一条系统通知，提醒你站起来动一下，别再连着坐。',
    event: 'focus-end',
    command: 'osascript -e \'display notification "专注结束，起来动一下" with title "Desktop Pet"\'',
    platforms: ['darwin'],
  },
  {
    id: 'log-state',
    name: '记录场景切换',
    desc: '记下什么时候切到工作 / 吃饭 / 睡觉。时间花在哪了，事后有据可查。',
    event: 'state',
    command: "mkdir -p ~/.prompt-pet && printf '%s %s\\n' \"$(date '+%F %H:%M')\" \"$PET_STATE\" >> ~/.prompt-pet/state-log.txt",
    platforms: ['darwin', 'linux'],
  },
];

/** 当前平台可用的预设。命令或事件不合法的直接丢掉，不把坏数据送到界面。 */
function available(platform) {
  const os = String(platform || '');
  return PRESETS.filter((p) => {
    if (!p.platforms.includes(os)) return false;
    if (!EVENT_IDS.includes(p.event)) return false;
    const checked = validateCommand(p.command);
    return checked.ok && checked.command.length <= MAX_COMMAND;
  }).map((p) => ({
    id: p.id,
    name: p.name,
    desc: p.desc,
    event: p.event,
    command: p.command,
  }));
}

function find(id) {
  return PRESETS.find((p) => p.id === id) || null;
}

module.exports = { PRESETS, available, find };
