// =============================================================================
// 模型中心 · 渲染逻辑
//
// 数据来源全部是主进程（window.modelAPI）：
//   · 条目：models.json，已带 artResolved（预设立绘相对路径 / petart:// 地址）
//   · Key：secret.bin，按 model:<id> 分开
//
// 这里不拼 URL、不拼鉴权头，也不接触任何文件路径。
// =============================================================================

'use strict';

const api = window.modelAPI;

const els = {
  activeName: document.getElementById('active-name'),
  modelList: document.getElementById('model-list'),
  btnNew: document.getElementById('btn-new'),
  btnExport: document.getElementById('btn-export'),
  btnImport: document.getElementById('btn-import'),
  personaStatus: document.getElementById('persona-status'),
  form: document.getElementById('model-form'),
  formTitle: document.getElementById('form-title'),
  formMode: document.getElementById('form-mode'),
  formStatus: document.getElementById('form-status'),
  testStatus: document.getElementById('test-status'),
  testTarget: document.getElementById('test-target'),
  baseUrlWarning: document.getElementById('baseurl-warning'),
  advancedBox: document.getElementById('advanced-box'),
  name: document.getElementById('f-name'),
  provider: document.getElementById('f-provider'),
  model: document.getElementById('f-model'),
  baseUrl: document.getElementById('f-baseurl'),
  key: document.getElementById('f-key'),
  keyHint: document.getElementById('key-hint'),
  btnKeyClear: document.getElementById('btn-key-clear'),
  maxTokens: document.getElementById('f-maxtokens'),
  temperature: document.getElementById('f-temperature'),
  balanceUrl: document.getElementById('f-balanceurl'),
  artTemplate: document.getElementById('f-arttemplate'),
  reasoning: document.getElementById('f-reasoning'),
  persona: document.getElementById('f-persona'),
  personaHint: document.getElementById('persona-hint'),
  interestsLike: document.getElementById('f-interests-like'),
  interestsDislike: document.getElementById('f-interests-dislike'),
  interestsKeywords: document.getElementById('f-interests-keywords'),
  artNote: document.getElementById('art-note'),
  tierTabs: document.getElementById('art-tier-tabs'),
  artGrid: document.getElementById('art-grid'),
  artStatus: document.getElementById('art-status'),
  btnReset: document.getElementById('btn-reset'),
  btnSave: document.getElementById('btn-save'),
  btnTest: document.getElementById('btn-test'),
  manage: document.getElementById('model-manage'),
  btnMoveUp: document.getElementById('btn-move-up'),
  btnMoveDown: document.getElementById('btn-move-down'),
  btnDelete: document.getElementById('btn-delete-model'),
  deleteMemory: document.getElementById('delete-memory'),
};

const state = {
  providers: [],
  tiers: [],
  states: [],
  models: [],
  activeId: '',
  editingId: '', // '' = 新增
  keyConfigured: false,
  tier: 'high',
  dirty: false, // 表单有未保存修改（含刚粘进来的 Key）
};

function setStatus(node, text, kind) {
  if (!node) return;
  node.textContent = text || '';
  if (kind) node.dataset.kind = kind;
  else delete node.dataset.kind;
}

function setDirty(value) {
  state.dirty = Boolean(value);
}

/** 有未保存修改时先问一句；返回 false = 用户选择取消。 */
function confirmDiscard() {
  if (!state.dirty) return true;
  const ok = window.confirm('当前模型有未保存的修改（包括刚填的 Key），确定丢弃？');
  if (ok) setDirty(false);
  return ok;
}

