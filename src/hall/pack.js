// =============================================================================
// Prompt Pet · 人格包（第三阶段：迁移）
//
// 只装「内容」，不装「开关状态」。
// 导出后在新目录导入，默认是关闭的 —— 否则复制一个目录就把别人的助手人格
// 也一起复制过去了。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const persona = require('./persona');
const memory = require('./memory');

const FORMAT = 'petpack';
const VERSION = 1;

function build(wsDir, meta = {}) {
  const custom = persona.readText(path.join(persona.petDir(wsDir), 'persona.md')).trim();
  return {
    format: FORMAT,
    version: VERSION,
    createdAt: new Date().toISOString(),
    name: meta.name || path.basename(wsDir) || 'pet',
    persona: custom,
    memory: memory.readEntries(wsDir),
  };
}

function validate(pack) {
  if (!pack || typeof pack !== 'object') throw new Error('人格包为空');
  if (pack.format !== FORMAT) throw new Error('这不是人格包文件');
  if (Number(pack.version) > VERSION) {
    throw new Error(`人格包版本 ${pack.version} 比当前支持的 ${VERSION} 新`);
  }
  return true;
}

function summarize(pack) {
  validate(pack);
  const entries = Array.isArray(pack.memory) ? pack.memory : [];
  return {
    name: String(pack.name || '未命名').slice(0, 60),
    createdAt: String(pack.createdAt || '').slice(0, 32),
    hasPersona: Boolean(pack.persona),
    personaBytes: Buffer.byteLength(String(pack.persona || ''), 'utf8'),
    memoryCount: entries.length,
    sample: entries.slice(0, 3).map((e) => String(e.text || '').slice(0, 80)),
  };
}

/**
 * 导入。人格文本会覆盖 .pet/persona.md（如果包里带），记忆按内容去重后追加。
 * 不改变当前开关状态。
 */
function apply(wsDir, pack, opts = {}) {
  validate(pack);

  const result = { ok: true, personaWritten: false, memoryAdded: 0 };

  if (!fs.existsSync(wsDir)) throw new Error(`目标目录不存在：${wsDir}`);

  if (pack.persona && opts.keepPersona !== true) {
    persona.writeAtomic(
      path.join(persona.petDir(wsDir), 'persona.md'),
      `${String(pack.persona).trim()}\n`,
    );
    result.personaWritten = true;
  }

  const incoming = Array.isArray(pack.memory) ? pack.memory : [];
  if (incoming.length) {
    const existing = new Set(
      memory.readEntries(wsDir).map((e) => `${e.at}|${e.kind}|${e.text}`),
    );
    const lines = [];
    for (const e of incoming) {
      const at = String((e && e.at) || '').slice(0, 32) || '未标注';
      const kind = String((e && e.kind) || '事实').slice(0, 8);
      const text = String((e && e.text) || '').slice(0, 300).trim();
      if (!text) continue;
      const key = `${at}|${kind}|${text}`;
      if (existing.has(key)) continue;
      existing.add(key);
      lines.push(`- [${at}] (${kind}) ${text}`);
    }
    if (lines.length) {
      const lp = memory.logPath(wsDir);
      fs.mkdirSync(path.dirname(lp), { recursive: true });
      fs.appendFileSync(lp, `${lines.join('\n')}\n`, { mode: 0o600 });
      result.memoryAdded = lines.length;
    }
  }

  // 人格块用新的自定义文本重新生成，然后同步记忆摘要
  const cfg = persona.readConfig(wsDir);
  if (cfg.level !== 'off') persona.apply(wsDir, { level: cfg.level, scope: cfg.scope });
  memory.sync(wsDir);

  return {
    ...result,
    status: persona.status(wsDir),
    memory: { count: memory.readEntries(wsDir).length },
  };
}

module.exports = { FORMAT, VERSION, build, validate, summarize, apply };
