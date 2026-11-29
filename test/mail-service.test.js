'use strict';
const test = require('node:test');
const assert = require('node:assert');
const mail = require('../src/mail-service');

test('validateConfig：地址像邮箱、授权码至少 8 位', () => {
  assert.equal(mail.validateConfig({ user: '12345@qq.com', pass: 'abcdefgh' }).ok, true);
  assert.equal(mail.validateConfig({ user: '不是邮箱', pass: 'abcdefgh' }).code, 'address');
  assert.equal(mail.validateConfig({ user: 'a@b.com', pass: '123' }).code, 'auth');
});

test('maskAddress：只露前两位', () => {
  assert.equal(mail.maskAddress('12345678@qq.com'), '12***@qq.com');
  assert.equal(mail.maskAddress('abc@x.com'), 'ab***@x.com');
});

test('classifyError：常见失败翻成有限错误码', () => {
  assert.equal(mail.classifyError(new Error('LOGIN failed')), 'auth');
  assert.equal(mail.classifyError(new Error('self signed certificate')), 'tls');
  assert.equal(mail.classifyError(new Error('connect ETIMEDOUT')), 'network');
  assert.equal(mail.classifyError(new Error('Too many requests')), 'rate');
});

test('normalizeConfig：天数收敛到 1—30，密码去空白', () => {
  const c = mail.normalizeConfig({ user: 'a@b.com', pass: 'ab cd ef gh', days: 99 });
  assert.equal(c.pass, 'abcdefgh');
  assert.equal(c.days, 30);
  assert.equal(c.host, 'imap.qq.com');
});

test('provider：163 / iCloud 换 host，标签可读', () => {
  const c = mail.normalizeConfig({ user: 'a@163.com', pass: 'abcdefgh', provider: '163' });
  assert.equal(c.host, 'imap.163.com');
  assert.equal(c.provider, '163');
  assert.equal(mail.providerLabel('icloud'), 'iCloud 邮箱');
  assert.equal(mail.providerLabel('unknown'), 'QQ 邮箱');
});

test('custom：自填学校 IMAP 地址，去协议/路径', () => {
  const c = mail.normalizeConfig({ provider: 'custom', host: ' imaps://imap.xxx.edu.cn/imap ', user: 'a@xxx.edu.cn', pass: '12345678' });
  assert.equal(c.host, 'imap.xxx.edu.cn');
  assert.equal(c.provider, 'custom');
  const bad = mail.validateConfig({ provider: 'custom', host: '', user: 'a@xxx.edu.cn', pass: '12345678' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'host');
  assert.equal(mail.providerLabel('custom'), '学校 / 其他邮箱');
});
