// =============================================================================
// Prompt Pet · 工作台职责绑定（Team 模式）
//
// 只管「谁干什么」这一层：把 Lead / Coder / Tester 三个职责绑到角色，并记录
// 每个职责实际派给哪个 DSH 路由。真正的执行编排（派 subagent、状态机）不在这里。
//
// 为什么不直接复用角色的 model 字段：
//   桌宠角色说 deepseek-chat / kimi-k2-0905-preview / glm-4.6，
//   DSH 那边能调的叫 deepseek-flash / kimi-k3 / glm-4-plus —— 两套名字对不上，
//   所以每个职责单独存 provider + model，默认值按角色给一份能对上的。
//
// 文件：<userData>/bindings.json
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const VERSION = 1;
const DUTIES = ['lead', 'coder', 'tester'];
const DUTY_LABELS = { lead: 'Lead', coder: 'Coder', tester: 'Tester' };
const MODES = ['solo', 'team'];

// 角色 -> 默认 DSH 路由。DeepSeek 有两个 provider（账号 / 官方 Key），
// 默认走官方 Key 那份，用户可以在矩阵里改成账号那份。
const DEFAULT_BINDINGS = Object.freeze({
  version: VERSION,
  mode: 'solo',
  bindings: {
    lead: { character: 'ds', provider: 'deepseek-official', model: 'deepseek-flash' },
    coder: { character: 'kimi', provider: 'moonshotai-cn', model: 'kimi-k3' },
    tester: { character: 'glm', provider: 'glm', model: 'glm-4-plus' },
  },
});

const KNOWN_CHARACTERS = ['ds', 'kimi', 'glm'];

