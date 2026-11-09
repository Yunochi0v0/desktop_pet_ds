// =============================================================================
// Prompt Pet · 迷你 Markdown
//
// 只为「使用说明」这一份文档服务：支持标题、段落、引用、列表、表格、
// 代码块、行内代码、粗体、链接、图片、分隔线。够用就行，不引第三方包。
// =============================================================================

'use strict';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function inline(raw) {
  // 行内代码先摘出来，避免里面的 * 和 _ 被当成强调
  const codes = [];
  let text = String(raw).replace(/`([^`]+)`/g, (_, code) => {
    codes.push('<code>' + escapeHtml(code) + '</code>');
    return '\u0000C' + (codes.length - 1) + '\u0000';
  });

  text = escapeHtml(text);

  text = text
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => (
      '<img src="' + src + '" alt="' + alt + '" loading="lazy">'
    ))
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => (
      '<a href="' + href + '" target="_blank" rel="noreferrer">' + label + '</a>'
    ))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  return text.replace(/\u0000C(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

const isTableLine = (line) => /^\s*\|.*\|\s*$/.test(line);
const isTableSep = (line) => /^\s*\|?[\s:-]*-[\s|:-]*$/.test(line) && line.includes('-');

function toHtml(markdown) {
  const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 空行
    if (!line.trim()) { i += 1; continue; }

    // 围栏代码
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const lang = fence[1];
      const body = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { body.push(lines[i]); i += 1; }
      i += 1;
      out.push(
        '<pre' + (lang ? ' data-lang="' + escapeHtml(lang) + '"' : '') + '><code>'
        + escapeHtml(body.join('\n')) + '</code></pre>',
      );
      continue;
    }

    // 分隔线
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }

    // 标题
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      out.push('<h' + level + '>' + inline(heading[2].trim()) + '</h' + level + '>');
      i += 1;
      continue;
    }

    // 表格
    if (isTableLine(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableLine(lines[i])) { rows.push(splitRow(lines[i])); i += 1; }
      out.push(
        '<table><thead><tr>' + head.map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead><tbody>'
        + rows.map((r) => '<tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>').join('')
        + '</tbody></table>',
      );
      continue;
    }

    // 引用
    if (/^\s*>\s?/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      out.push('<blockquote>' + toHtml(body.join('\n')) + '</blockquote>');
      continue;
    }

    // 无序列表
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*[-*]\s+/, '');
        i += 1;
        // 缩进的续行归到当前条目
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i])) {
          item += ' ' + lines[i].trim();
          i += 1;
        }
        items.push('<li>' + inline(item) + '</li>');
      }
      out.push('<ul>' + items.join('') + '</ul>');
      continue;
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*\d+\.\s+/, '');
        i += 1;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
          item += ' ' + lines[i].trim();
          i += 1;
        }
        items.push('<li>' + inline(item) + '</li>');
      }
      out.push('<ol>' + items.join('') + '</ol>');
      continue;
    }

    // 段落：一直吃到空行或下一个块级开头
    const para = [];
    while (i < lines.length && lines[i].trim()
      && !/^```/.test(lines[i])
      && !/^#{1,6}\s/.test(lines[i])
      && !/^\s*>\s?/.test(lines[i])
      && !/^\s*[-*]\s+/.test(lines[i])
      && !/^\s*\d+\.\s+/.test(lines[i])
      && !/^\s*(---|\*\*\*|___)\s*$/.test(lines[i])
      && !isTableLine(lines[i])) {
      para.push(lines[i].trim());
      i += 1;
    }
    if (para.length) out.push('<p>' + inline(para.join(' ')) + '</p>');
  }

  return out.join('\n');
}

module.exports = { toHtml, inline, escapeHtml };
