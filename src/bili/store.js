'use strict';

// =============================================================================
// B 站接入 · 本地存储
//
// 文件都在 userData 下：
//   bili-settings.json          开关、时间窗、限额、角色名
//   bili-history.<modelId>.json 每个模型自己的观看/评论/动态（互不可见）
//   bili-events-<modelId>.jsonl 面板活动流（按模型分文件）
//   bili-public.json            跨模型公开账本（P3 用）
//   bili-inbox.json             回复收件箱（P3 用）
//
// 不 require('electron')：路径由外面注入，单测直接跑临时目录。
// =============================================================================

const fs = require('node:fs');
const path = require('node:path');

const C = require('./config');

function readJson(file, fallback) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : fallback;
  } catch (err) {
    return fallback;
  }
}

function writeJsonAtomic(file, payload) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  try {
    fs.chmodSync(tmp, 0o600);
  } catch (err) {
    /* Windows 忽略 */
  }
  fs.renameSync(tmp, file);
}

function trimList(list, max) {
  return Array.isArray(list) ? list.slice(-max) : [];
}

function createBiliStore(options) {
  const opts = options || {};
  const userDataDir = String(opts.userDataDir || '.');
  const now = typeof opts.now === 'function' ? opts.now : Date.now;

  const settingsFile = path.join(userDataDir, 'bili-settings.json');
  const publicFile = path.join(userDataDir, 'bili-public.json');
  const inboxFile = path.join(userDataDir, 'bili-inbox.json');
  const wakeFile = path.join(userDataDir, 'bili-wake.json');

  function historyFile(modelId) {
    return path.join(userDataDir, `bili-history.${modelId}.json`);
  }

  function eventsFile(modelId) {
    return path.join(userDataDir, `bili-events-${modelId}.jsonl`);
  }

  function readSettings() {
    return C.normalizeSettings(readJson(settingsFile, {}));
  }

  function writeSettings(patch) {
    const next = C.normalizeSettings({ ...readSettings(), ...(patch || {}) });
    writeJsonAtomic(settingsFile, next);
    return next;
  }

  function readHistory(modelId) {
    const raw = readJson(historyFile(modelId), null);
    return C.ensureToday(raw || C.emptyHistory(), now());
  }

  function writeHistory(modelId, history) {
    const next = C.ensureToday(history, now());
    writeJsonAtomic(historyFile(modelId), next);
    return next;
  }

  /**
   * 记一条观看。同一天同一 BV 不重复计数，但可以更新标题/摘要。
   * @returns {{history: object, added: boolean, entry: object|null}}
   */
  function recordWatch(modelId, video) {
    const h = readHistory(modelId);
    const bv = String((video && video.bv) || '').trim();
    if (!bv) return { history: h, added: false, entry: null };
    const entry = {
      bv,
      title: String(video.title || '').slice(0, 200),
      up: String(video.up || '').slice(0, 100),
      summary: String(video.summary || '').slice(0, 800),
      subtitleCount: Math.max(0, Number(video.subtitleCount) || 0),
      commentCount: Math.max(0, Number(video.commentCount) || 0),
      danmakuCount: Math.max(0, Number(video.danmakuCount) || 0),
      at: Number(video.at) || now(),
    };
    const index = h.videos.findIndex((item) => item && item.bv === bv);
    let added = false;
    if (index >= 0) {
      h.videos[index] = { ...h.videos[index], ...entry };
    } else {
      h.videos.push(entry);
      added = true;
      h.counts.videos += 1;
    }
    h.videos = trimList(h.videos, 200);
    writeJsonAtomic(historyFile(modelId), h);
    return { history: h, added, entry };
  }

  /** 记一条自己发出去的评论/回复；调用前服务层已做限额与去重。 */
  function recordComment(modelId, comment) {
    const h = readHistory(modelId);
    const entry = {
      bv: String((comment && comment.bv) || '').slice(0, 20),
      oid: String((comment && comment.oid) || '').slice(0, 40),
      rpid: String((comment && comment.rpid) || '').slice(0, 40),
      text: String((comment && comment.text) || '').slice(0, 500),
      root: String((comment && comment.root) || '').slice(0, 40),
      parent: String((comment && comment.parent) || '').slice(0, 40),
      type: Number(comment && comment.type) || 1,
      contentAuthorModelId: (comment && comment.contentAuthorModelId) || '',
      replyAuthorModelId: (comment && comment.replyAuthorModelId) || modelId,
      at: Number(comment && comment.at) || now(),
    };
    h.comments = trimList([...h.comments, entry], 200);
    h.counts.comments += 1;
    writeJsonAtomic(historyFile(modelId), h);
    return { history: h, entry };
  }

  /** 记一条自己发出去的动态。 */
  function recordDynamic(modelId, dynamic) {
    const h = readHistory(modelId);
    const entry = {
      dynId: String((dynamic && dynamic.dynId) || '').slice(0, 40),
      text: String((dynamic && dynamic.text) || '').slice(0, 500),
      at: Number(dynamic && dynamic.at) || now(),
    };
    h.dynamics = trimList([...h.dynamics, entry], 200);
    h.counts.dynamics += 1;
    writeJsonAtomic(historyFile(modelId), h);
    return { history: h, entry };
  }

  /** 撤回成功后把本地列表里的那条划掉；计数不回收（那一次确实发过）。 */
  function removeAction(modelId, match) {
    const h = readHistory(modelId);
    const key = String((match && match.key) || '');
    const value = String((match && match.value) || '');
    const field = key === 'rpid' ? 'comments' : 'dynamics';
    const idField = key === 'rpid' ? 'rpid' : 'dynId';
    const before = h[field].length;
    h[field] = h[field].filter((item) => !item || String(item[idField]) !== value);
    if (h[field].length !== before) writeJsonAtomic(historyFile(modelId), h);
    return { history: h, removed: h[field].length !== before };
  }

  function writePublic(book) {
    const next = { actions: trimList((book && book.actions) || [], 300) };
    writeJsonAtomic(publicFile, next);
    return next;
  }

  function appendEvent(modelId, event) {
    const entry = {
      ...event,
      modelId,
      at: Number(event && event.at) || now(),
    };
    const file = eventsFile(modelId);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
    return entry;
  }

  function readEvents(modelId, limit) {
    const max = Math.max(1, Number(limit) || 50);
    let lines = [];
    try {
      lines = fs.readFileSync(eventsFile(modelId), 'utf8').split('\n').filter(Boolean);
    } catch (err) {
      return [];
    }
    const out = [];
    for (let i = lines.length - 1; i >= 0 && out.length < max; i -= 1) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed && typeof parsed === 'object') out.push(parsed);
      } catch (err) {
        /* 坏行跳过，不让一行截断整条活动流 */
      }
    }
    return out;
  }

  function readPublic() {
    const raw = readJson(publicFile, null);
    return Array.isArray(raw && raw.actions) ? raw : { actions: [] };
  }

  function appendPublic(action) {
    const book = readPublic();
    book.actions.push({ ...action, at: Number(action && action.at) || now() });
    book.actions = trimList(book.actions, 300);
    writeJsonAtomic(publicFile, book);
    return book;
  }

  function readInbox() {
    const raw = readJson(inboxFile, null);
    return Array.isArray(raw && raw.items) ? raw : { items: [] };
  }

  function readWake() {
    const raw = readJson(wakeFile, null);
    return {
      fired: Array.isArray(raw && raw.fired) ? raw.fired.slice(-40) : [],
      muteDay: raw && typeof raw.muteDay === 'string' ? raw.muteDay : '',
      lastOutcome: raw && typeof raw.lastOutcome === 'string' ? raw.lastOutcome : '',
    };
  }

  function writeWake(patch) {
    const prev = readWake();
    const next = { ...prev, ...(patch || {}) };
    writeJsonAtomic(wakeFile, next);
    return next;
  }

  function writeInbox(inbox) {
    writeJsonAtomic(inboxFile, {
      items: trimList(inbox && inbox.items, 100),
    });
  }

  return {
    userDataDir,
    settingsFile,
    readSettings,
    writeSettings,
    readHistory,
    writeHistory,
    recordWatch,
    recordComment,
    recordDynamic,
    removeAction,
    writePublic,
    appendEvent,
    readEvents,
    readPublic,
    appendPublic,
    readInbox,
    writeInbox,
    readWake,
    writeWake,
    wakeFile,
    historyFile,
    eventsFile,
  };
}

module.exports = { createBiliStore };
