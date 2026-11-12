// =============================================================================
// Prompt Pet · Hall · 找 dsh 可执行文件
//
// 为什么单独一个模块：这段逻辑踩过的坑全是平台差异，必须有测试兜住。
//
// 用户报过的真实问题（Windows）：
//   他在「dsh 路径」里填 `C:\Users\lenovo\Documents\deepseek-harness` —— 一个目录，
//   因为那是他印象里「DSH 装在哪儿」。旧代码只认文件，直接拒绝，之后再没有任何
//   兜底能定位到它，界面就一直显示「未找到」，他还以为要重新登录。
//
// 所以这里按四级兜底，任何一级命中就返回：
//   1. 用户填的路径（文件直接用；目录就在里面找）
//   2. 各平台已知安装位置（官方安装包 / npm / pnpm / volta / nvm …）
//   3. PATH
//   4. 问系统（where dsh / zsh -lc 'command -v dsh'）
//
// 第 4 级是 macOS 上的关键：从 Finder 启动的 Electron 不继承终端里的 PATH，
// 用 nvm 装 dsh 的人 `dsh` 明明能跑，桌宠却看不见。
// =============================================================================

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const WIN_NAMES = ['dsh.exe', 'dsh.cmd', 'dsh.bat'];
const POSIX_NAMES = ['dsh'];

// 目录递归时没必要进的：二进制不会在里面，走进取只会拖慢
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  'coverage',
  '.cache',
  'cache',
  'temp',
  'tmp',
  'logs',
]);

// 「安装目录 → 二进制」的已知结构，顺序即优先级
const INSTALL_SUBDIRS = {
  win32: [
    ['dsh.exe'],
    ['dsh.cmd'],
    ['dsh.bat'],
    ['bin', 'dsh.exe'],
    ['bin', 'dsh.cmd'],
    ['cli', 'bin', 'dsh.exe'],
    ['cli', 'bin', 'dsh.cmd'],
    ['runtime', 'cli', 'bin', 'dsh.exe'],
    ['runtime', 'cli', 'bin', 'dsh.cmd'],
    ['resources', 'runtime', 'cli', 'bin', 'dsh.exe'],
    ['resources', 'runtime', 'cli', 'bin', 'dsh.cmd'],
    ['node_modules', '.bin', 'dsh.cmd'],
  ],
  posix: [
    ['dsh'],
    ['bin', 'dsh'],
    // 用户很可能把 .app 拖进输入框（macOS 上它就是个目录）
    ['Contents', 'Resources', 'runtime', 'cli', 'bin', 'dsh'],
    ['Contents', 'MacOS', 'dsh'],
    ['cli', 'bin', 'dsh'],
    ['runtime', 'cli', 'bin', 'dsh'],
    ['resources', 'runtime', 'cli', 'bin', 'dsh'],
    ['node_modules', '.bin', 'dsh'],
  ],
};

function isWin(platform) {
  return platform === 'win32';
}

/**
 * 这个路径能不能直接当命令跑。
 * Windows 没有可执行位，stat 到「是文件」就算数；POSIX 还要 X_OK。
 */
