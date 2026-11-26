// =============================================================================
// Prompt Pet · 外部 DSH 实例检测
//
// 背景：DeepSeek Harness 的桌面端和工作台内嵌的 `dsh web` 用的是同一份
// `~/.dsh`（登录态、会话、workspace.json）。两边同时跑会互相踩：
// 工作台起不来、或者起来了把 DSH 的存储写乱，用户看到的就是
// 「DSH 开着时工作台不可用，工作台开着时 DSH 不可用」。
//
// 所以工作台在拉起服务之前先看一眼：本机是不是已经有一个不是我起的 DSH
// 在跑。如果是，就停在登录页让他先关掉，别硬抢。
//
// 为什么用进程扫描而不是锁文件：DSH 在 `~/.dsh` 下不写 pid/lock 文件，
// 没有可靠的文件信号可读；`dsh web --port 0` 又是随机端口，也没法靠端口判断。
// =============================================================================

'use strict';

const { execFileSync } = require('node:child_process');

// 一个命令行长得像不像 DSH：
//   macOS 桌面端：/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness
//   Windows 桌面端：C:\...\DeepSeek Harness.exe
//   DSH 自己的服务进程：.../dsh-desktop-host/lib/{cli,index}.js
const DSH_COMMAND_PATTERNS = [
  /deepseek harness\.app[\\/]contents[\\/]macos[\\/]deepseek harness/i,
  /deepseek harness\.exe/i,
  /dsh-desktop-host[\\/]lib[\\/](?:index|cli)\.js/i,
];

function looksLikeDsh(command) {
  const cmd = String(command || '');
  if (!cmd) return false;
  return DSH_COMMAND_PATTERNS.some((re) => re.test(cmd));
}

/**
 * 解析 `ps -Ao pid=,pgid=,command=` 的输出。
 *
 * ownPgid 是我们自己拉起的 dsh 进程组（spawn 时 detached，pgid === child.pid）。
 * 那一组里的进程要整体跳过 —— 否则每次自检都会把自己当成「外部实例」。
 *
 * @returns {{pid:number, pgid:number, command:string}|null}
 */
function parseUnixPs(output, ownPgid) {
  const own = Number(ownPgid) || 0;
  const lines = String(output || '').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const pgid = Number(m[2]);
    const command = m[3];
    if (own && pgid === own) continue;
    if (!looksLikeDsh(command)) continue;
    return { pid, pgid, command };
  }
  return null;
}

/**
 * Windows：tasklist 的 CSV 输出里能查到就不算闲着。
 * 桌宠自己起的 `dsh` 在 Windows 上通常是 cmd.exe + node.exe，
 * 与 `DeepSeek Harness.exe` 不同名，所以这里不需要 pid 排除。
 */
function parseWinTasklist(output) {
  const text = String(output || '');
  if (/no tasks are running|没有运行的任务/i.test(text)) return null;
  const m = text.match(/"?DeepSeek Harness\.exe"?\s*,\s*"?(\d+)/i);
  if (!m) return null;
  return { pid: Number(m[1]), command: 'DeepSeek Harness.exe' };
}

/**
 * 找到第一个不是我们起的 DSH 实例。
 *
 * @param {object} [opts]
 * @param {number} [opts.ownPgid]  自己 dsh 进程组的 pgid（没有就传 0）
 * @param {string} [opts.platform] 方便测试注入
 * @param {function} [opts.exec]   方便测试注入，签名同 execFileSync
 * @returns {{pid:number, command:string}|null}
 */
function findExternal(opts = {}) {
  const platform = opts.platform || process.platform;
  const exec = opts.exec || execFileSync;

  try {
    if (platform === 'win32') {
      const out = exec(
        'tasklist',
        ['/FI', 'IMAGENAME eq DeepSeek Harness.exe', '/FO', 'CSV', '/NH'],
        { encoding: 'utf8', windowsHide: true, timeout: 4000 }
      );
      return parseWinTasklist(out);
    }

    const out = exec('ps', ['-Ao', 'pid=,pgid=,command='], {
      encoding: 'utf8',
      timeout: 4000,
    });
    return parseUnixPs(out, opts.ownPgid || 0);
  } catch {
    // 扫描失败不该拦住启动：宁可尝试，也不要因为检测器自身的问题把用户挡在门外
    return null;
  }
}

module.exports = {
  findExternal,
  looksLikeDsh,
  parseUnixPs,
  parseWinTasklist,
  DSH_COMMAND_PATTERNS,
};