function el(tag, props, children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'on') {
        for (const [evt, fn] of Object.entries(v)) node.addEventListener(evt, fn);
      } else if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
  }
  for (const child of children || []) {
    if (child == null) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function providerLabel(id) {
  const p = state.providers.find((x) => x.id === id);
  return (p && p.label) || id;
}

function modelById(id) {
  return state.models.find((m) => m.id === id) || null;
}

function currentModel() {
  return modelById(state.editingId) || modelById(state.activeId);
}

/** 管理区只对「已经存在的条目」出现；新建中的草稿没有可排序/可删除的东西。 */
function updateManage() {
  if (!els.manage) return;
  const idx = state.models.findIndex((m) => m.id === state.editingId);
  const editing = idx >= 0;
  els.manage.hidden = !editing;
  if (!editing) return;
  els.btnMoveUp.disabled = idx <= 0;
  els.btnMoveDown.disabled = idx >= state.models.length - 1;
  els.btnDelete.disabled = state.models.length <= 1;
}

async function moveModel(delta) {
  const idx = state.models.findIndex((m) => m.id === state.editingId);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= state.models.length) return;
  const ids = state.models.map((m) => m.id);
  [ids[idx], ids[to]] = [ids[to], ids[idx]];
  const res = await api.reorder(ids);
  if (!res || !res.ok) {
    setStatus(els.formStatus, (res && res.error) || '排序失败', 'error');
    return;
  }
  // 排序只动列表，不重填表单：用户可能还有没保存的 Base URL / 人格 / Key。
  state.models = ids.map((id) => modelById(id)).filter(Boolean);
  renderList();
  updateManage();
  setStatus(els.formStatus, '已调整顺序。', 'ok');
}

async function deleteModel() {
  const model = modelById(state.editingId);
  if (!model) return;
  if (state.models.length <= 1) {
    setStatus(els.formStatus, '至少要留一个模型。', 'warn');
    return;
  }
  const withMemory = Boolean(els.deleteMemory && els.deleteMemory.checked);
  const ok = window.confirm(
    `删除「${model.name}」？\n\n这会同时删除本机的 Key 和这个模型的自定义立绘，不能撤销。`
      + (withMemory
        ? '\n\n这个模型记住的聊天、好感和记忆也会一起删掉。'
        : '\n\n聊天和记忆会保留在本机（界面上不再显示）；要一起删请勾选「连聊天、好感和记忆一起删」。')
  );
  if (!ok) return;
  if (!confirmDiscard()) return;

  const res = await api.remove(model.id, { deleteMemory: withMemory });
  if (!res || !res.ok) {
    setStatus(els.formStatus, (res && res.error) || '删除失败', 'error');
    return;
  }
  if (els.deleteMemory) els.deleteMemory.checked = false;
  await refresh({ selectId: res.activeId || '' });
  setStatus(els.formStatus, `已删除「${model.name}」。`, 'ok');
}

// -----------------------------------------------------------------------------
// 列表
// -----------------------------------------------------------------------------

function renderList() {
  els.modelList.textContent = '';

  // 新建模型时左栏没有「正在编辑的条目」，列表会一直高亮当前模型，
  // 看起来像在改它。这里先放一张空白草稿卡，明确「这一张还没创建」。
  if (!state.editingId) {
    const draft = el('li', {
      class: 'model-item is-draft',
      role: 'option',
      'aria-selected': 'true',
    }, [
      el('div', { class: 'model-thumb model-thumb-draft', text: '+' }),
      el('div', { class: 'model-text' }, [
        el('div', { class: 'model-name', text: '新模型' }),
        el('div', { class: 'model-meta', text: '正在编辑 · 尚未创建' }),
      ]),
      el('span', { class: 'model-badge is-draft', text: '编辑中' }),
    ]);
    els.modelList.appendChild(draft);
  }

  for (const model of state.models) {
    const isEditing = model.id === state.editingId;
    const isCurrent = model.id === state.activeId;
    const thumbSrc = (model.artResolved && model.artResolved.high && model.artResolved.high.pot) || '';

    const thumb = el('div', { class: 'model-thumb' }, [
      thumbSrc ? el('img', { src: thumbSrc, alt: '' }) : null,
    ]);

    const name = el('div', { class: 'model-name', text: model.name });
    const meta = el('div', {
      class: 'model-meta',
      text: `${providerLabel(model.provider)} · ${model.model || '未填模型 ID'}`,
    });

    const badges = el('div', { class: 'model-badges' }, [
      isCurrent
        ? el('span', { class: 'model-badge is-ok', text: '当前' })
        : el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            text: '切换',
            on: {
              click: (ev) => {
                ev.stopPropagation();
                switchTo(model.id);
              },
            },
          }),
      !model.hasKey ? el('span', { class: 'model-badge is-warn', text: '未配 Key' }) : null,
    ]);

    const item = el('li', {
      class: `model-item${isEditing ? ' is-active' : ''}`,
      role: 'option',
      tabindex: '0',
      'aria-selected': isEditing ? 'true' : 'false',
      on: {
        click: () => selectModel(model.id),
        keydown: (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            selectModel(model.id);
            return;
          }
          if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
          ev.preventDefault();
          const rows = Array.from(els.modelList.querySelectorAll('.model-item:not(.is-draft)'));
          const at = rows.indexOf(item);
          const next = rows[at + (ev.key === 'ArrowDown' ? 1 : -1)];
          if (next) {
            const nextId = next.dataset.modelId || '';
            // selectModel 会重绘列表，旧节点已不在 DOM 里；记下来，等新节点建好再聚焦。
            state.pendingFocusId = nextId;
            selectModel(nextId);
            if (!nextId) state.pendingFocusId = '';
          }
        },
      },
    }, [
      thumb,
      el('div', { class: 'model-text' }, [name, meta]),
      badges,
    ]);

    item.dataset.modelId = model.id;
    els.modelList.appendChild(item);
  }

  if (state.pendingFocusId) {
    const focusId = state.pendingFocusId;
    state.pendingFocusId = '';
    const again = els.modelList.querySelector(`[data-model-id="${focusId}"]`);
    if (again) again.focus();
  }

  els.activeName.textContent = (modelById(state.activeId) || {}).name || '—';
}

