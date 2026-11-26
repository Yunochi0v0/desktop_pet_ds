'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const R = require('../src/model-registry');

function customModel(art) {
  return {
    id: 'm_test',
    name: '测试模型',
    provider: 'custom',
    model: 'foo-chat',
    baseUrl: 'https://example.com/v1',
    maxTokens: 800,
    artTemplate: 'custom',
    art: art || {},
  };
}

const FULL_CUSTOM_ART = {
  low: { pot: 'low-pot.png' },
  high: { pot: 'high-pot.png' },
  max: { pot: 'max-pot.png' },
};

test('自定义形象缺必填三张时拒绝保存', () => {
  const res = R.validateModel(customModel({}));
  assert.equal(res.ok, false);
  const fields = res.errors.map((e) => e.field).sort();
  assert.deepEqual(fields, ['art.high.pot', 'art.low.pot', 'art.max.pot']);
});

test('自定义形象三张齐了就能保存', () => {
  const res = R.validateModel(customModel(FULL_CUSTOM_ART));
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});

test('预设形象不需要上传立绘', () => {
  const res = R.validateModel({
    name: 'Kimi',
    model: 'kimi-k2',
    baseUrl: 'https://api.moonshot.cn/v1',
    artTemplate: 'kimi',
  });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});

test('缺 Base URL / 模型 ID / 非法 token 会被拦下', () => {
  const res = R.validateModel({
    name: '',
    model: '',
    baseUrl: 'ftp://x',
    maxTokens: 0,
    artTemplate: 'ds',
  });
  assert.equal(res.ok, false);
  const fields = res.errors.map((e) => e.field);
  assert.ok(fields.includes('name'));
  assert.ok(fields.includes('model'));
  assert.ok(fields.includes('baseUrl'));
  assert.ok(fields.includes('maxTokens'));
});

test('自定义立绘缺状态时回落到同档待机', () => {
  const model = R.normalizeModel(customModel(FULL_CUSTOM_ART));
  const url = R.resolveArt(model, 'high', 'sleep');
  assert.equal(url, './models-art/m_test/high-pot.png');
});

test('自定义立绘全空时回落到 DS 对应档', () => {
  const model = R.normalizeModel(customModel({}));
  const url = R.resolveArt(model, 'max', 'sleep');
  assert.equal(url, './assets/pet-max-sleep.png');
});

test('Kimi 预设：有图的状态走专属图，走神已补，缺的慌张回落同档待机', () => {
  const model = R.normalizeModel({
    id: 'k',
    name: 'Kimi',
    provider: 'moonshot',
    model: 'kimi-k2',
    baseUrl: 'https://api.moonshot.cn/v1',
    artTemplate: 'kimi',
  });
  assert.equal(R.resolveArt(model, 'high', 'sleep'), './assets/models/kimi/high-sleep.png');
  assert.equal(R.resolveArt(model, 'high', 'code'), './assets/models/kimi/high-code.png');
  assert.equal(R.resolveArt(model, 'high', 'idle'), './assets/models/kimi/high-idle.png');
  assert.equal(R.resolveArt(model, 'max', 'idle'), './assets/models/kimi/max-idle.png');
  assert.equal(R.resolveArt(model, 'high', 'panic'), './assets/models/kimi/high-pot.png');
  assert.equal(R.resolveArt(model, 'low', 'cheer'), './assets/models/kimi/low-pot.png');
});

test('条目里的立绘只保留纯文件名，挡住路径穿越', () => {
  const model = R.normalizeModel(
    customModel({
      low: { pot: '../../secret.bin' },
      high: { pot: '/etc/passwd' },
      max: { pot: 'max.png' },
    })
  );
  assert.equal(model.art.low.pot, 'secret.bin');
  assert.equal(model.art.high.pot, 'passwd');
  assert.equal(model.art.max.pot, 'max.png');
});

test('命名空间键可逆，且只认自己的前缀', () => {
  const key = R.namespaceKey('m_abc', 'chat_history');
  assert.equal(key, 'model:m_abc:chat_history');
  assert.equal(R.modelIdFromKey(key), 'm_abc');
  assert.equal(R.modelIdFromKey('chat_history'), '');
  assert.equal(R.namespaceKey(null, 'favor'), 'model:ds:favor');
});

test('只有人格/情感/记忆类键进命名空间', () => {
  assert.equal(R.isScopedKey('chat_history'), true);
  assert.equal(R.isScopedKey('pet_daily'), true);
  assert.equal(R.isScopedKey('pet_pos'), false);
  assert.equal(R.isScopedKey('pet_thinking_depth'), false);
});

test('请求地址拼接不会出现双斜杠', () => {
  const model = R.normalizeModel({
    name: 'x',
    model: 'y',
    baseUrl: 'https://example.com/v1/',
    artTemplate: 'ds',
  });
  assert.equal(R.chatUrl(model), 'https://example.com/v1/chat/completions');
});

test('默认 DS 条目沿用旧「标准」档的 token 上限', () => {
  const ds = R.createDefaultModel(1763380000000);
  assert.equal(ds.id, 'ds');
  assert.equal(ds.maxTokens, 1600);
  assert.equal(ds.artTemplate, 'ds');
  assert.equal(R.resolveArt(ds, 'high', 'pot'), './assets/pet-high.png');
});
