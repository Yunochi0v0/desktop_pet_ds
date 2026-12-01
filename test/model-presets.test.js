// 内置预置（DS / Kimi / GLM）：首装、老用户补条目、人格文本约束
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createModelStore } = require('../src/model-store');
const P = require('../src/model-presets');
const R = require('../src/model-registry');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-presets-'));
}

test('首次启动就有 DS / Kimi / GLM 三条，默认仍是 DS', () => {
  const store = createModelStore({ userDataDir: tmpDir() });
  const ids = store.list().map((m) => m.id);
  assert.deepEqual(ids, ['ds', 'kimi', 'glm']);
  assert.equal(store.getActive().id, 'ds');
});

test('老用户只有 ds 时补进 kimi / glm，且不覆盖已有条目', () => {
  const dir = tmpDir();
  fs.writeFileSync(
    path.join(dir, 'models.json'),
    JSON.stringify({
      version: 1,
      activeId: 'ds',
      models: [
        {
          id: 'ds',
          name: '我的 DS',
          provider: 'deepseek',
          model: 'deepseek-chat',
          baseUrl: 'https://api.deepseek.com',
          maxTokens: 2400,
          temperature: 0.5,
          artTemplate: 'ds',
        },
      ],
    })
  );

  const store = createModelStore({ userDataDir: dir });
  const list = store.list();
  assert.deepEqual(list.map((m) => m.id), ['ds', 'kimi', 'glm']);

  const ds = store.get('ds');
  assert.equal(ds.name, '我的 DS');
  assert.equal(ds.maxTokens, 2400);
  assert.equal(ds.temperature, 0.5);

  assert.equal(store.getActive().id, 'ds');
});

