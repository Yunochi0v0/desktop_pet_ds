const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const cycle = require(path.join(__dirname, '..', 'src', 'hall', 'anim-cycle.js'));

const clip = (ms) => ({ ms });

test('offsetForIndex sums the durations before the start frame', () => {
  const c = clip([220, 220, 220, 220, 220]);
  assert.equal(cycle.offsetForIndex(c, 0), 0);
  assert.equal(cycle.offsetForIndex(c, 2), 440);
  assert.equal(cycle.offsetForIndex(c, 4), 880);
  assert.equal(cycle.offsetForIndex(c, 6), 220, 'wraps past the last frame');
});

test('frameIndexAt walks the manifest in order', () => {
  const c = clip([100, 200, 300]);
  assert.equal(cycle.frameIndexAt(c, 0), 0);
  assert.equal(cycle.frameIndexAt(c, 99), 0);
  assert.equal(cycle.frameIndexAt(c, 100), 1);
  assert.equal(cycle.frameIndexAt(c, 299), 1);
  assert.equal(cycle.frameIndexAt(c, 300), 2);
  assert.equal(cycle.frameIndexAt(c, 600), 0, 'loops back to the first frame');
});

test('starting mid-clip keeps the following frames in order', () => {
  const c = clip([100, 200, 300]);
  const start = 2;
  const offset = cycle.offsetForIndex(c, start);
  assert.equal(cycle.frameIndexAt(c, offset), 2);
  assert.equal(cycle.frameIndexAt(c, offset + 99), 2);
  assert.equal(cycle.frameIndexAt(c, offset + 300), 0, 'then wraps to the first frame');
  assert.equal(cycle.frameIndexAt(c, offset + 400), 1);
  assert.equal(cycle.frameIndexAt(c, offset + 600), 2);
});

test('pickStartIndex stays inside the clip and honours the injected rand', () => {
  const c = clip([240, 240, 240, 240, 240, 240, 240, 240]);
  assert.equal(cycle.pickStartIndex(c, 0), 0);
  assert.equal(cycle.pickStartIndex(c, 0.5), 4);
  assert.equal(cycle.pickStartIndex(c, 0.9999), 7);
  assert.equal(cycle.pickStartIndex(c, 1), 7, '1 is clamped below the upper bound');
  for (let i = 0; i < 200; i += 1) {
    const picked = cycle.pickStartIndex(c);
    assert.ok(picked >= 0 && picked < 8);
  }
});

test('a one-frame clip always starts at zero', () => {
  assert.equal(cycle.pickStartIndex(clip([260])), 0);
  assert.equal(cycle.totalMs(clip([])), 0);
  assert.equal(cycle.frameIndexAt(clip([]), 100), 0);
});
