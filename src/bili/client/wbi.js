'use strict';

// B 站 WBI 签名（纯函数，不联网、不依赖 Electron）
// 参考实现：img_key + sub_key 拼起来，按固定 64 位表重排取前 32 位，
// 参数按 key 排序、过滤 !'()* 后拼 query，再算 w_rid = md5(query + mixinKey)。

const crypto = require('node:crypto');

const MIXIN_KEY_ENC_TAB = Object.freeze([
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
]);

const FILTER_RE = /[!'()*]/g;

function md5(text) {
  return crypto.createHash('md5').update(String(text), 'utf8').digest('hex');
}

/** imgKey/subKey 允许直接传 nav 返回的完整 URL，自动取文件名去扩展名。 */
function keyOf(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  const base = text.split('/').pop() || '';
  return base.replace(/\.(png|jpg|jpeg|webp)$/i, '');
}

/** 从 img_key/sub_key 生成 32 位 mixinKey。 */
function getMixinKey(imgKey, subKey) {
  const raw = keyOf(imgKey) + keyOf(subKey);
  if (raw.length < 64) throw new Error('wbi-key-too-short');
  return MIXIN_KEY_ENC_TAB.map((n) => raw[n]).join('').slice(0, 32);
}

/** 过滤 WBI 不允许的字符；空值也过滤。 */
function cleanParams(params) {
  const out = {};
  const src = params && typeof params === 'object' ? params : {};
  for (const [key, value] of Object.entries(src)) {
    if (value == null) continue;
    const text = String(value);
    if (!text) continue;
    out[key] = text.replace(FILTER_RE, '');
  }
  return out;
}

/**
 * 给参数加上 wts 和 w_rid。
 * @param {object} params 业务参数
 * @param {{imgKey:string, subKey:string}} keys nav 返回的 wbi_img
 * @param {number} timestamp 秒级时间戳，测试可注入
 * @returns {Record<string,string>}
 */
function encWbi(params, keys, timestamp) {
  const src = keys && typeof keys === 'object' ? keys : {};
  const mixinKey = getMixinKey(src.imgKey, src.subKey);
  const wts = Number.isFinite(Number(timestamp))
    ? Math.round(Number(timestamp))
    : Math.round(Date.now() / 1000);
  const signed = cleanParams({ ...(params || {}), wts });
  const query = Object.keys(signed)
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(signed[key])}`)
    .join('&');
  return { ...signed, w_rid: md5(query + mixinKey) };
}

/** 把签名后的参数拼成 query string（wts/w_rid 一起）。 */
function toQuery(params) {
  return Object.keys(params || {})
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
    .join('&');
}

module.exports = { MIXIN_KEY_ENC_TAB, md5, keyOf, getMixinKey, cleanParams, encWbi, toQuery };
