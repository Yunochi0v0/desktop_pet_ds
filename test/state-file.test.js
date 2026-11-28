'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createStateFileStore } = require('../src/state-file');

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-state-'));
  return path.join(dir, 'state.json');
}

test('state-file：写入后可读回，并保留上一份有效备份', () => {
  const file = tempFile();
  const store = createStateFileStore(file);

  assert.equal(store.write({ version: 1, data: { name: 'A' } }), true);
  assert.deepEqual(store.read(), { version: 1, data: { name: 'A' } });

  assert.equal(store.write({ version: 1, data: { name: 'B' } }), true);
  assert.deepEqual(store.read(), { version: 1, data: { name: 'B' } });
  assert.deepEqual(
    JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')),
    { version: 1, data: { name: 'A' } }
  );
});

test('state-file：主文件损坏时回退备份，并把主文件修回来', () => {
  const file = tempFile();
  const store = createStateFileStore(file);

  store.write({ version: 1, data: { name: 'A' } });
  store.write({ version: 1, data: { name: 'B' } });
  fs.writeFileSync(file, '{ 这不是 JSON', 'utf8');

  assert.deepEqual(store.read(), { version: 1, data: { name: 'A' } });
  assert.deepEqual(
    JSON.parse(fs.readFileSync(file, 'utf8')),
    { version: 1, data: { name: 'A' } }
  );
});

test('state-file：损坏且没有备份时，不把坏文件复制成备份', () => {
  const file = tempFile();
  const store = createStateFileStore(file);

  store.write({ version: 1, data: { name: 'A' } });
  fs.writeFileSync(file, 'not json', 'utf8');
  assert.equal(store.read(), null);

  assert.equal(store.write({ version: 1, data: { name: 'B' } }), true);
  assert.equal(fs.existsSync(`${file}.bak`), false);
  assert.deepEqual(store.read(), { version: 1, data: { name: 'B' } });
});
