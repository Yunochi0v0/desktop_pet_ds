// =============================================================================
// Prompt Pet · 模型条目存储（主进程）
//
// 文件：userData/models.json（不含 Key）
// 立绘：userData/models/<id>/art/<tier>-<state>.<ext>
//
// 为什么不在渲染进程读写：
//   · 立绘是用户选的文件，渲染层是沙箱页面，不该直接碰任意路径；
//   · models.json 里有 Base URL / 余额地址，属于配置，统一由主进程持有；
//   · 校验逻辑必须和单测共用同一份（model-registry）。
//
// 这个模块不 require('electron')：路径由外面注入，能在 node:test 里直接跑。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const R = require('./model-registry');
const P = require('./model-presets');

const SAFE_ID = /^[a-zA-Z0-9_-]{1,40}$/;
const SAFE_FILE = /^[a-zA-Z0-9._-]{1,80}$/;
const ALLOWED_ART_EXT = new Set(['.png', '.webp', '.jpg', '.jpeg']);

// 2026-11-26：Moonshot 下线全部 K2 preview / kimi-latest（官方建议迁到 kimi-k3）。
// 只改「还停在旧出厂值」的预置条目；用户自己改过的模型名不动。
const RETIRED_KIMI_MODELS = new Set([
  'kimi-k2-0711-preview',
  'kimi-k2-0905-preview',
  'kimi-k2-turbo-preview',
  'kimi-k2-thinking',
  'kimi-k2-thinking-turbo',
  'kimi-latest',
  'kimi-thinking-preview',
]);
const PRESET_MODEL_VERSION = 1;
// 预置兴趣的版本：1 = 给 DS / Kimi / GLM 填上 AI 娘向的出厂兴趣
const PRESET_INTERESTS_VERSION = 1;

function readJson(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch (err) {
    return null;
  }
}

function writeJsonAtomic(file, payload) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  try {
    fs.chmodSync(tmp, 0o600);
  } catch (err) {
    /* Windows 忽略 */
  }
  fs.renameSync(tmp, file);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * @param {{
 *   userDataDir: string,
 *   now?: () => number,
 *   fsImpl?: object
 * }} options
 */
