// 退出账号只删 grant：device id 和 refs 里的 API Key 必须留着
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const credentials = require('../src/hall/credentials');

const SAMPLE = [
  'version: 1',
  'records:',
  '  deepseek-account-platform/device:',
  '    kind: grant',
  '    payload:',
  '      id: dev-123',
  '  deepseek-account-platform/default:',
  '    kind: grant',
  '    payload:',
  '      version: 1',
  '      token: tok-abc',
  '      issuer: https://platform.deepseek.com',
  'refs:',
  '  DEEPSEEK_API_KEY: sk-testtesttesttesttest',
  '',
].join('\n');

function tmpFile(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-cred-'));
  const file = path.join(dir, '.credentials.yaml');
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

test('removeAccountGrant：删掉 account，保留 device 和 API Key', () => {
  const file = tmpFile(SAMPLE);
  const out = credentials.removeAccountGrant(file);
  assert.equal(out.removed, true);
  assert.ok(out.backupPath && fs.existsSync(out.backupPath));

  const raw = fs.readFileSync(file, 'utf8');
  assert.equal(credentials.hasAccountGrant(raw), false);
  assert.equal(credentials.hasApiKey(raw), true);
  assert.ok(raw.includes('id: dev-123'));
  assert.ok(raw.includes('deepseek-account-platform/device:'));
  assert.ok(!raw.includes('deepseek-account-platform/default:'));
});

test('removeAccountGrant：没有账号记录时不动文件', () => {
  const file = tmpFile('version: 1\nrecords:\nrefs:\n  DEEPSEEK_API_KEY: sk-testtesttesttesttest\n');
  const before = fs.readFileSync(file, 'utf8');
  const out = credentials.removeAccountGrant(file);
  assert.equal(out.removed, false);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('removeAccountGrant：空文件安全返回', () => {
  const file = tmpFile('');
  const out = credentials.removeAccountGrant(file);
  assert.equal(out.removed, false);
  assert.equal(out.backupPath, '');
});

test('writeAccountGrant → removeAccountGrant 往返后不再算已登录', () => {
  const file = tmpFile('version: 1\nrecords:\nrefs:\n  DEEPSEEK_API_KEY: sk-testtesttesttesttest\n');
  credentials.writeAccountGrant(file, { token: 'tok-roundtrip', deviceId: 'dev-9' });
  assert.equal(credentials.hasAccountGrant(credentials.readText(file)), true);

  credentials.removeAccountGrant(file);
  const raw = credentials.readText(file);
  assert.equal(credentials.hasAccountGrant(raw), false);
  // device id 留着，下次登录复用
  assert.equal(credentials.readDeviceId(raw), 'dev-9');
});
