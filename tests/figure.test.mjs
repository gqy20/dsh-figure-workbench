import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diffLines,
  evidenceProblems,
  figureDomain,
  layoutFigure,
  mergeDomains,
  normalizeFigure,
  renderFigureSvg,
  validateScriptPatch,
} from '../shared/figure.mjs';

const SAMPLES = [
  { sampleId: 'S01', group: 'A', value: 10, row: 2, excluded: false },
  { sampleId: 'S02', group: 'A', value: 12, row: 3, excluded: false },
  { sampleId: 'S03', group: 'B', value: 15, row: 4, excluded: false },
  { sampleId: 'S04', group: 'B', value: 11, row: 5, excluded: false },
  { sampleId: 'S05', group: 'C', value: 9, row: 6, excluded: false },
  { sampleId: 'S06', group: 'C', value: 13, row: 7, excluded: false },
];
const STATS = {
  A: { n: 2, mean: 11, sd: 1.41, min: 10, max: 12, constant: false },
  B: { n: 2, mean: 13, sd: 2.83, min: 11, max: 15, constant: false },
  C: { n: 2, mean: 11, sd: 2.83, min: 9, max: 13, constant: false },
};
const PRIMARY = {
  key: 'A-B',
  n1: 2,
  n2: 2,
  t: -1.2,
  df: 1.8,
  p: 0.3613,
  stars: '无',
  test: 'welch',
  reason: null,
  degenerate: null,
};
const FIGURE = {
  schemaVersion: 1,
  markers: { A: 'circle', B: 'triangle-open', C: 'square' },
  labels: { S01: { dx: 12, dy: -16 } },
  annotations: { S01: 'S01' },
  exclude: [],
  marginals: { side: 'right', bins: 6, show: 'count' },
};

test('marginal distributions are binned per group on one shared range', () => {
  const layout = layoutFigure({
    samples: SAMPLES,
    exclude: [],
    groupOrder: ['A', 'B', 'C'],
    groupColors: { A: '#111111', B: '#222222', C: '#333333' },
    figure: FIGURE,
    groupStats: STATS,
    primary: PRIMARY,
  });
  assert.equal(layout.marginal.groups.length, 3);
  for (const panel of layout.marginal.groups) {
    assert.equal(panel.bars.length, 6);
    const total = panel.bars.reduce((sum, bar) => sum + bar.count, 0);
    assert.equal(total, panel.n, `group ${panel.group} counts`);
    assert.equal(panel.bars[0].from, layout.yDomain.min);
    assert.equal(panel.bars.at(-1).to, layout.yDomain.max);
  }
  const edges = layout.marginal.groups.map((panel) => panel.bars.map((bar) => `${bar.from.toFixed(6)}-${bar.to.toFixed(6)}`));
  assert.deepEqual(edges[0], edges[1]);
  assert.deepEqual(edges[1], edges[2]);
});

test('per-group panels keep their identity colour', () => {
  const layout = layoutFigure({
    samples: SAMPLES,
    exclude: [],
    groupOrder: ['A', 'B', 'C'],
    groupColors: { A: '#111111', B: '#222222', C: '#333333' },
    figure: FIGURE,
    groupStats: STATS,
    primary: PRIMARY,
  });
  assert.deepEqual(
    layout.marginal.groups.map((panel) => panel.color),
    ['#111111', '#222222', '#333333'],
  );
});

test('SVG export contains real points, the p value and marginal panels', () => {
  const layout = layoutFigure({
    samples: SAMPLES,
    exclude: [],
    groupOrder: ['A', 'B', 'C'],
    groupColors: { A: '#111111', B: '#222222', C: '#333333' },
    figure: FIGURE,
    groupStats: STATS,
    primary: PRIMARY,
  });
  const svg = renderFigureSvg({ layout, title: 'Test figure', subtitle: 'v1' });
  assert.match(svg, /<svg /);
  assert.match(svg, /data-sample-id="S01"/);
  assert.match(svg, /data-sample-id="S03"/);
  assert.match(svg, /p = 0\.3613/);
  assert.match(svg, /data-group="A" data-count=/);
  assert.match(svg, /边际分布（按组 · 计数）/);
});

