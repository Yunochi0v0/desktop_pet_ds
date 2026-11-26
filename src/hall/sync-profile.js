'use strict';

// =============================================================================
// Prompt Pet · Hall · 把桌面版的 DSH 配置同步到工作台用的 profile
//
// 背景：DSH 用 profile 隔离配置。
//   · 桌面版 = ~/.dsh/profiles/desktop（插件、模型、patch 都在这里）
//   · 工作台跑的是 `dsh web` = ~/.dsh/profiles/web（默认只有两个基础 bundle）
// 而且官方把 desktop profile 锁给 Electron 壳：
//   dsh --profile desktop web → profile "desktop" is managed exclusively by the
//                               Electron application
// 所以「刷新」跨不过去，只能把配置搬过来。这里就做这件事：搬 bundles、装依赖、
// 合并 cordis.patch.yml（模型 provider 都在里面）。
//
// 注意这是「复制」不是「引用」：桌面版以后再加模型/装插件，要重新同步一次。
// 所以每次都先备份，装依赖失败能退回去。
// =============================================================================

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const cmdShim = require('./cmd-shim');

const INSTALL_TIMEOUT_MS = 6 * 60 * 1000;
const PATCH_HEADER =
  '# 由 Desktop Pet「同步桌面版配置」生成：模型 provider 与插件配置跟桌面版一致。\n' +
  '# 想改配置请改这一份；桌面版再改模型后，点一次同步即可覆盖。\n';

function dshHome(env = process.env) {
  const custom = String(env.DSH_HOME || '').trim();
  return custom ? path.resolve(custom) : path.join(os.homedir(), '.dsh');
}

function profilePaths(name, env) {
  const dir = path.join(dshHome(env), 'profiles', name);
  return {
    dir,
    packageJson: path.join(dir, 'package.json'),
    patch: path.join(dir, 'cordis.patch.yml'),
    lock: path.join(dir, 'pnpm-lock.yaml'),
    nodeModules: path.join(dir, 'node_modules'),
  };
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/**
 * 把 cordis.patch.yml 切成顶层条目。
 * 顶层条目就是 `- id: xxx` 开头的块，块内缩进、列表、多行文本都原样保留 ——
 * 只认行首的 `- id:`，不去解析 YAML，避免引入依赖也避免解析器把 `!!js` 吃掉。
 */
function splitPatchBlocks(text) {
  const blocks = [];
  let current = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    if (/^\s*-\s+id\s*:/.test(line)) {
      if (current) blocks.push(current);
      const raw = line.replace(/^\s*-\s+id\s*:/, '').trim();
      current = {
        id: raw.replace(/^["']|["']$/g, '').trim(),
        lines: [line],
      };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) blocks.push(current);
  return blocks.filter((block) => block.id);
}

/**
 * 合并两份 patch：桌面版为基准，工作台独有的条目（比如 ui-theme=dark）追加在后面。
 * 同 id 以桌面版为准 —— 用户是在桌面版里加的模型，那边才是真相。
 */
function mergePatch(desktopText, webText, header = PATCH_HEADER) {
  const desktop = splitPatchBlocks(desktopText);
  const web = splitPatchBlocks(webText);
  const seen = new Set(desktop.map((block) => block.id));
  const extra = web.filter((block) => !seen.has(block.id));
  const body = [...desktop, ...extra]
    .map((block) => block.lines.join('\n').replace(/\s+$/, ''))
    .join('\n\n');
  return `${header}${body}\n`;
}

/** web profile 的 package.json：bundles 与依赖都跟桌面版对齐，其余字段保留桌面版的 profile 设置。 */
function buildProfilePackage(desktopPkg) {
  const profile = (desktopPkg && desktopPkg.dsh && desktopPkg.dsh.profile) || {};
  const bundles = Array.isArray(profile.bundles) ? profile.bundles : [];
  return {
    name: 'dsh-profile-web',
    private: true,
    dependencies: (desktopPkg && desktopPkg.dependencies) || {},
    dsh: {
      profile: {
        ...profile,
        bundles: [...new Set(bundles)],
      },
    },
  };
}

function stampDirName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

/** 备份要改的那三个文件，出问题时能整段抄回去。 */
function backupProfile(paths, now) {
  const dir = path.join(paths.dir, '.sync-backup', stampDirName(now));
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, file] of [
    ['package.json', paths.packageJson],
    ['cordis.patch.yml', paths.patch],
    ['pnpm-lock.yaml', paths.lock],
  ]) {
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(dir, name));
  }
  return dir;
}

