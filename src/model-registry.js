// =============================================================================
// Prompt Pet · 模型注册表（纯逻辑，不碰 electron / 文件系统）
//
// 为什么单独一层：
//   · 渲染进程、主进程、单测都要用同一套「模型条目」定义，不能各写一份；
//   · 校验（必填项、必填立绘）必须能在没有窗口的环境里跑测试；
//   · 预设立绘的回落规则是产品口径（PLAN_MODEL_CENTER §4），写死在一处最安全。
//
// 条目里**永远不存 Key**：Key 走 secret-store，键名 `model:<id>`。
// =============================================================================

'use strict';

const MODEL_FILE_VERSION = 1;

/** 默认模型 ID：旧数据迁移到它，首次启动也用它 */
const DEFAULT_MODEL_ID = 'ds';

/**
 * 供应商预设。只用于填默认 Base URL、默认模型名与余额格式；
 * 用户在条目里可以覆盖任何一项。
 */
const PROVIDERS = {
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    balanceUrl: 'https://api.deepseek.com/user/balance',
    balanceFormat: 'deepseek',
  },
  moonshot: {
    id: 'moonshot',
    label: 'Moonshot（Kimi）',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k3',
    balanceUrl: 'https://api.moonshot.cn/v1/users/me/balance',
    balanceFormat: 'moonshot',
  },
  zhipu: {
    id: 'zhipu',
    label: '智谱（GLM）',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4.6',
    balanceUrl: '',
    balanceFormat: 'zhipu',
  },
  custom: {
    id: 'custom',
    label: '自定义',
    baseUrl: '',
    defaultModel: '',
    balanceUrl: '',
    balanceFormat: 'custom',
  },
};

/** 三档只决定立绘（2026-11-17 用户确认），不再改模型参数 */
const ART_TIERS = ['low', 'high', 'max'];

const ART_TIER_LABEL = {
  low: '轻量',
  high: '标准',
  max: '极致',
};

/**
 * 状态集合。`pot` 就是产品里的「待机」。
 * 轻量档只有 pot 一张；标准 / 极致可从这 7 个状态里挑。
 */
const ART_STATES = ['pot', 'idle', 'sad', 'sleep', 'code', 'panic', 'cheer'];

const ART_STATE_LABEL = {
  pot: '待机',
  idle: '走神',
  sad: '难过',
  sleep: '睡觉',
  code: '专注',
  panic: '慌张',
  cheer: '欢呼',
};

/** 形象模板：只有这三个是「我做过立绘的预设」，其余一律 custom */
const ART_TEMPLATES = ['ds', 'kimi', 'glm', 'custom'];

/** 每档必须有「待机」；轻量只要这一张，标准/极致其余状态可选 */
const REQUIRED_ART = {
  low: ['pot'],
  high: ['pot'],
  max: ['pot'],
};

/** 预设立绘：相对 src/ 的路径。缺失的状态由 resolveArt 回落到同档 pot。 */
const PRESET_ART = {
  ds: {
    low: { pot: './assets/pet-low.png' },
    high: {
      pot: './assets/pet-high.png',
      idle: './assets/pet-idle.png',
      sad: './assets/pet-sad.png',
      sleep: './assets/pet-sleep.png',
      code: './assets/pet-code.png',
      panic: './assets/pet-pot.png',
      cheer: './assets/pet-cheer.png',
    },
    max: {
      pot: './assets/pet-max.png',
      idle: './assets/pet-max-idle.png',
      sad: './assets/pet-max-sad.png',
      sleep: './assets/pet-max-sleep.png',
      code: './assets/pet-max-code.png',
      panic: './assets/pet-max-panic.png',
      cheer: './assets/pet-max-cheer.png',
    },
  },
  kimi: {
    low: { pot: './assets/models/kimi/low-pot.png' },
    // 标准 / 极致各有 待机 + 难过 / 睡觉 / 专注 / 欢呼；
    // 走神两档都已补（high-idle / max-idle，按三视图重画：
    // 手自然垂放，不拿棱镜、不拖彩虹）；慌张两档都没画，按规则回落到同档待机。
    high: {
      pot: './assets/models/kimi/high-pot.png',
      idle: './assets/models/kimi/high-idle.png',
      sad: './assets/models/kimi/high-sad.png',
      sleep: './assets/models/kimi/high-sleep.png',
      code: './assets/models/kimi/high-code.png',
      cheer: './assets/models/kimi/high-cheer.png',
    },
    max: {
      pot: './assets/models/kimi/max-pot.png',
      idle: './assets/models/kimi/max-idle.png',
      sad: './assets/models/kimi/max-sad.png',
      sleep: './assets/models/kimi/max-sleep.png',
      code: './assets/models/kimi/max-code.png',
      cheer: './assets/models/kimi/max-cheer.png',
    },
  },
  // GLM：标准 / 极致两档的走神都已补（high-idle / max-idle）；
  // 慌张仍未画，按规则回落到同档待机。
  glm: {
    low: { pot: './assets/models/glm/low-pot.png' },
    high: {
      pot: './assets/models/glm/high-pot.png',
      idle: './assets/models/glm/high-idle.png',
      sad: './assets/models/glm/high-sad.png',
      sleep: './assets/models/glm/high-sleep.png',
      code: './assets/models/glm/high-code.png',
      cheer: './assets/models/glm/high-cheer.png',
    },
    max: {
      pot: './assets/models/glm/max-pot.png',
      idle: './assets/models/glm/max-idle.png',
      sad: './assets/models/glm/max-sad.png',
      sleep: './assets/models/glm/max-sleep.png',
      code: './assets/models/glm/max-code.png',
      cheer: './assets/models/glm/max-cheer.png',
    },
  },
};

