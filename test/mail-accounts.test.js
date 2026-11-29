'use strict';
const test = require('node:test');
const assert = require('node:assert');
const accounts = require('../src/mail-accounts');

const legacySecret = JSON.stringify({
  user: 'liu94258@tju.edu.cn',
  pass: 'abcdefgh',
  provider: 'custom',
  host: 'imap.tju.edu.cn',
});

test('idFor：同地址稳定，不同地址不撞', () => {
  const a = accounts.idFor('qq', '12345@qq.com');
  assert.equal(a, accounts.idFor('qq', '12345@qq.com'));
  assert.equal(a, accounts.idFor('qq', ' 12345@QQ.com '));
  assert.notEqual(a, accounts.idFor('qq', '54321@qq.com'));
  assert.match(a, /^m[0-9a-f]{10}$/);
});

test('migrateMeta：老版单账号迁移成 accounts[0]，id 仍是 qq', () => {
  const meta = accounts.migrateMeta(
    { days: 14, connectedAt: 111, lastSyncAt: 222, lastCount: 7 },
    { 'mail:qq': legacySecret }
  );
  assert.equal(meta.version, 2);
  assert.equal(meta.accounts.length, 1);
  const a = meta.accounts[0];
  assert.equal(a.id, 'qq');
  assert.equal(a.user, 'liu94258@tju.edu.cn');
  assert.equal(a.days, 14);
  assert.equal(a.lastSyncAt, 222);
  assert.equal(a.lastCount, 7);
});

test('migrateMeta：没有老凭据就是空列表；已有 accounts 原样规范化', () => {
  assert.equal(accounts.migrateMeta({ days: 7 }, {}).accounts.length, 0);
  const meta = accounts.migrateMeta({
    days: 7,
    accounts: [{ id: 'x', user: 'a@b.com', provider: '163', days: 99 }],
  }, {});
  assert.equal(meta.accounts[0].days, 30);
  assert.equal(meta.accounts[0].provider, '163');
});

test('connectedAccounts：凭据丢了的账号不算已连接', () => {
  const meta = accounts.migrateMeta({
    accounts: [
      { id: 'a', user: 'a@qq.com', provider: 'qq' },
      { id: 'b', user: 'b@163.com', provider: '163' },
    ],
  }, {});
  const list = accounts.connectedAccounts(meta, {
    'mail:a': JSON.stringify({ user: 'a@qq.com', pass: '12345678', provider: 'qq' }),
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'a');
  assert.equal(list[0].pass, '12345678');
  assert.equal(accounts.secretKeyFor('a'), 'mail:a');
});

test('upsertAccount：同地址复用老 id，新地址追加，最多 5 个', () => {
  const base = accounts.migrateMeta({ days: 7 }, { 'mail:qq': legacySecret });
  const again = accounts.upsertAccount(base, {
    user: 'LIU94258@tju.edu.cn',
    provider: 'custom',
    host: 'imap.tju.edu.cn',
    days: 3,
  });
  assert.equal(again.ok, true);
  assert.equal(again.account.id, 'qq');
  assert.equal(again.meta.accounts.length, 1);
  assert.equal(again.meta.accounts[0].days, 3);

  let meta = again.meta;
  for (let i = 0; i < 4; i += 1) {
    const r = accounts.upsertAccount(meta, { user: 'u' + i + '@qq.com', provider: 'qq', days: 7 });
    assert.equal(r.ok, true, '第 ' + (i + 2) + ' 个应该能加');
    meta = r.meta;
  }
  assert.equal(meta.accounts.length, 5);
  const over = accounts.upsertAccount(meta, { user: 'six@qq.com', provider: 'qq' });
  assert.equal(over.ok, false);
  assert.equal(over.code, 'limit');
});

test('removeAccount：只删指定账号，其他保留', () => {
  let meta = accounts.migrateMeta({ days: 7 }, {});
  meta = accounts.upsertAccount(meta, { id: 'a', user: 'a@qq.com', provider: 'qq' }).meta;
  meta = accounts.upsertAccount(meta, { id: 'b', user: 'b@163.com', provider: '163' }).meta;
  const res = accounts.removeAccount(meta, 'a');
  assert.equal(res.removed, true);
  assert.deepEqual(res.meta.accounts.map((x) => x.id), ['b']);
  assert.equal(accounts.removeAccount(res.meta, 'a').removed, false);
});

test('mergeFetched：带来源、按时间倒序、限总数', () => {
  const merged = accounts.mergeFetched([
    {
      account: { id: 'a', user: '12345678@qq.com' },
      ok: true,
      messages: [
        { uid: 1, subject: '早', date: '2026-11-29T01:00:00.000Z' },
        { uid: 2, subject: '晚', date: '2026-11-29T09:00:00.000Z' },
      ],
    },
    {
      account: { id: 'b', user: 'abc@163.com' },
      ok: true,
      messages: [{ uid: 3, subject: '中', date: '2026-11-29T05:00:00.000Z' }],
    },
    { account: { id: 'c', user: 'x@y.com' }, ok: false, messages: [] },
  ], 2);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].subject, '晚');
  assert.equal(merged[0].accountLabel, '12***@qq.com');
  assert.equal(merged[1].subject, '中');
  assert.equal(merged[1].accountId, 'b');
});

test('publicView：只露掩码地址，不带授权码', () => {
  const view = accounts.publicView({
    id: 'a',
    user: '12345678@qq.com',
    provider: 'qq',
    pass: 'secret',
    days: 7,
    lastSyncAt: 1,
  });
  assert.equal(view.addressMasked, '12***@qq.com');
  assert.equal(view.pass, undefined);
  assert.equal(view.providerLabel, 'QQ 邮箱');
});
