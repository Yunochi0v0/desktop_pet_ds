// 截图文字的清洗与隐私判断：纯函数，主进程与测试共用。
'use strict';

const SENSITIVE_RE = /(密码|口令|验证码|校验码|动态码|短信码|一次性密码|password|passcode|passwd|captcha|otp)/i;

/** 把 OCR 的碎行拼成可读的一段：去首尾空白、压缩空行、行内多空格。 */
function clean(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

/** 出现密码/验证码字样就整张跳过，不送模型、不写任何文件。 */
function isSensitive(text) {
  return SENSITIVE_RE.test(String(text || ''));
}

/** 太短（少于 4 个非空白字符）当作没认出字。 */
function tooShort(text) {
  return String(text || '').replace(/\s/g, '').length < 4;
}

module.exports = { clean, isSensitive, tooShort, SENSITIVE_RE };
