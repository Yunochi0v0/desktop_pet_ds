'use strict';

// =============================================================================
// B 站写接口：评论 / 二级回复 / 发动态 / 撤回
//
// 每个写操作都带 csrf（bili_jct），由主进程从加密凭据里取，绝不进渲染层。
// 这里只发请求和整理结果；限额、去重、回读确认在 service 层做。
// =============================================================================

const { BiliAuthError, BiliHttpError } = require('./http');

const REPLY_ADD_URL = 'https://api.bilibili.com/x/v2/reply/add';
const REPLY_DEL_URL = 'https://api.bilibili.com/x/v2/reply/del';
const REPLY_LIST_URL = 'https://api.bilibili.com/x/v2/reply';
const REPLY_THREAD_URL = 'https://api.bilibili.com/x/v2/reply/reply';
const DYNAMIC_CREATE_URL = 'https://api.bilibili.com/x/dynamic/feed/create/dyn';
const DYNAMIC_DEL_URL = 'https://api.bilibili.com/x/dynamic/feed/operate/remove';
const DYNAMIC_DETAIL_URL = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/detail';

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max || 1000);
}

function idOf(value) {
  return String(value == null ? '' : value).trim();
}

function createWriteClient(options) {
  const opts = options || {};
  const http = opts.http;
  if (!http || typeof http.request !== 'function') throw new Error('write-http-required');
  const csrfProvider = typeof opts.csrfProvider === 'function' ? opts.csrfProvider : async () => '';
  const uidProvider = typeof opts.uidProvider === 'function' ? opts.uidProvider : async () => '';

  async function csrf() {
    const token = String((await csrfProvider()) || '').trim();
    if (!token) throw new BiliAuthError('没有登录凭据，不能发内容', { code: 'no-csrf' });
    return token;
  }

  async function comment(input) {
    const src = input || {};
    const oid = idOf(src.oid);
    const type = Number(src.type) || 1;
    const message = cleanText(src.message, 1000);
    if (!oid) throw new BiliHttpError('missing-oid', { code: 'missing-oid' });
    if (!message) throw new BiliHttpError('empty-message', { code: 'empty-message' });
    if (message.length > 1000) throw new BiliHttpError('message-too-long', { code: 'message-too-long' });
    const body = { oid, type, message, csrf: await csrf() };
    if (src.root) body.root = idOf(src.root);
    if (src.parent) body.parent = idOf(src.parent);
    const json = await http.request({ url: REPLY_ADD_URL, method: 'POST', body });
    const data = json.data || {};
    const reply = data.reply || {};
    return {
      rpid: idOf(data.rpid || reply.rpid || data.rpid_str),
      oid,
      type,
      root: idOf(src.root || reply.root || 0),
      parent: idOf(src.parent || reply.parent || 0),
      message,
      raw: data,
    };
  }

  async function deleteComment(input) {
    const src = input || {};
    const oid = idOf(src.oid);
    const rpid = idOf(src.rpid);
    if (!oid || !rpid) throw new BiliHttpError('missing-target', { code: 'missing-target' });
    await http.request({
      url: REPLY_DEL_URL,
      method: 'POST',
      body: { oid, type: Number(src.type) || 1, rpid, csrf: await csrf() },
    });
    return { ok: true, oid, rpid };
  }

  async function dynamic(input) {
    const src = input || {};
    const text = cleanText(src.text, 2000);
    if (!text) throw new BiliHttpError('empty-message', { code: 'empty-message' });
    if (text.length > 2000) throw new BiliHttpError('message-too-long', { code: 'message-too-long' });
    const uid = idOf(await uidProvider());
    const req = {
      uid: uid ? Number(uid) : 0,
      type: 4,
      content: { contents: [{ type: 1, data: { content: text } }] },
      scene: 1,
      meta: { app_meta: { from: '', mobi_app: 'web' } },
    };
    const json = await http.request({
      url: DYNAMIC_CREATE_URL,
      method: 'POST',
      query: { csrf: await csrf() },
      json: { dyn_req: req },
    });
    const data = json.data || {};
    return {
      dynId: idOf(data.dyn_id_str || data.dynamic_id || data.dyn_id || data.dynamicId),
      text,
      raw: data,
    };
  }

  async function deleteDynamic(input) {
    const src = input || {};
    const dynId = idOf(src.dynId || src.dynamicId);
    if (!dynId) throw new BiliHttpError('missing-target', { code: 'missing-target' });
    await http.request({
      url: DYNAMIC_DEL_URL,
      method: 'POST',
      allowEmpty: true,
      query: { csrf: await csrf() },
      json: { dyn_id_str: dynId },
    });
    return { ok: true, dynId };
  }

  async function verifyComment(input) {
    const src = input || {};
    const oid = idOf(src.oid);
    const rpid = idOf(src.rpid);
    if (!oid || !rpid) return false;
    const type = Number(src.type) || 1;
    const root = idOf(src.root);
    try {
      const json = root
        ? await http.request({
          url: REPLY_THREAD_URL,
          query: { type, oid, root, pn: 1, ps: 20 },
        })
        : await http.request({
          url: REPLY_LIST_URL,
          query: { type, oid, sort: 2, pn: 1, ps: 20 },
        });
      const data = json.data || {};
      const list = [].concat(data.replies || [], data.hots || []);
      return list.some((item) => item && idOf(item.rpid) === rpid);
    } catch (err) {
      return false;
    }
  }

  async function verifyDynamic(input) {
    const src = input || {};
    const dynId = idOf(src.dynId || src.dynamicId);
    if (!dynId) return false;
    try {
      const json = await http.request({ url: DYNAMIC_DETAIL_URL, query: { id: dynId, timezone_offset: -480 } });
      const item = (json.data && (json.data.item || json.data)) || {};
      const found = idOf(item.id_str || item.dynamic_id || item.dyn_id);
      return Boolean(found) && found === dynId;
    } catch (err) {
      return false;
    }
  }

  return { comment, deleteComment, dynamic, deleteDynamic, verifyComment, verifyDynamic };
}

module.exports = {
  REPLY_ADD_URL,
  REPLY_DEL_URL,
  DYNAMIC_CREATE_URL,
  DYNAMIC_DEL_URL,
  createWriteClient,
  cleanText,
};
