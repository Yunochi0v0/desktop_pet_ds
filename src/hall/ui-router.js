/* =============================================================================
 * 工作台页面路由
 * 所有"弹窗/抽屉"都改成独立页面，只有招式库留在右侧抽屉里。
 * 这个文件必须在 renderer.js 之前加载：renderer 里的 openSettings/openHelp
 * 都会调 window.t76.show()。
 * ========================================================================== */
(() => {
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');

  const pages = new Map();
  document.querySelectorAll('.t76-page').forEach((p) => {
    const name = p.dataset.page;
    if (name) pages.set(name, p);
  });

  const state = {
    page: 'work',
    prev: 'work',
    entered: false,
  };

  const t76 = {
    get page() {
      return state.page;
    },
    get entered() {
      return state.entered;
    },

    show(name, opts = {}) {
      const target = pages.get(name);
      if (!target) return false;
      if (name !== state.page) state.prev = state.page;
      for (const [key, page] of pages) page.hidden = key !== name;
      state.page = name;
      // 默认进工作页就算「来过」；missing 引导只是借用工作页的安装卡，
      // 传 entered:false 保住首次启动的开机动画和掉线回登录页的判断。
      if (name === 'work' && opts.entered !== false) state.entered = true;
      document.body.dataset.page = name;
      document.documentElement.dataset.page = name;
      // DSH 视图是原生层，切页时必须显式收放（见 renderer 的 applyDshVisibility）。
      // 以前没人管，离开工作台页只能等 slot 量成 0×0 被动缩没。
      document.dispatchEvent(new CustomEvent('t76:page', { detail: { page: name } }));
      if (window.t76Curve) requestAnimationFrame(window.t76Curve);
      if (name === 'login') {
        // 登录页第一行是终端里那句 Last login，用当前时间，别写死
        const stamp = document.getElementById('term-login-time');
        if (stamp) {
          const d = new Date();
          stamp.textContent = d.toString().slice(0, 24);
        }
      }
      if (name === 'work') paintDate();
      if (opts.focus) {
        const el = $(opts.focus);
        if (el && el.focus) setTimeout(() => el.focus({ preventScroll: true }), 40);
      }
      return true;
    },

    back() {
      if (state.page === 'work' || state.page === 'login') return;
      t76.show('work');
    },

    /** 退出登录：把「进过工作台」也一起清掉，下次连上重新走一遍开机动画 */
    reset() {
      state.entered = false;
      state.prev = 'login';
      return t76.show('login');
    },

    /** 登录页的终端输出 */
    log(line) {
      const el = $('login-log');
      if (!el) return;
      const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      const prev = el.textContent === '> 等待操作' ? '' : el.textContent;
      const next = (prev ? prev + '\n' : '') + `[${stamp}] ${line}`;
      el.textContent = next.split('\n').slice(-40).join('\n');
      el.scrollTop = el.scrollHeight;
    },

    status(text) {
      const el = $('login-status');
      if (el) el.textContent = text;
    },
  };
  window.t76 = t76;

  /* ---------- 顶栏日期 ---------- */
  function paintDate() {
    const d = new Date();
    const el = $('meta-day');
    if (el) el.textContent = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    // 状态栏「今天」：陪伴统计没到之前先显示日期，别空着
    const todayEl = $('meta-today');
    if (todayEl && (!todayEl.textContent.trim() || todayEl.textContent.trim() === '—')) {
      todayEl.textContent = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
  }
  paintDate();
  setInterval(paintDate, 60 * 1000);

  /* ---------- 会话区折叠 ---------- */
  const grid = $('work-grid');
  const btnCollapse = $('btn-sessions-toggle');
  btnCollapse?.addEventListener('click', () => {
    if (!grid) return;
    const collapsed = grid.classList.toggle('is-collapsed');
    btnCollapse.innerHTML = collapsed ? '&#8250;' : '&#8249;';
    btnCollapse.title = collapsed ? '展开会话区' : '收起会话区';
  });

  /* ---------- 返回与 Esc ---------- */
  document.querySelectorAll('[data-back]').forEach((b) => {
    b.addEventListener('click', () => t76.back());
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const plays = $('plays');
    if (plays && !plays.hidden) return; // renderer 自己收抽屉
    if (state.page !== 'work' && state.page !== 'login') {
      e.stopImmediatePropagation();
      t76.back();
    }
  }, true);

  /* ---------- DSH 内置设置页 ---------- */
  // DSH 把插件配置搬到了侧边栏「插件」页，这四项就是它的内置插件配置。
  // id 直接用作按钮名：注入脚本靠 aria-label="查看 <名字>" 定位原生控件。
  // DSH 官方设置面板的实际分区（插件自带的设置页不在这里列）。
  // id 只用来做顺序和标题，值一律从 profile 的 cordis.patch.yml 读。
  const DSH_OFFICIAL = [
    { id: 'account', title: '账号与余额', en: 'ACCOUNT' },
    { id: 'general', title: '通用设置', en: 'GENERAL' },
    { id: 'models', title: '模型', en: 'MODELS' },
    { id: 'inventory', title: '内置插件', en: 'PLUGINS' },
    { id: 'preset', title: 'Agent 预设', en: 'PRESET' },
    { id: 'session-log', title: '会话日志', en: 'SESSION LOG' },
    { id: 'plugins', title: '插件', en: 'PLUGIN' },
    { id: 'shell', title: '终端', en: 'SHELL' },
    { id: 'agent-loop', title: 'Agent 循环', en: 'LOOP' },
    { id: 'subagent', title: '子智能体', en: 'SUBAGENT' },
    { id: 'web-search', title: '网页搜索', en: 'WEB SEARCH' },
  ];

  function row(title, sub, tag, actionLabel, onAct) {
    const div = document.createElement('div');
    div.className = 't76-row';
    const main = document.createElement('div');
    main.className = 't76-row-main';
    const t = document.createElement('div');
    t.className = 't76-row-title';
    t.textContent = title;
    const s = document.createElement('div');
    s.className = 't76-row-sub';
    s.textContent = sub || '';
    main.append(t, s);
    div.appendChild(main);
    if (tag) {
      const tg = document.createElement('span');
      tg.className = 't76-row-tag';
      tg.textContent = tag.text;
      if (tag.off) tg.dataset.off = '1';
      div.appendChild(tg);
    }
    if (actionLabel) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 't76-btn';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => onAct && onAct(btn));
      div.appendChild(btn);
    }
    return div;
  }

  function dshSec(index, title, en) {
    const wrap = document.createElement('section');
    wrap.className = 't76-dsh-sec';
    const head = document.createElement('div');
    head.className = 't76-sec-head';
    const num = document.createElement('span');
    num.textContent = String(index).padStart(2, '0');
    const name = document.createElement('b');
    name.textContent = title;
    const eyebrow = document.createElement('em');
    eyebrow.textContent = en;
    head.append(num, name, eyebrow);
    wrap.appendChild(head);
    const body = document.createElement('div');
    body.className = 't76-dsh-body';
    wrap.appendChild(body);
    return { wrap, body };
  }

  function dshLine(labelText, valueText) {
    const line = document.createElement('div');
    line.className = 't76-dsh-line';
    const k = document.createElement('span');
    k.className = 't76-dsh-k';
    k.textContent = labelText;
    const v = document.createElement('span');
    v.className = 't76-dsh-v';
    v.textContent = valueText;
    line.append(k, v);
    return line;
  }

  function dshSeg(options, current, onPick) {
    const box = document.createElement('div');
    box.className = 'persona-seg t76-dsh-seg';
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = opt.label;
      if (opt.value === current) b.classList.add('active');
      b.addEventListener('click', async () => {
        if (opt.value === current) return;
        box.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        await onPick(opt.value);
      });
      box.appendChild(b);
    }
    return box;
  }

  async function loadDshSettings() {
    const list = $('dshset-list');
    const note = $('dshset-note');
    if (!list) return;
    list.textContent = '';
    if (!window.hallAPI || !window.hallAPI.dshConfig) {
      list.appendChild(row('还没有接通', '主进程里缺少 dshConfig 接口。', null, null));
      return;
    }
    if (note) note.textContent = '正在读取 profile 配置…';
    let data = null;
    try {
      data = await window.hallAPI.dshConfig();
    } catch {
      data = null;
    }
    if (!data || !data.ok) {
      if (note) note.textContent = '读不到 DSH 配置';
      list.appendChild(row('读取失败', (data && data.message) || '检查 ~/.dsh/profiles/web/cordis.patch.yml。', null,
        '重试', () => loadDshSettings()));
      return;
    }

    if (note) note.textContent = `已连接 DSH web profile${data.bundles.length ? ` · ${data.bundles.length} 个 bundle` : ''}`;

    const saved = async (key, value, label) => {
      const res = await window.hallAPI.dshConfigSet({ key, value });
      if (note) {
        note.textContent = res && res.ok
          ? `${label} 已写入，重启 DSH 后生效`
          : '写入失败：' + ((res && res.message) || '未知原因');
      }
    };

    // 一个数字项：值留在 profile 里，没写就是 DSH 默认
    const numField = (labelText, entry, field, current) => {
      const line = document.createElement('div');
      line.className = 't76-dsh-line';
      const k = document.createElement('span');
      k.className = 't76-dsh-k';
      k.textContent = labelText;
      const input = document.createElement('input');
      input.className = 't76-dsh-input';
      input.type = 'number';
      input.min = '0';
      input.placeholder = '默认';
      if (current != null) input.value = String(current);
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 't76-btn';
      save.textContent = '保存';
      save.addEventListener('click', () => {
        const raw = input.value.trim();
        if (!raw) {
          if (note) note.textContent = `${labelText} 没有填值，继续用 DSH 默认`;
          return;
        }
        saved('field', { entry, field, value: Number(raw) }, labelText);
      });
      line.append(k, input, save);
      return line;
    };

    const textField = (labelText, entry, field, current, placeholder) => {
      const line = document.createElement('div');
      line.className = 't76-dsh-line';
      const k = document.createElement('span');
      k.className = 't76-dsh-k';
      k.textContent = labelText;
      const input = document.createElement('input');
      input.className = 't76-dsh-input';
      input.type = 'text';
      input.placeholder = placeholder || '';
      if (current != null) input.value = String(current);
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 't76-btn';
      save.textContent = '保存';
      save.addEventListener('click', () => {
        const raw = input.value.trim();
        if (!raw) {
          if (note) note.textContent = `${labelText} 没有填值，继续用 DSH 默认`;
          return;
        }
        saved('field', { entry, field, value: raw }, labelText);
      });
      line.append(k, input, save);
      return line;
    };

    const adv = data.advanced || {};

    for (const [i, sec] of DSH_OFFICIAL.entries()) {
      const node = dshSec(i + 1, sec.title, sec.en);
      const body = node.body;

      if (sec.id === 'account') {
        body.appendChild(dshLine('登录状态', data.loggedIn ? '已登录 DeepSeek 账号' : '未登录'));
        body.appendChild(dshLine('余额', '在 DSH 界面里查看'));
        body.appendChild(dshLine('当前模型', `${data.provider || '—'} / ${data.model || '—'}`));
      } else if (sec.id === 'general') {
        body.appendChild(dshLine('对话视图', data.transcriptView));
        body.appendChild(dshLine('性能用量', data.performanceUsage));
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '这两项由 ui-chat 插件控制，改的是同一份 profile。';
        body.appendChild(hint);
      } else if (sec.id === 'models') {
        const provLine = document.createElement('div');
        provLine.className = 't76-dsh-line';
        const pk = document.createElement('span');
        pk.className = 't76-dsh-k';
        pk.textContent = '默认 provider';
        const sel = document.createElement('select');
        sel.className = 't76-dsh-input';
        const providers = Array.from(new Set([...(data.providers || []), data.provider].filter(Boolean)));
        for (const p of providers) {
          const o = document.createElement('option');
          o.value = p;
          o.textContent = p;
          if (p === data.provider) o.selected = true;
          sel.appendChild(o);
        }
        provLine.append(pk, sel);
        body.appendChild(provLine);

        const modelLine = document.createElement('div');
        modelLine.className = 't76-dsh-line';
        const mk = document.createElement('span');
        mk.className = 't76-dsh-k';
        mk.textContent = '默认模型';
        const input = document.createElement('input');
        input.className = 't76-dsh-input';
        input.type = 'text';
        input.value = data.model || '';
        input.placeholder = 'deepseek-flash';
        modelLine.append(mk, input);
        body.appendChild(modelLine);

        const actions = document.createElement('div');
        actions.className = 't76-dsh-actions';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 't76-btn t76-btn--go';
        save.textContent = '保存';
        save.addEventListener('click', () => {
          saved('model', { provider: sel.value, model: input.value.trim() }, '默认模型');
        });
        actions.appendChild(save);
        body.appendChild(actions);
      } else if (sec.id === 'inventory') {
        const chips = document.createElement('div');
        chips.className = 't76-dsh-chips';
        for (const name of data.bundles) {
          const c = document.createElement('span');
          c.className = 't76-dsh-chip';
          c.textContent = name;
          chips.appendChild(c);
        }
        body.appendChild(chips);
      } else if (sec.id === 'preset') {
        const line = document.createElement('div');
        line.className = 't76-dsh-line';
        const k = document.createElement('span');
        k.className = 't76-dsh-k';
        k.textContent = '默认预设';
        const sel = document.createElement('select');
        sel.className = 't76-dsh-input';
        for (const p of data.presets.length ? data.presets : [data.preset]) {
          const o = document.createElement('option');
          o.value = p;
          o.textContent = p;
          if (p === data.preset) o.selected = true;
          sel.appendChild(o);
        }
        line.append(k, sel);
        body.appendChild(line);

        const actions = document.createElement('div');
        actions.className = 't76-dsh-actions';
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 't76-btn t76-btn--go';
        save.textContent = '保存';
        save.addEventListener('click', () => saved('preset', sel.value, '默认预设'));
        actions.appendChild(save);
        body.appendChild(actions);
      } else if (sec.id === 'session-log') {
        const line = document.createElement('div');
        line.className = 't76-dsh-line';
        const k = document.createElement('span');
        k.className = 't76-dsh-k';
        k.textContent = '上传会话日志';
        line.appendChild(k);
        line.appendChild(dshSeg(
          [{ label: '关闭', value: 'off' }, { label: '开启', value: 'on' }],
          adv.sessionLog && adv.sessionLog.enabled ? 'on' : 'off',
          (v) => saved('field', { entry: 'session-log-deepseek', field: 'enabled', value: v === 'on' }, '会话日志上传')
        ));
        body.appendChild(line);
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '仅官方模型接口生效；关闭后不会把会话日志上传。';
        body.appendChild(hint);
      } else if (sec.id === 'plugins') {
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '插件的安装/卸载在「插件」页；这里管理的是 DSH 自带的插件配置。';
        body.appendChild(hint);
        const actions = document.createElement('div');
        actions.className = 't76-dsh-actions';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 't76-btn';
        btn.textContent = '在 DSH 中打开';
        btn.addEventListener('click', () => {
          if (window.hallAPI && window.hallAPI.openNative) window.hallAPI.openNative();
        });
        actions.appendChild(btn);
        body.appendChild(actions);
      } else if (sec.id === 'shell') {
        body.appendChild(numField('命令超时（毫秒）', 'bash-sandbox', 'timeoutMs', adv.shell && adv.shell.timeoutMs));
        body.appendChild(numField('单流输出上限（字节）', 'bash-sandbox', 'maxOutputBytes', adv.shell && adv.shell.maxOutputBytes));
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '留空 = 继续用 DSH 默认值。超时后命令会被终止，超量输出会转存到临时文件。';
        body.appendChild(hint);
      } else if (sec.id === 'agent-loop') {
        body.appendChild(numField('并行工具调用上限', 'agent-loop', 'maxParallel', adv.loop && adv.loop.maxParallel));
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '单步内同时运行的安全工具调用上限。留空 = 用默认。';
        body.appendChild(hint);
      } else if (sec.id === 'subagent') {
        body.appendChild(numField('最大深度', 'subagent', 'maxDepth', adv.subagent && adv.subagent.maxDepth));
        body.appendChild(numField('同时活跃上限', 'subagent', 'maxActiveSubagents', adv.subagent && adv.subagent.maxActiveSubagents));
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = '子智能体可以再派子智能体；深度 0 表示不允许继续下派。';
        body.appendChild(hint);
      } else if (sec.id === 'web-search') {
        body.appendChild(textField('搜索 provider', 'web', 'searchProvider', adv.web && adv.web.searchProvider, 'auto / deepseek / legacy / none'));
        body.appendChild(textField('抓取 provider', 'web', 'fetchProvider', adv.web && adv.web.fetchProvider, 'auto / deepseek / none'));
        const hint = document.createElement('p');
        hint.className = 't76-dsh-hint';
        hint.textContent = 'API Key 这类密钥不在这里改，仍然只在 DSH 里维护。';
        body.appendChild(hint);
      }

      list.appendChild(node.wrap);
    }

    const foot = document.createElement('div');
    foot.className = 't76-dsh-actions';
    const restore = document.createElement('button');
    restore.type = 'button';
    restore.className = 't76-btn';
    restore.textContent = '还原上一次写入';
    restore.addEventListener('click', async () => {
      const res = await window.hallAPI.dshConfigRestore();
      if (note) note.textContent = (res && res.message) || '还原失败';
      if (res && res.ok) loadDshSettings();
    });
    foot.appendChild(restore);
    list.appendChild(foot);
  }

  $('btn-dsh-settings')?.addEventListener('click', () => {
    t76.show('dsh-settings');
    loadDshSettings();
  });
  $('btn-open-dsh-settings')?.addEventListener('click', () => {
    t76.show('dsh-settings');
    loadDshSettings();
  });
  $('dshset-refresh')?.addEventListener('click', () => loadDshSettings());
  $('dshset-native')?.addEventListener('click', () => {
    if (window.hallAPI && window.hallAPI.openNative) window.hallAPI.openNative();
  });

  /* ---------- DSH 插件页 ---------- */
  async function loadPlugins() {
    const list = $('plugin-list');
    const note = $('plugins-note');
    if (!list) return;
    list.textContent = '';
    if (!window.hallAPI || !window.hallAPI.listPlugins) {
      list.appendChild(row('还没有接通', '主进程里缺少 listPlugins 接口。', null, null));
      return;
    }
    if (note) note.textContent = 'profile: web · 读取中…';
    let data = null;
    try {
      data = await window.hallAPI.listPlugins();
    } catch {
      data = null;
    }
    if (!data || !data.ok) {
      list.appendChild(row('读取失败', (data && data.message) || '读不到 package.json。', null,
        '重试', () => loadPlugins()));
      return;
    }
    const items = data.items || [];
    const enabled = new Set(data.bundles || []);
    if (note) note.textContent = `profile: web · ${items.length} 个依赖 · ${enabled.size} 个启用`;
    if (!items.length) {
      list.appendChild(row('没有已安装的插件', '用上面的输入框装一个。', null, null));
      return;
    }
    for (const it of items) {
      const on = enabled.has(it.name) || enabled.has(it.name.replace(/^@[^/]+\//, ''));
      list.appendChild(row(
        it.name,
        it.version ? `v${it.version}` : '',
        { text: on ? '启用' : '未启用', off: !on },
        data.busy ? '处理中' : '卸载',
        async (btn) => {
          if (data.busy) return;
          if (!window.confirm(`卸载 ${it.name}？\n改完需要重启 DSH 生效。`)) return;
          btn.disabled = true;
          btn.textContent = '卸载中…';
          const res = await window.hallAPI.removePlugin(it.name).catch(() => null);
          if (note) note.textContent = (res && res.message) || '卸载完成';
          loadPlugins();
        }
      ));
    }
  }

  // ---------------------------------------------------------------- 团队职责
  const TEAM_DUTIES = [
    { id: 'lead', label: 'LEAD', hint: '拆任务、汇总' },
    { id: 'coder', label: 'CODER', hint: '写代码' },
    { id: 'tester', label: 'TESTER', hint: '跑测试' },
  ];

  const PROVIDER_LABEL = {
    'deepseek-official': 'DeepSeek',
    'deepseek-account': 'DeepSeek 账号',
    'moonshotai-cn': 'Kimi',
    glm: '智谱 GLM',
  };

  // 职责行第一格只写「大模型品牌」，不写具体型号；型号留给右边下拉。
  const MODEL_BRAND = {
    'deepseek-official': 'DeepSeek',
    'deepseek-account': 'DeepSeek',
    'moonshotai-cn': 'Kimi',
    moonshot: 'Kimi',
    glm: 'GLM',
    zhipu: 'GLM',
  };

  function modelBrand(provider) {
    if (!provider) return '未选择';
    return MODEL_BRAND[provider] || provider;
  }

  let team = null;
  let teamRoutes = [];

  function teamSelect(cls, label) {
    const sel = document.createElement('select');
    sel.className = cls;
    sel.setAttribute('aria-label', label);
    return sel;
  }

  // 自定义下拉：原生 select 在 macOS 上弹系统白菜单，和终端风格差太远。
  // 这里用按钮 + 固定定位面板，样式跟对话区的模型菜单同一套。
  let openRouteMenu = null;

  function closeRouteMenu() {
    if (!openRouteMenu) return;
    const { btn, menu } = openRouteMenu;
    openRouteMenu = null;
    menu.hidden = true;
    if (menu.parentNode) menu.parentNode.removeChild(menu);
    btn.setAttribute('aria-expanded', 'false');
  }

  function placeRouteMenu(btn, menu) {
    const r = btn.getBoundingClientRect();
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    let left = Math.max(8, Math.min(r.left, window.innerWidth - w - 12));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  }

  function toggleRouteMenu(btn, menu) {
    if (openRouteMenu && openRouteMenu.menu === menu) {
      closeRouteMenu();
      return;
    }
    closeRouteMenu();
    document.body.appendChild(menu);
    menu.hidden = false;
    placeRouteMenu(btn, menu);
    btn.setAttribute('aria-expanded', 'true');
    openRouteMenu = { btn, menu };
  }

  document.addEventListener('click', (event) => {
    if (!openRouteMenu) return;
    if (openRouteMenu.menu.contains(event.target) || openRouteMenu.btn.contains(event.target)) return;
    closeRouteMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeRouteMenu();
  });
  window.addEventListener('resize', () => {
    if (openRouteMenu) placeRouteMenu(openRouteMenu.btn, openRouteMenu.menu);
  });

  function teamRoutePicker(dutyId) {
    const binding = team.bindings[dutyId];
    const wrap = document.createElement('div');
    wrap.className = 'wb-team-route';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wb-team-route-btn';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', dutyId + ' 的模型');

    const value = document.createElement('span');
    value.className = 'wb-team-route-v';
    const caret = document.createElement('i');
    caret.className = 'wb-team-route-caret';
    btn.append(value, caret);

    const menu = document.createElement('div');
    menu.className = 'wb-team-route-menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;

    const groups = new Map();
    for (const r of teamRoutes) {
      if (!groups.has(r.provider)) groups.set(r.provider, []);
      groups.get(r.provider).push(r);
    }

    // deepseek-flash 在两个 provider 下都有：重名的要带后缀，否则分不清
    const modelCount = {};
    for (const r of teamRoutes) modelCount[r.model] = (modelCount[r.model] || 0) + 1;
    const fullName = (r) => (modelCount[r.model] > 1
      ? r.model + ' \u00b7 ' + (PROVIDER_LABEL[r.provider] || r.provider)
      : r.model);

    if (!teamRoutes.length) {
      const empty = document.createElement('div');
      empty.className = 'wb-team-route-empty';
      empty.textContent = '没有可用路由';
      menu.appendChild(empty);
      value.textContent = '没有可用路由';
      value.classList.add('is-empty');
      btn.disabled = true;
    }

    for (const [provider, list] of groups) {
      const head = document.createElement('div');
      head.className = 'wb-team-route-group';
      head.textContent = PROVIDER_LABEL[provider] || provider;
      menu.appendChild(head);

      for (const r of list) {
        const on = r.provider === binding.provider && r.model === binding.model;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'wb-team-route-item' + (on ? ' is-on' : '');
        item.setAttribute('role', 'menuitemradio');
        item.setAttribute('aria-checked', on ? 'true' : 'false');

        const tick = document.createElement('span');
        tick.className = 'wb-team-route-tick';
        tick.textContent = on ? '\u2713' : '';
        const name = document.createElement('span');
        name.className = 'wb-team-route-name';
        name.textContent = fullName(r);
        item.append(tick, name);

        item.addEventListener('click', (event) => {
          event.stopPropagation();
          binding.provider = r.provider;
          binding.model = r.model;
          closeRouteMenu();
          saveTeam();
        });
        menu.appendChild(item);
      }
    }

    if (binding.model) value.textContent = fullName({ provider: binding.provider, model: binding.model });
    else if (teamRoutes.length) value.textContent = '选择模型';

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (btn.disabled) return;
      toggleRouteMenu(btn, menu);
    });

    wrap.appendChild(btn);
    return wrap;
  }

  function renderTeamMatrix() {
    const box = $('team-matrix');
    if (!box || !team) return;
    box.textContent = '';

    for (const duty of TEAM_DUTIES) {
      const b = team.bindings[duty.id];
      const row = document.createElement('div');
      row.className = 'wb-team-row';

      const key = document.createElement('div');
      key.className = 'wb-team-key';
      const lab = document.createElement('b');
      lab.textContent = duty.label;
      const hint = document.createElement('small');
      hint.textContent = duty.hint;
      key.append(lab, hint);

      // 这一格显示「这个职责现在用哪个模型」，不再是预设角色名：
      // 模型是用户在 DSH 里真正部署的那一个，角色只作为内部人格，不再占界面。
      const modelTag = document.createElement('div');
      modelTag.className = 'wb-team-deployed';
      const variant = window.PetModelVariant
        ? window.PetModelVariant.variantOf(b.provider, b.model)
        : 'other';
      modelTag.textContent = modelBrand(b.provider);
      modelTag.dataset.unknown = variant === 'other' ? '1' : '0';
      modelTag.title = [b.provider, b.model].filter(Boolean).join(' / ') || '未选择模型';

      row.append(key, modelTag, teamRoutePicker(duty.id));
      box.appendChild(row);
    }
  }

  function renderTeamCheck(res) {
    const box = $('team-check');
    if (!box) return;
    box.textContent = '';
    const items = (res && res.items) || [];
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'wb-check-empty';
      p.textContent = (res && res.message) || '没有检查结果。';
      box.appendChild(p);
      return;
    }
    for (const it of items) {
      const row = document.createElement('div');
      row.className = 'wb-check-item';
      row.dataset.ok = it.ok ? '1' : '0';
      const mark = document.createElement('i');
      mark.textContent = it.ok ? '[√]' : '[!]';
      const lab = document.createElement('b');
      lab.textContent = it.label;
      const det = document.createElement('small');
      det.textContent = it.detail;
      row.append(mark, lab, det);
      box.appendChild(row);
    }
  }

  function paintTeamMode() {
    const solo = $('team-mode-solo');
    const teamBtn = $('team-mode-team');
    if (!team || !solo || !teamBtn) return;
    const isTeam = team.mode === 'team';
    solo.dataset.on = isTeam ? '0' : '1';
    teamBtn.dataset.on = isTeam ? '1' : '0';
    solo.setAttribute('aria-pressed', isTeam ? 'false' : 'true');
    teamBtn.setAttribute('aria-pressed', isTeam ? 'true' : 'false');

    // 单人模式下不该出现「三个职责」——那套东西只在团队模式成立。
    // 但模式切换本身要一直在，否则切进单人就没路回来了。
    const matrix = $('team-matrix');
    const soloNote = $('team-solo');
    const runTarget = $('team-run-target');
    const runFoot = $('team-run-foot');
    if (matrix) matrix.hidden = !isTeam;
    if (soloNote) soloNote.hidden = isTeam;
    if (runTarget) runTarget.hidden = !isTeam;
    if (runFoot) runFoot.hidden = !isTeam;

    paintModeBadge();
    paintRunTarget();
    if (teamRun) paintRunLine(teamRun);
  }

  // 对话顶栏那个小标签：一眼看得出这条消息会怎么走
  function paintModeBadge() {
    const el = $('wb-mode-badge');
    if (!el) return;
    const isTeam = Boolean(team && team.mode === 'team');
    document.body.dataset.wbMode = isTeam ? 'team' : 'solo';
    window.__wbTeamBindings = team && team.bindings ? team.bindings : null;
    window.dispatchEvent(new CustomEvent('wb:mode', { detail: { mode: isTeam ? 'team' : 'solo' } }));
    el.dataset.mode = isTeam ? 'team' : 'solo';
    el.textContent = isTeam ? '团队' : '单人';
    el.title = isTeam
      ? '团队模式：发出去的任务会先到 Lead，由它拆解、派 Coder 和 Tester；点一下去 TEAM 页切换'
      : '单人模式：消息直接发给你选的那个模型；点一下去 TEAM 页切换';
  }

  async function runTeamCheck() {
    if (!team || !window.hallAPI || !window.hallAPI.teamCheck) return;
    const res = await window.hallAPI.teamCheck({
      bindings: team,
      workspace: window.__wbCwd || '',
      sessionId: (window.__wbActive && window.__wbActive.id) || '',
    }).catch(() => null);

    if (res && Array.isArray(res.routes)) teamRoutes = res.routes;
    renderTeamMatrix();
    renderTeamCheck(res);
    paintTeamMode();

    const note = $('team-note');
    if (note) {
      if (!res) note.textContent = '读不到预检结果';
      else if (!res.items || !res.items.length) note.textContent = res.message || '没有检查结果';
      else {
        const bad = res.items.filter((x) => !x.ok).length;
        const mode = team.mode === 'team' ? '团队模式' : '单人模式';
        note.textContent = `${mode} · ${bad ? `${bad} 项没过` : '全部通过'} · profile ${res.profile || '—'}`;
      }
    }
  }

  async function saveTeam() {
    if (!team || !window.hallAPI || !window.hallAPI.teamSet) return;
    const res = await window.hallAPI.teamSet(team).catch(() => null);
    if (res && res.ok && res.bindings) team = res.bindings;
    renderTeamMatrix();
    await runTeamCheck();
    paintTeamMode();
  }

  // ---------------------------------------------------------------------------
  // 团队任务执行
  //
  // 真正干活的是 DSH 里的 Lead：它拿到任务单后自己拆、自己派 Coder/Tester。
  // 这一块只负责：填任务、按下开始、看状态、能取消。
  // ---------------------------------------------------------------------------
  const RUN_TEXT = {
    queued: '排队中',
    running: '跑着',
    waiting: '收尾',
    done: '完成',
    failed: '没跑成',
    cancelled: '已取消',
  };

  let teamRun = null;

  function paintTeamRun(run) {
    teamRun = run || null;
    const stateEl = $('team-run-state');
    const stopBtn = $('team-run-stop');
    const logEl = $('team-run-log');
    const targetEl = $('team-run-target');
    if (!stateEl || !stopBtn) return;

    const status = (run && run.status) || '';
    const live = Boolean(status) && !['done', 'failed', 'cancelled'].includes(status);
    const label = (RUN_TEXT[status] || status) || '';
    const msg = run && run.message && run.message !== label ? ` · ${run.message}` : '';
    // 任务从主对话发，结果也在主对话看。这一页只留「正在跑」和「没跑成」，
    // 完成/取消那种旧账不再挂在这儿。
    const showState = live || status === 'failed';
    stateEl.dataset.status = showState ? status : '';
    stateEl.textContent = showState
      ? `${label}${run.attempts > 1 ? ` · 第 ${run.attempts} 次` : ''}${msg}`
      : '';

    stopBtn.hidden = !live;

    if (targetEl && run && run.label) targetEl.textContent = `将发到：${run.label}`;

    if (logEl) {
      const text = run && run.summary ? run.summary : '';
      logEl.hidden = !text;
      logEl.textContent = text;
    }
    paintRunLine(run);
  }

  // 团队任务的进度也要在主对话里看得见 —— 不然发完就不知道东西跑哪去了
  function paintRunLine(run) {
    const box = $('wb-runline');
    const val = $('wb-runline-v');
    const stopBtn = $('wb-runline-stop');
    if (!box || !val) return;
    const status = (run && run.status) || '';
    if (!status) {
      box.hidden = true;
      return;
    }
    const live = !['done', 'failed', 'cancelled'].includes(status);
    const solo = !team || team.mode !== 'team';
    box.hidden = false;
    box.dataset.status = status;
    // 切成单人以后，上一轮团队任务的结果还挂着，得说明它是旧账，别让人以为刚发的这条进了团队
    const prefix = solo && !live ? '上一轮团队任务 · ' : '';
    const label = RUN_TEXT[status] || status;
    // 「已取消 · 已取消」这种重复是取消了两次文案叠在一起，只留一份
    const extra = run.message && !solo && run.message !== label ? ` · ${run.message}` : '';
    val.textContent = `${prefix}${label}${extra}`;
    if (stopBtn) stopBtn.hidden = !live;
  }

  function paintRunTarget() {
    const el = $('team-run-target');
    if (!el) return;
    const active = window.__wbActive;
    const who = team && team.mode === 'team' ? 'Lead 会话' : '当前会话';
    el.textContent = active && active.title
      ? `将发到：${active.title}（${who}）`
      : `将发到：${who}`;
    if (team && team.mode !== 'team') {
      const sw = $('team-switch');
      if (sw) sw.textContent = '';
    }
  }

  // 团队模式是 DSH 的会话级开关，工作台这边只能读和代按，不能自己造一个。
  // 读一次要把模型菜单开一下（约 250ms），所以只在进页面和切模式后刷。
  async function refreshTeamSwitch() {
    const el = $('team-switch');
    if (!el) return;
    if (!team || team.mode !== 'team') {
      el.textContent = '';
      return;
    }
    if (!window.hallAPI || !window.hallAPI.mapCmd) {
      el.textContent = '';
      return;
    }
    el.textContent = '团队协作 · 读取中';
    const res = await window.hallAPI.mapCmd('teamState').catch(() => null);
    if (!res || !res.known) {
      el.textContent = '团队协作 · 读不到';
      return;
    }
    el.textContent = res.on ? '团队协作 · 已开' : '团队协作 · 未开（任务开始时会自动开）';
  }

  // 主对话是唯一入口：单人模式直接发，团队模式先包成任务单交给 Lead。
  // renderer.js 的 send() 会先问这里，返回 true 表示「这条我接了，别再发原话」。
  async function takeSend(text) {
    if (!team || team.mode !== 'team') return false;
    if (!window.hallAPI || !window.hallAPI.teamRun) return false;
    const task = String(text || '').trim();
    if (!task) return false;
    paintTeamRun({ status: 'queued', label: '', message: '已发出' });
    const res = await window.hallAPI.teamRun({
      task,
      mode: team.mode,
      bindings: team,
      workspace: window.__wbCwd || '',
    }).catch(() => null);
    if (!res || !res.ok) {
      const why = (res && res.message) || '没跑起来';
      paintTeamRun({ status: 'failed', message: why });
      if (window.__wbRestoreDraft) window.__wbRestoreDraft(task);
      return true;
    }
    if (res.run) paintTeamRun(res.run);
    return true;
  }
  window.__wbTakeSend = takeSend;

  // 老会话永远拿不到子智能体授权（DSH 只在会话第一次被 agent 打开时写一次），
  // 所以「救老会话」这件事做不到 —— 能做的只有一键换到新会话，顺手把开关打开。
  async function newTeamSession() {
    const map = window.hallAPI && window.hallAPI.mapCmd;
    const note = $('team-note');
    if (!map) return;
    const before = (window.__wbActive && window.__wbActive.id) || '';
    if (note) note.textContent = '正在新建会话…';
    const ws = window.__wbWs || '';
    const made = await map('newSession', ws ? { ws } : {}).catch(() => null);
    if (!made || !made.ok) {
      if (note) note.textContent = '新建会话失败，DSH 侧没接住';
      return;
    }
    // DSH 换会话是异步的，跟着列表走一遍比定时更稳
    let fresh = '';
    for (let i = 0; i < 16; i += 1) {
      await new Promise((r) => setTimeout(r, 400));
      const cur = window.__wbActive && window.__wbActive.id;
      if (cur && cur !== before) {
        fresh = cur;
        break;
      }
    }
    if (!fresh) {
      if (note) note.textContent = '新会话建好了，但工作台还没跟上——点一下 SYNC';
      return;
    }
    const toggled = await map('teamToggle', 'on').catch(() => null);
    // 按钮叫「并开团队」，那就把工作台这边也切过去，否则建完还是单人，名不副实
    if (team && team.mode !== 'team') {
      team.mode = 'team';
      await saveTeam();
    }
    await runTeamCheck();
    await refreshTeamSwitch();
    paintRunTarget();
    if (note) {
      note.textContent = toggled && toggled.ok
        ? '新会话已就绪，团队协作已打开'
        : '新会话已就绪，但 DSH 那边的团队开关没打开——点「重新检查」看看';
    }
  }

  async function cancelTeamRun() {
    if (!window.hallAPI || !window.hallAPI.teamCancel) return;
    await window.hallAPI.teamCancel().catch(() => null);
    await restoreTeamRun();
  }

  async function restoreTeamRun() {
    if (!window.hallAPI || !window.hallAPI.teamRunState) return;
    const res = await window.hallAPI.teamRunState().catch(() => null);
    if (res && res.run) paintTeamRun(res.run);
    else paintTeamRun(null);
  }

  async function loadTeam() {
    if (!window.hallAPI || !window.hallAPI.teamGet) return;
    const data = await window.hallAPI.teamGet().catch(() => null);
    if (!data || !data.ok) return;
    team = data.bindings;
    await runTeamCheck();
  }

  // 徽标要在主对话页一进来就对，所以启动时先把绑定读一次，不等用户点 TEAM。
  // 启动瞬间主进程可能还没注册好 teamGet，失败就退避重试，别把「单人」当成事实画出去。
  async function loadBindingsOnly(attempt = 0) {
    if (!window.hallAPI || !window.hallAPI.teamGet) {
      if (attempt < 8) setTimeout(() => loadBindingsOnly(attempt + 1), 250);
      return;
    }
    const data = await window.hallAPI.teamGet().catch(() => null);
    if (!data || !data.ok) {
      if (attempt < 8) setTimeout(() => loadBindingsOnly(attempt + 1), 400);
      return;
    }
    team = data.bindings;
    paintTeamMode();
    restoreTeamRun();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => loadBindingsOnly(), { once: true });
  } else {
    setTimeout(() => loadBindingsOnly(), 0);
  }

  $('wb-mode-badge')?.addEventListener('click', () => {
    t76.show('team');
    loadTeam().then(() => refreshTeamSwitch());
    paintRunTarget();
    restoreTeamRun();
  });

  $('wb-runline-stop')?.addEventListener('click', () => cancelTeamRun());

  // 右栏「更多工具」：低频入口收进二级，点外面 / Esc / 选中任一项都会收起。
  const moreBtn = $('btn-more');
  const morePanel = $('rail-more');
  const setRailMore = (open) => {
    if (!moreBtn || !morePanel) return;
    morePanel.hidden = !open;
    moreBtn.classList.toggle('is-open', open);
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  moreBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    setRailMore(morePanel.hidden);
  });
  morePanel?.addEventListener('click', () => setRailMore(false));
  document.addEventListener('click', (event) => {
    if (!morePanel || morePanel.hidden) return;
    if (morePanel.contains(event.target) || moreBtn.contains(event.target)) return;
    setRailMore(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && morePanel && !morePanel.hidden) setRailMore(false);
  });

  const biliBtn = $('btn-bili');
  const biliDot = $('bili-dot');
  biliBtn?.addEventListener('click', () => {
    if (biliBtn.classList.contains('is-disabled')) return;
    window.hallAPI.openBiliPanel();
  });
  if (biliBtn) {
    const paintBili = (state) => {
      const s = state && typeof state === 'object' ? state : {};
      const now = Date.now();
      const disabled = Boolean(s.disabled) && (!s.disabledUntil || s.disabledUntil > now);
      biliBtn.classList.toggle('is-disabled', disabled);
      biliBtn.title = disabled ? 'B 站暂不可用' : (s.mode === 'team' ? '团队模式 · B 站只读' : 'B 站只读资料');
      if (biliDot) biliDot.hidden = disabled || !(Number(s.activeUntil) > now);
    };
    const pollBili = async () => {
      try {
        const res = await window.hallAPI.getBiliBridgeState();
        paintBili(res && res.state);
      } catch (err) {
        paintBili(null);
      }
    };
    pollBili();
    setInterval(pollBili, 1000);
  }
  $('btn-team')?.addEventListener('click', () => {
    t76.show('team');
    loadTeam().then(() => refreshTeamSwitch());
    paintRunTarget();
    restoreTeamRun();
  });
  $('team-mode-solo')?.addEventListener('click', () => {
    if (!team) return;
    team.mode = 'solo';
    saveTeam();
  });
  $('team-mode-team')?.addEventListener('click', () => {
    if (!team) return;
    team.mode = 'team';
    saveTeam().then(() => refreshTeamSwitch());
  });
  $('team-recheck')?.addEventListener('click', () => {
    runTeamCheck();
  });
  $('team-new-session')?.addEventListener('click', () => {
    newTeamSession();
  });
  $('team-run-stop')?.addEventListener('click', () => cancelTeamRun());
  if (window.hallAPI && window.hallAPI.onTeamRun) {
    window.hallAPI.onTeamRun((run) => paintTeamRun(run));
  }

  $('btn-plugins')?.addEventListener('click', () => {
    t76.show('plugins');
    loadPlugins();
  });
  $('plugins-refresh')?.addEventListener('click', () => loadPlugins());
  // 插件市场只在 DSH 自己的界面里有。以前这里是「切回工作台 + 点一下隐藏视图」，
  // 那个 DSH 视图是 0×0 挂在后台的，点了等于什么也没发生（用户说的「假按钮」）。
  // 现在直接开一个独立的 DSH 窗口，并替他把插件面板和「插件市场」标签点开。
  $('plugins-market')?.addEventListener('click', () => {
    const msg = $('plugin-msg');
    const btn = $('plugins-market');
    if (!window.hallAPI || !window.hallAPI.openNative) {
      if (msg) msg.textContent = '没有 openNative 接口。';
      return;
    }
    if (btn) btn.disabled = true;
    Promise.resolve(window.hallAPI.openNative('plugins')).then((res) => {
      if (btn) btn.disabled = false;
      if (msg) {
        msg.textContent = res && res.ok === false
          ? (res.message || '打不开 DSH 窗口')
          : '已在 DSH 窗口中打开插件市场。';
      }
    }).catch(() => {
      if (btn) btn.disabled = false;
      if (msg) msg.textContent = '打不开 DSH 窗口。';
    });
  });
  $('plugin-add')?.addEventListener('click', async () => {
    const input = $('plugin-name');
    const msg = $('plugin-msg');
    const btn = $('plugin-add');
    const name = (input && input.value || '').trim();
    if (!name) {
      if (msg) msg.textContent = '先填包名。';
      return;
    }
    if (!window.hallAPI || !window.hallAPI.installPlugin) return;
    btn.disabled = true;
    btn.textContent = '安装中…';
    if (msg) msg.textContent = '正在通过 pnpm 安装，第一次可能要一会儿…';
    const res = await window.hallAPI.installPlugin(name).catch(() => null);
    btn.disabled = false;
    btn.textContent = '安装';
    if (msg) msg.textContent = (res && res.message) || '安装结束';
    if (res && res.ok) {
      input.value = '';
      loadPlugins();
    }
  });

  /* ---------- 登录页状态灯 ---------- */
  const origLog = t76.log;
  window.t76PaintLogin = (text, tone) => {
    const el = $('login-status');
    if (el) el.textContent = text;
    const box = $('login-log');
    if (box && tone) box.dataset.tone = tone;
  };
  void origLog;
})();

