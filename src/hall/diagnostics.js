// =============================================================================
// Prompt Pet · Hall · 连接诊断
//
// 用户遇到「连不上」时，界面不能只回一句“失败”。这里把能查到的现场
// 集中成一份可复制的文本：dsh 路径与版本、服务状态、端口、凭证是否存在、
// 最近日志。只读，不改变任何运行状态。
// =============================================================================

'use strict';

const fs = require('node:fs');
const { execFile } = require('node:child_process');
const logger = require('./logger');

// 找到 dsh 的途径。用户排查「连不上」时，这一行能直接指出卡在哪一级。
const SOURCE_LABEL = {
  configured: '手动指定的文件',
  'configured-dir': '手动指定的目录里找到',
  candidate: '已知安装位置',
  'candidate-dir': '安装目录内扫描到',
  path: 'PATH',
  system: '系统命令探测',
  none: '未找到',
};

/**
 * 跑一次 `dsh --version`。
 * 超时、没有可执行文件、输出奇怪都只是「未知」，不能让诊断本身失败。
 * @param {string} bin
 * @param {number} [timeoutMs]
 * @returns {Promise<string>}
 */
function readVersion(bin, timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!bin) {
      resolve('');
      return;
    }

    const isCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin);
    const command = isCmd ? 'cmd.exe' : bin;
    const args = isCmd ? ['/c', bin, '--version'] : ['--version'];

    try {
      execFile(
        command,
        args,
        { timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 },
        (err, stdout, stderr) => {
          if (err && !stdout && !stderr) {
            resolve('');
            return;
          }
          const firstLine = String(stdout || stderr || '')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find(Boolean);
          resolve(logger.mask(firstLine || ''));
        }
      );
    } catch {
      resolve('');
    }
  });
}

function safePort(raw) {
  try {
    const url = new URL(raw);
    return url.port || (url.protocol === 'https:' ? '443' : '80');
  } catch {
    return '';
  }
}

/**
 * 组装诊断对象。
 * @param {object} input 主进程当前的运行状态
 * @returns {{ok:boolean, text:string, port:string, dshBinExists:boolean}}
 */
/**
 * 「未找到」时补一句试过多少处 —— 用户把这张诊断发过来，
 * 一眼就能判断是他机器上真的没装，还是我们找的地方不对。
 */
function describeSource(data) {
  const label = SOURCE_LABEL[data.dshBinSource] || '—';
  const tried = Number(data.dshTried) || 0;
  if (data.dshBinSource === 'none' && tried > 0) {
    return label + '（已试 ' + tried + ' 处）';
  }
  return label;
}

function build(input) {
  const data = input || {};
  const bin = String(data.dshBin || '');
  const exists = Boolean(bin && fs.existsSync(bin));
  const port = safePort(data.dshUrl);
  const credentialsFile = String(data.credentialsFile || '');
  const credentialsExists = Boolean(credentialsFile && fs.existsSync(credentialsFile));

  const triedPaths = Array.isArray(data.dshTriedPaths) ? data.dshTriedPaths.slice(0, 12) : [];
  const triedText = triedPaths
    .map((t) => (t && t.from ? t.from + ': ' : '') + ((t && t.path) || ''))
    .filter(Boolean)
    .join('  |  ');

  const logTail = logger.tail(60);
  const lines = [
    'Desktop Pet · 连接诊断',
    '时间: ' + new Date().toISOString(),
    '平台: ' + process.platform + ' ' + process.arch,
    '应用版本: ' + (data.appVersion || '未知'),
    'Electron: ' + (data.electronVersion || '未知'),
    '服务状态: ' + (data.status || 'unknown') + (data.message ? ' · ' + data.message : ''),
    'dsh 路径: ' + (bin || '(未找到)'),
    'dsh 存在: ' + (exists ? '是' : '否'),
    'dsh 版本: ' + (data.dshVersion || '未知'),
    'dsh 来源: ' + describeSource(data),
    '找过的地方: ' + (triedText || '—'),
    '视图: ' + describeView(data.dshView),
    '服务进程: ' + (data.dshProc ? '运行中' : '未运行') + (data.dshStarting ? '（启动中）' : ''),
    '端口: ' + (port || '—'),
    '自动启动: ' + (data.autoStart ? '开' : '关'),
    '重连计数: ' + (Number(data.restartAttempt) || 0),
    '启动耗时: ' + (data.dshStartMs ? Math.round(data.dshStartMs) + ' ms' : '—'),
    'cookie 数量: ' + (typeof data.cookieCount === 'number' ? data.cookieCount : '—'),
    '当前工作区: ' + (data.workspaceDir || '—'),
    '配置文件: ' + (data.configFile || '—'),
    '凭证文件: ' + (credentialsFile || '—') + (credentialsExists ? '（存在）' : '（缺失）'),
    '',
    '最近日志:',
    ...logTail,
  ];

  return {
    ok: true,
    // 解析后的实际路径（含自动查找）与用户手填的值分开：
    // 输入框要显示后者，否则一打开设置就被自动路径填满，点保存就固化了。
    dshBin: bin,
    configuredDshBin: String(data.configuredDshBin || ''),
    dshBinExists: exists,
    dshBinSource: data.dshBinSource || '',
    dshTried: Number(data.dshTried) || 0,
    dshTriedPaths: triedPaths,
    dshView: data.dshView || null,
    dshVersion: data.dshVersion || '',
    status: data.status || 'unconfigured',
    port,
    autoStart: Boolean(data.autoStart),
    restartAttempt: Number(data.restartAttempt) || 0,
    dshStartMs: Number(data.dshStartMs) || 0,
    cookieCount: typeof data.cookieCount === 'number' ? data.cookieCount : null,
    hasCredentials: credentialsExists,
    logTail,
    text: logger.mask(lines.join('\n')),
  };
}

function describeView(view) {
  if (!view) return '未创建';
  if (view.hidden) return '隐藏中（不在工作台页）';
  if (!view.bounds) return '没有位置：页面没上报矩形';
  const w = Number(view.bounds.width) || 0;
  const h = Number(view.bounds.height) || 0;
  if (w < 2 || h < 2) return `尺寸异常 ${w}×${h}`;
  if (view.failed) return `加载失败：${view.failed}`;
  return `${view.bounds.x},${view.bounds.y} ${w}×${h}`;
}

module.exports = { build, readVersion, safePort, describeView };
