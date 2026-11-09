// =============================================================================
// Prompt Pet · Hall · 本地日志
//
// 打包后没有终端可看，出问题时只能靠猜。这里把主进程的 console 同时写进
// userData/logs/hall.log，并在设置里的「连接诊断」中展示最近几十行。
//
// 约束：
//   · 只保留 3 个文件 × 2MB，避免长期运行把磁盘写满
//   · 写盘前统一脱敏 token / API Key / Bearer
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 3;
const LOG_NAME = 'hall.log';

let logDir = '';
let logFile = '';
let installed = false;
const originals = {};

function mask(text) {
  return String(text == null ? '' : text)
    .replace(/([?&]token=)[^&\s"']+/gi, '$1***')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, 'sk-***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1***')
    .replace(/("?(?:api[_-]?key|authorization)"?\s*[:=]\s*"?) [^\s",}]+/gi, '$1***');
}

function formatArg(value) {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || value.message;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function rotate(file) {
  try {
    if (fs.statSync(file).size < MAX_BYTES) return;
  } catch {
    return;
  }

  try {
    for (let i = MAX_FILES - 1; i >= 1; i -= 1) {
      const from = i === 1 ? file : `${file}.${i - 1}`;
      const to = `${file}.${i}`;
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
  } catch {
    /* 轮转失败不影响继续写当前文件 */
  }
}

function write(level, args) {
  if (!logFile) return;
  try {
    const stamp = new Date().toISOString();
    const body = args.map(formatArg).join(' ');
    fs.appendFileSync(logFile, `[${stamp}] [${level}] ${mask(body)}\n`, { mode: 0o600 });
  } catch {
    /* 日志失败绝不能影响主流程 */
  }
}

/**
 * 初始化日志目录，并接管 console。
 * @param {string} userDataDir app.getPath('userData')
 */
function init(userDataDir) {
  if (installed) return logFile;
  if (!userDataDir) return '';

  logDir = path.join(userDataDir, 'logs');
  logFile = path.join(logDir, LOG_NAME);

  try {
    fs.mkdirSync(logDir, { recursive: true });
    rotate(logFile);
  } catch {
    return '';
  }

  for (const level of ['log', 'warn', 'error']) {
    originals[level] = console[level].bind(console);
    console[level] = (...args) => {
      write(level, args);
      originals[level](...args);
    };
  }

  installed = true;
  return logFile;
}

/**
 * 读取最近 n 行，供诊断面板展示。
 * @param {number} [n]
 * @returns {string[]}
 */
function tail(n = 60) {
  if (!logFile) return [];
  try {
    const raw = fs.readFileSync(logFile, 'utf8');
    const lines = raw.split(/\r?\n/).filter((line) => line.trim());
    return lines.slice(-Math.max(1, n));
  } catch {
    return [];
  }
}

function streamPath() {
  return logFile;
}

function directory() {
  return logDir;
}

module.exports = {
  LOG_NAME,
  MAX_BYTES,
  MAX_FILES,
  mask,
  init,
  write,
  tail,
  streamPath,
  directory,
};
