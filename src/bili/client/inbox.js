'use strict';

// =============================================================================
// B 站收件箱：回复我的 / @我的
//
// 只负责拉取和整理；「这条归哪个角色、要不要代回」在 service 层决定。
// 收件箱的 title 不可靠（插件实测过），正文优先 source/target，找回楼层用 latestReply。
// =============================================================================

const BASE = 'https://api.bilibili.com';

function text(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max || 500);
}

function mapItem(kind, raw) {
  const item = raw && raw.item ? raw.item : {};
  const user = raw && raw.user ? raw.user : {};
  return {
    id: String((raw && raw.id) || ''),
    kind,
    at: Number((raw && (raw.reply_time || raw.at_time)) || 0),
    who: text(user.nickname, 80) || '?',
    mid: String(user.mid || ''),
    text: text(item.source_content || item.target_reply_content || item.title, 500),
    title: text(item.title, 200),
    business: Number(item.business_id) || 1,
    oid: String(item.subject_id || ''),
    root: String(item.root_id || ''),
    parent: String(item.source_id || ''),
    uri: String(item.uri || ''),
  };
}

function createInboxClient(options) {
  const opts = options || {};
  const http = opts.http;
  if (!http || typeof http.request !== 'function') throw new Error('inbox-http-required');

  async function pull(kind, pages) {
    const out = [];
    let cursor = '';
    const total = Math.max(1, Number(pages) || 1);
    for (let page = 0; page < total; page += 1) {
      const json = await http.request({
        url: `${BASE}/x/msgfeed/${kind}`,
        query: { platform: 'web', build: 0, mobi_app: 'web', cursor: cursor || undefined },
      });
      const data = json.data || {};
      const items = Array.isArray(data.items) ? data.items : [];
      for (const raw of items) out.push(mapItem(kind, raw));
      cursor = String(data.cursor || '');
      if (!cursor || !items.length) break;
    }
    const seen = new Set();
    return out.filter((item) => {
      if (!item.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  async function pullLikes(pages) {
    const out = [];
    let cursor = '';
    const total = Math.max(1, Number(pages) || 1);
    for (let page = 0; page < total; page += 1) {
      const json = await http.request({
        url: `${BASE}/x/msgfeed/like`,
        query: { platform: 'web', build: 0, mobi_app: 'web', cursor: cursor || undefined },
      });
      const data = json.data || {};
      const items = Array.isArray(data.items) ? data.items : [];
      for (const raw of items) {
        const users = Array.isArray(raw.users) ? raw.users : [];
        const user = users[0] || raw.user || {};
        out.push({
          id: String(raw.id || ''),
          kind: 'like',
          at: Number(raw.like_time || raw.at_time || 0),
          who: text(user.nickname, 80) || '?',
          mid: String(user.mid || ''),
          text: text((raw.item && raw.item.title) || raw.title, 200),
          title: text((raw.item && raw.item.title) || raw.title, 200),
          business: Number(raw.item && raw.item.business_id) || 0,
          oid: String((raw.item && raw.item.subject_id) || ''),
          root: '',
          parent: '',
          uri: String((raw.item && raw.item.uri) || ''),
        });
      }
      cursor = String(data.cursor || '');
      if (!cursor || !items.length) break;
    }
    return out.filter((item) => item.id);
  }

  /**
   * 自己动态下的新评论。B 站没有直接的「我动态下的评论」收件箱，
   * 只能拿最近几条动态逐条翻；只取别人发的，跳过自己的。
   */
  async function ownDynamicComments(input) {
    const src = input || {};
    const selfMid = String(src.selfMid || '');
    if (!selfMid) throw new Error('missing-self-mid');
    const feed = await http.request({
      url: `${BASE}/x/polymer/web-dynamic/v1/feed/space`,
      query: { host_mid: selfMid, offset: '', timezone_offset: -480 },
      signed: true,
    });
    const dynamics = ((feed.data && feed.data.items) || []).slice(0, Math.max(1, Number(src.dynamics) || 3));
    const out = [];
    for (const dynamic of dynamics) {
      const dynId = String(dynamic.id_str || dynamic.id || '');
      if (!dynId) continue;
      let replies = [];
      try {
        const json = await http.request({
          url: `${BASE}/x/v2/reply`,
          query: { type: 17, oid: dynId, sort: 2, pn: 1, ps: Math.min(20, Number(src.comments) || 20) },
        });
        replies = ((json.data && json.data.replies) || []);
      } catch (err) {
        // 没有评论时 B 站会回「啥都木有」；跳过这条动态，不影响其它动态。
        continue;
      }
      for (const row of replies) {
        const mid = String(row.mid || '');
        if (!mid || mid === selfMid) continue;
        out.push({
          id: String(row.rpid_str || row.rpid || ''),
          kind: 'dynamic-comment',
          at: Number(row.ctime || 0) * 1000,
          who: text(row.member && row.member.uname, 80) || '?',
          mid,
          text: text(row.content && row.content.message, 500),
          title: '',
          business: 17,
          oid: dynId,
          root: '',
          parent: '',
          uri: `https://www.bilibili.com/opus/${dynId}`,
        });
      }
    }
    const seen = new Set();
    return out.filter((item) => {
      if (!item.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  /** 找回楼层里这个人挂在 parent 下面的那条，正文以楼层为准。 */
  async function latestReply(input) {
    const src = input || {};
    const type = [11, 17].includes(Number(src.business)) ? Number(src.business) : 1;
    const root = String(src.root || src.parent || '');
    if (!root || !src.oid) return null;
    const json = await http.request({
      url: `${BASE}/x/v2/reply/reply`,
      query: { type, oid: src.oid, root, ps: 20, pn: 1 },
    });
    const data = json.data || {};
    const list = [].concat(data.root ? [data.root] : [], data.replies || []);
    const mine = list.filter((row) => String(row.mid) === String(src.mid));
    if (!mine.length) return null;
    const parent = String(src.parent || '');
    const exact = parent
      ? mine.find((row) => String(row.rpid_str || row.rpid) === parent)
        || mine.slice().reverse().find((row) => String(row.parent) === parent)
      : null;
    const pick = exact || mine[mine.length - 1];
    return {
      rpid: String(pick.rpid_str || pick.rpid || ''),
      text: text(pick.content && pick.content.message, 500),
      exact: Boolean(exact),
    };
  }

  return { pull, pullLikes, ownDynamicComments, latestReply };
}

module.exports = { BASE, mapItem, createInboxClient };
