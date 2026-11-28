'use strict';

/**
 * state.json 的读写：原子写 + 上一份有效备份 + 损坏回退。
 *
 * 为什么单独抽出来：
 *   · 这段逻辑不依赖 Electron，可以拿临时目录直接测；
 *   · 状态里有聊天记录和画像，坏一次就是「她全忘了」，不能只靠 try/catch 启动成空状态。
 *
 * 备份策略：
 *   · 主文件有效时，每次写前把当前主文件复制成 state.json.bak；
 *   · 主文件读不出来时读 .bak，并把 .bak 复制回主文件（修复现场）；
 *   · 主文件坏了且没有 .bak，第一次写不复制坏文件，避免把唯一的备份也污染。
 */

const fs = require('fs');
const path = require('path');

function readJsonObject(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch (err) {
    return null;
  }
}

function chmodQuiet(file, mode) {
  try {
    fs.chmodSync(file, mode);
  } catch (err) {
    /* Windows 没有 chmod，忽略 */
  }
}

function createStateFileStore(file) {
  const backup = `${file}.bak`;
  // null = 还没读过，不知道主文件健不健康；false = 主文件坏了且没备份可用。
  let primaryHealthy = null;

  function read() {
    const primary = readJsonObject(file);
    if (primary) {
      primaryHealthy = true;
      return primary;
    }

    const saved = readJsonObject(backup);
    if (!saved) {
      primaryHealthy = false;
      return null;
    }

    // 用备份把主文件修回来，下一次写盘就不会再把坏文件当「上一份」。
    try {
      fs.copyFileSync(backup, file);
      chmodQuiet(file, 0o600);
    } catch (err) {
      /* 修不回来也先把备份返回给运行时，至少这一轮记忆还在 */
    }
    primaryHealthy = true;
    console.warn('[PromptPet] state.json 读取失败，已回退到 .bak');
    return saved;
  }

  function write(payload) {
    const tmp = `${file}.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // 只有确认主文件是好的才备份；否则会把损坏内容覆盖到唯一的好备份上。
      if (primaryHealthy !== false) {
        try {
          if (fs.existsSync(file)) fs.copyFileSync(file, backup);
        } catch (err) {
          /* 备份失败不阻断本次写入 */
        }
      }
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, file);
      chmodQuiet(file, 0o600);
      if (primaryHealthy !== false) chmodQuiet(backup, 0o600);
      primaryHealthy = true;
      return true;
    } catch (err) {
      console.warn('[PromptPet] 状态落盘失败：' + err.message);
      return false;
    }
  }

  return { read, write, backupPath: backup };
}

module.exports = { createStateFileStore };
