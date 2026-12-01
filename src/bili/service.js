'use strict';

// =============================================================================
// B 站接入 · 主进程服务（R4 起只走原生客户端）
//
// 职责：
//   · 读/写 bili-settings.json；
//   · 组织一次「让她看一条」（native）；
//   · 给面板和设置页提供同一份快照。
//
// 不读取插件目录、不执行外部脚本；凭据只由主进程持有。
// =============================================================================

const C = require('./config');
const { createBiliStore } = require('./store');
const S = require('./schedule');
const D = require('./digest');
const { createVideoClient } = require('./client/video');
const { createWriteClient } = require('./client/write');
const { createInboxClient } = require('./client/inbox');

function text(value, max) {
  return String(value == null ? '' : value)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max || 200);
}

function createBiliService(options) {
  const opts = options || {};
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const store = createBiliStore({ userDataDir: opts.userDataDir, now });
  const native = opts.native || (opts.http ? createVideoClient({ http: opts.http }) : null);
  const inboxNative = opts.inboxNative || (opts.http ? createInboxClient({ http: opts.http }) : null);
  const writeNative = opts.writeNative || (opts.http
    ? createWriteClient({
      http: opts.http,
      csrfProvider: opts.csrfProvider,
      uidProvider: opts.uidProvider,
    })
    : null);
  const listModels = typeof opts.listModels === 'function' ? opts.listModels : null;
  const getModelInterests = typeof opts.getModelInterests === 'function'
    ? opts.getModelInterests
    : () => null;
  const getActiveModelId = typeof opts.getActiveModelId === 'function'
    ? opts.getActiveModelId
    : () => 'ds';
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
  const getIdleSeconds = typeof opts.getIdleSeconds === 'function' ? opts.getIdleSeconds : () => 0;
  const random = typeof opts.random === 'function' ? opts.random : Math.random;
  const permissionTtlMs = Math.max(60 * 1000, Number(opts.permissionTtlMs) || 10 * 60 * 1000);
  const getAccount = typeof opts.getAccount === 'function'
    ? opts.getAccount
    : () => ({ loggedIn: false, account: null, error: 'not-logged-in' });

  let watching = null;
  let lastWatch = null;
  let watchTimer = null;
  let permission = null;
  let permissionTimer = null;
  let schedulerTimer = null;
  let writeBlockedUntil = Number(store.readSettings().writeBlockedUntil) || 0;
  let teamMode = false;
  // 工作台/团队会连续查同一条视频；detail 一次要打 view+字幕+评论三路。
  // 缓存 5 分钟，避免同一 BV 在几个动作里被反复全量拉。
  const detailCache = new Map();
  const frameCache = new Map();
  const DETAIL_TTL = 5 * 60 * 1000;

  function models() {
    let list = [];
    if (listModels) {
      try {
        list = listModels() || [];
      } catch (err) {
        list = [];
      }
    }
    if (!Array.isArray(list) || !list.length) {
      list = C.MODEL_IDS.map((id) => ({ id, name: '' }));
    }
    return list
      .filter((item) => item && item.id)
      .map((item) => ({
        id: String(item.id),
        label: text(item.name, 40),
        name: C.characterName(store.readSettings(), String(item.id), item.name),
        interests: C.normalizeInterests(item.interests),
      }));
  }

  function snapshot() {
    const settings = store.readSettings();
    const activeId = String(getActiveModelId() || 'ds');
    const modelRows = models().map((item) => {
      const history = store.readHistory(item.id);
      return {
        ...item,
        active: item.id === activeId,
        today: { ...history.counts },
        remaining: C.remainingToday(history, settings.daily, now()),
        recent: history.videos.slice(-10).reverse(),
        sent: {
          comments: history.comments.slice(-10).reverse(),
          dynamics: history.dynamics.slice(-10).reverse(),
        },
        events: store.readEvents(item.id, 30),
      };
    });
    return {
      settings,
      models: modelRows,
      activeModelId: activeId,
      watching: watching ? { ...watching } : null,
      lastWatch,
      permission: permission ? { ...permission } : null,
      writeBlockedUntil,
      teamMode,
      inbox: store.readInbox().items.slice(-20).reverse(),
      nextWakeAt: settings.enabled ? S.nextWake(settings, store.readWake(), now()) : 0,
      account: getAccount(),
      capabilities: {
        read: Boolean(native),
        write: Boolean(writeNative),
        scheduler: true,
        panel: true,
      },
    };
  }


  // ── R5：工作台只读桥（不写历史/计数/活动流） ──────────────────────

  function compactVideo(video) {
    if (!video) return video;
    // 不要把原始弹幕/字幕/评论数组带进桥的 JSON：它们单独裁剪后返回。
    const { danmaku, subtitles, comments, ...rest } = video;
    return {
      ...rest,
      summary: text(video.summary, 240),
      danmakuCount: Array.isArray(danmaku) ? danmaku.length : 0,
    };
  }

  function compactComments(list, max) {
    return (Array.isArray(list) ? list : []).slice(0, max).map((item) => ({
      ...item,
      text: text(item.text, 220),
    }));
  }

  function compactSubtitles(rows, maxChars) {
    let left = Math.max(0, Number(maxChars) || 0);
    const out = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      if (left <= 0) break;
      const body = text(row.text, left);
      if (!body) continue;
      out.push({ lan: row.lan, lanDoc: row.lanDoc, text: body });
      left -= body.length;
    }
    return out;
  }

  async function readBridge(action, params, options) {
    const src = params || {};
    const team = Boolean(options && options.team);
    if (!native) throw new Error('native-client-not-ready');
    switch (String(action || '')) {
      case 'search': {
        const kw = text(src.keyword || src.kw, 60);
        if (!kw) throw new Error('missing-keyword');
        const items = await native.search(kw, { limit: Math.min(team ? 6 : 12, Number(src.limit) || (team ? 5 : 8)) });
        return { items: (items || []).map(compactVideo) };
      }
      case 'recommend': {
        const items = await native.feed({ limit: Math.min(team ? 6 : 12, Number(src.limit) || (team ? 5 : 8)) });
        return { items: (items || []).map(compactVideo) };
      }
      case 'view': {
        const bv = text(src.bv, 20);
        if (!/^BV[0-9A-Za-z]{10}$/.test(bv)) throw new Error('bad-bv');
        const detail = await videoDetail(bv);
        return {
          video: compactVideo(detail.video),
          subtitles: compactSubtitles(detail.subtitles, team ? 3000 : 6000),
          comments: compactComments(detail.comments, team ? 8 : 15),
          danmaku: D.danmakuHot(detail.video, { windows: team ? 2 : 3, per: 4 }),
        };
      }
      case 'subtitles': {
        const bv = text(src.bv, 20);
        const detail = await videoDetail(bv);
        return { bv, subtitles: compactSubtitles(detail.subtitles, team ? 3000 : 6000) };
      }
      case 'comments': {
        const bv = text(src.bv, 20);
        const detail = await videoDetail(bv);
        return { bv, comments: compactComments(detail.comments, team ? 8 : 15) };
      }
      case 'inbox': {
        if (!inboxNative) throw new Error('not-logged-in');
        const [replies, ats] = await Promise.all([
          inboxNative.pull('reply', 1),
          inboxNative.pull('at', 1),
        ]);
        return { items: replies.concat(ats).slice(0, team ? 10 : 15) };
      }
      case 'check-dynamic': {
        if (!writeNative) throw new Error('not-logged-in');
        const dynId = text(src.dynId || src.id, 40);
        if (!/^[0-9]{6,30}$/.test(dynId)) throw new Error('bad-dyn-id');
        return { dynId, exists: await writeNative.verifyDynamic({ dynId }) };
      }
      case 'likes': {
        if (!inboxNative) throw new Error('not-logged-in');
        return { items: (await inboxNative.pullLikes(1)).slice(0, team ? 10 : 15) };
      }
      default:
        throw new Error('unknown-action');
    }
  }

  function emit() {
    try {
      onChange(snapshot());
    } catch (err) {
      /* 面板可能已经关了，广播失败不影响状态 */
    }
  }

  function saveSettings(patch) {
    const next = store.writeSettings(patch);
    // 关掉开关就停掉当前这一轮，也别留着一张没答的许可卡。
    if (!next.enabled && watching) stopWatch('disabled');
    if (!next.enabled && permission) dropPermission('disabled');
    emit();
    return next;
  }

  function stopWatch(reason) {
    if (watchTimer) {
      clearTimeout(watchTimer);
      watchTimer = null;
    }
    if (!watching) return null;
    const ended = { ...watching, endedAt: now(), reason: String(reason || 'stopped') };
    watching = null;
    const modelId = ended.modelId || getActiveModelId();
    store.appendEvent(modelId, {
      kind: 'watch-stop',
      bv: ended.bv || '',
      title: ended.title || '',
      reason: ended.reason,
      at: ended.endedAt,
    });
    emit();
    return ended;
  }

  function startWatch(modelId, video, manual) {
    if (watchTimer) clearTimeout(watchTimer);
    lastWatch = {
      at: now(),
      modelId,
      bv: video.bv,
      title: video.title,
      manual: Boolean(manual),
      video,
    };
    watching = {
      modelId,
      bv: video.bv,
      title: video.title,
      up: video.up,
      startedAt: now(),
      sessionMinutes: store.readSettings().sessionMinutes,
    };
    const ms = Math.max(1, watching.sessionMinutes) * 60 * 1000;
    watchTimer = setTimeout(() => stopWatch('session-ended'), ms);
    if (watchTimer.unref) watchTimer.unref();
    emit();
  }

  function modelDisplayName(modelId) {
    const row = models().find((item) => item.id === modelId);
    return (row && row.name) || '她';
  }

  function dropPermission(reason) {
    if (permissionTimer) {
      clearTimeout(permissionTimer);
      permissionTimer = null;
    }
    const had = permission;
    permission = null;
    if (had) {
      store.appendEvent(had.modelId, {
        kind: `permission-${reason || 'closed'}`,
        at: now(),
      });
    }
    emit();
    return had;
  }

  function askPermission(due) {
    const modelId = String(getActiveModelId() || 'ds');
    const id = `p${now()}-${Math.random().toString(36).slice(2, 8)}`;
    permission = {
      id,
      modelId,
      name: modelDisplayName(modelId),
      createdAt: now(),
      expiresAt: now() + permissionTtlMs,
      targetKey: due && due.key ? due.key : '',
    };
    if (permissionTimer) clearTimeout(permissionTimer);
    permissionTimer = setTimeout(() => {
      if (!permission || permission.id !== id) return;
      permissionTimer = null;
      dropPermission('timeout');
    }, permissionTtlMs);
    if (permissionTimer.unref) permissionTimer.unref();
    emit();
    return { ok: true, permission: { ...permission } };
  }

  /**
   * 用户回答许可卡：allow / deny-mute（今天都别问）/ deny（今天不看了）。
   * allow 会直接开始一轮；deny 只结束这一次目标，下一次目标仍会问。
   */
  async function answerPermission(input) {
    const src = input || {};
    if (!permission || permission.id !== String(src.id || '')) {
      return { ok: false, error: 'expired', message: '这张许可卡已经过期了。' };
    }
    if (permissionTimer) {
      clearTimeout(permissionTimer);
      permissionTimer = null;
    }
    const modelId = permission.modelId;
    const answer = String(src.answer || '');
    permission = null;

    if (answer === 'allow') {
      emit();
      return watchOne({ modelId });
    }

    const wake = store.readWake();
    if (answer === 'deny-mute') {
      store.writeWake({ ...wake, muteDay: C.todayKey(now()), lastOutcome: 'mute' });
      store.appendEvent(modelId, { kind: 'permission-mute', at: now() });
    } else {
      store.writeWake({ ...wake, lastOutcome: 'deny' });
      store.appendEvent(modelId, { kind: 'permission-deny', at: now() });
    }
    emit();
    return { ok: true, answer };
  }

  /** 用户主动派活：不看时间窗，但仍要求开关打开、受每日上限约束。 */
  async function requestWatch(input) {
    const settings = store.readSettings();
    if (!settings.enabled) {
      return { ok: false, error: 'disabled', message: 'B 站开关关着，先打开再让她看。' };
    }
    return watchOne(input || {});
  }

  /**
   * 定时器每 30 秒看一次：到点 → 掷骰子 → 看用户在不在 → 弹许可卡。
   * 返回本轮结果，测试里可直接调用，不用等真实定时器。
   */
  function setTeamMode(on) {
    teamMode = Boolean(on);
    emit();
  }

  function tick() {
    if (teamMode) return null;
    const settings = store.readSettings();
    if (!settings.enabled || watching || permission) return null;
    const wake = store.readWake();
    if (wake.muteDay && wake.muteDay === C.todayKey(now())) return null;
    const due = S.dueWake(settings, wake, now());
    if (!due) return null;
    const gapMs = Math.max(0, Number(settings.minGapMin) || 0) * 60 * 1000;
    if (gapMs && Number(wake.lastAt) > 0 && now() - Number(wake.lastAt) < gapMs) return null;

    const fired = S.markFired(wake, due.key, now());
    store.writeWake({ ...fired, lastAt: now() });
    const modelId = String(getActiveModelId() || 'ds');

    if (random() < settings.skipChance) {
      store.appendEvent(modelId, { kind: 'wake-skip', reason: 'dice', at: now() });
      store.writeWake({ ...store.readWake(), lastOutcome: 'skip' });
      return { ok: true, skipped: true, reason: 'dice' };
    }

    const idle = Number(getIdleSeconds()) || 0;
    if (idle > 10 * 60) {
      store.appendEvent(modelId, { kind: 'wake-idle', idleSeconds: idle, at: now() });
      store.writeWake({ ...store.readWake(), lastOutcome: 'idle' });
      return { ok: true, skipped: true, reason: 'idle' };
    }

    return askPermission(due);
  }

  function startScheduler() {
    if (schedulerTimer) return;
    schedulerTimer = setInterval(() => {
      try {
        tick();
      } catch (err) {
        /* 定时器自己的异常不能把主进程带崩 */
      }
    }, 30 * 1000);
    if (schedulerTimer.unref) schedulerTimer.unref();
  }

  function interestsOf(settings, modelId) {
    const own = getModelInterests(modelId);
    const like = own && Array.isArray(own.like) && own.like.length ? own.like : settings.interests;
    const dislike = own && Array.isArray(own.dislike) ? own.dislike : [];
    const keywords = own && Array.isArray(own.keywords) ? own.keywords : [];
    return {
      like: like && like.length ? like : C.DEFAULT_INTERESTS,
      dislike,
      keywords,
    };
  }

  function pickInterest(settings, modelId) {
    const pool = interestsOf(settings, modelId);
    const list = pool.keywords.length
      ? pool.like.concat(pool.keywords)
      : pool.like;
    return list[Math.floor(Math.random() * list.length)] || '动画';
  }

  function avoidDislikes(items, settings, modelId) {
    const bad = interestsOf(settings, modelId).dislike.map((x) => String(x).toLowerCase());
    if (!bad.length) return items;
    return items.filter((item) => {
      const title = String((item && item.title) || '').toLowerCase();
      return !bad.some((word) => word && title.includes(word));
    });
  }

  async function frames(bv) {
    if (!native || typeof native.frames !== 'function') throw new Error('frames-unavailable');
    const key = text(bv, 20);
    const hit = frameCache.get(key);
    if (hit && now() - hit.at < 10 * 60 * 1000) return hit.promise;
    const promise = (async () => {
      const video = await native.view(key);
      const out = await native.frames(video, { sprites: 3 });
      return { video, ...out };
    })();
    promise.catch(() => frameCache.delete(key));
    frameCache.set(key, { at: now(), promise });
    while (frameCache.size > 8) frameCache.delete(frameCache.keys().next().value);
    return promise;
  }

  async function videoDetail(bv) {
    if (!native) throw new Error('native-client-not-ready');
    const key = String(bv || '');
    const hit = detailCache.get(key);
    if (hit && now() - hit.at < DETAIL_TTL) return hit.promise;
    const promise = native.detail(key).then(
      (detail) => detail,
      (err) => { detailCache.delete(key); throw err; }
    );
    detailCache.set(key, { at: now(), promise });
    while (detailCache.size > 20) detailCache.delete(detailCache.keys().next().value);
    return promise;
  }

  async function discoverNative(settings, bv, keyword, modelId) {
    if (!native) throw new Error('native-client-not-ready');
    if (!bv) {
      let items = [];
      if (keyword) {
        items = await native.search(keyword, { limit: 8 });
      } else {
        try {
          items = await native.search(pickInterest(settings, modelId), { limit: 8 });
        } catch (err) {
          if (err && (err.name === 'BiliRiskError' || err.name === 'BiliAuthError')) throw err;
          items = [];
        }
        if (!items.length) {
          try {
            items = await native.feed({ limit: 8 });
          } catch (err) {
            if (err && (err.name === 'BiliRiskError' || err.name === 'BiliAuthError')) throw err;
            items = [];
          }
        }
      }
      items = avoidDislikes(items, settings, modelId);
      const first = items && items[0];
      if (!first) throw new Error('no-video-found');
      bv = first.bv;
    }
    const detail = await videoDetail(bv);
    return {
      ...detail.video,
      subtitles: detail.subtitles,
      comments: detail.comments,
    };
  }

  async function discover(settings, bv, keyword, modelId) {
    return discoverNative(settings, bv, keyword, modelId);
  }

  async function watchOne(input) {
    const src = input || {};
    const settings = store.readSettings();
    if (!settings.enabled) {
      return { ok: false, error: 'disabled', message: 'B 站开关关着，先打开再让她看。' };
    }
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    const allowed = C.MODEL_IDS.includes(modelId) || models().some((m) => m.id === modelId);
    if (!allowed) return { ok: false, error: 'unknown-model' };

    const remaining = C.remainingToday(store.readHistory(modelId), settings.daily, now());
    if (remaining.videos <= 0) {
      return { ok: false, error: 'daily-limit', message: '今天已经看得够多了，明天再说。' };
    }

    const bv = text(src.bv, 20);
    if (bv && !/^BV[0-9A-Za-z]{10}$/.test(bv)) {
      return { ok: false, error: 'bad-bv', message: '这个 BV 号看起来不对。' };
    }

    try {
      const video = await discover(settings, bv, text(src.keyword, 40), modelId);
      const rec = store.recordWatch(modelId, {
        ...video,
        subtitleCount: Array.isArray(video.subtitles) ? video.subtitles.length : 0,
        commentCount: Array.isArray(video.comments) ? video.comments.length : 0,
        danmakuCount: Array.isArray(video.danmaku) ? video.danmaku.length : 0,
        at: now(),
      });
      store.appendEvent(modelId, {
        kind: 'watch',
        bv: video.bv,
        title: video.title,
        up: video.up,
        summary: video.summary,
        subtitleCount: Array.isArray(video.subtitles) ? video.subtitles.length : 0,
        commentCount: Array.isArray(video.comments) ? video.comments.length : 0,
        danmakuCount: Array.isArray(video.danmaku) ? video.danmaku.length : 0,
        at: now(),
      });
      startWatch(modelId, video, Boolean(src.manual));
      return {
        ok: true,
        modelId,
        video,
        added: rec.added,
        state: snapshot(),
      };
    } catch (err) {
      const message = String(err && err.message ? err.message : 'watch-failed');
      store.appendEvent(modelId, {
        kind: 'watch-failed',
        bv,
        error: message,
        at: now(),
      });
      emit();
      if (err && err.name === 'BiliAuthError') {
        return { ok: false, error: 'not-logged-in', message: 'B 站登录失效了，去设置里重新登录。' };
      }
      if (err && err.name === 'BiliRiskError') {
        return { ok: false, error: 'risk', message: 'B 站暂时拦住了请求，过一会儿再试。' };
      }
      if (/request-timeout|network-error/i.test(message)) {
        return { ok: false, error: 'network', message: '网络没连上，稍后再试。' };
      }
      if (/no-video-found/.test(message)) {
        return { ok: false, error: 'no-video', message: '这次没找到能看的视频。' };
      }
      return { ok: false, error: 'watch-failed', message: '这次没看成：' + message };
    }
  }


  // ── 写：评论 / 二级回复 / 动态 / 撤回 ──────────────────────────────
  // 只做用户明确要求或本轮自主决定的动作；限额、间隔、去重、回读都在这里。

  function writeError(err) {
    const code = err && err.code;
    if (process.env.DSH_DEBUG) {
      try { console.warn('[bili] write failed:', code, err && err.message); } catch (e) { /* ignore */ }
    }
    const message = String(err && err.message ? err.message : 'write-failed');
    if (code === -101 || code === 'no-csrf' || (err && err.name === 'BiliAuthError')) {
      return { ok: false, error: 'not-logged-in', message: '要先登录 B 站，才能发内容。' };
    }
    if (code === -412 || (err && err.name === 'BiliRiskError')) {
      writeBlockedUntil = now() + 60 * 60 * 1000;
      try { store.writeSettings({ writeBlockedUntil }); } catch (err) { /* 写不进去也不影响本次拦截 */ }
      return { ok: false, error: 'risk', message: 'B 站暂时拦住了请求，写操作先停一小时。' };
    }
    if (/request-timeout|network-error/i.test(message)) {
      return { ok: false, error: 'network', message: '网络没连上，稍后再试。' };
    }
    if (code === 'empty-message') return { ok: false, error: 'empty', message: '内容是空的。' };
    if (code === 'message-too-long') return { ok: false, error: 'too-long', message: '内容太长了。' };
    if (code === 'missing-oid' || code === 'missing-target') {
      return { ok: false, error: 'bad-target', message: '没找到要回复或删除的目标。' };
    }
    return { ok: false, error: 'write-failed', message: '这次没发出去：' + message };
  }

  function writeGuard(modelId, kind, manual) {
    if (teamMode) return { ok: false, error: 'team-readonly', message: '团队模式下只看 B 站，不发内容。' };
    const settings = store.readSettings();
    if (!settings.enabled) {
      return { ok: false, error: 'disabled', message: 'B 站开关关着，先打开再发。' };
    }
    if (!writeNative) {
      return { ok: false, error: 'not-logged-in', message: '要先登录 B 站，才能发内容。' };
    }
    if (writeBlockedUntil > now()) {
      return { ok: false, error: 'risk-cooldown', message: '刚才被 B 站拦了，写操作先停一会儿。' };
    }
    if (!manual && settings.autoWrite && settings.autoWrite[kind] === false) {
      return { ok: false, error: 'auto-off', message: '这一项自动发送关着。' };
    }
    const history = store.readHistory(modelId);
    const remaining = C.remainingToday(history, settings.daily, now());
    const left = kind === 'comment' ? remaining.comments : remaining.dynamics;
    if (left <= 0) {
      return { ok: false, error: 'daily-limit', message: '今天已经发得够多了，明天再说。' };
    }
    const list = kind === 'comment' ? history.comments : history.dynamics;
    const last = list.length ? Number(list[list.length - 1].at) || 0 : 0;
    const gap = Math.max(0, Number(settings.writeGapMinutes) || 0) * 60 * 1000;
    if (last && gap && now() - last < gap) {
      return { ok: false, error: 'write-too-soon', message: '刚发过，歇一会儿再发。' };
    }
    return { ok: true, settings, history };
  }

  async function resolveCommentTarget(src) {
    let oid = String(src.oid || '');
    let type = Number(src.type) || 1;
    let bv = text(src.bv, 20);
    if (src.dynamicId) {
      oid = String(src.dynamicId);
      type = 17;
    }
    if (!oid && bv && native) {
      const video = await native.view(bv);
      oid = String(video.aid || '');
      type = 1;
    }
    if (!oid) return null;
    return { oid, type, bv };
  }

  async function comment(input) {
    const src = input || {};
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    const message = text(src.message, 1000);
    const guard = writeGuard(modelId, 'comment', Boolean(src.manual));
    if (!guard.ok) return guard;
    try {
      const target = await resolveCommentTarget(src);
      if (!target) return { ok: false, error: 'bad-target', message: '没找到要回复的视频。' };
      const duplicate = guard.history.comments.some((item) => (
        String(item.oid) === String(target.oid)
        && item.text === message
        && now() - (Number(item.at) || 0) < Math.max(0, Number(guard.settings.duplicateHours) || 0) * 3600000
      ));
      if (duplicate) {
        return { ok: false, error: 'duplicate', message: '这条刚刚发过了，不重复发。' };
      }
      const result = await writeNative.comment({
        oid: target.oid,
        type: target.type,
        message,
        root: src.root,
        parent: src.parent,
      });
      const verified = await writeNative.verifyComment(result);
      store.recordComment(modelId, {
        bv: target.bv,
        oid: result.oid,
        rpid: result.rpid,
        text: message,
        root: result.root,
        parent: result.parent,
        type: result.type,
        contentAuthorModelId: src.contentAuthorModelId || '',
        replyAuthorModelId: src.replyAuthorModelId || modelId,
        at: now(),
      });
      store.appendPublic({
        kind: 'comment',
        bv: target.bv,
        oid: result.oid,
        rpid: result.rpid,
        root: result.root,
        parent: result.parent,
        text: message,
        authorModelId: modelId,
        contentAuthorModelId: src.contentAuthorModelId || '',
        replyAuthorModelId: modelId,
        at: now(),
      });
      store.appendEvent(modelId, {
        kind: verified ? 'comment' : 'comment-unverified',
        bv: target.bv,
        oid: result.oid,
        rpid: result.rpid,
        text: message,
        at: now(),
      });
      emit();
      return {
        ok: true,
        modelId,
        comment: result,
        verified,
        message: verified ? '' : '发出去了，但回读没确认。',
        state: snapshot(),
      };
    } catch (err) {
      store.appendEvent(modelId, { kind: 'comment-failed', oid: src.oid || src.dynamicId || '', error: String(err && err.message || ''), at: now() });
      emit();
      return writeError(err);
    }
  }

  async function dynamic(input) {
    const src = input || {};
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    const message = text(src.text, 2000);
    const guard = writeGuard(modelId, 'dynamic', Boolean(src.manual));
    if (!guard.ok) return guard;
    if (guard.settings.shareEnabled === false) {
      return { ok: false, error: 'share-disabled', message: '「允许分享」关着，先打开再发动态。' };
    }
    const duplicate = guard.history.dynamics.some((item) => (
      item.text === message
      && now() - (Number(item.at) || 0) < Math.max(0, Number(guard.settings.duplicateHours) || 0) * 3600000
    ));
    if (duplicate) {
      return { ok: false, error: 'duplicate', message: '这条刚刚发过了，不重复发。' };
    }
    try {
      const result = await writeNative.dynamic({ text: message });
      const verified = await writeNative.verifyDynamic(result);
      store.recordDynamic(modelId, { dynId: result.dynId, text: message, at: now() });
      store.appendPublic({
        kind: 'dynamic',
        dynId: result.dynId,
        text: message,
        authorModelId: modelId,
        at: now(),
      });
      store.appendEvent(modelId, {
        kind: verified ? 'dynamic' : 'dynamic-unverified',
        dynId: result.dynId,
        text: message,
        at: now(),
      });
      emit();
      return {
        ok: true,
        modelId,
        dynamic: result,
        verified,
        message: verified ? '' : '发出去了，但回读没确认。',
        state: snapshot(),
      };
    } catch (err) {
      store.appendEvent(modelId, { kind: 'dynamic-failed', error: String(err && err.message || ''), at: now() });
      emit();
      return writeError(err);
    }
  }

  async function removeComment(input) {
    const src = input || {};
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    if (teamMode) return { ok: false, error: 'team-readonly', message: '团队模式下只看 B 站，不发内容。' };
    if (!writeNative) return { ok: false, error: 'not-logged-in', message: '要先登录 B 站。' };
    const history = store.readHistory(modelId);
    const item = history.comments.find((row) => String(row.rpid) === String(src.rpid));
    if (!item) return { ok: false, error: 'not-found', message: '没找到这条评论。' };
    try {
      await writeNative.deleteComment({
        oid: item.oid,
        type: item.type || 1,
        rpid: item.rpid,
      });
      store.removeAction(modelId, { key: 'rpid', value: item.rpid });
      store.appendEvent(modelId, { kind: 'comment-del', oid: item.oid, rpid: item.rpid, at: now() });
      emit();
      return { ok: true, modelId, rpid: item.rpid, state: snapshot() };
    } catch (err) {
      return writeError(err);
    }
  }

  async function removeDynamic(input) {
    const src = input || {};
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    if (teamMode) return { ok: false, error: 'team-readonly', message: '团队模式下只看 B 站，不发内容。' };
    if (!writeNative) return { ok: false, error: 'not-logged-in', message: '要先登录 B 站。' };
    const history = store.readHistory(modelId);
    const item = history.dynamics.find((row) => String(row.dynId) === String(src.dynId));
    if (!item) return { ok: false, error: 'not-found', message: '没找到这条动态。' };
    try {
      await writeNative.deleteDynamic({ dynId: item.dynId });
      store.removeAction(modelId, { key: 'dynId', value: item.dynId });
      store.appendEvent(modelId, { kind: 'dynamic-del', dynId: item.dynId, at: now() });
      emit();
      return { ok: true, modelId, dynId: item.dynId, state: snapshot() };
    } catch (err) {
      return writeError(err);
    }
  }


  // ── 收件箱：谁找过她 / 代回 ────────────────────────────────────────

  function ownerOf(item) {
    const book = store.readPublic();
    const ids = [item.root, item.parent, item.oid].filter(Boolean);
    for (const action of book.actions) {
      if (action.rpid && ids.includes(String(action.rpid))) return String(action.authorModelId || '');
      if (action.dynId && ids.includes(String(action.dynId))) return String(action.authorModelId || '');
    }
    return '';
  }

  async function pullInbox(input) {
    const src = input || {};
    if (!inboxNative) return { ok: false, error: 'not-logged-in', message: '要先登录 B 站。' };
    if (!getAccount || !getAccount().loggedIn) {
      return { ok: false, error: 'not-logged-in', message: '要先登录 B 站。' };
    }
    try {
      const replies = await inboxNative.pull('reply', 1);
      const ats = await inboxNative.pull('at', 1);
      let ownComments = [];
      try {
        const account = getAccount().account || {};
        ownComments = await inboxNative.ownDynamicComments({ selfMid: account.mid || account.uid });
      } catch (err) {
        ownComments = [];
        if (process.env.DSH_DEBUG) console.warn('[bili] own dynamic comments failed:', err && err.message);
      }
      const current = store.readInbox().items;
      const known = new Set(current.map((row) => String(row.id)));
      const added = [];
      for (const item of replies.concat(ats, ownComments)) {
        if (!item.id || known.has(item.id)) continue;
        known.add(item.id);
        added.push({
          ...item,
          ownerModelId: ownerOf(item) || String(getActiveModelId() || 'ds'),
          status: 'pending',
          foundAt: now(),
        });
      }
      const items = current.concat(added).slice(-100);
      store.writeInbox({ items });
      emit();
      return { ok: true, added: added.length, items: added, state: snapshot() };
    } catch (err) {
      return writeError(err);
    }
  }

  async function replyInbox(input) {
    const src = input || {};
    const inbox = store.readInbox();
    const item = inbox.items.find((row) => String(row.id) === String(src.id || ''));
    if (!item) return { ok: false, error: 'not-found', message: '没找到这条消息。' };
    if (item.status === 'done') return { ok: false, error: 'done', message: '这条已经回过了。' };
    const modelId = String(src.modelId || getActiveModelId() || 'ds');
    const owner = String(item.ownerModelId || '');
    let message = text(src.message, 1000);
    if (!message) return { ok: false, error: 'empty', message: '回复内容是空的。' };
    if (owner && owner !== modelId) {
      const name = modelDisplayName(owner);
      const claim = store.readSettings().selfClaim || '我';
      const prefix = `（这条是「${name}」发的，${claim}替她回你）`;
      if (!message.startsWith(prefix)) message = prefix + message;
    }
    const res = await comment({
      modelId,
      oid: item.oid,
      type: item.business === 17 ? 17 : 1,
      root: item.root,
      parent: item.parent,
      message,
      contentAuthorModelId: owner,
      replyAuthorModelId: modelId,
      manual: true,
    });
    if (!res.ok) return res;
    item.status = 'done';
    item.repliedBy = modelId;
    item.repliedAt = now();
    store.writeInbox({ items: inbox.items });
    emit();
    return { ...res, inbox: item };
  }

  function ignoreInbox(input) {
    const src = input || {};
    const inbox = store.readInbox();
    const item = inbox.items.find((row) => String(row.id) === String(src.id || ''));
    if (!item) return { ok: false, error: 'not-found' };
    item.status = 'ignored';
    item.ignoredAt = now();
    store.writeInbox({ items: inbox.items });
    emit();
    return { ok: true, item };
  }

  startScheduler();

  return {
    store,
    snapshot,
    saveSettings,
    watchOne,
    comment,
    reply: comment,
    dynamic,
    removeComment,
    removeDynamic,
    readBridge,
    frames,
    pullInbox,
    replyInbox,
    ignoreInbox,
    requestWatch,
    answerPermission,
    tick,
    setTeamMode,
    stopWatch,
    refresh: emit,
    get watching() {
      return watching;
    },
    dispose() {
      if (watchTimer) clearTimeout(watchTimer);
      if (permissionTimer) clearTimeout(permissionTimer);
      if (schedulerTimer) clearInterval(schedulerTimer);
      watchTimer = null;
      permissionTimer = null;
      schedulerTimer = null;
      watching = null;
      permission = null;
    },
  };
}

module.exports = { createBiliService };
