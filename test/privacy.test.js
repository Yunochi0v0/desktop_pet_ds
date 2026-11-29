const test = require('node:test');
const assert = require('node:assert');
const privacy = require('../src/privacy');

test('thirdPartyNames：认「姓 + 称谓」与房东/老板', () => {
  const names = privacy.thirdPartyNames('许老师说张医生周三来，房东阿姨也在；小王同学迟到了');
  assert.ok(names.includes('许老师'));
  assert.ok(names.includes('张医生'));
  assert.ok(names.includes('房东'));
  assert.ok(names.includes('王同学'));
  assert.ok(names.length <= 5);
});

test('thirdPartyNames：不带称谓的真名不猜', () => {
  assert.deepEqual(privacy.thirdPartyNames('今天把报告写完，晚上跑步'), []);
  assert.deepEqual(privacy.thirdPartyNames('王小明今天请假'), []);
});

test('thirdPartyNames：同一个词只出现一次', () => {
  assert.deepEqual(privacy.thirdPartyNames('许老师来了，许老师又走了'), ['许老师']);
});
