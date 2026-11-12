'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const store = require('../src/secret-store');

const KEY_A = store.deriveKey('machine-a', 'com.test.app');
const KEY_B = store.deriveKey('machine-b', 'com.test.app');

test('加密后能原样解回来', () => {
  const text = 'sk-1234567890abcdef';
  const buf = store.encryptLocal(text, KEY_A);
  assert.ok(store.isLocalFormat(buf));
  assert.strictEqual(store.decryptLocal(buf, KEY_A), text);
});

test('密文里不出现明文', () => {
  const text = 'sk-plaintext-should-not-leak';
  const buf = store.encryptLocal(text, KEY_A);
  assert.ok(!buf.toString('utf8').includes('plaintext'));
});

test('每次加密的 IV 不同', () => {
  const a = store.encryptLocal('same-text', KEY_A);
  const b = store.encryptLocal('same-text', KEY_A);
  assert.notStrictEqual(a.toString('hex'), b.toString('hex'));
});

test('换机器派生的密钥解不开', () => {
  const buf = store.encryptLocal('secret', KEY_A);
  assert.throws(() => store.decryptLocal(buf, KEY_B));
});

test('篡改密文会被 GCM 拒绝', () => {
  const buf = store.encryptLocal('secret-value', KEY_A);
  const copy = Buffer.from(buf);
  copy[copy.length - 1] ^= 0xff;
  assert.throws(() => store.decryptLocal(copy, KEY_A));
});

test('旧的 safeStorage 密文不会被误判成本地格式', () => {
  const legacy = crypto.randomBytes(64);
  assert.strictEqual(store.isLocalFormat(legacy), false);
  assert.strictEqual(store.isLocalFormat(Buffer.from('short')), false);
  assert.strictEqual(store.isLocalFormat(null), false);
});

test('密钥派生是确定性的，且不同 appId 得到不同密钥', () => {
  const a1 = store.deriveKey('material', 'com.a');
  const a2 = store.deriveKey('material', 'com.a');
  const b = store.deriveKey('material', 'com.b');
  assert.strictEqual(a1.length, 32);
  assert.ok(a1.equals(a2));
  assert.ok(!a1.equals(b));
});

test('文件落盘后仍是 0600 且能读回（模拟真实写盘路径）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-secret-'));
  const file = path.join(dir, 'secret.bin');
  fs.writeFileSync(file, store.encryptLocal('sk-file-test', KEY_A), { mode: 0o600 });
  const buf = fs.readFileSync(file);
  assert.strictEqual(store.decryptLocal(buf, KEY_A), 'sk-file-test');
  if (process.platform !== 'win32') {
    assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});
