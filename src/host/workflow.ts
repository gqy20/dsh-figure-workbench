import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plan, Output, Revision, Validation, Research } from '../shared/research.js';
import { PACKAGE_ROOT } from './paths.js';
import { esc } from '../shared/figure.js';

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const computations = ({
  clean,
  mode,
  script,
  dependencies,
  map,
  reduce,
  analysis,
  exclusions,
  welch,
}: Plan) => [
  clean,
  mode,
  script,
  dependencies,
  map,
  reduce,
  analysis,
  exclusions,
  welch?.mapping,
  welch?.groupOrder,
  welch?.primaryPair,
];

// Only immutable, hash-verified outputs from this project's chosen parent can be reused.
export async function prepareStages(root: string, temp: string, plan: Plan, id: string, base?: Revision) {
  const stages: Validation['stages'] = {
    table: id,
    ...(plan.kind === 'table' ? {} : { analysis: id, plot: id }),
  };
  if (!base || base.plan.clean !== plan.clean) return stages;
  for (const f of ['research.py', 'research.py.lock'])
    if (digest(await readFile(join(PACKAGE_ROOT, 'python', f))) !== base.hashes[f]) return stages;
  const copy = async (name: string) => {
    const bytes = await readFile(join(root, base.id, name));
    if (digest(bytes) !== base.hashes[name]) throw Error('上游数据已改变 · ' + name);
    await writeFile(join(temp, name), bytes);
  };
  await copy('table.json');
  stages.table = base.validation.stages.table;
  if (
    !stages.analysis ||
    !base.validation.stages.analysis ||
    plan.mode === 'full' ||
    !same(computations(plan), computations(base.plan))
  )
    return stages;
  if (plan.welch) {
    if (
      digest(await readFile(join(PACKAGE_ROOT, 'python', 'figure_stats.py'))) !==
      base.hashes['figure_stats.py']
    )
      return stages;
    await copy('statistics.json');
  }
  await copy('analysis.json');
  stages.analysis = base.validation.stages.analysis;
  return stages;
}

function verifyLabels(plan: Plan, out: Output, svg: string) {
  const labels: Validation['annotations'] = [];
  for (const [target, raw] of Object.entries(plan.welch?.appearance?.annotations ?? {})) {
    if (out.receipt?.excluded.includes(target)) continue;
    const text = raw.trim();
    if (
      !out.receipt?.sampleIds.includes(target) ||
      !svg.includes('data-annotation="' + esc(target) + '">' + esc(text) + '</text>')
    )
      throw Error('图中没有找到预期标注 · ' + target);
    labels.push({ target, text });
  }
  for (const [i, label] of (plan.labels ?? []).entries()) {
    const point = out.points.find((o) => same(o.records, label.records));
    const group = svg.split('<g id="annotation-' + i + '">')[1]?.split('</g>')[0];
    if (!point || !group?.includes('>' + esc(label.text).replaceAll('&quot;', '"') + '</text>'))
      throw Error('标注未写入图形');
    labels.push({ target: point.id, text: label.text });
  }
  return labels;
}

export async function acceptance(
  temp: string,
  plan: Plan,
  out: Output,
  stages: Validation['stages'],
  hashes: Revision['hashes'],
  base?: Revision,
  recipe?: Validation['recipe'],
): Promise<Validation> {
  const svg = stages.plot ? await readFile(join(temp, 'figure.svg'), 'utf8') : '';
  const annotations = verifyLabels(plan, out, svg);
  const fields = [...new Set(out.rows.flatMap((r) => Object.keys(r.cleaned ?? r.raw)))];
  const changes: string[] = [];
  const sameData = base && base.hashes['table.json'] === hashes['table.json'];
  const sameStatistics =
    base &&
    base.hashes['analysis.json'] === hashes['analysis.json'] &&
    base.hashes['statistics.json'] === hashes['statistics.json'];
  if (!sameData) changes.push(plan.clean ? '清洗表' : '原始表');
  if (stages.analysis && !sameStatistics) changes.push(plan.welch ? '分组检验' : '分析结果');
  if (stages.plot && base?.hashes['figure.svg'] !== hashes['figure.svg']) changes.push('图形');
  if (base) {
    if (base.hashes['request.json'] !== hashes['request.json'] && same(base.plan, plan)) changes.push('规则');
  }
  if (
    base &&
    !changes.length &&
    same(computations(base.plan), computations(plan)) &&
    base.plan.kind === plan.kind
  )
    throw Error('未检测到有效变化，未创建新版本。请核对目标与实际图形，不得报告已修改。');
  if (!changes.length) changes.push('处理方案');
  return { stages, fields, changes, annotations, sameData, sameStatistics, recipe };
}

export function reusablePlan(source: Research, v: Revision, target: Research) {
  if (target.versions.length || target.id === source.id) throw Error('请在新数据项目中复用');
  const schema = (p: Research) => p.profiles.map((f) => [f.file, f.sheet, [...f.columns].sort()]);
  if (!same(schema(source), schema(target)))
    throw Error('数据表、列名或工作表不匹配，未执行旧流程。请核对新数据。');
  const copy = structuredClone(v.plan);
  // Never transfer previous row selections, labels, decisions or evidence.
  delete copy.exclusions;
  delete copy.labels;
  if (copy.welch?.appearance) {
    delete copy.welch.appearance.annotations;
    delete copy.welch.appearance.labels;
  }
  return copy;
}
