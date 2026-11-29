'use strict';

const test = require('node:test');
const assert = require('node:assert');
const charts = require('../src/today-charts');

test('柱状图：每天一根，今天高亮', () => {
  const svg = charts.bar([1, 0, 2, 3, 0, 0, 1], { highlight: 6 });
  const bars = svg.match(/<rect /g) || [];
  assert.strictEqual(bars.length, 7);
  assert.match(svg, /bar is-today/);
  assert.match(svg, /<title>日：1 件<\/title>/);
});

test('饼图：只画有值的块，空数据画灰环', () => {
  const svg = charts.donut([{ value: 2, cls: 'q0' }, { value: 1, cls: 'q1' }, { value: 0, cls: 'q2' }]);
  assert.strictEqual((svg.match(/donut-seg/g) || []).length, 2);
  assert.strictEqual((charts.donut([]).match(/donut-track/g) || []).length, 1);
});

test('折线图：跳过 null，末点落在路径里', () => {
  const svg = charts.line([1, 2, null, 4]);
  assert.match(svg, /class="line-path"/);
  assert.match(svg, /M0/);
  assert.strictEqual((svg.match(/line-dot/g) || []).length, 3);
});
