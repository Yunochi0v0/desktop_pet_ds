'use strict';

/**
 * DSH 版本适配检查。
 *
 * 工作台大量依赖 DSH 的 DOM 与会话日志格式，版本差太远时不会「明显坏掉」，
 * 而是按钮点了没反应。这里只做软检查：诊断页明确写出「低于适配版本」，
 * 不阻止连接，避免把能用的小版本差异也挡在门外。
 */

const MIN_DSH_VERSION = '0.2.2';

function parseVersion(text) {
  const match = String(text == null ? '' : text).match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersion(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function checkDshVersion(text) {
  const min = parseVersion(MIN_DSH_VERSION);
  const found = parseVersion(text);
  if (!found) {
    return {
      ok: false,
      known: false,
      version: '',
      min: MIN_DSH_VERSION,
      message: '读不到 DSH 版本；工作台按 ' + MIN_DSH_VERSION + ' 适配，升级后再试。',
    };
  }
  const version = found.join('.');
  const ok = compareVersion(found, min) >= 0;
  return {
    ok,
    known: true,
    version,
    min: MIN_DSH_VERSION,
    message: ok
      ? 'DSH ' + version + ' · 适配 ' + MIN_DSH_VERSION + '+'
      : 'DSH ' + version + ' 低于适配版本 ' + MIN_DSH_VERSION + '；升级 DSH 后再用工作台。',
  };
}

module.exports = { MIN_DSH_VERSION, parseVersion, compareVersion, checkDshVersion };