/** 新条目的默认值：DS 条目按旧版本的「标准」档行为起步 */
const DEFAULT_LIMITS = {
  maxTokens: 1600,
  minTokens: 1,
  maxTokensCeiling: 200000,
};

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 离线台词的桶。和 DS 的 offline-persona 同名，渲染层可以直接复用挑句逻辑。
 * `eggs` 不是桶，是关键词彩蛋：命中键就走对应台词。
 */
const OFFLINE_BUCKETS = [
  'first',
  'morning',
  'afternoon',
  'night',
  'low',
  'high',
  'praise',
  'insult',
  'thanks',
  'work',
  'fallback',
];

const OFFLINE_MAX_PER_BUCKET = 12;
const OFFLINE_MAX_TOTAL = 96;
const OFFLINE_MAX_LINE = 160;
const OFFLINE_MAX_EGG_KEYS = 12;
const OFFLINE_MAX_EGG_LINES = 6;
const OFFLINE_MAX_EGG_KEY = 16;

function cleanLineList(list, max) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    const text = String(item == null ? '' : item).trim().slice(0, OFFLINE_MAX_LINE);
    if (!text) continue;
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * 离线台词两种写法：
 *   · 数组   —— 平铺，随机复用（旧格式，兼容）；
 *   · 对象   —— 分桶 + `eggs` 关键词彩蛋（预置 Kimi / GLM 用这个）。
 * 返回类型保持输入的形状，渲染层靠 Array.isArray 分支。
 */
function normalizeOffline(input) {
  if (Array.isArray(input)) {
    return cleanLineList(input, 24);
  }
  if (!isPlainObject(input)) return [];

  const out = {};
  let total = 0;
  for (const key of OFFLINE_BUCKETS) {
    if (!Array.isArray(input[key])) continue;
    const lines = cleanLineList(input[key], OFFLINE_MAX_PER_BUCKET);
    if (!lines.length) continue;
    if (total >= OFFLINE_MAX_TOTAL) break;
    const room = OFFLINE_MAX_TOTAL - total;
    const kept = lines.slice(0, Math.min(lines.length, room));
    out[key] = kept;
    total += kept.length;
  }

  if (isPlainObject(input.eggs)) {
    const eggs = {};
    let keys = 0;
    for (const rawKey of Object.keys(input.eggs)) {
      if (keys >= OFFLINE_MAX_EGG_KEYS) break;
      const key = String(rawKey || '').trim().slice(0, OFFLINE_MAX_EGG_KEY);
      // 中文单字（猫 / 书）是有意义的彩蛋；ASCII 单字符太容易误触，直接丢
      if (!key || (key.length < 2 && !/[\u4e00-\u9fa5]/.test(key))) continue;
      const lines = cleanLineList(input.eggs[rawKey], OFFLINE_MAX_EGG_LINES);
      if (!lines.length) continue;
      eggs[key] = lines;
      keys += 1;
    }
    if (Object.keys(eggs).length) out.eggs = eggs;
  }

  return Object.keys(out).length ? out : [];
}

