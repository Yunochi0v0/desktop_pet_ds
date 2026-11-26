// =============================================================================
// Prompt Pet · AI 请求层（纯逻辑部分）
//
// 为什么请求要搬到主进程：
//   · 多模型 = 多把 Key。渲染层是沙箱页面，Key 不该出现在页面上下文里；
//   · 供应商地址是用户填的，渲染层 CSP 不可能逐个放行；
//   · 401 / 429 / 超时的文案要统一，不能四份 fetch 各写一遍。
//
// 这个模块不 require('electron')：拼请求体、解析余额、错误映射都能单测。
// 真正的网络请求在 main.js，用这里的纯函数。
// =============================================================================

'use strict';

const R = require('./model-registry');

/** 只允许渲染层覆盖这些字段；model / max_tokens / 鉴权由主进程决定 */
const ALLOWED_BODY_FIELDS = [
  'messages',
  'stream',
  'stop',
  'top_p',
  'presence_penalty',
  'frequency_penalty',
  'response_format',
  'tools',
  'tool_choice',
];

/**
 * 用模型条目 + 渲染层给的对话体，拼出最终请求体。
 *
 * 设计取舍：
 *   · `model` 永远取条目里的，渲染层改不了（避免「切了模型还发旧名字」）；
 *   · `max_tokens` 也取条目（这正是用户要的「按模型改上限」）；
 *   · reasoning 条目不发 temperature —— 推理模型通常拒绝该参数；
 *   · stream 固定 true，桌宠的交互就是流式的。
 */
function buildChatBody(model, input) {
  if (!model || typeof model !== 'object') throw new Error('缺少模型条目');
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const field of ALLOWED_BODY_FIELDS) {
    if (src[field] !== undefined) out[field] = src[field];
  }
  out.model = String(model.model || '');
  const cap = Number(model.maxTokens) || 1600;
  // 允许调用方要更小的额度（记忆整理、槽位解析这类内部请求），
  // 但绝不能超过模型条目的上限 —— 上限是用户按供应商能力设的。
  const asked = Number(src.max_tokens);
  out.max_tokens = Number.isFinite(asked) && asked > 0 ? Math.min(cap, Math.floor(asked)) : cap;
  out.stream = true;

  if (model.reasoning) {
    delete out.temperature;
  } else if (model.temperature !== null && model.temperature !== undefined) {
    out.temperature = Number(model.temperature);
  }

  return out;
}

/**
 * 拼「测试连接」的最小请求体。
 *
 * 和正式聊天刻意分开：不人格、不工具、不带上下文，只验证
 * Base URL / 模型名 / Key 三件事能不能通。token 给 128 是留给推理模型
 * 的思考余量——真实回答哪怕被截断，只要 HTTP 200 就说明链路是通的。
 */
function buildTestBody(model) {
  if (!model || typeof model !== 'object') throw new Error('缺少模型条目');
  const out = {
    model: String(model.model || ''),
    messages: [{ role: 'user', content: '只回复 OK 两个字母，不要解释。' }],
    max_tokens: 128,
    stream: false,
  };
  if (!model.reasoning && model.temperature !== null && model.temperature !== undefined) {
    out.temperature = Number(model.temperature);
  }
  return out;
}

function buildHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${String(apiKey || '')}`,
    Accept: 'text/event-stream',
  };
}

function firstFinite(...values) {
  for (const v of values) {
    // Number(null) === 0、Number('') === 0 —— 不跳过的话「没有余额字段」
    // 会被解析成 0 元，钱包页就会显示「已用完」。
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function deepFind(obj, keys, depth) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
  }
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object') {
      const found = deepFind(value, keys, depth + 1);
      if (found !== null) return found;
    }
  }
  return null;
}

/**
 * 解析余额。不同供应商字段完全不一样，统一成一个数字 + 币种。
 *
 * @param {string} format deepseek | moonshot | zhipu | custom
 * @param {object} json
 * @returns {{ok:boolean, amount:number|null, currency:string, raw:object}}
 */
function parseBalance(format, json) {
  const data = json && typeof json === 'object' ? json : {};
  let amount = null;
  let currency = '';

  if (format === 'deepseek') {
    const info = Array.isArray(data.balance_infos) ? data.balance_infos[0] : null;
    if (info) {
      amount = firstFinite(info.total_balance, info.balance);
      currency = String(info.currency || '');
    }
    if (amount === null) amount = firstFinite(data.total_balance, data.balance);
  } else if (format === 'moonshot') {
    const box = data.data && typeof data.data === 'object' ? data.data : data;
    amount = firstFinite(
      box.available_balance,
      box.availableBalance,
      box.balance,
      box.total_balance
    );
    currency = String(box.currency || data.currency || '');
  } else if (format === 'zhipu') {
    const box = data.data && typeof data.data === 'object' ? data.data : data;
    amount = firstFinite(
      box.balance,
      box.available,
      box.available_balance,
      box.availableBalance,
      box.total
    );
    currency = String(box.currency || data.currency || '');
  } else {
    // 自定义：先按常见字段找，再深搜一层
    const found = deepFind(
      data,
      [
        'total_balance',
        'available_balance',
        'availableBalance',
        'balance',
        'available',
        'amount',
        'credit',
      ],
      0
    );
    amount = firstFinite(found);
    currency = String(
      (data.data && typeof data.data === 'object' && data.data.currency) || data.currency || ''
    );
  }

  if (amount === null) {
    return { ok: false, amount: null, currency, raw: data };
  }
  return { ok: true, amount, currency: currency || (format === 'deepseek' ? 'CNY' : ''), raw: data };
}

/**
 * HTTP 状态 → 给用户看的一句话。
 * 文案统一在表里，不在四个 fetch 里各写一份。
 */
function describeHttpError(status, providerLabel, extra) {
  const name = providerLabel || '供应商';
  const suffix = extra ? `（${extra}）` : '';
  if (status === 401 || status === 403) {
    return `${name} 的 API Key 无效或没有权限${suffix}。去模型中心检查 Key。`;
  }
  if (status === 402) return `${name} 余额不足${suffix}。`;
  if (status === 404) return `${name} 的接口地址或模型名不对${suffix}。`;
  if (status === 429) return `${name} 请求太频繁${suffix}，等几秒再试。`;
  if (status >= 500) return `${name} 服务暂时不可用（${status}）${suffix}。`;
  return `${name} 返回了 ${status}${suffix}。`;
}

/** 网络层错误 → 文案；保留原始 message 便于排查 */
function describeNetworkError(err, providerLabel) {
  const name = providerLabel || '供应商';
  const msg = err && err.message ? String(err.message) : '';
  if (/abort/i.test(msg)) return '已停止生成。';
  if (/timeout|timed out/i.test(msg)) return `连 ${name} 超时了，网络可能不稳。`;
  return `连不上 ${name}${msg ? `（${msg}）` : ''}。检查网络或 Base URL。`;
}

module.exports = {
  ALLOWED_BODY_FIELDS,
  buildChatBody,
  buildTestBody,
  buildHeaders,
  parseBalance,
  describeHttpError,
  describeNetworkError,
  chatUrl: R.chatUrl,
};
