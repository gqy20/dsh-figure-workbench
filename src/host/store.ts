/**
 * Project persistence: every project owns its source copy, versions, receipts,
 * definitions and run log. Switching projects can only read that project's
 * directory, so state cannot leak between materials.
 */
import { createHash, randomUUID } from 'node:crypto';
import { appendFile, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  DEFAULT_EVIDENCE_FIELDS,
  emptyFigure,
  normalizeFigure,
  rulesSnapshot,
} from '../shared/figure.js';
import type {
  DatasetInfo,
  EvidenceRecord,
  ExportResult,
  FigureSpec,
  HookDefinition,
  Project,
  ProjectBundle,
  ProjectDefinitions,
  ProjectSummary,
  RuleDefinition,
  RunEntry,
  SampleRow,
  StatsReceipt,
  VersionKind,
  VersionModelInfo,
  VersionRecord,
} from '../shared/types.js';
import {
  PACKAGE_ROOT,
  ensureDir,
  looksLikeCsv,
  projectDir,
  sanitizeFileBase,
  tmpDir,
} from './paths.js';
import { captureVersion, digest, installOnce, statsPath } from './archive.js';
import { PYTHON_SCRIPT } from './paths.js';
import { runPythonStats } from './python.js';
import { modelStatus } from './model.js';

interface ProjectFile extends Project {
  seedDataset?: string;
  activeVersionId?: string | null;
}

interface GlobalMeta {
  version: 1;
  lastProjectId: string | null;
}

const SEED_IDS = ['lesson9', 'demo-b'];

let seeded: Promise<void> | undefined;