/** 去掉尾部斜杠，拼路径时不会出现 `//chat/completions` */
function trimBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/** 请求地址：所有 OpenAI 兼容供应商都用 `<base>/chat/completions` */
function chatUrl(model) {
  const base = trimBaseUrl(model && model.baseUrl);
  return base ? `${base}/chat/completions` : '';
}

/** 运行时键的命名空间：`model:<id>:<key>` */
function namespaceKey(modelId, key) {
  const id = String(modelId || DEFAULT_MODEL_ID);
  return `model:${id}:${String(key)}`;
}

/** 从命名空间键反解出模型 ID；不是命名空间键时返回 '' */
function modelIdFromKey(key) {
  const m = /^model:([^:]+):/.exec(String(key || ''));
  return m ? m[1] : '';
}

/** 哪些键属于「这个模型自己的东西」——其余键是全机器共用的现场 */
const SCOPED_KEYS = new Set([
  'chat_history',
  'favor',
  'pet_mood',
  'pet_last_seen',
  'pet_episodes',
  'pet_profile',
  'pet_todos',
  'pet_offline_used',
  'pet_offline_turns',
  'pet_offline_hint',
  'pet_daily',
  'pet_daily_prev',
  'pet_summary_invited',
  'pet_game_streak',
  'pet_corrections',
  'pet_privacy_ok',
]);

function isScopedKey(key) {
  return SCOPED_KEYS.has(String(key || ''));
}

/** 生成一个稳定、可读、不撞车的模型 ID */
function createModelId(now, salt) {
  const ts = Math.max(0, Number(now) || Date.now()).toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  const extra = salt ? String(salt).replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase() : '';
  return `m_${ts}_${extra}${rand}`.slice(0, 40);
}

/**
 * 规范化一个条目：补默认值、截断非法类型。
 * 不做校验（校验是 validateModel 的事），保证「读到的旧文件也能用」。
 */

function normalizeInterestList(raw, max) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const text = String(item == null ? '' : item)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

function normalizeInterests(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    like: normalizeInterestList(src.like, 12),
    dislike: normalizeInterestList(src.dislike, 12),
    keywords: normalizeInterestList(src.keywords, 12),
  };
}

function normalizeModel(raw, fallbackId) {
  const input = isPlainObject(raw) ? raw : {};
  const providerId = PROVIDERS[input.provider] ? input.provider : 'custom';
  const provider = PROVIDERS[providerId];

  const artTemplate = ART_TEMPLATES.includes(input.artTemplate)
    ? input.artTemplate
    : 'ds';

  const art = { low: {}, high: {}, max: {} };
  if (isPlainObject(input.art)) {
    for (const tier of ART_TIERS) {
      const pack = input.art[tier];
      if (!isPlainObject(pack)) continue;
      for (const state of ART_STATES) {
        const file = pack[state];
        if (typeof file === 'string' && file.trim()) {
          // 只接受纯文件名：绝不让条目里出现 `../` 或绝对路径
          const safe = file.trim().split(/[\\/]/).pop();
          if (safe && safe !== '.' && safe !== '..') art[tier][state] = safe;
        }
      }
    }
  }

  const maxTokens = Number(input.maxTokens);
  const temperature = input.temperature;

  return {
    id: String(input.id || fallbackId || '').trim() || createModelId(Date.now()),
    name: String(input.name || '').trim() || '未命名模型',
    provider: providerId,
    providerLabel: String(input.providerLabel || provider.label || providerId),
    model: String(input.model || '').trim(),
    maxTokens:
      Number.isFinite(maxTokens) && maxTokens > 0
        ? Math.floor(maxTokens)
        : DEFAULT_LIMITS.maxTokens,
    temperature:
      temperature === null || temperature === '' || temperature === undefined
        ? null
        : Number.isFinite(Number(temperature))
        ? Number(temperature)
        : null,
    reasoning: input.reasoning === true,
    // 人格文本：这个模型自己的「她是谁」。留空 = 沿用桌宠现有 SYSTEM_PROMPT。
    // 上限 8000 字：够写完整人设，又不至于把 state.json / models.json 撑爆。
    persona: typeof input.persona === 'string' ? input.persona.slice(0, 8000) : '',
    // 兴趣：只属于这个模型，日常聊天与 B 站选片都读它
    interests: normalizeInterests(input.interests),
    // 用户是否动过人格：模型中心据此决定还藏不藏内置文本
    personaEdited: input.personaEdited === true,
    // 没配 Key 时的离线台词（可选）。为空就走桌宠内置的 DS 台词库，
    // 所以 DS 不需要填；Kimi / GLM 各带几句，切过去也不出戏。
    offline: normalizeOffline(input.offline),
    baseUrl: trimBaseUrl(input.baseUrl || provider.baseUrl),
    balanceUrl: String(input.balanceUrl || provider.balanceUrl || '').trim(),
    balanceFormat: String(input.balanceFormat || provider.balanceFormat || 'custom'),
    artTemplate,
    art,
    createdAt: Number(input.createdAt) || Date.now(),
    updatedAt: Number(input.updatedAt) || Date.now(),
  };
}

