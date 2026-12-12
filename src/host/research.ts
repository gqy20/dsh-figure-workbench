import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { appendFile, readFile, writeFile, copyFile, rename, mkdir, readdir, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { capabilities, executable } from './runtime.js';
import { join, basename, dirname } from 'node:path';
import { dataRoot, PACKAGE_ROOT } from './paths.js';
import {
  defaultPolicy,
  type Plan,
  type Research,
  type Output,
  type Revision,
  type View,
  type Policy,
  type Journal,
} from '../shared/research.js';

const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const root = () => join(dataRoot(), 'research');
const json = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf8'));
const serialize = (v: unknown) => JSON.stringify(v, null, 2);
const directory = (id: string) => {
  if (!/^w-[a-f0-9]{32}$/.test(id)) throw Error('无效项目');
  return join(root(), id);
};
const uid = () => randomUUID().replaceAll('-', '');
const manifest = (id: string) => join(directory(id), 'project.json');
export async function loadResearch(id: string) {
  const project = await json<Research>(manifest(id));
  const instructions = await readFile(join(workDir(id), 'AGENTS.md'), 'utf8');
  const rules = await readFile(join(workDir(id), 'rules', 'analysis.md'), 'utf8');
  project.policy = {
    instructions: str(instructions, 12000),
    rules: str(rules, 12000),
    check: project.policy.check,
  };
  return project;
}
export const workDir = (id: string) => join(directory(id), 'workspace');
async function persist(p: Research) {
  const tmp = manifest(p.id) + '.' + uid();
  await writeFile(tmp, serialize(p));
  await rename(tmp, manifest(p.id));
}
export async function log(id: string, event: string, message: string, version = '') {
  const entry = { time: new Date().toISOString(), event, message: message.slice(0, 6000), version };
  await appendFile(join(directory(id), 'events.jsonl'), JSON.stringify(entry) + '\n');
}
function str(x: unknown, limit = 4000) {
  if (typeof x !== 'string' || x.length > limit) throw Error('缺少文本字段或内容过长');
  return x;
}
function dependencies(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length > 32) throw Error('依赖须为包名列表，最多 32 项');
  const names = new Set<string>();
  return raw
    .map((item) => {
      const dep = str(item, 120).trim();
      const match =
        /^([A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*)(?:(?:==|>=|<=|!=|~=|>|<)[0-9][a-zA-Z0-9.]*)(?:,(?:==|>=|<=|!=|~=|>|<)[0-9][a-zA-Z0-9.]*)*$/.exec(
          dep,
        ) ?? /^([A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*)$/.exec(dep);
      if (!match) throw Error('只允许 PyPI 包名和版本约束，例如 numpy>=2，不支持网址、路径和安装参数');
      const name = match[1].toLowerCase().replace(/[_.]/g, '-');
      if (names.has(name)) throw Error('依赖重复：' + name);
      names.add(name);
      return dep;
    })
    .sort();
}
export function planOf(raw: Plan): Plan {
  if (raw?.mode !== undefined && !['light', 'full'].includes(raw.mode)) throw Error('未知运行模式');
  const full = raw?.mode === 'full';
  if (
    !raw ||
    !['scatter', 'line', 'bar', 'heatmap'].includes(raw.kind) ||
    !(full ? str(raw.script, 24000) : str(raw.map, 12000)).trim()
  )
    throw Error('请提供图型与处理脚本');
  if (
    raw.colors &&
    (!Array.isArray(raw.colors) || raw.colors.length > 60 || raw.colors.some((c) => !/^#[0-9a-f]{6}$/i.test(c)))
  )
    throw Error('颜色须为 #RRGGBB');
  return {
    title: str(raw.title, 160),
    xlabel: str(raw.xlabel, 128),
    ylabel: str(raw.ylabel, 128),
    kind: raw.kind,
    ...(full
      ? {
          mode: 'full' as const,
          script: raw.script!.replace(/\r\n?/g, '\n'),
          dependencies: dependencies(raw.dependencies ?? []),
        }
      : {}),
    map: full ? '' : raw.map,
    reduce: full ? '' : str(raw.reduce ?? ''),
    analysis: full ? '' : str(raw.analysis ?? '', 8000),
    colors: raw.colors ?? [],
  };
}
const runner = ['research.py', 'research.py.lock'];
const projectRunner = ['project_env.py', 'worker.py', 'isolation.py'];
const portableFiles = [
  'portable.mjs',
  'package.json',
  'nodeWorkerEntry.js',
  'worker-thread.bundle.js',
  'LICENSE-preview2-shim',
  'LICENSE-monty',
  'LICENSE-csv-parse',
  ...['', '2', '3', '4'].map((n) => 'component/monty.component.core' + n + '.wasm'),
].map((file) => 'portable/' + file);
const artifacts = (plan: Plan, portable = false) => [
  'request.json',
  'result.json',
  'figure.svg',
  'clean.csv',
  ...(portable ? portableFiles : runner),
  ...(plan.mode === 'full'
    ? [...projectRunner, 'analysis.py', 'pyproject.toml', 'uv.lock', '.python-version', 'environment.json']
    : []),
];

// Keep one immutable copy per digest in a project. Only the installed runtime executes in DSH.
function artifactPath(root: string, v: Revision, name: string) {
  if (!name.startsWith('portable/')) return join(root, v.id, name);
  const digest = v.hashes[name];
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('缺少内置运行器指纹');
  return join(root, 'runtimes', digest);
}
async function snapshotRuntime(root: string, hashes: Record<string, string>) {
  const store = join(root, 'runtimes');
  await mkdir(store, { recursive: true });
  for (const name of portableFiles) {
    const bytes = await readFile(join(PACKAGE_ROOT, 'host', name));
    const digest = hash(bytes),
      target = join(store, digest);
    try {
      await writeFile(target, bytes, { flag: 'wx' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      if (hash(await readFile(target)) !== digest) throw Error('内置运行器归档已改变');
    }
    hashes[name] = digest;
  }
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
      if (hash(bytes) !== prior.hashes[file]) throw Error('项目依赖锁或 Python 版本已改变，请检查 ' + prior.id);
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
  const uv = executable('uv');
  if (!uv && plan?.mode === 'full')
    throw Error('完整科研模式需要 uv。请安装 uv 并重启 DSH，或切换到轻量模式。');
  if (plan?.mode === 'full') await prepareProject(dir, p, plan);
  if (uv) for (const name of runner) await copyFile(join(PACKAGE_ROOT, 'python', name), join(dir, name));
  for (const [i] of p.files.entries())
    await copyFile(join(directory(p.id), 'input-' + i), join(dir, 'input-' + i));
  await writeFile(join(dir, 'request.json'), serialize({ files: p.files, plan, ...p.policy }));
  if (!uv) {
    await log(p.id, 'runtime.builtin', '未找到 uv · 内置 Monty WASM · ' + (plan ? '运行' : '导入'));
    const url = pathToFileURL(join(PACKAGE_ROOT, 'host', 'portable', 'portable.mjs'));
    const { runPortable } = await import(url.href);
    await runPortable(dir, signal);
    return json<Output>(join(dir, 'result.json'));
  }
  try {
    await promisify(execFile)(
      uv,
      ['run', '--locked', join(PACKAGE_ROOT, 'python', 'research.py'), plan ? 'run' : 'inspect', '--workdir'],
      {
        cwd: dir,
        windowsHide: true,
        timeout: plan?.mode === 'full' ? 360000 : 120000,
        signal,
        env: {
          ...process.env,
          DSHFW_ENV_ROOT: join(directory(p.id), 'environments'),
          PYTHONDONTWRITEBYTECODE: '1',
          PYTHONUTF8: '1',
          MPLBACKEND: 'Agg',
        },
        maxBuffer: 1024 * 1024,
      },
    );
  } catch (e) {
    if (signal?.aborted) throw Error('分析已停止');
    throw Error(
      String((e as { stderr?: string }).stderr || e)
        .trim()
        .slice(-1400),
    );
  }
  return json<Output>(join(dir, 'result.json'));
}
export async function createResearch(input: { name: string; data: string }[]) {
  if (!Array.isArray(input) || !input.length || input.length > 16) throw Error('请提供 1 至 16 个文件');
  const id = 'w-' + uid(),
    dir = directory(id);
  await mkdir(workDir(id), { recursive: true });
  const temp = join(dir, 'inspect');
  try {
    const p: Research = {
      id,
      name: basename(str(input[0].name, 200)) + (input.length > 1 ? ' 等 ' + input.length + ' 个文件' : ''),
      files: [],
      profiles: [],
      policy: defaultPolicy,
      versions: [],
    };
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
export async function saveRules(p: Research, raw: Policy) {
  p.policy = {
    instructions: str(raw.instructions, 12000),
    rules: str(raw.rules ?? '', 12000),
    check: str(raw.check, 4000),
  };
  if (!p.policy.instructions.trim() || !p.policy.check.trim()) throw Error('请填写项目约定和可执行检查');
  await mkdir(join(workDir(p.id), 'rules'), { recursive: true });
  await writeFile(join(workDir(p.id), 'rules', 'analysis.md'), p.policy.rules ?? '');
  await writeFile(join(workDir(p.id), 'AGENTS.md'), p.policy.instructions);
  await persist(p);
  await log(p.id, 'rules.changed', '已更新规则，历史版本保留原规则快照。请重新运行后导出。');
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

export async function trial(p: Research, base: Revision, selection: unknown, reason: unknown) {
  const why = str(reason, 500).trim();
  if (!why) throw Error('请说明排除试算的依据');
  const points = await resolveSelection(p, base, selection);
  if (!points.length || points.length >= base.count) throw Error('试算需要选择部分图形对象，至少保留一个对象');
  if (serialize(base.policy) !== serialize(p.policy)) throw Error('规则已经更新，先重算基准版本');
  if (base.plan.mode === 'full') await verified(p, base, false);
  const records = points.flatMap((pt) => pt.records);
  return analyze(p, base.id, base.plan, '排除试算', undefined, { records, reason: why });
}

export async function analyze(
  p: Research,
  parent: string,
  raw: Plan,
  author: string,
  signal?: AbortSignal,
  exclusion?: NonNullable<Plan['exclusions']>[number],
) {
  const plan = planOf(raw),
    base = revision(p, parent),
    id = 'v' + (p.versions.length + 1);
  // Only the explicit trial action may extend a version's exclusion list.
  const exclusions = [...(base?.plan.exclusions ?? [])];
  if (exclusion) exclusions.push(exclusion);
  if (exclusions.length) plan.exclusions = exclusions;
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
    const out = await execute(temp, p, plan, signal);
    signal?.throwIfAborted();
    const hashes: Record<string, string> = {};
    const portable = out.runtime?.engine === 'Monty WASM';
    if (portable) await snapshotRuntime(dir, hashes);
    for (const name of artifacts(plan, portable))
      if (!name.startsWith('portable/')) hashes[name] = hash(await readFile(join(temp, name)));
    const v: Revision = {
      ...(portable ? { portable: true } : {}),
      id,
      parent: base?.id ?? '',
      time: new Date().toISOString(),
      author,
      plan,
      policy: p.policy,
      hashes,
      count: out.points.length,
      dropped: out.dropped.length,
      verdict: out.verdict,
    };
    await rename(temp, join(dir, id));
    p.versions.push(v);
    await persist(p);
    await log(
      p.id,
      'transform.completed',
      out.rows.length + ' 条输入 · ' + out.dropped.length + ' 条未纳入',
      id,
    );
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
    if (plan.analysis || Object.keys(out.analysis ?? {}).length)
      await log(p.id, 'analysis.completed', serialize(out.analysis), id);
    await log(
      p.id,
      'figure.rendered',
      out.points.length + ' 个对象 · ' + (out.verdict === true ? '规则通过' : out.verdict),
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
async function verified(p: Research, v: Revision, requireVerdict = true) {
  const dir = directory(p.id),
    path = join(dir, v.id);
  if (serialize((await loadResearch(p.id)).policy) !== serialize(v.policy))
    throw Error('规则已经更新，请重新运行分析');
  for (const [i, file] of p.files.entries()) {
    for (const base of [dir, path])
      if (hash(await readFile(join(base, 'input-' + i))) !== file.sha256)
        throw Error('原件指纹不匹配 · ' + file.name);
  }
  for (const name of artifacts(v.plan, v.portable))
    if (hash(await readFile(artifactPath(dir, v, name))) !== v.hashes[name])
      throw Error('归档校验失败 · ' + name);
  const request = await json<any>(join(path, 'request.json'));
  if (serialize(request) !== serialize({ files: p.files, plan: v.plan, ...v.policy }))
    throw Error('处理脚本或规则快照与回执不一致');
  const out = await readOutput(p, v);
  if (requireVerdict && out.verdict !== true) throw Error(out.verdict);
  return out;
}
export async function validate(p: Research, v: Revision) {
  const result = await verified(p, v);
  if (result.dropped.length) {
    const review = await json<{ reason: string; digest: string }>(
      join(directory(p.id), v.id, 'review.json'),
    ).catch(() => null);
    if (!review?.reason.trim() || review.digest !== v.hashes['result.json'])
      throw Error('有 ' + result.dropped.length + ' 条未纳入记录，请在「数据」中核对并填写本版本的处理依据');
  }
}
export async function review(p: Research, v: Revision, reason: string) {
  const output = await verified(p, v);
  if (!str(reason).trim() || !output.dropped.length) throw Error('请填写实际依据');
  await writeFile(
    join(directory(p.id), v.id, 'review.json'),
    serialize({
      time: new Date().toISOString(),
      reason,
      records: output.dropped,
      digest: v.hashes['result.json'],
    }),
  );
  await log(p.id, 'review.recorded', reason, v.id);
}
export async function deliver(p: Research, v: Revision) {
  const root = directory(p.id),
    temp = join(root, 'pending-' + uid()),
    dest = join(root, 'export-' + v.id + '-' + uid().slice(0, 8));
  try {
    await validate(p, v);
    await mkdir(temp);
    const names = [
      ...artifacts(v.plan, v.portable),
      ...p.files.map((_, i) => 'input-' + i),
      ...(v.dropped ? ['review.json'] : []),
    ];
    for (const name of names) {
      const bytes = await readFile(artifactPath(root, v, name));
      const expected = v.hashes[name] ?? p.files[Number(name.split('-')[1])]?.sha256;
      if (expected && hash(bytes) !== expected) throw Error('复制时归档已改变');
      await mkdir(dirname(join(temp, name)), { recursive: true });
      await writeFile(join(temp, name), bytes);
    }
    const command = v.portable ? 'node portable/portable.mjs' : 'uv run --locked research.py';
    await writeFile(join(temp, 'manifest.json'), serialize({ version: v, files: p.files, command }));
    await writeFile(
      join(temp, 'README.txt'),
      (v.plan.mode === 'full'
        ? '完整科研模式需要 Windows AppContainer。analysis.py 为本次执行代码，uv.lock、.python-version 和 environment.json 记录依赖和解释器。请先核对代码和归档指纹。\\n'
        : '') +
        (v.portable ? '内置模式使用 Node.js 22.18 或更新版本，无需 uv。请先核对归档来源和指纹。\n' : '') +
        '在本目录执行 ' +
        command +
        ' 可重算。input-N 是原始文件，名称与指纹见 manifest.json。request.json 包含处理代码与规则。result.json 保存逐条映射与排除原因。请勿公开包含敏感数据的原始文件。',
    );
    await rename(temp, dest);
    await log(p.id, 'export.completed', dest, v.id);
    return dest;
  } catch (e) {
    await log(p.id, 'export.blocked', String(e), v.id);
    throw e;
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
}
export async function view(id: string, version: string, agent: string): Promise<View> {
  await mkdir(root(), { recursive: true });
  const projects: View['projects'] = [];
  for (const key of await readdir(root())) {
    const p = await json<Research>(join(root(), key, 'project.json')).catch(() => null);
    if (p) projects.push({ id: key, name: p.name });
  }
  if (!id) return { projects, agent, log: [], capabilities: capabilities() };
  const project = await loadResearch(id),
    v = revision(project, version);
  const log = (await readFile(join(directory(id), 'events.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .slice(-150)
    .map((line) => JSON.parse(line) as Journal);
  const output = await readOutput(project, v);
  const review = v
    ? await json<{ reason: string; digest: string }>(join(directory(id), v.id, 'review.json')).catch(() => null)
    : null;
  const svg = v ? await readFile(join(directory(id), v.id, 'figure.svg')) : undefined;
  if (svg && v && hash(svg) !== v.hashes['figure.svg']) throw Error('图片已改变');
  return {
    projects,
    capabilities: capabilities(),
    project,
    version: v,
    output,
    review: review && v && review.digest === v.hashes['result.json'] ? review.reason : undefined,
    svg: svg?.toString('base64'),
    log,
    agent,
  };
}
