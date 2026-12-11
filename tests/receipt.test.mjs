import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deriveVersionReceipt, versionStatusLine } from '../shared/receipt.mjs';
import { evidenceSnapshot } from '../host/host.mjs';
import { ROOT } from './helpers.mjs';

const PROJECT = {
  id: 'p1',
  name: 'P1',
  evidence: [
    {
      sampleId: 'S03',
      status: 'documented',
      device: 'QC box',
      failure: 'Drift',
      source: 'QC-T05',
      recordedAt: '2025-11-03',
    },
  ],
};

function version(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'v2',
    projectId: 'p1',
    parentId: 'v1',
    kind: 'exclusion',
    title: 'exclude',
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    figure: { schemaVersion: 1, markers: {}, labels: {}, annotations: {}, exclude: ['S03'], marginals: null },
    exclude: ['S03'],
    receiptId: 'r-2',
    sampleIds: Array.from({ length: 21 }, (_, index) => `S${String(index + 4).padStart(2, '0')}`),
    scriptText: '{}',
    scriptSource: 'manual',
    model: null,
    ...overrides,
  };
}

const V1 = version({
  id: 'v1',
  parentId: null,
  kind: 'base',
  exclude: [],
  receiptId: 'r-1',
  sampleIds: Array.from({ length: 22 }, (_, index) => `S${String(index + 1).padStart(2, '0')}`),
});

function run(overrides) {
  return {
    id: 'run-1',
    at: '2026-12-11T01:00:00.000Z',
    projectId: 'p1',
    action: 'export.guarded',
    label: '',
    hookId: 'export.guarded',
    versionId: 'v2',
    details: {},
    rules: {},
    definition: { agents: 'AGENTS.md', rules: 'definitions.json', hookId: 'export.guarded' },
    ...overrides,
  };
}

test('recompute status line names the parent, the transition and the kept original', () => {
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], []);
  assert.equal(summary.statusLine, '已重算 v1→v2 · 纳入 22→21 · 原版保留');
  assert.equal(summary.included, 21);
  assert.equal(summary.receiptId, 'r-2');
});

test('an attempt id pairs guard and files-written exactly, and reports the snapshot source', () => {
  const files = run({
    id: 'run-files',
    at: '2026-12-11T01:00:00.001Z',
    action: 'export.files-written',
    details: {
      folder: '2026-12-11-export-v2',
      attemptId: 'exp-1',
      files: [{ name: 'figure.svg', sha256: 'a'.repeat(64), bytes: 120 }],
    },
  });
  const guard = run({
    id: 'run-guard',
    at: '2026-12-11T01:00:00.000Z',
    details: {
      ok: true,
      attemptId: 'exp-1',
      checks: [{ id: 'source-file', ok: true, message: 'ok', refs: [] }],
      missing: [],
      evidenceSnapshot: [{ sampleId: 'S03', record: PROJECT.evidence[0] }],
    },
  });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [files, guard]);
  assert.equal(summary.rejection, null);
  assert.equal(summary.guardPassedWithoutFiles, false);
  assert.equal(summary.pass.included, 21);
  assert.deepEqual(summary.pass.sources, ['QC-T05']);
  assert.equal(summary.pass.snapshotMissing, false);
  assert.equal(summary.pass.files[0].name, 'figure.svg');
  assert.match(summary.pass.files[0].url, /exports\/2026-12-11-export-v2\/figure\.svg$/);
});

test('a same-version files event from another attempt never counts as this export', () => {
  const files = run({
    action: 'export.files-written',
    at: '2026-12-11T01:00:00.001Z',
    details: { folder: 'other', attemptId: 'exp-2', files: [] },
  });
  const guard = run({
    details: { ok: true, attemptId: 'exp-1', evidenceSnapshot: [], checks: [], missing: [] },
  });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [files, guard]);
  assert.equal(summary.pass, null);
  assert.equal(summary.guardPassedWithoutFiles, true);
});

test('legacy events without an attempt id still associate by time', () => {
  const files = run({
    action: 'export.files-written',
    at: '2026-12-11T01:00:01.000Z',
    details: { folder: 'legacy', files: [{ name: 'manifest.json', sha256: 'b'.repeat(64), bytes: 4 }] },
  });
  const guard = run({
    details: {
      ok: true,
      missing: [],
      checks: [],
      evidenceSnapshot: [{ sampleId: 'S03', record: PROJECT.evidence[0] }],
    },
  });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [files, guard]);
  assert.equal(summary.guardPassedWithoutFiles, false);
  assert.equal(summary.pass.folder, 'legacy');
  assert.deepEqual(summary.pass.sources, ['QC-T05']);
});

test('an old export without a snapshot is not backfilled from current project evidence', () => {
  const files = run({
    action: 'export.files-written',
    at: '2026-12-11T01:00:01.000Z',
    details: { folder: 'old', attemptId: 'exp-old', files: [] },
  });
  const guard = run({
    details: { ok: true, attemptId: 'exp-old', missing: [], checks: [] },
  });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [files, guard]);
  assert.equal(summary.pass.snapshotMissing, true);
  assert.deepEqual(summary.pass.sources, []);
});

test('rejection keeps the historical sample reason and marks a missing snapshot', () => {
  const guard = run({
    details: {
      ok: false,
      missing: [
        {
          code: 'missing-evidence',
          sampleId: 'S03',
          field: '设备、故障',
          message: 'S03 缺少设备故障记录：设备、故障',
          ruleId: 'evidence-policy',
        },
      ],
      checks: [],
    },
  });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [guard]);
  assert.equal(summary.pass, null);
  assert.equal(summary.rejection.missing[0].message, 'S03 缺少设备故障记录：设备、故障');
  assert.equal(summary.rejection.snapshotMissing, true);
});

test('events from another project or another version are ignored', () => {
  const otherProject = run({ projectId: 'p2', details: { ok: false, missing: [], checks: [] } });
  const otherVersion = run({ versionId: 'v9', details: { ok: false, missing: [], checks: [] } });
  const summary = deriveVersionReceipt(PROJECT, version(), [V1, version()], [otherProject, otherVersion]);
  assert.equal(summary.rejection, null);
  assert.equal(summary.pass, null);
  assert.equal(summary.guardPassedWithoutFiles, false);
});

test('status line falls back to a plain version line without a parent', () => {
  assert.equal(versionStatusLine(version({ id: 'v7', parentId: null, kind: 'appearance', sampleIds: ['A'] }), undefined), 'v7 外观 · 纳入 1');
});

test('evidence snapshot freezes the record used at export time', () => {
  const snapshot = evidenceSnapshot(PROJECT, ['S03', 'MISSING']);
  assert.equal(snapshot[0].sampleId, 'S03');
  assert.equal(snapshot[0].record.source, 'QC-T05');
  assert.equal(snapshot[1].record, null);
});

test('the shipped source scope names both readable files', async () => {
  const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('src/shared/figure.ts'));
  assert.ok(pkg.files.includes('python'));
  const figureSource = await readFile(join(ROOT, 'src/shared/figure.ts'), 'utf8');
  assert.match(figureSource, /export function layoutFigure/);
  assert.match(figureSource, /export function renderFigureSvg/);
  const pythonSource = await readFile(join(ROOT, 'python/figure_stats.py'), 'utf8');
  assert.match(pythonSource, /def welch/);
});
