'use strict';

// 「今天的工作台」这一栏的判据只有三条：
//   1. 昨天的会话不能混进今天（跨午夜时最容易错）；
//   2. 会话要按 cwd 归到工作区，标题优先用 DSH 记的名字；
//   3. 明细有上限，多出来的用 more 交代，而不是把卡片撑爆。
// DOM 部分不在这里测，靠实机看。

const test = require('node:test');
const assert = require('node:assert');

const Daylog = require('../src/hall/daylog.js');

function at(y, m, d, h, min) {
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0).getTime();
}

const NOW = new Date(at(2026, 11, 10, 23, 30));

function session(id, cwd, title, ts) {
  return { id, cwd, title, lastPromptAt: ts, createdAt: ts };
}

test('只统计今天的会话，昨天的即使更新也不行', () => {
  const out = Daylog.fromSessions(
    [
      session('session-a', '/w/alpha', '今天上午的活', at(2026, 11, 10, 9, 12)),
      session('session-b', '/w/alpha', '昨天没做完的', at(2026, 11, 9, 23, 58)),
    ],
    NOW
  );
  assert.strictEqual(out.count, 1);
  assert.deepStrictEqual(out.rows.map((r) => r.id), ['session-a']);
});

test('按 cwd 归工作区，标题优先取 DSH 记的名字', () => {
  const out = Daylog.fromSessions(
    [
      session('session-a', '/Users/me/Desktop/桌宠', '每日小结', at(2026, 11, 10, 22, 45)),
      session('session-b', '/Users/me/Desktop/桌宠', '彩蛋', at(2026, 11, 10, 21, 10)),
      session('session-c', '/Users/me/Desktop/线代', '课件梳理', at(2026, 11, 10, 18, 2)),
    ],
    NOW,
    [
      { path: '/Users/me/Desktop/桌宠', title: '桌宠' },
      { path: '/Users/me/Desktop/线代', title: '线代' },
    ]
  );

  assert.strictEqual(out.count, 3);
  assert.strictEqual(out.projectCount, 2);
  // 最近活跃的排在前面
  assert.strictEqual(out.projects[0].title, '桌宠');
  assert.strictEqual(out.projects[0].count, 2);
  assert.strictEqual(out.rows[0].time, '22:45');
});

test('没有 title 的会话标成未命名，交给渲染层降级显示', () => {
  const out = Daylog.fromSessions(
    [session('session-a', '/w/alpha', '未命名会话', at(2026, 11, 10, 8, 5))],
    NOW
  );
  assert.strictEqual(out.rows[0].named, false);
  assert.strictEqual(out.rows[0].project, 'alpha');
});

test('明细最多 4 条，多出来的记进 more', () => {
  const mk = (i) => session('session-' + i, '/w/alpha', '会话 ' + i, at(2026, 11, 10, 10, i));
  const out = Daylog.fromSessions([1, 2, 3, 4, 5, 6].map(mk), NOW);
  assert.strictEqual(out.count, 6);
  assert.strictEqual(out.rows.length, Daylog.MAX_ROWS);
  assert.strictEqual(out.more, 2);
  // 倒序：最新的一分钟排第一
  assert.strictEqual(out.rows[0].time, '10:06');
});

test('缓存为空 = 今天没开工作台，不是错误', () => {
  const out = Daylog.fromSessions([], NOW);
  assert.strictEqual(out.count, 0);
  assert.strictEqual(out.projectCount, 0);
  assert.deepStrictEqual(out.rows, []);
});

test('没有 cwd 的会话归到「未知工作区」，不会抛', () => {
  const out = Daylog.fromSessions([session('session-a', '', '孤儿会话', at(2026, 11, 10, 12))], NOW);
  assert.strictEqual(out.projects[0].title, '未知工作区');
  assert.strictEqual(out.count, 1);
});

test('clockText 补零，0 时间戳返回空串', () => {
  assert.strictEqual(Daylog.clockText(at(2026, 11, 10, 7, 5)), '07:05');
  assert.strictEqual(Daylog.clockText(0), '');
});
