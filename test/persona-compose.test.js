// 人格合成（D79）：工作台内人格 + 桌宠模式人格 → 一个托管块。
// 单独 require persona.js（纯 fs，不依赖 electron）。
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const persona = require('../src/hall/persona');

function tmpWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-persona-'));
  fs.mkdirSync(path.join(dir, '.pet'), { recursive: true });
  return dir;
}

test('只有桌宠模式人格时：不带工作台的默认语气段', () => {
  const ws = tmpWorkspace();
  persona.writePetPersona(ws, {
    enabled: true,
    modelId: 'kimi',
    modelName: 'Kimi',
    text: '你是 Kimi。',
  });
  const text = persona.composePersona(ws, 'off');
  assert.match(text, /桌宠模式人格/);
  assert.match(text, /你是 Kimi/);
  assert.doesNotMatch(text, /说话方式/);
});

test('两个都启用时：工作台人格在前，桌宠人格在后', () => {
  const ws = tmpWorkspace();
  persona.writePetPersona(ws, { enabled: true, modelId: 'ds', modelName: '大肥鱼', text: '你是大肥鱼。' });
  const text = persona.composePersona(ws, 'tone');
  const wsIdx = text.indexOf('说话方式');
  const petIdx = text.indexOf('桌宠模式人格');
  assert.ok(wsIdx >= 0);
  assert.ok(petIdx > wsIdx);
});

test('桌宠模式人格没启用时，合成结果就是工作台人格', () => {
  const ws = tmpWorkspace();
  persona.writePetPersona(ws, { enabled: false, modelId: 'ds', modelName: '大肥鱼', text: '你是大肥鱼。' });
  const text = persona.composePersona(ws, 'tone');
  assert.doesNotMatch(text, /桌宠模式人格/);
  assert.match(text, /说话方式/);
});

test('什么都没启用时合成空串，不会留下空块', () => {
  const ws = tmpWorkspace();
  assert.equal(persona.composePersona(ws, 'off'), '');
});

test('老配置没有 wsPersonaOn：按 level 兜底判断是否启用', () => {
  const ws = tmpWorkspace();
  fs.writeFileSync(
    path.join(ws, '.pet', 'config.json'),
    JSON.stringify({ level: 'tone', lastLevel: 'tone', scope: 'team', memory: false }),
  );
  assert.equal(persona.readConfig(ws).wsPersonaOn, true);

  fs.writeFileSync(
    path.join(ws, '.pet', 'config.json'),
    JSON.stringify({ level: 'off', lastLevel: 'tone', scope: 'team', memory: false }),
  );
  assert.equal(persona.readConfig(ws).wsPersonaOn, false);
});
