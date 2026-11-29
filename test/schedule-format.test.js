'use strict';

const test = require('node:test');
const assert = require('node:assert');
const Format = require('../src/schedule-format');

test('serialize 写入完成状态、勾选时间和关联待办', () => {
  const text = Format.serialize({
    weekKey: '2026-W48',
    summary: '这周把开题写完',
    days: [{
      date: '2026-11-29',
      blocks: [
        { start: '10:00', end: '11:00', task: '选题', action: '列关键词', done: true, doneAt: 1795958000000, todoId: 'p123' },
        { start: '14:00', end: '15:00', task: '读文献', done: false },
      ],
    }],
  });
  assert.match(text, /## 11-29 周日/);
  assert.match(text, /- \[x\] 10:00–11:00 选题 · 列关键词 <!-- pet:schedule doneAt=1795958000000 todoId=p123 -->/);
  assert.match(text, /- \[ \] 14:00–15:00 读文献/);
});

test('parse 还原完成状态和元信息', () => {
  const text = [
    '# 本周安排 · 2026-W48',
    '',
    '> 这周把开题写完',
    '',
    '## 11-29 周日',
    '- [x] 10:00–11:00 选题 · 列关键词 <!-- pet:schedule doneAt=1795958000000 todoId=p123 -->',
    '- [ ] 14:00–15:00 读文献',
  ].join('\n');
  const schedule = Format.parse(text, '2026-W48');
  assert.equal(schedule.summary, '这周把开题写完');
  assert.equal(schedule.days.length, 1);
  assert.deepEqual(schedule.days[0].blocks[0], {
    start: '10:00', end: '11:00', task: '选题', action: '列关键词',
    done: true, doneAt: 1795958000000, todoId: 'p123',
  });
  assert.equal(schedule.days[0].blocks[1].done, undefined);
});

test('parse 兼容旧格式（没有 checkbox / 注释）', () => {
  const text = '## 11-29 周日\n- 10:00–11:00 旧任务\n';
  const schedule = Format.parse(text, '2026-W48');
  assert.equal(schedule.days[0].blocks[0].task, '旧任务');
  assert.equal(schedule.days[0].blocks[0].done, undefined);
});

test('parse 空内容返回 null', () => {
  assert.equal(Format.parse('', '2026-W48'), null);
  assert.equal(Format.parse('# 本周安排\n\n> 只有标题\n', '2026-W48'), null);
});
