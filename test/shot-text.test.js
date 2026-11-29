'use strict';
const test = require('node:test');
const assert = require('node:assert');
const shot = require('../src/shot-text');

test('clean：去首尾空白、压缩行内空格与多余空行', () => {
  assert.equal(shot.clean('  a   b \n\n\n\nc  '), 'a b\n\nc');
  assert.equal(shot.clean(''), '');
});

test('isSensitive：密码 / 验证码 / password 都算', () => {
  assert.equal(shot.isSensitive('你的验证码是 123456'), true);
  assert.equal(shot.isSensitive('考试时间：12 月 3 日'), false);
  assert.equal(shot.isSensitive('Please enter your password'), true);
});

test('tooShort：少于 4 个非空白字符算空', () => {
  assert.equal(shot.tooShort(' ab '), true);
  assert.equal(shot.tooShort('交材料了'), false);
});
