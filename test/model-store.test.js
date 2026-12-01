'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createModelStore } = require('../src/model-store');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-models-'));
}

const CUSTOM_ART = {
  low: { pot: 'low-pot.png' },
  high: { pot: 'high-pot.png' },
  max: { pot: 'max-pot.png' },
};

test('首次启动自动创建内置三条条目并落盘，默认 DS', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir, now: () => 1763380000000 });
  const list = store.list();
  // 2026-11-17：DS / Kimi / GLM 一起预置，Kimi 和 GLM 只差用户填 Key
  assert.deepEqual(list.map((m) => m.id), ['ds', 'kimi', 'glm']);
  assert.equal(store.getActive().id, 'ds');
  assert.equal(fs.existsSync(path.join(dir, 'models.json')), true);
});

test('新增自定义模型：校验失败不落盘', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const bad = store.upsert({
    name: '缺立绘',
    provider: 'custom',
    model: 'x',
    baseUrl: 'https://x.test/v1',
    artTemplate: 'custom',
    art: {},
  });
  assert.equal(bad.ok, false);
  assert.equal(store.list().length, 3);
});

test('新增自定义模型：三张必填齐了就能落盘并切换', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const res = store.upsert({
    name: '本地模型',
    provider: 'custom',
    model: 'local-chat',
    baseUrl: 'https://local.test/v1',
    maxTokens: 900,
    artTemplate: 'custom',
    art: CUSTOM_ART,
  });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(store.list().length, 4);
  assert.equal(store.setActive(res.model.id).ok, true);
  assert.equal(store.getActive().model, 'local-chat');

  // 重开一个 store 实例，activeId 必须还在
  const again = createModelStore({ userDataDir: dir });
  assert.equal(again.getActive().id, res.model.id);
});

test('更新已有条目不会丢 id / 创建时间', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir, now: () => 1000 });
  const created = store.upsert({
    name: 'A',
    provider: 'custom',
    model: 'a',
    baseUrl: 'https://a.test',
    artTemplate: 'ds',
  }).model;
  const updated = store.upsert(
    { id: created.id, name: 'A2', model: 'a2', maxTokens: 2000 },
    { allowId: true }
  );
  assert.equal(updated.ok, true);
  assert.equal(updated.model.id, created.id);
  assert.equal(updated.model.createdAt, created.createdAt);
  assert.equal(updated.model.name, 'A2');
  assert.equal(updated.model.maxTokens, 2000);
  // 没传 art 时保留原值（这里是空对象）
  assert.deepEqual(updated.model.art, { low: {}, high: {}, max: {} });
});

test('立绘复制进 userData，条目只记文件名，URL 走 petart 协议', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const model = store.upsert({
    name: '自定义',
    provider: 'custom',
    model: 'x',
    baseUrl: 'https://x.test',
    artTemplate: 'custom',
    art: CUSTOM_ART,
  }).model;

  const src = path.join(dir, 'pick.png');
  fs.writeFileSync(src, 'not-really-a-png');

  const res = store.saveArt(model.id, 'high', 'sleep', src);
  assert.equal(res.ok, true, res.error);
  assert.equal(fs.existsSync(path.join(dir, 'models', model.id, 'art', 'high-sleep.png')), true);

  const after = store.get(model.id);
  assert.equal(after.artResolved.high.sleep, `petart://art/${model.id}/high-sleep.png`);
  assert.equal(after.artResolved.high.pot, `petart://art/${model.id}/high-pot.png`);
});

test('立绘拒绝非图片扩展名与超大文件', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const model = store.upsert({
    name: '自定义',
    provider: 'custom',
    model: 'x',
    baseUrl: 'https://x.test',
    artTemplate: 'ds',
  }).model;

  const bad = path.join(dir, 'x.gif');
  fs.writeFileSync(bad, 'x');
  assert.equal(store.saveArt(model.id, 'high', 'pot', bad).ok, false);

  const big = path.join(dir, 'big.png');
  fs.writeFileSync(big, Buffer.alloc(5 * 1024 * 1024 + 1));
  assert.equal(store.saveArt(model.id, 'high', 'pot', big).ok, false);
});

