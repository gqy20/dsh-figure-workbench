import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExport } from '../host/host.mjs';

const SHA = 'a'.repeat(64);

function project(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'p-test',
    name: 'Test',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    mapping: { sampleId: 'id', group: 'g', value: 'v' },
    groupOrder: ['A', 'B'],
    groupColors: { A: '#111111', B: '#222222' },
    primaryPair: ['A', 'B'],
    requirements: { guard: 'strict', evidenceFields: ['device', 'failure'], minEvidenceChars: 2 },
    evidence: [
      {
        sampleId: 'S03',
        status: 'documented',
        device: 'Box 3',
        failure: 'Drift',
        source: 'Log',
        recordedAt: '2025-11-03',
      },
    ],
    dataset: { name: 'x.csv', storedPath: 'source/x.csv', sha256: SHA, bytes: 10, importedAt: '', columns: ['id', 'g', 'v'] },
    definitions: { agents: 'AGENTS.md', rules: 'definitions.json' },
    ...overrides,
  };
}

function receipt(overrides = {}) {
  return {
    id: 'r-1',
    projectId: 'p-test',
    createdAt: '',
    inputName: 'x.csv',
    inputSha256: SHA,
    inputPath: '',
    scriptVersion: '1.1.0',
    sampleIds: ['S01', 'S02'],
    excluded: ['S03'],
    groupOrder: ['A', 'B'],
    groupStats: {},
    pairs: {},
    primary: null,
    invalid: [],
    effective: { samples: 2, groups: 2, excluded: 1, invalid: 0 },
    samples: [
      { sampleId: 'S01', group: 'A', value: 1, row: 2, excluded: false },
      { sampleId: 'S02', group: 'B', value: 2, row: 3, excluded: false },
      { sampleId: 'S03', group: 'A', value: 9, row: 4, excluded: true },
    ],
    ...overrides,
  };
}

function version(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'v2',
    projectId: 'p-test',
    parentId: 'v1',
    kind: 'exclusion',
    title: 'exclude',
    note: '',
    createdAt: '',
    figure: { schemaVersion: 1, markers: { A: 'circle', B: 'circle' }, labels: {}, annotations: {}, exclude: ['S03'], marginals: null },
    exclude: ['S03'],
    receiptId: 'r-1',
    sampleIds: ['S01', 'S02'],
    scriptText: '',
    scriptSource: 'manual',
    model: null,
    ...overrides,
  };
}

function definitions() {
  return {
    agentsMd: '',
    rules: [
      { id: 'original-table', label: 'source', value: 'read only', note: '' },
      { id: 'recompute-on-exclusion', label: 'recompute', value: 'always', note: '' },
      { id: 'evidence-policy', label: 'evidence', value: 'documented', note: '' },
      { id: 'version-policy', label: 'versions', value: 'one', note: '' },
      { id: 'script-policy', label: 'script', value: 'declarative', note: '' },
    ],
    hooks: [],
    sources: { agents: 'AGENTS.md', definitions: 'definitions.json' },
  };
}

function evaluate(overrides = {}) {
  return evaluateExport({
    project: project(overrides.project),
    definitions: definitions(),
    version: version(overrides.version),
    receipt: 'receipt' in overrides ? overrides.receipt : receipt(overrides.receiptOverrides),
    sourceSha256: 'sourceSha256' in overrides ? overrides.sourceSha256 : SHA,
  });
}

test('documented evidence and matching receipts pass', () => {
  const result = evaluate();
  assert.equal(result.ok, true);
  assert.equal(result.missing.length, 0);
  assert.equal(result.checks.find((check) => check.id === 'source-file').ok, true);
});

test('missing evidence blocks the export and names the rule', () => {
  const result = evaluate({
    project: {
      evidence: [
        { sampleId: 'S03', status: 'missing', device: '', failure: '', source: '', recordedAt: '' },
      ],
    },
  });
  assert.equal(result.ok, false);
  assert.ok(result.missing.some((item) => item.code === 'missing-evidence' && item.sampleId === 'S03'));
  assert.ok(result.missing.every((item) => item.code !== 'missing-evidence' || item.ruleId === 'evidence-policy'));
});

test('a changed source file blocks the export even when history still matches', () => {
  const result = evaluate({ sourceSha256: 'b'.repeat(64) });
  assert.equal(result.ok, false);
  assert.ok(result.missing.some((item) => item.code === 'source-changed'));
  assert.equal(result.checks.find((check) => check.id === 'source-file').ok, false);
});

test('an unreadable source file blocks the export', () => {
  const result = evaluate({ sourceSha256: undefined });
  assert.equal(result.ok, false);
  assert.ok(result.missing.some((item) => item.code === 'source-changed'));
});

test('reversed successive exclusions compare as one canonical set', () => {
  const result = evaluate({
    version: { exclude: ['S05', 'S03', 'S04'], figure: { ...version().figure, exclude: ['S05', 'S03', 'S04'] } },
    receiptOverrides: { excluded: ['S03', 'S04', 'S05'] },
    project: {
      evidence: ['S03', 'S04', 'S05'].map((sampleId) => ({
        sampleId,
        status: 'documented',
        device: 'Box',
        failure: 'Drift',
        source: 'Log',
        recordedAt: '2025-11-03',
      })),
    },
  });
  assert.equal(result.checks.find((check) => check.id === 'receipt-exclusions').ok, true);
});

test('a missing receipt stops at the receipt check', () => {
  const result = evaluate({ receipt: undefined });
  assert.equal(result.ok, false);
  assert.ok(result.missing.some((item) => item.code === 'receipt-missing'));
});

test('unknown samples are rejected', () => {
  const result = evaluate({ version: { sampleIds: ['S99'] } });
  assert.equal(result.ok, false);
  assert.ok(result.missing.some((item) => item.code === 'unknown-sample'));
});
