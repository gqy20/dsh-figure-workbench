import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runPythonStats } from './python.js';
import { PYTHON_SCRIPT, PACKAGE_ROOT } from './paths.js';
import {
  DEFAULT_EVIDENCE_FIELDS,
  evidenceProblems,
  renderFigureSvg,
  validateScriptPatch,
  PALETTE,
} from '../shared/figure.js';
import type { EvidenceRecord, StatsReceipt } from '../shared/types.js';
import {
  welchLayout,
  evidenceIds,
  type Plan,
  type Output,
  type Research,
  type WelchTask,
  type StudyConfig,
} from '../shared/research.js';

export const statsFiles = [
  'welch.csv',
  'statistics.json',
  'replay.mjs',
  'welch-request.json',
  'figure_stats.py',
  'receipt.json',
  'renderer.mjs',
  'layout.json',
  'render.mjs',
];
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const json = (v: unknown) => JSON.stringify(v, null, 2);
const field = (s: unknown): s is string => typeof s === 'string' && !!s.trim() && s.length <= 200;
export function parseTask(task: WelchTask): WelchTask {
  if (
    Object.keys(task ?? {}).some((k) => !['mapping', 'primaryPair', 'groupOrder', 'appearance'].includes(k))
  )
    throw Error('不支持的检验参数，标注请使用 figure_edit');
  const { mapping: m, primaryPair: pair, groupOrder: groups, appearance } = task ?? {};
  if (
    !m ||
    ![m.sampleId, m.group, m.value].every(field) ||
    new Set([m.sampleId, m.group, m.value]).size !== 3
  )
    throw Error('请指定不同的样本编号、分组和数值列');
  if (
    pair != null &&
    (!Array.isArray(pair) || pair.length !== 2 || !pair.every(field) || pair[0] === pair[1])
  )
    throw Error('请指定两个不同的比较组');
  if (
    groups != null &&
    (!Array.isArray(groups) || !groups.every(field) || new Set(groups).size !== groups.length)
  )
    throw Error('分组顺序无效');
  return {
    mapping: { sampleId: m.sampleId, group: m.group, value: m.value },
    primaryPair: pair ?? null,
    groupOrder: groups ?? [],
    appearance,
  };
}

// Only an explicitly imported task file or a human review can supply evidence.
// Agent plans never get to declare their own evidence or waive a required field.
export function studyConfig(config: Record<string, any>): StudyConfig {
  const task = parseTask({
    mapping: config.mapping,
    primaryPair: config.primaryPair,
    groupOrder: config.groupOrder,
  });
  const evidence: EvidenceRecord[] = config.evidence ?? [];
  if (
    !Array.isArray(evidence) ||
    evidence.some((r) => !field(r?.sampleId)) ||
    new Set(evidence.map((r) => r.sampleId)).size !== evidence.length
  )
    throw Error('样本证据列表无效或编号重复');
  const fields = config.requirements?.evidenceFields;
  if (fields && (!Array.isArray(fields) || fields.some((x) => !DEFAULT_EVIDENCE_FIELDS.includes(x))))
    throw Error('任务包含不支持的证据字段，请核对后再导入');
  const minEvidenceChars = config.requirements?.minEvidenceChars ?? 2;
  if (
    !Number.isInteger(minEvidenceChars) ||
    minEvidenceChars < 1 ||
    minEvidenceChars > 500 ||
    fields?.length === 0
  )
    throw Error('请核对项目证据要求');
  const requirements = { evidenceFields: fields ?? DEFAULT_EVIDENCE_FIELDS, minEvidenceChars };
  const colors = task.groupOrder?.map((g, i) => config.groupColors?.[g] ?? PALETTE[i % PALETTE.length]);
  return { task, requirements, evidence: evidence.filter((e) => e.status === 'documented'), colors };
}

export function evidenceSnapshotFor(
  ids: string[],
  imported: EvidenceRecord[] = [],
  reviewed: EvidenceRecord[] = [],
  requirements?: StudyConfig['requirements'],
) {
  if (!Array.isArray(reviewed)) throw Error('无效的复核记录');
  const byId = new Map([...imported, ...reviewed].map((r) => [r.sampleId, r]));
  return ids.map((id) => {
    const evidence = byId.get(id);
    const problems = evidenceProblems(evidence, {
      guard: 'strict',
      minEvidenceChars: requirements?.minEvidenceChars ?? 2,
      evidenceFields: requirements?.evidenceFields ?? DEFAULT_EVIDENCE_FIELDS,
    });
    if (!evidence || problems.length)
      throw Error(id + ' 缺少排除证据 · ' + problems.join('、') + '。请在「未纳入」中补全并复核。');
    return evidence;
  });
}