// -----------------------------------------------------------------------------
// 基础
// -----------------------------------------------------------------------------
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeAtomic(file, content) {
  ensureDir(path.dirname(file));
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function str(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

// -----------------------------------------------------------------------------
// 读写
// -----------------------------------------------------------------------------
function bindingsPath(userData) {
  return path.join(userData, 'bindings.json');
}

function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = MODES.includes(src.mode) ? src.mode : DEFAULT_BINDINGS.mode;
  const srcBindings = src.bindings && typeof src.bindings === 'object' ? src.bindings : {};
  const bindings = {};

  for (const duty of DUTIES) {
    const def = DEFAULT_BINDINGS.bindings[duty];
    const cur = srcBindings[duty] && typeof srcBindings[duty] === 'object' ? srcBindings[duty] : {};
    bindings[duty] = {
      character: str(cur.character, def.character),
      provider: str(cur.provider, def.provider),
      model: str(cur.model, def.model),
    };
  }

  return { version: VERSION, mode, bindings };
}

function readBindings(userData) {
  const text = readText(bindingsPath(userData));
  if (!text) return clone(DEFAULT_BINDINGS);
  try {
    return normalize(JSON.parse(text));
  } catch {
    // 文件坏了不要连累启动：回到默认值，调用方下次写回就修好了
    return clone(DEFAULT_BINDINGS);
  }
}

function writeBindings(userData, next) {
  const normalized = normalize(next);
  const body = JSON.stringify({ ...normalized, updatedAt: new Date().toISOString() }, null, 2);
  writeAtomic(bindingsPath(userData), `${body}\n`);
  return normalized;
}

// -----------------------------------------------------------------------------
// DSH 侧配置读取（cordis.patch.yml）
//
// 只读两类东西：子智能体模型白名单、provider 列表。不写、不调 DSH 接口，
// 所以 DSH 没连上时预检也能给出「开关没开 / 这条路由不在白名单」这种结论。
// -----------------------------------------------------------------------------
function listProfiles(home) {
  const root = path.join(home, '.dsh', 'profiles');
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  return names
    .map((name) => {
      const file = path.join(root, name, 'cordis.patch.yml');
      let mtime = 0;
      try {
        mtime = fs.statSync(file).mtimeMs;
      } catch {
        return null;
      }
      return { name, file, mtime };
    })
    .filter(Boolean);
}

// 有子智能体白名单的那个 profile 才是工作台在用的；都没有就退到 web
function pickProfile(profiles) {
  const withPolicy = profiles.filter((p) => /subagent-model-selection-settings/.test(readText(p.file)));
  if (withPolicy.length) {
    withPolicy.sort((a, b) => b.mtime - a.mtime);
    return withPolicy[0];
  }
  return profiles.find((p) => p.name === 'web') || profiles[0] || null;
}

function blockOf(text, id) {
  const re = new RegExp(`-\\s*id:\\s*${id}\\b([\\s\\S]*?)(?=\\n-\\s*id:|\\s*$)`);
  const m = re.exec(text);
  return m ? m[1] : '';
}

function parseSubagentPolicy(text) {
  const block = blockOf(text, 'subagent-model-selection-settings');
  if (!block) return { enabled: false, allowedModels: [], present: false };

  const enabled = /\benabled:\s*(true|false)/.exec(block);
  const allowedModels = [];
  const lines = block.split('\n');
  let inList = false;
  let cur = null;

  for (const line of lines) {
    if (/^\s*allowedModels:\s*$/.test(line)) {
      inList = true;
      continue;
    }
    if (!inList) continue;
    // 出了 allowedModels 段（回到 config 的其它键）
    if (/^ {0,4}[A-Za-z][\w-]*:/.test(line) && !/^\s*-\s/.test(line)) break;

    const p = /^\s*-\s*provider:\s*(\S+)/.exec(line);
    if (p) {
      if (cur && cur.provider && cur.model) allowedModels.push(cur);
      cur = { provider: p[1], model: '' };
      continue;
    }
    const m = /^\s*model:\s*(\S+)/.exec(line);
    if (m && cur) cur.model = m[1];
  }
  if (cur && cur.provider && cur.model) allowedModels.push(cur);

  return { enabled: enabled ? enabled[1] === 'true' : false, allowedModels, present: true };
}

// providers: 下缩进 6 空格的键名；apiKeyEnv 缩进 8
function parseProviders(text) {
  const block = blockOf(text, 'llm-pi-ai');
  const out = {};
  if (!block) return out;

  const lines = block.split('\n');
  let inProviders = false;
  let cur = null;

  for (const line of lines) {
    if (/^\s*providers:\s*$/.test(line)) {
      inProviders = true;
      continue;
    }
    if (!inProviders) continue;

    const head = /^ {6}([A-Za-z][\w.-]*):\s*$/.exec(line);
    if (head) {
      if (cur) out[cur.id] = cur;
      cur = { id: head[1], apiKeyEnv: '' };
      continue;
    }
    const env = /^\s*apiKeyEnv:\s*(\S+)/.exec(line);
    if (env && cur) cur.apiKeyEnv = env[1];
    if (/^ {0,4}[A-Za-z][\w-]*:/.test(line) && !/^\s{6,}/.test(line)) {
      inProviders = false;
    }
  }
  if (cur) out[cur.id] = cur;
  return out;
}

// .credentials.yaml 的 refs 段：只取键名，不碰值
function credentialKeys(home) {
  const text = readText(path.join(home, '.dsh', '.credentials.yaml'));
  const out = new Set();
  const idx = text.indexOf('\nrefs:');
  const refs = idx >= 0 ? text.slice(idx) : /^refs:/m.test(text) ? text.slice(text.indexOf('refs:')) : '';
  for (const m of refs.matchAll(/^ {2}([A-Z][A-Z0-9_]+):/gm)) out.add(m[1]);
  return out;
}

function readDshPolicy(home) {
  const profiles = listProfiles(home);
  const profile = pickProfile(profiles);
  if (!profile) {
    return { profile: '', present: false, enabled: false, allowedModels: [], providers: {} };
  }
  const text = readText(profile.file);
  const policy = parseSubagentPolicy(text);
  return {
    profile: profile.name,
    file: profile.file,
    ...policy,
    providers: parseProviders(text),
  };
}

// 某个 provider 有没有 Key：已知 env 名 -> 环境变量或 credentials 里有没有
function hasKey(provider, policy, home) {
  const meta = policy.providers[provider];
  const env = meta && meta.apiKeyEnv;
  if (env) {
    if (process.env[env]) return { ok: true, detail: `环境变量 ${env}` };
    if (credentialKeys(home).has(env)) return { ok: true, detail: `DSH 凭据 ${env}` };
    return { ok: false, detail: `缺 ${env}（环境变量和 DSH 凭据里都没有）` };
  }
  // DeepSeek 两个 provider 来自 DSH 内置 bundle，没有 apiKeyEnv
  if (provider.startsWith('deepseek')) {
    const keys = credentialKeys(home);
    if (keys.has('DEEPSEEK_API_KEY')) return { ok: true, detail: 'DSH 凭据 DEEPSEEK_API_KEY' };
    return { ok: false, detail: '缺 DEEPSEEK_API_KEY' };
  }
  // 自定义 provider：拿不到它的 Key 名，标成未知而不是判失败
  return { ok: true, detail: '由 DSH 自行管理' };
}

function isWritable(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// 预检
//
// 人话版的四条（文档 §8.2）：开关开着、每条路由在白名单、provider 有 Key、工作区可写。
// solo 模式只查工作区 —— 不派子智能体，用不到前三项。
// -----------------------------------------------------------------------------
function checkTeam(options = {}) {
  const home = options.home || process.env.HOME || '';
  const workspace = str(options.workspace, '');
  const bindings = normalize(options.bindings || readBindings(options.userData || ''));
  const policy = readDshPolicy(home);
  const items = [];

  if (!policy.present) {
    items.push({
      id: 'switch',
      ok: false,
      label: '子智能体模型开关',
      detail: policy.file ? `还没配过（${policy.profile}/cordis.patch.yml）` : '找不到 DSH profile 配置',
    });
  } else {
    items.push({
      id: 'switch',
      ok: policy.enabled,
      label: '子智能体模型开关',
      detail: policy.enabled
        ? `已开启（${policy.profile}，允许 ${policy.allowedModels.length} 条路由）`
        : '关闭中 —— Lead 派不了别的模型，三个职责会共用 Lead 的模型',
    });
  }

  if (bindings.mode === 'team') {
    for (const duty of DUTIES) {
      const b = bindings.bindings[duty];
      const hit = policy.allowedModels.some((x) => x.provider === b.provider && x.model === b.model);
      items.push({
        id: `route:${duty}`,
        ok: Boolean(policy.enabled && hit),
        duty,
        label: `${DUTY_LABELS[duty]} · ${b.model}`,
        detail: hit
          ? `${b.provider}/${b.model} 在白名单`
          : `${b.provider}/${b.model} 不在白名单，去 DSH 的子智能体设置里勾上`,
      });
    }

    const seen = new Set();
    for (const duty of DUTIES) {
      const b = bindings.bindings[duty];
      if (seen.has(b.provider)) continue;
      seen.add(b.provider);
      const key = hasKey(b.provider, policy, home);
      items.push({
        id: `key:${b.provider}`,
        ok: key.ok,
        provider: b.provider,
        label: `${b.provider} 的 Key`,
        detail: key.detail,
      });
    }
  }

  // 会话自己的授权表。DSH 只在会话「第一次被 agent 打开」时写这条策略，
  // 老会话永远没有 —— 所以这里单独报，不然用户会以为是白名单没勾。
  if (bindings.mode === 'team' && Array.isArray(options.sessionRoutes)) {
    const routes = options.sessionRoutes;
    const missing = [];
    const seen = new Set();
    for (const duty of DUTIES) {
      const b = bindings.bindings[duty];
      const key = `${b.provider}/${b.model}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!routes.some((x) => x.provider === b.provider && x.model === b.model)) {
        missing.push(`${DUTY_LABELS[duty]} ${key}`);
      }
    }
    items.push({
      id: 'session',
      ok: missing.length === 0,
      label: '这个会话的模型授权',
      detail: missing.length
        ? `${missing.join('、')} 没被这个会话授权 —— 换个新会话再跑（老会话拿不到新授权）`
        : `本会话可用 ${routes.length} 条路由`,
    });
  }

  if (workspace) {
    const ok = isWritable(workspace);
    items.push({
      id: 'workspace',
      ok,
      label: '工作区可写',
      detail: ok ? workspace : `写不进去：${workspace}`,
    });
  }

  return {
    ok: items.every((x) => x.ok),
    mode: bindings.mode,
    profile: policy.profile,
    // 矩阵里的模型下拉直接用这份：只有白名单里的路由才可能真的派出去
    routes: policy.allowedModels,
    items,
  };
}

// -----------------------------------------------------------------------------
// 角色清单：矩阵里第一列的下拉
// 角色来自桌宠内置预置（model-presets.js），这里只给 id / 名字 / 默认模型提示
// -----------------------------------------------------------------------------
function listCharacters() {
  return [
    { id: 'ds', name: 'DS', hint: '蓝发鲸鱼娘' },
    { id: 'kimi', name: 'Kimi', hint: '读书的长笛手' },
    { id: 'glm', name: 'GLM', hint: '懒散的猫' },
  ];
}

module.exports = {
  VERSION,
  DUTIES,
  DUTY_LABELS,
  MODES,
  DEFAULT_BINDINGS,
  KNOWN_CHARACTERS,
  bindingsPath,
  normalize,
  readBindings,
  writeBindings,
  readDshPolicy,
  parseSubagentPolicy,
  parseProviders,
  credentialKeys,
  hasKey,
  isWritable,
  checkTeam,
  listCharacters,
};
