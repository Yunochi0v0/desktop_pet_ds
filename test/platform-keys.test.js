'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { toPlatformKeys, GLYPHS } = require('../src/shared/platform-keys');

test('快捷键文案：macOS 原样保留', () => {
  assert.equal(toPlatformKeys('⌘J', true), '⌘J');
  assert.equal(toPlatformKeys('⌃⌥H', true), '⌃⌥H');
  assert.equal(toPlatformKeys('⌘⇧F', true), '⌘⇧F');
});

test('快捷键文案：Windows 换成 Ctrl / Alt / Shift', () => {
  assert.equal(toPlatformKeys('⌘J', false), 'Ctrl+J');
  assert.equal(toPlatformKeys('⌘K', false), 'Ctrl+K');
  assert.equal(toPlatformKeys('⌘,', false), 'Ctrl+,');
  assert.equal(toPlatformKeys('⌘R', false), 'Ctrl+R');
  assert.equal(toPlatformKeys('⌘1', false), 'Ctrl+1');
  assert.equal(toPlatformKeys('⌃⌥H', false), 'Ctrl+Alt+H');
  assert.equal(toPlatformKeys('⌃⌥P', false), 'Ctrl+Alt+P');
  assert.equal(toPlatformKeys('⌃⌥Q', false), 'Ctrl+Alt+Q');
  assert.equal(toPlatformKeys('⌘⇧F', false), 'Ctrl+Shift+F');
  assert.equal(toPlatformKeys('⌘⏎', false), 'Ctrl+⏎');
});

test('快捷键文案：已经双写的「⌘/Ctrl」不会变成 Ctrl+Ctrl', () => {
  assert.equal(toPlatformKeys('⌘/Ctrl+↵ 发送', false), 'Ctrl+↵ 发送');
  assert.equal(toPlatformKeys('⌘/Ctrl+Ctrl+↵', false), 'Ctrl+Ctrl+↵');
  assert.equal(toPlatformKeys('⌃/Ctrl+↵', false), 'Ctrl+↵');
});

test('快捷键文案：没有符号的文本原样返回', () => {
  assert.equal(toPlatformKeys('Esc 关闭', false), 'Esc 关闭');
  assert.equal(toPlatformKeys('', false), '');
  assert.equal(toPlatformKeys(null, false), '');
});

test('快捷键文案：只有目标符号会被识别', () => {
  assert.equal(GLYPHS.test('⌘'), true);
  assert.equal(GLYPHS.test('Ctrl+J'), false);
});
