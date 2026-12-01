'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createBiliService } = require('../src/bili/service');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-svc-'));
}

const NOW = new Date(2026, 11, 1, 21, 0, 0).getTime();

function fakeNative(calls) {
  return {
    async feed() {
      calls.push({ command: 'feed' });
      return [{ bv: 'BV1xx411c7mD', title: '测试视频', up: 'UP', summary: '简介' }];
    },
    async search(keyword) {
      calls.push({ command: 'search', keyword });
      return [{ bv: 'BV1xx411c7mD', title: '搜索视频', up: 'UP', summary: '简介' }];
    },
    async detail(bv) {
      calls.push({ command: 'detail', bv });
      return {
        video: { bv, title: '指定视频', up: 'UP2', summary: '简介' },
        subtitles: [],
        comments: [],
      };
    },
  };
}

function makeService(overrides) {
  const dir = tmpDir();
  const calls = [];
  const service = createBiliService({
    userDataDir: dir,
    now: () => NOW,
    listModels: () => [
      { id: 'ds', name: 'DeepSeek' },
      { id: 'kimi', name: 'Kimi' },
      { id: 'glm', name: 'GLM' },
    ],
    getActiveModelId: () => 'ds',
    native: fakeNative(calls),
    ...overrides,
  });
  service.saveSettings({ enabled: true });
  return { service, dir, calls };
}

test('watchOne：按兴趣先 search，记到当前模型，面板能看到活动流', async () => {
  const { service, calls } = makeService();
  const res = await service.watchOne({});
  assert.equal(res.ok, true);
  assert.equal(res.video.bv, 'BV1xx411c7mD');
  assert.equal(calls[0].command, 'search');

  const snap = service.snapshot();
  assert.equal(snap.watching.modelId, 'ds');
  assert.equal(snap.models[0].today.videos, 1);
  assert.equal(snap.models[0].events[0].kind, 'watch');
  service.dispose();
});

test('watchOne：指定 BV 走 detail，模型隔离', async () => {
  const { service, calls } = makeService();
  const res = await service.watchOne({ modelId: 'kimi', bv: 'BV1yy411c7mE' });
  assert.equal(res.ok, true);
  assert.equal(calls[0].command, 'detail');
  assert.equal(service.snapshot().models[0].today.videos, 0);
  assert.equal(service.snapshot().models[1].today.videos, 1);
  service.dispose();
});

test('watchOne：每日上限到了就拒绝，不调用 CLI', async () => {
  const { service, calls } = makeService();
  service.saveSettings({ daily: { videos: 1 } });
  await service.watchOne({});
  const res = await service.watchOne({});
  assert.equal(res.ok, false);
  assert.equal(res.error, 'daily-limit');
  assert.equal(calls.length, 2);
  service.dispose();
});

test('watchOne：原生请求失败映射为风险错误，并记失败事件', async () => {
  const { service } = makeService({
    native: {
      search: async () => [],
      feed: async () => {
        const err = new Error('412');
        err.name = 'BiliRiskError';
        throw err;
      },
      detail: async () => { throw new Error('unexpected'); },
    },
  });
  const res = await service.watchOne({});
  assert.equal(res.ok, false);
  assert.equal(res.error, 'risk');
  assert.match(res.message, /拦住/);
  const event = service.snapshot().models[0].events[0];
  assert.equal(event.kind, 'watch-failed');
  assert.equal(event.error, '412');
  service.dispose();
});

test('watchOne：开关关着直接拒绝，不调用 CLI', async () => {
  const { service, calls } = makeService();
  service.saveSettings({ enabled: false });
  const res = await service.watchOne({});
  assert.equal(res.ok, false);
  assert.equal(res.error, 'disabled');
  assert.equal(calls.length, 0);
  service.dispose();
});

test('非法 BV / 未知模型被拒绝', async () => {
  const { service } = makeService();
  assert.equal((await service.watchOne({ bv: 'not-a-bv' })).error, 'bad-bv');
  assert.equal((await service.watchOne({ modelId: 'nobody' })).error, 'unknown-model');
  service.dispose();
});

// —— P2：定时醒来 / 许可卡 ——

