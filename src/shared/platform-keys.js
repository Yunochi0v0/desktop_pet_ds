'use strict';

// 快捷键文案的平台适配。
//
// 只负责「显示」：macOS 显示 ⌘ ⌥ ⌃ ⇧，其它平台显示 Ctrl / Alt / Shift。
// 真正按键判定一直是 `e.metaKey || e.ctrlKey`（见两侧 renderer 的 keydown），
// 两平台都能用，所以这里不动任何逻辑，只换写死的符号。
//
// 两个渲染进程（桌宠窗口、工作台）与单元测试共用这一份，避免各写一套漂移。

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlatformKeys = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GLYPHS = /[\u2318\u2303\u2325\u21e7]/; // ⌘ ⌃ ⌥ ⇧
  const SHOW_TEXT = 4;
  const ACCEPT = 1;
  const REJECT = 2;

  /**
   * 把 mac 写法换成目标平台写法。已是目标平台就原样返回。
   * 先处理「⌘/Ctrl」这种双写，否则会变成「Ctrl+Ctrl」。
   */
  function toPlatformKeys(text, isMac) {
    const s = String(text == null ? '' : text);
    if (isMac) return s;
    return s
      .replace(/\u2318\/Ctrl/g, 'Ctrl')
      .replace(/\u2303\/Ctrl/g, 'Ctrl')
      .replace(/\u2318/g, 'Ctrl+')
      .replace(/\u2303/g, 'Ctrl+')
      .replace(/\u2325/g, 'Alt+')
      .replace(/\u21e7/g, 'Shift+');
  }

  /**
   * 把一棵 DOM 子树里写死的 ⌘ 之类一次性换掉（正文文本节点 + title 属性）。
   * script / style 不动。
   */
  function localizeShortcuts(rootElement, isMac) {
    if (isMac || !rootElement) return;
    const doc = rootElement.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createTreeWalker !== 'function') return;

    const walker = doc.createTreeWalker(rootElement, SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentNode;
        if (parent && /^(SCRIPT|STYLE)$/.test(parent.tagName)) return REJECT;
        return GLYPHS.test(node.nodeValue) ? ACCEPT : REJECT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) node.nodeValue = toPlatformKeys(node.nodeValue, isMac);

    if (typeof rootElement.querySelectorAll === 'function') {
      for (const el of rootElement.querySelectorAll('[title]')) {
        if (GLYPHS.test(el.title)) el.title = toPlatformKeys(el.title, isMac);
      }
    }
  }

  return { GLYPHS, toPlatformKeys, localizeShortcuts };
});
