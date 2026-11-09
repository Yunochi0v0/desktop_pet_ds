// =============================================================================
// Prompt Pet · 使用说明
//
// 把 docs/ 下的 Markdown 读出来，渲染成 HTML 片段交给大厅内的弹窗。
// 只负责「找文件 + 变成 HTML」，样式在大厅的 style.css 里。
// 不依赖第三方渲染器，也不联网。
// =============================================================================

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const markdown = require('./markdown');

const GUIDE_FILE = '人格迁移使用指南.md';

// 文档里的图片写的是相对路径（../outputs/...），换成绝对 file:// 才能在弹窗里显示
function rewriteImages(md, baseDir) {
  return String(md).replace(/(!\[[^\]]*\]\()([^)\s]+)(\))/g, (whole, head, src, tail) => {
    if (/^(https?:|data:|file:)/i.test(src)) return whole;
    try {
      return head + pathToFileURL(path.resolve(baseDir, src)).href + tail;
    } catch {
      return whole;
    }
  });
}

/**
 * 渲染成 HTML 片段（不含 <html> 外壳），直接塞进弹窗容器。
 */
function render(md, baseDir) {
  return markdown.toHtml(rewriteImages(md, baseDir || process.cwd()));
}

/**
 * 按可能的目录找指南文件。开发时在仓库里，打包后可能在 resources 下。
 */
function findGuide(candidates) {
  for (const dir of candidates) {
    if (!dir) continue;
    const file = path.join(dir, GUIDE_FILE);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

module.exports = { render, rewriteImages, findGuide, GUIDE_FILE };