// Bind exclusions to sample identities before running any user-defined map.
// A later change of chart type cannot remove obligations inherited from a parent.
export function bindSamples(
  p: Research,
  plan: Plan,
  rows: Output['rows'],
  m = plan.welch?.mapping ?? p.policy.study?.task.mapping,
) {
  if (!m) return;
  if (
    p.profiles.length !== 1 ||
    !p.profiles[0].columns.includes(m.sampleId) ||
    (!plan.clean && ![m.group, m.value].every((k) => p.profiles[0].columns.includes(k)))
  )
    throw Error('分组检验要求单张表，且三列均存在');
  const seen = new Set<string>();
  for (const { raw, cleaned } of rows) {
    const id = raw[m.sampleId]?.trim();
    if (cleaned && String(cleaned[m.sampleId] ?? '').trim() !== (id ?? ''))
      throw Error('清洗后样本编号与原始记录不一致');
    if (!id) continue;
    if (seen.has(id)) throw Error('样本编号重复，请先核对原表 · ' + id);
    seen.add(id);
  }
  for (const step of plan.exclusions ?? []) {
    const ids = step.records.map((id) => rows[id - 1]?.raw[m.sampleId]?.trim());
    if (ids.some((id) => !id) || (step.samples && json(step.samples) !== json(ids)))
      throw Error('剔除样本编号与原始记录不一致');
    step.samples = ids;
  }
}
export function requiredEvidence(plan: Plan, mapping: WelchTask['mapping'] | undefined, out: Output) {
  const ids = new Set(evidenceIds(plan));
  if (mapping)
    for (const { id } of out.dropped) {
      const row = out.rows[id - 1].raw,
        key = row[mapping.sampleId]?.trim(),
        value = row[mapping.value]?.trim();
      const cleaned = out.rows[id - 1].cleaned;
      const normalized = String(cleaned?.[mapping.value] ?? '').trim();
      if (
        key &&
        ((row[mapping.group]?.trim() && value && Number.isFinite(Number(value))) ||
          (cleaned?.[mapping.group] && normalized && Number.isFinite(Number(normalized))))
      )
        ids.add(key);
    }
  return [...ids];
}
export async function writeStatistics(
  dir: string,
  p: Research,
  version: string,
  plan: Plan,
  out: Output,
  reuse = false,
) {
  const task = plan.welch!;
  const { sampleId, group, value } = task.mapping;
  const raw = out.rows.map((r) => [sampleId, group, value].map((k) => String((r.cleaned ?? r.raw)[k] ?? '')));
  const csv = await readFile(join(dir, 'welch.csv'));
  const mapping = { sampleId: 'sample_id', group: 'group', value: 'value' };
  const groups = task.groupOrder?.length
    ? task.groupOrder
    : [...new Set(raw.map((c) => c[1].trim()).filter(Boolean))];
  if (
    groups.length < 2 ||
    groups.length > 60 ||
    groups.some((g) => g.length > 128 || Object.hasOwn(Object.prototype, g))
  )
    throw Error('分组检验需要 2 至 60 个有效组名');
  if (groups.length > 2 && !task.primaryPair) throw Error('存在多组数据，请指定主要比较的两个组');
  const primaryPair = task.primaryPair ?? ([groups[0], groups[1]] as [string, string]);
  if (!primaryPair.every((g) => groups.includes(g))) throw Error('主要比较组不属于当前数据');
  const exclude = evidenceIds(plan);
  const request = { input: 'welch.csv', mapping, groups, primaryPair, exclude };
  const input = join(dir, request.input);
  await copyFile(join(PACKAGE_ROOT, 'scripts', 'replay.mjs'), join(dir, 'replay.mjs'));
  await writeFile(join(dir, 'welch-request.json'), json(request));
  const report: Awaited<ReturnType<typeof runPythonStats>> = reuse
    ? JSON.parse(await readFile(join(dir, 'statistics.json'), 'utf8'))
    : await runPythonStats({ ...request, input });
  if (!report.ok) throw Error(report.error?.message ?? '统计失败');
  report.input.path = 'welch.csv';
  await writeFile(join(dir, 'statistics.json'), json(report));
  const script = await readFile(PYTHON_SCRIPT);
  if (report.input.sha256 !== hash(csv) || report.runtime?.sourceSha256 !== hash(script))
    throw Error('统计输入或脚本已变更');
  if (report.missingExclusions.length) throw Error('统计回执缺少剔除记录');
  const samples = report.samples.map((s) => ({ ...s, excluded: exclude.includes(s.sampleId) }));
  const sampleIds = samples.filter((s) => !s.excluded).map((s) => s.sampleId);
  const receipt: StatsReceipt = {
    id: 'welch-' + version,
    projectId: p.id,
    createdAt: report.generatedAt,
    inputName: p.files[0].name,
    inputSha256: p.files[0].sha256,
    inputPath: 'input-0',
    scriptVersion: report.scriptVersion,
    request: { mapping: task.mapping, groups, primaryPair, exclude },
    runtime: report.runtime,
    sampleIds,
    excluded: exclude,
    groupOrder: report.groupOrder,
    groupStats: report.groups,
    pairs: report.pairs,
    primary: report.primary,
    effective: report.effective,
    invalid: report.invalid.map((r) => ({ ...r, row: out.rows[r.row - 2].row })),
    samples: samples.map((s) => ({ ...s, row: out.rows[s.row - 2].row })),
  };
  if (task.appearance) {
    const checked = validateScriptPatch(
      task.appearance,
      groups,
      samples.map((s) => s.sampleId),
    );
    if (!checked.ok) throw Error(checked.errors.join('、'));
  }
  const { layout, config, options } = welchLayout(plan, receipt);
  const positions = new Map(layout.points.filter((pt) => !pt.excluded).map((pt) => [pt.sampleId, pt]));
  for (const point of out.points) {
    const row = out.rows[point.records[0] - 1];
    const id = row.raw[sampleId].trim(),
      pos = positions.get(id);
    if (!pos || point.records.length !== 1 || pos.group !== point.series || pos.value !== point.y)
      throw Error('绘图值、分组或纳入清单与统计回执不一致 · ' + id);
    point.left = (pos.x * 100) / layout.width;
    point.top = (pos.y * 100) / layout.height;
    delete point.bounds;
    positions.delete(id);
  }
  if (positions.size || out.points.length !== sampleIds.length) throw Error('统计回执与图中样本数量不一致');
  out.receipt = receipt;
  out.regions = [{ role: 'title', bounds: [3, 2, 54, 7] }];
  const step = layout.plot.width / layout.groups.length;
  layout.groups.forEach(({ group }, i) =>
    out.regions!.push({
      role: 'series',
      series: group,
      bounds: [
        ((layout.plot.x + (i + 0.5) * step - Math.min(64, step / 2)) * 100) / layout.width,
        86,
        (Math.min(128, step) * 100) / layout.width,
        11,
      ],
    }),
  );
  out.palette = receipt.groupOrder.map((g) => config.groupColors[g]);
  if (receipt.primary?.p != null)
    out.analysis = { ...out.analysis, [receipt.primary.key + ' · p']: receipt.primary.p };
  await writeFile(join(dir, 'result.json'), json(out));
  await writeFile(join(dir, 'receipt.json'), json(receipt));
  await writeFile(join(dir, 'figure_stats.py'), script);
  await copyFile(join(PACKAGE_ROOT, 'shared', 'figure.mjs'), join(dir, 'renderer.mjs'));
  await writeFile(join(dir, 'layout.json'), json({ config, options }));
  await writeFile(join(dir, 'figure.svg'), renderFigureSvg({ layout, ...options }));
  await writeFile(
    join(dir, 'render.mjs'),
    "import {readFileSync,writeFileSync} from 'node:fs';import {layoutFigure,renderFigureSvg} from './renderer.mjs';const {config,options}=JSON.parse(readFileSync('layout.json','utf8'));writeFileSync('figure.svg',renderFigureSvg({...options,layout:layoutFigure(config)}));\n",
  );
}