test('declarative scripts accept appearance and marginals, reject sample-set and code', () => {
  const ok = validateScriptPatch(
    { marginals: { side: 'right', bins: 8, show: 'density' }, markers: { A: 'diamond' } },
    ['A', 'B', 'C'],
    ['S01', 'S02'],
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.value.marginals.bins, 8);
  assert.equal(ok.value.markers.A, 'diamond');

  const withExclude = validateScriptPatch({ exclude: ['S03'] }, ['A', 'B', 'C'], ['S01']);
  assert.equal(withExclude.ok, false);
  assert.match(withExclude.errors.join(' '), /exclude/);

  const badGroup = validateScriptPatch({ markers: { Z: 'circle' } }, ['A'], ['S01']);
  assert.equal(badGroup.ok, false);

  const badBins = validateScriptPatch({ marginals: { side: 'right', bins: 2, show: 'count' } }, ['A'], ['S01']);
  assert.equal(badBins.ok, false);

  const code = validateScriptPatch({ python: 'print(1)' }, ['A'], ['S01']);
  assert.equal(code.ok, false);
});

test('figure state is normalised and clamped', () => {
  const figure = normalizeFigure(
    {
      markers: { A: 'nope', B: 'triangle-open' },
      labels: { S01: { dx: 999, dy: -999 } },
      annotations: { S01: '  hello  ' },
      exclude: ['S03', 'S03'],
      marginals: { side: 'left', bins: 99, show: 'count' },
    },
    ['A', 'B', 'C'],
  );
  assert.equal(figure.markers.A, 'circle');
  assert.equal(figure.markers.B, 'triangle-open');
  assert.deepEqual(figure.labels.S01, { dx: 240, dy: -200 });
  assert.equal(figure.annotations.S01, 'hello');
  assert.deepEqual(figure.exclude, ['S03']);
  assert.equal(figure.marginals, null);
});

test('diff reports added and removed lines', () => {
  const diff = diffLines('{"a":1}\n{"b":2}', '{"a":1}\n{"b":3}');
  assert.ok(diff.some((line) => line.kind === 'remove' && line.text === '{"b":2}'));
  assert.ok(diff.some((line) => line.kind === 'add' && line.text === '{"b":3}'));
  assert.equal(diff.filter((line) => line.kind === 'same').length, 1);
  assert.equal(diff[0].kind, 'same');
  assert.equal(diff[0].text, '{"a":1}');
});

test('shared comparison domains cover both branches', () => {
  const left = figureDomain(SAMPLES, []);
  const right = figureDomain(SAMPLES, ['S03']);
  const merged = mergeDomains([left, right]);
  assert.ok(merged.min <= left.min);
  assert.ok(merged.max >= left.max);
});

test('evidence guard needs documented fields', () => {
  const requirements = { guard: 'strict', evidenceFields: ['device', 'failure'], minEvidenceChars: 2 };
  assert.equal(evidenceProblems(undefined, requirements).length, 1);
  assert.ok(
    evidenceProblems(
      { sampleId: 'S03', status: 'missing', device: '', failure: '', source: '', recordedAt: '' },
      requirements,
    ).length >= 2,
  );
  assert.deepEqual(
    evidenceProblems(
      { sampleId: 'S03', status: 'documented', device: 'Box', failure: 'Drift', source: '', recordedAt: '' },
      requirements,
    ),
    [],
  );
});

test('line comparison preserves both inputs, line numbers and shared ends for large edits', () => {
  for (const size of [3, 12000]) {
    const lines = (prefix) => ['start', ...Array.from({length: size}, (_, i) => prefix + i), 'end'];
    const a = lines('a'), b = lines('b');
    b.splice(2, 1, 'a1', 'extra');
    const result = diffLines(a.join('\n'), b.join('\n'));
    assert.equal(result[0].kind, 'same');
    assert.equal(result.at(-1).kind, 'same');
    if (size === 3) assert.ok(result.some(row => row.kind === 'same' && row.text === 'a1'));
    for (const [side, input] of [['left', a], ['right', b]]) {
      const rows = result.filter(row => row[side] !== null);
      assert.deepEqual(rows.map(row => row.text), input);
      assert.ok(rows.every((row, i) => row[side] === i + 1));
    }
  }
});

test('histogram counts only included samples, including the upper endpoint', () => {
  const layout = layoutFigure({
    samples: SAMPLES, exclude: ['S01', 'S06', 'S05'], groupOrder: ['A', 'B', 'C'],
    groupColors: {}, figure: FIGURE, groupStats: STATS, primary: PRIMARY,
    yDomain: {min: 9, max: 15},
  });
  assert.deepEqual(layout.marginal.groups.map(g => g.bars.reduce((n,b) => n+b.count, 0)), [1,2,0]);
});