test('补过一次之后不再重复补：删掉的条目不会自己回来', () => {
  const dir = tmpDir();
  const first = createModelStore({ userDataDir: dir });
  assert.equal(first.list().length, 3);

  const file = path.join(dir, 'models.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  raw.models = raw.models.filter((m) => m.id !== 'glm');
  fs.writeFileSync(file, JSON.stringify(raw));

  const second = createModelStore({ userDataDir: dir });
  assert.deepEqual(second.list().map((m) => m.id), ['ds', 'kimi']);
});

test('Kimi / GLM 自带人格，且是可直接使用的 system prompt', () => {
  const { presetModels, PRESET_PERSONA } = P;
  const [, kimi, glm] = presetModels(1);
  for (const [model, must] of [
    [kimi, ['Kimi', '长笛', '嘉豪', '不确认恋爱关系', '不编造结果']],
    [glm, ['GLM', '黑猫', '铃铛', '摸鱼', '不确认恋爱关系', '不编造结果']],
  ]) {
    // 人格在代码里（PRESET_PERSONA），条目里是空的
    assert.equal(model.persona, '');
    const text = PRESET_PERSONA[model.id];
    assert.ok(text.length > 200, '人格文本太短');
    assert.ok(text.length <= 8000, '超过模型条目 8000 字上限');
    for (const word of must) {
      assert.ok(text.includes(word), `缺少关键约束：${word}`);
    }
  }
});

test('GLM 人格明确写「不是狐娘」，避免画错角色', () => {
  assert.ok(P.GLM_PERSONA.includes('不是狐娘'));
});

test('三个预置条目都能通过校验，且预设模板不要求上传立绘', () => {
  for (const preset of P.presetModels(1)) {
    const model = R.normalizeModel(preset, preset.id);
    const check = R.validateModel(model);
    assert.equal(check.ok, true, `${preset.id} 校验失败：${JSON.stringify(check.errors)}`);
    assert.notEqual(model.artTemplate, 'custom');
  }
});

test('切到 Kimi / GLM 后立绘走预设法，缺的状态回落到同档待机', () => {
  const store = createModelStore({ userDataDir: tmpDir() });
  assert.equal(store.setActive('kimi').ok, true);
  assert.equal(store.getActive().id, 'kimi');

  const kimi = store.get('kimi');
  assert.match(kimi.artResolved.low.pot, /models\/kimi\/low-pot\.png$/);
  assert.match(kimi.artResolved.high.idle, /models\/kimi\/high-idle\.png$/);
  assert.match(kimi.artResolved.max.cheer, /models\/kimi\/max-cheer\.png$/);

  assert.equal(store.setActive('glm').ok, true);
  assert.match(store.get('glm').artResolved.high.pot, /models\/glm\/high-pot\.png$/);
});

test('Kimi / GLM 的动作立绘已接入，走神按档补图，缺的慌张回落到同档待机', () => {
  const store = createModelStore({ userDataDir: tmpDir() });

  const kimi = store.get('kimi').artResolved;
  assert.match(kimi.high.code, /models\/kimi\/high-code\.png$/);
  assert.match(kimi.high.cheer, /models\/kimi\/high-cheer\.png$/);
  assert.match(kimi.max.sad, /models\/kimi\/max-sad\.png$/);
  assert.match(kimi.max.sleep, /models\/kimi\/max-sleep\.png$/);
  assert.match(kimi.high.idle, /models\/kimi\/high-idle\.png$/);
  assert.match(kimi.max.idle, /models\/kimi\/max-idle\.png$/);
  assert.match(kimi.high.panic, /models\/kimi\/high-pot\.png$/);

  const glm = store.get('glm').artResolved;
  assert.match(glm.high.code, /models\/glm\/high-code\.png$/);
  assert.match(glm.max.cheer, /models\/glm\/max-cheer\.png$/);
  assert.match(glm.high.idle, /models\/glm\/high-idle\.png$/);
  assert.match(glm.max.idle, /models\/glm\/max-idle\.png$/);
  assert.match(glm.max.panic, /models\/glm\/max-pot\.png$/);
});

test('Kimi / GLM 的离线台词是分桶结构，并带关键词彩蛋', () => {
  const { presetModels } = P;
  const [, kimi, glm] = presetModels(1);

  for (const [model, eggKeys] of [
    [kimi, ['嘉豪', '长笛', '书', 'Kimi', 'GLM']],
    [glm, ['摸鱼', '铃铛', '猫', 'Kimi', 'GLM']],
  ]) {
    const off = R.normalizeOffline(model.offline);
    assert.equal(Array.isArray(off), false);
    for (const bucket of ['first', 'morning', 'afternoon', 'night', 'low', 'high', 'praise', 'insult', 'thanks', 'work', 'fallback']) {
      assert.ok(Array.isArray(off[bucket]) && off[bucket].length > 0, `${model.id} 缺桶：${bucket}`);
    }
    assert.deepEqual(Object.keys(off.eggs), eggKeys);
    const total = Object.keys(off)
      .filter((k) => k !== 'eggs')
      .reduce((sum, k) => sum + off[k].length, 0);
    assert.ok(total >= 30, `${model.id} 台词太少：${total}`);
  }
});

test('挑句会按时间 / 情绪 / 意图落到对应桶', () => {
  const lib = require('../src/offline-persona');
  const off = R.normalizeOffline(P.presetModels(1)[1].offline);

  assert.equal(lib.pickLineFrom(off, { hour: 8, turns: 3, mood: { v: 0 } }).bucket, 'morning');
  assert.equal(lib.pickLineFrom(off, { hour: 23, turns: 3, mood: { v: 0 } }).bucket, 'night');
  assert.equal(lib.pickLineFrom(off, { hour: 15, turns: 3, mood: { v: -0.6 } }).bucket, 'low');
  assert.equal(lib.pickLineFrom(off, { hour: 15, turns: 3, mood: { v: 0.6 } }).bucket, 'high');
  assert.equal(lib.pickLineFrom(off, { text: '你真棒', turns: 3, mood: { v: 0 } }).bucket, 'praise');
});

test('旧版平铺 offline 会升级成分桶，已是分桶的不覆盖', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'models.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      activeId: 'kimi',
      presetsSeeded: 1,
      models: [
        { id: 'kimi', name: 'Kimi', provider: 'moonshot', model: 'm', baseUrl: 'https://a.test', artTemplate: 'kimi', offline: ['a', 'b', 'c', 'd', 'e', 'f'] },
        { id: 'glm', name: 'GLM', provider: 'zhipu', model: 'm', baseUrl: 'https://b.test', artTemplate: 'glm', offline: { morning: ['我自己写的'] } },
      ],
    })
  );

  const store = createModelStore({ userDataDir: dir });
  assert.equal(Array.isArray(store.get('kimi').offline), false);
  assert.ok(store.get('kimi').offline.eggs['嘉豪']);
  // 已经是分桶的条目不动
  assert.deepEqual(store.get('glm').offline, { morning: ['我自己写的'] });
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).presetOfflineVersion, 2);
});

test('猜拳与十连胜彩蛋台词按角色注入，且不写进 models.json', () => {
  const dir = tmpDir();
  const store = createModelStore({ userDataDir: dir });

  const ds = store.get('ds');
  assert.equal(ds.game.moves, '你出了[{p}]，本小姐出了[{f}]');
  assert.match(ds.game.egg.give, /他走之前留过话/);

  const kimi = store.get('kimi');
  assert.equal(kimi.game.invite, '出拳吧。你先。');
  assert.match(kimi.game.win, /合上书/);
  assert.match(kimi.game.egg.give, /手滑/);
  assert.match(kimi.game.egg.seen[1], /一个字都没看过/);

  const glm = store.get('glm');
  assert.match(glm.game.win, /尾巴/);
  assert.match(glm.game.egg.stop, /先停一下/);
  assert.match(glm.game.egg.keep, /跑不掉/);

  // 台词随代码走，不落盘：改一版代码老用户就能拿到
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'models.json'), 'utf8'));
  assert.equal(raw.models.some((m) => Object.prototype.hasOwnProperty.call(m, 'game')), false);
});

