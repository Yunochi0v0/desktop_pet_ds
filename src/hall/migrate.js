// 人格系统迁移：把一个工作区的人格配置、自定义人格、记忆与台词搬到另一个
// 工作区，并让目标工作区成为新的落点。
//
// 只做文件层面的搬运，不碰 DSH 自己的会话目录。
const fs = require('node:fs');
const path = require('node:path');

const persona = require('./persona');
const memory = require('./memory');

const PET_FILES = ['persona.md', 'memory.log', 'memory.json', 'quotes.json'];

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function sameDir(a, b) {
  try {
    return path.resolve(a) === path.resolve(b);
  } catch {
    return false;
  }
}

function readQuotes(wsDir) {
  try {
    return fs.readFileSync(path.join(persona.petDir(wsDir), 'quotes.json'), 'utf8');
  } catch {
    return '';
  }
}

/**
 * 迁移人格系统。
 *
 * @param {string} srcWs 源工作区（当前生效的那个）
 * @param {string} dstWs 目标工作区
 * @param {{ mode?: 'copy'|'move' }} [options] copy = 源保留；move = 搬走后清空源
 */
function migrate(srcWs, dstWs, options = {}) {
  const mode = options.mode === 'move' ? 'move' : 'copy';

  if (!srcWs || !dstWs) throw new Error('没有指定工作区');
  if (sameDir(srcWs, dstWs)) throw new Error('目标就是当前工作区');
  if (!fs.existsSync(dstWs) || !fs.statSync(dstWs).isDirectory()) {
    throw new Error('目标文件夹不存在');
  }

  const srcCfg = persona.readConfig(srcWs);
  const custom = persona.readCustomPersona(srcWs);
  const entries = memory.readEntries(srcWs);
  const quotes = readQuotes(srcWs);

  const report = {
    mode,
    persona: false,
    custom: false,
    memoryAdded: 0,
    memoryTotal: entries.length,
    quotes: false,
    backups: [],
    cleared: false,
  };

  const dir = persona.petDir(dstWs);
  fs.mkdirSync(dir, { recursive: true });

  // 1) 自定义人格：目标已有就先备份，再覆盖
  if (custom) {
    const file = path.join(dir, 'persona.md');
    if (fs.existsSync(file)) {
      const bak = `${file}.bak-${stamp()}`;
      fs.copyFileSync(file, bak);
      report.backups.push(bak);
    }
    persona.writeAtomic(file, custom.endsWith('\n') ? custom : `${custom}\n`);
    report.custom = true;
  }

  // 2) 台词：目标没有才带过去，不覆盖对方自己的台词
  if (quotes) {
    const file = path.join(dir, 'quotes.json');
    if (!fs.existsSync(file)) {
      persona.writeAtomic(file, quotes);
      report.quotes = true;
    }
  }

  // 3) 人格开关与档位写进目标 config，并把人格块落到目标 AGENTS 文件
  persona.writeConfig(dstWs, {
    level: srcCfg.level,
    lastLevel: srcCfg.lastLevel,
    scope: srcCfg.scope,
    memory: srcCfg.memory,
  });
  if (srcCfg.level !== 'off') {
    persona.apply(dstWs, { level: srcCfg.level, scope: srcCfg.scope });
    report.persona = true;
  }

  // 4) 记忆：按日期 + 类型 + 正文去重追加
  if (entries.length) {
    const res = memory.importEntries(dstWs, entries.map((e) => ({
      at: e.at,
      kind: e.kind,
      text: e.text,
    })));
    report.memoryAdded = res.added || 0;
    if (srcCfg.memory) memory.enable(dstWs);
    else memory.sync(dstWs);
  }

  // 5) 搬走：目标写成功后再清源，避免中途失败丢数据
  if (mode === 'move') {
    persona.disable(srcWs);
    memory.clear(srcWs);
    for (const name of PET_FILES) {
      const file = path.join(persona.petDir(srcWs), name);
      try {
        if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      } catch {
        // 单个文件删不掉不影响迁移结果
      }
    }
    report.cleared = true;
  }

  return {
    ok: true,
    mode,
    target: dstWs,
    report,
    status: persona.status(dstWs),
    memory: memory.status(dstWs),
  };
}

/**
 * 清空一个工作区的人格与记忆：关掉人格、删掉自定义人格与记忆文件，
 * 台词（.pet/quotes.json）保留，那是用户自己写的内容。
 */
function clearWorkspace(wsDir) {
  if (!wsDir) throw new Error('没有指定工作区');

  persona.disable(wsDir);
  persona.writeConfig(wsDir, { memory: false });
  try {
    fs.rmSync(path.join(persona.petDir(wsDir), 'persona.md'), { force: true });
  } catch {
    // 已经不存在就算了
  }
  memory.clear(wsDir);

  return { status: persona.status(wsDir), memory: memory.status(wsDir) };
}

module.exports = { migrate, clearWorkspace, sameDir };
