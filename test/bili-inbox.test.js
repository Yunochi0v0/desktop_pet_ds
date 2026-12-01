'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createBiliService } = require('../src/bili/service');
const { mapItem } = require('../src/bili/client/inbox');

const NOW = new Date(2026, 11, 1, 21, 0, 0).getTime();

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bili-inbox-'));
}

test('mapItem：收件箱字段整理', () => {
  const item = mapItem('reply', {
    id: 7,
    reply_time: 123,
    user: { nickname: '小明', mid: 5 },
    item: { source_content: '你好', subject_id: '100', root_id: '200', source_id: '300', business_id: 17 },
  });
  assert.equal(item.id, '7');
  assert.equal(item.who, '小明');
  assert.equal(item.text, '你好');
  assert.equal(item.oid, '100');
  assert.equal(item.root, '200');
  assert.equal(item.parent, '300');
  assert.equal(item.business, 17);
});

function makeService(sent, replies) {
  const dir = tmpDir();
  const writeNative = {
    async comment(input) {
      sent.push(input);
      return { rpid: '9002', oid: input.oid, type: input.type, root: input.root, parent: input.parent };
    },
    async verifyComment() { return true; },
  };
  const service = createBiliService({
    userDataDir: dir,
    now: () => NOW,
    pluginConfigPath: path.join(dir, 'missing-plugin.json'),
    listModels: () => [{ id: 'ds', name: 'DeepSeek' }, { id: 'kimi', name: 'Kimi' }],
    getActiveModelId: () => 'ds',
    backend: 'native',
    writeNative,
    getAccount: () => ({ loggedIn: true, account: { mid: '1', name: 'tester' } }),
    inboxNative: {
      async pull(kind) { return kind === 'reply' ? replies : []; },
      async latestReply() { return null; },
    },
  });
  service.saveSettings({ enabled: true, writeGapMinutes: 0 });
  service.store.appendPublic({ kind: 'dynamic', dynId: 'dyn-9', authorModelId: 'ds' });
  return service;
}

test('pullInbox：按公开账本找到动态作者', async () => {
  const sent = [];
  const service = makeService(sent, [{
    id: '1', kind: 'reply', at: NOW, who: '小明', mid: '5', text: '你昨天那条动态好看',
    business: 17, oid: 'dyn-9', root: 'dyn-9', parent: '0',
  }]);
  const res = await service.pullInbox();
  assert.equal(res.ok, true);
  assert.equal(res.added, 1);
  const item = service.snapshot().inbox[0];
  assert.equal(item.ownerModelId, 'ds');
  assert.equal(item.status, 'pending');
  service.dispose();
});

test('replyInbox：别的模型代回时加说明，并记两个作者', async () => {
  const sent = [];
  const service = makeService(sent, [{
    id: '1', kind: 'reply', at: NOW, who: '小明', mid: '5', text: '你昨天那条动态好看',
    business: 17, oid: 'dyn-9', root: 'dyn-9', parent: '0',
  }]);
  await service.pullInbox();
  const item = service.snapshot().inbox[0];
  const res = await service.replyInbox({ id: item.id, modelId: 'kimi', message: '谢谢，她昨天确实拍得好。' });
  assert.equal(res.ok, true);
  assert.equal(sent[0].type, 17);
  assert.match(sent[0].message, /这条是「大肥鱼」发的/);
  const action = service.store.readPublic().actions.find((row) => row.kind === 'comment');
  assert.equal(action.contentAuthorModelId, 'ds');
  assert.equal(action.replyAuthorModelId, 'kimi');
  assert.equal(service.snapshot().inbox[0].status, 'done');
  service.dispose();
});

test('ignoreInbox：标记忽略，不再挂着', async () => {
  const sent = [];
  const service = makeService(sent, [{
    id: '1', kind: 'at', at: NOW, who: '小红', mid: '6', text: '@你',
    business: 1, oid: '123', root: '0', parent: '0',
  }]);
  await service.pullInbox();
  const item = service.snapshot().inbox[0];
  const res = service.ignoreInbox({ id: item.id });
  assert.equal(res.ok, true);
  assert.equal(service.snapshot().inbox[0].status, 'ignored');
  service.dispose();
});

test('pullLikes：整理点赞通知', async () => {
  const { createInboxClient } = require('../src/bili/client/inbox');
  const calls = [];
  const inbox = createInboxClient({
    http: {
      async request(input) {
        calls.push(input);
        return { code: 0, data: { items: [
          { id: 1, like_time: 170000, users: [{ nickname: '小明', mid: 5 }], item: { title: '视频标题', business_id: 1, subject_id: 'BV1' } },
        ] } };
      },
    },
  });
  const items = await inbox.pullLikes(1);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'like');
  assert.equal(items[0].who, '小明');
  assert.match(calls[0].url, /msgfeed\/like/);
});

test('ownDynamicComments：只取自己动态下别人发的新评论', async () => {
  const { createInboxClient } = require('../src/bili/client/inbox');
  const inbox = createInboxClient({
    http: {
      async request(input) {
        if (/feed\/space/.test(input.url)) {
          return { code: 0, data: { items: [{ id_str: 'dyn-1' }] } };
        }
        return { code: 0, data: { replies: [
          { rpid: 11, mid: 5, ctime: 1700000000, member: { uname: '小明' }, content: { message: '第一条' } },
          { rpid: 12, mid: 1, ctime: 1700000001, member: { uname: '我' }, content: { message: '自己的' } },
        ] } };
      },
    },
  });
  const items = await inbox.ownDynamicComments({ selfMid: '1' });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'dynamic-comment');
  assert.equal(items[0].business, 17);
  assert.equal(items[0].oid, 'dyn-1');
  assert.equal(items[0].text, '第一条');
});

test('ownDynamicComments：某条动态没有评论时跳过，不影响下一条', async () => {
  const { createInboxClient } = require('../src/bili/client/inbox');
  const inbox = createInboxClient({
    http: {
      async request(input) {
        if (/feed\/space/.test(input.url)) {
          return { code: 0, data: { items: [{ id_str: 'dyn-empty' }, { id_str: 'dyn-1' }] } };
        }
        if (input.query.oid === 'dyn-empty') throw new Error('啥都木有');
        return { code: 0, data: { replies: [
          { rpid: 11, mid: 5, ctime: 1700000000, member: { uname: '小明' }, content: { message: '第一条' } },
        ] } };
      },
    },
  });
  const items = await inbox.ownDynamicComments({ selfMid: '1' });
  assert.equal(items.length, 1);
  assert.equal(items[0].oid, 'dyn-1');
});
