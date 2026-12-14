import { planOf, str } from './planValidation.js';
export { planOf } from './planValidation.js';
import { acceptance, prepareStages, reusablePlan } from './workflow.js';
import {
  bindSamples,
  requiredEvidence,
  writeStatistics,
  studyConfig,
  evidenceSnapshotFor,
} from './welch.js';
import { welchPlan } from '../shared/research.js';
import type { EvidenceRecord } from '../shared/types.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { capabilities, executable } from './runtime.js';
import { join, basename } from 'node:path';
import { artifacts, projectRunner, runner, writeExport } from './archive.js';
import { PACKAGE_ROOT } from './paths.js';
import {
  directory,
  hash,
  journal,
  loadManifest,
  log,
  manifestDigest,
  persist,
  readProjectFile,
  researchRoot,
  serialize,
  uid,
  workDir,
} from './storage.js';
export { activity, journal, log, workDir } from './storage.js';
import {
  defaultPolicy,
  type Plan,
  type Research,
  type Output,
  type Revision,
  type View,
  type Policy,
  type RuleDraft,
} from '../shared/research.js';

const json = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf8'));
export const editToken = (project: Research) => hash(serialize([manifestDigest(project), project.policy]));

export async function loadResearch(id: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const project = await loadManifest(id);
    const [instructions, rules] = await Promise.all([
      readProjectFile(project, 'workspace/AGENTS.md'),
      readProjectFile(project, 'workspace/rules/analysis.md'),
    ]);
    if (manifestDigest(await loadManifest(id)) !== manifestDigest(project)) continue;
    project.policy = {
      instructions: instructions === null ? project.policy.instructions : str(instructions, 12000),
      rules: rules === null ? project.policy.rules : str(rules, 12000),
      check: project.policy.check,
      study: project.policy.study,
    };
    return project;
  }
  throw Error('项目正在更新，请重新打开项目后再操作');
}

async function prepareProject(dir: string, p: Research, plan: Plan) {
  if (process.platform !== 'win32') throw Error('完整科研模式需要 Windows AppContainer');
  for (const file of projectRunner) await copyFile(join(PACKAGE_ROOT, 'python', file), join(dir, file));
  const deps = JSON.stringify(plan.dependencies);
  await writeFile(join(dir, 'analysis.py'), plan.script!);
  await writeFile(
    join(dir, 'pyproject.toml'),
    [
      '[project]',
      'name = "figure-analysis"',
      'version = "0.0.0"',
      'requires-python = "==3.13.*"',
      'dependencies = ' + deps,
      '',
    ].join('\n'),
  );
  const prior = [...p.versions]
    .reverse()
    .find((v) => v.plan.mode === 'full' && JSON.stringify(v.plan.dependencies) === deps);
  if (prior) {
    for (const file of ['uv.lock', '.python-version']) {
      const bytes = await readFile(join(directory(p.id), prior.id, file));
      if (hash(bytes) !== prior.hashes[file])
        throw Error('项目依赖锁或 Python 版本已改变，请检查 ' + prior.id);
      await writeFile(join(dir, file), bytes);
    }
  }
  await log(
    p.id,
    'environment.prepare',
    (prior ? '复用 ' + prior.id + ' 的锁文件' : '首次解析依赖') + ' · ' + deps,
    prior?.id,
  );
}
async function execute(dir: string, p: Research, plan?: Plan, signal?: AbortSignal) {
  if (plan?.mode === 'full') await prepareProject(dir, p, plan);
  for (const name of runner) await copyFile(join(PACKAGE_ROOT, 'python', name), join(dir, name));
  if (plan?.welch)
    await copyFile(join(PACKAGE_ROOT, 'python', 'figure_stats.py'), join(dir, 'figure_stats.py'));
  if (plan && plan.mode !== 'full' && !plan.welch)
    await copyFile(join(PACKAGE_ROOT, 'scripts', 'replay.mjs'), join(dir, 'replay.mjs'));
  for (const [i] of p.files.entries())
    await copyFile(join(directory(p.id), 'input-' + i), join(dir, 'input-' + i));
  await writeFile(join(dir, 'request.json'), serialize({ files: p.files, plan, ...p.policy }));
  await runLocked(dir, p, plan ? 'run' : 'inspect', plan?.mode === 'full', signal);
  return json<Output>(join(dir, 'result.json'));
}