function makeScheduledService(overrides) {
  const dir = tmpDir();
  const calls = [];
  let clock = new Date(2026, 11, 1, 22, 0, 0).getTime();
  const service = createBiliService({
    userDataDir: dir,
    now: () => clock,
    listModels: () => [
      { id: 'ds', name: 'DeepSeek' },
      { id: 'kimi', name: 'Kimi' },
      { id: 'glm', name: 'GLM' },
    ],
    getActiveModelId: () => 'ds',
    random: () => 0.9,
    getIdleSeconds: () => 0,
    native: fakeNative(calls),
    ...overrides,
  });
  service.saveSettings({ enabled: true });
  return { service, dir, calls, setClock: (ms) => { clock = ms; } };
}

test('tick：到点弹许可卡，不直接开始看', () => {
  const { service } = makeScheduledService();
  const res = service.tick();
  assert.equal(res.ok, true);
  assert.ok(res.permission);
  const snap = service.snapshot();
  assert.ok(snap.permission);
  assert.equal(snap.permission.name, '大肥鱼');
  assert.equal(snap.watching, null);
  service.dispose();
});

test('tick：骰子跳过时记 wake-skip，不弹卡', () => {
  const { service } = makeScheduledService({ random: () => 0.1 });
  const res = service.tick();
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'dice');
  assert.equal(service.snapshot().permission, null);
  service.dispose();
});

test('tick：用户空闲超过 10 分钟就跳过', () => {
  const { service } = makeScheduledService({ getIdleSeconds: () => 700 });
  const res = service.tick();
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'idle');
  service.dispose();
});

test('answerPermission：allow 开始一轮，deny-mute 当天不再问', async () => {
  const { service, setClock } = makeScheduledService();
  const first = service.tick();
  const allowRes = await service.answerPermission({ id: first.permission.id, answer: 'allow' });
  assert.equal(allowRes.ok, true);
  assert.equal(service.snapshot().watching.modelId, 'ds');
  service.stopWatch('test');

  setClock(new Date(2026, 11, 2, 22, 0, 0).getTime());
  const second = service.tick();
  assert.ok(second.permission);
  await service.answerPermission({ id: second.permission.id, answer: 'deny-mute' });
  assert.equal(service.snapshot().permission, null);
  assert.equal(service.tick(), null);
  service.dispose();
});

test('answerPermission：过期/错 id 返回 expired', async () => {
  const { service } = makeScheduledService();
  service.tick();
  const res = await service.answerPermission({ id: 'nope', answer: 'allow' });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'expired');
  service.dispose();
});

test('requestWatch：指定关键词走 search，开关关着则拒绝', async () => {
  const { service, calls } = makeScheduledService({ now: () => new Date(2026, 11, 1, 21, 0, 0).getTime() });
  const res = await service.requestWatch({ keyword: '猫猫' });
  assert.equal(res.ok, true);
  assert.equal(calls[0].command, 'search');
  assert.equal(calls[0].keyword, '猫猫');

  service.saveSettings({ enabled: false });
  const off = await service.requestWatch({});
  assert.equal(off.ok, false);
  assert.equal(off.error, 'disabled');
  service.dispose();
});


// —— R2：native 只读后端 ——

test('watchOne native：直接走 native.detail，不调 CLI，记字幕/热评数量', async () => {
  let calls = 0;
  const service = createBiliService({
    userDataDir: tmpDir(),
    now: () => NOW,
    listModels: () => [{ id: 'ds', name: 'DeepSeek' }],
    getActiveModelId: () => 'ds',
    native: {
      search: async () => [],
      feed: async () => [],
      detail: async (bv) => {
        calls += 1;
        assert.equal(bv, 'BV1xx411c7mD');
        return {
          video: { bv, title: '原生视频', up: 'UP', summary: '简介' },
          subtitles: [{ lan: 'zh', text: '字幕' }],
          comments: [{ rpid: '1', text: '热评' }],
        };
      },
    },
    getAccount: () => ({ loggedIn: true, account: { name: 'tester' } }),
  });
  service.saveSettings({ enabled: true });
  const res = await service.watchOne({ bv: 'BV1xx411c7mD' });
  assert.equal(res.ok, true);
  assert.equal(calls, 1);
  assert.equal(res.video.title, '原生视频');
  assert.equal(service.snapshot().capabilities.read, true);
  const event = service.snapshot().models[0].events[0];
  assert.equal(event.kind, 'watch');
  assert.equal(event.subtitleCount, 1);
  assert.equal(event.commentCount, 1);
  service.dispose();
});

