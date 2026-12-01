'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { installReadonlySkill, skillBody } = require('../src/bili/skill');

test('skill：首次安装写入 SKILL.md，含端口和 token 路径', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-skill-'));
  const res = installReadonlySkill({ port: 4321, tokenPath: '/tmp/token', statePath: '/tmp/state.json' }, { home });
  assert.equal(res.changed, true);
  assert.ok(fs.existsSync(res.file));
  const body = fs.readFileSync(res.file, 'utf8');
  assert.match(body, /name: bili-readonly/);
  assert.match(body, /127\.0\.0\.1:4321|PORT=/);
  assert.match(body, /没有写路由/);
  assert.match(body, /不要假装有结果/);
  assert.match(body, /团队模式/);
  assert.match(body, /最多查 3 次/);
});

test('skill：内容没变不重写，改动端口会更新', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-skill-'));
  const first = installReadonlySkill({ port: 1111 }, { home });
  const stat1 = fs.statSync(first.file).mtimeMs;
  const second = installReadonlySkill({ port: 1111 }, { home });
  assert.equal(second.changed, false);
  assert.equal(fs.statSync(second.file).mtimeMs, stat1);
  const third = installReadonlySkill({ port: 2222 }, { home });
  assert.equal(third.changed, true);
  assert.match(fs.readFileSync(third.file, 'utf8'), /127\.0\.0\.1:2222|PORT=/);
  assert.notEqual(skillBody({ port: 1111 }), skillBody({ port: 2222 }));
});
