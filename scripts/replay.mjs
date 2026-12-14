// Rebuild in a fresh directory. Never depend on, or overwrite, archived stage outputs.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const root = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'figure-verify-'));
const hash = (data) => createHash('sha256').update(data).digest('hex');
const { version: v, files } = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
function archived(file) {
  const data = readFileSync(join(root, file));
  assert.equal(hash(data), v.hashes[file] ?? files[Number(file.slice(6))]?.sha256, file + ' 指纹不符');
  return data;
}
const run = (cmd, args) =>
  execFileSync(cmd, args, {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 16000000,
    env: { ...process.env, PYTHONUTF8: '1', MPLBACKEND: 'Agg' },
  });
const pythonArgs = v.python ? ['--python', v.python] : [];
try {
  if (v.python) {
    try {
      run('uv', ['python', 'find', v.python]);
    } catch {
      throw Error(`缺少归档要求的 Python ${v.python}，请先运行 uv python install ${v.python}`);
    }
  }
  for (const file of Object.keys(v.hashes)) archived(file);
  for (const file of [
    'request.json',
    'research.py',
    'research.py.lock',
    '.python-version',
    'figure_stats.py',
    'welch-request.json',
    'renderer.mjs',
    'render.mjs',
    ...files.map((_, i) => 'input-' + i),
  ]) {
    if (file === '.python-version' && !v.hashes[file]) continue;
    writeFileSync(join(dir, file), archived(file));
  }
  const verify = (file) =>
    assert.equal(hash(readFileSync(join(dir, file))), v.hashes[file], file + ' 重算不一致');
  run('uv', ['run', '--locked', ...pythonArgs, 'research.py']);
  for (const f of ['table.json', 'clean.csv', 'analysis.json', 'welch.csv']) verify(f);
  const report = JSON.parse(
    run('uv', [
      'run',
      '--no-project',
      ...pythonArgs,
      'python',
      'figure_stats.py',
      '--request',
      'welch-request.json',
    ]),
  );
  const { generatedAt, runtime, ...stats } = report;
  const { generatedAt: _, runtime: __, ...expected } = JSON.parse(archived('statistics.json'));
  assert.deepEqual(stats, expected, '统计结果与留版不一致');
  writeFileSync(join(dir, 'statistics.json'), JSON.stringify(report));
  const verdict = JSON.parse(run('uv', ['run', '--locked', ...pythonArgs, 'research.py', 'check']));
  assert.equal(verdict, true, '当前规则未通过');
  assert.equal(verdict, v.verdict, '复算规则结果不同');
  const receipt = JSON.parse(archived('receipt.json'));
  assert.deepEqual(receipt.primary, report.primary);
  assert.deepEqual(receipt.groupStats, report.groups);
  assert.deepEqual(report.pairs, receipt.pairs);
  assert.deepEqual(report.groupOrder, receipt.groupOrder);
  assert.deepEqual(
    report.samples.filter((s) => !receipt.excluded.includes(s.sampleId)).map((s) => s.sampleId),
    receipt.sampleIds,
  );
  const { config, options } = JSON.parse(archived('layout.json'));
  const rows = JSON.parse(archived('table.json'));
  const samples = report.samples.map((s) => ({
    ...s,
    row: rows[s.row - 2].row,
    excluded: receipt.excluded.includes(s.sampleId),
  }));
  assert.deepEqual(samples, receipt.samples);
  writeFileSync(
    join(dir, 'layout.json'),
    JSON.stringify({
      config: { ...config, samples, groupStats: report.groups, primary: report.primary },
      options,
    }),
  );
  run(process.execPath, ['render.mjs']);
  verify('figure.svg');
  console.log('原件、清洗表、纳入清单、分析结果和 SVG 一致');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