export function sha256(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function shortId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function readJson<T>(path: string): Promise<T | undefined> {
  try {
    const text = await readFile(path, 'utf8');
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as T;
  } catch {
    return undefined;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await ensureDir(join(path, '..'));
  const text = JSON.stringify(value, null, 2);
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, text + '\n', { flag: 'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

async function writeText(path: string, text: string): Promise<void> {
  await ensureDir(join(path, '..'));
  await writeFile(path, text, 'utf8');
}

export function parseCsvHeader(text: string): string[] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < first.length; index += 1) {
    const char = first[index];
    if (quoted) {
      if (char === '"') {
        if (first[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

async function seedOne(seedId: string): Promise<void> {
  const seedDir = join(PACKAGE_ROOT, 'projects', seedId);
  const seed = await readJson<ProjectFile & { seedDataset: string }>(join(seedDir, 'project.json'));
  if (seed === undefined) return;
  const target = projectDir(seed.id);
  const existing = await readJson<ProjectFile>(join(target, 'project.json'));
  if (existing !== undefined) return;

  const datasetPath = join(PACKAGE_ROOT, seed.seedDataset);
  const bytes = await readFile(datasetPath);
  const hash = sha256(bytes);
  const storedName = `${hash.slice(0, 12)}-${sanitizeFileBase(basename(datasetPath))}`;
  await ensureDir(join(target, 'source'));
  await writeFile(join(target, 'source', storedName), bytes);

  const agentsText = await readFile(join(seedDir, seed.definitions.agents), 'utf8');
  const definitionsText = await readFile(join(seedDir, seed.definitions.rules), 'utf8');
  await writeText(join(target, seed.definitions.agents), agentsText);
  await writeText(join(target, seed.definitions.rules), definitionsText);

  const createdAt = nowIso();
  const project: ProjectFile = {
    schemaVersion: 1,
    id: seed.id,
    name: seed.name,
    description: seed.description,
    createdAt,
    updatedAt: createdAt,
    mapping: seed.mapping,
    groupOrder: seed.groupOrder,
    groupColors: seed.groupColors,
    primaryPair: seed.primaryPair,
    requirements: seed.requirements,
    evidence: seed.evidence,
    dataset: {
      name: basename(datasetPath),
      storedPath: `source/${storedName}`,
      sha256: hash,
      bytes: bytes.byteLength,
      importedAt: createdAt,
      columns: parseCsvHeader(bytes.toString('utf8')),
    },
    definitions: seed.definitions,
    activeVersionId: null,
  };
  await writeJson(join(target, 'project.json'), project);

  const definitions = await readDefinitions(project);
  await appendRun(project, definitions, {
    action: 'dataset.imported',
    label: '导入课堂数据表',
    hookId: 'dataset.imported',
    versionId: null,
    details: {
      dataset: project.dataset.name,
      sha256: project.dataset.sha256,
      bytes: project.dataset.bytes,
      source: project.dataset.storedPath,
      seed: seed.seedDataset,
    },
  });

  const receipt = await computeReceipt(project, []);
  await saveVersion(project, definitions, {
    parentId: null,
    figure: emptyFigure(project.groupOrder),
    kind: 'base',
    title: '初始版本',
    note: '全样本、原始外观。',
    receipt,
    scriptSource: 'manual',
    model: null,
  });
}

export async function ensureSeeded(): Promise<void> {
  if (seeded === undefined) {
    seeded = (async () => {
      await ensureDir(projectsRoot());
      for (const id of SEED_IDS) await seedOne(id);
    })();
  }
  return seeded;
}

function projectsRoot(): string {
  return join(process.env.DSH_HOME ?? process.cwd(), 'figure-workbench', 'projects');
}

async function metaPath(): Promise<string> {
  return join(process.env.DSH_HOME ?? process.cwd(), 'figure-workbench', 'meta.json');
}

export async function readMeta(): Promise<GlobalMeta> {
  return (await readJson<GlobalMeta>(await metaPath())) ?? { version: 1, lastProjectId: null };
}

export async function writeMeta(meta: GlobalMeta): Promise<void> {
  await writeJson(await metaPath(), meta);
}

export async function loadProject(projectId: string): Promise<ProjectFile> {
  const project = await readJson<ProjectFile>(join(projectDir(projectId), 'project.json'));
  if (project === undefined) throw Object.assign(new Error('项目不存在'), { code: 'project-not-found' });
  return project;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  await ensureSeeded();
  let names: string[] = [];
  try {
    names = await readdir(projectsRoot());
  } catch {
    return [];
  }
  const summaries: ProjectSummary[] = [];
  for (const name of names) {
    const project = await readJson<ProjectFile>(join(projectsRoot(), name, 'project.json'));
    if (project === undefined) continue;
    const versions = await readVersions(project);
    const latest = versions.at(-1);
    summaries.push({
      id: project.id,
      name: project.name,
      description: project.description,
      datasetName: project.dataset.name,
      sha256: project.dataset.sha256,
      groups: project.groupOrder,
      samples: latest?.sampleIds.length ?? 0,
      updatedAt: project.updatedAt,
    });
  }
  summaries.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
  return summaries;
}

export async function readDefinitions(project: Project): Promise<ProjectDefinitions> {
  const directory = projectDir(project.id);
  const agents = await readFile(join(directory, project.definitions.agents), 'utf8').catch(
    async () => readFile(join(PACKAGE_ROOT, 'AGENTS.md'), 'utf8'),
  );
  const text = await readFile(join(directory, project.definitions.rules), 'utf8').catch(
    async () => readFile(join(PACKAGE_ROOT, 'definitions.json'), 'utf8'),
  );
  let parsed: { rules?: RuleDefinition[]; hooks?: HookDefinition[] } = {};
  try {
    parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    parsed = {};
  }
  return {
    agentsMd: agents,
    rules: Array.isArray(parsed.rules) ? parsed.rules : [],
    hooks: Array.isArray(parsed.hooks) ? parsed.hooks : [],
    sources: {
      agents: project.definitions.agents,
      definitions: project.definitions.rules,
    },
  };
}

export function datasetPath(project: Project): string {
  return join(projectDir(project.id), project.dataset.storedPath);
}

export async function readVersions(project: Project): Promise<VersionRecord[]> {
  const directory = join(projectDir(project.id), 'versions');
  let names: string[] = [];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const versions: VersionRecord[] = [];
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const version = await readJson<VersionRecord>(join(directory, name));
    if (version !== undefined) versions.push(version);
  }
  versions.sort((left, right) => Number(left.id.slice(1)) - Number(right.id.slice(1)));
  return versions;
}

export async function readReceipt(project: Project, receiptId: string): Promise<StatsReceipt> {
  const receipt = await readJson<StatsReceipt>(join(projectDir(project.id), 'receipts', `${receiptId}.json`));
  if (receipt === undefined) throw Object.assign(new Error('统计回执不存在'), { code: 'receipt-not-found' });
  return receipt;
}

export async function computeReceipt(project: Project, exclude: string[]): Promise<StatsReceipt> {
  const report = await runPythonStats({
    input: datasetPath(project),
    mapping: project.mapping,
    groups: project.groupOrder,
    exclude,
    primaryPair: project.primaryPair,
  });
  if (!report.ok) {
    const message = report.error?.message ?? '统计脚本返回失败';
    throw Object.assign(new Error(message), { code: report.error?.code ?? 'python-failed', details: report.error?.details });
  }
  if (report.input.sha256 !== project.dataset.sha256) {
    throw Object.assign(new Error('统计脚本读到的原表哈希与项目记录不一致，已停止保存回执'), {
      code: 'source-changed',
    });
  }
  const excluded = new Set(exclude);
  const samples: SampleRow[] = report.samples.map((sample) => ({
    ...sample,
    excluded: excluded.has(sample.sampleId),
  }));
  if (report.runtime) {
    const bytes = await readFile(PYTHON_SCRIPT);
    const hash = report.runtime.sourceSha256;
    if (digest(bytes) !== hash) throw new Error('统计脚本在计算期间发生变化');
    await installOnce(statsPath(project.id, hash), bytes);
  }
  const receipt: StatsReceipt = {
    runtime: report.runtime,
    request: { mapping: project.mapping, groups: project.groupOrder, primaryPair: project.primaryPair, exclude },
    id: shortId('r'),
    projectId: project.id,
    createdAt: nowIso(),
    inputName: project.dataset.name,
    inputSha256: report.input.sha256,
    inputPath: report.input.path,
    scriptVersion: report.scriptVersion,
    sampleIds: samples.filter((sample) => !sample.excluded).map((sample) => sample.sampleId),
    excluded: samples.filter((sample) => sample.excluded).map((sample) => sample.sampleId),
    groupOrder: report.groupOrder,
    groupStats: report.groups,
    pairs: report.pairs,
    primary: report.primary,
    invalid: report.invalid,
    effective: report.effective,
    samples,
  };
  await writeJson(join(projectDir(project.id), 'receipts', `${receipt.id}.json`), receipt);
  return receipt;
}

export async function appendRun(
  project: Project,
  definitions: ProjectDefinitions,
  entry: {
    action: string;
    label: string;
    hookId: string;
    versionId: string | null;
    details: Record<string, unknown>;
  },
): Promise<RunEntry> {
  const record: RunEntry = {
    id: shortId('run'),
    at: nowIso(),
    projectId: project.id,
    action: entry.action,
    label: entry.label,
    hookId: entry.hookId,
    versionId: entry.versionId,
    details: entry.details,
    rules: rulesSnapshot(definitions),
    definition: {
      agents: project.definitions.agents,
      rules: project.definitions.rules,
      hookId: entry.hookId,
    },
  };
  await ensureDir(join(projectDir(project.id), 'logs'));
  await appendFile(join(projectDir(project.id), 'logs', 'runs.jsonl'), `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}

export async function readRuns(project: Project, limit = 120): Promise<RunEntry[]> {
  return (await readAllRuns(project)).slice(-limit).reverse();
}

async function readAllRuns(project: Project): Promise<RunEntry[]> {
  let text = '';
  try {
    text = await readFile(join(projectDir(project.id), 'logs', 'runs.jsonl'), 'utf8');
  } catch {
    return [];
  }
  const entries: RunEntry[] = [];
  for (const line of text.split('\n')) {
    if (line.trim().length === 0) continue;
    try {
      entries.push(JSON.parse(line) as RunEntry);
    } catch {
      // A torn line never invalidates the rest of the log.
    }
  }
  return entries;
}

/**
 * Full history for one version, not the "latest 120 for the project" slice.
 * An old version must still find its guard and files-written events.
 */
export async function readVersionRuns(project: Project, versionId: string, limit = 60): Promise<RunEntry[]> {
  const entries = (await readAllRuns(project)).filter((entry) => entry.versionId === versionId);
  return entries.slice(-limit).reverse();
}

export async function saveVersion(
  project: ProjectFile,
  definitions: ProjectDefinitions,
  input: {
    parentId: string | null;
    figure: FigureSpec;
    kind: VersionKind;
    title: string;
    note: string;
    receipt: StatsReceipt;
    scriptSource: 'manual' | 'model';
    model: VersionModelInfo | null;
  },
): Promise<VersionRecord> {
  const versions = await readVersions(project);
  const figure = normalizeFigure(input.figure, project.groupOrder);
  // One canonical exclusion list: source order, no duplicates. A later removal
  // appended in another order still lands on the same stored list.
  figure.exclude = [...input.receipt.excluded];
  const ids = new Set(input.receipt.samples.map((sample) => sample.sampleId));
  for (const sampleId of Object.keys(figure.labels)) {
    if (!ids.has(sampleId)) throw Object.assign(new Error(`版本引用了不存在的样本：${sampleId}`), { code: 'unknown-sample' });
  }
  for (const sampleId of Object.keys(figure.annotations)) {
    if (!ids.has(sampleId)) throw Object.assign(new Error(`版本引用了不存在的样本：${sampleId}`), { code: 'unknown-sample' });
  }
  const nextNumber = versions.reduce((max, version) => Math.max(max, Number(version.id.slice(1)) || 0), 0) + 1;
  const version: VersionRecord = {
    schemaVersion: 1,
    id: `v${nextNumber}`,
    projectId: project.id,
    parentId: input.parentId,
    kind: input.kind,
    title: input.title,
    note: input.note,
    createdAt: nowIso(),
    figure,
    exclude: input.receipt.excluded,
    receiptId: input.receipt.id,
    sampleIds: input.receipt.sampleIds,
    scriptText: JSON.stringify(figure, null, 2),
    scriptSource: input.scriptSource,
    model: input.model,
  };
  // Publish the completed archive first. A competing save gets the next id.
  for (;;) {
    version.archive = await captureVersion(project, definitions, version, input.receipt);
    const path = join(projectDir(project.id), 'versions', version.id + '.json');
    if (await installOnce(path, JSON.stringify(version, null, 2) + '\n')) break;
    version.id = 'v' + (Number(version.id.slice(1)) + 1);
  }
  project.activeVersionId = version.id;
  project.updatedAt = version.createdAt;
  await writeJson(join(projectDir(project.id), 'project.json'), project);
  await appendRun(project, definitions, {
    action: 'version.saved',
    label: input.title,
    hookId: 'version.saved',
    versionId: version.id,
    details: {
      kind: input.kind,
      parentId: input.parentId,
      receiptId: input.receipt.id,
      samples: input.receipt.sampleIds.length,
      excluded: input.receipt.excluded,
      scriptSource: input.scriptSource,
      model: input.model?.model ?? null,
    },
  });
  return version;
}

export async function readCurrent(
  project: ProjectFile,
): Promise<{ version: VersionRecord; receipt: StatsReceipt } | null> {
  const versions = await readVersions(project);
  const version =
    versions.find((entry) => entry.id === project.activeVersionId) ?? versions.at(-1) ?? null;
  if (version === null) return null;
  const receipt = await readReceipt(project, version.receiptId);
  return { version, receipt };
}

export async function buildBundle(projectId: string): Promise<ProjectBundle> {
  const project = await loadProject(projectId);
  const definitions = await readDefinitions(project);
  const versions = await readVersions(project);
  const current = await readCurrent(project);
  const history = (await readAllRuns(project)).filter(run => run.projectId === project.id).reverse();
  const runs = history.slice(0, 120);
  const active = current?.version;
  const receiptRuns = active ? history.filter(run => run.versionId === active.id).slice(0, 60) : [];
  // Recompute events are written against the parent before the child exists.
  // An appearance-only child may reuse a receipt without any recomputation.
  const changeRuns = active ? history.filter(run =>
    (run.versionId === active.id && run.action === 'version.saved') ||
    (active.kind === 'exclusion' && run.versionId === active.parentId &&
      run.details.receiptId === active.receiptId &&
      (run.action === 'sample.excluded' || run.action === 'figure.recomputed'))
  ) : [];
  const parent = active?.kind === 'exclusion' ? versions.find(v => v.id === active.parentId) : undefined;
  const parentPrimary = parent ? (await readReceipt(project, parent.receiptId)).primary : null;
  const sampleSource = current?.receipt.samples ?? [];
  return {
    project: stripProjectFile(project),
    definitions,
    data: {
      samples: sampleSource,
      invalid: current?.receipt.invalid ?? [],
      groups: project.groupOrder,
      header: project.dataset.columns,
      effective: {
        samples: current?.receipt.sampleIds.length ?? 0,
        excluded: current?.receipt.excluded.length ?? 0,
        invalid: current?.receipt.invalid.length ?? 0,
      },
    },
    versions,
    runs,
    receiptRuns,
    changeRuns,
    parentPrimary,
    current,
    model: modelStatus(),
  };
}

export function stripProjectFile(project: ProjectFile): Project {
  const { seedDataset: _seed, activeVersionId: _active, ...rest } = project;
  void _seed;
  void _active;
  return rest;
}

export interface CreateProjectInput {
  name: string;
  description: string;
  fileName: string;
  csvText: string;
  mapping: Project['mapping'];
  groupOrder: string[];
  groupColors: Record<string, string>;
  primaryPair: [string, string] | null;
  evidence: EvidenceRecord[];
  evidenceFields: string[];
  agentsMd: string;
}

function paletteColor(index: number, palette: string[]): string {
  return palette[index % palette.length] ?? '#2f6fed';
}

export async function createProject(input: CreateProjectInput): Promise<ProjectBundle> {
  await ensureSeeded();
  if (typeof input.name !== 'string' || input.name.trim().length === 0 || input.name.trim().length > 60) {
    throw Object.assign(new Error('项目名必须是 1-60 个字符'), { code: 'bad-name' });
  }
  if (!looksLikeCsv(input.fileName)) throw Object.assign(new Error('只接受 .csv 数据表'), { code: 'bad-file' });
  if (typeof input.csvText !== 'string' || input.csvText.trim().length === 0) {
    throw Object.assign(new Error('CSV 内容为空'), { code: 'empty-csv' });
  }
  const bytes = Buffer.from(input.csvText, 'utf8');
  if (bytes.byteLength > 16 * 1024 * 1024) throw Object.assign(new Error('CSV 超过 16 MiB'), { code: 'too-large' });
  const header = parseCsvHeader(input.csvText);
  for (const [role, column] of Object.entries(input.mapping)) {
    if (!header.includes(column)) {
      throw Object.assign(new Error(`映射的 ${role} 列不存在：${column}`), { code: 'bad-mapping' });
    }
  }
  if (!Array.isArray(input.groupOrder) || input.groupOrder.length === 0) {
    throw Object.assign(new Error('数据表没有可用的分组'), { code: 'no-groups' });
  }
  if (!Array.isArray(input.evidenceFields)) input.evidenceFields = DEFAULT_EVIDENCE_FIELDS;

  const id = `p-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const target = projectDir(id);
  await ensureDir(join(target, 'source'));
  const hash = sha256(bytes);
  const storedName = `${hash.slice(0, 12)}-${sanitizeFileBase(input.fileName)}`;
  await writeFile(join(target, 'source', storedName), bytes);
  await writeText(join(target, 'AGENTS.md'), input.agentsMd);
  const definitionsText = await readFile(join(PACKAGE_ROOT, 'definitions.json'), 'utf8');
  await writeText(join(target, 'definitions.json'), definitionsText);

  const createdAt = nowIso();
  const project: ProjectFile = {
    schemaVersion: 1,
    id,
    name: input.name.trim(),
    description: input.description.trim().slice(0, 300),
    createdAt,
    updatedAt: createdAt,
    mapping: input.mapping,
    groupOrder: input.groupOrder,
    groupColors: Object.fromEntries(
      input.groupOrder.map((group, index) => [group, input.groupColors[group] ?? paletteColor(index, ['#2f6fed', '#0f7c66', '#b4661b', '#7a3fa8', '#c2415a'])]),
    ),
    primaryPair: input.primaryPair,
    requirements: {
      guard: 'strict',
      evidenceFields: input.evidenceFields.filter((field) => field.trim().length > 0),
      minEvidenceChars: 2,
    },
    evidence: input.evidence,
    dataset: {
      name: sanitizeFileBase(input.fileName),
      storedPath: `source/${storedName}`,
      sha256: hash,
      bytes: bytes.byteLength,
      importedAt: createdAt,
      columns: header,
    },
    definitions: { agents: 'AGENTS.md', rules: 'definitions.json' },
    activeVersionId: null,
  };
  await writeJson(join(target, 'project.json'), project);

  const definitions = await readDefinitions(project);
  await appendRun(project, definitions, {
    action: 'dataset.imported',
    label: '导入数据表',
    hookId: 'dataset.imported',
    versionId: null,
    details: {
      dataset: project.dataset.name,
      sha256: hash,
      bytes: project.dataset.bytes,
      columns: header,
      mapping: input.mapping,
      groups: input.groupOrder,
      evidenceSamples: input.evidence.length,
      evidenceFields: project.requirements.evidenceFields,
    },
  });
  try {
    const receipt = await computeReceipt(project, []);
    await saveVersion(project, definitions, {
      parentId: null,
      figure: emptyFigure(project.groupOrder),
      kind: 'base',
      title: '初始版本',
      note: '全样本、原始外观。',
      receipt,
      scriptSource: 'manual',
      model: null,
    });
  } catch (error) {
    await appendRun(project, definitions, {
      action: 'figure.recomputed',
      label: '首次统计失败',
      hookId: 'figure.recomputed',
      versionId: null,
      details: { error: error instanceof Error ? error.message : String(error) },
    });
    throw error;
  }
  const meta = await readMeta();
  await writeMeta({ ...meta, lastProjectId: project.id });
  return buildBundle(project.id);
}

export async function updateProjectConfig(
  projectId: string,
  patch: {
    groupColors?: Record<string, string>;
    primaryPair?: [string, string] | null;
    requirements?: Project['requirements'];
    evidence?: EvidenceRecord[];
    description?: string;
  },
): Promise<ProjectBundle> {
  const project = await loadProject(projectId);
  const oldColors = project.groupColors;
  if (patch.groupColors !== undefined) {
    const colors: Record<string, string> = {};
    for (const group of project.groupOrder) {
      const color = patch.groupColors[group];
      if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) colors[group] = color;
      else colors[group] = project.groupColors[group] ?? '#2f6fed';
    }
    project.groupColors = colors;
  }
  if (patch.primaryPair !== undefined) {
    const pair = patch.primaryPair;
    if (pair !== null) {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((group) => project.groupOrder.includes(group))) {
        throw Object.assign(new Error('主要比较必须是两个已有分组'), { code: 'bad-primary-pair' });
      }
    }
    project.primaryPair = pair;
  }
  if (patch.requirements !== undefined) {
    const fields = Array.isArray(patch.requirements.evidenceFields)
      ? patch.requirements.evidenceFields.filter((field) => field.trim().length > 0)
      : project.requirements.evidenceFields;
    project.requirements = {
      guard: 'strict',
      evidenceFields: fields,
      minEvidenceChars: Number.isFinite(patch.requirements.minEvidenceChars)
        ? Math.max(1, Math.round(patch.requirements.minEvidenceChars))
        : project.requirements.minEvidenceChars,
    };
  }
  if (patch.evidence !== undefined) {
    const statuses = new Set(['documented', 'missing', 'not-required']);
    const known = new Set(project.evidence.map((record) => record.sampleId));
    const incoming = new Map<string, EvidenceRecord>();
    for (const record of patch.evidence) {
      if (typeof record?.sampleId !== 'string' || !known.has(record.sampleId)) continue;
      const status = statuses.has(record.status) ? record.status : 'missing';
      incoming.set(record.sampleId, {
        sampleId: record.sampleId,
        status,
        device: String(record.device ?? '').slice(0, 200),
        failure: String(record.failure ?? '').slice(0, 500),
        source: String(record.source ?? '').slice(0, 200),
        recordedAt: String(record.recordedAt ?? '').slice(0, 60),
        note: String(record.note ?? '').slice(0, 300),
      });
    }
    project.evidence = project.evidence.map((record) => incoming.get(record.sampleId) ?? record);
  }
  if (patch.description !== undefined) project.description = String(patch.description).slice(0, 300);
  project.updatedAt = nowIso();
  const definitions = await readDefinitions(project);
  const colorsChanged = project.groupOrder.some(group => oldColors[group] !== project.groupColors[group]);
  const parent = colorsChanged && project.activeVersionId
    ? (await readVersions(project)).find(version => version.id === project.activeVersionId) : undefined;
  if (parent) {
    await saveVersion(project, definitions, {
      parentId: parent.id, figure: parent.figure, kind: 'appearance', title: '更新分组配色',
      note: '', receipt: await readReceipt(project, parent.receiptId), scriptSource: 'manual', model: null,
    });
  } else {
    await writeJson(join(projectDir(project.id), 'project.json'), project);
  }
  await appendRun(project, definitions, {
    action: 'project.configured',
    label: '更新项目配置',
    hookId: 'version.saved',
    versionId: project.activeVersionId ?? null,
    details: {
      fields: Object.keys(patch),
      primaryPair: project.primaryPair,
      evidenceDocumented: project.evidence.filter((record) => record.status === 'documented').length,
    },
  });
  return buildBundle(project.id);
}

export async function activateProject(projectId: string): Promise<void> {
  const project = await loadProject(projectId);
  const meta = await readMeta();
  await writeMeta({ ...meta, lastProjectId: project.id });
}

export async function activateVersion(projectId: string, versionId: string): Promise<ProjectBundle> {
  const project = await loadProject(projectId);
  const versions = await readVersions(project);
  if (!versions.some((version) => version.id === versionId)) {
    throw Object.assign(new Error('版本不存在'), { code: 'version-not-found' });
  }
  project.activeVersionId = versionId;
  project.updatedAt = nowIso();
  await writeJson(join(projectDir(project.id), 'project.json'), project);
  return buildBundle(project.id);
}

export async function receiptForVersion(project: ProjectFile, version: VersionRecord): Promise<StatsReceipt> {
  return readReceipt(project, version.receiptId);
}

export async function latestReceipt(project: ProjectFile): Promise<StatsReceipt | undefined> {
  const versions = await readVersions(project);
  const latest = versions.at(-1);
  if (latest === undefined) return undefined;
  return readReceipt(project, latest.receiptId);
}

export async function removeProject(projectId: string): Promise<void> {
  const project = await loadProject(projectId);
  const target = projectDir(project.id);
  const info = await stat(target);
  if (!info.isDirectory()) throw new Error('not a directory');
  await import('node:fs/promises').then(({ rm }) => rm(target, { recursive: true, force: true }));
}

export type { ProjectFile };
export type { ExportResult };
