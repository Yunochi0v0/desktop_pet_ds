// DS 的人格有两份：桌宠渲染层的 SYSTEM_PROMPT（真正对话用的）
// 和 model-presets 的 PRESET_PERSONA.ds（工作台搬人格用的）。
// 两边不能 require 同一个文件，只能靠这个测试防漂移。

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function rendererSystemPrompt() {
  const src = fs.readFileSync(path.join(ROOT, 'src/renderer.js'), 'utf8');
  const m = src.match(/const SYSTEM_PROMPT = `([\s\S]*?)`;/);
  assert.ok(m, 'renderer.js 里找不到 SYSTEM_PROMPT');
  return m[1];
}

test('PRESET_PERSONA.ds 与桌宠的 SYSTEM_PROMPT 一致', () => {
  const P = require('../src/model-presets');
  const normalize = (text) => String(text).replace(/\r\n/g, '\n');
  assert.equal(normalize(P.PRESET_PERSONA.ds), normalize(rendererSystemPrompt()),
    'DS 人格两份不一致：改 src/renderer.js 的 SYSTEM_PROMPT 时，'
    + '同步改 src/model-presets.js 的 DS_PERSONA');
});

test('DS 人格非空，能出现在工作台的角色下拉里', () => {
  const P = require('../src/model-presets');
  assert.ok(P.PRESET_PERSONA.ds.trim().length > 100);
  assert.ok(P.PRESET_IDS.includes('ds'));
});

test('轻量档只保留身份 / 说话方式 / 示例', () => {
  const persona = require('../src/hall/persona');
  const P = require('../src/model-presets');
  const tone = persona.petPersonaBlock({
    enabled: true, text: P.PRESET_PERSONA.kimi, level: 'tone', modelName: 'Kimi',
  });
  assert.ok(tone.includes('【说话方式】'));
  assert.ok(!tone.includes('【工作模式】'));
  assert.ok(!tone.includes('【关于 GLM】'));
});

test('完整档原样搬，没有分段标记的自定义人格轻量档也不切碎', () => {
  const persona = require('../src/hall/persona');
  const P = require('../src/model-presets');
  const full = persona.petPersonaBlock({
    enabled: true, text: P.PRESET_PERSONA.kimi, level: 'full', modelName: 'Kimi',
  });
  assert.ok(full.includes('【工作模式】'));

  const custom = '你是一只话很少的猫。\n喜欢窗台。';
  const tone = persona.petPersonaBlock({
    enabled: true, text: custom, level: 'tone', modelName: '自定义',
  });
  assert.ok(tone.includes('喜欢窗台'));
});

test('桌宠人格档位会落盘，读回来还是同一个档', () => {
  const os = require('node:os');
  const persona = require('../src/hall/persona');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-persona-'));
  try {
    persona.writePetPersona(dir, {
      enabled: true, modelId: 'kimi', modelName: 'Kimi', text: 'x', level: 'tone',
    });
    assert.equal(persona.readPetPersona(dir).level, 'tone');
    persona.writePetPersona(dir, {
      enabled: true, modelId: 'kimi', modelName: 'Kimi', text: 'x', level: 'oops',
    });
    assert.equal(persona.readPetPersona(dir).level, 'full');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
