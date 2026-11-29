// =============================================================================
// Prompt Pet · 「今天」的小图表
//
// 只画三种：柱状（本周每天完成几件）、折线（本周累计完成）、饼图（还没做的
// 四象限占比）。不引图表库，直接拼 SVG 字符串 —— 依赖为零，CSP 也不用开口子。
//
// 所有函数都只吃数字，不读 DOM、不读存储，方便单测。
// =============================================================================

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetCharts = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const W = 140;
  const H = 46;

  function clean(values) {
    return (Array.isArray(values) ? values : []).map((n) => {
      const v = Number(n);
      return Number.isFinite(v) && v > 0 ? v : 0;
    });
  }

  function peak(values) {
    return Math.max(1, ...clean(values));
  }

  function svg(inner, label) {
    return (
      '<svg class="chart-svg" viewBox="0 0 ' +
      W +
      ' ' +
      H +
      '" preserveAspectRatio="none" role="img" aria-label="' +
      String(label || '图表').replace(/"/g, '') +
      '">' +
      inner +
      '</svg>'
    );
  }

  /**
   * 柱状图：每个值一根柱子。
   * @param {number[]} values
   * @param {{highlight?:number, label?:string}} [opts] highlight = 要高亮的下标（今天）
   */
  function bar(values, opts) {
    const o = opts || {};
    const nums = clean(values);
    const max = peak(nums);
    const n = Math.max(1, nums.length);
    const gap = nums.length > 8 ? 3 : 8;
    const bw = Math.max(2, (W - gap * (n - 1)) / n);
    const base = H - 1;

    const parts = nums.map((v, i) => {
      const h = v ? Math.max(2, Math.round((v / max) * (H - 8))) : 1.5;
      const x = i * (bw + gap);
      const y = base - h;
      const cls = i === o.highlight ? 'bar is-today' : v ? 'bar' : 'bar is-empty';
      const names = ['一', '二', '三', '四', '五', '六', '日'];
      const tip = (names[i] || '') + '：' + v + ' 件';
      return (
        '<rect class="' +
        cls +
        '" x="' +
        x.toFixed(2) +
        '" y="' +
        y.toFixed(2) +
        '" width="' +
        bw.toFixed(2) +
        '" height="' +
        h.toFixed(2) +
        '" rx="1.6"><title>' +
        tip +
        '</title></rect>'
      );
    });

    const baseLine =
      '<line class="chart-base" x1="0" y1="' + (H - 0.5) + '" x2="' + W + '" y2="' + (H - 0.5) + '"></line>';
    return svg(parts.join('') + baseLine, o.label || '本周每天完成的件数');
  }

  /**
   * 折线图：累计值往上走。只画到今天，后面的点传 null 跳过。
   * @param {Array<number|null>} values
   */
  function line(values, opts) {
    const o = opts || {};
    const raw = Array.isArray(values) ? values : [];
    const nums = raw.map((n) => (n == null ? null : Number(n)));
    const autoMax = Math.max(1, ...nums.filter((n) => Number.isFinite(n)));
    const max = Number.isFinite(Number(o.max)) && Number(o.max) > 0 ? Number(o.max) : autoMax;
    const n = Math.max(1, nums.length - 1);
    const stepX = W / n;

    const pts = [];
    nums.forEach((v, i) => {
      if (!Number.isFinite(v)) return;
      const x = i * stepX;
      const y = H - 4 - (v / max) * (H - 10);
      pts.push([x, y]);
    });

    if (!pts.length) return svg('', o.label || '本周累计完成');

    const d = pts
      .map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1))
      .join(' ');
    const area =
      d +
      ' L' +
      pts[pts.length - 1][0].toFixed(1) +
      ' ' +
      (H - 1) +
      ' L' +
      pts[0][0].toFixed(1) +
      ' ' +
      (H - 1) +
      ' Z';

    return svg(
      '<path class="line-area" d="' + area + '"></path>' +
        '<path class="line-path" d="' + d + '"></path>' +
        pts
          .map(
            (p) =>
              '<circle class="line-dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="1.6"></circle>'
          )
          .join(''),
      o.label || '本周累计完成'
    );
  }

  /**
   * 饼图（环形）：按占比分块。空数据时画一圈灰环。
   * @param {Array<{value:number, cls?:string}>} segments
   * @param {{size?:number, label?:string}} [opts]
   */
  function donut(segments, opts) {
    const o = opts || {};
    const size = Number(o.size) || 64;
    const r = 26;
    const c = 2 * Math.PI * r;
    const list = (Array.isArray(segments) ? segments : [])
      .map((s) => ({ v: Math.max(0, Number(s && s.value) || 0), cls: (s && s.cls) || '' }))
      .filter((s) => s.v > 0);
    const total = list.reduce((sum, s) => sum + s.v, 0);
    const center = size / 2;

    let offset = 0;
    let parts = '';
    if (!total) {
      parts =
        '<circle class="donut-track" cx="' + center + '" cy="' + center + '" r="' + r + '" fill="none" stroke-width="8"></circle>';
    } else {
      list.forEach((s) => {
        const len = (s.v / total) * c;
        parts +=
          '<circle class="donut-seg ' +
          s.cls +
          '" cx="' +
          center +
          '" cy="' +
          center +
          '" r="' +
          r +
          '" fill="none" stroke-width="8" ' +
          'stroke-dasharray="' +
          len.toFixed(2) +
          ' ' +
          (c - len).toFixed(2) +
          '" stroke-dashoffset="' +
          (-offset).toFixed(2) +
          '" transform="rotate(-90 ' +
          center +
          ' ' +
          center +
          ')"></circle>';
        offset += len;
      });
    }

    return (
      '<svg class="chart-svg chart-donut" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 ' +
      size +
      ' ' +
      size +
      '" role="img" aria-label="' +
      String(o.label || '还没做的四象限占比').replace(/"/g, '') +
      '">' +
      parts +
      '</svg>'
    );
  }

  return { bar: bar, line: line, donut: donut, W: W, H: H };
});