function restoreProfile(paths, backupDir) {
  for (const name of ['package.json', 'cordis.patch.yml', 'pnpm-lock.yaml']) {
    const from = path.join(backupDir, name);
    const to = name === 'package.json' ? paths.packageJson : name === 'cordis.patch.yml' ? paths.patch : paths.lock;
    if (fs.existsSync(from)) fs.copyFileSync(from, to);
  }
}

function tail(text, limit = 800) {
  const value = String(text || '').trim();
  return value.length > limit ? `…${value.slice(-limit)}` : value;
}

/**
 * 跑 `dsh plugin --profile web install`。
 * dsh 在 Windows 上是 .cmd 垫片，必须交给 cmd.exe（引号规则见 cmd-shim.js）。
 */
function runInstall(dshBin, args, { timeoutMs = INSTALL_TIMEOUT_MS, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const isCmdShim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(dshBin);
    let child;
    try {
      child = isCmdShim
        ? spawn('cmd.exe', cmdShim.windowsShellArgs(dshBin, args), {
          env: process.env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
          windowsVerbatimArguments: true,
        })
        : spawn(dshBin, args, {
          env: process.env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
    } catch (err) {
      reject(err);
      return;
    }

    let output = '';
    let settled = false;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
      finish(new Error('安装插件依赖超时（超过 6 分钟），已中止'));
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    const onData = (buf) => {
      const text = buf.toString();
      output = (output + text).slice(-200000);
      if (!onLine) return;
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) onLine(trimmed);
      }
    };

    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => finish(new Error(`启动 dsh 失败：${err.message}`)));
    child.on('close', (code) => {
      if (code === 0) finish(null, output);
      else finish(new Error(`安装插件依赖失败（退出码 ${code}）\n${tail(output)}`));
    });
  });
}

/**
 * 同步一次。调用方负责在成功后重启 DSH 服务。
 * 失败时已自动回滚 package.json / patch，不会把工作台弄成半截状态。
 */
async function syncDesktopProfile(options = {}) {
  const env = options.env || process.env;
  const now = options.now || new Date();
  const report = (step, message) => {
    try {
      if (options.onProgress) options.onProgress({ step, message });
    } catch {}
  };

  const desktop = profilePaths('desktop', env);
  const web = profilePaths('web', env);

  if (!fs.existsSync(desktop.packageJson)) {
    return {
      ok: false,
      message: '没找到 DSH 桌面版的配置（~/.dsh/profiles/desktop）。先装一次桌面版并完成初始化。',
    };
  }
  if (!options.dshBin) {
    return { ok: false, message: '没找到 dsh 可执行文件，先在上面填路径再同步。' };
  }

  const desktopPkg = readJson(desktop.packageJson);
  const desktopPatch = readText(desktop.patch);
  if (!desktopPkg || !desktopPatch) {
    return { ok: false, message: '桌面版配置读不出来（package.json 或 cordis.patch.yml 缺失）。' };
  }

  const nextPkg = buildProfilePackage(desktopPkg);
  const nextPatch = mergePatch(desktopPatch, readText(web.patch));
  const bundleCount = nextPkg.dsh.profile.bundles.length;
  const depCount = Object.keys(nextPkg.dependencies).length;

  report('backup', '正在备份工作台原有配置…');
  let backupDir;
  try {
    fs.mkdirSync(web.dir, { recursive: true });
    backupDir = backupProfile(web, now);
  } catch (err) {
    return { ok: false, message: `备份失败，没敢动配置：${err.message}` };
  }

  try {
    report('config', '正在合并模型与插件配置…');
    fs.writeFileSync(web.packageJson, `${JSON.stringify(nextPkg, null, 2)}\n`, 'utf8');
    fs.writeFileSync(web.patch, nextPatch, 'utf8');

    report('install', `正在安装插件依赖（${depCount} 个包，第一次大约 1—2 分钟）…`);
    // 不把 pnpm 的每一行都推给界面：进度条、警告混在一起反而看不清，
    // 失败时的完整输出已经包在 Error 里返回了。
    await runInstall(options.dshBin, ['plugin', '--profile', 'web', 'install']);

    report('done', '同步完成');
    return {
      ok: true,
      message: `已同步 ${bundleCount} 个 bundle、${depCount} 个插件依赖`,
      bundleCount,
      depCount,
      backupDir,
    };
  } catch (err) {
    report('rollback', '同步失败，正在回滚…');
    try {
      restoreProfile(web, backupDir);
    } catch {}
    return {
      ok: false,
      message: err.message,
      backupDir,
    };
  }
}

module.exports = {
  syncDesktopProfile,
  splitPatchBlocks,
  mergePatch,
  buildProfilePackage,
  dshHome,
  profilePaths,
  stampDirName,
};
