'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const W = require('../src/bili/client/wbi');

const IMG = '7cd084941338484aae1ad9425b84077c';
const SUB = '4932caff0ff746eab6f01bf08b70ac45';

test('WBI：已知 img/sub key 生成固定 mixinKey', () => {
  assert.equal(W.getMixinKey(IMG, SUB), 'ea1db124af3c7062474693fa704f4ff8');
});

test('WBI：完整 URL / 文件名 / 裸 key 都能取到 key', () => {
  assert.equal(W.keyOf('https://i0.hdslb.com/bfs/wbi/' + IMG + '.png'), IMG);
  assert.equal(W.keyOf(IMG + '.png'), IMG);
  assert.equal(W.keyOf(IMG), IMG);
});

test('WBI：签名稳定，参数排序、wts 与 w_rid 都在', () => {
  const signed = W.encWbi({ foo: '114', bar: '514', zab: 1919810 }, { imgKey: IMG, subKey: SUB }, 1702204169);
  assert.deepEqual(signed, {
    foo: '114',
    bar: '514',
    zab: '1919810',
    wts: '1702204169',
    w_rid: '8f6f2b5b3d485fe1886cec6a0be8c5d4',
  });
  assert.equal(W.toQuery(signed).includes('w_rid=8f6f2b5b3d485fe1886cec6a0be8c5d4'), true);
});

test('WBI：过滤 !\'()* 和空值，不改原对象', () => {
  const params = { a: "x!y'z(1)*", empty: '', nil: null, b: 2 };
  const signed = W.encWbi(params, { imgKey: IMG, subKey: SUB }, 1);
  assert.equal(signed.a, 'xyz1');
  assert.equal('empty' in signed, false);
  assert.equal('nil' in signed, false);
  assert.equal(params.a, "x!y'z(1)*");
});

test('WBI：key 太短直接报错', () => {
  assert.throws(() => W.getMixinKey('short', 'keys'), /wbi-key-too-short/);
});
