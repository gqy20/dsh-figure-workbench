import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { layoutFigure } from '../shared/figure.mjs';

const baseline = process.argv[2] && (await import(pathToFileURL(resolve(process.argv[2])))).layoutFigure;
for (const size of [1000, 10000]) {
  const groupOrder = Array.from({length: 8}, (_, i) => 'G' + i);
  const input = {
    samples: Array.from({length: size}, (_, i) => ({
      sampleId: 'S' + i, group: groupOrder[i % 8], value: (i * 71) % 101, row: i + 2, excluded: false,
    })),
    exclude: ['S0', 'S1'], groupOrder, groupStats: {}, groupColors: {}, primary: null,
    figure: {markers: {}, annotations: {}, labels: {}, marginals: {side: 'right', bins: 20, show: 'count'}},
  };
  const layout = layoutFigure(input);
  assert.equal(layout.points.length, size);
  assert.equal(layout.marginal.groups.reduce((n, group) => n + group.n, 0), size - 2);
  if (baseline) assert.deepEqual(layout, baseline(input));
  const variants = baseline ? [baseline, layoutFigure] : [layoutFigure];
  const timings = new Map(variants.map(fn => [fn, []]));
  for (let i = 0; i < 40; i++) {
    for (const fn of variants.reverse()) {
      const start = performance.now();
      fn(input);
      if (i >= 9) timings.get(fn).push(performance.now() - start);
    }
  }
  for (const [fn, times] of timings) {
    times.sort((a,b) => a - b);
    console.log(size, fn === layoutFigure ? 'current' : 'baseline', 'median ms', times[15].toFixed(3));
  }
}
