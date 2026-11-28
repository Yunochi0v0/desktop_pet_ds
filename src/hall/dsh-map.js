// =============================================================================
// Prompt Pet · DSH 页面映射器（注入到 DSH 页面主世界）
//
// 作用：把 DSH 自己的 Web UI 读成一份小快照，连同几个命令一起挂到
//       window.__petMap 上。大厅不再显示 DSH 页面，只显示这份快照。
//
// 约束：
//   · 只读 DOM + 触发原生点击/输入，不碰 DSH 的协议、路由、存储；
//   · DSH 的 class 名带哈希（JoiKIa_title / _bubble_1sgyj_1），
//     所以一律用属性钩子（data-row-key / data-composer-input / aria-label）
//     和 class 子串匹配，不做全名硬编码；
//   · 所有输出走 window.postMessage，由 preload 转发给主进程。
// =============================================================================

(() => {
  const V = 1;
  if (window.__petMap && window.__petMap.v === V) {
    window.__petMap.flush();
    return;
  }

  const MAX_MESSAGES = 40;
  const MAX_TEXT = 4000;
  const PUSH_MIN_MS = 350;

  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const cut = (s) => {
    const t = String(s || '');
    return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '\n…' : t;
  };
  const textOf = (el) => (el ? el.innerText || el.textContent || '' : '');
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function byText(pattern, root) {
    return all('button,[role="button"]', root).find((b) =>
      pattern.test(clean(b.innerText) + ' ' + (b.getAttribute('aria-label') || ''))
    );
  }

  // ---------------------------------------------------------------------------
  // 读
  // ---------------------------------------------------------------------------

  function readAuth() {
    // 只认真正的引导按钮：之前用 byText 扫全页，会话正文里出现「确认身份」就会误判成待授权。
    const re = /^(GRANT ACCESS|CONFIRM IDENTITY|授予访问权限|确认身份|AUTHORIZE|AUTHORIZATION)$/i;
    const btn = Array.from(document.querySelectorAll('button')).find(
      (b) => re.test(clean(b.innerText)) && b.offsetParent !== null && !b.disabled
    );
    if (!btn) return null;
    return clean(btn.innerText).slice(0, 40) || '需要授权';
  }

  function readSessions() {
    const rows = all('[data-row-key^="session:"]');
    const out = [];
    for (const row of rows) {
      const key = row.getAttribute('data-row-key') || '';
      const id = key.slice('session:'.length);
      if (!id) continue;
      const title = clean(textOf(row.querySelector('[class*="_title"]')));
      const time = clean(textOf(row.querySelector('[class*="_time"],[class*="_timestamp"]')));
      const group = row.closest('[class*="_groupSection"]');
      const wsRow = group ? group.querySelector('[data-row-key^="workspace:"]') : null;
      const workspace = clean(textOf(wsRow && wsRow.querySelector('[class*="_title"]')));
      out.push({
        id,
        title: title || '未命名会话',
        time,
        workspace,
        active: row.getAttribute('aria-selected') === 'true',
      });
    }
    return out;
  }

  function readWorkspaces() {
    return all('[data-row-key^="workspace:"]').map((row) => ({
      id: (row.getAttribute('data-row-key') || '').slice('workspace:'.length),
      title: clean(textOf(row.querySelector('[class*="_title"]'))) || '工作区',
      expanded: row.getAttribute('aria-expanded') !== 'false',
    }));
  }

  function timeOf(item) {
    const node = item.querySelector('[class*="_actions"],[class*="_timestamp"],[class*="_time"]');
    const m = clean(textOf(node)).match(/\b(\d{1,2}:\d{2})\b/);
    return m ? m[1] : '';
  }

  function readMessages() {
    // 消息流容器；找不到就退回全页（例如空会话）
    const col = document.querySelector('[class*="_column"]');
    const scope = col || document.body;
    const items = all('[class*="_flowItem"]', scope);
    const out = [];
    for (const item of items) {
      const bubble = item.querySelector('[class*="_bubble_"]');
      const markdown = item.querySelector('[class*="_markdown_"]');
      const call = item.querySelector('[class*="_callRow"],[class*="_toolCard"]');
      const thought = item.querySelector('[class*="_header_l4nv8_"]');
      if (bubble) {
        out.push({ role: 'user', text: cut(bubble.innerText), at: timeOf(item) });
      } else if (call) {
        // 工具卡片：第一行是动作（运行命令 / 读取文件…），后面是参数摘要
        out.push({ role: 'tool', text: cut(clean(textOf(call))), at: timeOf(item) });
      } else if (markdown) {
        out.push({ role: 'assistant', text: cut(readBlock(markdown)), at: timeOf(item) });
      } else if (thought) {
        out.push({ role: 'thought', text: cut(clean(textOf(item))), at: timeOf(item) });
      }
    }
    return out.slice(-MAX_MESSAGES);
  }

  function readBusy() {
    const stop = byText(/^停止|停止生成|Stop generating|停止回答/i);
    if (stop) return true;
    const composer = document.querySelector('[data-composer-input="true"]');
    if (composer && composer.getAttribute('data-phase') === 'running') return true;
    return false;
  }

  function readModel() {
    const el = document.querySelector('[class*="_modelLabel"],[class*="_modelName"],[data-model-label]');
    return clean(textOf(el)).slice(0, 60);
  }

  // 批准卡的稳定指纹。
  // 只用 DOM 索引不够：DSH 处理掉第一张卡后，后面的卡会整体前移，
  // 旧的「第 1 张」就变成了「第 0 张」，点错对象。所以按正文算一个 key，
  // 同文本出现多张时再追加序号，保证相对顺序稳定。
  function approvalKeyOf(text, seen) {
    const s = clean(text).slice(0, 400);
    let hash = 5381;
    for (let i = 0; i < s.length; i += 1) hash = ((hash * 33) ^ s.charCodeAt(i)) >>> 0;
    const base = 'a' + hash.toString(36);
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return base + '#' + n;
  }

  const APPROVE_BTN = /^(允许一次|允许|批准|approve|allow|allow once)$/i;
  const DENY_BTN = /^(拒绝|deny|reject)$/i;

  // 真实卡（2026-11-19 实测）没有 role="dialog"，结构是：
  //   .ImxglW_root > .ImxglW_card > .ImxglW_actionRow > [拒绝][允许一次]
  // class 哈希会变，所以从「允许」按钮往上找最近的、同时含拒绝按钮和正文的祖先。
  // 老选择器作为兜底，避免别的批准界面（或 DSH 改版）被漏掉。
  function approvalRoots() {
    const roots = [];
    all('button,[role="button"]').forEach((btn) => {
      if (!APPROVE_BTN.test(clean(btn.innerText))) return;
      let el = btn.parentElement;
      for (let i = 0; i < 8 && el; i += 1) {
        const kids = all('button,[role="button"]', el);
        const hasDeny = kids.some((x) => DENY_BTN.test(clean(x.innerText)));
        if (hasDeny && clean(textOf(el)).length > 24) {
          if (!roots.includes(el)) roots.unshift(el);
          return;
        }
        el = el.parentElement;
      }
    });
    all('[role="dialog"],[class*="_approval"],[class*="_Approval"],[class*="_permission"]').forEach((el) => {
      if (!roots.includes(el)) roots.push(el);
    });

    const out = [];
    const seen = new Map();
    roots.forEach((root, i) => {
      const text = clean(textOf(root)).slice(0, 400);
      if (!/批准|允许|拒绝|approve|allow|deny/i.test(text)) return;
      out.push({ index: i, root, text, key: approvalKeyOf(text, seen) });
    });
    return out;
  }

  /**
   * 卡片正文（去掉「拒绝 / 允许一次」这类按钮文字）。
   * text 字段带按钮是为了算指纹；弹到桌宠上的提示只该读正文，
   * 否则会变成「…需要批准 拒绝允许一次」。
   */
  function approvalLabelOf(root) {
    try {
      const clone = root.cloneNode(true);
      all('button,[role="button"]', clone).forEach((b) => b.remove());
      return clean(textOf(clone)).slice(0, 240);
    } catch (err) {
      return '';
    }
  }

  function readApprovals() {
    // 目前只读不写；点按钮仍走原生 click，跟用户自己点一样。
    return approvalRoots().map((item) => ({
      id: String(item.index),
      key: item.key,
      text: item.text,
      label: approvalLabelOf(item.root),
      canApprove: true,
      canDeny: true,
    }));
  }

  function snapshot() {
    const auth = readAuth();
    const sessions = readSessions();
    const activeRow = sessions.find((s) => s.active) || null;
    const messages = readMessages();
    return {
      v: V,
      at: Date.now(),
      stage: auth ? 'auth' : sessions.length || messages.length ? 'app' : 'blank',
      auth,
      sessions,
      workspaces: readWorkspaces(),
      active: activeRow ? { id: activeRow.id, title: activeRow.title } : null,
      messages,
      busy: readBusy(),
      model: readModel(),
      approvals: readApprovals(),
      hasComposer: Boolean(document.querySelector('[data-composer-input="true"]')),
    };
  }

  // ---------------------------------------------------------------------------
  // 写（用户操作）
  // ---------------------------------------------------------------------------

  // DSH 的正文是 KaTeX 渲染的：同一道公式在 DOM 里有 MathML 和 katex-html 两份，
  // innerText 会把每个 <span> 拆成一行，读出来就是一列「x / ′ / = / r」。
  // 这里改为：先把每个 .katex 换回它的 TeX 源码（$...$ / $$...$$），
  // 丢掉 MathML，再按块级标签补换行。
  function readBlock(node) {
    if (!node) return '';
    let out = '';
    const walk = (n) => {
      if (n.nodeType === 3) {
        out += n.nodeValue;
        return;
      }
      if (n.nodeType !== 1) return;
      const tag = n.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'math') return;
      if (n.classList && n.classList.contains('katex')) {
        const tex = n.querySelector('annotation[encoding="application/x-tex"]');
        const display = n.classList.contains('katex-display') || !!(n.closest && n.closest('.katex-display'));
        const mark = display ? '$$' : '$';
        out += mark + String(tex ? tex.textContent : '').trim() + mark;
        return;
      }
      const block = /^(p|div|h[1-6]|li|ul|ol|tr|td|th|table|blockquote|pre|br|hr|section|article)$/.test(tag);
      if (block) out += '\n';
      for (const c of n.childNodes) walk(c);
      if (block) out += '\n';
    };
    walk(node);
    return out
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
  }

  function findRow(id) {
    return all('[data-row-key^="session:"]').find(
      (r) => (r.getAttribute('data-row-key') || '') === 'session:' + id
    );
  }

  // 等一个条件成立：展开工作区、等会话行渲染出来都要用它。
  // 不轮询直接睡固定时间，慢了会点空，快了会点两次（第二次就折叠了）。
  const waitFor = async (fn, ms = 2000, step = 100) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const value = fn();
      if (value) return value;
      await new Promise((r) => setTimeout(r, step));
    }
    return null;
  };

  function insertText(el, text) {
    el.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      if (document.execCommand('insertText', false, text)) return true;
    } catch {
      /* 退回直接赋值 */
    }
    el.textContent = text;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
    return true;
  }

  async function commit() {
    await new Promise((r) => setTimeout(r, 120));
    const editor = document.querySelector('[data-composer-input="true"]');
    if (!editor) return false;
    const accepted = () => readBusy() || !String(textOf(editor)).trim();
    const send = document.querySelector('button[aria-label="发送消息"],button[aria-label*="发送"]');
    if (send && !send.disabled) {
      send.click();
      // 点下去不等于发出去了：DSH 可能因为会话被占用、附件还在上传而忽略提交。
      // 以前这里无条件 return true，渲染层以为成功、输入框已经清空，消息就没了。
      return Boolean(await waitFor(accepted, 1600, 100));
    }
    for (const type of ['keydown', 'keypress', 'keyup']) {
      editor.dispatchEvent(
        new KeyboardEvent(type, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        })
      );
    }
    return Boolean(await waitFor(accepted, 1600, 100));
  }

  // ---------------------------------------------------------------------------
  // 模型选择
  //
  // DSH 的模型菜单是 CSS anchor 定位 + 入退场动画的浮层，React 只认 pointer 序列：
  // 直接 .click() 打不开，要按 pointerdown → pointerup → click 走一遍。
  // 目录从菜单 DOM 里读（内置 provider 不在 patch 里，只读配置会漏掉 deepseek），
  // 切换就是把那一项点掉，再核对触发器上的 provider/model 有没有真的变。
  // ---------------------------------------------------------------------------

  const MODEL_MENU_LABEL = '模型与推理等级';
  const PROVIDER_TITLES = {
    'deepseek-account': 'DeepSeek 账号',
    'deepseek-official': 'DeepSeek',
    'moonshotai-cn': 'Kimi',
    glm: '智谱 GLM',
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function poke(el) {
    if (!el) return false;
    const base = {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      clientX: 30,
      clientY: 50,
    };
    try {
      el.dispatchEvent(new PointerEvent('pointerover', base));
      el.dispatchEvent(new PointerEvent('pointerenter', base));
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, button: 0, buttons: 1 }));
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, button: 0, buttons: 0 }));
      el.dispatchEvent(new MouseEvent('click', { ...base, button: 0, detail: 1 }));
      return true;
    } catch {
      return false;
    }
  }

  // DSH 的视图是 0x0 隐藏窗口：DOM 坐标没有意义，pointer 序列时灵时不灵。
  // 但 React 把 onClick 闭包挂在 __reactProps$ 上，直接调最稳（菜单项都是无参闭包）。
  function reactClick(el) {
    if (!el) return false;
    const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
    if (!key) return false;
    const props = el[key];
    if (!props || typeof props.onClick !== 'function') return false;
    try {
      props.onClick({
        type: 'click',
        currentTarget: el,
        target: el,
        nativeEvent: {},
        preventDefault() {},
        stopPropagation() {},
      });
      return true;
    } catch {
      return false;
    }
  }

  function press(el) {
    return reactClick(el) || poke(el);
  }

  function modelTrigger() {
    return document.querySelector('[aria-label^="选择模型"]');
  }

  // DSH 的浮层 id 形如 ":r2e:-menu"；桌宠自己的鲸鱼菜单是 id="dshwv-menu"，别混在一起关。
  function dshMenus() {
    return all('[role="menu"]').filter((m) => /^:r/.test(String(m.id || '')));
  }

  function modelMenu() {
    return all('[role="menu"]').find((m) => m.getAttribute('aria-label') === MODEL_MENU_LABEL) || null;
  }

  // 这个浮层换屏时会**换一个菜单节点**：root / 档位屏叫「模型与推理等级」，
  // 模型列表屏叫「模型」。所以「当前浮层」要按 label 集合取，
  // 不能用固定 label 去找，否则 drill 之后什么都读不到。
  const MODEL_MENU_LABELS = new Set([MODEL_MENU_LABEL, '模型', '推理等级']);

  function currentMenu() {
    const ms = all('[role="menu"]').filter((m) => MODEL_MENU_LABELS.has(m.getAttribute('aria-label')));
    return ms.length ? ms[ms.length - 1] : null;
  }

  function subMenu(label) {
    return all('[role="menu"]').find((m) => m.getAttribute('aria-label') === label) || null;
  }

  // 这个浮层会在同一块里换屏：root（模型 / 推理等级两行）→ 模型列表 → 推理等级档位。
  // 判断当前停在哪一屏，换屏前必须先关掉重开（编译器式的 drill 无法后退）。
  function menuScreen() {
    const m = currentMenu();
    if (!m) return 'none';
    // 换屏会连 label 一起换：模型列表屏叫「模型」，root / 档位屏还叫「模型与推理等级」。
    // 只能靠 label + 单选项来分屏 —— 靠行数会翻车：像 glm 这种不支持推理等级的模型，
    // root 屏只有「模型」一行，按「两行」判就会把 root 当成模型列表。
    if (m.getAttribute('aria-label') === '模型') return 'models';
    if (all('[role="menuitemradio"]', m).length) return 'efforts';
    return 'root';
  }

  function effortMenu() {
    return menuScreen() === 'efforts' ? currentMenu() : null;
  }

  function readEfforts(menu) {
    if (!menu) return [];
    return all('[role="menuitemradio"]', menu).map((r) => ({
      id: clean(r.textContent),
      checked: r.getAttribute('aria-checked') === 'true',
    })).filter((x) => x.id);
  }

  // ---------------------------------------------------------------------------
  // 智能体团队（Team 模式）
  //
  // 开关不在别处，就在模型菜单的 root 屏里，是一行 switch：
  //   [role=switch][aria-label="启用智能体团队协作"]
  // 打开后 Lead 才拿到 team_task_create/list/get/update 任务板工具，
  // 以及 send_message / wait_agent / list_agents / interrupt_agent 队友工具。
  // 新会话默认关闭；关掉不会删任务和子代理，只是工具不再对模型可见。
  // ---------------------------------------------------------------------------
  const TEAM_SWITCH_LABEL = '启用智能体团队协作';

  function teamSwitch(menu) {
    const m = menu || currentMenu();
    if (!m) return null;
    return (
      m.querySelector('[role="switch"][aria-label="' + TEAM_SWITCH_LABEL + '"]') ||
      m.querySelector('[role="switch"]')
    );
  }

  function teamIsOn() {
    const sw = teamSwitch();
    return sw ? sw.getAttribute('aria-checked') === 'true' : null;
  }

  // 会话记录过模型请求之后，从菜单里**关**团队会弹确认框（说明工具、协作和缓存影响）。
  // 打开不弹。「确认」不是普通菜单项，得在 dialog 里找。
  function confirmTeamOff() {
    const dlg = all('[role="dialog"],[role="alertdialog"]').find((d) =>
      /团队|Team|协作/i.test(clean(d.textContent))
    );
    if (!dlg) return false;
    const btn = byText(/^(确认|确定|停用|关闭团队|继续|Yes|Confirm|OK)$/i, dlg);
    if (!btn) return false;
    press(btn);
    return true;
  }

  // 读团队状态必须把菜单打开（关着的时候 switch 不在 DOM 里）。
  async function readTeamState() {
    const wasOpen = Boolean(currentMenu());
    if (!wasOpen) {
      const menu = await openRootMenu();
      if (!menu) return { ok: false, known: false, on: false, message: '模型菜单打不开' };
    }
    const on = teamIsOn();
    if (!wasOpen) await closeModelMenus();
    if (on === null) return { ok: false, known: false, on: false, message: '这个会话没有团队开关' };
    return { ok: true, known: true, on };
  }

  async function teamToggle(want) {
    const menu = await openRootMenu();
    if (!menu) return { ok: false, message: '模型菜单打不开' };
    const sw = teamSwitch(menu);
    if (!sw) {
      await closeModelMenus();
      return { ok: false, message: '这个会话没有团队开关' };
    }
    const now = sw.getAttribute('aria-checked') === 'true';
    const target = want === undefined || want === null ? !now : Boolean(want);
    if (now === target) {
      await closeModelMenus();
      return { ok: true, on: target };
    }
    press(sw);
    const done = await waitFor(() => {
      const cur = teamSwitch();
      return cur ? cur.getAttribute('aria-checked') === 'true' === target : false;
    }, 2200, 120);
    if (!done) confirmTeamOff();
    const ok = await waitFor(() => {
      const cur = teamSwitch();
      return cur ? cur.getAttribute('aria-checked') === 'true' === target : false;
    }, 4000, 150);
    const message = ok ? '' : toastText() || '团队开关没变过来';
    await closeModelMenus();
    return { ok: Boolean(ok), on: target, message };
  }

  function toastText() {
    return all('[role="status"],[class*="toast"],[class*="Toast"]')
      .map((x) => clean(x.textContent))
      .filter(Boolean)
      .pop() || '';
  }

  function readModelNow() {
    const t = modelTrigger();
    const slot = t && t.querySelector('[data-provider-id][data-model-id]');
    const label = t ? String(t.getAttribute('aria-label') || '') : '';
    const effort = (label.match(/推理等级\s*([^\s，,]+)/) || [])[1] || '';
    return {
      provider: slot ? String(slot.getAttribute('data-provider-id') || '') : '',
      model: slot ? String(slot.getAttribute('data-model-id') || '') : '',
      name: slot ? clean(slot.textContent) : '',
      effort,
    };
  }

  // 这个浮层只认「再点一次触发器」，Esc / 点别处都关不掉它，所以关闭也走触发器。
  async function closeModelMenus() {
    for (let i = 0; i < 3; i += 1) {
      if (!dshMenus().length) return;
      const t = modelTrigger();
      if (t && t.getAttribute('aria-expanded') === 'true') {
        press(t);
        await sleep(170);
      } else {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await sleep(120);
      }
    }
  }

  async function openModelMenu() {
    const open = modelMenu();
    if (open) return open;
    const t = modelTrigger();
    if (!t) return null;
    // 已经展开（可能停在子菜单上）就别再点，否则会把菜单关掉
    if (t.getAttribute('aria-expanded') !== 'true') press(t);
    return waitFor(modelMenu, 1400, 80);
  }

  // 只保证停在 root 屏（两行入口）；已经在别的屏就先关掉再开。
  async function openRootMenu() {
    const screen = menuScreen();
    if (screen === 'root') return currentMenu();
    if (screen !== 'none') {
      await closeModelMenus();
      await sleep(180);
    }
    return openModelMenu();
  }

  // 换屏后 React 是分批挂载的：刚切到模型列表时可能只有 1 项在 DOM 里，
  // 直接读会漏掉大半目录，所以要等「项数连续两次一样」再算稳定。
  async function settled(listFn, menuFn) {
    let prev = -1;
    for (let i = 0; i < 24; i += 1) {
      const m = menuFn();
      const n = m ? listFn(m).length : 0;
      if (n > 0 && n === prev) return m;
      prev = n;
      await sleep(90);
    }
    return menuFn();
  }

  async function drillInto(re, want) {
    const menu = await openRootMenu();
    if (!menu) return null;
    if (menuScreen() !== want) {
      const row = all('[role="menuitem"]', menu).find((x) => re.test(clean(x.textContent)));
      if (!row) return null;
      press(row);
      const up = await waitFor(() => (menuScreen() === want ? currentMenu() : null), 1400, 80);
      if (!up) return null;
    }
    if (want === 'models') return settled((m) => all('[data-provider-id][data-model-id]', m), currentMenu);
    return settled((m) => all('[role="menuitemradio"]', m), effortMenu);
  }

  const openModelList = () => drillInto(/^模型/, 'models');
  const openEffortList = () => drillInto(/^推理等级/, 'efforts');

  // 菜单里同一个 provider 会出现两次（官方 / 账号），标题靠映射区分，没有就用 id。
  function readCatalog(menu) {
    const groups = [];
    const seen = new Set();
    for (const el of all('[data-provider-id][data-model-id]', menu)) {
      const pid = String(el.getAttribute('data-provider-id') || '');
      const mid = String(el.getAttribute('data-model-id') || '');
      if (!pid || !mid) continue;
      const key = pid + '/' + mid;
      if (seen.has(key)) continue;
      seen.add(key);
      const btn = el.closest('[role="menuitemradio"],[role="option"],[role="menuitem"]') || el.parentElement;
      let g = groups.find((x) => x.id === pid);
      if (!g) {
        g = { id: pid, title: PROVIDER_TITLES[pid] || pid, models: [] };
        groups.push(g);
      }
      g.models.push({
        id: mid,
        name: clean(el.textContent) || mid,
        checked: Boolean(btn && btn.getAttribute('aria-checked') === 'true'),
      });
    }
    return groups;
  }

  async function pickModel(provider, model) {
    const menu = await openModelList();
    if (!menu) return false;
    const el = all('[data-provider-id][data-model-id]', menu).find(
      (x) =>
        String(x.getAttribute('data-provider-id')) === provider &&
        String(x.getAttribute('data-model-id')) === model
    );
    if (!el) {
      await closeModelMenus();
      return false;
    }
    const btn = el.closest('[role="menuitemradio"],[role="option"],[role="menuitem"],button') || el;
    press(btn);
    const ok = await waitFor(() => {
      const now = readModelNow();
      return now.provider === provider && now.model === model;
    }, 2600, 100);
    // 失败原因只在 DSH 的 toast 里（例如 session/writer-held = 会话被别的窗口占了）
    let message = '';
    if (!ok) message = toastText();
    await closeModelMenus();
    return { ok: Boolean(ok), message };
  }

  // 推理等级：Off / Low / High / Max，同一个浮层原地换成单选项。
  async function pickEffort(effort) {
    const want = String(effort || '').trim();
    if (!want) return { ok: false, message: '缺少推理等级' };
    const menu = await openEffortList();
    if (!menu) return { ok: false, message: '推理等级菜单打不开' };
    const hit = all('[role="menuitemradio"]', menu).find(
      (r) => clean(r.textContent).toLowerCase() === want.toLowerCase()
    );
    if (!hit) {
      await closeModelMenus();
      return { ok: false, message: 'DSH 没有「' + want + '」这一档' };
    }
    press(hit);
    const ok = await waitFor(
      () => readModelNow().effort.toLowerCase() === want.toLowerCase(),
      2600,
      100
    );
    const message = ok ? '' : toastText();
    await closeModelMenus();
    return { ok: Boolean(ok), message };
  }

  const cmd = async (name, arg) => {
    switch (name) {
      case 'openSession': {
        const want = arg && typeof arg === 'object' ? arg : { id: String(arg || '') };
        const id = String(want.id || '');
        if (!id) return { ok: false, message: '缺少会话 id' };
        const current = readSessions().find((row) => row.active);
        if (current && current.id === id) return { ok: true };
        let row = findRow(id);
        // 别的工作区的会话行只有展开后才存在：先展开，再等它渲染出来
        if (!row && want.ws) {
          const wsRow = document.querySelector('[data-row-key="workspace:' + want.ws + '"]');
          if (wsRow) {
            if (wsRow.getAttribute('aria-expanded') !== 'true') {
              wsRow.click();
              await waitFor(() => wsRow.getAttribute('aria-expanded') === 'true', 1500);
            }
            row = await waitFor(() => findRow(id), 2000);
          }
        }
        if (!row) return { ok: false, message: 'DSH 侧栏里找不到这个会话' };
        row.click();
        // DSH 可能拒绝切换（例如会话被另一个窗口占用）。这里必须等 active
        // 真的变了再返回，否则上层会先显示新会话、消息却发进旧会话。
        const ok = await waitFor(() => {
          const active = readSessions().find((item) => item.active);
          return Boolean(active && active.id === id);
        }, 3000, 100);
        if (!ok) {
          return {
            ok: false,
            message: toastText() || 'DSH 没有切过去：可能这个会话正被另一个窗口占用。',
          };
        }
        return { ok: true };
      }
      case 'newSession': {
        // 带 ws 时在工作区行上找「在“X”中新建会话」，不带就用侧栏顶部的全局按钮
        const want = arg && typeof arg === 'object' ? arg : {};
        const ws = String(want.ws || '');
        let btn = null;
        if (ws) {
          const row = document.querySelector('[data-row-key="workspace:' + ws + '"]');
          if (row) {
            // 折叠的工作区行按钮可能没渲染，先展开再找
            if (row.getAttribute('aria-expanded') !== 'true') {
              row.click();
              await waitFor(() => row.getAttribute('aria-expanded') === 'true', 800);
            }
            btn = row.querySelector('button[aria-label*="新建会话"]');
          }
          // 指定了工作区却没找到入口：宁可报失败，也不能落到 DSH 的默认工作区去
          if (!btn) return false;
        } else {
          btn = document.querySelector('[aria-label="新建会话"]');
        }
        if (!btn) return false;
        btn.click();
        return true;
      }
      case 'modelState':
        return { ok: true, current: readModelNow() };
      case 'modelCatalog': {
        const before = readModelNow();
        const menu = await openModelList();
        if (!menu) {
          await closeModelMenus();
          return { ok: false, message: '模型菜单打不开' };
        }
        const groups = readCatalog(menu);
        await closeModelMenus();
        return { ok: groups.length > 0, current: before, groups };
      }
      case 'effortCatalog': {
        const menu = await openEffortList();
        if (!menu) {
          await closeModelMenus();
          return { ok: false, message: '推理等级菜单打不开' };
        }
        const efforts = readEfforts(menu);
        await closeModelMenus();
        return { ok: efforts.length > 0, current: readModelNow(), efforts };
      }
      case 'effortPick': {
        const want = arg && typeof arg === 'object' ? arg : {};
        const res = await pickEffort(String(want.effort || ''));
        return { ok: res.ok, message: res.message, current: readModelNow() };
      }
      case 'teamState':
        return readTeamState();
      case 'teamToggle': {
        const want = arg === 'on' || arg === true ? true : arg === 'off' || arg === false ? false : null;
        const res = await teamToggle(want);
        return { ok: res.ok, on: res.on, message: res.message, current: readModelNow() };
      }
      case 'modelPick': {
        const want = arg && typeof arg === 'object' ? arg : {};
        const provider = String(want.provider || '');
        const model = String(want.model || '');
        if (!provider || !model) return { ok: false, message: '缺少 provider/model' };
        const res = await pickModel(provider, model);
        return { ok: res.ok, message: res.message, current: readModelNow() };
      }
      case 'attach': {
        // 图片附件：把字节塞进 DSH 编辑器（先试 paste，再试 drop）。
        // 渲染层只传 base64，不碰文件系统。
        const want = arg && typeof arg === 'object' ? arg : {};
        const b64 = String(want.b64 || '');
        if (!b64) return false;
        const editor = document.querySelector('[data-composer-input="true"]');
        if (!editor) return false;
        let bytes;
        try {
          const bin = atob(b64);
          bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        } catch {
          return false;
        }
        const name = String(want.name || 'image.png');
        const type = String(want.type || 'image/png');
        let file;
        try {
          file = new File([bytes], name, { type });
        } catch {
          return false;
        }
        const dt = new DataTransfer();
        dt.items.add(file);

        editor.focus();
        let done = false;
        try {
          const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
          Object.defineProperty(paste, 'clipboardData', { value: dt });
          editor.dispatchEvent(paste);
          done = true;
        } catch {
          /* 继续试 drop */
        }
        if (!done) {
          try {
            const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
            editor.dispatchEvent(drop);
            done = true;
          } catch {
            done = false;
          }
        }
        return done;
      }
      case 'send': {
        const text = String(arg || '');
        if (!text) return false;
        const editor = document.querySelector('[data-composer-input="true"]');
        if (!editor) return false;
        insertText(editor, text);
        return commit();
      }
      case 'stop': {
        const btn = byText(/^停止|停止生成|Stop generating/i);
        if (!btn) return false;
        btn.click();
        return true;
      }
      case 'interruptChildren': {
        // 停主会话不会连带停子 Agent —— 它们各自是一条独立的 activation。
        // DSH 把这个能力开在 Remote 面上（`subagents/interruptByUser`），
        // 走的是同源的 /api 一元调用，跟 DSH 自己的界面用同一条通道。
        // payload 必须是 { args: {...} }，多一层少一层都被拒。
        const ids = (Array.isArray(arg) ? arg : [arg])
          .map((x) => String((x && x.childId) || x || ''))
          .filter(Boolean);
        if (!ids.length) return { ok: true, accepted: 0, results: [] };
        const results = [];
        for (const childSessionId of ids) {
          try {
            const res = await fetch('/api/subagents/interruptByUser', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                type: 'client-request',
                rpcId: (self.crypto && self.crypto.randomUUID) ? self.crypto.randomUUID() : String(Date.now()) + Math.random(),
                method: 'subagents/interruptByUser',
                payload: { args: { childSessionId } },
              }),
            });
            const body = await res.json().catch(() => null);
            results.push({
              childSessionId,
              accepted: Boolean(body && body.result && body.result.ok && body.result.value && body.result.value.accepted),
              error: body && body.result && body.result.ok === false ? String(body.result.error && body.result.error.code || '') : '',
            });
          } catch (err) {
            results.push({ childSessionId, accepted: false, error: String(err && err.message) });
          }
        }
        return { ok: results.every((r) => r.accepted), accepted: results.filter((r) => r.accepted).length, results };
      }
      case 'grant': {
        // 首次启动是一个 6 步引导：授权 → 身份确认 ×N。
        // 用户只点一次，这里自己连着走完，中途停下会看起来像「点了没反应」。
        let tries = 0;
        const step = () => {
          const btn = byText(/GRANT ACCESS|CONFIRM IDENTITY|授予访问权限|确认身份/i);
          if (!btn) return;
          btn.click();
          if (++tries < 15) setTimeout(step, 1300);
        };
        step();
        return true;
      }
      case 'approve':
      case 'deny': {
        // arg 优先按 key 定位；只有老调用才退回索引。
        const roots = approvalRoots();
        let wantKey = '';
        if (arg && typeof arg === 'object' && arg.key) wantKey = String(arg.key);
        else if (typeof arg === 'string' && /^a[0-9a-z]+#\d+$/.test(arg)) wantKey = arg;
        const root = wantKey
          ? (roots.find((item) => item.key === wantKey) || {}).root
          : (roots[Number(arg) || 0] || {}).root;
        if (!root) return false;
        const btn = byText(name === 'approve' ? /批准|允许|approve|allow/i : /拒绝|deny|reject/i, root);
        if (!btn) return false;
        btn.click();
        return true;
      }
      case 'openSection': {
        const name = String(arg || '').trim();
        if (!name) return false;
        const btn = document.querySelector(`[aria-label="查看 ${name}"]`)
          || document.querySelector(`[aria-label="启用 ${name}"]`)
          || document.querySelector(`[aria-label="停用 ${name}"]`);
        if (!btn) return false;
        btn.click();
        return true;
      }
      case 'openPlugins': {
        const btn = document.querySelector('[aria-label="插件"]');
        if (!btn) return false;
        btn.click();
        return true;
      }
      case 'scrollBottom': {
        const col = document.querySelector('[class*="_column"]');
        if (col) col.scrollTop = col.scrollHeight;
        return true;
      }
      default:
        return false;
    }
  };

  // ---------------------------------------------------------------------------
  // 推送
  // ---------------------------------------------------------------------------

  let last = '';
  let timer = 0;

  // dsh web 每次启动端口都变，origin 跟着变，首次引导（6 步）会重来一遍。
  // 用户已经登录过账号，这一步只是「授予访问权限」，替他点完，别让他对着 6 屏引导。
  let grantAt = 0;
  let grantCount = 0;

  function maybeAutoGrant() {
    if (grantCount >= 20) return;
    if (Date.now() - grantAt < 1300) return;
    const btn = byText(/GRANT ACCESS|CONFIRM IDENTITY|授予访问权限|确认身份/i);
    if (!btn) {
      grantCount = 0;
      return;
    }
    grantAt = Date.now();
    grantCount += 1;
    btn.click();
  }

  function flush() {
    timer = 0;
    maybeAutoGrant();
    let state;
    try {
      state = snapshot();
    } catch (err) {
      return;
    }
    const fp = JSON.stringify(state);
    if (fp === last) return;
    last = fp;
    try {
      window.postMessage({ __petMap: true, state }, '*');
    } catch {
      /* 页面正在卸载 */
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, PUSH_MIN_MS);
  }

  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'data-row-key', 'data-phase', 'disabled'],
  });

  // DSH 内置设置：打开「插件」页，读出里面的内置插件配置项。
  // 用户选了「自绘表单 + 驱动原生控件」：这里只读，写入通过 cmd('openSection') 打开原生面板。
  async function readSettings() {
    // 记下当前会话，读完插件页要退回去，不然用户的原生视图会停在插件页
    const active = document.querySelector('[data-row-key^="session:"][aria-selected="true"]');
    const backKey = active ? active.getAttribute('data-row-key') : '';
    const open = document.querySelector('[aria-label="插件"]');
    if (open) open.click();
    await new Promise((r) => setTimeout(r, 550));
    const found = new Map();
    document.querySelectorAll('[aria-label^="查看 "], [aria-label^="启用 "], [aria-label^="停用 "]').forEach((el) => {
      const label = el.getAttribute('aria-label') || '';
      const m = label.match(/^(查看|启用|停用)\s*(.+)$/);
      if (!m) return;
      const name = m[2].trim();
      if (!name) return;
      const rec = found.get(name) || { label: name, openable: false, toggle: null };
      if (m[1] === '查看') rec.openable = true;
      else rec.toggle = m[1];
      found.set(name, rec);
    });
    if (backKey) {
      const row = document.querySelector(`[data-row-key="${backKey}"]`);
      if (row) row.click();
      await new Promise((r) => setTimeout(r, 260));
    }
    return { items: Array.from(found.values()), page: document.title || '' };
  }

  window.__petMap = { v: V, cmd, snapshot, flush: schedule, readSettings };
  schedule();
})();
