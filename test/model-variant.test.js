'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { VARIANTS, variantOf, isPreset, hayOf } = require('../src/hall/model-variant.js');

test('预设三档：DeepSeek', () => {
  assert.equal(variantOf('deepseek-official', 'deepseek-flash'), 'ds');
  assert.equal(variantOf('deepseek-account', 'deepseek-flash'), 'ds');
  assert.equal(variantOf('deepseek-official', 'deepseek-r1'), 'ds');
  assert.equal(variantOf('', 'DeepSeek-V3'), 'ds');
});

test('预设三档：Kimi', () => {
  assert.equal(variantOf('moonshotai-cn', 'kimi-k3'), 'kimi');
  assert.equal(variantOf('moonshot', 'kimi-k2'), 'kimi');
  assert.equal(variantOf('', 'Kimi-K3-0905'), 'kimi');
});

test('预设三档：GLM', () => {
  assert.equal(variantOf('glm', 'glm-4-plus'), 'glm');
  assert.equal(variantOf('zhipu', 'glm-4.5'), 'glm');
  assert.equal(variantOf('', 'ChatGLM4'), 'glm');
});

test('三档之外一律 other', () => {
  assert.equal(variantOf('ark', 'doubao-pro'), 'other');
  assert.equal(variantOf('openai', 'gpt-4o'), 'other');
  assert.equal(variantOf('qwen', 'qwen-max'), 'other');
  assert.equal(variantOf('anthropic', 'claude-sonnet'), 'other');
  assert.equal(variantOf('custom', 'my-finetune'), 'other');
});

test('空值不误判成预设', () => {
  assert.equal(variantOf('', ''), 'other');
  assert.equal(variantOf(null, undefined), 'other');
  assert.equal(isPreset('', ''), false);
});

test('isPreset 与 VARIANTS 一致', () => {
  assert.deepEqual(VARIANTS, ['ds', 'kimi', 'glm']);
  assert.equal(isPreset('deepseek-official', 'deepseek-flash'), true);
  assert.equal(isPreset('moonshotai-cn', 'kimi-k3'), true);
  assert.equal(isPreset('glm', 'glm-4-plus'), true);
  assert.equal(isPreset('ark', 'doubao-pro'), false);
});

test('hayOf 归一化大小写与空段', () => {
  assert.equal(hayOf('DS', 'DeepSeek-Flash', null), 'ds deepseek-flash');
  assert.equal(hayOf('', '', ''), '');
});

test('大写/混合大小写同样命中', () => {
  assert.equal(variantOf('DEEPSEEK-OFFICIAL', 'DEEPSEEK-FLASH'), 'ds');
  assert.equal(variantOf('MoonshotAI-CN', 'KIMI-K3'), 'kimi');
  assert.equal(variantOf('GLM', 'GLM-4-PLUS'), 'glm');
});
