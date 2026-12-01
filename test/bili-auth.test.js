'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createAuthClient,
  extractLoginCookies,
  accountFromNav,
  LOGIN_URL,
} = require('../src/bili/client/auth');

const COOKIES = { SESSDATA: 's', bili_jct: 'j', DedeUserID: '42' };

function fakeStore(initial) {
  let saved = initial ? { ok: true, cookies: { ...initial }, account: { mid: '42', name: '旧名' } } : { ok: false, error: 'not-logged-in' };
  return {
    read: () => saved,
    write: (input) => {
      saved = { ok: true, cookies: { ...input.cookies }, account: input.account || null, savedAt: 1 };
      return { ok: true };
    },
    clear: () => {
      saved = { ok: false, error: 'not-logged-in' };
      return { ok: true };
    },
  };
}

test('登录：从 Electron cookie 列表只收 bilibili 域', () => {
  const out = extractLoginCookies([
    { name: 'SESSDATA', value: 's', domain: '.bilibili.com' },
    { name: 'bili_jct', value: 'j', domain: '.bilibili.com' },
    { name: 'DedeUserID', value: '42', domain: '.bilibili.com' },
    { name: 'evil', value: 'x', domain: '.example.com' },
  ]);
  assert.deepEqual(out, COOKIES);
});

test('登录：nav 字段转账号', () => {
  assert.deepEqual(accountFromNav({ mid: 7, uname: '鱼', face: 'f', level: 6 }), {
    mid: '7',
    name: '鱼',
    avatar: 'f',
    level: 6,
  });
  assert.equal(LOGIN_URL, 'https://passport.bilibili.com/login');
});

test('登录：状态未登录 / 已登录', () => {
  const auth = createAuthClient({ http: {}, store: fakeStore(null) });
  assert.equal(auth.status().loggedIn, false);
  const logged = createAuthClient({ http: {}, store: fakeStore(COOKIES) });
  const state = logged.status();
  assert.equal(state.loggedIn, true);
  assert.equal(state.account.name, '旧名');
  assert.equal(state.cookieHeader, undefined);
  assert.equal(JSON.stringify(state).includes('SESSDATA'), false);
});

test('登录：写 cookie 后校验 nav，成功保存账号', async () => {
  const store = fakeStore(null);
  const http = {
    nav: async () => ({ isLogin: true, mid: 42, uname: '她', face: 'f', level: 3, wbi_img: { img_url: 'i', sub_url: 's' } }),
  };
  const auth = createAuthClient({ http, store });
  const res = await auth.login(COOKIES);
  assert.equal(res.ok, true);
  assert.equal(res.account.name, '她');
  assert.equal(store.read().account.mid, '42');
});

test('登录：nav 说不算登录时清掉刚写的 cookie', async () => {
  const store = fakeStore(null);
  const http = { nav: async () => ({ isLogin: false }) };
  const auth = createAuthClient({ http, store });
  const res = await auth.login(COOKIES);
  assert.equal(res.ok, false);
  assert.equal(res.error, 'not-logged-in');
  assert.equal(store.read().ok, false);
});

test('登录：退出清空', () => {
  const store = fakeStore(COOKIES);
  const auth = createAuthClient({ http: {}, store });
  assert.equal(auth.logout().ok, true);
  assert.equal(store.read().ok, false);
});
