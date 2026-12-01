'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createCredentialStore,
  normalizeCookies,
  hasLoginCookies,
  cookieHeader,
} = require('../src/bili/client/credentials');

function fakeCodec(available) {
  return {
    available: () => available !== false,
    encrypt: (text) => Buffer.from('enc:' + Buffer.from(text, 'utf8').toString('base64'), 'utf8'),
    decrypt: (buf) => {
      const text = String(buf);
      if (!text.startsWith('enc:')) throw new Error('bad cipher');
      return Buffer.from(text.slice(4), 'base64').toString('utf8');
    },
  };
}

function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bili-cred-'));
  return path.join(dir, 'bili-credentials.bin');
}

const COOKIES = { SESSDATA: 's', bili_jct: 'j', DedeUserID: '42', sid: 'x' };

test('凭据：只保留登录需要的 cookie，顺序稳定', () => {
  assert.deepEqual(normalizeCookies({ ...COOKIES, other: 'drop' }), {
    SESSDATA: 's',
    bili_jct: 'j',
    DedeUserID: '42',
    sid: 'x',
  });
  assert.equal(hasLoginCookies(COOKIES), true);
  assert.equal(hasLoginCookies({ SESSDATA: 's' }), false);
  assert.equal(cookieHeader(COOKIES), 'SESSDATA=s; bili_jct=j; DedeUserID=42; sid=x');
});

test('凭据：加密落盘 0600，能读回，明文不出现', () => {
  const file = tmpFile();
  const store = createCredentialStore({ file, codec: fakeCodec(true) });
  const written = store.write({ cookies: COOKIES, account: { mid: '42', name: '她' } });
  assert.equal(written.ok, true);
  const raw = fs.readFileSync(file, 'utf8');
  assert.equal(raw.includes('SESSDATA'), false);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const read = store.read();
  assert.equal(read.ok, true);
  assert.equal(read.cookies.SESSDATA, 's');
  assert.equal(read.account.name, '她');
});

test('凭据：缺登录 cookie 拒绝写，损坏密文返回明确错误', () => {
  const file = tmpFile();
  const store = createCredentialStore({ file, codec: fakeCodec(true) });
  assert.equal(store.write({ cookies: { SESSDATA: 's' } }).error, 'invalid-credentials');
  fs.writeFileSync(file, 'not encrypted');
  assert.equal(store.read().error, 'decrypt-failed');
});

test('凭据：safeStorage 不可用时不写明文，clear 可删', () => {
  const file = tmpFile();
  const store = createCredentialStore({ file, codec: fakeCodec(false) });
  assert.equal(store.write({ cookies: COOKIES }).error, 'encryption-unavailable');
  assert.equal(fs.existsSync(file), false);
  const okStore = createCredentialStore({ file, codec: fakeCodec(true) });
  okStore.write({ cookies: COOKIES });
  assert.equal(okStore.clear().ok, true);
  assert.equal(okStore.read().error, 'not-logged-in');
});
