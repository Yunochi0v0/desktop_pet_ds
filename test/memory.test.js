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

test('单条遗忘返回原始行，可直接撤销', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    fs.writeFileSync(
      path.join(petDir, 'memory.log'),
      '- [2026-11-09] (偏好) 称呼我为阿哲\n',
      'utf8'
    );

    const target = memory.readEntries(dir)[0];
    const removed = memory.removeEntry(dir, target.id);
    assert.equal(removed.ok, true);
    assert.match(removed.removedText, /称呼我为阿哲/);

    const restored = memory.importEntries(dir, [removed.removedText]);
    assert.equal(restored.ok, true);
    assert.equal(restored.added, 1);
    assert.equal(memory.readEntries(dir).length, 1);
  });
});

test('编辑单条：保留日期与类型，只换正文', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    fs.writeFileSync(
      path.join(petDir, 'memory.log'),
      '- [2026-11-09] (偏好) 称呼我为阿哲\n- [2026-11-08] (习惯) 回答不超过三句\n',
      'utf8'
    );

    const target = memory.readEntries(dir).find((e) => e.text === '称呼我为阿哲');
    const result = memory.updateEntry(dir, target.id, '叫我阿哲就行');

    assert.equal(result.ok, true);
    const entries = memory.readEntries(dir);
    assert.equal(entries.length, 2);
    const updated = entries.find((e) => e.text === '叫我阿哲就行');
    assert.equal(updated.at, '2026-11-09');
    assert.equal(updated.kind, '偏好');
    assert.equal(entries.some((e) => e.text === '称呼我为阿哲'), false);
  });
});

test('编辑单条：空正文被拒绝', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    fs.writeFileSync(path.join(petDir, 'memory.log'), '- [2026-11-09] (偏好) 称呼我为阿哲\n', 'utf8');

    const target = memory.readEntries(dir)[0];
    const result = memory.updateEntry(dir, target.id, '   ');
    assert.equal(result.ok, false);
    assert.match(result.message, /不能为空/);
  });
});

test('导入记忆：按日期+类型+正文去重，不覆盖已有', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    fs.writeFileSync(path.join(petDir, 'memory.log'), '- [2026-11-09] (偏好) 称呼我为阿哲\n', 'utf8');

    const result = memory.importEntries(dir, [
      { at: '2026-11-09', kind: '偏好', text: '称呼我为阿哲' },
      { at: '2026-11-07', kind: '习惯', text: '回答不超过三句' },
      '这个字符串不是标准格式',
    ]);

    assert.equal(result.ok, true);
    // 重复的那条不加，非标准字符串被忽略
    assert.equal(result.added, 1);
    assert.equal(memory.readEntries(dir).length, 2);
  });
});

test('导出条目只包含 at/kind/text', () => {
  withWorkspace((dir) => {
    const petDir = path.join(dir, '.pet');
    fs.mkdirSync(petDir, { recursive: true });
    fs.writeFileSync(path.join(petDir, 'memory.log'), '- [2026-11-09] (偏好) 称呼我为阿哲\n', 'utf8');

    const data = memory.exportEntries(dir);
    assert.equal(data.version, 1);
    assert.equal(data.entries.length, 1);
    assert.deepEqual(Object.keys(data.entries[0]).sort(), ['at', 'kind', 'text']);
  });
});
