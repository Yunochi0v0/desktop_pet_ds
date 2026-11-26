// =============================================================================
// Prompt Pet · 富文本渲染（渲染进程）
//
// AI 的回答直接来自 DSH 会话日志里的原始 markdown。这里把它渲染成 DOM：
//   标题 / 段落 / 粗斜体 / 行内代码 / 链接 / 列表 / 引用 / 分隔线
//   GFM 表格（之前的实现把表格压成了逐行文字，这是要修的）
//   围栏代码块（保留语言标签）
//   行内 $...$ / \(...\) 与块级 $$...$$ / \[...\]
//
// 安全：全程 createElement + textContent，不用 innerHTML。
// KaTeX 走 vendor/katex/katex.min.js，渲染失败就退回 TeX 源码。
// =============================================================================

(() => {
  const INLINE = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_|~~[^~\n]+~~|\[[^\]\n]+\]\([^)\s]+\)|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|\$[^$\n]+\$)/g;

  function tex(node, source, display) {
    const el = document.createElement('div');
    el.className = display ? 'rt-math rt-math--block' : 'rt-math';
    const src = String(source || '').trim();
    if (!src) return el;
    if (window.katex && typeof window.katex.render === 'function') {
      try {
        const target = document.createElement('span');
        window.katex.render(src, target, {
          displayMode: Boolean(display),
          throwOnError: false,
          strict: 'ignore',
          output: 'html',
        });
        el.appendChild(target);
        return el;
      } catch {
        /* 落到源码 */
      }
    }
    el.classList.add('rt-math--raw');
    el.textContent = (display ? '$$' : '$') + src + (display ? '$$' : '$');
    return el;
  }

  // 段落里的单换行按 <br> 处理（DSH 的渲染也是这么做的，否则多行列表会挤成一行）
  function appendText(parent, str) {
    const parts = String(str).split('\n');
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) parent.appendChild(document.createElement('br'));
      if (parts[i]) parent.appendChild(document.createTextNode(parts[i]));
    }
  }

  function inlineInto(parent, text) {
    const src = String(text || '');
    if (!src) return;
    // 每次调用用独立的 RegExp：inlineInto 会递归（粗体里还有粗体），
    // 共享带 g 的正则会被内层重置 lastIndex，外层就会在同一处反复匹配 —— 死循环。
    const re = new RegExp(INLINE.source, 'g');
    let last = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) appendText(parent, src.slice(last, m.index));
      const token = m[0];
      last = m.index + token.length;

      if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
        const b = document.createElement('b');
        inlineInto(b, token.slice(2, -2));
        parent.appendChild(b);
      } else if (token.startsWith('__') && token.endsWith('__') && token.length > 4) {
        const b = document.createElement('b');
        inlineInto(b, token.slice(2, -2));
        parent.appendChild(b);
      } else if (token.startsWith('~~') && token.endsWith('~~') && token.length > 4) {
        const s = document.createElement('s');
        inlineInto(s, token.slice(2, -2));
        parent.appendChild(s);
      } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
        const code = document.createElement('code');
        code.className = 'rt-code';
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
        const em = document.createElement('em');
        inlineInto(em, token.slice(1, -1));
        parent.appendChild(em);
      } else if (token.startsWith('_') && token.endsWith('_') && token.length > 2) {
        const em = document.createElement('em');
        inlineInto(em, token.slice(1, -1));
        parent.appendChild(em);
      } else if (token.startsWith('[')) {
        const mm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
        if (mm) {
          const a = document.createElement('a');
          a.href = mm[2];
          a.target = '_blank';
          a.rel = 'noreferrer noopener';
          a.textContent = mm[1];
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(token));
        }
      } else if (token.startsWith('$$') || token.startsWith('\\[')) {
        parent.appendChild(tex(parent, token.slice(token.startsWith('$$') ? 2 : 2, token.startsWith('$$') ? -2 : -2), true));
      } else if (token.startsWith('$') || token.startsWith('\\(')) {
        parent.appendChild(tex(parent, token.slice(token.startsWith('$') ? 1 : 2, token.startsWith('$') ? -1 : -2), false));
      } else {
        parent.appendChild(document.createTextNode(token));
      }
    }
    if (last < src.length) appendText(parent, src.slice(last));
  }

  const isTableRow = (line) => /^\s*\|.*\|\s*$/.test(line || '');
  const isTableRule = (line) => /^\s*\|?[\s:-]*\|[\s:|-]*\|?\s*$/.test(line || '') && /-/.test(line || '');

  // 表格单元格里的公式可能含竖线（$\ln|x|$、$\\|v\\|$），先按 $...$ 状态保护
  function splitRow(line) {
    let s = String(line).trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    const cells = [];
    let buf = '';
    let inMath = false;
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i];
      if (ch === '\\' && s[i + 1] === '|') {
        buf += '|';
        i += 1;
        continue;
      }
      if (ch === '$') {
        inMath = !inMath;
        buf += ch;
        continue;
      }
      if (ch === '|' && !inMath) {
        cells.push(buf.trim());
        buf = '';
        continue;
      }
      buf += ch;
    }
    cells.push(buf.trim());
    return cells;
  }

  function alignmentsOf(line) {
    return splitRow(line).map((c) => {
      const l = c.startsWith(':');
      const r = c.endsWith(':');
      if (l && r) return 'center';
      if (r) return 'right';
      if (l) return 'left';
      return '';
    });
  }

  function buildTable(lines, start) {
    const head = splitRow(lines[start]);
    const align = alignmentsOf(lines[start + 1]);
    const rows = [];
    let i = start + 2;
    while (i < lines.length && isTableRow(lines[i])) {
      rows.push(splitRow(lines[i]));
      i += 1;
    }
    const table = document.createElement('table');
    table.className = 'rt-table';
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    head.forEach((cell, idx) => {
      const th = document.createElement('th');
      if (align[idx]) th.style.textAlign = align[idx];
      inlineInto(th, cell);
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const row of rows) {
      const tr = document.createElement('tr');
      for (let idx = 0; idx < head.length; idx += 1) {
        const td = document.createElement('td');
        if (align[idx]) td.style.textAlign = align[idx];
        inlineInto(td, row[idx] || '');
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return { table, next: i };
  }

  function buildList(lines, start, ordered) {
    const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
    const list = document.createElement(ordered ? 'ol' : 'ul');
    list.className = 'rt-list';
    let i = start;
    while (i < lines.length) {
      const m = re.exec(lines[i]);
      if (!m) break;
      const item = document.createElement('li');
      const body = lines[i].slice(m[0].length);
      inlineInto(item, body);
      i += 1;
      // 续行（缩进的非空行）并进同一项
      while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])) {
        item.appendChild(document.createElement('br'));
        inlineInto(item, lines[i].trim());
        i += 1;
      }
      list.appendChild(item);
    }
    return { list, next: i };
  }

  function codeBlock(lines, start) {
    const fence = lines[start];
    const lang = fence.replace(/^(```|~~~)/, '').trim();
    const body = [];
    let i = start + 1;
    while (i < lines.length && !/^\s*(```|~~~)\s*$/.test(lines[i])) {
      body.push(lines[i]);
      i += 1;
    }
    const wrap = document.createElement('div');
    wrap.className = 'rt-pre';
    if (lang) {
      const tag = document.createElement('span');
      tag.className = 'rt-pre-lang';
      tag.textContent = lang;
      wrap.appendChild(tag);
    }
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = body.join('\n');
    pre.appendChild(code);
    wrap.appendChild(pre);
    return { wrap, next: i + 1 };
  }

  function renderInto(root, source) {
    const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) {
        i += 1;
        continue;
      }

      // 围栏代码块
      if (/^\s*(```|~~~)/.test(line)) {
        const { wrap, next } = codeBlock(lines, i);
        root.appendChild(wrap);
        i = next;
        continue;
      }

      // 块级公式：$$ ... $$ 或 \[ ... \]
      if (/^\s*\$\$/.test(line) || /^\s*\\\[/.test(line)) {
        const open = line.trim();
        const body = [];
        let j = i;
        if (open.length > 2 && /(\$\$|\\\])\s*$/.test(open)) {
          const inner = open.replace(/^\$\$|^\\\[/, '').replace(/\$\$|\\\]$/, '');
          root.appendChild(tex(root, inner, true));
          i += 1;
          continue;
        }
        j += 1;
        while (j < lines.length && !/(\$\$|\\\])\s*$/.test(lines[j])) {
          body.push(lines[j]);
          j += 1;
        }
        if (j < lines.length) body.push(lines[j].replace(/(\$\$|\\\])\s*$/, ''));
        root.appendChild(tex(root, body.join('\n'), true));
        i = j + 1;
        continue;
      }

      // 标题
      const h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) {
        const el = document.createElement('h' + Math.min(6, h[1].length + 2));
        el.className = 'rt-h rt-h' + h[1].length;
        inlineInto(el, h[2]);
        root.appendChild(el);
        i += 1;
        continue;
      }

      // 分隔线
      if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
        const hr = document.createElement('hr');
        hr.className = 'rt-hr';
        root.appendChild(hr);
        i += 1;
        continue;
      }

      // 表格
      if (isTableRow(line) && i + 1 < lines.length && isTableRule(lines[i + 1])) {
        const { table, next } = buildTable(lines, i);
        root.appendChild(table);
        i = next;
        continue;
      }

      // 引用
      if (/^\s*>\s?/.test(line)) {
        const quote = document.createElement('blockquote');
        quote.className = 'rt-quote';
        const body = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          body.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        renderInto(quote, body.join('\n'));
        root.appendChild(quote);
        continue;
      }

      // 列表
      if (/^\s*[-*+]\s+/.test(line)) {
        const { list, next } = buildList(lines, i, false);
        root.appendChild(list);
        i = next;
        continue;
      }
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const { list, next } = buildList(lines, i, true);
        root.appendChild(list);
        i = next;
        continue;
      }

      // 段落：吃到空行为止
      const para = document.createElement('p');
      para.className = 'rt-p';
      const buf = [line];
      i += 1;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*(```|~~~)/.test(lines[i]) &&
        !/^#{1,6}\s/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i]) &&
        !isTableRow(lines[i])
      ) {
        buf.push(lines[i]);
        i += 1;
      }
      inlineInto(para, buf.join('\n'));
      root.appendChild(para);
    }
    return root;
  }

  window.richText = { renderInto, tex, inlineInto };
})();
