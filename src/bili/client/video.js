'use strict';

// =============================================================================
// B 站只读视频接口：搜索 / 推荐 / 详情 / 字幕 / 热评
//
// 只负责「把接口结果整理成桌宠要的形状」，不碰凭据、不碰 UI。
// 详情里的字幕和热评是尽力而为：拿不到不算失败，至少视频标题和简介要有。
// =============================================================================

const SEARCH_URL = 'https://api.bilibili.com/x/web-interface/wbi/search/type';
const FEED_URL = 'https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd';
const VIEW_URL = 'https://api.bilibili.com/x/web-interface/view';
const PLAYER_URL = 'https://api.bilibili.com/x/player/wbi/v2';
const REPLY_URL = 'https://api.bilibili.com/x/v2/reply';
const DANMAKU_URL = 'https://comment.bilibili.com';
const VIDEOSHOT_URL = 'https://api.bilibili.com/x/player/videoshot';

function text(value, max) {
  return String(value == null ? '' : value)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max || 240);
}

function isBv(value) {
  return /^BV[0-9A-Za-z]{10}$/.test(String(value || ''));
}

function seconds(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function videoOf(item, fallbackBv) {
  const src = item && typeof item === 'object' ? item : {};
  const bv = text(src.bvid || src.bv || src.id || fallbackBv, 20);
  if (!isBv(bv)) return null;
  const owner = src.owner && typeof src.owner === 'object' ? src.owner : {};
  return {
    bv,
    title: text(src.title || src.name, 200) || bv,
    up: text(src.author || src.up || owner.name || src.ownerName, 100),
    summary: text(src.desc || src.description || src.summary || src.intro, 800),
    duration: seconds(src.duration),
    cover: text(src.pic || src.cover || '', 500),
  };
}

function listFrom(json) {
  const data = json && json.data ? json.data : json;
  if (!data) return [];
  if (Array.isArray(data)) return data;
  for (const key of ['result', 'item', 'items', 'list', 'archives']) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}

function commentOf(item) {
  const src = item && typeof item === 'object' ? item : {};
  const member = src.member && typeof src.member === 'object' ? src.member : {};
  const content = src.content && typeof src.content === 'object' ? src.content : {};
  const message = text(content.message, 500);
  if (!message) return null;
  return {
    rpid: String(src.rpid || ''),
    user: text(member.uname, 60),
    mid: String(member.mid || ''),
    text: message,
    like: Number(src.like) || 0,
    at: Number(src.ctime) ? Number(src.ctime) * 1000 : 0,
  };
}

function decodeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

/** 解析 comment.bilibili.com 的 XML：p 的第一段是出现秒数。 */
function parseDanmaku(xml) {
  const rows = [];
  const re = /<d\s+p="([^"]*)"[^>]*>([\s\S]*?)<\/d>/gi;
  let match;
  while ((match = re.exec(String(xml || '')))) {
    const p = String(match[1] || '').split(',');
    const time = Number(p[0]);
    const body = text(decodeXml(match[2]), 80);
    if (!body || !Number.isFinite(time)) continue;
    rows.push({ time: Math.max(0, Math.round(time)), text: body });
    if (rows.length >= 20000) break;
  }
  // 不能只取前 400 条：弹幕 XML 往往按时间排列，只取开头会让热区全挤在片头。
  if (rows.length <= 400) return rows;
  const step = rows.length / 400;
  return Array.from({ length: 400 }, (_, i) => rows[Math.floor(i * step)]).filter(Boolean);
}

