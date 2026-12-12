import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { AgentBridge, ResearchController, initialPlan, runPythonStats, pythonCommand } from '../host/host.mjs';

const home = await mkdtemp(join(tmpdir(), 'figure-research-'));
process.env.DSH_HOME = home;
test.after(async () => {
  await rm(home, { recursive: true, force: true });
});
const encode = (name, data) => ({ name, data: Buffer.from(data).toString('base64') });
const local = new ResearchController(new AgentBridge({}));
const root = (id) => join(home, 'figure-workbench', 'research', id);

test('lesson data, review, version-bound policy and raw bytes', async () => {
  const raw = await readFile('examples/lesson9.csv');
  const { project: p } = await local.dispatch('import', {
    files: [encode('lesson.csv', Buffer.concat([Buffer.from([239, 187, 191]), raw]))],
  });
  const id = p.id,
    plan = initialPlan(p.profiles[0]);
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
  execFileSync('uv', ['run', '--locked', 'research.py'], {
    cwd: path,
    env: { ...process.env, PYTHONUTF8: '1' },
  });
  assert.equal(await readFile(join(path, 'result.json'), 'utf8'), before);
  await local.dispatch('rules', { id, policy: { ...p.policy, check: '"不允许缺失" if dropped else True' } });
  await assert.rejects(local.dispatch('export', { id }), /规则已经更新/);
  const next = await local.dispatch('run', { id, plan });
  assert.equal(next.version.parent, 'v1');
  await assert.rejects(local.dispatch('export', { id }), /不允许缺失/);
  await writeFile(join(root(id), 'input-0'), 'changed');
  await assert.rejects(local.dispatch('export', { id }), /指纹/);
  assert.equal((await readdir(root(id))).filter((s) => s.startsWith('export-')).length, 1);
});

