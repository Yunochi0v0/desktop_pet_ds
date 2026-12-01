'use strict';

// =============================================================================
// B 站接入 · 看完之后的「素材压缩」（纯函数）
//
// 原生客户端拿回来的字幕/评论是数组，不能原样塞给模型：
//   · 字幕可能上万字，塞满上下文反而看不见标题和评论；
//   · 评论只需要前几条高赞，用户昵称要保留，但正文要截断。
// 这里只负责把 video 对象压成一段有上限的文本，以及拼「看完后说一句」的 prompt。
// =============================================================================

(function init(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BiliDigest = api;
})(typeof window !== 'undefined' ? window : null, function factory() {
  const MAX_SUBTITLE = 6000;
  const MAX_COMMENT = 5;
  const MAX_SUMMARY = 800;

  function clean(value, max) {
    return String(value == null ? '' : value)
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max || 300);
  }

  function subtitleText(video, limit) {
    const rows = Array.isArray(video && video.subtitles) ? video.subtitles : [];
    const parts = [];
    let left = Math.max(0, Number(limit) || MAX_SUBTITLE);
    for (const row of rows) {
      const body = clean(row && row.text, left);
      if (!body) continue;
      parts.push(body);
      left -= body.length;
      if (left <= 0) break;
    }
    return parts.join('\n');
  }

  function topComments(video, limit) {
    const rows = Array.isArray(video && video.comments) ? video.comments : [];
    return rows
      .filter((row) => row && row.text)
      .slice(0, Math.max(0, Number(limit) || MAX_COMMENT))
      .map((row) => ({ user: clean(row.user, 40) || '有人', text: clean(row.text, 220), like: Number(row.like) || 0 }));
  }

  function clock(sec) {
    const total = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  /**
   * 弹幕热区：按 30 秒分桶，取弹幕最多的几个时间点。
   * 只作为“现场反应”的线索，不假装是视频内容。
   */
  function danmakuHot(video, opts) {
    const rows = Array.isArray(video && video.danmaku) ? video.danmaku : [];
    const options = opts || {};
    const bucketSize = Math.max(10, Number(options.bucketSize) || 30);
    const windows = Math.max(0, Number(options.windows) || 3);
    const per = Math.max(1, Number(options.per) || 4);
    const buckets = new Map();
    for (const row of rows) {
      const time = Number(row && row.time);
      const body = clean(row && row.text, 80);
      if (!Number.isFinite(time) || !body) continue;
      const start = Math.floor(time / bucketSize) * bucketSize;
      let bucket = buckets.get(start);
      if (!bucket) {
        bucket = { start, count: 0, texts: [] };
        buckets.set(start, bucket);
      }
      bucket.count += 1;
      if (bucket.texts.length < per && !bucket.texts.includes(body)) bucket.texts.push(body);
    }
    return Array.from(buckets.values())
      .sort((a, b) => b.count - a.count || a.start - b.start)
      .slice(0, windows)
      .map((bucket) => ({ ...bucket, at: clock(bucket.start) }));
  }

  /**
   * 把一条视频压成「她真的看过的证据」。
   * @returns {{text:string, hasSubtitles:boolean, hasComments:boolean, subtitleChars:number}}
   */
  function buildDigest(video, opts) {
    const src = video && typeof video === 'object' ? video : {};
    const options = opts || {};
    const title = clean(src.title, 160) || clean(src.bv, 20);
    const up = clean(src.up, 60);
    const summary = clean(src.summary, options.summaryChars || MAX_SUMMARY);
    const subtitle = subtitleText(src, options.subtitleChars || MAX_SUBTITLE);
    const comments = topComments(src, options.comments || MAX_COMMENT);
    const pages = Array.isArray(src.pages) ? src.pages.filter((p) => p && p.title).slice(0, 6) : [];
    const hot = danmakuHot(src, {
      bucketSize: options.danmakuBucket || 30,
      windows: options.danmakuWindows == null ? 3 : options.danmakuWindows,
      per: options.danmakuPer || 4,
    });
    const danmakuCount = Array.isArray(src.danmaku) ? src.danmaku.length : 0;
    const lines = [];
    lines.push('视频：' + title + (up ? '（UP：' + up + '）' : ''));
    if (src.bv) lines.push('BV：' + clean(src.bv, 20));
    if (src.duration) lines.push('时长：' + clock(src.duration));
    if (summary) lines.push('简介：' + summary);
    if (pages.length > 1) {
      lines.push('分P：' + pages.map((p, i) => (i + 1) + '. ' + clean(p.title, 80)).join('；'));
    }
    if (subtitle) lines.push('字幕（她听到/读到的内容）：\n' + subtitle);
    else lines.push('字幕：没有可用字幕（只能靠标题、简介和评论判断）。');
    if (hot.length) {
      lines.push('弹幕热区（按出现时间统计，反映观众当时的反应）：');
      for (const row of hot) {
        lines.push('- ' + row.at + ' 附近 ' + row.count + ' 条：' + row.texts.join(' / '));
      }
    } else if (danmakuCount) {
      lines.push('弹幕：有 ' + danmakuCount + ' 条，但没有形成明显热区。');
    }
    if (comments.length) {
      lines.push('热评：');
      for (const row of comments) lines.push('- ' + row.user + (row.like ? '（' + row.like + ' 赞）' : '') + '：' + row.text);
    } else {
      lines.push('热评：没有取到。');
    }
    return {
      text: lines.join('\n').slice(0, (options.maxChars || 11000)),
      hasSubtitles: Boolean(subtitle),
      hasComments: comments.length > 0,
      subtitleChars: subtitle.length,
      hasDanmaku: danmakuCount > 0,
      danmakuCount,
      danmakuWindows: hot.length,
    };
  }

  /** 模型返回 <skip> / 空 / 只有标点时，视为这次不想说话。 */
  function normalizeReflection(text) {
    const body = String(text == null ? '' : text).trim();
    if (!body || /^<\s*skip\s*>$/i.test(body) || /^\[\s*skip\s*\]$/i.test(body)) return '';
    if (/^[\s。，、…—\-·]+$/.test(body)) return '';
    return body.replace(/^["「『]|["」』]$/g, '').replace(/\s+/g, ' ').trim().slice(0, 260);
  }

  /**
   * 看完后的一句话：只让她说自己的反应，不复述简介、不总结字幕、不编画面。
   * 允许「不说」——不表态、只做一个动作、或一句半截话，都比板正的读后感更像人。
   * @returns {{system:string, user:string}}
   */
  function reflectionPrompt(video, persona) {
    const digest = buildDigest(video);
    const system = [
      String(persona || '').slice(0, 2200),
      '',
      '【刚看完一条 B 站视频】下面是你实际拿到的标题、简介、字幕、热评和弹幕热区。',
      '这不是写观后感，也不是向用户汇报。用你平时说话的方式，给一个很短的即时反应。',
      '可以只有半句话、一个动作，或者干脆不表态；没感觉就只输出 <skip>，不用硬写。',
      '不要总结视频讲了什么，不要复述标题，不要升华，不要面面俱到。可以有偏见，可以只抓一个点。',
      '少用「说实话」「不过」「其实」「说到底」这类评论腔，也别每句都转折；句长按你人格示例的节奏来。',
      '弹幕只是观众反应，不是视频内容；不要把它当成剧情。',
      '不要提「字幕/API/素材」，不要列清单，不要解释你为什么这么想。直接说话，不加引号。',
    ].join('\n');
    return { system, user: digest.text + '\n\n现在给一个很短的即时反应。不想说就只输出 <skip>。' };
  }

  function sharePrompt(video, persona, kind) {
    const digest = buildDigest(video, { subtitleChars: 4000, comments: 5, maxChars: 6500 });
    const isComment = kind !== 'dynamic';
    const system = [
      String(persona || '').slice(0, 2200),
      '',
      isComment ? '【在 B 站评论区留一句】' : '【发一条 B 站动态】',
      isComment
        ? '像你随手在评论区留的一句话，20–60 字，最多一句半。'
        : '像你自己在主页嘀咕一句，1–2 句，别超过 80 字。',
      '不要总结视频内容，不要推荐，不要提问，不要 @ 人，不要写「这个视频」「看完」。',
      '先判断：这条视频是不是真的让你觉得好、有反应、值得留一句。',
      '只有值得才写；觉得一般、不喜欢、没看完、只是“还行”，就只输出 <skip>。',
      '不是每看完一条都要留痕，多数时候跳过是正常的。',
      '只抓一个你真正有反应的点；可以只有吐槽、判断或半句话。',
      '少用「说实话」「不过」「其实」「说到底」这类评论腔；句长按你人格示例来。',
    ].join('\n');
    const ask = isComment ? '现在写这一句公开评论。不想写就只输出 <skip>。' : '现在写这一条动态。不想发就只输出 <skip>。';
    return { system, user: digest.text + '\n\n' + ask };
  }

  return { buildDigest, reflectionPrompt, normalizeReflection, sharePrompt, subtitleText, topComments, danmakuHot };
});