async function refresh(options) {
  const res = await api.list();
  if (!res || !res.ok) {
    setStatus(els.formStatus, (res && res.error) || '读取模型失败', 'error');
    return;
  }
  state.models = res.models || [];
  state.activeId = res.activeId || '';
  renderList();
  updateManage();

  const target = options && options.selectId;
  if (target) {
    selectModel(target, { keepMode: true, force: true });
  } else if (state.editingId && modelById(state.editingId)) {
    selectModel(state.editingId, { keepMode: true, force: true });
  } else if (state.activeId) {
    selectModel(state.activeId, { keepMode: true, force: true });
  }
  renderArt();
}

// -----------------------------------------------------------------------------
// 表单
// -----------------------------------------------------------------------------

function fillForm(model) {
  if (!model) return;
  els.name.value = model.name || '';
  els.provider.value = model.provider || 'custom';
  els.model.value = model.model || '';
  els.baseUrl.value = model.baseUrl || '';
  els.maxTokens.value = model.maxTokens || 1600;
  els.temperature.value =
    model.temperature === null || model.temperature === undefined ? '' : model.temperature;
  els.balanceUrl.value = model.balanceUrl || '';
  els.artTemplate.value = model.artTemplate || 'ds';
  els.reasoning.checked = model.reasoning === true;
  els.persona.value = model.persona || '';
  const interests = model.interests || {};
  els.interestsLike.value = (interests.like || []).join('、');
  els.interestsDislike.value = (interests.dislike || []).join('、');
  els.interestsKeywords.value = (interests.keywords || []).join('、');
  renderPersonaHint(model);

  state.keyConfigured = model.hasKey === true;
  els.key.value = '';
  els.key.placeholder = state.keyConfigured ? '已保存（留空表示不修改）' : 'sk-...';
  els.keyHint.textContent = state.keyConfigured
    ? '这个模型已经配过 Key；只有填写新值才会覆盖。'
    : 'Key 只存在本机加密文件里，不会写进 models.json。';
  updateEndpointHints();
}

/**
 * 人格框的提示随条目变化：
 *   · 预置条目：留空 = 用代码里的内置人格（Kimi 741 字 / GLM 716 字）；
 *   · DS：留空 = 用桌宠默认人格；
 *   · 自定义：只能是用户自己写的。
 * 内置文本不进输入框，所以看不到、也删不掉。
 */