async function runLocked(
  dir: string,
  p: Research,
  mode: 'run' | 'inspect' | 'check' | 'preview',
  full: boolean,
  signal?: AbortSignal,
) {
  const uv = executable('uv');
  if (!uv) throw Error('交互改图需要 uv，请安装后重启 DSH。');
  try {
    const { stdout } = await promisify(execFile)(
      uv,
      ['run', '--locked', join(PACKAGE_ROOT, 'python', 'research.py'), mode, '--workdir'],
      {
        cwd: dir,
        windowsHide: true,
        timeout: full ? 360000 : 120000,
        signal,
        env: {
          ...process.env,
          DSHFW_ENV_ROOT: join(directory(p.id), 'environments'),
          PYTHONUTF8: '1',
          MPLBACKEND: 'Agg',
        },
        maxBuffer: 1024 * 1024,
      },
    );
    return stdout;
  } catch (e) {
    if (signal?.aborted) throw Error('分析已停止');
    throw Error(
      String((e as { stderr?: string }).stderr || e)
        .trim()
        .slice(-1400),
    );
  }
}
export async function createResearch(
  input: { name: string; data: string }[],
  config?: Record<string, any>,
  template?: { project: Research; version: Revision },
) {
  if (!Array.isArray(input) || !input.length || input.length > 16) throw Error('请提供 1 至 16 个文件');
  const id = 'w-' + uid(),
    dir = directory(id);
  await mkdir(workDir(id), { recursive: true });
  const temp = join(dir, 'inspect');
  try {
    const p: Research = {
      schemaVersion: 2,
      id,
      name: basename(str(input[0].name, 200)) + (input.length > 1 ? ' 等 ' + input.length + ' 个文件' : ''),
      files: [],
      profiles: [],
      policy: config
        ? {
            ...defaultPolicy,
            instructions: str(config.agentsMd || defaultPolicy.instructions, 12000),
            study: studyConfig(config),
          }
        : defaultPolicy,
      versions: [],
    };
    if (template) {
      const { policy } = template.version;
      p.policy = {
        ...structuredClone(policy),
        study: policy.study && { ...structuredClone(policy.study), evidence: [] },
      };
    }
    for (const [i, file] of input.entries()) {
      const name = basename(str(file.name, 200));
      if (!/\.(csv|tsv|xlsx|jsonl?)$/i.test(name) || p.files.some((f) => f.name === name))
        throw Error('文件类型不支持或文件名重复');
      const bytes = Buffer.from(str(file.data, 20 * 1024 ** 2), 'base64');
      if (!bytes.length) throw Error('文件为空');
      await writeFile(join(dir, 'input-' + i), bytes);
      p.files.push({ name, sha256: hash(bytes), bytes: bytes.length });
    }
    await mkdir(temp);
    const data = await execute(temp, p);
    p.profiles = data.profiles;
    if (template) reusablePlan(template.project, template.version, p);
    else if (p.policy.study) {
      bindSamples(p, welchPlan(p.policy.study.task), data.rows);
      if (config?.name) p.name = str(config.name, 120);
      await log(id, 'study.imported', '任务配置 · ' + hash(serialize(config)));
    }
    await writeFile(join(dir, 'profile.json'), JSON.stringify(data));
    await writeFile(join(workDir(id), 'AGENTS.md'), p.policy.instructions);
    await mkdir(join(workDir(id), 'rules'), { recursive: true });
    await writeFile(join(workDir(id), 'rules', 'analysis.md'), p.policy.rules ?? '');
    await log(id, 'data.imported', p.files.map((f) => f.name + ' · ' + f.sha256).join('\n'));
    await log(id, 'data.profiled', p.profiles.length + ' 张表 · ' + data.rows.length + ' 条原始记录');
    await persist(p);
    return p;
  } catch (error) {
    // Only this import owns the freshly allocated project directory.
    await rm(dir, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
export async function reuse(source: Research, v: Revision, files: { name: string; data: string }[]) {
  await verified(source, v, false);
  const p = await createResearch(files, undefined, { project: source, version: v });
  const plan = reusablePlan(source, v, p);
  const recipe = { project: source.id, version: v.id, hash: v.hashes['request.json'] };
  await log(p.id, 'workflow.reused', serialize(recipe));
  if (plan.mode === 'full')
    return { ...(await view(p.id, '')), projectDraft: plan, note: '请重新核对依赖及脚本后运行' };
  try {
    const next = await analyze(p, '', plan, '复用流程', undefined, undefined, recipe);
    return { ...(await view(p.id, next.id)), note: '已用新数据重算，未带入原来的排除、样本标注或复核记录。' };
  } catch (e) {
    await log(p.id, 'workflow.failed', String(e));
    return { ...(await view(p.id, '')), note: '新数据已导入，流程未成功。' + String(e) };
  }
}

function ruleText(policy: Policy) {
  return { instructions: policy.instructions, rules: policy.rules ?? '', check: policy.check };
}
function baseline(p: Research) {
  return hash(
    serialize([p.policy, p.versions.map((v) => [v.id, v.hashes['result.json'], v.hashes['review.json']])]),
  );
}
export async function stageRule(p: Research, version: string, input: unknown, signal?: AbortSignal) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((k) => !['reason', 'instructions', 'rules', 'check'].includes(k))
  )
    throw Error('规则草案仅接受 reason、instructions、rules、check');
  const spec = input as Record<string, string>;
  const reason = str(spec.reason, 500).trim();
  const active = ruleText(p.policy);
  const prior = p.proposal?.baseline === baseline(p) ? p.proposal.candidate : active;
  const candidate = {
    instructions: str(spec.instructions ?? prior.instructions, 12000),
    rules: str(spec.rules ?? prior.rules, 12000),
    check: str(spec.check ?? prior.check, 4000).trim(),
  };
  if (!reason || !candidate.instructions.trim() || !candidate.check)
    throw Error('请说明改动原因并保留约定和检查');
  if (serialize(candidate) === serialize(active)) throw Error('与现行规则相同，无需启用');
  const v = revision(p, version);
  if (!v) throw Error('请先保留一个数据或图形版本，以便试跑新规则');
  const cases = [
    v,
    ...p.versions
      .filter((item) => item.id !== v.id)
      .reverse()
      .slice(0, 3),
  ];
  const temp = join(directory(p.id), 'preview-' + uid());
  await mkdir(temp);
  try {
    await log(p.id, 'rules.preview', '试跑 ' + cases.map((c) => c.id).join('、'), v.id);
    await writeFile(
      join(temp, 'request.json'),
      serialize({ active: active.check, candidate: candidate.check, count: cases.length }),
    );
    for (const [index, item] of cases.entries()) {
      const result = await readOutput(p, item);
      const receipt = result.receipt;
      const statistics = receipt
        ? {
            groups: receipt.groupStats,
            primary: receipt.primary,
            pairs: receipt.pairs,
            effective: receipt.effective,
          }
        : {};
      await writeFile(
        join(temp, 'case-' + index + '.json'),
        JSON.stringify({ result, plan: item.plan, statistics }),
      );
    }
    const results: (true | string)[][] = JSON.parse(await runLocked(temp, p, 'preview', false, signal));
    signal?.throwIfAborted();
    const proposal: RuleDraft = {
      id: uid(),
      version: v.id,
      baseline: baseline(p),
      candidate,
      reason,
      tests: cases.map((item, i) => ({ version: item.id, before: results[i][0], after: results[i][1] })),
    };
    const previous = p.proposal;
    p.proposal = proposal;
    try {
      await persist(p);
    } catch (error) {
      if (previous) p.proposal = previous;
      else delete p.proposal;
      throw error;
    }
    await log(p.id, 'rules.proposed', reason, v.id);
    return proposal;
  } catch (error) {
    await log(p.id, 'rules.failed', String(error), v.id);
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
export async function decideRule(p: Research, v: Revision, token: string, approve: boolean) {
  const draft = p.proposal;
  if (!draft || draft.id !== token) throw Error('草案已更新或已处理，请重新核对');
  if (!approve) {
    delete p.proposal;
    await persist(p);
    await log(p.id, 'rules.dismissed', draft.reason, v.id);
    return;
  }
  if (draft.version !== v.id || draft.baseline !== baseline(p))
    throw Error('基准版本、规则或复核记录已变化，请重新试跑');
  for (const t of draft.tests) await readOutput(p, revision(p, t.version)!);
  await saveRules(p, draft.candidate, draft);
}
export async function saveRules(p: Research, raw: Policy, draft?: RuleDraft) {
  const previous = ruleText(p.policy);
  p.policy = {
    instructions: str(raw.instructions, 12000),
    rules: str(raw.rules ?? '', 12000),
    check: str(raw.check, 4000),
    study: p.policy.study,
  };
  if (!p.policy.instructions.trim() || !p.policy.check.trim()) throw Error('请填写项目约定和可执行检查');
  delete p.proposal;
  (p.ruleHistory ??= []).push({
    time: new Date().toISOString(),
    reason: draft?.reason ?? '手动更新规则',
    previous,
    next: ruleText(p.policy),
    tests: draft?.tests ?? [],
  });
  await persist(p, {
    files: [
      { name: 'workspace/rules/analysis.md', text: p.policy.rules ?? '' },
      { name: 'workspace/AGENTS.md', text: p.policy.instructions },
    ],
  });
  await log(p.id, 'rules.changed', draft?.reason ?? '手动更新规则，重新分析后生效');
}
export function revision(p: Research, id?: string) {
  const v = id ? p.versions.find((v) => v.id === id) : p.versions.at(-1);
  if (id && !v) throw Error('找不到该版本');
  return v;
}
export async function resolveSelection(p: Research, base: Revision | undefined, selection: unknown) {
  if (!Array.isArray(selection) || selection.length > 3000 || selection.some((id) => typeof id !== 'string'))
    throw Error('无效的图形选择');
  if (!selection.length) return [];
  if (!base) throw Error('请选择分析版本');
  const out = await readOutput(p, base);
  const byId = new Map(out.points.map((pt) => [pt.id, pt]));
  return [...new Set<string>(selection)].map((id) => {
    const pt = byId.get(id);
    if (!pt) throw Error('所选对象不属于该版本');
    return pt;
  });
}

export async function trial(
  p: Research,
  base: Revision,
  selection: unknown,
  reason: unknown,
  signal?: AbortSignal,
) {
  const why = str(reason, 500).trim();
  if (!why) throw Error('请说明排除试算的依据');
  const points = await resolveSelection(p, base, selection);
  if (!points.length || points.length >= base.count)
    throw Error('试算需要选择部分图形对象，至少保留一个对象');
  if (serialize(base.policy) !== serialize(p.policy)) throw Error('规则已经更新，先重算基准版本');
  if (base.plan.mode === 'full') await verified(p, base, false);
  const records = points.flatMap((pt) => pt.records);
  return analyze(p, base.id, base.plan, '排除试算', signal, { records, reason: why });
}

async function reuseStage(p: Research, base: Revision, temp: string, name: string) {
  const bytes = await readFile(join(directory(p.id), base.id, name));
  if (hash(bytes) !== base.hashes[name]) throw Error('上游数据已改变 · ' + name);
  await writeFile(join(temp, name), bytes);
}

export async function analyze(
  p: Research,
  parent: string,
  raw: Plan,
  author: string,
  signal?: AbortSignal,
  exclusion?: NonNullable<Plan['exclusions']>[number],
  recipe?: Revision['validation']['recipe'],
) {
  const plan = planOf(raw),
    base = revision(p, parent),
    id = 'v' + (p.versions.length + 1);
  if (raw.clean === undefined && base?.plan.clean) plan.clean = base.plan.clean;
  if (exclusion && plan.labels)
    plan.labels = plan.labels.filter((l) => !l.records.some((id) => exclusion.records.includes(id)));
  // Only the explicit trial action may extend a version's exclusion list.
  const exclusions = structuredClone(base?.plan.exclusions ?? []);
  if (exclusion) exclusions.push(exclusion);
  if (exclusions.length) plan.exclusions = exclusions;
  const mapping = p.policy.study?.task.mapping ?? base?.evidenceMapping ?? plan.welch?.mapping;
  if (mapping) {
    if (
      plan.welch &&
      (['sampleId', 'group', 'value'] as const).some((k) => plan.welch!.mapping[k] !== mapping[k])
    )
      throw Error('该分支已绑定样本、分组和数值列，请从原始版本重新分析');
    bindSamples(p, plan, (await readOutput(p)).rows, mapping);
  }
  const dir = directory(p.id),
    temp = join(dir, 'staging-' + uid());
  await mkdir(temp);
  await log(p.id, 'transform.before', author + ' · ' + plan.title, base?.id);
  try {
    if (plan.mode === 'full')
      await log(
        p.id,
        exclusion ? 'environment.trial' : 'environment.approved',
        '脚本 SHA-256 ' +
          hash(plan.script!) +
          ' · 计划 SHA-256 ' +
          hash(serialize(plan)) +
          ' · ' +
          JSON.stringify(plan.dependencies),
        base?.id,
      );
    const stages = await prepareStages(dir, temp, plan, id, base);
    await log(
      p.id,
      'workflow.input',
      stages.table === id
        ? plan.clean
          ? '执行清洗脚本'
          : '读取原始记录'
        : '核验并沿用 ' + stages.table + ' 的数据表',
      id,
    );
    // Appearance-only edits reuse the parent's verified table, analysis and
    // statistics. Only the rule check and the Node-side figure are repeated.
    const reused = !!plan.welch && !!base && plan.mode !== 'full' && stages.analysis !== id;
    let out: Output;
    if (reused) {
      for (const name of ['clean.csv', 'welch.csv']) await reuseStage(p, base, temp, name);
      for (const name of runner)
        await copyFile(join(PACKAGE_ROOT, 'python', name), join(temp, name));
      for (const [i] of p.files.entries())
        await copyFile(join(directory(p.id), 'input-' + i), join(temp, 'input-' + i));
      await writeFile(join(temp, 'request.json'), serialize({ files: p.files, plan, ...p.policy }));
      out = await readOutput(p, base);
      await log(p.id, 'statistics.before', '沿用 ' + base.id + ' 的检验回执', id);
      await log(p.id, 'rules.before', '根据最终统计回执检查规则', id);
      await writeFile(join(temp, 'result.json'), serialize(out));
      out.verdict = JSON.parse(await runLocked(temp, p, 'check', false, signal));
      await writeStatistics(temp, p, id, plan, out);
      await log(
        p.id,
        'statistics.welch',
        JSON.stringify({ primary: out.receipt?.primary, excluded: out.receipt?.excluded }),
        id,
      );
    } else {
      if (plan.welch) {
        await log(
          p.id,
          'statistics.before',
          stages.analysis === id ? '计算 Welch 检验' : '沿用 ' + stages.analysis + ' 的检验回执',
          id,
        );
        await log(p.id, 'rules.before', '根据最终统计回执检查规则', id);
      }
      out = await execute(temp, p, plan, signal);
      if (plan.welch) {
        await writeStatistics(temp, p, id, plan, out);
        await log(
          p.id,
          'statistics.welch',
          JSON.stringify({ primary: out.receipt?.primary, excluded: out.receipt?.excluded }),
          id,
        );
      }
    }
    if (mapping) bindSamples(p, plan, out.rows, mapping);
    signal?.throwIfAborted();
    const python = plan.mode === 'full' ? undefined : out.runtime?.python;
    if (python) await writeFile(join(temp, '.python-version'), python);
    const hashes: Record<string, string> = {};
    for (const name of artifacts(plan, python))
      if (name !== 'validation.json') hashes[name] = hash(await readFile(join(temp, name)));
    const validation = await acceptance(temp, plan, out, stages, hashes, base, recipe);
    const proof = serialize(validation);
    await writeFile(join(temp, 'validation.json'), proof);
    hashes['validation.json'] = hash(proof);
    signal?.throwIfAborted();
    const v: Revision = {
      validation,
      evidenceMapping: mapping,
      requiredEvidence: requiredEvidence(plan, mapping, out),
      id,
      parent: base?.id ?? '',
      time: new Date().toISOString(),
      author,
      plan,
      policy: p.policy,
      hashes,
      python,
      count: out.points.length,
      dropped: out.dropped.length,
      verdict: out.verdict,
    };
    p.versions.push(v);
    try {
      await persist(p, { version: { id, staging: temp } });
    } catch (error) {
      p.versions.pop();
      throw error;
    }
    await log(
      p.id,
      'transform.completed',
      out.rows.length + ' 条输入 · ' + out.dropped.length + ' 条未纳入',
      id,
    );
    await log(p.id, 'rules.checked', out.verdict === true ? '通过' : out.verdict, id);
    if (out.environment)
      await log(
        p.id,
        'environment.locked',
        out.environment.isolation +
          ' · Python ' +
          out.environment.python +
          ' · uv.lock ' +
          out.environment.lock,
        id,
      );
    if (validation.annotations.length)
      await log(
        p.id,
        'labels.verified',
        validation.annotations.map((l) => l.target + ' · ' + l.text).join('、'),
        id,
      );
    await log(p.id, 'workflow.stages', serialize(validation.stages), id);
    if (plan.analysis || Object.keys(out.analysis ?? {}).length)
      await log(p.id, 'analysis.completed', serialize(out.analysis), id);
    await log(
      p.id,
      plan.kind === 'table' ? 'table.created' : 'figure.rendered',
      validation.changes.join('、') + ' · ' + (out.verdict === true ? '规则通过' : out.verdict),
      id,
    );
    if (exclusion)
      await log(p.id, 'trial.excluded', exclusion.records.length + ' 条 · ' + exclusion.reason, id);
    await log(p.id, 'version.created', base ? '基于 ' + base.id : '初始分析', id);
    return v;
  } catch (e) {
    await log(p.id, 'analysis.failed', String(e), base?.id);
    throw e;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
export async function readOutput(p: Research, v?: Revision) {
  if (!v) return json<Output>(join(directory(p.id), 'profile.json'));
  const bytes = await readFile(join(directory(p.id), v.id, 'result.json'));
  if (hash(bytes) !== v.hashes['result.json']) throw Error('分析结果已改变');
  return JSON.parse(bytes.toString()) as Output;
}
async function verified(p: Research, v: Revision, requireVerdict = true, audit = false) {
  const dir = directory(p.id),
    path = join(dir, v.id);
  if (serialize((await loadResearch(p.id)).policy) !== serialize(v.policy))
    throw Error('规则已经更新，请重新运行分析');
  for (const [i, file] of p.files.entries()) {
    for (const base of [dir, path])
      if (hash(await readFile(join(base, 'input-' + i))) !== file.sha256)
        throw Error('原件指纹不匹配 · ' + file.name);
  }
  if (audit) await log(p.id, 'check.input', p.files.length + ' 份原件与留版指纹一致', v.id);
  for (const name of artifacts(v.plan, v.python))
    if (hash(await readFile(join(dir, v.id, name))) !== v.hashes[name]) throw Error('归档校验失败 · ' + name);
  const request = await json<any>(join(path, 'request.json'));
  if (serialize(request) !== serialize({ files: p.files, plan: v.plan, ...v.policy }))
    throw Error('处理脚本或规则快照与回执不一致');
  const out = await readOutput(p, v);
  if (audit) await log(p.id, 'check.archive', '版本文件、处理脚本与规则快照一致', v.id);
  if (requireVerdict && out.verdict !== true) throw Error(out.verdict);
  return out;
}
export async function validate(p: Research, v: Revision) {
  await log(p.id, 'check.start', '核验当前版本的导出条件', v.id);
  const result = await verified(p, v, true, true);
  await log(p.id, 'check.policy', '当前规则与留版一致，分析检查通过', v.id);
  if (result.dropped.length) {
    const text = await readProjectFile(p, v.id + '/review.json');
    if (text !== null && hash(text) !== v.hashes['review.json'])
      throw Error('复核记录已改变，请重新复核');
    const review = text === null ? null : JSON.parse(text) as ReviewRecord;
    evidenceSnapshotFor(
      v.requiredEvidence,
      p.policy.study?.evidence,
      review?.evidence,
      p.policy.study?.requirements,
    );
    if (v.requiredEvidence.length)
      await log(p.id, 'check.evidence', v.requiredEvidence.join('、') + ' 的排除证据已核对', v.id);
    if (!review?.reason.trim() || review.digest !== v.hashes['result.json'])
      throw Error('有 ' + result.dropped.length + ' 条未纳入记录，请在「数据」中核对并填写本版本的处理依据');
    await log(p.id, 'check.review', result.dropped.length + ' 条未纳入记录已复核', v.id);
  }
  await log(p.id, 'check.passed', '已满足本版导出条件', v.id);
}
type ReviewRecord = { reason: string; digest: string; evidence?: EvidenceRecord[] };
export async function review(p: Research, v: Revision, reason: string, evidence?: EvidenceRecord[]) {
  const output = await verified(p, v);
  if (!str(reason).trim() || !output.dropped.length) throw Error('请填写实际依据');
  const text = serialize({
    time: new Date().toISOString(),
    reason,
    records: output.dropped,
    evidence: evidenceSnapshotFor(
      v.requiredEvidence,
      p.policy.study?.evidence,
      evidence,
      p.policy.study?.requirements,
    ),
    digest: v.hashes['result.json'],
  });
  v.hashes['review.json'] = hash(text);
  await persist(p, { files: [{ name: v.id + '/review.json', text }] });
  await log(p.id, 'review.recorded', reason, v.id);
}
export async function deliver(p: Research, v: Revision) {
  try {
    await validate(p, v);
    const destination = await writeExport(p, v);
    await log(p.id, 'export.completed', destination, v.id);
    return destination;
  } catch (error) {
    await log(p.id, 'export.blocked', String(error), v.id);
    throw error;
  }
}
export async function view(id: string, version: string): Promise<View> {
  const root = researchRoot();
  await mkdir(root, { recursive: true });
  const projects: View['projects'] = [];
  for (const key of await readdir(root)) {
    const p = await loadManifest(key).catch(() => null);
    if (p) projects.push({ id: key, name: p.name });
  }
  if (!id) return { projects, log: [], capabilities: capabilities() };
  const project = await loadResearch(id),
    v = revision(project, version);
  const log = await journal(id);
  const output = await readOutput(project, v);
  const reviewText = v && await readProjectFile(project, v.id + '/review.json');
  const review = v && reviewText && hash(reviewText) === v.hashes['review.json']
    ? JSON.parse(reviewText) as ReviewRecord
    : null;
  const svg =
    v && v.plan.kind !== 'table' ? await readFile(join(directory(id), v.id, 'figure.svg')) : undefined;
  if (svg && v && hash(svg) !== v.hashes['figure.svg']) throw Error('图片已改变');
  return {
    projects,
    capabilities: capabilities(),
    project,
    editToken: editToken(project),
    version: v,
    output,
    evidence: review && v && review.digest === v.hashes['result.json'] ? review.evidence : undefined,
    review: review && v && review.digest === v.hashes['result.json'] ? review.reason : undefined,
    svg: svg?.toString('base64'),
    log,
  };
}
