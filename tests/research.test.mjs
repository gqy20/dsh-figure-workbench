import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { AgentBridge, ResearchController, initialPlan } from '../host/host.mjs';

const home = await mkdtemp(join(tmpdir(), 'figure-research-'));
process.env.DSH_HOME = home;
test.after(async () => {
  await rm(home, { recursive: true, force: true });
});
const encode = (name, data) => ({ name, data: Buffer.from(data).toString('base64') });
const local = new ResearchController(new AgentBridge());
async function reference(body, sessionId = 'session-A') {
  const { ref } = await local.dispatch('reference', { ...body, sessionId });
  return {
    ref,
    async invoke(action, payload = '', session = sessionId, signal = new AbortController().signal) {
      return JSON.parse(
        await local.tool.execute(
          { ref, action, payload },
          {
            agent: { session: { header: { id: session } } },
            signal,
            callId: 'test-' + action,
          },
        ),
      );
    },
    updates: (cursor = 0) => local.dispatch('updates', { sessionId, ref, cursor }),
  };
}
const root = (id) => join(home, 'figure-workbench', 'research', id);

test('lesson data, review, version-bound policy and raw bytes', async () => {
  const raw = await readFile('examples/lesson9.csv');
  const { project: p } = await local.dispatch('import', {
    files: [encode('lesson.csv', Buffer.concat([Buffer.from([239, 187, 191]), raw]))],
  });
  const id = p.id,
    plan = initialPlan(p.profiles[0]);
  const instructions = (await readFile('AGENTS.md', 'utf8')).trim();
  assert.equal(p.policy.instructions, instructions);
  assert.equal(await readFile(join(root(id), 'workspace', 'AGENTS.md'), 'utf8'), instructions);
  const v = await local.dispatch('run', { id, plan });
  assert.equal(v.output.points.length, 22);
  assert.deepEqual(
    v.output.dropped.map((d) => d.id),
    [7, 19],
  );
  assert.equal(v.output.rows[2].row, 4);
  assert.equal(v.output.rows[2].mapped.y, 15);
  assert.equal((await readFile(join(root(id), 'input-0')))[0], 239);
  await assert.rejects(local.dispatch('export', { id }), /处理依据/);
  await local.dispatch('review', { id, reason: 'S07 缺测，S19 设备返回 ERR，详见第 8 和 20 行' });
  const { path } = await local.dispatch('export', { id });
  const before = await readFile(join(path, 'result.json'), 'utf8');
  const python = JSON.parse(before).runtime.python;
  assert.match(python, /^\d+\.\d+\.\d+$/);
  assert.equal(await readFile(join(path, '.python-version'), 'utf8'), python);
  assert.equal(JSON.parse(await readFile(join(path, 'manifest.json'), 'utf8')).python, python);
  execFileSync('uv', ['run', '--locked', 'research.py'], {
    cwd: path,
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  assert.equal(await readFile(join(path, 'result.json'), 'utf8'), before);
  execFileSync('uv', ['run', '--locked', '--python', python, 'research.py'], {
    cwd: path,
    env: { ...process.env, PYTHONUTF8: '1', UV_PYTHON: '0.0.1' },
  });
  assert.equal(await readFile(join(path, 'result.json'), 'utf8'), before, '归档解释器优先于环境变量');
  const replayEnv = { ...process.env, PYTHONUTF8: '1', DSHFW_RUNNER_CACHE: join(home, 'runner') };
  execFileSync(process.execPath, ['replay.mjs'], { cwd: path, env: replayEnv, encoding: 'utf8' });
  assert.equal(await readFile(join(path, 'result.json'), 'utf8'), before, '统一复算入口不改动归档');
  execFileSync(process.execPath, ['replay.mjs'], { cwd: path, env: replayEnv, encoding: 'utf8' });
  assert.equal((await readdir(join(home, 'runner', 'dsh-figure-workbench', 'runner'))).length, 1);
  await local.dispatch('rules', { id, policy: { ...p.policy, check: '"不允许缺失" if dropped else True' } });
  await assert.rejects(local.dispatch('export', { id }), /规则已经更新/);
  const next = await local.dispatch('run', { id, plan });
  assert.equal(next.version.parent, 'v1');
  await assert.rejects(local.dispatch('export', { id }), /不允许缺失/);
  await writeFile(join(root(id), 'input-0'), 'changed');
  await assert.rejects(local.dispatch('export', { id }), /指纹/);
  assert.equal((await readdir(root(id))).filter((s) => s.startsWith('export-')).length, 1);
});

test('multi-sheet xlsx + TSV + JSON + JSONL, session-bound native tools, many-to-one provenance', async () => {
  const xlsx = join(home, 'source.xlsx');
  execFileSync('uv', [
    'run',
    '--no-project',
    '--with',
    'openpyxl',
    'python',
    '-c',
    "from openpyxl import Workbook;import sys;w=Workbook();a=w.active;b=w.create_sheet('Two');a.append(['mass']);a.append([1000]);b.append(['mass']);b.append([2000]);w.save(sys.argv[1])",
    xlsx,
  ]);
  const plan = {
    title: 'Mean',
    kind: 'bar',
    xlabel: 'batch',
    ylabel: 'mg',
    map: '{"x":"A","y":float(row["mass"])/1000}',
    reduce: 'sum(ys)/len(ys)',
    analysis: '{"peak":max(ys)}',
  };
  const agent = local;
  const { project: p } = await agent.dispatch('import', {
    files: [
      encode('source.xlsx', await readFile(xlsx)),
      encode('c.tsv', 'mass\n3000'),
      encode('d.json', '[{"mass":4000}]'),
      encode('e.jsonl', '{"mass":5000}'),
    ],
  });
  const id = p.id;
  const first = await reference({ id, points: [] });
  await assert.rejects(first.invoke('context', '', 'session-B'), /当前会话/);
  await assert.rejects(first.invoke('constructor'), /无效/);
  await assert.rejects(
    first.invoke('figure_run', JSON.stringify(plan), undefined, AbortSignal.abort()),
    /abort/i,
  );
  assert.deepEqual(await first.updates(), { cursor: 0 });
  await first.invoke('figure_run', JSON.stringify(plan));
  const v = await first.updates();
  assert.deepEqual(await first.updates(v.cursor), { cursor: 1 });
  assert.equal((await first.invoke('figure_trace', 'p1')).inputs.length, 5);
  assert.equal(v.output.points[0].y, 3);
  assert.ok(v.output.points[0].bounds.slice(2).every((n) => n > 0));
  assert.ok(v.output.regions.some((r) => r.role === 'title'));
  assert.equal(v.output.analysis.peak, 3);
  assert.deepEqual(v.output.points[0].records, [1, 2, 3, 4, 5]);
  assert.equal(v.output.rows[1].sheet, 'Two');
  assert.ok(v.log.some((e) => e.event === 'tools/result'));
  const selected = await reference({ id, version: 'v1', points: ['p1'] });
  const fixed = await selected.invoke('figure_selection');
  assert.equal(fixed.version, 'v1');
  assert.deepEqual(
    fixed.points.map((o) => o.id),
    ['p1'],
  );
  await selected.invoke(
    'figure_propose_rule',
    JSON.stringify({ reason: '检查未纳入记录', check: 'True if not dropped else "请勿排除"' }),
  );
  const draft = await selected.updates();
  assert.match(draft.project.proposal.candidate.check, /请勿排除/);
  assert.equal(draft.project.policy.check, p.policy.check);
  const saved = await agent.dispatch('export', { id });
  assert.ok(saved.path);
  await writeFile(join(root(id), 'workspace', 'rules', 'analysis.md'), '外部更新的专题规则');
  await assert.rejects(agent.dispatch('export', { id }), /规则已经更新/);
  await assert.rejects(agent.dispatch('run', { id, plan: { ...plan, map: 'open("request.json").read()' } }));
  assert.equal((await agent.dispatch('view', { id })).project.versions.length, 1);
  await assert.rejects(local.dispatch('view', { id: '../' }), /无效项目/);
  const heatmap = await agent.dispatch('run', { id, plan: { ...plan, kind: 'heatmap' } });
  assert.equal(heatmap.output.points[0].y, 3);
  assert.match(Buffer.from(heatmap.svg, 'base64').toString(), /id="p1"/);
  await assert.rejects(agent.dispatch('run', { id, plan: { ...plan, kind: 'bar', reduce: '' } }), /聚合方式/);
});

test('selection stays bound to source rows across trial branches and export review', async () => {
  const project = await local.dispatch('import', {
    files: [encode('measure.csv', 'sample_id,group,value\nS01,A,1\nS02,A,4\nS03,B,10\nS04,B,8')],
  });
  const id = project.project.id;
  const plan = { ...initialPlan(project.project.profiles[0]), analysis: '{"mean":sum(ys)/len(ys)}' };
  const first = await local.dispatch('run', { id, plan });
  assert.equal(first.output.regions.filter((r) => r.role === 'series').length, 2);
  const base = { id, version: first.version.id, points: ['p2', 'p3', 'p2'], reason: '检查测量条件的影响' };
  await assert.rejects(reference({ id, version: 'v1' }), /无效的图形选择/);
  await assert.rejects(reference({ ...base, points: ['p90'], prompt: '检查' }), /不属于/);
  await assert.rejects(local.dispatch('trial', { ...base, reason: '  ' }), /依据/);
  await assert.rejects(local.dispatch('trial', { ...base, points: ['p1', 'p2', 'p3', 'p4'] }), /保留/);
  const trial = await local.dispatch('trial', base);
  assert.equal(trial.version.parent, 'v1');
  assert.deepEqual(
    trial.output.dropped.map((d) => d.id),
    [2, 3],
  );
  assert.deepEqual(trial.output.points[1].records, [4]);
  assert.equal(trial.output.analysis.mean, 4.5);
  assert.ok(trial.log.some((e) => e.event === 'trial.excluded'));
  await assert.rejects(local.dispatch('export', { id, version: 'v2' }), /依据/);
  const again = await local.dispatch('run', { id, version: 'v2', plan: { ...plan, kind: 'heatmap' } });
  assert.equal(again.output.dropped.length, 2);
  assert.ok(again.output.points.every((p) => p.bounds[2] > 0 && p.bounds[3] > 0));
  const original = await local.dispatch('view', { id, version: 'v1' });
  assert.equal(original.output.points.length, 4);
  assert.deepEqual(original.output.points[1].records, [2]);
  assert.equal(original.output.dropped.length, 0);
});

test('compare three or four saved versions in order without creating another version', async () => {
  const { project } = await local.dispatch('import', { example: true });
  const { id } = project;
  const plan = initialPlan(project.profiles[0]);
  const ref = await reference({ id, points: [] });
  assert.equal((await ref.invoke('figure_environment')).requestedMode, 'auto');
  await ref.invoke('figure_run', JSON.stringify(plan));
  const first = await ref.updates();
  assert.equal(first.version.author, 'DSH Agent');
  for (const version of ['v1', 'v2', 'v3']) {
    await local.dispatch('trial', { id, version, points: ['p1'], reason: '核对样本敏感性' });
  }
  await assert.rejects(ref.invoke('context'), /版本或规则已更新/);
  await assert.rejects(ref.invoke('figure_run', JSON.stringify(plan)), /版本或规则已更新/);
  const body = { id, version: 'v4', points: [], prompt: '这些版本有什么变化？' };
  for (const compare of [
    ['v2', 'v3'],
    ['v3', 'v1', 'v2'],
  ]) {
    const ctx = await (await reference({ ...body, compare })).invoke('context');
    assert.deepEqual(
      ctx.comparison.map((r) => r.version),
      ['v4', ...compare],
    );
    assert.deepEqual(
      ctx.comparison.map((r) => r.included),
      ['v4', ...compare].map((v) => 23 - Number(v.slice(1))),
    );
    const answer = await local.dispatch('view', { id });
    assert.equal(answer.project.versions.length, 4);
    const event = answer.log.filter((item) => item.event === 'comparison.bound').at(-1);
    assert.deepEqual(JSON.parse(event.message), ['v4', ...compare]);
  }
  for (const compare of [['v1', 'v1'], ['v4'], ['v1', 'v2', 'v3', 'v5'], ['v9']]) {
    await assert.rejects(reference({ ...body, compare }), /对比版本|找不到该版本/);
  }
});

const fullPlan = {
  mode: 'full',
  kind: 'bar',
  title: '均值',
  xlabel: '组',
  ylabel: '值',
  dependencies: ['numpy>=2,<3'],
  script: 'def transform(records):\n    return {}',
};

test('full analysis requires a conversational proposal and separate approval', async () => {
  const {
    project: { id },
  } = await local.dispatch('import', { files: [encode('two.csv', 'value\n1\n2')] });
  await assert.rejects(local.dispatch('run', { id, plan: fullPlan }), /确认/);
  for (const dep of [
    '--index-url foo',
    'x @ https://example.invalid/',
    '../x',
    'git+https://example.invalid',
    'x\nother',
  ]) {
    await assert.rejects(
      local.dispatch('run', { id, approveFull: true, plan: { ...fullPlan, dependencies: [dep] } }),
      /只允许/,
    );
  }
  const proposed = await reference({ id, mode: 'full', points: [] });
  assert.equal((await proposed.invoke('figure_environment')).requestedMode, 'full');
  await assert.rejects(
    proposed.invoke('figure_run', JSON.stringify({ ...fullPlan, mode: 'light', map: '{}' })),
    /完整科研模式/,
  );
  if (process.platform !== 'win32') {
    await assert.rejects(proposed.invoke('figure_run', JSON.stringify(fullPlan)), /Windows 与 uv/);
    assert.equal((await readdir(root(id))).includes('environments'), false);
    return;
  }
  assert.match(await proposed.invoke('figure_run', JSON.stringify(fullPlan)), /等待/);
  assert.match(
    local.guard({
      name: 'figure_workbench',
      arguments: { ref: proposed.ref, action: 'figure_export' },
      agent: { session: { header: { id: 'session-A' } } },
    }),
    /确认/,
  );
  await assert.rejects(proposed.invoke('figure_export'), /确认/);
  const result = await proposed.updates();
  assert.equal(result.projectDraft.script, fullPlan.script);
  assert.deepEqual(result.projectDraft.dependencies, fullPlan.dependencies);
  assert.equal(result.project.versions.length, 0);
  const followup = await reference({ id, points: [], projectDraft: result.projectDraft });
  assert.equal((await followup.invoke('context')).pendingPlan.script, fullPlan.script);
  await assert.rejects(followup.invoke('figure_export'), /确认/);
  await followup.invoke(
    'figure_run',
    JSON.stringify({ ...fullPlan, title: '更新后的均值', dependencies: [] }),
  );
  const updated = await followup.updates();
  assert.deepEqual(updated.projectDraft.dependencies, []);
  assert.equal(updated.projectDraft.title, '更新后的均值');
  assert.equal(updated.project.versions.length, 0);
  await assert.rejects(local.dispatch('run', { id, plan: updated.projectDraft }), /确认/);
  assert.equal((await readdir(root(id))).includes('environments'), false);
});

test(
  'project CPython, provenance, isolation, locked trials and export replay',
  { skip: process.platform !== 'win32' },
  async () => {
    const {
      project: { id },
    } = await local.dispatch('import', { files: [encode('mean.csv', 'group,value\nA,1\nA,3\nB,5')] });
    const privateFile = join(root(id), 'private.txt');
    await writeFile(privateFile, 'not an input');
    const plan = {
      ...fullPlan,
      script: `import numpy as np
import subprocess, sys, os
from pathlib import Path

def transform(records):
    if "DSH_HOME" in os.environ:
        raise RuntimeError("inherited environment")
    try:
        Path(${JSON.stringify(privateFile)}).read_text()
    except OSError:
        pass
    else:
        raise RuntimeError("unexpected read")
    try:
        subprocess.run([sys.executable,"-c","pass"], check=True)
    except OSError:
        pass
    else:
        raise RuntimeError("unexpected child process")
    return {r["id"]: {"x":r["raw"]["group"], "y":float(r["raw"]["value"])} for r in records}

def aggregate(ys,x,series):
    return float(np.mean(ys))

def summarize(points):
    return {"mean":float(np.mean([p["y"] for p in points]))}
`,
    };
    const approved = { id, plan, approveFull: true };
    const v = await local.dispatch('run', approved);
    assert.equal(v.output.environment.isolation, 'AppContainer');
    assert.match(v.output.environment.packages.numpy, /^2\./);
    assert.equal(v.output.environment.lock, v.version.hashes['uv.lock']);
    assert.equal(v.output.grouped, true);
    assert.deepEqual(v.output.points[0].records, [1, 2]);
    assert.equal(v.output.analysis.mean, 3.5);
    const oldPath = process.env.PATH;
    let path;
    try {
      process.env.PATH = '';
      const saved = await local.dispatch('view', { id, version: 'v1' });
      assert.equal(saved.capabilities.full, false);
      assert.equal(saved.output.analysis.mean, 3.5);
      await assert.rejects(
        local.dispatch('trial', { id, version: 'v1', points: ['p1'], reason: 'test' }),
        /uv/,
      );
      ({ path } = await local.dispatch('export', { id, version: 'v1' }));
    } finally {
      process.env.PATH = oldPath;
    }
    assert.equal(await readFile(join(path, 'analysis.py'), 'utf8'), plan.script);
    const result = await readFile(join(path, 'result.json'), 'utf8');
    execFileSync('uv', ['run', '--locked', 'research.py'], {
      cwd: path,
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    assert.equal(await readFile(join(path, 'result.json'), 'utf8'), result);
    const t = await local.dispatch('trial', { id, version: 'v1', points: ['p1'], reason: '复算 B' });
    assert.equal(t.output.environment.lock, v.output.environment.lock);
    assert.equal(t.output.analysis.mean, 5);
    assert.deepEqual(t.output.points[0].records, [3]);
    await assert.rejects(local.dispatch('run', { ...approved, plan: fullPlan }), /不得遗漏/);
    await writeFile(join(root(id), 'v1', 'uv.lock'), 'changed');
    await assert.rejects(local.dispatch('export', { id, version: 'v1' }), /归档校验失败 · uv\.lock/);
  },
);

test('Welch is an agent task in the same project; receipt, selection, trial and proof survive version changes', async () => {
  const { project: p } = await local.dispatch('import', { example: true });
  const id = p.id;
  const first = await local.dispatch('run', { id, plan: initialPlan(p.profiles[0]) });
  const ref = await reference({ id, version: 'v1', points: [] });
  const mapping = { sampleId: 'sample_id', group: 'group', value: 'value' };
  const result = await ref.invoke('figure_welch', JSON.stringify({ mapping, primaryPair: ['A', 'B'] }));
  assert.equal(result.primary.p, 0.0929);
  const second = await ref.updates();
  assert.equal(second.project.id, id);
  assert.equal(second.version.parent, first.version.id);
  assert.equal(second.output.receipt.sampleIds.length, 22);
  const s03 = second.output.points.find((o) => o.records[0] === 3);
  const trial = await local.dispatch('trial', { id, version: 'v2', points: [s03.id], reason: '核对探头' });
  assert.equal(trial.output.receipt.primary.p, 0.0002);
  assert.deepEqual(trial.output.receipt.excluded, ['S03']);
  const body = { id, version: 'v3', reason: '排除试算' };
  await assert.rejects(local.dispatch('review', body), /S03.*证据/);
  await assert.rejects(local.dispatch('export', body), /S03.*证据/);
  const replot = await local.dispatch('run', { ...body, plan: initialPlan(p.profiles[0]) });
  await assert.rejects(local.dispatch('review', { ...body, version: replot.version.id }), /S03.*证据/);
  const ev = {
    sampleId: 'S03',
    status: 'documented',
    device: '探头 P2',
    failure: '断线',
    source: '模拟记录 QC-03',
    recordedAt: '2026-10-02',
  };
  await local.dispatch('review', { ...body, evidence: [ev] });
  const { path } = await local.dispatch('export', body);
  assert.deepEqual(JSON.parse(await readFile(join(path, 'review.json'), 'utf8')).evidence, [ev]);
  assert.equal(JSON.parse(await readFile(join(path, 'receipt.json'), 'utf8')).primary.p, 0.0002);
  const img = await readFile(join(path, 'figure.svg'), 'utf8');
  execFileSync(process.execPath, ['render.mjs'], { cwd: path });
  assert.equal(await readFile(join(path, 'figure.svg'), 'utf8'), img);
  await writeFile(join(root(id), 'v3', 'receipt.json'), '{}');
  await assert.rejects(local.dispatch('export', body), /归档校验失败/);
});

test('one import accepts a task JSON with a non-CSV table and preserves configured evidence', async () => {
  const mapping = { sampleId: '编号', group: '处理', value: '读数' };
  const config = {
    mapping,
    agentsMd: '按任务约定复核原始温度。',
    primaryPair: ['升温', '常温'],
    groupOrder: ['常温', '升温'],
    evidence: [
      {
        sampleId: 'T01',
        status: 'documented',
        device: '探头 P2',
        failure: '断线',
        source: '记录 1',
        recordedAt: '2026-12-01',
      },
    ],
  };
  const { project: p } = await local.dispatch('import', {
    files: [
      encode('任务.json', JSON.stringify(config)),
      encode(
        '数据.tsv',
        '编号\t处理\t读数\nT01\t常温\t95\nT02\t升温\t29\nT03\t常温\t26\nT04\t升温\t27\nT05\t常温\t22',
      ),
    ],
  });
  const id = p.id;
  assert.equal(p.policy.instructions, config.agentsMd);
  const ref = await reference({ id, points: [] });
  const result = await ref.invoke('figure_welch');
  assert.equal(result.primary.key, '升温-常温');
  const data = await ref.updates();
  const trial = await local.dispatch('trial', {
    id,
    version: 'v1',
    points: [data.output.points.find((o) => o.records[0] === 1).id],
    reason: '记录 1',
  });
  await local.dispatch('review', { id, version: trial.version.id, reason: '已复核记录 1' });
  const { path } = await local.dispatch('export', { id, version: 'v2' });
  assert.equal(JSON.parse(await readFile(join(path, 'review.json'), 'utf8')).evidence[0].sampleId, 'T01');
});

test('native selection is fixed when enqueued, scoped to one session and removed on clear', async () => {
  const { project: p } = await local.dispatch('import', { example: true });
  const agentRef = await reference({ id: p.id, points: [] });
  await agentRef.invoke('figure_welch');
  const { output } = await agentRef.updates();
  const point = output.points.find((o) => o.records[0] === 3);
  const { ResearchController } = await import('../host/host.mjs');
  const controller = new ResearchController();
  const hooks = {};
  controller.links.install(
    {
      on: (name, fn) => {
        hooks[name] = fn;
      },
    },
    controller.revoke,
  );
  const sessionId = 'test-session';
  const agent = { session: { header: { id: sessionId } } };
  const signal = new AbortController().signal;
  const target = {
    id: p.id,
    version: 'v1',
    points: [point.id],
  };
  const focus = { sessionId, token: crypto.randomUUID(), target };
  const first = { id: 'message-1', source: { kind: 'user' } };
  const enqueue = (message) => hooks['agent/inbox/inserted']({ agent, message });
  const step = (message) =>
    hooks['agent/pre-step']({ agent, messages: [message] }, async () => ({
      kind: 'enter',
      messages: [message],
    }));
  const hook = (body) => controller.dispatch('focus', body);
  await hook(focus);
  enqueue(first);
  const second = {
    ...focus,
    token: crypto.randomUUID(),
    target: { ...target, points: output.points.filter((o) => o.series === 'B').map((o) => o.id) },
  };
  await hook(second);
  await hook({ ...focus, clear: true });
  const decision = await step(first);
  const ref = decision.messages[1].content[0].text.match(/ref=([a-f0-9-]+)/)[1];
  const invoke = async (action, payload = '', who = agent) =>
    JSON.parse(
      await controller.tool.execute({ action, ref, payload }, { agent: who, callId: 'call', signal }),
    );
  assert.deepEqual((await invoke('context')).selectedPoints, [point.id]);
  assert.equal((await invoke('figure_selection')).points[0].y, 15);
  await assert.rejects(invoke('context', '', { session: { header: { id: 'other' } } }), /会话/);
  const next = { ...first, id: 'message-2' };
  enqueue(next);
  const changed = await step(next);
  await assert.rejects(invoke('context'), /会话/);
  const groupRef = changed.messages[1].content[0].text.match(/ref=([a-f0-9-]+)/)[1];
  const group = JSON.parse(
    await controller.tool.execute({ ref: groupRef, action: 'context' }, { agent, signal, callId: 'group' }),
  );
  assert.deepEqual(group.selectedPoints, second.target.points);
  await hook({ ...second, clear: true });
  const last = { ...first, id: 'message-3' };
  enqueue(last);
  assert.equal((await step(last)).messages.length, 1);
  await assert.rejects(
    controller.tool.execute({ ref: groupRef, action: 'context' }, { agent, signal, callId: 'old' }),
    /会话/,
  );
});

test('custom drops on a Welch branch require evidence, and review integrity is checked', async () => {
  const { project: p } = await local.dispatch('import', { example: true });
  const id = p.id;
  const plan = initialPlan(p.profiles[0]);
  const result = await local.dispatch('run', {
    id,
    plan: {
      ...plan,
      map:
        'if row["sample_id"]=="S03":\n    result={"drop":"模拟排除"}\nelse:\n' +
        plan.map
          .split('\n')
          .map((l) => '    ' + l)
          .join('\n') +
        '\nresult',
    },
  });
  assert.deepEqual(result.version.requiredEvidence, ['S03']);
  const body = { id, version: 'v1', reason: '测试' };
  await assert.rejects(local.dispatch('review', body), /S03.*证据/);
  await local.dispatch('review', {
    ...body,
    evidence: [
      {
        sampleId: 'S03',
        status: 'documented',
        device: '测试设备',
        failure: '故障',
        source: '测试记录',
        recordedAt: '2026-12-10',
      },
    ],
  });
  const file = join(root(id), 'v1', 'review.json');
  await writeFile(file, (await readFile(file, 'utf8')).replace('测试设备', '被篡改'));
  await assert.rejects(local.dispatch('export', body), /复核记录已改变/);
});

test('Welch annotations, marker and label positions persist without changing results', async () => {
  const { project: p } = await local.dispatch('import', { example: true });
  const task = await reference({ id: p.id, points: [] });
  const first = await task.invoke('figure_welch');
  await assert.rejects(task.invoke('figure_welch', JSON.stringify({ evidence: [] })), /只接受/);
  const appearance = {
    annotations: { S03: '待核查' },
    labels: { S03: { dx: 65, dy: 18 } },
    markers: { A: 'diamond' },
  };
  const next = await task.invoke('figure_welch', JSON.stringify({ appearance }));
  assert.deepEqual(first.primary, next.primary);
  const view = await task.updates();
  assert.deepEqual(view.version.plan.welch.appearance, appearance);
  const svg = Buffer.from(view.svg, 'base64').toString();
  assert.match(svg, /待核查/);
  await local.dispatch('review', { id: p.id, version: 'v2', reason: 'S07 缺失与 S19 非数值' });
  const { path } = await local.dispatch('export', { id: p.id, version: 'v2' });
  execFileSync(process.execPath, ['render.mjs'], { cwd: path });
  assert.equal(await readFile(join(path, 'figure.svg'), 'utf8'), svg);
});

const units = [
  'sample_id,group,reading,unit,batch',
  'A1,A,12000,ug/L,x',
  'A2,A,10,mg/L,x',
  'A3,A,11000,ug/L,x',
  'B1,B,17,mg/L,y',
  'B2,B,16000,ug/L,y',
  'B3,B,19,mg/L,y',
  'B4,B,,mg/L,y',
].join('\n');
const clean = [
  'result = dict(row)',
  'v = row["reading"].strip()',
  'scale = {"ug/L":0.001,"mg/L":1}[row["unit"]]',
  'result["mg"] = float(v)*scale if v else None',
  'result["qc"] = "有效" if v else "缺测"',
  'result',
].join('\n');
const cleanTask = JSON.stringify({ title: '统一浓度单位', clean });
const assay = JSON.stringify({
  mapping: { sampleId: 'sample_id', group: 'group', value: 'mg' },
  primaryPair: ['A', 'B'],
});
test('staged clean, Welch, verified annotation, source-bound trial, reuse and raw replay', async () => {
  const { project: p } = await local.dispatch('import', { files: [encode('batch.csv', units)] });
  const id = p.id,
    agent = await reference({ id, points: [] });
  const table = await agent.invoke('figure_clean', cleanTask);
  assert.equal(table.preview[0].mg, 12);
  const first = await agent.updates();
  assert.equal(first.svg, undefined);
  assert.equal(first.output.rows[0].raw.reading, '12000');
  assert.equal(first.output.rows[6].cleaned.mg, null);
  assert.equal((await agent.invoke('context')).version, 'v1');
  assert.match(await readFile(join(root(id), 'v1', 'clean.csv'), 'utf8'), /batch,mg,qc/);
  const analysis = await agent.invoke('figure_welch', assay);
  assert.equal(analysis.groups.A.mean, 11);
  assert.deepEqual(analysis.verification.stages, { table: 'v1', analysis: 'v2', plot: 'v2' });
  const selected = await reference({ id, version: 'v2', points: ['p1'] });
  const annotate = () => selected.invoke('figure_edit', JSON.stringify({ annotation: '待核查' }));
  const v3 = await annotate();
  assert.equal(v3.version, 'v3');
  assert.deepEqual(v3.verification.stages, { table: 'v1', analysis: 'v2', plot: 'v3' });
  assert.equal(v3.verification.sameStatistics, true);
  const priorStats = JSON.parse(await readFile(join(root(id), 'v2', 'statistics.json'), 'utf8'));
  const reusedStats = JSON.parse(await readFile(join(root(id), 'v3', 'statistics.json'), 'utf8'));
  assert.equal(reusedStats.generatedAt, priorStats.generatedAt);
  const latest = await selected.invoke('context');
  assert.equal(latest.selectionVersion, 'v2');
  assert.equal(latest.version, 'v3');
  assert.equal(latest.plan.welch.appearance.annotations.A1, '待核查');
  assert.equal((await selected.invoke('figure_selection')).version, 'v2');
  const trace = await selected.invoke('figure_trace', 'p1');
  assert.equal(trace.inputs[0].fileName, 'batch.csv');
  assert.equal(trace.inputs[0].cleaned.mg, 12);
  assert.equal(trace.inputs[0].raw.reading, '12000');
  assert.equal(trace.version, 'v3');
  await assert.rejects(annotate(), /未检测到有效变化/);
  await assert.rejects(
    selected.invoke('figure_run', JSON.stringify({ ...latest.plan, annotations: { A2: 'ignored' } })),
    /未识别/,
  );
  assert.equal((await local.dispatch('view', { id })).project.versions.length, 3);
  await local.dispatch('review', { id, version: 'v3', reason: 'B4 缺测' });
  const { path } = await local.dispatch('export', { id, version: 'v3' });
  const replay = execFileSync(process.execPath, ['replay.mjs'], {
    cwd: path,
    encoding: 'utf8',
    env: { ...process.env, DSHFW_RUNNER_CACHE: join(home, 'runner') },
  });
  assert.match(replay, /SVG 一致/);
  const trial = await local.dispatch('trial', { id, version: 'v3', points: ['p1'], reason: '敏感性分析' });
  assert.deepEqual(trial.version.requiredEvidence, ['A1']);
  assert.equal(trial.version.validation.stages.analysis, 'v4');
  assert.equal(trial.output.receipt.groupStats.A.n, 2);
  await assert.rejects(local.dispatch('export', { id, version: 'v4' }), /A1.*证据/);
  await assert.rejects(
    local.dispatch('reuse', {
      id,
      version: 'v4',
      files: [encode('bad.csv', units.replace('unit', 'wrong'))],
    }),
    /列名/,
  );
  const other = await local.dispatch('reuse', {
    id,
    version: 'v4',
    files: [encode('next.csv', units.replace('12000', '21000'))],
  });
  assert.notEqual(other.project.id, id);
  assert.equal(other.version.validation.recipe.version, 'v4');
  assert.equal(other.output.receipt.groupStats.A.mean, 14);
  assert.equal(other.version.plan.exclusions, undefined);
  assert.deepEqual(other.version.validation.annotations, []);
  assert.equal(other.review, undefined);
  await assert.rejects(local.dispatch('export', { id: other.project.id }), /未纳入/);
  const recalc = await local.dispatch('run', {
    id,
    version: 'v3',
    plan: { ...latest.plan, clean: clean.replace('0.001', '0.002') },
  });
  assert.equal(recalc.version.validation.stages.table, 'v5');
  assert.equal(recalc.version.validation.stages.analysis, 'v5');
  assert.equal(recalc.output.rows[0].mapped.y, 24);
  await writeFile(join(root(id), 'v5', 'table.json'), '[]');
  await assert.rejects(
    local.dispatch('run', { id, version: 'v5', plan: { ...recalc.version.plan, title: '修改外观' } }),
    /上游数据/,
  );
});
test('ordinary plot annotations, rule revalidation, cleaning failures and aggregated trace', async () => {
  const {
    project: { id },
  } = await local.dispatch('import', { files: [encode('mass.csv', units)] });
  const ag = await reference({ id, points: [] });
  await assert.rejects(ag.invoke('figure_clean', JSON.stringify({ clean: '{}' })), /清洗/);
  await ag.invoke('figure_clean', cleanTask);
  const plan = {
    kind: 'bar',
    title: '均值',
    xlabel: '组别',
    ylabel: 'mg/L',
    map: '{"x":row["group"],"y":cleaned["mg"]} if cleaned["mg"] != None else {"drop":"缺测"}',
    reduce: 'sum(ys)/len(ys)',
  };
  const agg = await ag.invoke('figure_run', JSON.stringify(plan));
  assert.equal(agg.objects, 2);
  const picked = await reference({ id, version: 'v2', points: ['p1'] });
  const saved = await picked.invoke('figure_edit', JSON.stringify({ annotation: '平均值' }));
  assert.equal(saved.verification.sameStatistics, true);
  assert.deepEqual((await picked.invoke('figure_trace', 'p1')).point.records, [1, 2, 3]);
  const line = await picked.invoke('figure_edit', JSON.stringify({ kind: 'line' }));
  assert.equal(line.verification.stages.analysis, 'v2');
  const { project } = await picked.updates();
  await local.dispatch('rules', {
    id,
    policy: { ...project.policy, check: '"浓度超限" if table[0]["mg"]>10 else True' },
  });
  const rejected = await local.dispatch('run', {
    id,
    version: 'v4',
    plan: { ...plan, kind: 'line', title: '再检查' },
  });
  assert.equal(rejected.version.verdict, '浓度超限');
  await assert.rejects(local.dispatch('export', { id, version: 'v5' }), /浓度超限/);
});

test('final rules see the recomputed receipt and fail closed on unrecognised units', async () => {
  const { project: p } = await local.dispatch('import', { files: [encode('batch.csv', units)] });
  const id = p.id;
  const check =
    'True if not statistics or (statistics["groups"]["A"]["n"] >= 3 and analysis["A-B · p"] == statistics["primary"]["p"]) else "A 组样本不足"';
  await local.dispatch('rules', { id, policy: { ...p.policy, check } });
  const ag = await reference({ id, points: [] });
  await ag.invoke('figure_clean', cleanTask);
  const analysis = await ag.invoke('figure_welch', assay);
  assert.equal(analysis.check, true);
  const t = await local.dispatch('trial', { id, version: 'v2', points: ['p1'], reason: '检查最小样本数' });
  assert.equal(t.version.verdict, 'A 组样本不足');
  await assert.rejects(local.dispatch('export', { id, version: 'v3' }), /样本不足/);
  const unknown = await local.dispatch('reuse', {
    id,
    version: 'v2',
    files: [encode('bad.csv', units.replace('ug/L', 'g/L'))],
  });
  assert.equal(unknown.project.versions.length, 0);
  assert.match(unknown.note, /清洗记录 1/);
  const base = await local.dispatch('view', { id, version: 'v2' });
  assert.equal(base.output.receipt.groupStats.A.n, 3);
});

test('Host reports turn progress, trials are bound to the selection, rules require tested approval and can be restored', async () => {
  const {
    project: { id },
  } = await local.dispatch('import', { example: true });
  const first = await reference({ id, points: [] });
  const initial = await local.dispatch('activity', { id });
  assert.deepEqual(await local.dispatch('activity', { id, tick: initial.tick }), { tick: initial.tick });
  const job = first.invoke('figure_welch', '');
  let seen = false;
  for (let i = 0; i < 50; i++) {
    const { log } = await local.dispatch('activity', { id, tick: initial.tick });
    if (log?.some((x) => x.event === 'workflow.input') && !log.some((x) => x.event === 'version.created')) {
      seen = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await job;
  assert.ok(seen);
  const baseline = await first.updates();
  await assert.rejects(first.invoke('figure_trial', '无选择'), /选择/);
  const chosen = baseline.output.points.find((pt) => pt.records[0] === 3);
  const linked = await reference({ id, version: 'v1', points: [chosen.id] });
  const result = await linked.invoke('figure_trial', '核对样本敏感性');
  assert.deepEqual(result.excluded, ['S03']);
  assert.equal(result.after.p, 0.0002);
  const update = await linked.updates();
  assert.equal(update.trialBase.version.id, 'v1');
  await assert.rejects(linked.invoke('figure_export'), /S03/);
  const failure = await linked.updates(update.cursor);
  assert.ok(failure.log.some((e) => e.event === 'check.input'));
  assert.ok(failure.log.some((e) => e.event === 'export.blocked' && e.version === 'v2'));
  const spec = {
    reason: '每组至少 7 条',
    check:
      'True if not statistics or min(g["n"] for g in statistics["groups"].values()) >= 7 else "组内样本不足"',
  };
  const propose = await linked.invoke('figure_propose_rule', JSON.stringify(spec));
  assert.deepEqual(propose.tests, [
    { version: 'v2', before: true, after: '组内样本不足' },
    { version: 'v1', before: true, after: true },
  ]);
  const draft = (await linked.updates()).project.proposal;
  const next = await reference({ id, version: 'v2', points: [] });
  assert.equal((await next.invoke('context')).pendingRule.reason, spec.reason);
  assert.ok((await next.invoke('figure_governance')).events.some((e) => e.event === 'export.blocked'));
  await assert.rejects(
    next.invoke('figure_propose_rule', JSON.stringify({ reason: '跳过复核', study: {} })),
    /仅接受/,
  );
  await assert.rejects(next.invoke('figure_propose_rule', JSON.stringify({ reason: '异常', check: '1/0' })));
  assert.equal((await local.dispatch('view', { id })).project.proposal.id, draft.id);
  await next.invoke(
    'figure_propose_rule',
    JSON.stringify({ reason: '标注最低样本要求', rules: '每组至少 7 条' }),
  );
  const pending = (await next.updates()).project.proposal;
  assert.equal(pending.candidate.check, spec.check);
  assert.notEqual((await next.invoke('context')).policy.check, spec.check);
  const decide = (token, version = 'v2', approve = true) =>
    local.dispatch('decideRule', { id, version, token, approve });
  await assert.rejects(decide(draft.id), /草案/);
  await assert.rejects(decide(pending.id, 'v1'), /基准版本/);
  await assert.rejects(next.invoke('decideRule', pending.id), /无效/);
  const changed = await decide(pending.id);
  assert.equal(changed.version.id, 'v3');
  assert.equal(changed.version.verdict, '组内样本不足');
  assert.equal(changed.version.validation.sameStatistics, true);
  assert.equal(changed.project.ruleHistory.length, 1);
  assert.equal(changed.project.proposal, undefined);
  await assert.rejects(next.invoke('figure_export'), /更新/);
  await assert.rejects(local.dispatch('export', { id, version: 'v2' }), /规则已经更新/);
  await assert.rejects(local.dispatch('export', { id, version: 'v3' }), /组内样本不足/);
  const rollback = await local.dispatch('revertRule', {
    id,
    version: 'v3',
    time: changed.project.ruleHistory[0].time,
  });
  const restored = await decide(rollback.project.proposal.id, 'v3');
  assert.equal(restored.version.verdict, true);
  await assert.rejects(local.dispatch('export', { id, version: 'v4' }), /S03.*证据/);
  const other = await reference({ id, version: 'v4', points: [] });
  await other.invoke('figure_propose_rule', JSON.stringify(spec));
  const discarded = await decide((await other.updates()).project.proposal.id, 'v4', false);
  assert.equal(discarded.project.proposal, undefined);
  assert.equal(discarded.project.versions.length, 4);
});