/**
 * 校验一个条目。
 * @returns {{ok: boolean, errors: Array<{field: string, message: string}>}}
 */
function validateModel(raw) {
  const input = isPlainObject(raw) ? raw : {};
  const model = normalizeModel(input);
  const errors = [];

  // 名称 / 模型 ID 必须看「用户填了什么」：normalize 会补默认值，
  // 拿补过的值来校验，空字段就会静默通过。
  if (!String(input.name == null ? '' : input.name).trim()) {
    errors.push({ field: 'name', message: '模型名称不能为空' });
  }
  if (!String(input.model == null ? '' : input.model).trim()) {
    errors.push({ field: 'model', message: '模型 ID 不能为空' });
  }
  if (!model.baseUrl) errors.push({ field: 'baseUrl', message: 'Base URL 不能为空' });
  if (model.baseUrl && !/^https?:\/\//i.test(model.baseUrl)) {
    errors.push({ field: 'baseUrl', message: 'Base URL 必须以 http:// 或 https:// 开头' });
  }
  if (model.balanceUrl && !/^https?:\/\//i.test(model.balanceUrl)) {
    errors.push({ field: 'balanceUrl', message: '余额接口地址必须以 http:// 或 https:// 开头' });
  }

  if (input.temperature !== undefined && input.temperature !== null && input.temperature !== '') {
    const temp = Number(input.temperature);
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      errors.push({ field: 'temperature', message: '温度必须在 0—2 之间（留空用默认）' });
    }
  }

  // token 同理：用户明确填了 0 / 负数 / 字符串脏值时拦下，不偷偷换成默认值
  const rawTokens = input.maxTokens;
  const userSetTokens = rawTokens !== undefined && rawTokens !== null && rawTokens !== '';
  const tokenNum = Number(rawTokens);
  const tokensOutOfRange =
    userSetTokens &&
    (!Number.isFinite(tokenNum) ||
      tokenNum < DEFAULT_LIMITS.minTokens ||
      tokenNum > DEFAULT_LIMITS.maxTokensCeiling);
  if (tokensOutOfRange) {
    errors.push({
      field: 'maxTokens',
      message: `最大输出 token 必须在 ${DEFAULT_LIMITS.minTokens}—${DEFAULT_LIMITS.maxTokensCeiling} 之间`,
    });
  }
  if (!ART_TEMPLATES.includes(model.artTemplate)) {
    errors.push({ field: 'artTemplate', message: '形象模板不合法' });
  }

  // 只有「自定义形象」才强制三张必填；选 DS/Kimi/GLM 时用预设立绘
  if (model.artTemplate === 'custom') {
    for (const tier of ART_TIERS) {
      for (const state of REQUIRED_ART[tier]) {
        if (!model.art[tier] || !model.art[tier][state]) {
          errors.push({
            field: `art.${tier}.${state}`,
            message: `自定义形象必须提供「${ART_TIER_LABEL[tier]}-${ART_STATE_LABEL[state]}」`,
          });
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * 解析某个模型在某档某状态下该显示哪张图。
 *
 * 回落顺序（PLAN_MODEL_CENTER §4）：
 *   1. 自定义形象 → 同档该状态图；
 *   2. 同档待机图；
 *   3. 整个自定义档为空 → DS 的同档同状态；
 *   4. DS 同档待机；
 *   5. DS 轻量（终极兜底，保证永远有一张）。
 *
 * @param {object} model 已 normalize 的条目
 * @param {'low'|'high'|'max'} tier
 * @param {string} state
 * @param {{fileUrl?: (modelId: string, fileName: string) => string}} [hooks]
 * @returns {string} 可直接放进 <img src> 的地址；解析不到时返回 ''
 */
function resolveArt(model, tier, state, hooks) {
  const t = ART_TIERS.includes(tier) ? tier : 'high';
  const s = ART_STATES.includes(state) ? state : 'pot';
  const m = isPlainObject(model) ? model : {};
  const template = ART_TEMPLATES.includes(m.artTemplate) ? m.artTemplate : 'ds';

  if (template === 'custom') {
    const pack = isPlainObject(m.art) && isPlainObject(m.art[t]) ? m.art[t] : {};
    const file = pack[s] || pack.pot;
    if (file) {
      const toUrl =
        hooks && typeof hooks.fileUrl === 'function'
          ? hooks.fileUrl
          : (id, name) => `./models-art/${id}/${name}`;
      return toUrl(m.id, file);
    }
    // 选了自定义却一张都没传：回落 DS（用户口径）
  }

  const preset = PRESET_ART[template === 'custom' ? 'ds' : template];
  const pack = preset && preset[t] ? preset[t] : null;
  if (pack) {
    if (pack[s]) return pack[s];
    if (pack.pot) return pack.pot;
  }
  const ds = PRESET_ART.ds;
  if (ds[t] && ds[t][s]) return ds[t][s];
  if (ds[t] && ds[t].pot) return ds[t].pot;
  return ds.low.pot;
}

/** 某一档的必填项清单（给 UI 标红用） */
function requiredArt(tier) {
  return (REQUIRED_ART[tier] || []).slice();
}

/** 条目对外展示用：不把 art 的绝对路径带出去 */
function publicModel(model) {
  const m = normalizeModel(model);
  return {
    ...m,
    chatUrl: chatUrl(m),
    artResolved: {
      low: resolveArt(m, 'low', 'pot'),
      high: {
        pot: resolveArt(m, 'high', 'pot'),
        idle: resolveArt(m, 'high', 'idle'),
        sad: resolveArt(m, 'high', 'sad'),
        sleep: resolveArt(m, 'high', 'sleep'),
        code: resolveArt(m, 'high', 'code'),
        panic: resolveArt(m, 'high', 'panic'),
        cheer: resolveArt(m, 'high', 'cheer'),
      },
      max: {
        pot: resolveArt(m, 'max', 'pot'),
        idle: resolveArt(m, 'max', 'idle'),
        sad: resolveArt(m, 'max', 'sad'),
        sleep: resolveArt(m, 'max', 'sleep'),
        code: resolveArt(m, 'max', 'code'),
        panic: resolveArt(m, 'max', 'panic'),
        cheer: resolveArt(m, 'max', 'cheer'),
      },
    },
  };
}

/**
 * 首次启动 / 旧数据迁移用的内置 DS 条目。
 * maxTokens 取旧版本「标准」档的 1600，行为不回退。
 */
function createDefaultModel(now) {
  const at = Number(now) || Date.now();
  return normalizeModel(
    {
      id: DEFAULT_MODEL_ID,
      name: 'DeepSeek',
      provider: 'deepseek',
      providerLabel: 'DeepSeek',
      model: 'deepseek-chat',
      maxTokens: 1600,
      temperature: 0.35,
      reasoning: false,
      artTemplate: 'ds',
      createdAt: at,
      updatedAt: at,
    },
    DEFAULT_MODEL_ID
  );
}

/** 内置的三家模板条目（供「加入新模型」快速填充，不直接落盘） */
function templateFor(providerId) {
  const p = PROVIDERS[providerId] || PROVIDERS.custom;
  return {
    provider: p.id,
    providerLabel: p.label,
    baseUrl: p.baseUrl,
    model: p.defaultModel,
    maxTokens: DEFAULT_LIMITS.maxTokens,
    temperature: 0.35,
    balanceUrl: p.balanceUrl,
    balanceFormat: p.balanceFormat,
    artTemplate:
      p.id === 'moonshot' ? 'kimi' : p.id === 'zhipu' ? 'glm' : 'ds',
  };
}

module.exports = {
  normalizeInterests,
  OFFLINE_BUCKETS,
  normalizeOffline,
  MODEL_FILE_VERSION,
  DEFAULT_MODEL_ID,
  PROVIDERS,
  ART_TIERS,
  ART_TIER_LABEL,
  ART_STATES,
  ART_STATE_LABEL,
  ART_TEMPLATES,
  REQUIRED_ART,
  PRESET_ART,
  DEFAULT_LIMITS,
  SCOPED_KEYS,
  isScopedKey,
  namespaceKey,
  modelIdFromKey,
  createModelId,
  normalizeModel,
  validateModel,
  resolveArt,
  requiredArt,
  publicModel,
  createDefaultModel,
  templateFor,
  chatUrl,
  trimBaseUrl,
};
