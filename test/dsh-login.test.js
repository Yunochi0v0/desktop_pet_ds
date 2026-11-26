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

test('网络类失败翻译成可操作的话（Windows 代理/防火墙常见）', () => {
  const msg = login.explainLoginError('fetch failed');
  assert.match(msg, /platform\.deepseek\.com/);
  assert.match(msg, /复制登录链接/);

  assert.match(login.explainLoginError('getaddrinfo ENOTFOUND platform.deepseek.com'), /网络/);
});

test('证书失败单独提示系统时间/代理', () => {
  assert.match(login.explainLoginError('unable to verify the first certificate'), /证书/);
});

test('不认识的错误原样返回，不吞信息', () => {
  assert.equal(login.explainLoginError('平台返回 HTTP 403（forbidden）'), '平台返回 HTTP 403（forbidden）');
});
