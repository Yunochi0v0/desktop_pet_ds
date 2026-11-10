// =============================================================================
// 招式库目录的一致性检查
//
// 这里最容易出的错是「目录里写了，正文文件忘了加」，以及 id 重名。
// 这两种错在界面上表现都只是「点了没反应」，靠肉眼很难发现，所以放进单测。
// =============================================================================

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PLAYS_DIR = path.join(__dirname, '..', 'src', 'hall', 'plays');

function loadCatalog() {
  const code = fs.readFileSync(path.join(PLAYS_DIR, 'catalog.js'), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox);
  return sandbox.window;
}

const catalog = loadCatalog();

test('招式 id 不重复', () => {
  const ids = catalog.HALL_PLAYS.map((p) => p.id);
  assert.strictEqual(new Set(ids).size, ids.length, '有重复 id：' + ids.join(','));
});

test('每条招式的阶段都在阶段表里', () => {
  const stages = new Set(catalog.HALL_PLAY_STAGES.map((s) => s.id));
  for (const play of catalog.HALL_PLAYS) {
    assert.ok(stages.has(play.stage), play.id + ' 的阶段不存在：' + play.stage);
  }
});

test('每个阶段至少有一条招式', () => {
  for (const stage of catalog.HALL_PLAY_STAGES) {
    const count = catalog.HALL_PLAYS.filter((p) => p.stage === stage.id).length;
    assert.ok(count > 0, '阶段 ' + stage.id + ' 是空的');
  }
});

test('每条招式都有标题、摘要和触发词', () => {
  for (const play of catalog.HALL_PLAYS) {
    assert.ok(play.title && play.title.length <= 20, play.id + ' 标题不合适');
    assert.ok(play.summary && play.summary.length <= 40, play.id + ' 摘要不合适');
    assert.ok(Array.isArray(play.triggers) && play.triggers.length > 0, play.id + ' 没有触发词');
  }
});

test('每条招式的正文文件都存在且不是空壳', () => {
  for (const play of catalog.HALL_PLAYS) {
    const file = path.join(PLAYS_DIR, play.id + '.md');
    assert.ok(fs.existsSync(file), '缺正文：' + play.id + '.md');
    const body = fs.readFileSync(file, 'utf8').trim();
    assert.ok(body.length > 200, play.id + ' 的正文太短，可能是没写完');
    assert.ok(body.startsWith('# '), play.id + ' 的正文应该以一级标题开头');
  }
});

test('正文里没有残留英文原文的大段抄袭痕迹', () => {
  // 只检查最常见的几个英文小标题，防止以后误把上游原文直接丢进来
  const englishHeads = ['## When to use', '## Overview', '## Rationalizations'];
  for (const play of catalog.HALL_PLAYS) {
    const body = fs.readFileSync(path.join(PLAYS_DIR, play.id + '.md'), 'utf8');
    for (const head of englishHeads) {
      assert.ok(!body.includes(head), play.id + ' 里还有英文原文段落：' + head);
    }
  }
});

test('每条正文都有可复制的提示词模版', () => {
  // 详情页是给人看的说明，复制按钮只复制第一个代码块。
  // 少一条模版，用户复制到的就是一整段解释，粘给 AI 完全没用。
  for (const play of catalog.HALL_PLAYS) {
    const body = fs.readFileSync(path.join(PLAYS_DIR, play.id + '.md'), 'utf8');
    const m = body.match(/```[a-zA-Z0-9-]*\r?\n([\s\S]*?)```/);
    assert.ok(m, play.id + ' 没有提示词模版代码块');
    assert.ok(m[1].trim().length > 80, play.id + ' 的提示词模版太短，可能没写完');
  }
});
