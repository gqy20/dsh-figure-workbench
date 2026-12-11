import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  activateVersion,
  buildBundle,
  computeReceipt,
  datasetPath,
  ensureSeeded,
  evaluateExport,
  loadProject,
  readDefinitions,
  readVersionRuns,
  saveVersion,
  writeExport,
} from '../host/host.mjs';
import { normalizeFigure } from '../shared/figure.mjs';
import { LESSON9, cleanupTemps } from './helpers.mjs';

function sha(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

let homeReady;

async function prepare() {
  if (homeReady !== undefined) return homeReady;
  const { tempDir } = await import('./helpers.mjs');
  const home = await tempDir('home');
  process.env.DSH_HOME = home;
  await ensureSeeded();
  homeReady = home;
  return home;
}

test.after(async () => {
  await cleanupTemps();
  delete process.env.DSH_HOME;
});

test('seeded lesson project has a real Welch receipt and excluded S03 recomputes', async () => {
  await prepare();
  const project = await loadProject('lesson9');
  assert.deepEqual(project.groupOrder, ['A', 'B', 'C']);
  assert.equal(project.dataset.sha256, sha(await readFile(LESSON9)));
  const bundle = await buildBundle('lesson9');
  assert.ok(bundle.current !== null);
  assert.equal(bundle.current.receipt.primary.p, 0.0929);
  assert.equal(bundle.current.receipt.primary.key, 'A-B');
  assert.equal(bundle.current.receipt.invalid.length, 2);
  assert.equal(bundle.current.version.sampleIds.length, 22);
  assert.equal(bundle.current.version.scriptText, JSON.stringify(bundle.current.version.figure, null, 2));

  const receipt = await computeReceipt(project, ['S03']);
  assert.equal(receipt.primary.p, 0.0002);
  assert.deepEqual(receipt.excluded, ['S03']);
  assert.equal(receipt.sampleIds.length, 21);

  const parent = bundle.current.version;
  const definitions = await readDefinitions(project);
  const figure = normalizeFigure({ ...parent.figure, exclude: ['S03'] }, project.groupOrder);
  const branch = await saveVersion(project, definitions, {
    parentId: parent.id,
    figure,
    kind: 'exclusion',
    title: '排除 S03',
    note: '测试',
    receipt,
    scriptSource: 'manual',
    model: null,
  });
  assert.equal(branch.parentId, parent.id);
  assert.deepEqual(branch.exclude, ['S03']);
  assert.deepEqual(branch.figure.exclude, ['S03']);
  assert.equal(branch.sampleIds.length, 21);
});

test('lesson export is blocked by the missing S03 evidence', async () => {
  await prepare();
  const project = await loadProject('lesson9');
  const definitions = await readDefinitions(project);
  const bundle = await buildBundle('lesson9');
  const receipt = await computeReceipt(project, ['S03']);
  const parent = bundle.current.version;
  const figure = normalizeFigure({ ...parent.figure, exclude: ['S03'] }, project.groupOrder);
  const branch = await saveVersion(project, definitions, {
    parentId: parent.id,
    figure,
    kind: 'exclusion',
    title: '排除 S03',
    note: '',
    receipt,
    scriptSource: 'manual',
    model: null,
  });
  const sourceSha256 = sha(await readFile(datasetPath(project)));
  const guard = evaluateExport({ project, definitions, version: branch, receipt, sourceSha256 });
  assert.equal(guard.ok, false);
  await assert.rejects(writeExport({ project, definitions, version: branch, receipt, guard }), { code: 'export-blocked' });
  assert.ok(guard.missing.some((item) => item.code === 'missing-evidence' && item.sampleId === 'S03'));
});

test('demo-b exclusion of R04 passes the guard and writes auditable files', async () => {
  const home = await prepare();
  const project = await loadProject('demo-b');
  const definitions = await readDefinitions(project);
  const bundle = await buildBundle('demo-b');
  assert.ok(bundle.current !== null);
  assert.ok(bundle.current.version.sampleIds.every((sampleId) => sampleId.startsWith('R')));
  assert.equal(bundle.current.receipt.primary.key, '对照-处理');

  const receipt = await computeReceipt(project, ['R04']);
  assert.deepEqual(receipt.excluded, ['R04']);
  const parent = bundle.current.version;
  const figure = normalizeFigure({ ...parent.figure, exclude: ['R04'] }, project.groupOrder);
  const branch = await saveVersion(project, definitions, {
    parentId: parent.id,
    figure,
    kind: 'exclusion',
    title: '排除 R04',
    note: '',
    receipt,
    scriptSource: 'manual',
    model: null,
  });
  const sourceSha256 = sha(await readFile(datasetPath(project)));
  const guard = evaluateExport({ project, definitions, version: branch, receipt, sourceSha256 });
  assert.equal(guard.ok, true);
  assert.equal(guard.missing.length, 0);
  assert.equal(guard.checks.find((check) => check.id === 'exclusion-evidence').ok, true);

  const result = await writeExport({ project, definitions, version: branch, receipt, guard });
  assert.equal(result.ok, true);
  const directory = join(home, 'figure-workbench', 'projects', 'demo-b', 'exports', result.folder);
  const svg = await readFile(join(directory, 'figure.svg'), 'utf8');
  assert.match(svg, /<svg /);
  assert.match(svg, /data-sample-id="R01"/);
  assert.doesNotMatch(svg, /data-sample-id="R04"/);
  assert.match(svg, /data-legend-group="对照"/);
  const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.plugin.version, pkg.version);
  assert.equal(manifest.reproduction.rendererVersion, pkg.version);
  assert.equal(manifest.reproduction.status, 'archived');
  for (const [name, hash] of Object.entries(manifest.files)) {
    assert.equal(sha(await readFile(join(directory, name))), hash, name);
  }
  assert.equal(manifest.files['figure_stats.py'], receipt.runtime.sourceSha256);
  execFileSync(process.execPath, ['replay.mjs'], { cwd: directory });
  assert.equal(await readFile(join(directory, 'replayed.svg'), 'utf8'), svg);
  const changed = { ...project, name: '改名', groupColors: {} };
  const again = await writeExport({ project: changed, definitions, version: branch, receipt, guard });
  assert.deepEqual(again.manifest.files, manifest.files);
  const { archive, ...legacy } = branch;
  const old = await writeExport({ project: changed, definitions, version: legacy, receipt, guard });
  assert.equal(old.manifest.reproduction.status, 'legacy-reconstructed');
  assert.equal(old.manifest.reproduction.archiveSha256, null);
  assert.deepEqual(manifest.samples.excluded, ['R04']);
  assert.ok(manifest.samples.included.length === receipt.sampleIds.length);
  assert.equal(manifest.project.dataset.sha256, project.dataset.sha256);
  assert.equal(manifest.checks.find((check) => check.id === 'source-file').ok, true);
  const exportedReceipt = JSON.parse(await readFile(join(directory, 'receipt.json'), 'utf8'));
  assert.equal(exportedReceipt.primary.p, receipt.primary.p);
  const csv = await readFile(join(directory, 'samples.csv'), 'utf8');
  assert.match(csv, /R04,对照,41.2,no,yes/);
});