test('watchOne native：未登录错误映射为 not-logged-in', async () => {
  const service = createBiliService({
    userDataDir: tmpDir(),
    now: () => NOW,
    listModels: () => [{ id: 'ds', name: 'DeepSeek' }],
    getActiveModelId: () => 'ds',
    native: {
      search: async () => [],
      feed: async () => [],
      detail: async () => {
        const err = new Error('登录已失效');
        err.name = 'BiliAuthError';
        throw err;
      },
    },
  });
  service.saveSettings({ enabled: true });
  const res = await service.watchOne({ bv: 'BV1xx411c7mD' });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'not-logged-in');
  assert.match(res.message, /重新登录/);
  service.dispose();
});

function makeWriter(overrides) {
  const dir = tmpDir();
  const sent = [];
  const deleted = [];
  const writeNative = {
    async view(bv) { return { aid: '456', bv }; },
    async comment(input) {
      sent.push(input);
      return { rpid: '9001', oid: input.oid, type: input.type, root: input.root || '0', parent: input.parent || '0', message: input.message };
    },
    async dynamic(input) {
      sent.push(input);
      return { dynId: 'dyn-1', text: input.text };
    },
    async deleteComment(input) {
      deleted.push(input);
      return { ok: true };
    },
    async deleteDynamic(input) {
      deleted.push(input);
      return { ok: true };
    },
    async verifyComment() { return true; },
    async verifyDynamic() { return true; },
    ...overrides,
  };
  const service = createBiliService({
    userDataDir: dir,
    now: () => NOW,
    listModels: () => [{ id: 'ds', name: 'DeepSeek' }],
    getActiveModelId: () => 'ds',
    writeNative,
    native: writeNative,
  });
  service.saveSettings({ enabled: true, writeGapMinutes: 0 });
  return { service, sent, deleted };
}

test('comment：发到指定 oid，记进模型历史并写公开账本', async () => {
  const { service, sent } = makeWriter();
  const res = await service.comment({ oid: '123', message: '好看！', manual: true });
  assert.equal(res.ok, true);
  assert.equal(res.verified, true);
  assert.equal(sent[0].oid, '123');
  assert.equal(sent[0].type, 1);
  const snap = service.snapshot();
  assert.equal(snap.models[0].today.comments, 1);
  assert.equal(snap.models[0].remaining.comments, 2);
  assert.equal(snap.models[0].events[0].kind, 'comment');
  assert.equal(service.store.readPublic().actions[0].kind, 'comment');
  service.dispose();
});

test('comment：每日上限到了不再发', async () => {
  const { service, sent } = makeWriter();
  service.saveSettings({ daily: { comments: 1 } });
  await service.comment({ oid: '123', message: '第一条', manual: true });
  const res = await service.comment({ oid: '123', message: '第二条', manual: true });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'daily-limit');
  assert.equal(sent.length, 1);
  service.dispose();
});

test('comment：同样的内容短时间内不重复发', async () => {
  const { service, sent } = makeWriter();
  await service.comment({ oid: '123', message: '一样的话', manual: true });
  const res = await service.comment({ oid: '123', message: '一样的话', manual: true });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'duplicate');
  assert.equal(sent.length, 1);
  service.dispose();
});

test('comment：风控错误映射成 risk', async () => {
  const { service } = makeWriter({
    async comment() {
      const err = new Error('风控');
      err.name = 'BiliRiskError';
      err.code = -412;
      throw err;
    },
  });
  const res = await service.comment({ oid: '123', message: '试试', manual: true });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'risk');
  const second = await service.comment({ oid: '123', message: '再试一次', manual: true });
  assert.equal(second.error, 'risk-cooldown');
  assert.ok(service.snapshot().writeBlockedUntil > NOW);
  service.dispose();
});

test('dynamic：发成功并记录动态', async () => {
  const { service, sent } = makeWriter();
  const res = await service.dynamic({ text: '今天看了个视频', manual: true });
  assert.equal(res.ok, true);
  assert.equal(sent[0].text, '今天看了个视频');
  assert.equal(service.snapshot().models[0].today.dynamics, 1);
  service.dispose();
});

test('removeComment：只删自己发过的评论', async () => {
  const { service, deleted } = makeWriter();
  await service.comment({ oid: '123', message: '要删的', manual: true });
  const res = await service.removeComment({ rpid: '9001' });
  assert.equal(res.ok, true);
  assert.equal(deleted[0].rpid, '9001');
  // 撤回不回收当日计数，避免删了再刷
  assert.equal(service.snapshot().models[0].today.comments, 1);
  service.dispose();
});

