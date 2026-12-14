import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, rm, readdir, appendFile, mkdtemp, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentBridge, ResearchController, initialPlan, loadManifest, persist } from '../host/host.mjs';

const home = await mkdtemp(join(tmpdir(), 'figure-storage-'));
process.env.DSH_HOME = home;
test.after(async () => {
  await rm(home, { recursive: true, force: true });
});
const encode = (name, data) => ({ name, data: Buffer.from(data).toString('base64') });
const root = (id) => join(home, 'figure-workbench', 'research', id);
const windowA = new ResearchController(new AgentBridge());
const windowB = new ResearchController(new AgentBridge());
const csv = 'sample,group,value\nS01,A,1\nS02,B,2\nS03,A,3\n';

async function importProject(controller) {
  const { project } = await controller.dispatch('import', { files: [encode('storage.csv', csv)] });
  return project;
}

test('a torn manifest restores the last complete version and the journal tolerates a partial line', async () => {
  const p = await importProject(windowA);
  const dir = root(p.id);
  const manifestPath = join(dir, 'project.json');
  const complete = await readFile(manifestPath, 'utf8');
  await writeFile(join(dir, 'project.prev.json'), complete);
  await writeFile(manifestPath, complete.slice(0, Math.floor(complete.length / 2)));
  await appendFile(join(dir, 'events.jsonl'), '{"time":"20');
  const view = await windowA.dispatch('view', { id: p.id });
  assert.equal(view.project.id, p.id);
  assert.ok(view.log.length >= 2);
  assert.ok(view.log.every((entry) => entry.event && entry.time));

  await windowA.dispatch('rules', { id: p.id, policy: view.project.policy });
  assert.equal(JSON.parse(await readFile(manifestPath, 'utf8')).id, p.id);
  assert.equal(await readFile(join(dir, 'project.prev.json'), 'utf8'), complete);
});

test('a corrupt manifest without a backup fails with a clear reason and stays out of the project list', async () => {
  const p = await importProject(windowA);
  await writeFile(join(root(p.id), 'project.json'), '{ broken');
  await assert.rejects(windowA.dispatch('view', { id: p.id }), /损坏/);
  const { projects } = await windowA.dispatch('view', { id: '' });
  assert.ok(!projects.some((item) => item.id === p.id));
});

test('two windows on one project: the stale window is rejected, never silently overwrites', async () => {
  const p = await importProject(windowA);
  const stale = await windowA.dispatch('view', { id: p.id });
  const fresh = await windowB.dispatch('view', { id: p.id });
  await windowB.dispatch('rules', {
    id: p.id,
    policy: { ...fresh.project.policy, check: 'True' },
  });
  await assert.rejects(
    windowA.dispatch('rules', {
      id: p.id,
      editToken: stale.editToken,
      policy: { ...stale.project.policy, check: '"stale" if dropped else True' },
    }),
    /其他窗口/,
  );
  const after = await windowB.dispatch('view', { id: p.id });
  assert.equal(after.project.policy.check, 'True');
  const reopened = await windowA.dispatch('view', { id: p.id });
  await windowA.dispatch('rules', {
    id: p.id,
    policy: { ...reopened.project.policy, check: 'True' },
  });
});

test('a failed save during analysis rolls the new version back and keeps the last complete one', async () => {
  const p = await importProject(windowA);
  const plan = initialPlan(p.profiles[0]);
  const first = await windowA.dispatch('run', { id: p.id, plan });
  assert.equal(first.version.id, 'v1');
  const plan2 = { ...plan, title: plan.title + '（复算）' };

  // Block the backup write so persist fails after the version directory exists.
  const blocker = join(root(p.id), 'project.prev.json');
  await rm(blocker);
  await mkdir(blocker);
  await assert.rejects(windowA.dispatch('run', { id: p.id, plan: plan2 }), { code: /EISDIR|EPERM|EEXIST/ });
  const names = await readdir(root(p.id));
  assert.ok(!names.includes('v2'));
  assert.ok(!names.some((name) => name.startsWith('staging-')));
  const intact = await windowA.dispatch('view', { id: p.id });
  assert.equal(intact.project.versions.length, 1);
  assert.equal(intact.version.id, 'v1');

  await rm(blocker, { recursive: true });
  const retried = await windowA.dispatch('run', { id: p.id, plan: plan2 });
  assert.equal(retried.version.id, 'v2');
});

