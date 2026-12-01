'use strict';

// =============================================================================
// B 站接入 · 聊天指令解析（纯函数）
//
// 桌宠聊天没有工具调用，只能用关键词/BV 号识别「她，去看看 B 站」这类话。
// 只认明确的看/搜/停，不劫持「B 站是什么」这种普通提问。
// =============================================================================

(function init(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BiliIntent = api;
})(typeof window !== 'undefined' ? window : null, function factory() {
  const BV_RE = /BV[0-9A-Za-z]{10}/;
  const BILI_RE = /(b\s*站|哔哩哔哩|bilibili)/i;

  function cleanKeyword(value) {
    return String(value == null ? '' : value)
      .replace(/^[「『"'\s]+|[」』"'\s]+$/g, '')
      .replace(/[，。！？、,.!?]+$/g, '')
      .trim()
      .slice(0, 40);
  }

  /**
   * @param {string} text
   * @returns {{type:'watch', bv?:string, keyword?:string}|{type:'stop'}|null}
   */
  function parseBiliIntent(text) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw || raw.length > 240) return null;

    // 发动态 / 评论 / 收件箱：先于「看到 BV 就 watch」判断
    const dyn = /^(?:帮我|替我)?\s*(?:发|写)(?:一)?条(?:\s*(?:b\s*站|哔哩哔哩|bilibili)\s*)?动态\s*[:：]?\s*([\s\S]+)$/i.exec(raw);
    if (dyn) {
      const message = String(dyn[1] || '').trim();
      if (message) return { type: 'dynamic', message };
    }

    const commentFirst = /^(?:在|给)?\s*(BV[0-9A-Za-z]{10})\s*(?:这个)?(?:视频)?\s*(?:下面|底下|下)?\s*(?:评论|留言)(?:一句|一下)?\s*[:：]?\s*([\s\S]+)$/.exec(raw);
    if (commentFirst) {
      const message = String(commentFirst[2] || '').trim();
      if (message) return { type: 'comment', bv: commentFirst[1], message };
    }
    const commentSecond = /^评论\s*(BV[0-9A-Za-z]{10})\s*[:：]?\s*([\s\S]+)$/.exec(raw);
    if (commentSecond) {
      const message = String(commentSecond[2] || '').trim();
      if (message) return { type: 'comment', bv: commentSecond[1], message };
    }

    if (/(?:谁|有没有人)\s*(?:找过我|找我)|^(?:打开|看看)?\s*收件箱$/.test(raw)) {
      return { type: 'inbox' };
    }

    const bv = BV_RE.exec(raw);
    if (bv) return { type: 'watch', bv: bv[0] };

    if (/^(?:别看了|别看了吧|不看了|停止|停下)$/.test(raw)) return { type: 'stop' };

    if (!BILI_RE.test(raw)) return null;

    // 「在 B 站搜一下明日方舟」「帮我搜明日方舟的 B 站」
    const searchAhead = /(?:b\s*站|哔哩哔哩|bilibili)\s*(?:上|里|上面)?\s*(?:帮我|替我)?\s*(?:搜|搜索|找)(?:一下|下)?\s*(.+)$/i.exec(raw);
    if (searchAhead) {
      const keyword = cleanKeyword(searchAhead[1]);
      if (keyword) return { type: 'watch', keyword };
    }
    const searchBehind = /(?:帮我|替我)?\s*(?:搜|搜索|找)(?:一下|下)?\s*(.+?)\s*(?:的)?\s*(?:b\s*站|哔哩哔哩|bilibili)/i.exec(raw);
    if (searchBehind) {
      const keyword = cleanKeyword(searchBehind[1]);
      if (keyword) return { type: 'watch', keyword };
    }

    // 「别看了」「关掉 B 站」
    if (/(?:别|不要|停止|关掉|关了)\s*(?:再)?\s*(?:看)?\s*(?:b\s*站|哔哩哔哩|bilibili)/i.test(raw)) {
      return { type: 'stop' };
    }

    // 「去 B 站看看」「看会儿 B 站」「逛一下 B 站」「刷 B 站」
    if (/(?:去|看看|看会儿|看一会|逛|刷|打开)\s*(?:一下|下)?\s*(?:b\s*站|哔哩哔哩|bilibili)/i.test(raw)) {
      return { type: 'watch' };
    }
    if (/(?:b\s*站|哔哩哔哩|bilibili)\s*(?:上|里)?\s*(?:看看|看会儿|看一会|逛|刷)/i.test(raw)) {
      return { type: 'watch' };
    }

    return null;
  }

  return { parseBiliIntent };
});