function renderPersonaHint(model) {
  if (!els.personaHint) return;
  if (model && model.preset) {
    const builtin = (model.personaBuiltin || '').length;
    const who = model.name || model.preset;
    if (builtin > 0) {
      els.personaHint.textContent = `留空 = 使用内置的 ${who} 人格（${builtin} 字）；填在这里的内容会覆盖它。`;
      els.persona.placeholder = '留空就用内置人格；要改就写在这里，只属于这个模型。';
    } else {
      els.personaHint.textContent = '留空 = 使用桌宠默认人格（DS）；填在这里的内容会覆盖它。';
      els.persona.placeholder = '留空就用默认人格；要改就写在这里，只属于这个模型。';
    }
    return;
  }
  els.personaHint.textContent = '工作台「从模型导入人格」会优先用这段文本。';
  els.persona.placeholder = '留空则沿用桌宠当前人格。写在这里的内容只属于这个模型。';
}

function clearForm() {
  state.editingId = '';
  state.keyConfigured = false;
  els.name.value = '';
  els.provider.value = 'deepseek';
  els.model.value = '';
  els.baseUrl.value = '';
  els.key.value = '';
  els.key.placeholder = 'sk-...';
  els.keyHint.textContent = 'Key 只存在本机加密文件里，不会写进 models.json。';
  els.maxTokens.value = '1600';
  els.temperature.value = '';
  els.balanceUrl.value = '';
  els.artTemplate.value = 'ds';
  els.reasoning.checked = false;
  els.persona.value = '';
  els.interestsLike.value = '';
  els.interestsDislike.value = '';
  els.interestsKeywords.value = '';
  renderPersonaHint(null);
  els.formTitle.textContent = '加入新模型';
  els.formMode.textContent = '新模型';
  els.btnSave.textContent = '创建模型';
  // 新建时把供应商默认值带出来（Base URL / 默认模型 ID / 余额地址），
  // 这些现在收在「高级设置」里，不自动填的话用户会以为不用填。
  applyProviderPreset(els.provider.value);
  updateEndpointHints();
  setStatus(els.formStatus, '填好后可以先点「测试连接」；立绘、人格这些都在「高级设置」里。');
  setStatus(els.testStatus, '');
  renderArt();
  updateManage();
  renderList();
}

function selectModel(id, options) {
  const model = modelById(id);
  if (!model) return;
  const force = Boolean(options && options.force);
  if (!force && id !== state.editingId && !confirmDiscard()) return;
  state.editingId = id;
  fillForm(model);
  setDirty(false);
  setStatus(els.testStatus, '');
  els.formTitle.textContent = '编辑模型';
  els.formMode.textContent = model.id === state.activeId ? '当前模型' : '可切换';
  els.btnSave.textContent = '保存修改';
  if (!options || !options.keepMode) setStatus(els.formStatus, '');
  renderArt();
  updateManage();
  renderList();
}

function applyProviderPreset(providerId) {
  const p = state.providers.find((x) => x.id === providerId);
  if (!p) return;
  if (!els.baseUrl.value.trim() || state.providers.some((x) => x.baseUrl === els.baseUrl.value.trim())) {
    els.baseUrl.value = p.baseUrl || '';
  }
  if (!els.model.value.trim()) els.model.value = p.defaultModel || '';
  if (!els.balanceUrl.value.trim()) els.balanceUrl.value = p.balanceUrl || '';
  if (!state.editingId) {
    const map = { moonshot: 'kimi', zhipu: 'glm', deepseek: 'ds' };
    if (map[providerId]) els.artTemplate.value = map[providerId];
  }
  updateEndpointHints();
}

// -----------------------------------------------------------------------------
// 立绘
// -----------------------------------------------------------------------------

function tierDef(id) {
  return state.tiers.find((t) => t.id === id) || null;
}