test('内置人格留在代码里：预置条目不落盘 700 多字人格', () => {
  const store = createModelStore({ userDataDir: tmpDir() });

  for (const id of ['kimi', 'glm']) {
    const m = store.get(id);
    assert.equal(m.persona, '', `${id} 的 persona 不该写进 models.json`);
    assert.equal(m.preset, id);
    assert.ok(m.personaBuiltin.length > 500);
    // 有效人格仍能拿到，渲染层/工作台都靠它
    assert.equal(m.personaResolved, m.personaBuiltin);
  }

  // DS 也有内置文本（2026-11-19 起）：工作台要能把 DS 的人格搬进工作区，
  // 文本与 renderer 的 SYSTEM_PROMPT 一致，由 persona-ds-sync.test.js 守着
  const ds = store.get('ds');
  assert.equal(ds.persona, '', 'DS 的内置人格同样不写进 models.json');
  assert.ok(ds.personaBuiltin.length > 200);
  assert.equal(ds.personaResolved, ds.personaBuiltin);
  assert.equal(ds.preset, 'ds');
});

test('保存不带 persona 不会动内置人格；写了就覆盖，清空就还原', () => {
  const store = createModelStore({ userDataDir: tmpDir() });
  const builtin = store.get('kimi').personaBuiltin;

  // 模型中心只提交其它字段
  const saved = store.upsert({ id: 'kimi', maxTokens: 1600 }, { allowId: true });
  assert.equal(saved.ok, true);
  assert.equal(store.get('kimi').personaResolved, builtin);
  assert.equal(store.get('kimi').personaEdited, false);

  // 用户写了人格
  const edited = store.upsert({ id: 'kimi', persona: '我改过的人格' }, { allowId: true });
  assert.equal(edited.ok, true);
  assert.equal(store.get('kimi').personaResolved, '我改过的人格');
  assert.equal(store.get('kimi').personaEdited, true);

  // 清空 = 回到内置
  const reset = store.upsert({ id: 'kimi', persona: '' }, { allowId: true });
  assert.equal(reset.ok, true);
  assert.equal(store.get('kimi').personaResolved, builtin);
});

test('旧 Kimi K2 出厂模型名迁到 kimi-k3，自定义条目不动', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'models.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 1,
      activeId: 'kimi',
      presetsSeeded: 1,
      models: [
        {
          id: 'kimi',
          name: 'Kimi',
          provider: 'moonshot',
          model: 'kimi-k2-0905-preview',
          baseUrl: 'https://api.moonshot.cn/v1',
          artTemplate: 'kimi',
        },
        {
          id: 'mine',
          name: '我的 Kimi 代理',
          provider: 'custom',
          model: 'kimi-k2-0905-preview',
          baseUrl: 'https://example.test/v1',
          artTemplate: 'ds',
        },
      ],
    })
  );

  const store = createModelStore({ userDataDir: dir });
  assert.equal(store.get('kimi').model, 'kimi-k3');
  // K3 锁死采样参数，迁移时必须把 reasoning 打开
  assert.equal(store.get('kimi').reasoning, true);
  // 只迁预置条目：用户自己建的同名模型保留原值
  assert.equal(store.get('mine').model, 'kimi-k2-0905-preview');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).presetModelVersion, 1);
});

test('三个预置模型自带 AI 娘向的出厂兴趣 / 不喜欢 / 搜索词', () => {
  for (const preset of P.presetModels(1)) {
    const interests = R.normalizeInterests(preset.interests);
    assert.equal(interests.like.length, 12, `${preset.id} 喜欢不足`);
    assert.equal(interests.dislike.length, 10, `${preset.id} 不喜欢不足`);
    assert.equal(interests.keywords.length, 10, `${preset.id} 搜索词不足`);
    const all = [...interests.like, ...interests.dislike, ...interests.keywords].join(' ');
    for (const word of ['AI娘小剧场', 'AI', 'vibe coding', 'Agent', 'DSH']) {
      assert.ok(all.includes(word), `${preset.id} 缺少 AI 娘要素：${word}`);
    }
    assert.ok(interests.keywords.includes('AI娘小剧场'), `${preset.id} 搜索词缺 AI娘小剧场`);
  }
});
