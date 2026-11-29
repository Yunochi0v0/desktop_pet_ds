// QQ 邮箱 IMAP：只读连接、列收件箱、取最近邮件。
// 这里不存凭据，也不碰 secret.bin —— 凭据的读写留在 main.js，方便复用现有加密。
'use strict';

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');

const QQ_HOST = 'imap.qq.com';
const QQ_PORT = 993;

// 首发 QQ；163 与 iCloud 只是换 host，认证方式一样（授权码 / App 专用密码）。
const PROVIDERS = {
  qq: { host: 'imap.qq.com', port: 993, label: 'QQ 邮箱' },
  '163': { host: 'imap.163.com', port: 993, label: '163 邮箱' },
  icloud: { host: 'imap.mail.me.com', port: 993, label: 'iCloud 邮箱' },
  custom: { host: '', port: 993, label: '学校 / 其他邮箱' },
};

const ERR_TEXT = {
  auth: '授权码不对，或 IMAP 服务没开',
  network: '连不上服务器，检查网络',
  tls: '加密握手失败，换个网络再试',
  folder: '找不到收件箱',
  host: '填一下邮箱服务器的 IMAP 地址，比如 imap.xxx.edu.cn',
  rate: '试太频繁，等一分钟',
  io: '本地存不下凭据',
};

function textFor(code) {
  return ERR_TEXT[code] || '连接失败，稍后再试';
}

/** 把底层错误翻译成有限几个中文错误码，不把堆栈带给渲染层。 */
function classifyError(err) {
  const msg = String((err && (err.responseText || err.message)) || '').toLowerCase();
  if (/auth|login|password|credential|invalid user|授权/.test(msg)) return 'auth';
  if (/tls|ssl|certificate|handshake/.test(msg)) return 'tls';
  if (/timeout|econnrefused|enotfound|eai_again|network|socket/.test(msg)) return 'network';
  if (/rate|too many|throttle/.test(msg)) return 'rate';
  if (/folder|mailbox|no such/.test(msg)) return 'folder';
  return 'network';
}

/** 只留主机名：允许 imap.xxx.edu.cn，去掉协议/路径/空格。 */
function cleanHost(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase();
  if (!raw) return '';
  const host = raw.replace(/^imaps?:\/\//, '').split('/')[0].split('@').pop();
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host) ? host : '';
}

function normalizeConfig(cfg) {
  const c = cfg || {};
  const user = String(c.user == null ? '' : c.user).trim();
  const pass = String(c.pass == null ? '' : c.pass).replace(/\s+/g, '');
  const days = Math.max(1, Math.min(30, Number(c.days) || 7));
  const provider = PROVIDERS[c.provider] ? c.provider : 'qq';
  const preset = PROVIDERS[provider];
  const host = provider === 'custom' ? cleanHost(c.host) : preset.host;
  return {
    host: host,
    port: preset.port,
    secure: true,
    provider: provider,
    user: user,
    pass: pass,
    days: days,
  };
}

/** 只做语法层校验，能不能连要等 testConnection。 */
function validateConfig(cfg) {
  const c = normalizeConfig(cfg);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.user)) return { ok: false, code: 'address' };
  if (!c.host) return { ok: false, code: 'host' };
  if (c.pass.length < 8) return { ok: false, code: 'auth' };
  return { ok: true, config: c };
}

function makeClient(cfg) {
  return new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
    emitLogs: false,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });
}

async function withClient(cfg, fn) {
  const client = makeClient(cfg);
  try {
    await client.connect();
    return await fn(client);
  } finally {
    try {
      await client.logout();
    } catch (err) {
      /* 已经断了就算了 */
    }
  }
}

/** 测试连接：只列一下收件箱，不读任何邮件。 */
async function testConnection(cfg) {
  const v = validateConfig(cfg);
  if (!v.ok) return { ok: false, code: v.code, message: textFor(v.code) };
  try {
    const total = await withClient(v.config, async (client) => {
      const lock = await client.getMailboxLock('INBOX');
      try {
        return client.mailbox && Number(client.mailbox.exists) || 0;
      } finally {
        lock.release();
      }
    });
    return { ok: true, total: total, message: '连上了，收件箱里有 ' + total + ' 封' };
  } catch (err) {
    const code = classifyError(err);
    return { ok: false, code: code, message: textFor(code) };
  }
}

/**
 * 取最近的邮件（默认只看收件箱、最近 N 天、最多 20 封）。
 * 返回的正文截到 600 字，给后面的提炼用；这里不写盘。
 */
async function fetchRecent(cfg, options) {
  const v = validateConfig(cfg);
  if (!v.ok) return { ok: false, code: v.code, message: textFor(v.code) };
  const opts = options || {};
  const limit = Math.max(1, Math.min(20, Number(opts.limit) || 12));
  const since = new Date(Date.now() - v.config.days * 86400000);
  try {
    const messages = await withClient(v.config, async (client) => {
      const out = [];
      const lock = await client.getMailboxLock('INBOX');
      try {
        // 读最近 N 天，不只看未读：多数人的收件箱读过了，只筛未读会永远是 0。
        // 重复由草稿去重（标题 / 已有待办）兜住，不用 seen 过滤。
        const uids = await client.search({ since: since }, { uid: true });
        const take = (Array.isArray(uids) ? uids : []).slice(-limit);
        for (const uid of take) {
          const msg = await client.fetchOne(uid, { envelope: true, source: true, internalDate: true }, { uid: true });
          if (!msg) continue;
          let text = '';
          let subject = (msg.envelope && msg.envelope.subject) || '';
          let from = '';
          const addr = msg.envelope && Array.isArray(msg.envelope.from) && msg.envelope.from[0];
          if (addr) from = String(addr.name || addr.address || '');
          try {
            const parsed = await simpleParser(msg.source);
            subject = parsed.subject || subject;
            if (parsed.from && parsed.from.text) from = parsed.from.text;
            text = String(parsed.text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
          } catch (err) {
            text = '';
          }
          out.push({
            uid: uid,
            subject: String(subject).slice(0, 120),
            from: from.slice(0, 60),
            date: msg.internalDate ? new Date(msg.internalDate).toISOString() : new Date().toISOString(),
            text: text,
          });
        }
      } finally {
        lock.release();
      }
      return out;
    });
    return { ok: true, messages: messages, days: v.config.days };
  } catch (err) {
    const code = classifyError(err);
    return { ok: false, code: code, message: textFor(code) };
  }
}

function providerLabel(provider) {
  return (PROVIDERS[provider] || PROVIDERS.qq).label;
}

/** 邮箱地址掩码：12***@qq.com */
function maskAddress(user) {
  const s = String(user || '');
  const at = s.indexOf('@');
  if (at <= 0) return s;
  const name = s.slice(0, at);
  const keep = name.slice(0, Math.min(2, name.length));
  return keep + '***' + s.slice(at);
}

module.exports = {
  QQ_HOST,
  QQ_PORT,
  PROVIDERS,
  providerLabel,
  ERR_TEXT,
  textFor,
  classifyError,
  normalizeConfig,
  validateConfig,
  testConnection,
  fetchRecent,
  maskAddress,
};
