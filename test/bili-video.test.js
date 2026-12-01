'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { createVideoClient, videoOf, parseDanmaku } = require('../src/bili/client/video');

function fakeHttp(handler) {
  const calls = [];
  return {
    calls,
    async request(input) {
      calls.push(input);
      return handler(input);
    },
  };
}

test('videoOf：清理标题里的高亮标签，识别 BV', () => {
  const v = videoOf({
    bvid: 'BV1xx411c7mD',
    title: '<em class="keyword">猫</em>猫视频',
    author: 'UP',
    description: '简介',
  });
  assert.equal(v.bv, 'BV1xx411c7mD');
  assert.equal(v.title, '猫猫视频');
  assert.equal(videoOf({ bvid: 'nope' }), null);
});

test('search：走 WBI 签名，带 keyword/page_size，返回视频列表', async () => {
  const http = fakeHttp(async () => ({
    code: 0,
    data: {
      result: [
        { bvid: 'BV1xx411c7mD', title: '结果一', author: 'UP1', description: 'd1' },
        { bvid: 'BV1yy411c7mE', title: '结果二', author: 'UP2', description: 'd2' },
      ],
    },
  }));
  const video = createVideoClient({ http });
  const list = await video.search('猫猫', { limit: 3 });
  assert.equal(list.length, 2);
  assert.equal(http.calls[0].signed, true);
  assert.equal(http.calls[0].url, 'https://api.bilibili.com/x/web-interface/wbi/search/type');
  assert.equal(http.calls[0].query.keyword, '猫猫');
  assert.equal(http.calls[0].query.page_size, 3);
});

test('feed：解析 data.item，过滤非法 BV', async () => {
  const http = fakeHttp(async () => ({
    code: 0,
    data: {
      item: [
        { id: 'BV1xx411c7mD', title: '推荐', owner: { name: 'UP' } },
        { id: 'not-bv', title: '坏数据' },
      ],
    },
  }));
  const video = createVideoClient({ http });
  const list = await video.feed({ limit: 6 });
  assert.equal(list.length, 1);
  assert.equal(list[0].bv, 'BV1xx411c7mD');
  assert.equal(http.calls[0].query.ps, 6);
});

test('detail：view + player 字幕 + 热评，字幕地址补 https', async () => {
  const http = fakeHttp(async (input) => {
    if (input.url.includes('/x/web-interface/view')) {
      return {
        code: 0,
        data: {
          bvid: 'BV1xx411c7mD',
          aid: 123,
          cid: 456,
          title: '完整视频',
          desc: '完整简介',
          owner: { name: 'UP' },
          duration: 120,
          stat: { view: 100, danmaku: 5, reply: 2 },
        },
      };
    }
    if (input.url.includes('/x/player/wbi/v2')) {
      return {
        code: 0,
        data: {
          subtitle: {
            subtitles: [
              { lan: 'zh-CN', lan_doc: '中文', subtitle_url: '//aisubtitle.hdslb.com/bfs/subtitle/a.json' },
            ],
          },
        },
      };
    }
    if (input.url.includes('aisubtitle.hdslb.com')) {
      return { body: [{ from: 0, to: 1, content: '第一句' }, { from: 1, to: 2, content: '第二句' }] };
    }
    if (input.url.includes('comment.bilibili.com')) {
      return '<i><d p="1.2,1,25,16777215,0,0,0,0">第一句弹幕</d><d p="31.8,1,25,16777215,0,0,0,0">第二句弹幕</d></i>';
    }
    if (input.url.includes('/x/v2/reply')) {
      return {
        code: 0,
        data: {
          replies: [
            { rpid: 9, member: { uname: '观众', mid: 7 }, content: { message: '好看' }, like: 3, ctime: 1700000000 },
          ],
        },
      };
    }
    throw new Error('unexpected ' + input.url);
  });
  const video = createVideoClient({ http });
  const res = await video.detail('BV1xx411c7mD');
  assert.equal(res.video.title, '完整视频');
  assert.equal(res.video.aid, '123');
  assert.equal(res.video.cid, '456');
  assert.equal(res.video.view, 100);
  assert.equal(res.subtitles.length, 1);
  assert.match(res.subtitles[0].text, /第一句/);
  assert.equal(res.comments[0].text, '好看');
  assert.equal(res.video.danmaku.length, 2);
  assert.equal(res.video.danmaku[0].text, '第一句弹幕');
  assert.equal(http.calls[2].url, 'https://aisubtitle.hdslb.com/bfs/subtitle/a.json');
  const dm = http.calls.find((c) => c.url.includes('comment.bilibili.com'));
  assert.equal(dm.text, true);
});

test('detail：字幕或热评失败不影响视频本身', async () => {
  const http = fakeHttp(async (input) => {
    if (input.url.includes('/x/web-interface/view')) {
      return { code: 0, data: { bvid: 'BV1xx411c7mD', aid: 1, cid: 2, title: '只有视频' } };
    }
    throw new Error('optional-failed');
  });
  const video = createVideoClient({ http });
  const res = await video.detail('BV1xx411c7mD');
  assert.equal(res.video.title, '只有视频');
  assert.deepEqual(res.subtitles, []);
  assert.deepEqual(res.comments, []);
});


test('parseDanmaku：超过 400 条时均匀抽样，不把热区全挤在片头', () => {
  const xml = '<i>' + Array.from({ length: 1000 }, (_, i) =>
    `<d p="${i},1">第${i}条</d>`).join('') + '</i>';
  const rows = parseDanmaku(xml);
  assert.equal(rows.length, 400);
  assert.ok(rows[rows.length - 1].time > 900);
});


test('frames：取 B 站分镜雪碧图，最多 3 张，https 补全', async () => {
  const http = fakeHttp(async (input) => {
    if (input.url.includes('/x/player/videoshot')) {
      return {
        code: 0,
        data: {
          img_x_len: 10,
          img_y_len: 10,
          img_x_size: 480,
          img_y_size: 270,
          image: [
            '//bimp.hdslb.com/videoshot/1-0001.jpg',
            '//bimp.hdslb.com/videoshot/1-0002.jpg',
            '//bimp.hdslb.com/videoshot/1-0003.jpg',
            '//bimp.hdslb.com/videoshot/1-0004.jpg',
          ],
        },
      };
    }
    if (input.url.includes('bimp.hdslb.com')) return Buffer.from('jpeg');
    throw new Error('unexpected ' + input.url);
  });
  const video = createVideoClient({ http });
  const out = await video.frames({ bv: 'BV1xx411c7mD', cid: '456' });
  assert.equal(out.sprites.length, 3);
  assert.equal(out.cols, 10);
  assert.equal(out.rows, 10);
  assert.equal(out.sprites[0].url, 'https://bimp.hdslb.com/videoshot/1-0001.jpg');
  assert.equal(http.calls.filter((c) => c.bytes).length, 3);
});
