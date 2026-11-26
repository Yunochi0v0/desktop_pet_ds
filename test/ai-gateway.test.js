'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const G = require('../src/ai-gateway');

const MODEL = {
  id: 'm1',
  name: '测试',
  providerLabel: '测试供应商',
  model: 'foo-chat',
  baseUrl: 'https://foo.test/v1',
  maxTokens: 900,
  temperature: 0.4,
  reasoning: false,
};

test('请求体的 model / max_tokens 永远取条目，渲染层改不了', () => {
  const body = G.buildChatBody(MODEL, {
    messages: [{ role: 'user', content: 'hi' }],
    model: '别的模型',
    max_tokens: 99999,
    temperature: 1.9,
    stream: false,
  });
  assert.equal(body.model, 'foo-chat');
  assert.equal(body.max_tokens, 900);
  assert.equal(body.stream, true);
  // 条目温度优先于渲染层传的
  assert.equal(body.temperature, 0.4);
});

test('推理模型不发 temperature', () => {
  const body = G.buildChatBody({ ...MODEL, reasoning: true }, {
    messages: [],
    temperature: 0.9,
  });
  assert.equal('temperature' in body, false);
});

test('只透传白名单字段', () => {
  const body = G.buildChatBody(MODEL, {
    messages: [],
    api_key: 'sk-should-not-pass',
    baseUrl: 'https://evil.test',
    seed: 123,
  });
  assert.equal('api_key' in body, false);
  assert.equal('baseUrl' in body, false);
  assert.equal('seed' in body, false);
});

test('测试连接只发最小请求，且不带人格 / 工具', () => {
  const body = G.buildTestBody(MODEL);
  assert.equal(body.model, 'foo-chat');
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 128);
  assert.equal(body.messages.length, 1);
  assert.equal('tools' in body, false);
  assert.equal('response_format' in body, false);
  // 测试连接不带 temperature：kimi-k3 这类模型只接受固定采样值
  assert.equal('temperature' in body, false);
});

test('测试连接对任何模型都不发 temperature', () => {
  const body = G.buildTestBody({ ...MODEL, reasoning: true });
  assert.equal('temperature' in body, false);
});

test('DeepSeek 余额解析', () => {
  const res = G.parseBalance('deepseek', {
    is_available: true,
    balance_infos: [{ currency: 'CNY', total_balance: '12.34' }],
  });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 12.34);
  assert.equal(res.currency, 'CNY');
});

test('Moonshot 余额解析', () => {
  const res = G.parseBalance('moonshot', { data: { available_balance: 5.5 } });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 5.5);
});

test('智谱余额解析', () => {
  const res = G.parseBalance('zhipu', { data: { balance: 8 } });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 8);
});

test('自定义余额深搜常见字段', () => {
  const res = G.parseBalance('custom', { result: { account: { availableBalance: 3.2 } } });
  assert.equal(res.ok, true);
  assert.equal(res.amount, 3.2);
});

test('解析不到余额时返回 ok:false 而不是 0', () => {
  const res = G.parseBalance('custom', { message: 'no balance api' });
  assert.equal(res.ok, false);
  assert.equal(res.amount, null);
});

test('错误文案按状态码分流', () => {
  assert.match(G.describeHttpError(401, 'DeepSeek'), /Key 无效/);
  assert.match(G.describeHttpError(429, 'Kimi'), /太频繁/);
  assert.match(G.describeHttpError(500, 'GLM'), /暂时不可用/);
  assert.match(G.describeNetworkError(new Error('fetch failed'), 'Kimi'), /连不上 Kimi/);
});