test('a stale in-memory project cannot publish over another window save', async () => {
  const p = await importProject(windowA);
  const plan = initialPlan(p.profiles[0]);
  await windowA.dispatch('run', { id: p.id, plan });
  const stale = await loadManifest(p.id);
  const fresh = await windowB.dispatch('view', { id: p.id });
  await windowB.dispatch('rules', {
    id: p.id,
    policy: { ...fresh.project.policy, check: 'True' },
  });
  await assert.rejects(persist(stale), /其他窗口/);
  const intact = await windowB.dispatch('view', { id: p.id });
  assert.equal(intact.project.versions.length, 1);
  assert.equal(intact.project.policy.check, 'True');
});

test('simultaneous writers cannot both commit from the same manifest', async () => {
  const project = await importProject(windowA);
  const [first, second] = await Promise.all([loadManifest(project.id), loadManifest(project.id)]);
  first.name = '窗口一';
  second.name = '窗口二';
  const results = await Promise.allSettled([persist(first), persist(second)]);
  const committed = results.filter((result) => result.status === 'fulfilled');
  assert.ok(committed.length <= 1);
  for (const result of results.filter((result) => result.status === 'rejected'))
    assert.match(result.reason.message, /其他窗口/);
  const after = await loadManifest(project.id);
  assert.ok(committed.length ? [first.name, second.name].includes(after.name) : after.name === project.name);
});

test('a second process cannot save while a writer is live and can retry after it exits', async () => {
  const project = await importProject(windowA);
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true });
  const exited = once(child, 'exit');
  try {
    await mkdir(join(root(project.id), 'project.writer-' + child.pid + '-' + 'a'.repeat(32)));
    const snapshot = await loadManifest(project.id);
    snapshot.name = '重试写入';
    await assert.rejects(persist(snapshot), /其他窗口/);
    child.kill();
    await exited;
    await persist(snapshot);
    assert.equal((await loadManifest(project.id)).name, snapshot.name);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  }
});

test('an interrupted rule save keeps the last rules visible and can be retried', async () => {
  const project = await importProject(windowA);
  const dir = root(project.id);
  const manifest = await readFile(join(dir, 'project.json'));
  const rule = 'workspace/rules/analysis.md';
  const pending = {
    base: createHash('sha256').update(manifest).digest('hex'),
    next: 'interrupted',
    files: [{ name: rule, text: project.policy.rules }],
  };
  await writeFile(join(dir, 'project.pending.json'), JSON.stringify(pending));
  await writeFile(join(dir, rule), '未提交的规则');
  const reopened = await windowB.dispatch('view', { id: project.id });
  assert.equal(reopened.project.policy.rules, project.policy.rules);
  const saved = await windowB.dispatch('rules', {
    id: project.id,
    editToken: reopened.editToken,
    policy: { ...reopened.project.policy, rules: '重新核对后的规则' },
  });
  assert.equal(saved.project.policy.rules, '重新核对后的规则');
  assert.equal(await readFile(join(dir, rule), 'utf8'), saved.project.policy.rules);
  assert.ok(!(await readdir(dir)).includes('project.pending.json'));
});

test('a project migrates to another DSH_HOME with rules, version and replay', async () => {
  const p = await importProject(windowA);
  const view = await windowA.dispatch('view', { id: p.id });
  await windowA.dispatch('rules', {
    id: p.id,
    policy: { ...view.project.policy, instructions: '迁移测试约定' },
  });
  const run = await windowA.dispatch('run', { id: p.id, plan: initialPlan(p.profiles[0]) });
  assert.equal(run.version.id, 'v1');

  const targetHome = await mkdtemp(join(tmpdir(), 'figure-migrate-'));
  const targetRoot = join(targetHome, 'figure-workbench', 'research');
  await mkdir(targetRoot, { recursive: true });
  await cp(root(p.id), join(targetRoot, p.id), { recursive: true });
  const previousHome = process.env.DSH_HOME;
  process.env.DSH_HOME = targetHome;
  try {
    const migrated = new ResearchController(new AgentBridge());
    const loaded = await migrated.dispatch('view', { id: p.id });
    assert.equal(loaded.project.policy.instructions, '迁移测试约定');
    assert.equal(loaded.version.id, 'v1');
    const exported = await migrated.dispatch('export', { id: p.id });
    execFileSync(process.execPath, ['replay.mjs'], {
      cwd: exported.path,
      env: { ...process.env, PYTHONUTF8: '1' },
      stdio: 'ignore',
    });
  } finally {
    process.env.DSH_HOME = previousHome;
    await rm(targetHome, { recursive: true, force: true });
  }
});
