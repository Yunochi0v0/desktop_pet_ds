'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildDigest, reflectionPrompt, normalizeReflection, sharePrompt } = require('../src/bili/digest');

test('digest：字幕和热评进入同一段素材，并带上 BV', () => {
  const out = buildDigest({
    bv: 'BV1xx411c7mD',
    title: '一条测试视频',
    up: '测试UP',
    summary: '简介内容',
    subtitles: [{ lanDoc: '中文', text: '第一句字幕。' }, { lanDoc: '中文', text: '第二句字幕。' }],
    comments: [{ user: '甲', text: '好看', like: 12 }, { user: '乙', text: '一般', like: 3 }],
  });
  assert.equal(out.hasSubtitles, true);
  assert.equal(out.hasComments, true);
  assert.match(out.text, /一条测试视频/);
  assert.match(out.text, /第一句字幕/);
  assert.match(out.text, /甲（12 赞）：好看/);
  assert.ok(out.text.length < 9000);
});

test('digest：弹幕按时间分桶成热区，不把原始弹幕全倒进去', () => {
  const out = buildDigest({
    bv: 'BV1xx411c7mD',
    title: '弹幕视频',
    duration: 90,
    subtitles: [{ text: '内容' }],
    danmaku: [
      { time: 1, text: '哈哈' }, { time: 2, text: '哈哈' }, { time: 3, text: '来了' },
      { time: 61, text: '这里好看' }, { time: 62, text: '确实' },
    ],
  });
  assert.equal(out.hasDanmaku, true);
  assert.equal(out.danmakuCount, 5);
  assert.match(out.text, /弹幕热区/);
  assert.match(out.text, /0:00 附近 3 条/);
  assert.match(out.text, /1:00 附近 2 条/);
});

test('digest：没有字幕时明确说没有，不用标题冒充内容', () => {
  const out = buildDigest({ bv: 'BV1xx411c7mD', title: '无字幕视频', subtitles: [], comments: [] });
  assert.equal(out.hasSubtitles, false);
  assert.equal(out.hasComments, false);
  assert.match(out.text, /没有可用字幕/);
  assert.doesNotMatch(out.text, /她听到/);
});

test('digest：字幕超长时截断，不把上下文塞满', () => {
  const out = buildDigest({ title: '长视频', subtitles: [{ text: '字'.repeat(20000) }] }, { subtitleChars: 100, maxChars: 5000 });
  assert.ok(out.subtitleChars <= 100);
  assert.ok(out.text.length <= 5000);
});

test('reflectionPrompt：要求短反应，允许沉默，禁止总结/升华/评论腔', () => {
  const prompt = reflectionPrompt({ title: '测试', subtitles: [{ text: '内容' }] }, '你是大肥鱼。');
  assert.match(prompt.system, /你是大肥鱼/);
  assert.match(prompt.system, /不是写观后感/);
  assert.match(prompt.system, /<skip>/);
  assert.match(prompt.system, /不要总结/);
  assert.match(prompt.system, /说实话/);
  assert.match(prompt.user, /不想说就只输出 <skip>/);
});

test('normalizeReflection：<skip>/空/标点视为不说话，正常台词去引号', () => {
  assert.equal(normalizeReflection('<skip>'), '');
  assert.equal(normalizeReflection(' [SKIP] '), '');
  assert.equal(normalizeReflection('……'), '');
  assert.equal(normalizeReflection('「就这？」'), '就这？');
});

test('sharePrompt：公开评论/动态都短、不总结、可跳过', () => {
  const comment = sharePrompt({ title: '测试', subtitles: [{ text: '内容' }] }, '你是大肥鱼。', 'comment');
  assert.match(comment.system, /你是大肥鱼/);
  assert.match(comment.system, /20–60 字/);
  assert.match(comment.system, /不要总结/);
  assert.match(comment.system, /<skip>/);
  const dyn = sharePrompt({ title: '测试' }, '你是大肥鱼。', 'dynamic');
  assert.match(dyn.system, /一条 B 站动态/);
  assert.match(dyn.system, /1–2 句/);
});

test('sharePrompt：只在觉得值得时评论，多数时候跳过', () => {
  const { system } = sharePrompt({ title: '测试', subtitles: [{ text: '内容' }] }, '你是大肥鱼。', 'comment');
  assert.match(system, /只有值得才写/);
  assert.match(system, /多数时候跳过/);
  assert.match(system, /觉得一般、不喜欢、没看完/);
});
