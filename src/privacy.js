// =============================================================================
// Prompt Pet · 第三方隐私线索
//
// 只做一件事：从「她准备写进记忆的摘要」里挑出像别人称谓的词，
// 让界面能问一句「要不要连别人的事一起记」。不带称谓的真名不猜，宁可少问。
// =============================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Privacy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SURNAMES =
    '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤';
  // 「许老师」「张医生」「李同学」；「房东」「老板」这类本身就能单独成词。
  const ROLE_RE = new RegExp(
    '(' +
      '(?:[' + SURNAMES + '][\\u4e00-\\u9fa5]?)' +
      '(?:老师|同学|同事|医生|经理|教授|师兄|师姐|阿姨|叔叔|哥哥|姐姐)' +
      '|(?:房东|老板|师傅)' +
    ')',
    'g'
  );

  function thirdPartyNames(text) {
    const out = [];
    const seen = new Set();
    const raw = String(text || '');
    let m = ROLE_RE.exec(raw);
    while (m) {
      const name = m[1];
      if (!seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
      m = ROLE_RE.exec(raw);
    }
    ROLE_RE.lastIndex = 0;
    return out.slice(0, 5);
  }

  return { thirdPartyNames: thirdPartyNames };
});
