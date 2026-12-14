import instructions from '../../AGENTS.md';
import { layoutFigure, normalizeFigure, PALETTE } from './figure.js';
import type { ColumnMapping, EvidenceRecord, FigureSpec, StatsReceipt } from './types.js';
export interface WelchTask {
  mapping: ColumnMapping;
  primaryPair?: [string, string] | null;
  groupOrder?: string[];
  appearance?: Partial<Omit<FigureSpec, 'exclude' | 'schemaVersion'>>;
}
export interface StudyConfig {
  task: WelchTask;
  evidence: EvidenceRecord[];
  colors?: string[];
  requirements?: { evidenceFields: string[]; minEvidenceChars: number };
}
export interface ProjectEnvironment {
  python: string;
  uv: string;
  arch: string;
  system: string;
  isolation: string;
  packages: Record<string, string>;
  lock: string;
}
export interface Plan {
  clean?: string;
  welch?: WelchTask;
  labels?: { records: number[]; text: string }[];
  mode?: 'light' | 'full';
  dependencies?: string[];
  script?: string;
  title: string;
  kind: 'table' | 'line' | 'scatter' | 'bar' | 'heatmap';
  xlabel: string;
  ylabel: string;
  map: string;
  reduce: string;
  analysis?: string;
  colors?: string[];
  exclusions?: { records: number[]; reason: string; samples?: string[] }[];
}
export interface Policy {
  study?: StudyConfig;
  instructions: string;
  rules?: string;
  check: string;
}
export interface Source {
  name: string;
  sha256: string;
  bytes: number;
}
export interface RecordRow {
  id: number;
  file: number;
  sheet: string;
  row: number;
  raw: Record<string, string>;
  cleaned?: Record<string, string | number | boolean | null>;
  mapped?: { x: number | string; y: number; series: string };
}
export interface Profile {
  file: number;
  sheet: string;
  columns: string[];
  count: number;
  missing: Record<string, number>;
}
// Percentages relative to the SVG viewBox. Point markers have anchors and area marks have bounds.
export type Bounds = [number, number, number, number];
export type Caption = 'title' | 'xlabel' | 'ylabel';
export interface Region {
  role: Caption | 'series';
  bounds: Bounds;
  series?: string;
}
export interface Point {
  bounds?: Bounds;
  id: string;
  x: number | string;
  y: number;
  series: string;
  records: number[];
  left: number;
  top: number;
}
export interface Output {
  receipt?: StatsReceipt;
  runtime?: { engine?: string; monty?: string; renderer?: string; python?: string };
  environment?: ProjectEnvironment;
  grouped?: boolean;
  regions?: Region[];
  palette?: string[];
  analysis?: Record<string, number>;
  rows: RecordRow[];
  profiles: Profile[];
  points: Point[];
  dropped: { id: number; reason: string }[];
  verdict: true | string;
}
export interface Validation {
  stages: { table: string; analysis?: string; plot?: string };
  fields: string[];
  changes: string[];
  annotations: { target: string; text: string }[];
  sameData?: boolean;
  sameStatistics?: boolean;
  recipe?: { project: string; version: string; hash: string };
}
export interface Revision {
  validation: Validation;
  evidenceMapping?: ColumnMapping;
  requiredEvidence: string[];
  id: string;
  parent: string;
  plan: Plan;
  policy: Policy;
  time: string;
  hashes: Record<string, string>;
  python?: string;
  count: number;
  dropped: number;
  verdict: true | string;
  author: string;
}
export interface RuleDraft {
  id: string;
  version: string;
  baseline: string;
  reason: string;
  candidate: Omit<Policy, 'study'>;
  tests: { version: string; before: true | string; after: true | string }[];
}
export interface Research {
  proposal?: RuleDraft;
  ruleHistory?: {
    time: string;
    reason: string;
    previous: Omit<Policy, 'study'>;
    next: Omit<Policy, 'study'>;
    tests: RuleDraft['tests'];
  }[];
  schemaVersion: 2;
  id: string;
  name: string;
  files: Source[];
  profiles: Profile[];
  policy: Policy;
  versions: Revision[];
}
export interface Journal {
  time: string;
  event: string;
  message: string;
  version: string;
}
export interface View {
  editToken?: string;
  evidence?: EvidenceRecord[];
  capabilities?: { uv: boolean; full: boolean; stats: boolean };
  projects: { id: string; name: string }[];
  project?: Research;
  version?: Revision;
  output?: Output;
  svg?: string;
  review?: string;
  projectDraft?: Plan;
  trialParent?: string;
  trialBase?: View;
  log: Journal[];
  note?: string;
  path?: string;
}
export const defaultPolicy: Policy = {
  instructions: instructions.trim(),
  rules: '统一量纲后才可合并。请写清横轴与纵轴含义，保留所有缺失记录的原始位置和排除原因。',
  check: 'True if points or plan["kind"] == "table" else "缺少可核对的图形对象"',
};
export function initialPlan(profile: Profile, numericField?: string): Plan {
  const fields = profile.columns;
  const y =
    numericField ??
    fields.find((c) => /^(value|数值|温度|temperature|measurement)$/i.test(c)) ??
    fields[fields.length - 1];
  const series = fields.find((c) => /^(group|分组|组别|treatment|组)$/i.test(c));
  const x = fields.find((c) => /^(time|时间|date|日期|day|x)$/i.test(c));
  const get = (k: string) => 'row.get(' + JSON.stringify(k) + ', "").strip()';
  return {
    kind: x ? 'line' : 'scatter',
    title: y,
    xlabel: x ?? '记录序号',
    ylabel: y,
    reduce: '',
    map: [
      'v = ' + get(y),
      'if not v:',
      '    result = {"drop": "数值缺失"}',
      'else:',
      '    try:',
      '        result = {"x": ' +
        (x ? get(x) : 'index') +
        ', "y": float(v), "series": ' +
        (series ? get(series) : 'sheet or file') +
        '}',
      '    except ValueError:',
      '        result = {"drop": "非数值"}',
      'result',
    ].join('\n'),
  };
}