/* ---------------------------------------------------------------------------
   终端机曲面：生成桶形位移图塞给 feImage。
   通道值 = 0.5 + 位移(px) / filter 的 scale，所以圆心的 0 位移是 128。
   位移量按半径平方增长，最大约 8px，中心文字不受影响。
   --------------------------------------------------------------------------- */
function buildCurveMap() {
  const node = document.getElementById('t76-curve-map');
  if (!node) return;
  const N = 128;
  const SCALE = 24;
  const K = 32;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(N, N);
  const d = image.data;
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const nx = x / (N - 1) - 0.5;
      const ny = y / (N - 1) - 0.5;
      const r2 = nx * nx + ny * ny;
      const dx = -nx * r2 * K;
      const dy = -ny * r2 * K;
      const i = (y * N + x) * 4;
      d[i] = Math.max(0, Math.min(255, 127.5 + (dx / SCALE) * 127.5));
      d[i + 1] = Math.max(0, Math.min(255, 127.5 + (dy / SCALE) * 127.5));
      d[i + 2] = 128;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL('image/png');
  node.setAttribute('href', url);
  node.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', buildCurveMap, { once: true });
} else {
  buildCurveMap();
}

/* ---------------------------------------------------------------------------
   文字曲率：屏幕是球面，边缘的字应该沿弧线微微内扣 —— 靠 transform 实现，
   不再用渐隐 alpha（那会让最边上的字发虚）。
   - 只处理长度固定、不会每秒刷新的标签：TODAY / WORKBENCH / 页标题
   - 角度按字符中心到屏幕中心的归一化距离算：中间 0°，最边上约 6°
   --------------------------------------------------------------------------- */
