'use strict';

const test = require('node:test');
const assert = require('node:assert');
const login = require('../src/hall/dsh-login');

test('桌面端身份头：Windows/macOS 用 desktop-*，其余用 web', () => {
  const win = login.clientHeaders('win32', '0.2.6', 'zh-CN');
  assert.equal(win['x-client-platform'], 'desktop-win');
  assert.equal(win['x-client-locale'], 'zh_CN');
  assert.equal(win['x-client-bundle-id'], '');
  assert.equal(win['x-client-version'], '0.2.6');

  assert.equal(login.clientHeaders('darwin', '0.2.6', 'zh_CN')['x-client-platform'], 'desktop-mac');
  assert.equal(login.clientHeaders('linux', '0.2.6', 'en-US')['x-client-platform'], 'web');
  assert.equal(login.clientHeaders('linux', '0.2.6', 'en-US')['x-client-locale'], 'en_US');
});

test('时区偏移是「相对 UTC 的秒数」，符号与 getTimezoneOffset 相反', () => {
  const seconds = Number(login.clientHeaders('win32', '1', 'zh_CN')['x-client-timezone-offset']);
  assert.equal(seconds, -new Date().getTimezoneOffset() * 60);
});

test('422 的字段级报错能翻译成人话（这次的真实返回）', () => {
  const raw = '{"detail":[{"loc":"header.x-client-platform"}]}';
  assert.equal(
    login.describeHttpError(422, raw),
    '平台返回 HTTP 422（header.x-client-platform）'
  );
});

test('多个缺失字段会全部列出来；非 JSON 响应退化成截断文本', () => {
  const raw = '{"detail":[{"loc":"header.x-client-platform"},{"loc":"body.code"}]}';
  assert.equal(
    login.describeHttpError(422, raw),
    '平台返回 HTTP 422（header.x-client-platform、body.code）'
  );
  assert.equal(login.describeHttpError(502, 'Bad Gateway'), '平台返回 HTTP 502（Bad Gateway）');
  assert.equal(login.describeHttpError(500, ''), '平台返回 HTTP 500');
});
