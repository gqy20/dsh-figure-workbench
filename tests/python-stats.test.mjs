import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DEMO_B,
  LESSON9,
  cleanupTemps,
  lesson9Bytes,
  parseLesson9,
  runStats,
  tempDir,
} from './helpers.mjs';

const MAPPING = { sampleId: 'sample_id', group: 'group', value: 'value' };

function sha(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

test.after(async () => {
  await cleanupTemps();
});

test('lesson nine baseline: p=0.0929, bad records skipped, source hash unchanged', async () => {
  const before = await lesson9Bytes();
  const report = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['A', 'B'],
  });
  const after = await lesson9Bytes();
  assert.equal(report.ok, true);
  assert.equal(report.input.sha256, sha(before));
  assert.equal(report.input.sha256, sha(after));
  assert.equal(report.effective.samples, 22);
  assert.deepEqual(
    report.invalid.map((record) => [record.sampleId, record.reason]),
    [
      ['S07', 'missing_value'],
      ['S19', 'non_numeric'],
    ],
  );
  assert.equal(report.primary.key, 'A-B');
  assert.equal(report.primary.n1, 7);
  assert.equal(report.primary.n2, 8);
  assert.equal(report.primary.p, 0.0929);
  assert.equal(report.pairs['A-B'].p, 0.0929);
});

test('means match the independent table read', async () => {
  const text = await readFile(LESSON9, 'utf8');
  const rows = parseLesson9(text);
  const expected = new Map();
  for (const group of ['A', 'B', 'C']) {
    const values = rows
      .filter((row) => row.group === group && row.value.trim() !== '' && Number.isFinite(Number(row.value)))
      .map((row) => Number(row.value));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    expected.set(group, Math.round(mean * 100) / 100);
  }
  const report = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['A', 'B'],
  });
  for (const group of ['A', 'B', 'C']) {
    assert.equal(report.groups[group].mean, expected.get(group), `group ${group} mean`);
  }
});

test('excluding S03 recomputes A-B to 0.0002, and the original stays 0.0929', async () => {
  const full = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['A', 'B'],
  });
  const dropped = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: ['S03'],
    primaryPair: ['A', 'B'],
  });
  assert.equal(full.pairs['A-B'].p, 0.0929);
  assert.equal(dropped.pairs['A-B'].p, 0.0002);
  assert.deepEqual(dropped.dropped, ['S03']);
  assert.equal(dropped.groups.A.n, 6);
  assert.equal(dropped.groups.B.n, 8);
  assert.equal(dropped.input.sha256, full.input.sha256);
});

test('reversed primary pair reports its own direction, n and p', async () => {
  const report = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['B', 'A'],
  });
  assert.equal(report.primary.key, 'B-A');
  assert.equal(report.primary.n1, 8);
  assert.equal(report.primary.n2, 7);
  assert.equal(report.primary.p, 0.0929);
  assert.ok(report.primary.t > 0);
});

test('successive exclusions in reverse order keep one canonical source-order list', async () => {
  const report = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: ['S16', 'S15', 'S14'],
    primaryPair: ['A', 'B'],
  });
  assert.deepEqual(report.dropped, ['S14', 'S15', 'S16']);
  assert.equal(report.groups.B.n, 5);
});

test('normal scale changes do not change the Welch p value', async () => {
  const directory = await tempDir('scale');
  const text = await readFile(LESSON9, 'utf8');
  const lines = text.split(/\r?\n/);
  const scaled = lines.map((line, index) => {
    if (index === 0) return line;
    const cells = line.split(',');
    if (cells.length === 3 && Number.isFinite(Number(cells[2])) && cells[2].trim() !== '') {
      cells[2] = String(Number(cells[2]) * 10);
    }
    return cells.join(',');
  });
  const path = join(directory, 'lesson9-scaled.csv');
  await writeFile(path, scaled.join('\n'), 'utf8');
  const base = await runStats({
    input: LESSON9,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['A', 'B'],
  });
  const scaledReport = await runStats({
    input: path,
    mapping: MAPPING,
    groups: ['A', 'B', 'C'],
    exclude: [],
    primaryPair: ['A', 'B'],
  });
  assert.equal(scaledReport.pairs['A-B'].p, base.pairs['A-B'].p);
  assert.ok(Math.abs(scaledReport.groups.A.sd - base.groups.A.sd * 10) < 0.1);
});

test('a very small common scale keeps the Welch p value', async () => {
  const directory = await tempDir('tiny');
  const path = join(directory, 'tiny.csv');
  await writeFile(
    path,
    [
      'sample_id,group,value',
      'A1,P,1e-14',
      'A2,P,2e-14',
      'A3,P,4e-14',
      'A4,P,6e-14',
      'B1,Q,2e-14',
      'B2,Q,3e-14',
      'B3,Q,5e-14',
      'B4,Q,6e-14',
    ].join('\n'),
    'utf8',
  );
  const report = await runStats({
    input: path,
    mapping: MAPPING,
    groups: ['P', 'Q'],
    exclude: [],
    primaryPair: ['P', 'Q'],
  });
  assert.equal(report.primary.p, 0.6209);
  assert.equal(report.primary.reason, null);
});

test('two constant groups report zero standard error and p not computable', async () => {
  const directory = await tempDir('constant');
  const path = join(directory, 'constant.csv');
  await writeFile(
    path,
    ['sample_id,group,value', 'X1,P,5', 'X2,P,5', 'X3,P,5', 'Y1,Q,8', 'Y2,Q,8', 'Y3,Q,8'].join('\n'),
    'utf8',
  );
  const report = await runStats({
    input: path,
    mapping: MAPPING,
    groups: ['P', 'Q'],
    exclude: [],
    primaryPair: ['P', 'Q'],
  });
  assert.equal(report.primary.p, null);
  assert.equal(report.primary.reason, 'zero-standard-error');
  assert.equal(report.primary.stars, '无法计算');
  assert.match(report.primary.note, /标准误为 0/);
  assert.equal(report.pairs['P-Q'].p, null);
});

test('a second table with different columns, groups and sample ids works unchanged', async () => {
  const report = await runStats({
    input: DEMO_B,
    mapping: { sampleId: 'record', group: 'cohort', value: 'score' },
    groups: [],
    exclude: [],
    primaryPair: ['对照', '处理'],
  });
  assert.equal(report.ok, true);
  assert.deepEqual(report.groupOrder, ['对照', '处理', '空白']);
  assert.equal(report.input.header.join(','), 'record,cohort,score,station');
  assert.deepEqual(
    report.invalid.map((record) => [record.sampleId, record.reason]),
    [['R18', 'missing_value']],
  );
  assert.equal(report.groups['对照'].n, 8);
  assert.equal(report.groups['处理'].n, 8);
  assert.equal(report.primary.key, '对照-处理');
  assert.ok(report.primary.p !== null);
});

test('a missing mapped column fails honestly', async () => {
  const report = await runStats({
    input: LESSON9,
    mapping: { sampleId: 'sample_id', group: 'cohort', value: 'value' },
    groups: [],
    exclude: [],
    primaryPair: null,
  });
  assert.equal(report.ok, false);
  assert.equal(report.error.code, 'missing-column');
});
