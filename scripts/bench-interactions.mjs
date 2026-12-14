// Interaction baseline on the lesson example. Host steps include uv and Python;
// client steps are geometry only and exclude DOM layout, paint and React commits.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { layoutFigure, renderFigureSvg } from '../shared/figure.mjs';
import { ResearchController, initialPlan } from '../host/host.mjs';

const home = await mkdtemp(join(tmpdir(), 'dshfw-bench-'));
process.env.DSH_HOME = home;
const controller = new ResearchController();
const round = (ms) => Number(ms.toFixed(1));
const summary = (times) => {
  const warm = times.length > 1 ? times.slice(1) : times;
  const sorted = [...warm].sort((a, b) => a - b);
  return {
    first: round(times[0]),
    median: round(sorted[Math.floor(sorted.length / 2)]),
    p95: round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]),
  };
};
const rows = [];
const record = (step, scope, times) =>
  rows.push({ step, scope, runs: times.length, ...summary(times) });
async function timed(fn) {
  const start = performance.now();
  const value = await fn();
  return [performance.now() - start, value];
}

try {
  const iterations = Number(process.argv[2] ?? 4);
  const importMs = [], runMs = [], exportMs = [], replayMs = [];
  for (let i = 0; i < iterations; i++) {
    const [importTime, { project }] = await timed(() => controller.dispatch('import', { example: true }));
    importMs.push(importTime);
    const plan = initialPlan(project.profiles[0]);
    const [runTime, run] = await timed(() => controller.dispatch('run', { id: project.id, plan }));
    assert.ok(run.version, '留版成功');
    runMs.push(runTime);
    await controller.dispatch('review', { id: project.id, reason: '基线测量' });
    const [exportTime, { path }] = await timed(() => controller.dispatch('export', { id: project.id }));
    exportMs.push(exportTime);
    const start = performance.now();
    execFileSync(process.execPath, ['replay.mjs'], {
      cwd: path, env: { ...process.env, PYTHONUTF8: '1' }, stdio: 'ignore',
    });
    replayMs.push(performance.now() - start);
    await rm(join(home, 'figure-workbench', 'research', project.id), { recursive: true, force: true });
  }
  record('导入示例', 'Host · uv · first 为冷启动', importMs);
  record('运行并留版', 'Host · uv · first 为冷启动', runMs);
  record('导出归档', 'Host', exportMs);
  record('从归档复算', 'node replay.mjs · 运行器缓存', replayMs);

  const groupOrder = Array.from({ length: 8 }, (_, i) => 'G' + i);
  for (const size of [1000, 10000]) {
    const samples = Array.from({ length: size }, (_, i) => ({
      sampleId: 'S' + i, group: groupOrder[i % 8], value: (i * 71) % 101, row: i + 2, excluded: false,
    }));
    const variants = [[], ['S0'], ['S1'], ['S0', 'S1']].map((exclude) => ({
      samples, exclude, groupOrder, groupStats: {}, groupColors: {}, primary: null,
      figure: { markers: {}, annotations: { S0: '拖动预览' }, labels: { S0: { dx: 40, dy: 12 } }, marginals: { side: 'right', bins: 20, show: 'count' } },
    }));
    const single = [], four = [], svg = [];
    for (let i = 0; i < 30; i++) {
      let start = performance.now();
      const layout = layoutFigure(variants[0]);
      single.push(performance.now() - start);
      start = performance.now();
      for (const variant of variants) layoutFigure(variant);
      four.push(performance.now() - start);
      start = performance.now();
      renderFigureSvg({ layout, title: '基线', subtitle: 'x · y' });
      svg.push(performance.now() - start);
    }
    record(`${size} 点 · 拖动预览重排`, 'Client geometry · 预热后', single.slice(5));
    record(`${size} 点 · 四版几何`, 'Client geometry · 预热后', four.slice(5));
    record(`${size} 点 · SVG 字符串`, 'Client geometry · 预热后', svg.slice(5));
  }
  assert.ok(rows.every((row) => row.median >= 0));
  console.table(rows);
} finally {
  await rm(home, { recursive: true, force: true });
}