test('watchOne：优先用该模型的兴趣词搜索', async () => {
  const { service, calls } = makeService({
    getModelInterests: (id) => (id === 'ds' ? { like: ['猫'], dislike: ['带货'], keywords: [] } : null),
  });
  const res = await service.watchOne({});
  assert.equal(res.ok, true);
  assert.equal(calls[0].command, 'search');
  assert.equal(calls[0].keyword, '猫');
  service.dispose();
});

test('snapshot：自定义模型也会出现在面板，名字可用模型名兜底', () => {
  const { service } = makeService({
    listModels: () => [
      { id: 'ds', name: 'DeepSeek' },
      { id: 'myModel', name: 'Kimi 2' },
    ],
  });
  const snap = service.snapshot();
  const row = snap.models.find((m) => m.id === 'myModel');
  assert.ok(row);
  assert.equal(row.label, 'Kimi 2');
  assert.equal(row.name, 'Kimi 2');
  service.dispose();
});

test('团队模式：禁止自动醒来和写操作，只读桥收窄输出', async () => {
  const longText = '字幕'.repeat(3000);
  const { service, dir } = makeService({
    native: {
      async search() { return [{ bv: 'BV1xx411c7mD', title: '搜索', summary: '长'.repeat(1000) }]; },
      async feed() { return []; },
      async detail(bv) {
        return {
          video: { bv, title: '视频', summary: '简'.repeat(1000) },
          subtitles: [{ lan: 'zh', lanDoc: '中文', text: longText }],
          comments: Array.from({ length: 20 }, (_, i) => ({ rpid: String(i), text: '评论'.repeat(200) })),
        };
      },
    },
  });
  service.setTeamMode(true);
  assert.equal(service.snapshot().teamMode, true);
  const blocked = await service.comment({ modelId: 'ds', bv: 'BV1xx411c7mD', message: '测试' });
  assert.equal(blocked.error, 'team-readonly');
  const read = await service.readBridge('view', { bv: 'BV1xx411c7mD' }, { team: true });
  assert.ok(read.video.summary.length <= 240);
  assert.ok(read.subtitles[0].text.length <= 3000);
  assert.equal(read.comments.length, 8);
  service.dispose();
});

test('service：同一个 BV 连续读两次只拉一次 detail（5 分钟缓存）', async () => {
  const calls = [];
  const service = createBiliService({
    userDataDir: tmpDir(),
    now: () => NOW,
    native: fakeNative(calls),
  });
  const first = await service.readBridge('view', { bv: 'BV1xx411c7mD' }, {});
  const second = await service.readBridge('subtitles', { bv: 'BV1xx411c7mD' }, {});
  assert.equal(first.video.bv, 'BV1xx411c7mD');
  assert.equal(second.bv, 'BV1xx411c7mD');
  assert.equal(calls.filter((c) => c.command === 'detail').length, 1);
  service.dispose();
});

test('watchOne：lastWatch 记录 manual，渲染层可区分手动/定时', async () => {
  const { service } = makeService();
  await service.watchOne({ manual: true });
  const snap = service.snapshot();
  assert.equal(snap.lastWatch.manual, true);
  assert.equal(snap.lastWatch.video.bv, 'BV1xx411c7mD');
  service.dispose();
});


test('comment：带 bv 时也按解析后的 oid 去重', async () => {
  const { service, sent } = makeWriter();
  const first = await service.comment({ bv: 'BV1xx411c7mD', message: '同一条视频', manual: true });
  assert.equal(first.ok, true);
  assert.equal(sent[0].oid, '456');
  const second = await service.comment({ bv: 'BV1xx411c7mD', message: '同一条视频', manual: true });
  assert.equal(second.ok, false);
  assert.equal(second.error, 'duplicate');
  assert.equal(sent.length, 1);
  service.dispose();
});

test('comment：关掉自动评论后，用户手动点发仍可发', async () => {
  const { service, sent } = makeWriter();
  service.saveSettings({ enabled: true, autoWrite: { mode: 'auto', comment: false, dynamic: true } });
  const res = await service.comment({ oid: '123', message: '手动发', manual: true });
  assert.equal(res.ok, true);
  assert.equal(sent.length, 1);
  service.dispose();
});
