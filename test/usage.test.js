'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const usage = require('../src/hall/usage');

const NOW = new Date(2026, 10, 9, 12, 0, 0);

function makeCache(rows = {}, identity = {}) {
  return {
    version: 7,
    record: {
      identity: { formatVersion: 4, createdAt: NOW.getTime(), cwd: '/tmp/ws', ...identity },
      rows,
    },
  };
}

function row(val) {
  return { ver: 1, seq: 1, val };
}

function writeSession(dir, name, payload) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, JSON.stringify(payload));
  return file;
}

test('loadSession 取出 token / 模型 / 标题 / 时间', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-usage-'));
  const file = writeSession(dir, 'session-abc.json', makeCache({
    title: row('修一下登录页'),
    tokenUsage: row({ totals: { uncachedInputTokens: 120, outputTokens: 80, cacheReadTokens: 1000, cacheWriteTokens: 0 } }),
    sessionStats: row({ turns: 3, steps: 9, llmMs: 5000 }),
    modelSelection: row({ lastUsed: { provider: 'deepseek-official', model: 'deepseek-flash' } }),
    sessionListMetadata: row({ lastPromptAt: NOW.getTime() - 3600000 }),
  }));

  const s = usage.loadSession(file);
  assert.equal(s.id, 'session-abc');
  assert.equal(s.title, '修一下登录页');
  assert.equal(s.tokens.input, 120);
  assert.equal(s.tokens.output, 80);
  assert.equal(s.tokens.cacheRead, 1000);
  assert.equal(s.turns, 3);
  assert.equal(s.model, 'deepseek-flash');
  assert.equal(usage.totalTokens(s.tokens), 1200);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('loadSession 对坏文件返回 null', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-usage-'));
  const file = path.join(dir, 'session-bad.json');
  fs.writeFileSync(file, '{ not json');
  assert.equal(usage.loadSession(file), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('readSessions 只读 session-*.json，坏文件跳过', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-usage-'));
  writeSession(dir, 'session-a.json', makeCache({ title: row('A') }));
  writeSession(dir, 'session-bad.json', { nope: true });
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'ignore me');

  const list = usage.readSessions(dir);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, 'A');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('summarize 汇总今日、本周、模型分布与最近会话', () => {
  const today = NOW.getTime();
  const yesterday = new Date(NOW.getTime() - 86400000).getTime();
  const old = new Date(NOW.getTime() - 30 * 86400000).getTime();

  const sessions = [
    {
      id: 'session-1', title: '今天', cwd: '/a', createdAt: today - 1000, lastPromptAt: today,
      tokens: { input: 100, output: 50, cacheRead: 500, cacheWrite: 0 },
      turns: 2, steps: 4, llmMs: 1000, decodeTokens: 50, model: 'deepseek-flash', provider: 'deepseek-official',
    },
    {
      id: 'session-2', title: '昨天', cwd: '/b', createdAt: yesterday - 1000, lastPromptAt: yesterday,
      tokens: { input: 30, output: 10, cacheRead: 0, cacheWrite: 0 },
      turns: 1, steps: 1, llmMs: 500, decodeTokens: 10, model: 'deepseek-pro', provider: 'deepseek-official',
    },
    {
      id: 'session-3', title: '上个月', cwd: '/c', createdAt: old - 1000, lastPromptAt: old,
      tokens: { input: 5, output: 5, cacheRead: 0, cacheWrite: 0 },
      turns: 1, steps: 1, llmMs: 200, decodeTokens: 5, model: 'deepseek-flash', provider: 'deepseek-official',
    },
  ];

  const out = usage.summarize(sessions, NOW);
  assert.equal(out.totals.sessions, 3);
  assert.equal(out.totals.turns, 4);
  assert.equal(out.totals.tokens.total, 700);
  assert.equal(out.today.tokens, 650);
  assert.equal(out.today.turns, 2);
  assert.equal(out.week.length, 7);
  assert.equal(out.week[6].isToday, true);
  assert.equal(out.week[5].tokens, 40);
  assert.equal(out.models[0].model, 'deepseek-flash');
  assert.equal(out.models[0].sessions, 2);
  assert.equal(out.recent[0].id, 'session-1');
  assert.equal(out.recent.length, 3);
});

test('summarize 空数据不报错并给出提示', () => {
  const out = usage.summarize([], NOW);
  assert.equal(out.ok, true);
  assert.equal(out.totals.sessions, 0);
  assert.equal(out.week.length, 7);
  assert.ok(out.note.includes('DSH'));
});

test('dayKey 用本地日期', () => {
  assert.equal(usage.dayKey(new Date(2026, 0, 2, 23, 59)), '2026-01-02');
});