export function welchPlan(task: WelchTask, colors?: string[]): Plan {
  const m = task.mapping;
  const read = (key: string) => 'row.get(' + JSON.stringify(key) + ', "").strip()';
  return {
    welch: task,
    kind: 'scatter',
    title: m.value === 'value' ? '各组测量值分布' : m.value + '的分组分布',
    xlabel: m.group,
    ylabel: m.value,
    colors,
    reduce: '',
    map: [
      'sample = ' + read(m.sampleId),
      'group = ' + read(m.group),
      'value = ' + read(m.value),
      'if not sample or not group or not value:',
      '    result = {"drop":"编号、分组或数值缺失"}',
      'else:',
      '    try:',
      '        result = {"x":group, "y":float(value), "series":group}',
      '    except ValueError:',
      '        result = {"drop":"非数值"}',
      'result',
    ].join('\n'),
  };
}
export function evidenceIds(plan: Plan) {
  return [...new Set(plan.exclusions?.flatMap((step) => step.samples ?? []))];
}

export function welchLayout(plan: Plan, receipt: StatsReceipt) {
  const task = plan.welch!,
    groups = receipt.groupOrder,
    exclude = receipt.excluded;
  const figure = normalizeFigure({ ...task.appearance, exclude }, groups);
  const palette = plan.colors?.length ? plan.colors : PALETTE;
  const groupColors = Object.fromEntries(groups.map((g, i) => [g, palette[i % palette.length]]));
  const config = {
    width: Math.max(660, groups.length * 88 + 100),
    height: 400,
    samples: receipt.samples,
    exclude,
    groupOrder: groups,
    groupColors,
    figure,
    groupStats: receipt.groupStats,
    primary: receipt.primary,
  };
  const layout = layoutFigure(config);
  const options = { title: plan.title, subtitle: [plan.xlabel, plan.ylabel].join(' · ') };

  return { config, layout, options };
}
