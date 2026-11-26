const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'src', 'hall', 'assets', 'anim');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));

test('anim manifest has the four scenes and 8.5 states', () => {
  assert.equal(manifest.version, 1);
  assert.deepEqual(Object.keys(manifest.clips).sort(), ['ds', 'glm', 'kimi', 'team']);
  assert.deepEqual(Object.keys(manifest.clips.team).sort(), ['approval', 'idle', 'terminal', 'work']);
  for (const character of ['ds', 'glm', 'kimi']) {
    assert.deepEqual(Object.keys(manifest.clips[character]).sort(), ['approval', 'idle', 'work']);
  }
  assert.equal(manifest.teamTerminalForNonPreset, true);
});

test('every clip has matching frames, durations, loop and a sheet', () => {
  for (const [scene, clips] of Object.entries(manifest.clips)) {
    for (const [state, clip] of Object.entries(clips)) {
      assert.equal(clip.state, state, `${scene}/${state} state`);
      assert.equal(clip.frames, clip.ms.length, `${scene}/${state} frames/ms`);
      assert.equal(clip.loop, true, `${scene}/${state} loop`);
      assert.equal(clip.firstLastSame, true, `${scene}/${state} first/last`);
      assert.equal(clip.overlay, false, `${scene}/${state} overlay`);
      assert.ok(clip.ms.every((ms) => Number.isFinite(ms) && ms > 0), `${scene}/${state} ms`);
      const file = path.join(ROOT, clip.sheet);
      assert.ok(fs.existsSync(file), `${scene}/${state} sheet exists`);
      assert.ok(fs.statSync(file).size > 1000, `${scene}/${state} sheet is not empty`);
    }
  }
});

test('team timing follows the source GIFs', () => {
  // 待机 220ms、工作 240ms、DS看终端 240ms、批准 260ms。
  assert.deepEqual(manifest.clips.team.idle.ms, Array(8).fill(220));
  assert.deepEqual(manifest.clips.team.work.ms, Array(8).fill(240));
  assert.deepEqual(manifest.clips.team.terminal.ms, Array(8).fill(240));
  assert.deepEqual(manifest.clips.team.approval.ms, Array(10).fill(260));
});

test('single-character clips add the first frame to close the loop', () => {
  for (const character of ['ds', 'glm', 'kimi']) {
    assert.equal(manifest.clips[character].idle.frames, 9);
    assert.equal(manifest.clips[character].work.frames, 9);
  }
  // §8.5: DS approval 10 + loop frame; GLM/Kimi use the final 5-frame clip + loop.
  assert.equal(manifest.clips.ds.approval.frames, 11);
  assert.equal(manifest.clips.glm.approval.frames, 6);
  assert.equal(manifest.clips.kimi.approval.frames, 6);
});