test('reverse successive exclusions keep a canonical list and pass the receipt check', async () => {
  await prepare();
  const project = await loadProject('lesson9');
  const receipt = await computeReceipt(project, ['S16', 'S15', 'S14']);
  assert.deepEqual(receipt.excluded, ['S14', 'S15', 'S16']);
  const definitions = await readDefinitions(project);
  const version = {
    schemaVersion: 1,
    id: 'v99',
    projectId: project.id,
    parentId: 'v1',
    kind: 'exclusion',
    title: 'test',
    note: '',
    createdAt: new Date().toISOString(),
    figure: {
      schemaVersion: 1,
      markers: {},
      labels: {},
      annotations: {},
      exclude: ['S16', 'S15', 'S14'],
      marginals: null,
    },
    exclude: ['S16', 'S15', 'S14'],
    receiptId: receipt.id,
    sampleIds: receipt.sampleIds,
    scriptText: '',
    scriptSource: 'manual',
    model: null,
  };
  const guard = evaluateExport({
    project,
    definitions,
    version,
    receipt,
    sourceSha256: sha(await readFile(datasetPath(project))),
  });
  assert.equal(guard.checks.find((check) => check.id === 'receipt-exclusions').ok, true);
  assert.equal(guard.checks.find((check) => check.id === 'receipt-samples').ok, true);
});

