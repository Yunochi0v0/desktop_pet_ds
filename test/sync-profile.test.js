'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const sync = require('../src/hall/sync-profile');

const DESKTOP_PATCH = `# desktop
- id: ui-chat
  name: "@deepseek-ai/dsh-client-ui-chat"
  config:
    mode: dark

- id: llm-pi-ai
  name: dsh-llm-pi-ai
  config:
    providers:
      moonshotai-cn:
        apiKeyEnv: MOONSHOTAI_CN_API_KEY
      glm:
        displayName: 智谱GLM
        models:
          - glm-4-plus
          - glm-4-flash
`;

const WEB_PATCH = `- id: ui-settings-general
  name: "@deepseek-ai/dsh-client-ui-settings-general"
  config:
    welcomeNoticeVersion: 2026-08-10.1

- id: ui-theme
  name: "@deepseek-ai/dsh-client-ui-theme"
  config:
    preference: dark
`;

test('把 patch 切成顶层条目，块内列表与缩进原样保留', () => {
  const blocks = sync.splitPatchBlocks(DESKTOP_PATCH);
  assert.deepEqual(blocks.map((b) => b.id), ['ui-chat', 'llm-pi-ai']);
  assert.match(blocks[1].lines.join('\n'), /- glm-4-flash/);
});

test('合并时桌面版优先，工作台独有的条目不丢', () => {
  const merged = sync.mergePatch(DESKTOP_PATCH, WEB_PATCH);
  const ids = sync.splitPatchBlocks(merged).map((b) => b.id);
  assert.deepEqual(ids, ['ui-chat', 'llm-pi-ai', 'ui-settings-general', 'ui-theme']);
  assert.match(merged, /models:\n\s+- glm-4-plus/);
});

test('同 id 以桌面版为准（工作台里的旧值被覆盖，不重复出现）', () => {
  const web = `- id: ui-chat\n  name: "@deepseek-ai/dsh-client-ui-chat"\n  config:\n    mode: light\n`;
  const merged = sync.mergePatch(DESKTOP_PATCH, web);
  const ids = sync.splitPatchBlocks(merged).map((b) => b.id);
  assert.equal(ids.filter((id) => id === 'ui-chat').length, 1);
  assert.match(merged, /mode: dark/);
  assert.doesNotMatch(merged, /mode: light/);
});

test('web profile 的 package.json 对齐桌面版的 bundles 与依赖', () => {
  const pkg = sync.buildProfilePackage({
    name: 'dsh-profile-desktop',
    dependencies: { dshmarket: 'latest', '@deepseek-ai/dsh-base': '1.0.0' },
    dsh: { profile: { title: 'desktop', bundles: ['@deepseek-ai/dsh-base', 'dshmarket', 'dshmarket'] } },
  });
  assert.equal(pkg.name, 'dsh-profile-web');
  assert.deepEqual(pkg.dsh.profile.bundles, ['@deepseek-ai/dsh-base', 'dshmarket']);
  assert.equal(pkg.dsh.profile.title, 'desktop');
  assert.equal(pkg.dependencies.dshmarket, 'latest');
});

test('profile 路径跟着 DSH_HOME 走', () => {
  const paths = sync.profilePaths('desktop', { DSH_HOME: '/tmp/custom-dsh' });
  assert.equal(paths.dir, path.resolve('/tmp/custom-dsh', 'profiles', 'desktop'));
  assert.equal(sync.profilePaths('web', {}).dir.endsWith(path.join('.dsh', 'profiles', 'web')), true);
});

test('没有桌面版配置时给一句能看懂的话，而不是抛异常', async () => {
  const res = await sync.syncDesktopProfile({
    dshBin: '/bin/true',
    env: { DSH_HOME: '/tmp/definitely-not-here' },
  });
  assert.equal(res.ok, false);
  assert.match(res.message, /没找到 DSH 桌面版的配置/);
});
