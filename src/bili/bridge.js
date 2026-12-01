'use strict';

// =============================================================================
// R5：工作台只读桥
//
// 只绑 127.0.0.1，只提供 GET /read；没有写路由。
// token 每次启动轮换，落 ~/.dsh/bili-bridge/token（0600）。
// 这里不接触 Cookie：service 的 native 客户端在主进程内部，只把结果交出去。
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');

const BRIDGE_DIR = path.join(os.homedir(), '.dsh', 'bili-bridge');
const ACTIONS = new Set(['search', 'recommend', 'view', 'subtitles', 'comments', 'inbox', 'likes', 'check-dynamic']);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function defaultState(extra) {
  return {
    mode: 'idle',
    command: '',
    actor: '',
    at: 0,
    activeUntil: 0,
    disabled: false,
    disabledReason: '',
    disabledUntil: 0,
    port: 0,
    ...(extra || {}),
  };
}

function readState(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...defaultState(), ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch (err) {
    return defaultState();
  }
}

function writeState(file, patch) {
  const next = { ...readState(file), ...(patch || {}) };
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
  return next;
}

function createReadBridge(options) {
  const opts = options || {};
  const dir = opts.dir || BRIDGE_DIR;
  const statePath = opts.statePath || path.join(dir, 'state.json');
  const tokenPath = opts.tokenPath || path.join(dir, 'token');
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const service = opts.service;
  if (!service || typeof service.readBridge !== 'function') throw new Error('bridge-service-required');

  const token = opts.token || crypto.randomBytes(24).toString('hex');
  const host = opts.host || '127.0.0.1';
  let server = null;
  let port = 0;
  let closed = false;

  function writeToken() {
    ensureDir(dir);
    fs.writeFileSync(tokenPath, token + '\n', { mode: 0o600 });
    try { fs.chmodSync(tokenPath, 0o600); } catch (err) { /* 文件系统不支持就算了 */ }
  }

  function stateNow() {
    return readState(statePath);
  }

  function setDisabled(disabled, reason, untilMs) {
    const next = writeState(statePath, {
      disabled: Boolean(disabled),
      disabledReason: disabled ? String(reason || 'team') : '',
      disabledUntil: disabled ? Number(untilMs) || now() + 2 * 60 * 60 * 1000 : 0,
    });
    return next;
  }

  function isDisabled(state) {
    if (!state.disabled) return false;
    if (state.disabledUntil && state.disabledUntil <= now()) {
      writeState(statePath, { disabled: false, disabledReason: '', disabledUntil: 0 });
      return false;
    }
    return true;
  }

  function send(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(body);
  }

  async function handle(req, res) {
    const hostHeader = String(req.headers.host || '');
    if (hostHeader !== `${host}:${port}` && hostHeader !== `localhost:${port}`) {
      send(res, 403, { ok: false, error: 'bad-host' });
      return;
    }
    const url = new URL(req.url, `http://${host}:${port}`);
    if (req.method !== 'GET') {
      send(res, 404, { ok: false, error: 'not-found' });
      return;
    }
    if (url.pathname === '/health') {
      send(res, 200, { ok: true, at: now() });
      return;
    }
    if (url.pathname !== '/read') {
      send(res, 404, { ok: false, error: 'not-found' });
      return;
    }
    const auth = String(req.headers.authorization || '');
    if (auth !== `Bearer ${token}`) {
      send(res, 401, { ok: false, error: 'token-invalid' });
      return;
    }
    const state = stateNow();
    if (isDisabled(state)) {
      send(res, 403, { ok: false, error: 'TEAM_DISABLED', message: '团队模式下不开放 B 站。' });
      return;
    }
    const action = String(url.searchParams.get('action') || '');
    if (!ACTIONS.has(action)) {
      send(res, 400, { ok: false, error: 'unknown-action', actions: Array.from(ACTIONS) });
      return;
    }
    const params = {};
    for (const [key, value] of url.searchParams.entries()) {
      if (key !== 'action') params[key] = value;
    }
    try {
      // 桥是工作台/团队调用的：一次读超过 15 秒就放弃，别把 agent 的整轮拖住。
      const data = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Object.assign(new Error('read-timeout'), { code: 'read-timeout' })), 15000);
        service.readBridge(action, params, { team: state.mode === 'team' }).then(
          (value) => { clearTimeout(timer); resolve(value); },
          (err) => { clearTimeout(timer); reject(err); }
        );
      });
      const at = now();
      writeState(statePath, {
        // 团队标记不能被一次读请求冲掉：下一次请求还要靠它决定输出上限。
        mode: state.mode === 'team' ? 'team' : 'read',
        command: action,
        actor: String(url.searchParams.get('actor') || 'workbench'),
        at,
        activeUntil: at + 120 * 1000,
        port,
      });
      send(res, 200, { ok: true, action, at, data });
    } catch (err) {
      const message = String(err && err.message ? err.message : 'read-failed');
      const code = err && err.name === 'BiliAuthError' ? 'not-logged-in'
        : err && err.name === 'BiliRiskError' ? 'risk'
          : /missing-keyword|bad-bv|unsupported|unknown-action/.test(message) ? 'bad-request'
            : 'read-failed';
      const status = code === 'not-logged-in' ? 401 : code === 'bad-request' ? 400 : 502;
      send(res, status, { ok: false, error: code, message });
    }
  }

  function start() {
    if (server) return Promise.resolve({ port, token, statePath, tokenPath });
    writeToken();
    server = http.createServer((req, res) => {
      handle(req, res).catch(() => send(res, 500, { ok: false, error: 'internal' }));
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, host, () => {
        port = server.address().port;
        // 重启后上一轮团队/读状态不应残留：团队 run 不会跨进程存活。
        writeState(statePath, {
          mode: 'normal',
          command: '',
          actor: '',
          at: 0,
          activeUntil: 0,
          disabled: false,
          disabledReason: '',
          disabledUntil: 0,
          port,
          tokenPath,
        });
        resolve({ port, token, statePath, tokenPath });
      });
    });
  }

  function stop() {
    closed = true;
    if (!server) return Promise.resolve();
    return new Promise((resolve) => {
      server.close(() => resolve());
      server = null;
    });
  }

  return {
    start,
    stop,
    setDisabled,
    setMode(mode) {
      const next = writeState(statePath, {
        mode: mode === 'team' ? 'team' : 'normal',
        disabled: false,
        disabledReason: '',
        disabledUntil: 0,
      });
      return next;
    },
    stateNow,
    get port() { return port; },
    get token() { return token; },
    get statePath() { return statePath; },
    get tokenPath() { return tokenPath; },
    get closed() { return closed; },
  };
}

function setBridgeDisabled(disabled, reason, untilMs, dir) {
  const base = dir || BRIDGE_DIR;
  ensureDir(base);
  return writeState(path.join(base, 'state.json'), {
    disabled: Boolean(disabled),
    disabledReason: disabled ? String(reason || 'team') : '',
    disabledUntil: disabled ? Number(untilMs) || Date.now() + 2 * 60 * 60 * 1000 : 0,
  });
}

function setBridgeMode(mode, dir) {
  const base = dir || BRIDGE_DIR;
  ensureDir(base);
  return writeState(path.join(base, 'state.json'), {
    mode: mode === 'team' ? 'team' : 'normal',
    disabled: false,
    disabledReason: '',
    disabledUntil: 0,
  });
}

function getBridgeState() {
  return readState(path.join(BRIDGE_DIR, 'state.json'));
}

module.exports = { BRIDGE_DIR, ACTIONS, createReadBridge, readState, writeState, getBridgeState, setBridgeDisabled, setBridgeMode };