function renderTierTabs() {
  els.tierTabs.textContent = '';
  for (const tier of state.tiers) {
    els.tierTabs.appendChild(
      el('button', {
        class: `tier-tab${tier.id === state.tier ? ' is-on' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': tier.id === state.tier ? 'true' : 'false',
        text: tier.label,
        on: {
          click: () => {
            state.tier = tier.id;
            renderArt();
          },
        },
      })
    );
  }
}

function renderArt() {
  if (!els.artGrid) return;
  renderTierTabs();
  els.artGrid.textContent = '';

  const model = currentModel();
  const tier = tierDef(state.tier) || { id: 'high', states: ['pot'], required: ['pot'] };
  const template = els.artTemplate.value || 'ds';
  const custom = template === 'custom';
  const canEdit = Boolean(model && state.editingId);
  const editable = canEdit && custom;

  els.artNote.textContent = custom
    ? '自定义形象必须提供：轻量-待机、标准-待机、极致-待机。其余状态可留空，会用同档待机代替。'
    : '当前使用预设立绘。上传任意一张图会自动切换到「自定义立绘」。';

  if (!state.editingId) {
    els.artStatus.textContent = '先创建模型，才能上传立绘。';
  } else if (!custom) {
    els.artStatus.textContent = '预设模板自带立绘；想换图请把「形象模板」改成自定义立绘。';
  } else {
    // 把所有档的必填项一次列出来：用户不用来回切 tab 猜缺哪张
    const missing = [];
    for (const t of state.tiers) {
      for (const req of t.required || []) {
        if (!model || !model.art || !model.art[t.id] || !model.art[t.id][req]) {
          missing.push(`${t.label}-${stateLabel(req)}`);
        }
      }
    }
    els.artStatus.textContent = missing.length
      ? '还缺：' + missing.join('、') + '。补齐后才能保存或切换到这个模型。'
      : '';
    els.artStatus.dataset.kind = missing.length ? 'warn' : '';
  }

  const resolved = (model && model.artResolved && model.artResolved[tier.id]) || {};
  const states = tier.states || ['pot'];

  for (const stateId of states) {
    const required = (tier.required || []).includes(stateId);
    const src = resolved[stateId] || resolved.pot || '';
    const own = model && model.art && model.art[tier.id] && model.art[tier.id][stateId];

    const preview = el('div', { class: 'art-preview' }, [
      src ? el('img', { src, alt: '' }) : el('span', { class: 'muted', text: '空' }),
    ]);

    const label = el('div', { class: 'art-label' }, [
      el('span', { text: (stateLabel(stateId) || stateId) }),
      required ? el('span', { class: 'req', text: '必填' }) : null,
    ]);

    const actions = el('div', { class: 'art-actions' }, [
      el('button', {
        class: 'btn btn-ghost btn-sm',
        type: 'button',
        text: own ? '替换' : '上传',
        disabled: editable ? undefined : 'disabled',
        on: {
          click: () => pickArt(tier.id, stateId),
        },
      }),
      own
        ? el('button', {
            class: 'btn btn-ghost btn-sm',
            type: 'button',
            text: '清除',
            disabled: editable ? undefined : 'disabled',
            on: {
              click: () => clearArt(tier.id, stateId),
            },
          })
        : null,
    ]);

    els.artGrid.appendChild(
      el(
        'div',
        {
          class: `art-slot${required ? ' is-required' : ''}${own ? ' has-image' : ''}`,
        },
        [preview, label, actions]
      )
    );
  }
}

function stateLabel(id) {
  const s = state.states.find((x) => x.id === id);
  return (s && s.label) || id;
}

/** 只刷新立绘与列表，不重填表单 —— 用户可能还有没保存的字段修改 */
async function refreshArtOnly() {
  if (!state.editingId) return;
  const res = await api.get(state.editingId);
  if (!res || !res.ok) return;
  const model = res.model;
  const idx = state.models.findIndex((m) => m.id === model.id);
  if (idx >= 0) state.models[idx] = model;
  els.artTemplate.value = model.artTemplate || els.artTemplate.value;
  renderList();
  renderArt();
}

async function pickArt(tier, artState) {
  if (!state.editingId) {
    setStatus(els.formStatus, '先创建模型，再上传立绘。', 'warn');
    return;
  }
  const res = await api.pickArt({ id: state.editingId, tier, state: artState });
  if (!res || !res.ok) {
    if (res && res.canceled) return;
    setStatus(els.artStatus, (res && res.error) || '上传失败', 'error');
    return;
  }
  // 主进程在 saveArt 里已经把模板切成 custom；这里只刷新预览，不覆盖表单
  setStatus(els.artStatus, '已上传。点「保存修改」后生效。', 'ok');
  await refreshArtOnly();
}

async function clearArt(tier, artState) {
  if (!state.editingId) return;
  const res = await api.clearArt({ id: state.editingId, tier, state: artState });
  if (!res || !res.ok) {
    setStatus(els.artStatus, (res && res.error) || '清除失败', 'error');
    return;
  }
  setStatus(els.artStatus, '已清除。', 'ok');
  await refreshArtOnly();
}

// -----------------------------------------------------------------------------
// 切换 / 保存
// -----------------------------------------------------------------------------

async function switchTo(id) {
  if (id !== state.activeId && !confirmDiscard()) return;
  const res = await api.setActive(id);
  if (!res || !res.ok) {
    const msg =
      res && Array.isArray(res.errors) && res.errors.length
        ? res.errors.map((e) => e.message).join('；')
        : (res && res.error) || '切换失败';
    setStatus(els.formStatus, msg, 'error');
    return;
  }
  setDirty(false);
  await refresh({ selectId: id });
  setStatus(els.formStatus, `已切换到「${(modelById(id) || {}).name || id}」。`, 'ok');
  setStatus(els.personaStatus, '');
}

function splitInterests(text) {
  return String(text || '')
    .split(/[，,、\n]/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 12);
}

function collectForm() {
  const tokensRaw = els.maxTokens.value.trim();
  const input = {
    name: els.name.value.trim(),
    provider: els.provider.value,
    providerLabel: providerLabel(els.provider.value),
    model: els.model.value.trim(),
    baseUrl: els.baseUrl.value.trim(),
    maxTokens: tokensRaw === '' ? undefined : Number(tokensRaw),
    temperature: els.temperature.value.trim() === '' ? null : Number(els.temperature.value),
    balanceUrl: els.balanceUrl.value.trim(),
    artTemplate: els.artTemplate.value,
    reasoning: els.reasoning.checked,
  };
  // 留空就回到内置人格：出厂文本不在文件里，空串不会抹掉任何东西。
  // 只有「原来有 / 现在有」才提交，避免没动过人格也把条目标成已编辑。
  const ownPersona = els.persona.value.trim();
  const originalPersona = String((modelById(state.editingId) || {}).persona || '').trim();
  if (ownPersona || originalPersona) input.persona = ownPersona;
  input.interests = {
    like: splitInterests(els.interestsLike.value),
    dislike: splitInterests(els.interestsDislike.value),
    keywords: splitInterests(els.interestsKeywords.value),
  };
  if (state.editingId) input.id = state.editingId;
  return input;
}

function openAdvanced() {
  if (els.advancedBox) els.advancedBox.open = true;
}

function isAdvancedField(field) {
  const name = String(field || '');
  return (
    ['baseUrl', 'maxTokens', 'temperature', 'persona', 'balanceUrl', 'artTemplate', 'interests'].includes(name) ||
    name.startsWith('art.')
  );
}

function clearTestStatus() {
  if (els.testStatus && els.testStatus.textContent) setStatus(els.testStatus, '');
}

/** 测试连接会打到哪个 host：让用户先看见目标，避免把 Key 发错地方。 */
function endpointInfo() {
  const raw = String(els.baseUrl.value || '').trim()
    || (state.providers.find((p) => p.id === els.provider.value) || {}).baseUrl
    || '';
  if (!raw) return { host: '', warn: '' };
  try {
    const url = new URL(raw);
    const host = url.hostname;
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
    const warn = url.protocol === 'http:' && !local
      ? '这是明文 HTTP 地址：Key 和对话会以明文经过网络，只在你信任的局域网或中转站使用。'
      : '';
    return { host, warn };
  } catch (err) {
    return { host: '', warn: 'Base URL 不是合法地址，测试会失败。' };
  }
}

function updateEndpointHints() {
  const info = endpointInfo();
  if (els.testTarget) els.testTarget.textContent = info.host ? `目标：${info.host}` : '';
  if (els.baseUrlWarning) {
    els.baseUrlWarning.textContent = info.warn;
    els.baseUrlWarning.hidden = !info.warn;
  }
}

/**
 * 测试连接：直接拿当前表单（包括还没保存的字段和刚粘进来的 Key）发一条
 * 最小请求。不建条目、不切模型，失败也不影响已保存的配置。
 */
async function onTest() {
  clearTestStatus();
  const input = collectForm();
  if (!input.model) {
    setStatus(els.testStatus, '先填模型 ID，例如 deepseek-chat。', 'error');
    els.model.focus();
    return;
  }
  const typedKey = els.key.value.trim();
  if (!typedKey && !state.keyConfigured) {
    setStatus(els.testStatus, '先填 API Key 再测试。', 'error');
    els.key.focus();
    return;
  }

  updateEndpointHints();
  els.btnTest.disabled = true;
  els.btnTest.textContent = '测试中…';
  setStatus(els.testStatus, '正在发一条最小请求…');
  try {
    const res = await api.test({ ...input, key: typedKey });
    if (!res || !res.ok) {
      setStatus(
        els.testStatus,
        (res && (res.message || res.error)) || '连接失败，检查 Base URL 和网络。',
        'error'
      );
      return;
    }
    const seconds = res.latencyMs ? ` · ${(Number(res.latencyMs) / 1000).toFixed(1)}s` : '';
    const sample = res.sample ? ` · 回复：${res.sample}` : '';
    const saveHint = state.editingId ? '' : ' · 点「创建模型」保存';
    setStatus(els.testStatus, `连接成功${seconds}${sample}${saveHint}`, 'ok');
  } catch (err) {
    setStatus(
      els.testStatus,
      '测试请求没发出去：' + (err && err.message ? err.message : String(err)),
      'error'
    );
  } finally {
    els.btnTest.disabled = false;
    els.btnTest.textContent = '测试连接';
  }
}

async function onSave(ev) {
  ev.preventDefault();
  clearTestStatus();
  const input = collectForm();
  const isNew = !state.editingId;
  // 必须在 refresh 之前记住用户选了什么：refresh 会用条目里的值重填表单，
  // 新建时条目先按 ds 落地，直接读 DOM 会误判成「不想要自定义」。
  const wantsCustom = input.artTemplate === 'custom';

  // 新建时如果选了自定义立绘，还没有 id 可以挂图：先用 DS 模板把条目建出来，
  // 建好后自动进入编辑态，让用户继续上传（否则会卡在「没图不能保存」）。
  if (isNew && input.artTemplate === 'custom') {
    input.artTemplate = 'ds';
    setStatus(els.formStatus, '已先创建条目；接下来上传三张必填立绘，再点保存。', 'warn');
  }

  els.btnSave.disabled = true;
  try {
    const res = await api.save(input);
    if (!res || !res.ok) {
      const errors = res && Array.isArray(res.errors) ? res.errors : [];
      if (errors.some((e) => isAdvancedField(e.field))) openAdvanced();
      const msg = errors.length
        ? errors.map((e) => e.message).join('；')
        : (res && res.error) || '保存失败';
      setStatus(els.formStatus, msg, 'error');
      return;
    }

    const model = res.model;
    setDirty(false);
    // Key：只有填了新值才写。空字符串 = 不改。
    const keyValue = els.key.value.trim();
    if (keyValue) {
      const ok = api.key.set(model.id, keyValue);
      if (!ok) {
        setStatus(els.formStatus, '模型已保存，但 Key 没写进去。检查磁盘权限后重试。', 'error');
        await refresh({ selectId: model.id });
        return;
      }
      els.key.value = '';
    }

    await refresh({ selectId: model.id });
    if (isNew) {
      // 新建时若选了自定义形象，条目会先以 DS 模板落地；
      // 接下来上传三张必填图，上传会自动把模板切到「自定义」，再保存即可。
      setStatus(
        els.formStatus,
        wantsCustom
          ? '模型已创建。请上传轻量-待机、标准-待机、极致-待机，再点「保存修改」。'
          : '模型已创建。填好 Key 后可以点「切换」使用它。',
        wantsCustom ? 'warn' : 'ok'
      );
    } else {
      setStatus(els.formStatus, '已保存。', 'ok');
    }
  } finally {
    els.btnSave.disabled = false;
  }
}

async function onClearKey() {
  if (!state.editingId) return;
  clearTestStatus();
  const res = await api.key.clear(state.editingId);
  if (res) {
    state.keyConfigured = false;
    els.key.placeholder = 'sk-...';
    els.keyHint.textContent = 'Key 已清除。';
    setStatus(els.formStatus, 'Key 已清除。', 'ok');
    await refresh({ selectId: state.editingId });
  }
}

// -----------------------------------------------------------------------------
// 人格导出 / 导入
// -----------------------------------------------------------------------------

async function onExportPersona() {
  const targetId = state.editingId || state.activeId;
  if (!targetId) return;
  setStatus(els.personaStatus, '正在导出…');
  const res = await api.exportModelPersona(targetId);
  if (!res || !res.ok) {
    if (res && res.canceled) {
      setStatus(els.personaStatus, '已取消。');
      return;
    }
    setStatus(els.personaStatus, (res && res.error) || '导出失败', 'error');
    return;
  }
  setStatus(els.personaStatus, '已导出到：' + res.path, 'ok');
}

async function onImportPersona() {
  const targetId = state.editingId || state.activeId;
  if (!targetId) return;
  setStatus(els.personaStatus, '正在导入…');
  const res = await api.importModelPersona(targetId);
  if (!res || !res.ok) {
    if (res && res.canceled) {
      setStatus(els.personaStatus, '已取消。');
      return;
    }
    setStatus(els.personaStatus, (res && res.error) || '导入失败', 'error');
    return;
  }
  setStatus(els.personaStatus, `已导入 ${res.count || 0} 项到「${(modelById(targetId) || {}).name || ''}」。`, 'ok');
}

// -----------------------------------------------------------------------------
// 初始化
// -----------------------------------------------------------------------------

async function boot() {
  try {
    const meta = await api.providers();
    if (meta && meta.ok) {
      state.providers = meta.providers || [];
      state.tiers = meta.tiers || [];
      state.states = meta.states || [];
    }
  } catch (err) {
    setStatus(els.formStatus, '读取供应商配置失败', 'error');
  }

  await refresh();
  if (!state.editingId) clearForm();

  els.baseUrl.addEventListener('input', updateEndpointHints);
  els.provider.addEventListener('change', updateEndpointHints);
  els.provider.addEventListener('change', () => {
    clearTestStatus();
    applyProviderPreset(els.provider.value);
    // 自定义供应商没有默认 Base URL，必须展开让用户填，否则保存只会报一个看不见的错。
    if (els.provider.value === 'custom') openAdvanced();
  });
  // 任何字段一改，上一次「连接成功」就不再代表当前配置。
  els.form.addEventListener('input', () => {
    clearTestStatus();
    setDirty(true);
  });
  els.form.addEventListener('change', () => setDirty(true));
  els.artTemplate.addEventListener('change', () => {
    setDirty(true);
    renderArt();
  });
  els.form.addEventListener('submit', onSave);
  els.btnNew.addEventListener('click', () => {
    if (confirmDiscard()) clearForm();
  });
  els.btnReset.addEventListener('click', () => {
    if (confirmDiscard()) clearForm();
  });
  els.btnTest.addEventListener('click', onTest);
  els.btnKeyClear.addEventListener('click', onClearKey);
  els.btnExport.addEventListener('click', onExportPersona);
  els.btnImport.addEventListener('click', onImportPersona);
  els.btnMoveUp.addEventListener('click', () => moveModel(-1));
  els.btnMoveDown.addEventListener('click', () => moveModel(1));
  els.btnDelete.addEventListener('click', deleteModel);

  api.onChanged(() => {
    // 正在改这张表单时不要用外部刷新把它冲掉；保存/切换会自己 refresh。
    if (!state.dirty) refresh();
  });
}

boot();
