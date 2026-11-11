// =============================================================================
// Prompt Pet - 彩蛋信件窗口的行为
//
// 两个状态，一条规则：
//   折叠 → （点击 / 回车 / 空格）→ 展开
//   展开 → （Esc / 点纸张以外的地方 / 再点纸张）→ 关闭窗口
//
// 为什么「再点纸张」也是关闭：展开之后纸已经读完了，这时候唯一的
// 心智模型是「收好」，而不是「折回去」。要折回去看的话，Esc 之外的
// 一切点击都该是「结束」，不该有第三个状态。
// =============================================================================
'use strict';

(function () {
  const LETTER = window.PET_LETTER || { panels: [], foldedHint: '点一下展开', unfoldedHint: 'Esc 收好' };
  const api = window.letterAPI || {};

  const stage = document.getElementById('stage');
  const letter = document.getElementById('letter');
  // 正文只往「正面」那块面上写：中折的背面（.mid-face--back）是纸背，
  // 折叠状态下朝外的就是它，所以它必须永远是空白的。
  const folds = {
    head: document.getElementById('fold-top'),
    body: document.getElementById('fold-body'),
    sign: document.getElementById('fold-bot'),
  };
  const hint = document.getElementById('hint');

  let unfolded = false;
  let closing = false;

  // ---------------------------------------------------------------------------
  // 渲染：三折 = 三个面板，一一对应；缺哪个就不渲染哪个（内容可以只给两折）
  // ---------------------------------------------------------------------------
  function renderPanels() {
    const panels = Array.isArray(LETTER.panels) ? LETTER.panels : [];
    panels.forEach((panel, index) => {
      const order = ['head', 'body', 'sign'];
      const node = folds[panel.id] || (index === 1 ? folds.body : index === 0 ? folds.head : folds.sign);
      // 面板超过三折就不再画：布局约定是死的三条折痕，多出来只会溢出
      if (!node || order.indexOf(panel.id) < 0) return;

      node.textContent = '';
      (panel.paragraphs || []).forEach((text) => {
        const p = document.createElement('p');
        p.textContent = text;
        node.appendChild(p);
      });

      if (panel.signature) {
        const sig = document.createElement('div');
        sig.className = 'sig';
        sig.textContent = panel.signature;
        node.appendChild(sig);
      }
      if (panel.footer) {
        const date = document.createElement('div');
        date.className = 'sig-date';
        date.textContent = panel.footer;
        node.appendChild(date);
      }
      if (panel.ps) {
        const ps = document.createElement('p');
        ps.className = 'ps';
        ps.textContent = panel.ps;
        node.appendChild(ps);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 状态切换
  // ---------------------------------------------------------------------------
  function unfold() {
    if (unfolded || closing) return;
    unfolded = true;
    letter.dataset.folded = 'false';
    letter.setAttribute('aria-label', LETTER.title || '一封没署名的信');
    if (hint) hint.textContent = LETTER.unfoldedHint || 'Esc 收好';
    // 展开时轻轻放大一点，让「纸摊开了」这件事有分量
    letter.style.transform = 'translateY(0) scale(1)';
    if (typeof api.unfolded === 'function') api.unfolded();
  }

  function close() {
    if (closing) return;
    closing = true;
    if (typeof api.close === 'function') {
      api.close();
    } else {
      window.close();
    }
  }

  // ---------------------------------------------------------------------------
  // 交互
  // ---------------------------------------------------------------------------
  letter.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!unfolded) unfold();
    else close(); // 读完 → 收好
  });

  // 点纸张以外：折叠时也算「展开」（整屏都是提示，别让人点空）
  stage.addEventListener('click', () => {
    if (!unfolded) unfold();
    else close();
  });

  document.addEventListener('keydown', (event) => {
    const key = event.key;
    if (key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if ((key === 'Enter' || key === ' ') && !unfolded) {
      event.preventDefault();
      unfold();
    }
  });

  // 窗口失焦不自动关：用户可能去看别的窗口，回来还要读
  renderPanels();

  // 折叠状态下先让纸「落」下来一点，避免窗口一弹出就是死的
  requestAnimationFrame(() => {
    letter.style.transform = 'translateY(0)';
  });
})();