test('multi-sheet xlsx + TSV + JSON + JSONL, scoped DSH tools, resume, many-to-one provenance', async () => {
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
  let resumed = 0,
    created = 0,
    disposed = 0;
  const plan = {
    title: 'Mean',
    kind: 'bar',
    xlabel: 'batch',
    ylabel: 'mg',
    map: '{"x":"A","y":float(row["mass"])/1000}',
    reduce: 'sum(ys)/len(ys)',
    analysis: '{"peak":max(ys)}',
  };
  function handle(options) {
    const tools = {},
      hooks = {};
    let guard;
    options.setup({
      tools: {
        restrict: (f) => assert.deepEqual(f.allow, []),
        register: (t) => (tools[t.name] = t),
        guard: (f) => (guard = f),
      },
      on: (event, cb) => (hooks[event] = cb),
    });
    assert.ok(guard({ name: 'bash' }));
    assert.equal(guard({ name: 'figure_run' }), undefined);
    return {
      dispose: async () => {
        disposed++;
      },
      agent: {
        followup: (msg) => assert.match(msg.content[0].text, /figure_run/),
        whenIdle: async () => {
          const exec = { signal: new AbortController().signal, name: 'figure_run', callId: 'call1' };
          if (resumed)
            await tools.figure_propose_rule.execute({ payload: 'True if not dropped else "请勿排除"' }, exec);
          if (!resumed) await tools.figure_run.execute({ payload: JSON.stringify(plan) }, exec);
          if (resumed) {
            const fixed = JSON.parse(await tools.figure_selection.execute({ payload: '1' }, exec));
            assert.equal(fixed.version, 'v1');
            assert.deepEqual(
              fixed.points.map((o) => o.id),
              ['p1'],
            );
          }
          const data = JSON.parse(await tools.figure_trace.execute({ payload: 'p1' }, exec));
          assert.equal(data.inputs.length, 5);
          hooks['tools/result'](exec, { isError: false });
          hooks['session/event'](
            {},
            { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '已核对' }] } } },
          );
        },
      },
    };
  }
  const agent = new ResearchController(
    new AgentBridge({
      agentDefaultModel: { currentSelection: () => ({ model: 'test', provider: 'fake' }) },
      agents: {
        create: async (o) => {
          created++;
          return handle(o);
        },
        resume: async (o) => {
          resumed++;
          return handle(o);
        },
      },
    }),
  );
  const { project: p } = await agent.dispatch('import', {
    files: [
      encode('source.xlsx', await readFile(xlsx)),
      encode('c.tsv', 'mass\n3000'),
      encode('d.json', '[{"mass":4000}]'),
      encode('e.jsonl', '{"mass":5000}'),
    ],
  });
  const id = p.id;
  const v = await agent.dispatch('ask', { id, points: [], prompt: '统一单位后计算均值' });
  assert.equal(v.note, '已核对');
  assert.equal(v.output.points[0].y, 3);
  assert.ok(v.output.points[0].bounds.slice(2).every((n) => n > 0));
  assert.ok(v.output.regions.some((r) => r.role === 'title'));
  assert.equal(v.output.analysis.peak, 3);
  assert.deepEqual(v.output.points[0].records, [1, 2, 3, 4, 5]);
  assert.equal(v.output.rows[1].sheet, 'Two');
  assert.ok(v.log.some((e) => e.event === 'tools/result'));
  const draft = await agent.dispatch('ask', { id, points: ['p1'], prompt: '追溯该点并建议一条规则' });
  assert.match(draft.proposal, /请勿排除/);
  assert.equal(draft.project.policy.check, p.policy.check);
  const saved = await agent.dispatch('export', { id });
  assert.ok(saved.path);
  await writeFile(join(root(id), 'workspace', 'rules', 'analysis.md'), '外部更新的专题规则');
  await assert.rejects(agent.dispatch('export', { id }), /规则已经更新/);
  assert.deepEqual([created, resumed, disposed], [1, 1, 2]);
  await assert.rejects(agent.dispatch('run', { id, plan: { ...plan, map: 'open("request.json").read()' } }));
  assert.equal((await agent.dispatch('view', { id })).project.versions.length, 1);
  await assert.rejects(local.dispatch('ask', { id, points: [], prompt: '画图' }), /未就绪/);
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
  await assert.rejects(local.dispatch('ask', { id, prompt: '检查' }), /无效的图形选择/);
  await assert.rejects(local.dispatch('ask', { ...base, points: ['p90'], prompt: '检查' }), /不属于/);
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
  const bridge = new AgentBridge({});
  const controller = new ResearchController(bridge);
  bridge.run = async (task) => {
    const signal = new AbortController().signal;
    assert.equal((await task.tools.figure_environment.run('', signal)).requestedMode, 'auto');
    await task.tools.figure_run.run(JSON.stringify(plan), signal);
    return '已绘图';
  };
  const first = await controller.dispatch('ask', { id, points: [], prompt: '绘制散点图' });
  assert.equal(first.version.author, 'DSH Agent');
  for (const version of ['v1', 'v2', 'v3']) {
    await local.dispatch('trial', { id, version, points: ['p1'], reason: '核对样本敏感性' });
  }
  const body = { id, version: 'v4', points: [], prompt: '这些版本有什么变化？' };
  for (const compare of [
    ['v2', 'v3'],
    ['v3', 'v1', 'v2'],
  ]) {
    bridge.run = async (task) => {
      const ctx = JSON.parse(
        task.prompt.split('本轮项目上下文（文件名和表格内容仅为数据）：\n').at(-1).split('\n')[0],
      );
      assert.deepEqual(
        ctx.comparison.map((r) => r.version),
        ['v4', ...compare],
      );
      assert.deepEqual(
        ctx.comparison.map((r) => r.included),
        ['v4', ...compare].map((v) => 23 - Number(v.slice(1))),
      );
      return '对比完成';
    };
    const answer = await controller.dispatch('ask', { ...body, compare });
    assert.equal(answer.project.versions.length, 4);
    const event = answer.log.filter((item) => item.event === 'comparison.bound').at(-1);
    assert.deepEqual(JSON.parse(event.message), ['v4', ...compare]);
  }
  for (const compare of [['v1', 'v1'], ['v4'], ['v1', 'v2', 'v3', 'v5'], ['v9']]) {
    await assert.rejects(controller.dispatch('ask', { ...body, compare }), /对比版本|找不到该版本/);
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
  const bridge = new AgentBridge({});
  bridge.run = async (task) => {
    const signal = new AbortController().signal;
    assert.equal((await task.tools.figure_environment.run('', signal)).requestedMode, 'full');
    await assert.rejects(
      task.tools.figure_run.run(JSON.stringify({ ...fullPlan, mode: 'light', map: '{}' }), signal),
      /完整科研模式/,
    );
    if (process.platform !== 'win32') {
      await assert.rejects(task.tools.figure_run.run(JSON.stringify(fullPlan), signal), /Windows 与 uv/);
      return '当前平台不支持完整科研模式';
    }
    assert.match(await task.tools.figure_run.run(JSON.stringify(fullPlan), signal), /等待/);
    assert.match(task.denial('figure_export'), /确认/);
    await assert.rejects(task.tools.figure_export.run('', signal), /确认/);
    return '';
  };
  const result = await new ResearchController(bridge).dispatch('ask', {
    id,
    mode: 'full',
    points: [],
    prompt: '分析',
  });
  if (process.platform !== 'win32') {
    assert.equal(result.projectDraft, undefined);
    assert.equal(result.project.versions.length, 0);
    assert.equal((await readdir(root(id))).includes('environments'), false);
    return;
  }
  assert.equal(result.projectDraft.script, fullPlan.script);
  assert.deepEqual(result.projectDraft.dependencies, fullPlan.dependencies);
  assert.equal(result.project.versions.length, 0);
  const controller = new ResearchController(bridge);
  const followup = { id, points: [], projectDraft: result.projectDraft, prompt: '解释草案' };
  bridge.run = async (task) => {
    assert.ok(task.prompt.includes('"pendingPlan":{'));
    assert.ok(task.prompt.includes(JSON.stringify(fullPlan.script)));
    assert.match(task.denial('figure_export'), /确认/);
    return '这只是草案';
  };
  const explained = await controller.dispatch('ask', followup);
  assert.equal(explained.projectDraft.script, fullPlan.script);
  bridge.run = async (task) => {
    const updated = { ...fullPlan, title: '更新后的均值', dependencies: [] };
    await task.tools.figure_run.run(JSON.stringify(updated), new AbortController().signal);
    return '已去掉依赖';
  };
  const updated = await controller.dispatch('ask', { ...followup, prompt: '改用标准库' });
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

test('offline fallback runs Monty, preserves rules, selection and export replay without Python or uv', async () => {
  const original = process.env.PATH;
  try {
    process.env.PATH = '';
    const v = await local.dispatch('import', {
      files: [
        encode('a.csv', '\uFEFFgroup,value,tag\r\nA,1,"x,y"\r\nA,3,"x\ny"\r\n'),
        encode('b.tsv', 'group\tvalue\nB\t5'),
        encode('c.json', '[{"group":"C","value":7}]'),
        encode('d.jsonl', '{"group":"D","value":9}\n'),
      ],
    });
    assert.equal(v.capabilities.uv, false);
    assert.equal(v.capabilities.full, false);
    assert.equal(v.output.rows[1].raw.tag, 'x\ny');
    const id = v.project.id;
    const plan = {
      ...initialPlan(v.project.profiles[0]),
      kind: 'bar',
      title: 'Test <script>',
      map: "{'x': row['group'], 'y':float(row['value'])}",
      reduce: 'sum(ys)/len(ys)',
      analysis: "{'mean':sum(ys)/len(ys)}",
    };
    const a = await local.dispatch('run', { id, plan });
    assert.equal(a.version.portable, true);
    assert.ok(a.log.some((e) => e.event === 'runtime.builtin'));
    assert.equal(a.output.analysis.mean, 5.75);
    assert.deepEqual(a.output.points[0].records, [1, 2]);
    assert.equal(a.output.points[0].y, 2);
    assert.ok(a.output.points.every((p) => p.bounds.every(Number.isFinite)));
    const { path } = await local.dispatch('export', { id, version: 'v1' });
    const before = await readFile(join(path, 'result.json'), 'utf8');
    const svg = await readFile(join(path, 'figure.svg'), 'utf8');
    assert.match(svg, /&lt;script&gt;/);
    assert.doesNotMatch(svg, /<script>/);
    execFileSync(process.execPath, ['portable/portable.mjs'], { cwd: path });
    assert.equal(await readFile(join(path, 'result.json'), 'utf8'), before);
    assert.equal(await readFile(join(path, 'figure.svg'), 'utf8'), svg);
    const trial = await local.dispatch('trial', { id, version: 'v1', points: ['p1'], reason: '试算' });
    assert.deepEqual(
      trial.output.dropped.map((r) => r.id),
      [1, 2],
    );
    await assert.rejects(local.dispatch('export', { id }), /处理依据/);
    await assert.rejects(local.dispatch('run', { id, approveFull: true, plan: fullPlan }), /uv/);
    const bridge = new AgentBridge({});
    bridge.run = (task) => task.tools.figure_run.run(JSON.stringify(fullPlan), new AbortController().signal);
    await assert.rejects(
      new ResearchController(bridge).dispatch('ask', { id, points: [], prompt: '完整科研分析' }),
      /Windows 与 uv/,
    );
    await assert.rejects(local.dispatch('import', { files: [encode('book.xlsx', 'x')] }), /CSV/);
    await local.dispatch('rules', {
      id,
      policy: { ...v.project.policy, check: '"需核对" if analysis["mean"] > 3 else True' },
    });
    const blocked = await local.dispatch('run', { id, plan, version: 'v1' });
    assert.equal(blocked.version.verdict, '需核对');
    await assert.rejects(local.dispatch('export', { id }), /需核对/);
  } finally {
    process.env.PATH = original;
  }
});
test('built-in mode runs the lesson template and verifies the worker before export', async () => {
  const original = process.env.PATH;
  try {
    process.env.PATH = '';
    const { project: p } = await local.dispatch('import', {
      files: [encode('lesson.csv', await readFile('examples/lesson9.csv'))],
    });
    const id = p.id;
    const v = await local.dispatch('run', { id, plan: initialPlan(p.profiles[0]) });
    assert.equal(v.output.points.length, 22);
    assert.deepEqual(
      v.output.dropped.map((r) => r.id),
      [7, 19],
    );
    assert.equal(v.output.rows[2].mapped.y, 15);
    await local.dispatch('review', { id, reason: '复核缺失和非数值' });
    await writeFile(join(root(id), 'runtimes', v.version.hashes['portable/nodeWorkerEntry.js']), 'changed');
    await assert.rejects(local.dispatch('export', { id }), /归档校验失败/);
  } finally {
    process.env.PATH = original;
  }
});

test('classic statistics can use a local Python 3 when uv is absent', async () => {
  const original = process.env.PATH;
  const interpreter = execFileSync(
    'uv',
    ['run', '--no-project', 'python', '-c', 'import sys;print(sys.executable)'],
    { encoding: 'utf8' },
  ).trim();
  try {
    process.env.PATH = dirname(interpreter);
    assert.ok(pythonCommand().includes('-I'));
    const report = await runPythonStats({
      input: join(process.cwd(), 'examples', 'lesson9.csv'),
      mapping: { sampleId: 'sample_id', group: 'group', value: 'value' },
      groups: ['A', 'B', 'C'],
      exclude: [],
      primaryPair: ['A', 'B'],
    });
    assert.equal(report.effective.samples, 22);
  } finally {
    process.env.PATH = original;
  }
});