test('clearArt 同时删条目与磁盘文件', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const model = store.upsert({
    name: '自定义',
    provider: 'custom',
    model: 'x',
    baseUrl: 'https://x.test',
    artTemplate: 'ds',
  }).model;
  const src = path.join(dir, 'a.png');
  fs.writeFileSync(src, 'x');
  store.saveArt(model.id, 'low', 'pot', src);
  const target = path.join(dir, 'models', model.id, 'art', 'low-pot.png');
  assert.equal(fs.existsSync(target), true);

  assert.equal(store.clearArt(model.id, 'low', 'pot').ok, true);
  assert.equal(fs.existsSync(target), false);
  assert.equal(store.get(model.id).art.low.pot, undefined);
});

test('立绘不齐的草稿可以存在，但不能切换过去', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  // 缺 max-pot 的 custom 条目不能直接保存；先用 ds 模板建条目，再逐张补图
  const ok = store.upsert({
    name: '草稿',
    provider: 'custom',
    model: 'draft',
    baseUrl: 'https://draft.test',
    artTemplate: 'ds',
  });
  assert.equal(ok.ok, true);
  const id = ok.model.id;

  // 通过 saveArt 只传两张，条目会切到 custom 但 max 仍缺
  const p = path.join(dir, 'a.png');
  fs.writeFileSync(p, 'x');
  store.saveArt(id, 'low', 'pot', p);
  store.saveArt(id, 'high', 'pot', p);

  const res = store.setActive(id);
  assert.equal(res.ok, false);
  assert.match(res.error, /极致/);
});

test('人格文本随条目保存，并能读回', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const res = store.upsert({
    name: '有人格',
    provider: 'custom',
    model: 'x',
    baseUrl: 'https://x.test',
    artTemplate: 'ds',
    persona: '你是测试角色，只说实话。',
  });
  assert.equal(res.ok, true);
  assert.equal(store.get(res.model.id).persona, '你是测试角色，只说实话。');
});

test('删除模型：删非当前条目不影响 active，删当前条目自动顺延', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });

  assert.equal(store.remove('kimi').ok, true);
  assert.deepEqual(store.list().map((m) => m.id), ['ds', 'glm']);
  assert.equal(store.getActive().id, 'ds');

  assert.equal(store.remove('ds').ok, true);
  assert.deepEqual(store.list().map((m) => m.id), ['glm']);
  assert.equal(store.getActive().id, 'glm');
});

test('删除模型：至少留一个', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  store.remove('kimi');
  store.remove('glm');
  const res = store.remove('ds');
  assert.equal(res.ok, false);
  assert.match(res.error, /至少/);
});

test('排序：只接受完整排列，顺序会落盘', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });

  assert.equal(store.reorder(['glm', 'ds']).ok, false);
  assert.equal(store.reorder(['glm', 'ds', 'kimi']).ok, true);
  assert.deepEqual(store.list().map((m) => m.id), ['glm', 'ds', 'kimi']);

  const again = createModelStore({ userDataDir: dir });
  assert.deepEqual(again.list().map((m) => m.id), ['glm', 'ds', 'kimi']);
});

test('当前模型上传单张立绘不会把它变成不合法的 active 条目', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });
  const src = path.join(dir, 'one.png');
  fs.writeFileSync(src, 'not-really-a-png');

  // ds 是预置条目（artTemplate=ds，不要求上传）。传一张图会切到 custom，
  // 但只传了一张，三档必填不齐；不能让它以 active 身份留下来。
  const before = store.getActive();
  assert.equal(before.id, 'ds');
  const res = store.saveArt('ds', 'high', 'sleep', src);
  assert.equal(res.ok, false);
  const after = store.get('ds');
  assert.equal(after.artTemplate, 'ds');
  assert.deepEqual(after.art, { low: {}, high: {}, max: {} });
  assert.equal(fs.existsSync(path.join(dir, 'models', 'ds', 'art', 'high-sleep.png')), false);
});

test('预置兴趣迁移：空兴趣补出厂值，用户填过的不覆盖', () => {
  const dir = tmpDir();
  const first = createModelStore({ userDataDir: dir });
  first.list();
  const file = path.join(dir, 'models.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete raw.presetInterestsVersion;
  const ds = raw.models.find((m) => m.id === 'ds');
  ds.interests = { like: [], dislike: [], keywords: [] };
  const kimi = raw.models.find((m) => m.id === 'kimi');
  kimi.interests = { like: ['我自己填的'], dislike: [], keywords: [] };
  fs.writeFileSync(file, JSON.stringify(raw));

  const store = createModelStore({ userDataDir: dir });
  assert.ok(store.get('ds').interests.like.includes('AI娘小剧场'));
  assert.deepEqual(store.get('kimi').interests.like, ['我自己填的']);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).presetInterestsVersion, 1);
});
