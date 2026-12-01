'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createHttpClient, BiliAuthError, BiliRiskError, assertAllowedUrl } = require('../src/bili/client/http');

function response(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('HTTP：只允许 https 的 B 站接口域与字幕 CDN', () => {
  assert.equal(assertAllowedUrl('https://api.bilibili.com/x/web-interface/nav').hostname, 'api.bilibili.com');
  assert.equal(assertAllowedUrl('https://aisubtitle.hdslb.com/bfs/subtitle/a.json').hostname, 'aisubtitle.hdslb.com');
  assert.throws(() => assertAllowedUrl('http://api.bilibili.com/x'), /https-only/);
  assert.throws(() => assertAllowedUrl('https://evil.example/x'), /host-not-allowed/);
});

test('HTTP：带 cookie、query 和 UA，解析 code 0', async () => {
  let seen;
  const http = createHttpClient({
    cookieProvider: () => 'SESSDATA=a; bili_jct=b',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return response({ code: 0, data: { ok: true } });
    },
  });
  const data = await http.request({
    url: 'https://api.bilibili.com/x/test',
    query: { a: 1, b: '中文' },
  });
  assert.deepEqual(data.data, { ok: true });
  assert.match(seen.url, /a=1/);
  assert.match(seen.url, /b=%E4%B8%AD%E6%96%87/);
  assert.equal(seen.init.headers.Cookie, 'SESSDATA=a; bili_jct=b');
  assert.match(seen.init.headers['User-Agent'], /Mozilla/);
});

test('HTTP：-101 抛登录失效，-412 抛风控并回调', async () => {
  let risk = 0;
  const http = createHttpClient({
    fetchImpl: async () => response({ code: -101, message: '未登录' }),
  });
  await assert.rejects(() => http.request({ url: 'https://api.bilibili.com/x/a' }), BiliAuthError);

  const riskHttp = createHttpClient({
    onRisk: () => { risk += 1; },
    fetchImpl: async () => response({ code: -412, message: '风控' }),
  });
  await assert.rejects(() => riskHttp.request({ url: 'https://api.bilibili.com/x/a' }), BiliRiskError);
  assert.equal(risk, 1);
});

test('HTTP：签名请求会先取 nav 的 wbi_img，再带 wts/w_rid', async () => {
  const calls = [];
  const http = createHttpClient({
    now: () => 1702204169000,
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes('/nav')) {
        return response({
          code: 0,
          data: { isLogin: true, mid: 1, uname: 'tester', wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png' } },
        });
      }
      return response({ code: 0, data: { list: [] } });
    },
  });
  await http.request({ url: 'https://api.bilibili.com/x/signed', query: { foo: '114' }, signed: true });
  assert.equal(calls.length, 2);
  assert.match(calls[1], /wts=1702204169/);
  assert.match(calls[1], /w_rid=[0-9a-f]{32}/);
  await http.request({ url: 'https://api.bilibili.com/x/signed', query: { foo: '114' }, signed: true });
  assert.equal(calls.length, 3); // key 已缓存，不重复取 nav
});

test('HTTP：串行队列，最多同时一个请求', async () => {
  let active = 0;
  let maxActive = 0;
  const http = createHttpClient({
    fetchImpl: async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((res) => setTimeout(res, 5));
      active -= 1;
      return response({ code: 0, data: {} });
    },
  });
  await Promise.all([
    http.request({ url: 'https://api.bilibili.com/x/1' }),
    http.request({ url: 'https://api.bilibili.com/x/2' }),
    http.request({ url: 'https://api.bilibili.com/x/3' }),
  ]);
  assert.equal(maxActive, 1);
});


test('HTTP：未登录 nav 返回 -101 但仍带 wbi_img，不抛登录失效', async () => {
  const http = createHttpClient({
    fetchImpl: async () => response({
      code: -101,
      message: '账号未登录',
      data: {
        isLogin: false,
        wbi_img: {
          img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
          sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
        },
      },
    }),
  });
  const nav = await http.nav();
  assert.equal(nav.isLogin, false);
  assert.match(nav.wbi_img.img_url, /7cd084/);
});

test('HTTP：json 正文用 application/json，空响应可放行', async () => {
  const seen = [];
  const http = createHttpClient({
    fetchImpl: async (url, init) => {
      seen.push(init);
      if (String(url).includes('/json')) return response({ code: 0, data: {} });
      return new Response('', { status: 200 });
    },
  });
  await http.request({ url: 'https://api.bilibili.com/x/json', method: 'POST', json: { a: 1 } });
  assert.equal(seen[0].headers['Content-Type'], 'application/json');
  assert.equal(seen[0].body, JSON.stringify({ a: 1 }));

  const empty = await http.request({ url: 'https://api.bilibili.com/x/empty', method: 'POST', allowEmpty: true, json: {} });
  assert.deepEqual(empty, {});
});

test('HTTP：不跟随跳转，3xx 直接拒绝（防止被带到站外）', async () => {
  const http = createHttpClient({
    fetchImpl: async () => new Response('', { status: 302, headers: { location: 'https://evil.example/' } }),
  });
  await assert.rejects(
    () => http.request({ url: 'https://api.bilibili.com/x/jump' }),
    (err) => err && err.code === 'redirect-not-allowed',
  );
});

test('HTTP：并发签名请求不会并行拉 nav（签名在队列内）', async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const http = createHttpClient({
    now: () => 1700000000000,
    fetchImpl: async (url) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return response({
        code: 0,
        data: {
          isLogin: true,
          wbi_img: {
            img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
            sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
          },
        },
      });
    },
  });
  await Promise.all([
    http.request({ url: 'https://api.bilibili.com/x/a', signed: true, query: { a: 1 } }),
    http.request({ url: 'https://api.bilibili.com/x/b', signed: true, query: { b: 2 } }),
  ]);
  assert.equal(maxInFlight, 1);
});


test('HTTP：text:true 返回原始 XML，不按 JSON 解析', async () => {
  const http = createHttpClient({
    fetchImpl: async () => new Response('<i><d p="1,1">弹幕</d></i>', { status: 200 }),
  });
  const xml = await http.request({ url: 'https://comment.bilibili.com/123.xml', text: true });
  assert.match(xml, /<d p="1,1">弹幕<\/d>/);
});


test('HTTP：bytes:true 返回二进制 Buffer', async () => {
  const http = createHttpClient({
    fetchImpl: async () => new Response(Buffer.from([1, 2, 3]), { status: 200 }),
  });
  const buf = await http.request({ url: 'https://bimp.hdslb.com/x.jpg', bytes: true });
  assert.ok(Buffer.isBuffer(buf));
  assert.deepEqual([...buf], [1, 2, 3]);
});