function createModelStore(options) {
  const opts = options || {};
  const userDataDir = String(opts.userDataDir || '.');
  const now = typeof opts.now === 'function' ? opts.now : Date.now;

  const file = path.join(userDataDir, 'models.json');
  const artRoot = path.join(userDataDir, 'models');

  /** @type {{version:number, activeId:string, models:object[]}} */
  let data = null;

  function artDir(id) {
    return path.join(artRoot, id, 'art');
  }

  function artFilePath(id, fileName) {
    if (!SAFE_ID.test(String(id || ''))) return '';
    if (!SAFE_FILE.test(String(fileName || ''))) return '';
    return path.join(artDir(id), fileName);
  }

  /** 渲染层用的地址：petart://art/<id>/<file>，由主进程注册协议读取
   *  为什么把 id 放 path 而不是 hostname：模型 id 含下划线，
   *  标准 URL 的 hostname 各实现容忍度不一样；放路径最稳。 */
  function artUrl(id, fileName) {
    if (!SAFE_ID.test(String(id || ''))) return '';
    if (!SAFE_FILE.test(String(fileName || ''))) return '';
    return `petart://art/${encodeURIComponent(id)}/${encodeURIComponent(fileName)}`;
  }

  function normalize(raw) {
    const models = [];
    const seen = new Set();
    const input = raw && Array.isArray(raw.models) ? raw.models : [];
    for (const item of input) {
      const model = R.normalizeModel(item, item && item.id);
      if (!SAFE_ID.test(model.id) || seen.has(model.id)) continue;
      seen.add(model.id);
      models.push(model);
    }
    if (!models.length) models.push(R.createDefaultModel(now()));
    let activeId = raw && typeof raw.activeId === 'string' ? raw.activeId : '';
    if (!seen.has(activeId)) activeId = models[0].id;
    return { version: R.MODEL_FILE_VERSION, activeId, models };
  }

  /**
   * 老用户的 models.json 里只有 ds：补进 kimi / glm。
   * 只补缺失的 id，不动用户已有条目（名称、Key、人格都不覆盖）。
   * @returns {number} 实际补了几条
   */
  function seedMissingPresets(d) {
    let added = 0;
    for (const preset of P.presetModels(now())) {
      if (d.models.some((m) => m.id === preset.id)) continue;
      const model = R.normalizeModel(preset, preset.id);
      if (!SAFE_ID.test(model.id)) continue;
      d.models.push(model);
      added += 1;
    }
    return added;
  }

  /**
   * 把「还停在旧出厂值」的预置模型名迁到当前出厂值。
   * 只认预置 id + 已下线的旧名，用户自己填的模型名一律不碰。
   * @returns {boolean} 是否有条目被改
   */
  function migratePresetModels(d) {
    let changed = false;
    for (const preset of P.presetModels(now())) {
      const model = d.models.find((m) => m.id === preset.id);
      if (!model) continue;
      if (preset.id !== 'kimi') continue;
      const retired = RETIRED_KIMI_MODELS.has(String(model.model || ''));
      // 已经是 kimi-k3 但没勾推理的，也要补上：K3 锁死采样参数，
      // 不勾 reasoning 就会把 temperature 发出去，直接 400。
      const needsReasoning = model.model === preset.model && model.reasoning !== true;
      if (!retired && !needsReasoning) continue;
      if (retired) model.model = preset.model;
      model.reasoning = true;
      model.updatedAt = now();
      changed = true;
    }
    return changed;
  }

  /**
   * 给仍是空兴趣的三个预置模型补上出厂兴趣。
   * 只要用户填过任意一条（喜欢/不喜欢/关键词），整条就保留不动。
   * @returns {boolean} 是否有条目被改
   */
  function migratePresetInterests(d) {
    let changed = false;
    for (const preset of P.presetModels(now())) {
      if (!preset.interests) continue;
      const model = d.models.find((m) => m.id === preset.id);
      if (!model) continue;
      const current = R.normalizeInterests(model.interests);
      const empty =
        current.like.length === 0 &&
        current.dislike.length === 0 &&
        current.keywords.length === 0;
      if (!empty) continue;
      model.interests = R.normalizeInterests(preset.interests);
      model.updatedAt = now();
      changed = true;
    }
    return changed;
  }

  function load() {
    if (data) return data;
    const raw = readJson(file);

    if (!raw) {
      // 首次运行：DS / Kimi / GLM 三条一起落盘。全是预设立绘，
      // 切过去立刻有形象和人格，只差用户填 Key。
      data = normalize({ activeId: R.DEFAULT_MODEL_ID, models: P.presetModels(now()) });
      save();
      return data;
    }

    data = normalize(raw);

    // 老文件补预置。用 presetsSeeded 只做一次：用户如果哪天删了某个条目，
    // 下次启动不会再被强行塞回来。
    if (raw.presetsSeeded !== 1) {
      seedMissingPresets(data);
      save();
    }

    // Kimi K2 系列在 2026 年下线；老用户条目里若还是旧出厂值，迁到 kimi-k3。
    if (raw.presetModelVersion !== PRESET_MODEL_VERSION) {
      migratePresetModels(data);
      save();
    }

    // 上一版 Kimi / GLM 的 offline 是平铺 6 句；这一版升级为「分桶 + 彩蛋」。
    // 只在条目还不是分桶结构时替换，用户自己写成分桶的不动。
    if (raw.presetOfflineVersion !== 2) {
      for (const preset of P.presetModels(now())) {
        if (!preset.offline || Array.isArray(preset.offline)) continue;
        const model = data.models.find((m) => m.id === preset.id);
        if (!model) continue;
        const own = model.offline;
        const alreadyBucketed =
          own && !Array.isArray(own) && typeof own === 'object' && Object.keys(own).length > 0;
        if (alreadyBucketed) continue;
        model.offline = R.normalizeOffline(preset.offline);
        model.updatedAt = now();
      }
      save();
    }

    // 人格的归属变过一次：上一版把 Kimi / GLM 的 700 多字人格写进了 models.json，
    // 现在改回「内置人格在代码里、条目里只存用户自己写的」。
    //
    // 不能按「文本等于出厂」判断：出厂文本本身随版本改过（D61 去掉白熊娘），
    // 老文件里留着旧版，按文本比对反而清不掉。改用 personaEdited 标记：
    // 只有明确编辑过的人才保留，其余一律清空，回到代码里的最新版。
    if (raw.presetPersonaVersion !== 2) {
      for (const preset of P.presetModels(now())) {
        if (!P.PRESET_PERSONA[preset.id]) continue;
        const model = data.models.find((m) => m.id === preset.id);
        if (!model) continue;
        if (model.personaEdited !== true) model.persona = '';
      }
      save();
    }

    // 预置兴趣只在三个列表全空时补；用户自己填过就完全不动。
    if (raw.presetInterestsVersion !== PRESET_INTERESTS_VERSION) {
      migratePresetInterests(data);
      save();
    }

    return data;
  }

  function save() {
    const payload = {
      version: R.MODEL_FILE_VERSION,
      activeId: data.activeId,
      models: data.models,
      // 标记「内置预置已经补过」，避免每次启动重复检查
      presetsSeeded: 1,
      // 预置离线台词的版本：2 = 分桶 + 彩蛋
      presetOfflineVersion: 2,
      // 预置人格的版本：2 = 人格留在代码里，条目不再存出厂文本
      presetPersonaVersion: 2,
      // 预置模型名的版本：1 = Kimi K2 系列迁到 kimi-k3
      presetModelVersion: PRESET_MODEL_VERSION,
      // 预置兴趣的版本：1 = 三个 AI 娘向的出厂兴趣
      presetInterestsVersion: PRESET_INTERESTS_VERSION,
      updatedAt: now(),
    };
    writeJsonAtomic(file, payload);
    return true;
  }

  /** 对外条目：补上解析后的立绘地址，仍不含 Key */
  function decorate(model) {
    const base = R.publicModel(model);
    const art = { low: {}, high: {}, max: {} };
    for (const tier of R.ART_TIERS) {
      for (const state of R.ART_STATES) {
        const own =
          model.art && model.art[tier] && model.art[tier][state]
            ? artUrl(model.id, model.art[tier][state])
            : '';
        art[tier][state] = own || R.resolveArt(model, tier, state, { fileUrl: artUrl });
      }
    }
    // 猜拳 / 十连胜彩蛋的台词按 artTemplate 现取，不落盘：
    // 改台词不用迁移，老用户也能直接拿到新版本。
    const game = P.PRESET_GAME && P.PRESET_GAME[model.artTemplate];

    // 内置人格不落盘：预置条目自带一份「出厂人格」，条目里的 persona 是用户覆盖。
    //   · personaResolved = 用户写的 || 内置；渲染层、工作台只认这个；
    //   · preset 只用于界面提示「留空就用内置人格」。
    const builtin = P.PRESET_IDS.includes(model.id) ? P.PRESET_PERSONA[model.id] || '' : '';
    const ownPersona = String(model.persona || '').trim();
    const personaResolved = ownPersona || builtin;
    const preset = P.PRESET_IDS.includes(model.id) ? model.id : null;

    return {
      ...base,
      artResolved: art,
      game: game || null,
      preset,
      personaBuiltin: builtin,
      personaResolved,
    };
  }

  function list() {
    const d = load();
    return d.models.map(decorate);
  }

  function get(id) {
    const d = load();
    const found = d.models.find((m) => m.id === String(id || ''));
    return found ? decorate(found) : null;
  }

  /** 内部用：拿原始条目（含 art 文件名），请求层只需要它 */
  function getRaw(id) {
    const d = load();
    return d.models.find((m) => m.id === String(id || '')) || null;
  }

  function getActiveRaw() {
    const d = load();
    return d.models.find((m) => m.id === d.activeId) || d.models[0] || null;
  }

  function getActive() {
    const m = getActiveRaw();
    return m ? decorate(m) : null;
  }

  function setActive(id) {
    const d = load();
    const model = d.models.find((m) => m.id === String(id || ''));
    if (!model) return { ok: false, error: '模型不存在' };

    // 允许「草稿条目」存在（例如先创建、再逐张传立绘），但不允许切换到一个
    // 校验不过的条目 —— 用户口径是「必填图不齐就不让设置」。
    const check = R.validateModel(model);
    if (!check.ok) {
      return {
        ok: false,
        error: check.errors.map((e) => e.message).join('；'),
        errors: check.errors,
      };
    }

    d.activeId = model.id;
    save();
    return { ok: true, activeId: d.activeId };
  }

  /**
   * 新增或更新。
   * @param {object} input
   * @param {{allowId?: boolean}} [flags] allowId=true 时按 input.id 更新已有条目
   */
  function upsert(input, flags) {
    const d = load();

    const existingId = flags && flags.allowId ? String(input.id || '') : '';
    const existing = existingId ? d.models.find((m) => m.id === existingId) : null;

    // 更新时先把「已有值」和「这次提交」合并，再做校验。
    // 否则前端只改一个 maxTokens、没重复提交 baseUrl 就会被判为空。
    const mergedArt = existing && input.art === undefined ? existing.art : input.art;
    const merged = existing
      ? {
          ...existing,
          ...input,
          id: existing.id,
          createdAt: existing.createdAt,
          art: mergedArt,
        }
      : input;

    // 只要这次提交带了 persona，就算用户动过：之后不再折叠内置人格。
    // 模型中心折叠时不会提交该字段，所以不会误标。
    if (input.persona !== undefined) merged.personaEdited = true;

    const check = R.validateModel(merged);
    if (!check.ok) return { ok: false, errors: check.errors };

    let model;
    if (existing) {
      model = R.normalizeModel(
        {
          ...merged,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: now(),
        },
        existing.id
      );
    } else {
      model = R.normalizeModel(
        {
          ...merged,
          id: R.createModelId(now()),
          createdAt: now(),
          updatedAt: now(),
        },
        ''
      );
    }

    if (!SAFE_ID.test(model.id)) return { ok: false, errors: [{ field: 'id', message: 'ID 不合法' }] };

    const idx = d.models.findIndex((m) => m.id === model.id);
    if (idx >= 0) d.models[idx] = model;
    else d.models.push(model);
    save();
    return { ok: true, model: decorate(model) };
  }

  /**
   * 删除一个模型。
   * 规则：
   *   · 至少留一个，否则桌宠没有可用条目；
   *   · 删的是当前模型时，自动切到原位置的下一个（没有就上一个）；
   *   · 立绘目录跟着删，Key 由主进程按 model:<id> 清掉。
   */
  function remove(id) {
    const d = load();
    const target = String(id || '');
    const idx = d.models.findIndex((m) => m.id === target);
    if (idx < 0) return { ok: false, error: '模型不存在' };
    if (d.models.length <= 1) return { ok: false, error: '至少要留一个模型' };

    const removed = d.models[idx];
    d.models.splice(idx, 1);
    if (d.activeId === removed.id) {
      // 顺延候选必须过校验：用户可能有一个「传过一两张图、custom 但不齐」的
      // 草稿条目，直接切过去会让桌宠立绘回落、人格为空，而且没有任何报错。
      const order = [];
      for (let i = idx; i < d.models.length; i += 1) order.push(d.models[i]);
      for (let i = idx - 1; i >= 0; i -= 1) order.push(d.models[i]);
      const pick = order.find((m) => R.validateModel(m).ok) || d.models[0];
      d.activeId = pick.id;
    }
    save();

    try {
      fs.rmSync(path.join(artRoot, removed.id), { recursive: true, force: true });
    } catch (err) {
      /* 立绘删不掉不影响条目删除，下次覆盖写也会复用同名目录 */
    }
    return { ok: true, removedId: removed.id, activeId: d.activeId };
  }

  /**
   * 按前端给的 id 顺序重排。
   * 只接受完整排列，避免「传一半」把没传的模型悄悄排到后面。
   */
  function reorder(ids) {
    const d = load();
    const list = Array.isArray(ids) ? ids.map((id) => String(id || '')) : [];
    const current = d.models.map((m) => m.id);
    if (
      list.length !== current.length ||
      new Set(list).size !== list.length ||
      current.some((id) => !list.includes(id))
    ) {
      return { ok: false, error: '排序列表不完整' };
    }
    d.models = list.map((id) => d.models.find((m) => m.id === id));
    save();
    return { ok: true, activeId: d.activeId };
  }

  /**
   * 保存一张立绘：把用户选的文件复制进 userData，条目里只记文件名。
   * @returns {{ok:boolean, file?:string, url?:string, error?:string}}
   */
  function saveArt(id, tier, state, sourcePath) {
    if (!SAFE_ID.test(String(id || ''))) return { ok: false, error: '模型 ID 不合法' };
    if (!R.ART_TIERS.includes(tier) || !R.ART_STATES.includes(state)) {
      return { ok: false, error: '档位或状态不合法' };
    }

    const d = load();
    const model = d.models.find((m) => m.id === id);
    if (!model) return { ok: false, error: '模型不存在' };

    const src = String(sourcePath || '');
    const ext = path.extname(src).toLowerCase();
    if (!ALLOWED_ART_EXT.has(ext)) {
      return { ok: false, error: '只支持 PNG / WebP / JPG' };
    }
    let stat;
    try {
      stat = fs.statSync(src);
    } catch (err) {
      return { ok: false, error: '读取图片失败' };
    }
    if (!stat.isFile()) return { ok: false, error: '不是文件' };
    if (stat.size > 5 * 1024 * 1024) return { ok: false, error: '图片超过 5MB' };

    const fileName = `${tier}-${state}${ext === '.jpeg' ? '.jpg' : ext}`;
    const target = path.join(ensureDir(artDir(id)), fileName);
    try {
      fs.copyFileSync(src, target);
      try {
        fs.chmodSync(target, 0o600);
      } catch (err) {
        /* Windows 忽略 */
      }
    } catch (err) {
      return { ok: false, error: '复制图片失败：' + err.message };
    }

    model.art = model.art || { low: {}, high: {}, max: {} };
    model.art[tier] = model.art[tier] || {};
    const prevTemplate = model.artTemplate;
    const prevFile = model.art[tier][state];
    // 同状态换了扩展名（png → webp）时，别留下旧文件
    for (const old of R.ART_STATES) {
      const prev = model.art[tier][old];
      if (prev && prev !== fileName && old === state) {
        try {
          fs.unlinkSync(path.join(artDir(id), prev));
        } catch (err) {
          /* 忽略 */
        }
      }
    }
    model.art[tier][state] = fileName;
    // 上传了自定义图 = 用户明确要用自定义形象。这里先切模板，
    // 让界面刷新后仍然显示刚传的图。
    model.artTemplate = 'custom';
    // 当前正在用的模型不能因为一次上传就变成不合法状态：桌宠不经过
    // setActive 启动，校验不过也照样会用它。非 active 的草稿条目允许不齐。
    if (model.id === d.activeId) {
      const check = R.validateModel(model);
      if (!check.ok) {
        model.art[tier][state] = prevFile;
        model.artTemplate = prevTemplate;
        model.updatedAt = now();
        save();
        // 同一个状态换图时 target 可能就是旧文件：这时不能删，否则
        // 回滚后的条目会指向一个已经被删掉的图。
        if (prevFile !== fileName) {
          try {
            fs.unlinkSync(target);
          } catch (err) {
            /* 新文件孤儿不影响条目 */
          }
        }
        return {
          ok: false,
          error: check.errors.map((e) => e.message).join('；') + '（当前模型不能缺必填立绘）',
        };
      }
    }
    model.updatedAt = now();
    save();
    return { ok: true, file: fileName, url: artUrl(id, fileName) };
  }

  function clearArt(id, tier, state) {
    if (!SAFE_ID.test(String(id || ''))) return { ok: false, error: '模型 ID 不合法' };
    if (!R.ART_TIERS.includes(tier) || !R.ART_STATES.includes(state)) {
      return { ok: false, error: '档位或状态不合法' };
    }
    const d = load();
    const model = d.models.find((m) => m.id === id);
    if (!model || !model.art || !model.art[tier]) return { ok: true };
    const fileName = model.art[tier][state];
    // 先做一次「删掉之后」的校验：active 模型删必填图会直接坏掉，
    // 但 setActive 只在切换时校验，启动路径不会兜底。
    if (model.id === d.activeId && fileName) {
      const trial = JSON.parse(JSON.stringify(model));
      delete trial.art[tier][state];
      const check = R.validateModel(trial);
      if (!check.ok) {
        return {
          ok: false,
          error: check.errors.map((e) => e.message).join('；') + '（当前模型不能缺必填立绘）',
        };
      }
    }
    if (fileName) {
      try {
        fs.unlinkSync(path.join(artDir(id), fileName));
      } catch (err) {
        /* 文件本来就不在 */
      }
    }
    delete model.art[tier][state];
    model.updatedAt = now();
    save();
    return { ok: true };
  }

  /** 该模型是否已经配过 Key（具体的 Key 由 secret 层判断） */
  function ids() {
    return load().models.map((m) => m.id);
  }

  return {
    file,
    artRoot,
    artDir,
    artFilePath,
    artUrl,
    load,
    save,
    list,
    get,
    getRaw,
    getActive,
    getActiveRaw,
    setActive,
    upsert,
    remove,
    reorder,
    saveArt,
    clearArt,
    ids,
  };
}

module.exports = { createModelStore, SAFE_ID, SAFE_FILE };