const T76_CURVE_SEL =
  '.t76-tag, .t76-top-r > span, .t76-doc-head h2, .t76-doc-head .t76-doc-sub';
const T76_CURVE_MAX_DEG = 4.5;
const T76_CURVE_SINK_PX = 1.6;
const T76_CURVE_SQUEEZE = 0.94;

function t76WrapChars(el) {
  if (!el || el.dataset.t76Curved === '1') return;
  if (el.querySelector('*')) return;
  const text = el.textContent || '';
  if (!text.trim() || Array.from(text).length > 48) return;
  el.textContent = '';
  for (const ch of Array.from(text)) {
    const span = document.createElement('span');
    span.className = 't76-ch';
    span.textContent = ch === ' ' ? '\u00a0' : ch;
    el.appendChild(span);
  }
  el.dataset.t76Curved = '1';
}

function t76PaintChars(el) {
  const chars = el.querySelectorAll('.t76-ch');
  if (!chars.length) return;
  const vw = document.documentElement.clientWidth || window.innerWidth || 1360;
  const mid = vw / 2;
  /* 先清掉上一次的变换，否则量到的是已经变形过的矩形 */
  chars.forEach((c) => { c.style.transform = ''; });
  const centers = [];
  chars.forEach((c) => {
    const r = c.getBoundingClientRect();
    if (!r.width) return;
    centers.push([c, r.left + r.width / 2]);
  });
  for (const [c, cx] of centers) {
    const norm = Math.max(-1, Math.min(1, (cx - mid) / mid));
    const k = Math.sign(norm) * Math.pow(Math.abs(norm), 2.4);
    const deg = (k * T76_CURVE_MAX_DEG).toFixed(2);
    const sink = (Math.abs(k) * T76_CURVE_SINK_PX).toFixed(2);
    const sx = (1 - Math.abs(k) * (1 - T76_CURVE_SQUEEZE)).toFixed(3);
    c.style.transform =
      'perspective(900px) rotateY(' + deg + 'deg) ' +
      'translateY(' + sink + 'px) scaleX(' + sx + ')';
  }
}

function t76CurveTexts() {
  if (document.body.dataset.page === 'login') return;
  document.querySelectorAll(T76_CURVE_SEL).forEach((el) => {
    if (el.closest('[hidden]')) return;
    t76WrapChars(el);
    t76PaintChars(el);
  });
}

let t76CurveRaf = 0;
window.t76Curve = function t76Curve() {
  cancelAnimationFrame(t76CurveRaf);
  t76CurveRaf = requestAnimationFrame(() => {
    t76CurveRaf = 0;
    t76CurveTexts();
  });
};

window.addEventListener('resize', () => {
  if (window.t76Curve) window.t76Curve();
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => window.t76Curve(), { once: true });
} else {
  window.t76Curve();
}
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => window.t76Curve());
}