test('projects never share data, versions or sample ids', async () => {
  await prepare();
  const lesson = await buildBundle('lesson9');
  const demo = await buildBundle('demo-b');
  assert.notEqual(lesson.project.id, demo.project.id);
  assert.ok(lesson.data.samples.every((sample) => sample.sampleId.startsWith('S')));
  assert.ok(demo.data.samples.every((sample) => sample.sampleId.startsWith('R')));
  assert.ok(lesson.versions.every((version) => version.projectId === 'lesson9'));
  assert.ok(demo.versions.every((version) => version.projectId === 'demo-b'));
});

test('an old version keeps its own receipt and export events past the recent-log cap', async () => {
  const home = await prepare();
  const lesson = await buildBundle('lesson9');
  const branch = lesson.versions.find((version) => version.id === 'v2');
  assert.ok(branch !== undefined, 'lesson v2 exists from the exclusion test');
  const project = await loadProject('lesson9');
  const logFile = join(home, 'figure-workbench', 'projects', 'lesson9', 'logs', 'runs.jsonl');
  const oldEvent = {
    id: 'run-old-export',
    at: '2026-01-01T00:00:00.000Z',
    projectId: 'lesson9',
    action: 'export.files-written',
    label: '旧导出',
    hookId: 'export.guarded',
    versionId: 'v2',
    details: { folder: 'old-folder', attemptId: 'exp-old', files: [] },
    rules: {},
    definition: { agents: 'AGENTS.md', rules: 'definitions.json', hookId: 'export.guarded' },
  };
  await appendFile(logFile, `${JSON.stringify(oldEvent)}\n`, 'utf8');
  const recompute = { ...oldEvent, action: 'figure.recomputed', versionId: branch.parentId,
    id: 'matching-parent-event', details: { receiptId: branch.receiptId } };
  await appendFile(logFile, [recompute, { ...recompute, id: 'sibling-event', details: { receiptId: 'another-receipt' } }]
    .map(entry => JSON.stringify(entry)).join('\n') + '\n', 'utf8');
  for (let index = 0; index < 130; index += 1) {
    const filler = {
      ...oldEvent,
      id: `run-filler-${index}`,
      at: new Date(Date.UTC(2026, 5, 1, 0, index % 60, index % 60)).toISOString(),
      versionId: 'v1',
      action: 'figure.recomputed',
      label: '填充',
      details: { index },
    };
    await appendFile(logFile, `${JSON.stringify(filler)}\n`, 'utf8');
  }
  const versionRuns = await readVersionRuns(project, 'v2');
  assert.ok(versionRuns.some((entry) => entry.id === 'run-old-export'));

  await activateVersion('lesson9', 'v2');
  const reopened = await buildBundle('lesson9');
  assert.equal(reopened.current.version.id, 'v2');
  assert.equal(reopened.current.receipt.primary.p, 0.0002);
  assert.ok(reopened.changeRuns.some(entry => entry.id === recompute.id));
  assert.ok(!reopened.changeRuns.some(entry => entry.id === 'sibling-event'));
  assert.equal(reopened.parentPrimary.p, 0.0929);
  assert.ok(reopened.receiptRuns.some((entry) => entry.id === 'run-old-export'));
  assert.ok(!reopened.runs.some((entry) => entry.id === 'run-old-export'), 'recent project log no longer contains it');
});