function createVideoClient(options) {
  const opts = options || {};
  const http = opts.http;
  if (!http || typeof http.request !== 'function') throw new Error('video-http-required');

  async function search(keyword, options2) {
    const kw = text(keyword, 80);
    if (!kw) throw new Error('search-needs-keyword');
    const json = await http.request({
      url: SEARCH_URL,
      signed: true,
      query: {
        search_type: 'video',
        keyword: kw,
        page: 1,
        page_size: Math.min(20, Math.max(1, Number(options2 && options2.limit) || 6)),
        order: 'totalrank',
      },
    });
    return listFrom(json).map((item) => videoOf(item)).filter(Boolean);
  }

  async function feed(options2) {
    const json = await http.request({
      url: FEED_URL,
      signed: true,
      query: {
        ps: Math.min(10, Math.max(1, Number(options2 && options2.limit) || 6)),
        fresh_idx: 1,
        fresh_type: 1,
        brush: 0,
        homefeed_render_type: 1,
      },
    });
    return listFrom(json).map((item) => videoOf(item)).filter(Boolean);
  }

  async function view(bv) {
    if (!isBv(bv)) throw new Error('bad-bv');
    const json = await http.request({ url: VIEW_URL, query: { bvid: bv } });
    const data = json.data || {};
    const video = videoOf(data, bv);
    if (!video) throw new Error('no-video-found');
    video.aid = String(data.aid || '');
    video.cid = String(data.cid || (data.pages && data.pages[0] && data.pages[0].cid) || '');
    video.duration = seconds(data.duration) || video.duration;
    video.summary = text(data.desc, 800) || video.summary;
    video.pages = (Array.isArray(data.pages) ? data.pages : []).slice(0, 10).map((page) => ({
      page: Number(page && page.page) || 0,
      title: text(page && page.part, 80),
      duration: seconds(page && page.duration),
    }));
    const stat = data.stat && typeof data.stat === 'object' ? data.stat : {};
    video.view = Number(stat.view) || 0;
    video.danmaku = Number(stat.danmaku) || 0;
    video.reply = Number(stat.reply) || 0;
    return video;
  }

  async function playerInfo(video) {
    if (!video || !video.bv || !video.cid) return null;
    const json = await http.request({
      url: PLAYER_URL,
      signed: true,
      query: { bvid: video.bv, cid: video.cid },
    });
    return json.data || null;
  }

  async function subtitleText(url) {
    const raw = String(url || '');
    if (!raw) return '';
    const absolute = raw.startsWith('//') ? 'https:' + raw : raw;
    const json = await http.request({ url: absolute });
    const body = Array.isArray(json && json.body) ? json.body : [];
    return body
      .map((line) => text(line && line.content, 200))
      .filter(Boolean)
      .join(' ')
      .slice(0, 12000);
  }

  async function subtitles(video) {
    const data = await playerInfo(video);
    const list = data && data.subtitle && Array.isArray(data.subtitle.subtitles)
      ? data.subtitle.subtitles
      : [];
    const picked = list.filter((item) => item && item.subtitle_url).slice(0, 2);
    const rows = [];
    for (const item of picked) {
      try {
        rows.push({
          lan: text(item.lan, 20),
          lanDoc: text(item.lan_doc, 40),
          text: await subtitleText(item.subtitle_url),
        });
      } catch (err) {
        /* 字幕拿不到就跳过，不影响看视频本身 */
      }
    }
    return rows.filter((row) => row.text);
  }

  async function comments(video, options2) {
    if (!video || !video.aid) return [];
    const json = await http.request({
      url: REPLY_URL,
      query: {
        type: 1,
        oid: video.aid,
        sort: 2,
        ps: Math.min(30, Math.max(1, Number(options2 && options2.limit) || 20)),
        pn: 1,
      },
    });
    const data = json.data || {};
    const list = Array.isArray(data.replies) && data.replies.length ? data.replies : data.hots || [];
    return list.map(commentOf).filter(Boolean);
  }

  async function danmaku(video) {
    if (!video || !video.cid) return [];
    const xml = await http.request({
      url: DANMAKU_URL + '/' + encodeURIComponent(video.cid) + '.xml',
      text: true,
    });
    return parseDanmaku(xml);
  }

  /**
   * B 站自带的分镜雪碧图：每张是 10×10 的小格，不需要 ffmpeg。
   * 最多取 3 张（片头/中间/片尾附近），由主进程裁成单帧再交给模型。
   */
  async function frames(video, options) {
    if (!video || !video.bv || !video.cid) return { sprites: [], cols: 0, rows: 0 };
    const json = await http.request({
      url: VIDEOSHOT_URL,
      query: { bvid: video.bv, cid: video.cid },
    });
    const data = json.data || {};
    let images = (Array.isArray(data.image) ? data.image : [])
      .map((url) => String(url || '').startsWith('//') ? 'https:' + String(url) : String(url || ''))
      .filter((url) => /^https:\/\/bimp\.hdslb\.com\//.test(url));
    const max = Math.max(1, Math.min(3, Number(options && options.sprites) || 3));
    if (images.length > max) {
      const picked = [];
      for (let i = 0; i < max; i += 1) picked.push(images[Math.round(i * (images.length - 1) / (max - 1))]);
      images = Array.from(new Set(picked));
    }
    const sprites = [];
    for (const url of images) {
      try {
        const buffer = await http.request({ url, bytes: true });
        if (buffer && buffer.length) sprites.push({ url, buffer });
      } catch (err) {
        /* 一张雪碧图失败不影响其他帧 */
      }
    }
    return {
      sprites,
      cols: Math.max(1, Number(data.img_x_len) || 10),
      rows: Math.max(1, Number(data.img_y_len) || 10),
      tileWidth: Math.max(1, Number(data.img_x_size) || 0),
      tileHeight: Math.max(1, Number(data.img_y_size) || 0),
    };
  }

  async function detail(bv) {
    const video = await view(bv);
    let subtitleRows = [];
    let commentRows = [];
    try {
      subtitleRows = await subtitles(video);
    } catch (err) {
      subtitleRows = [];
    }
    try {
      commentRows = await comments(video);
    } catch (err) {
      commentRows = [];
    }
    let danmakuRows = [];
    try {
      danmakuRows = await danmaku(video);
    } catch (err) {
      danmakuRows = [];
    }
    video.danmaku = danmakuRows;
    return { video, subtitles: subtitleRows, comments: commentRows };
  }

  return { search, feed, view, subtitles, comments, detail, danmaku, frames, isBv };
}

module.exports = { createVideoClient, videoOf, listFrom, commentOf, parseDanmaku, text, isBv };