function isExecutableFile(p, platform, fsx = fs) {
  if (!p) return false;
  try {
    const st = fsx.statSync(p);
    if (!st.isFile()) return false;
    if (isWin(platform)) return true;
    fsx.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * 在一个目录里找 dsh。先试已知结构，再浅层递归兜底。
 * @param {string} dir
 * @returns {string} 找到的完整路径，没找到返回 ''
 */
function findInDir(dir, opts = {}) {
  const fsx = opts.fs || fs;
  const platform = opts.platform || process.platform;
  const subs = INSTALL_SUBDIRS[isWin(platform) ? 'win32' : 'posix'];

  // 已知结构优先：这几个 path.join 命中率最高，且不用扫目录
  for (const parts of subs) {
    const p = path.join(dir, ...parts);
    if (isExecutableFile(p, platform, fsx)) return p;
  }

  const names = new Set((isWin(platform) ? WIN_NAMES : POSIX_NAMES).map((n) => n.toLowerCase()));
  // 深度要按「目录层数」数：官方桌面端是
  //   <安装目录>\resources\runtime\cli\bin\dsh.exe        （bin 在第 4 层）
  //   <安装目录>\app-1.2.3\resources\runtime\cli\bin\dsh.exe（多一层版本目录）
  // 取 5 才能覆盖带版本目录的排布。旧值 3 连 bin/ 都进不去，
  // 只能靠「固定结构」的 path.join 蒙中。
  const maxDepth = opts.maxDepth == null ? 5 : opts.maxDepth;
  const maxDirs = opts.maxDirs == null ? 300 : opts.maxDirs;
  const queue = [[dir, 0]];
  let visited = 0;

  while (queue.length && visited < maxDirs) {
    const [cur, depth] = queue.shift();
    visited += 1;

    let entries;
    try {
      // withFileTypes：少一次 statSyscall，扫描能快一半
      entries = fsx.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    if (entries.length > 400) entries = entries.slice(0, 400);

    for (const e of entries) {
      if (!e.isFile()) continue;
      if (!names.has(e.name.toLowerCase())) continue;
      const full = path.join(cur, e.name);
      if (isExecutableFile(full, platform, fsx)) return full;
    }

    if (depth >= maxDepth) continue;
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const name = e.name.toLowerCase();
      if (name.startsWith('.') || SKIP_DIRS.has(name)) continue;
      queue.push([path.join(cur, e.name), depth + 1]);
    }
  }
  return '';
}

/** 各平台「dsh 通常装在哪」，不含 PATH。 */
function expandCandidates(platform, env, home) {
  const out = [];
  const envv = env || {};

  if (isWin(platform)) {
    // 后缀必须两个都试：Windows 版桌面端内置的是 dsh.exe，
    // npm / pnpm 全局装的是 dsh.cmd。只写 .cmd 会漏掉装官方安装包的人 ——
    // 现象就是「明明装了、也登录了，右边还是让我下载」。
    const struts = [
      ['dsh.exe'],
      ['dsh.cmd'],
      ['dsh.bat'],
      ['bin', 'dsh.exe'],
      ['bin', 'dsh.cmd'],
      ['cli', 'bin', 'dsh.exe'],
      ['cli', 'bin', 'dsh.cmd'],
      ['runtime', 'cli', 'bin', 'dsh.exe'],
      ['runtime', 'cli', 'bin', 'dsh.cmd'],
      ['resources', 'runtime', 'cli', 'bin', 'dsh.exe'],
      ['resources', 'runtime', 'cli', 'bin', 'dsh.cmd'],
      ['node_modules', '.bin', 'dsh.cmd'],
    ];
    const roots = [
      [envv.LOCALAPPDATA, 'Programs'],
      [envv.ProgramFiles],
      [envv['ProgramFiles(x86)']],
      [envv.LOCALAPPDATA],
    ];
    const names = ['DeepSeek Harness', 'DeepSeekHarness', 'deepseek-harness', 'DSH'];
    for (const root of roots) {
      if (!root[0]) continue;
      for (const n of names) {
        for (const s of struts) {
          out.push(path.join(root[0], ...root.slice(1), n, ...s));
        }
      }
    }
    const push = (...parts) => {
      if (parts.every(Boolean)) out.push(path.join(...parts));
    };
    push(envv.APPDATA, 'npm', 'dsh.cmd');
    push(envv.LOCALAPPDATA, 'pnpm', 'dsh.cmd');
    push(envv.LOCALAPPDATA, 'Yarn', 'bin', 'dsh.cmd');
    push(envv.USERPROFILE, '.volta', 'bin', 'dsh.exe');
    push(envv.USERPROFILE, '.local', 'bin', 'dsh.exe');
    push(envv.USERPROFILE, '.bun', 'bin', 'dsh.exe');
    return out;
  }

  out.push(
    '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh',
    '/usr/local/bin/dsh',
    '/opt/homebrew/bin/dsh'
  );
  if (home) {
    out.push(
      path.join(home, '.local', 'bin', 'dsh'),
      path.join(home, '.npm-global', 'bin', 'dsh'),
      path.join(home, '.volta', 'bin', 'dsh'),
      path.join(home, '.bun', 'bin', 'dsh'),
      path.join(home, 'Library', 'pnpm', 'dsh')
    );
    // nvm 的路径带版本号，只能列目录。取最新的三个版本就够（旧的几乎没人用）
    try {
      const root = path.join(home, '.nvm', 'versions', 'node');
      const versions = fs
        .readdirSync(root)
        .filter((v) => v.startsWith('v'))
        .sort((a, b) => {
          const pa = a.slice(1).split('.').map(Number);
          const pb = b.slice(1).split('.').map(Number);
          for (let i = 0; i < 3; i += 1) {
            if ((pa[i] || 0) !== (pb[i] || 0)) return (pb[i] || 0) - (pa[i] || 0);
          }
          return 0;
        });
      for (const v of versions.slice(0, 3)) {
        out.push(path.join(root, v, 'bin', 'dsh'));
      }
    } catch {}
  }
  return out;
}

/**
 * 固定路径全落空时的兜底：把候选根目录下「名字像 DSH」的一级目录找出来扫。
 * 官方改了安装名、或者用户装到了自定义目录，上面的拼接就一个也命中不了。
 */
function expandCandidateDirs(platform, env, home, fsx = fs) {
  const envv = env || {};
  const looksLikeDsh = /deepseek|deepexi|dsh|harness/i;
  const out = [];

  if (!isWin(platform)) {
    // macOS 也有同一个洞：固定路径只写死 /Applications/DeepSeek Harness.app。
    // 用户把 app 改名（"DeepSeek Harness 2.app"）、或装到 ~/Applications，
    // 整条链路就断了。这里扫一层 .app，直接返回 Contents/Resources ——
    // 不要从 .app 根往下递归，Frameworks 里的几千个文件会瞬间吃光配额。
    const roots = ['/Applications'];
    if (home) roots.push(path.join(home, 'Applications'));
    for (const base of roots) {
      let entries;
      try {
        entries = fsx.readdirSync(base, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        if (!e.name.endsWith('.app')) continue;
        if (!looksLikeDsh.test(e.name)) continue;
        out.push(path.join(base, e.name, 'Contents', 'Resources'));
      }
    }
    return out;
  }

  // ⚠️ %LOCALAPPDATA% 本身必须扫：新版桌面端可能是
  //    %LOCALAPPDATA%\DeepSeek Harness\app-1.2.3\resources\runtime\cli\bin\dsh.exe，
  //    中间那一层版本目录会让「产品名目录 + 固定结构」的拼接全部落空，
  //    而这里如果只看 Programs 子目录，就再也没有兜底能碰到它。
  const roots = [
    [envv.LOCALAPPDATA, 'Programs'],
    [envv.ProgramFiles],
    [envv['ProgramFiles(x86)']],
    [envv.LOCALAPPDATA],
    [envv.APPDATA],
  ];
  for (const root of roots) {
    if (!root[0]) continue;
    const base = path.join(root[0], ...root.slice(1));
    let entries;
    try {
      entries = fsx.readdirSync(base, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (!looksLikeDsh.test(e.name)) continue;
      out.push(path.join(base, e.name));
    }
  }
  return out;
}

/**
 * 问系统要答案。
 * Windows：`where dsh`。macOS：跑一次登录 shell 的 `command -v dsh` ——
 * 这一步能捞到 nvm / pnpm / asdf 这些只写在 .zshrc 里的路径。
 */
function systemProbe(platform, env) {
  try {
    if (isWin(platform)) {
      const out = execFileSync('where.exe', ['dsh'], {
        timeout: 2500,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env,
      }).toString();
      const first = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean);
      return first || '';
    }

    const shell = fs.existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/sh';
    const out = execFileSync(shell, ['-lc', 'command -v dsh'], {
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
      env,
    }).toString();
    // 登录脚本有时会打印 banner，只认最后一行绝对路径
    const lines = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      if (lines[i].startsWith('/')) return lines[i];
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * 解析 `reg query` 的输出，取出某个值的字符串内容。
 * 输出长这样（值名前是 4 个空格，分隔符是 4 个空格）：
 *     Directory    REG_SZ    C:\Users\me\AppData\Local\DeepSeek Harness\resources\runtime\cli\bin
 * 单独抽出来是因为这段解析最容易在真实机器上出偏差，必须能单测。
 */
function parseRegQuery(text) {
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s+\S+\s+(REG_SZ|REG_EXPAND_SZ|REG_MULTI_SZ)\s+(.*)$/);
    if (m) return m[2].trim();
  }
  return '';
}

/** 把 %LOCALAPPDATA% 这类占位符换成真实路径（reg 的 REG_EXPAND_SZ 原样存着）。 */
function expandEnvVars(value, env) {
  return String(value || '').replace(/%([^%]+)%/g, (all, name) => {
    const hit = Object.keys(env || {}).find((k) => k.toLowerCase() === String(name).toLowerCase());
    return hit ? env[hit] : all;
  });
}

/**
 * 第 5 级兜底（仅 Windows）：问注册表。
 *
 * 这一级的价值不在「多一个猜测」，而在于绕开一个真实存在的坑：
 * 装 DSH 时安装器会把自己的命令目录写进 `HKCU\Environment` 的 Path，
 * 然后广播 WM_SETTINGCHANGE。但**已经启动的进程不会因此更新自己的环境变量** ——
 * 如果 Prompt Pet 在那之前就开着了，process.env.PATH 里永远没有 dsh，
 * `where dsh` 也一样查不到，用户看到的就只有「未找到」。
 * 注册表里存的是最新值，所以这里直接读它。
 *
 * 另一个更直接的来源：DSH 自己会把命令目录写在
 * `HKCU\Software\DeepSeekHarness\Command` 的 `Directory` 值里
 * （见其 runtime/cli/command-path.ps1），里面一定有 dsh.cmd。
 */
function probeRegistry(platform, env) {
  if (!isWin(platform)) return '';

  const read = (key, name) => {
    try {
      const out = execFileSync('reg.exe', ['query', key, '/v', name], {
        timeout: 3000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString();
      return expandEnvVars(parseRegQuery(out), env);
    } catch {
      return '';
    }
  };

  const tryDir = (dir) => {
    const d = String(dir || '').trim().replace(/^"|"$/g, '');
    if (!d) return '';
    for (const name of WIN_NAMES) {
      const p = path.join(d, name);
      if (isExecutableFile(p, platform, fs)) return p;
    }
    return '';
  };

  // ① DSH 自己记录的命令目录
  const owned = tryDir(read('HKCU\\Software\\DeepSeekHarness\\Command', 'Directory'));
  if (owned) return owned;

  // ② 用注册表里的最新 PATH 重扫一遍（覆盖进程 env 陈旧的情况）
  const pathValue = read('HKCU\\Environment', 'Path');
  for (const part of String(pathValue).split(';')) {
    const hit = tryDir(part);
    if (hit) return hit;
  }
  return '';
}

/**
 * 最后一级兜底（仅 Windows）：从进程表里捞正在运行的 dsh。
 *
 * 为什么需要它：桌面版装到哪儿取决于安装器版本（Programs / LOCALAPPDATA /
 * 自定义盘符都见过），静态目录穷举总有漏。但用户点开工作台那一刻，
 * 十有八九 dsh 正开着 —— 进程的可执行路径就是标准答案，比猜目录可靠。
 *
 * 用 PowerShell 而不是 wmic：Win11 已经移除 wmic，PowerShell 全版本都在。
 * 失败一律返回空串：这一级不该让「找不到」变成「报错」。
 */
function probeRunningProcesses(platform) {
  if (!isWin(platform)) return '';
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name='dsh.exe'\" | Select-Object -First 1 -ExpandProperty ExecutablePath",
      ],
      { timeout: 4000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
    ).toString();
    return (
      out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find(Boolean) || ''
    );
  } catch {
    return '';
  }
}

/**
 * 主入口。返回 { bin, source, tried }：
 *   source 用来告诉用户「我是怎么找到的」，排查时一眼看出卡在哪一级。
 * @param {{configured?: string, platform?: string, env?: object, home?: string,
 *          fs?: object, systemProbe?: boolean}} opts
 */
function resolveDshBinary(opts = {}) {
  const platform = opts.platform || process.platform;
  const env = opts.env || process.env;
  const home = opts.home || os.homedir();
  const fsx = opts.fs || fs;
  const configured = String(opts.configured || '').trim();
  const tried = [];

  if (configured) {
    tried.push({ from: 'configured', path: configured });
    try {
      const st = fsx.statSync(configured);
      if (st.isFile() && isExecutableFile(configured, platform, fsx)) {
        return { bin: configured, source: 'configured', tried };
      }
      if (st.isDirectory()) {
        const found = findInDir(configured, { platform, fs: fsx });
        tried.push({ from: 'configured-dir', path: found || `${configured}（目录内未找到）` });
        if (found) return { bin: found, source: 'configured-dir', tried };
      }
    } catch {
      // 用户填的路径不存在：继续往下兜底，不要直接判死
    }
  }

  const candidates = expandCandidates(platform, env, home);
  for (const p of candidates) {
    if (isExecutableFile(p, platform, fsx)) {
      tried.push({ from: 'candidate', path: p });
      return { bin: p, source: 'candidate', tried };
    }
  }
  // 已知位置全落空也留一条记录：诊断面板至少要能说「我拼过这 30 多个路径」
  if (candidates.length) {
    tried.push({ from: 'candidate', path: `（${candidates.length} 个已知安装位均不存在）` });
  }

  for (const dir of expandCandidateDirs(platform, env, home, fsx)) {
    const found = findInDir(dir, { platform, fs: fsx, maxDepth: 5, maxDirs: 300 });
    if (found) {
      tried.push({ from: 'candidate-dir', path: found });
      return { bin: found, source: 'candidate-dir', tried };
    }
    tried.push({ from: 'candidate-dir', path: `${dir}（目录内未找到）` });
  }

  const names = isWin(platform) ? WIN_NAMES : POSIX_NAMES;
  const pathValue = env.PATH || env.Path || env.path || '';
  for (const dir of String(pathValue).split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const p = path.join(dir, name);
      if (isExecutableFile(p, platform, fsx)) {
        tried.push({ from: 'path', path: p });
        return { bin: p, source: 'path', tried };
      }
    }
  }

  if (opts.systemProbe !== false) {
    // 注册表比 where 更可信：它不受「进程 env 陈旧」影响，见 probeRegistry 注释
    const fromReg = probeRegistry(platform, env);
    tried.push({ from: 'registry', path: fromReg || '（注册表里没有记录）' });
    if (fromReg) return { bin: fromReg, source: 'registry', tried };

    const found = systemProbe(platform, env);
    tried.push({ from: 'system', path: found || '（系统命令没给出结果）' });
    if (found && isExecutableFile(found, platform, fsx)) {
      return { bin: found, source: 'system', tried };
    }

    // 第 5 级：正在跑的 dsh 进程。安装位置穷举不到时，这是最可靠的一条。
    const fromProc = probeRunningProcesses(platform);
    tried.push({ from: 'process', path: fromProc || '（没有正在运行的 dsh.exe）' });
    if (fromProc && isExecutableFile(fromProc, platform, fsx)) {
      return { bin: fromProc, source: 'process', tried };
    }
  }

  return { bin: '', source: 'none', tried };
}

module.exports = {
  resolveDshBinary,
  findInDir,
  expandCandidates,
  expandCandidateDirs,
  isExecutableFile,
  probeRunningProcesses,
  probeRegistry,
  parseRegQuery,
};
