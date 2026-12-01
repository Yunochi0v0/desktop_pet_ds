'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createWriteClient,
  DYNAMIC_CREATE_URL,
  DYNAMIC_DEL_URL,
} = require('../src/bili/client/write');
const { BiliAuthError } = require('../src/bili/client/http');

function makeClient(options) {
  const calls = [];
  const opts = options || {};
  const http = {
    request: async (input) => {
      calls.push(input);
      if (opts.respond) return opts.respond(input);
      return { code: 0, data: {} };
    },
  };
  const client = createWriteClient({
    http,
    csrfProvider: async () => (opts.csrf === false ? '' : 'csrf-token'),
    uidProvider: async () => 483126851,
  });
  return { client, calls };
}

test('动态：JSON 正文、csrf 在 query、优先用 dyn_id_str', async () => {
  const { client, calls } = makeClient({
    respond: () => ({ code: 0, data: { dyn_id: 1276865447555235800, dyn_id_str: '1276865447555235894' } }),
  });
  const result = await client.dynamic({ text: '  今天风很大  ' });
  assert.equal(result.dynId, '1276865447555235894');
  assert.equal(result.text, '今天风很大');
  const call = calls[0];
  assert.equal(call.url, DYNAMIC_CREATE_URL);
  assert.equal(call.method, 'POST');
  assert.equal(call.query.csrf, 'csrf-token');
  assert.equal(call.json.dyn_req.uid, 483126851);
  assert.equal(call.json.dyn_req.type, 4);
  assert.equal(call.json.dyn_req.content.contents[0].data.content, '今天风很大');
  assert.equal(call.body, undefined);
});

test('删除动态：新接口 + JSON 正文 + csrf 在 query', async () => {
  const { client, calls } = makeClient();
  const result = await client.deleteDynamic({ dynId: '1276865447555235894' });
  assert.equal(result.ok, true);
  const call = calls[0];
  assert.equal(call.url, DYNAMIC_DEL_URL);
  assert.equal(call.query.csrf, 'csrf-token');
  assert.deepEqual(call.json, { dyn_id_str: '1276865447555235894' });
  assert.equal(call.body, undefined);
});

test('没有 csrf 时拒绝发送', async () => {
  const { client, calls } = makeClient({ csrf: false });
  await assert.rejects(() => client.dynamic({ text: 'hello' }), (err) => err instanceof BiliAuthError);
  assert.equal(calls.length, 0);
});

test('回读动态：用 polymer detail 的 id，而不是 dynamic_id', async () => {
  const { client, calls } = makeClient({
    respond: () => ({ code: 0, data: { item: { id_str: '1276865447555235894' } } }),
  });
  assert.equal(await client.verifyDynamic({ dynId: '1276865447555235894' }), true);
  assert.equal(calls[0].query.id, '1276865447555235894');
  assert.equal(calls[0].query.timezone_offset, -480);
});
