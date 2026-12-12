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
  mode?: 'light' | 'full';
  dependencies?: string[];
  script?: string;
  title: string;
  kind: 'line' | 'scatter' | 'bar' | 'heatmap';
  xlabel: string;
  ylabel: string;
  map: string;
  reduce: string;
  analysis?: string;
  colors?: string[];
  exclusions?: { records: number[]; reason: string }[];
}
export interface Policy {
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
  mapped?: { x: number | string; y: number; series: string };
}
export interface Profile {
  file: number;
  sheet: string;
  columns: string[];
  count: number;
  missing: Record<string, number>;
}
// Percentages relative to the SVG viewBox. Old versions may only have anchors.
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
export interface Revision {
  portable?: boolean;
  id: string;
  parent: string;
  plan: Plan;
  policy: Policy;
  time: string;
  hashes: Record<string, string>;
  count: number;
  dropped: number;
  verdict: true | string;
  author: string;
}
export interface Research {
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
  capabilities?: { uv: boolean; full: boolean; stats: boolean };
  projects: { id: string; name: string }[];
  project?: Research;
  version?: Revision;
  output?: Output;
  svg?: string;
  review?: string;
  projectDraft?: Plan;
  proposal?: string;
  log: Journal[];
  agent: string;
  note?: string;
  path?: string;
}
export const defaultPolicy: Policy = {
  instructions:
    '原始文件只读。明确单位和缺失值处理方式。不得根据结果选择性删除观测。正式导出前逐项审核被排除的记录。',
  rules: '统一量纲后才可合并。请写清横轴与纵轴含义，保留所有缺失记录的原始位置和排除原因。',
  check: 'True if points else "缺少可核对的图形对象"',
};
export function initialPlan(profile: Profile): Plan {
  const fields = profile.columns;
  const y =
    fields.find((c) => /^(value|数值|温度|temperature|measurement)$/i.test(c)) ?? fields[fields.length - 1];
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
