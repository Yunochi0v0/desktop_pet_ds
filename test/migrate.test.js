const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const persona = require('../src/hall/persona');
const memory = require('../src/hall/memory');
const { migrate, clearWorkspace } = require('../src/hall/migrate');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pet-migrate-'));
}

function seed(ws) {
  fs.mkdirSync(path.join(ws, '.pet'), { recursive: true });
  persona.writeConfig(ws, { level: 'tone', lastLevel: 'tone', scope: 'team', memory: true });
  persona.writeAtomic(path.join(ws, '.pet', 'persona.md'), '你是一只安静的桌宠，说话很短。\n');
  persona.apply(ws, { level: 'tone', scope: 'team' });
  memory.importEntries(ws, [
    { at: '2026-11-01', kind: '偏好', text: '喜欢先看结论' },
    { at: '2026-11-03', kind: '忌讳', text: '不要用「您」' },
  ]);
  persona.writeAtomic(path.join(ws, '.pet', 'quotes.json'), JSON.stringify([
    { title: '工作', text: '先把最小的一步做完。' },
  ], null, 2));
}

test('复制迁入：人格、记忆、台词落到新工作区，源保持不变', () => {
  const src = tmp();
  const dst = tmp();
  seed(src);

  const res = migrate(src, dst, { mode: 'copy' });

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'copy');
  assert.equal(res.target, dst);

  // 目标人格块用的是源的自定义人格
  const agents = fs.readFileSync(path.join(dst, 'AGENTS.md'), 'utf8');
  assert.ok(agents.includes(persona.BEGIN));
  assert.ok(agents.includes('你是一只安静的桌宠，说话很短。'));

  const cfg = persona.readConfig(dst);
  assert.equal(cfg.level, 'tone');
  assert.equal(cfg.scope, 'team');
  assert.equal(cfg.memory, true);

  const entries = memory.readEntries(dst);
  assert.equal(entries.length, 2);
  assert.equal(res.report.memoryAdded, 2);
  assert.equal(res.report.persona, true);
  assert.equal(res.report.custom, true);
  assert.equal(res.report.quotes, true);

  // 记忆摘要块也写进了目标
  assert.ok(agents.includes(persona.MEMORY_BEGIN));

  // 源原样保留
  assert.ok(fs.existsSync(path.join(src, '.pet', 'persona.md')));
  assert.equal(memory.readEntries(src).length, 2);
  assert.ok(fs.existsSync(path.join(src, '.pet', 'quotes.json')));
});

test('搬走：目标写好后清空源的人格块与记忆文件', () => {
  const src = tmp();
  const dst = tmp();
  seed(src);

  const res = migrate(src, dst, { mode: 'move' });
  assert.equal(res.ok, true);
  assert.equal(res.report.cleared, true);

  const dstAgents = fs.readFileSync(path.join(dst, 'AGENTS.md'), 'utf8');
  assert.ok(dstAgents.includes('你是一只安静的桌宠，说话很短。'));
  assert.equal(memory.readEntries(dst).length, 2);

  const srcAgents = fs.existsSync(path.join(src, 'AGENTS.md'))
    ? fs.readFileSync(path.join(src, 'AGENTS.md'), 'utf8')
    : '';
  assert.ok(!srcAgents.includes(persona.BEGIN));
  assert.ok(!srcAgents.includes(persona.MEMORY_BEGIN));
  assert.equal(fs.existsSync(path.join(src, '.pet', 'persona.md')), false);
  assert.equal(fs.existsSync(path.join(src, '.pet', 'memory.log')), false);
  assert.equal(fs.existsSync(path.join(src, '.pet', 'quotes.json')), false);
  assert.equal(persona.readConfig(src).level, 'off');
});

test('目标已有人格：先备份再覆盖，记忆按内容去重追加', () => {
  const src = tmp();
  const dst = tmp();
  seed(src);

  fs.mkdirSync(path.join(dst, '.pet'), { recursive: true });
  persona.writeAtomic(path.join(dst, '.pet', 'persona.md'), '目标原来的自定义人格\n');
  memory.importEntries(dst, [{ at: '2026-11-01', kind: '偏好', text: '喜欢先看结论' }]);

  const res = migrate(src, dst, { mode: 'copy' });

  assert.equal(res.report.backups.length, 1);
  assert.ok(fs.readFileSync(res.report.backups[0], 'utf8').includes('目标原来的自定义人格'));

  // 一条重复、一条新增
  assert.equal(res.report.memoryAdded, 1);
  assert.equal(memory.readEntries(dst).length, 2);
  assert.ok(fs.readFileSync(path.join(dst, '.pet', 'persona.md'), 'utf8')
    .includes('你是一只安静的桌宠'));
});

test('同一个目录、目标不存在都会拒绝', () => {
  const src = tmp();
  seed(src);

  assert.throws(() => migrate(src, src, { mode: 'copy' }), /目标就是当前工作区/);
  assert.throws(
    () => migrate(src, path.join(src, 'not-there'), { mode: 'copy' }),
    /目标文件夹不存在/,
  );
});

test('人格关着也能迁：只搬配置、记忆与台词，不写人格块', () => {
  const src = tmp();
  const dst = tmp();
  seed(src);
  persona.disable(src);

  const res = migrate(src, dst, { mode: 'copy' });

  assert.equal(res.report.persona, false);
  assert.equal(res.report.custom, true);
  assert.equal(persona.readConfig(dst).level, 'off');
  assert.equal(memory.readEntries(dst).length, 2);
  assert.equal(res.report.quotes, true);

  const agents = fs.existsSync(path.join(dst, 'AGENTS.md'))
    ? fs.readFileSync(path.join(dst, 'AGENTS.md'), 'utf8')
    : '';
  assert.ok(!agents.includes(persona.BEGIN));
});

test('清空工作区：人格块、自定义人格、记忆都移除，台词保留', () => {
  const ws = tmp();
  seed(ws);

  const res = clearWorkspace(ws);

  assert.equal(res.status.level, 'off');
  assert.equal(res.status.present, false);
  assert.equal(res.status.custom, false);
  assert.equal(memory.readEntries(ws).length, 0);
  assert.equal(fs.existsSync(path.join(ws, '.pet', 'persona.md')), false);
  assert.equal(fs.existsSync(path.join(ws, '.pet', 'memory.log')), false);
  assert.ok(fs.existsSync(path.join(ws, '.pet', 'quotes.json')));

  // 文件里只有我们写的块时，移除后整个文件会被删掉
  const agentsFile = path.join(ws, 'AGENTS.md');
  const agents = fs.existsSync(agentsFile) ? fs.readFileSync(agentsFile, 'utf8') : '';
  assert.ok(!agents.includes(persona.BEGIN));
  assert.ok(!agents.includes(persona.MEMORY_BEGIN));
});
