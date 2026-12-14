import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [previous, candidate] = process.argv.slice(2);
if (!previous || !candidate) throw Error('用法：node scripts/check-upgrade.mjs <旧版包目录> <候选包目录>');
const load = (dir) => import(pathToFileURL(resolve(dir, 'host/host.mjs')));
const [older, newer] = await Promise.all([load(previous), load(candidate)]);
const home = await mkdtemp(join(tmpdir(), 'dshfw-upgrade-'));
process.env.DSH_HOME = home;
const source = (name, text) => ({ name, data: Buffer.from(text).toString('base64') });

try {
  const oldController = new older.ResearchController();
  const currentController = new newer.ResearchController();
  const { project } = await oldController.dispatch('import', {
    files: [source('measurements.csv', 'sample,group,value\nS01,A,1\nS02,B,2\nS03,A,\n')],
  });
  const id = project.id;
  const policy = { ...project.policy, instructions: '来源：脱敏兼容性测试', rules: '原始值以 mg 记录' };
  const reason = 'S03 原始记录缺少测量值';
  await oldController.dispatch('rules', { id, policy });
  const first = await oldController.dispatch('run', { id, plan: older.initialPlan(project.profiles[0]) });
  const version = first.version.id;
  await oldController.dispatch('review', { id, version, reason });
  const before = await oldController.dispatch('view', { id, version });
  const after = await currentController.dispatch('view', { id, version });
  assert.deepEqual(after.version, before.version);
  assert.deepEqual(after.output, before.output);
  assert.deepEqual(after.project.policy, policy);
  assert.equal(after.review, reason);
  const { path } = await currentController.dispatch('export', { id, version });
  const archive = join(path, 'result.json');
  const result = await readFile(archive);
  execFileSync('uv', ['run', '--locked', 'research.py'], { cwd: path, env: { ...process.env, PYTHONUTF8: '1' } });
  assert.deepEqual(await readFile(archive), result);
  const reused = await currentController.dispatch('reuse', {
    id,
    version,
    files: [source('next.csv', 'sample,group,value\nN01,A,5\nN02,B,7\n')],
  });
  assert.notEqual(reused.project.id, id);
  assert.equal(reused.version?.validation.recipe?.project, id);
  assert.equal(reused.output.points.length, 2);
  assert.deepEqual(reused.project.policy, policy);
  assert.equal(reused.review, undefined);
  console.log('升级核对通过：历史规则与复核、原始数据复算、换数据复用');
} finally {
  await rm(home, { recursive: true, force: true });
}
