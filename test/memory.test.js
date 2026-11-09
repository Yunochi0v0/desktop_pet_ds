'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const memory = require('../src/hall/memory');

function withWorkspace(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-pet-memory-'));
  try {
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('解析记忆行：日期、类型、正文', () => {
  const text = [
    '# 注释行会被忽略',
    '- [2026-11-09] (偏好) 称呼我为阿哲',
    '* [2026-11-08] 回答不超过三句',
    '这行不是条目',
    '',
  ].join('\n');

  const entries = memory.parseEntries(text);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { at: '2026-11-09', kind: '偏好', text: '称呼我为阿哲' });
  // 没写类型时默认「事实」
  assert.deepEqual(entries[1], { at: '2026-11-08', kind: '事实', text: '回答不超过三句' });
});

test('去重：同日期同类型同正文只保留一条', () => {
  const entries = memory.dedupe([
    { at: '2026-11-09', kind: '偏好', text: '称呼我为阿哲' },
    { at: '2026-11-09', kind: '偏好', text: '称呼我为阿哲' },
    { at: '2026-11-09', kind: '偏好', text: '回答短一点' },
  ]);

  assert.equal(entries.length, 2);
  assert.equal(entries[0].id.length, 10);
});

test('摘要块包含协议和已记下的条目', () => {
  const block = memory.renderBlock([
    { at: '2026-11-09', kind: '偏好', text: '称呼我为阿哲' },
  ]);

  assert.match(block, /## 记忆/);
  assert.match(block, /### 已经记下的/);
  assert.match(block, /称呼我为阿哲/);
});

test('单条遗忘：只删目标行，注释和其他条目保留', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    const logFile = path.join(petDir, 'memory.log');
    fs.writeFileSync(
      logFile,
      [
        '# 我自己的备注',
        '- [2026-11-09] (偏好) 称呼我为阿哲',
        '- [2026-11-08] (习惯) 回答不超过三句',
        '',
      ].join('\n'),
      'utf8'
    );

    const before = memory.readEntries(dir);
    assert.equal(before.length, 2);

    const target = before.find((entry) => entry.text === '称呼我为阿哲');
    const result = memory.removeEntry(dir, target.id);

    assert.equal(result.ok, true);
    assert.equal(result.removed, 1);

    const after = memory.readEntries(dir);
    assert.equal(after.length, 1);
    assert.equal(after[0].text, '回答不超过三句');

    const raw = fs.readFileSync(logFile, 'utf8');
    assert.match(raw, /我自己的备注/);
    assert.doesNotMatch(raw, /称呼我为阿哲/);
  });
});

test('单条遗忘：id 不存在时返回可读错误，不改文件', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    const logFile = path.join(petDir, 'memory.log');
    const original = '- [2026-11-09] (偏好) 称呼我为阿哲\n';
    fs.writeFileSync(logFile, original, 'utf8');

    const result = memory.removeEntry(dir, 'not-a-real-id');
    assert.equal(result.ok, false);
    assert.match(result.message, /不在日志/);
    assert.equal(fs.readFileSync(logFile, 'utf8'), original);
  });
});
