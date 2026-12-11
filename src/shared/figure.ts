/**
 * Figure geometry, declarative-script validation and the static SVG renderer.
 *
 * Both halves import this module: the browser draws the interactive figure from
 * `layoutFigure`, and the Host exports the same figure as SVG. There is one
 * coordinate system, one palette rule, and one validation allow-list.
 */
import type {
  FigureSpec,
  GroupStats,
  MarkerShape,
  MarginalSpec,
  PrimaryComparison,
  SampleRow,
  DiffLine,
  ProjectDefinitions,
  ProjectRequirements,
  EvidenceRecord,
} from './types.js';

export const MARKER_SHAPES: MarkerShape[] = ['circle', 'triangle-open', 'square', 'diamond'];

export const PALETTE = ['#2f6fed', '#0f7c66', '#b4661b', '#7a3fa8', '#c2415a', '#337a9c'];

export const CANVAS = { width: 960, height: 560 };

const INK = '#16181d';
const SECONDARY = '#5c6270';
const GRID = '#e3e5e9';
const AXIS = '#b9bec8';
const SURFACE = '#ffffff';

export function markerFor(index: number): MarkerShape {
  return MARKER_SHAPES[index % MARKER_SHAPES.length] ?? 'circle';
}

export function emptyFigure(groupOrder: string[]): FigureSpec {
  const markers: Record<string, MarkerShape> = {};
  groupOrder.forEach((group, index) => {
    markers[group] = markerFor(index);
  });
  return {
    schemaVersion: 1,
    markers,
    labels: {},
    annotations: {},
    exclude: [],
    marginals: null,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isShape(value: unknown): value is MarkerShape {
  return typeof value === 'string' && (MARKER_SHAPES as string[]).includes(value);
}

/** Rebuild a complete, safe figure from stored or imported data. */
export function normalizeFigure(raw: unknown, groupOrder: string[]): FigureSpec {
  const fallback = emptyFigure(groupOrder);
  if (!isRecord(raw)) return fallback;
  const markers: Record<string, MarkerShape> = {};
  if (isRecord(raw.markers)) {
    for (const [group, shape] of Object.entries(raw.markers)) {
      if (groupOrder.includes(group) && isShape(shape)) markers[group] = shape;
    }
  }
  for (const group of groupOrder) {
    if (markers[group] === undefined) markers[group] = fallback.markers[group] ?? 'circle';
  }

  const labels: Record<string, { dx: number; dy: number }> = {};
  if (isRecord(raw.labels)) {
    for (const [sampleId, offset] of Object.entries(raw.labels)) {
      if (!isRecord(offset)) continue;
      const dx = Number(offset.dx);
      const dy = Number(offset.dy);
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
      labels[sampleId] = { dx: clamp(Math.round(dx), -240, 240), dy: clamp(Math.round(dy), -200, 200) };
    }
  }

  const annotations: Record<string, string> = {};
  if (isRecord(raw.annotations)) {
    for (const [sampleId, text] of Object.entries(raw.annotations)) {
      if (typeof text !== 'string') continue;
      const clean = text.trim().slice(0, 60);
      if (clean.length > 0) annotations[sampleId] = clean;
    }
  }

  const exclude = Array.isArray(raw.exclude)
    ? raw.exclude.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
    : [];

  let marginals: MarginalSpec | null = null;
  if (isRecord(raw.marginals)) {
    const bins = Number(raw.marginals.bins);
    const show = raw.marginals.show;
    if (raw.marginals.side === 'right' && Number.isFinite(bins) && (show === 'count' || show === 'density')) {
      marginals = { side: 'right', bins: clamp(Math.round(bins), 4, 24), show };
    }
  }

  return {
    schemaVersion: 1,
    markers,
    labels,
    annotations,
    exclude: Array.from(new Set(exclude)),
    marginals,
  };
}

export interface ScriptValidation {
  ok: boolean;
  value?: FigureSpec;
  errors: string[];
}

/**
 * Validate a model-produced declarative patch. Only appearance fields and the
 * bounded marginal declaration survive; no sample set, code, or unknown key.
 */
export function validateScriptPatch(raw: unknown, groupOrder: string[], sampleIds: string[]): ScriptValidation {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['脚本必须是 JSON 对象'] };
  const allowed = new Set(['schemaVersion', 'markers', 'labels', 'annotations', 'marginals']);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) errors.push(`不接受的字段：${key}`);
  }
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) errors.push('schemaVersion 只能是 1');

  const patch: Record<string, unknown> = {};
  if (raw.markers !== undefined) {
    if (!isRecord(raw.markers)) {
      errors.push('markers 必须是“分组 → 点形”的对象');
    } else {
      const markers: Record<string, MarkerShape> = {};
      for (const [group, shape] of Object.entries(raw.markers)) {
        if (!groupOrder.includes(group)) {
          errors.push(`未知分组：${group}`);
          continue;
        }
        if (!isShape(shape)) {
          errors.push(`分组的点形不在允许范围：${String(shape)}`);
          continue;
        }
        markers[group] = shape;
      }
      patch.markers = markers;
    }
  }

  if (raw.labels !== undefined) {
    if (!isRecord(raw.labels)) {
      errors.push('labels 必须是“样本 → 偏移”的对象');
    } else {
      const labels: Record<string, { dx: number; dy: number }> = {};
      for (const [sampleId, offset] of Object.entries(raw.labels)) {
        if (!sampleIds.includes(sampleId)) {
          errors.push(`未知样本：${sampleId}`);
          continue;
        }
        if (!isRecord(offset)) {
          errors.push(`样本 ${sampleId} 的偏移不是对象`);
          continue;
        }
        const dx = Number(offset.dx);
        const dy = Number(offset.dy);
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
          errors.push(`样本 ${sampleId} 的偏移不是数字`);
          continue;
        }
        if (Math.abs(dx) > 240 || Math.abs(dy) > 200) {
          errors.push(`样本 ${sampleId} 的偏移超出画布范围`);
          continue;
        }
        labels[sampleId] = { dx: Math.round(dx), dy: Math.round(dy) };
      }
      patch.labels = labels;
    }
  }

  if (raw.annotations !== undefined) {
    if (!isRecord(raw.annotations)) {
      errors.push('annotations 必须是“样本 → 文本”的对象');
    } else {
      const annotations: Record<string, string> = {};
      for (const [sampleId, text] of Object.entries(raw.annotations)) {
        if (!sampleIds.includes(sampleId)) {
          errors.push(`未知样本：${sampleId}`);
          continue;
        }
        if (typeof text !== 'string' || text.trim().length === 0 || text.trim().length > 60) {
          errors.push(`样本 ${sampleId} 的标注必须是 1-60 个字符`);
          continue;
        }
        annotations[sampleId] = text.trim();
      }
      patch.annotations = annotations;
    }
  }

  if (raw.marginals !== undefined) {
    if (raw.marginals === null) {
      patch.marginals = null;
    } else if (!isRecord(raw.marginals)) {
      errors.push('marginals 必须是对象或 null');
    } else {
      const marginal = raw.marginals;
      const keys = Object.keys(marginal);
      for (const key of keys) if (!['side', 'bins', 'show'].includes(key)) errors.push(`边际分布不接受的字段：${key}`);
      const bins = Number(marginal.bins);
      if (marginal.side !== 'right') errors.push('边际分布目前只支持 side: "right"');
      if (!Number.isInteger(bins) || bins < 4 || bins > 24) errors.push('边际分布的 bins 必须是 4-24 的整数');
      if (marginal.show !== 'count' && marginal.show !== 'density') errors.push('边际分布的 show 只能是 count 或 density');
      if (errors.length === 0) patch.marginals = { side: 'right', bins, show: marginal.show };
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: mergeFigure(emptyFigure(groupOrder), patch, groupOrder, sampleIds), errors: [] };
}

/** Deep-merge an accepted patch over a base figure. */
export function mergeFigure(
  base: FigureSpec,
  patch: Record<string, unknown>,
  groupOrder: string[],
  sampleIds: string[],
): FigureSpec {
  const merged: Record<string, unknown> = {
    schemaVersion: 1,
    markers: { ...base.markers, ...(isRecord(patch.markers) ? patch.markers : {}) },
    labels: { ...base.labels, ...(isRecord(patch.labels) ? patch.labels : {}) },
    annotations: { ...base.annotations, ...(isRecord(patch.annotations) ? patch.annotations : {}) },
    exclude: base.exclude,
    marginals: patch.marginals !== undefined ? patch.marginals : base.marginals,
  };
  return normalizeFigure(merged, groupOrder);
}

export function figureScriptText(figure: FigureSpec): string {
  return JSON.stringify(figure, null, 2);
}

/** Line diff with a small LCS table; scripts stay far below any size limit. */
export function diffLines(before: string, after: string): DiffLine[] {
  const left = before.split('\n');
  const right = after.split('\n');
  const rows = left.length + 1;
  const cols = right.length + 1;
  const table: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      result.push({ kind: 'same', text: left[i], left: i + 1, right: j + 1 });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      result.push({ kind: 'remove', text: left[i], left: i + 1, right: null });
      i += 1;
    } else {
      result.push({ kind: 'add', text: right[j], left: null, right: j + 1 });
      j += 1;
    }
  }
  while (i < left.length) {
    result.push({ kind: 'remove', text: left[i], left: i + 1, right: null });
    i += 1;
  }
  while (j < right.length) {
    result.push({ kind: 'add', text: right[j], left: null, right: j + 1 });
    j += 1;
  }
  return result;
}

function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

export interface Domain {
  min: number;
  max: number;
}

export function figureDomain(samples: SampleRow[], exclude: string[]): Domain {
  const skip = new Set(exclude);
  const values = samples.filter((sample) => !skip.has(sample.sampleId)).map((sample) => sample.value);
  if (values.length === 0) return { min: 0, max: 1 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (min === max) return { min: min - 1, max: max + 1 };
  const pad = (max - min) * 0.06;
  return { min: min - pad, max: max + pad };
}

export function mergeDomains(domains: Domain[]): Domain {
  if (domains.length === 0) return { min: 0, max: 1 };
  return {
    min: Math.min(...domains.map((domain) => domain.min)),
    max: Math.max(...domains.map((domain) => domain.max)),
  };
}

export interface LayoutInput {
  samples: SampleRow[];
  exclude: string[];
  groupOrder: string[];
  groupColors: Record<string, string>;
  figure: FigureSpec;
  groupStats: Record<string, GroupStats>;
  primary: PrimaryComparison | null;
  yDomain?: Domain;
  width?: number;
  height?: number;
}

export interface LayoutPoint {
  sampleId: string;
  group: string;
  value: number;
  x: number;
  y: number;
  color: string;
  shape: MarkerShape;
  excluded: boolean;
}

export interface LayoutLabel {
  sampleId: string;
  text: string;
  pointX: number;
  pointY: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface LayoutGroup {
  group: string;
  index: number;
  center: number;
  color: string;
  n: number;
  shape: MarkerShape;
}

export interface LayoutBin {
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
  density: number;
  from: number;
  to: number;
}

export interface FigureLayout {
  width: number;
  height: number;
  plot: { x: number; y: number; width: number; height: number };
  yDomain: Domain;
  yTicks: Array<{ value: number; y: number; label: string }>;
  groups: LayoutGroup[];
  points: LayoutPoint[];
  labels: LayoutLabel[];
  marginal: {
    x: number;
    y: number;
    width: number;
    height: number;
    show: 'count' | 'density';
    groups: Array<{
      group: string;
      color: string;
      n: number;
      x: number;
      width: number;
      bars: LayoutBin[];
    }>;
  } | null;
  headline: { comparison: string; p: string; n: string; note: string | null };
  empty: boolean;
}

function hash01(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

export function formatP(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return '无法计算';
  return p.toFixed(4);
}

function formatValue(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

export function layoutFigure(input: LayoutInput): FigureLayout {
  const width = input.width ?? CANVAS.width;
  const height = input.height ?? CANVAS.height;
  const groupOrder = input.groupOrder.filter((group) => group.length > 0);
  const groupCount = Math.max(1, groupOrder.length);
  const marginal = input.figure.marginals;
  const marginalPanelWidth = 56;
  const marginalGap = 8;
  const marginalWidth =
    marginal === null
      ? 28
      : Math.min(360, 36 + groupCount * marginalPanelWidth + (groupCount - 1) * marginalGap);
  const margin = { left: 64, right: marginalWidth, top: marginal === null ? 104 : 124, bottom: 64 };
  const plot = {
    x: margin.left,
    y: margin.top,
    width: Math.max(120, width - margin.left - margin.right),
    height: Math.max(120, height - margin.top - margin.bottom),
  };

  const excludeSet = new Set(input.exclude);
  const domain = input.yDomain ?? figureDomain(input.samples, input.exclude);
  const span = Math.max(1e-9, domain.max - domain.min);
  const step = niceStep(span, 5);
  const tickStart = Math.ceil(domain.min / step) * step;
  const yTicks: FigureLayout['yTicks'] = [];
  for (let value = tickStart; value <= domain.max + step * 0.001; value += step) {
    const y = plot.y + plot.height * (1 - (value - domain.min) / span);
    yTicks.push({ value: Math.round(value * 1000) / 1000, y, label: formatValue(value) });
  }

  const groups: LayoutGroup[] = groupOrder.map((group, index) => ({
    group,
    index,
    center: plot.x + (plot.width * (index + 0.5)) / groupCount,
    color: input.groupColors[group] ?? PALETTE[index % PALETTE.length] ?? '#2f6fed',
    n: input.groupStats[group]?.n ?? 0,
    shape: input.figure.markers[group] ?? markerFor(index),
  }));
  const groupMap = new Map(groups.map((entry) => [entry.group, entry]));

  const points: LayoutPoint[] = [];
  const labels: LayoutLabel[] = [];
  const effectiveValues: number[] = [];
  for (const sample of input.samples) {
    const group = groupMap.get(sample.group);
    if (group === undefined) continue;
    const excluded = excludeSet.has(sample.sampleId);
    if (!excluded) effectiveValues.push(sample.value);
    const slot = plot.width / groupCount;
    const jitter = (hash01(sample.sampleId) - 0.5) * slot * 0.5;
    const x = group.center + jitter;
    const y = plot.y + plot.height * (1 - (sample.value - domain.min) / span);
    points.push({
      sampleId: sample.sampleId,
      group: sample.group,
      value: sample.value,
      x,
      y,
      color: group.color,
      shape: input.figure.markers[sample.group] ?? group.shape,
      excluded,
    });
    const annotation = input.figure.annotations[sample.sampleId];
    if (annotation !== undefined && !excluded) {
      const offset = input.figure.labels[sample.sampleId] ?? { dx: 12, dy: -16 };
      labels.push({
        sampleId: sample.sampleId,
        text: annotation,
        pointX: x,
        pointY: y,
        x: x + offset.dx,
        y: y + offset.dy,
        dx: offset.dx,
        dy: offset.dy,
      });
    }
  }

  let marginalBox: FigureLayout['marginal'] = null;
  if (marginal !== null && effectiveValues.length > 0) {
    // One histogram per group, stacked side by side, all sharing the same
    // numeric range and bin edges as the scatter's y axis. Group identity and
    // colour stay visible; counts are binned per group, not pooled.
    const panelStart = plot.x + plot.width + 20;
    const binCount = marginal.bins;
    const binWidth = (domain.max - domain.min) / Math.max(1, binCount);
    const perGroup = groups.map((group) => {
      const values = input.samples
        .filter((sample) => sample.group === group.group && !excludeSet.has(sample.sampleId))
        .map((sample) => sample.value);
      const bars: LayoutBin[] = [];
      for (let index = 0; index < binCount; index += 1) {
        const from = domain.min + binWidth * index;
        const to = from + binWidth;
        const last = index === binCount - 1;
        const count = values.filter((value) => value >= from && (last ? value <= to : value < to)).length;
        bars.push({
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          count,
          density: count / (Math.max(1, values.length) * binWidth),
          from,
          to,
        });
      }
      return { group: group.group, color: group.color, n: values.length, bars };
    });
    const maxCount = Math.max(
      1,
      ...perGroup.flatMap((entry) => entry.bars.map((bar) => (marginal.show === 'density' ? bar.density : bar.count))),
    );
    marginalBox = {
      x: panelStart,
      y: plot.y,
      width: Math.max(1, groupCount * marginalPanelWidth + (groupCount - 1) * marginalGap),
      height: plot.height,
      show: marginal.show,
      groups: perGroup.map((entry, index) => {
        const panelX = panelStart + index * (marginalPanelWidth + marginalGap);
        const bars = entry.bars.map((bar) => {
          const barHeight = (plot.height * (bar.to - bar.from)) / span;
          const weight = marginal.show === 'density' ? bar.density : bar.count;
          return {
            ...bar,
            x: panelX,
            y: plot.y + plot.height * (1 - (bar.to - domain.min) / span),
            width: (weight / maxCount) * marginalPanelWidth,
            height: Math.max(0, barHeight - 0.8),
          };
        });
        return {
          group: entry.group,
          color: entry.color,
          n: entry.n,
          x: panelX,
          width: marginalPanelWidth,
          bars,
        };
      }),
    };
  }

  const primary = input.primary;
  const headline = {
    comparison:
      primary === null
        ? '未配置主要比较'
        : `${primary.key.replace('-', '–')}${primary.stars === '无' ? '' : ` ${primary.stars}`}`,
    p: primary === null ? '—' : formatP(primary.p),
    n:
      primary === null
        ? `${groupOrder.map((group) => `${group} ${input.groupStats[group]?.n ?? 0}`).join(' · ')}`
        : `${primary.key.replace('-', '–')}  n ${primary.n1} / ${primary.n2} · 各组 ${groupOrder
            .map((group) => `${group} ${input.groupStats[group]?.n ?? 0}`)
            .join(' / ')}`,
    note: primary?.reason === 'insufficient-n' ? '样本不足，无法检验' : primary?.note ?? null,
  };

  return {
    width,
    height,
    plot,
    yDomain: domain,
    yTicks,
    groups,
    points,
    labels,
    marginal: marginalBox,
    headline,
    empty: effectiveValues.length === 0,
  };
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, Math.max(1, length - 1))}…`;
}

function markerMarkup(point: LayoutPoint): string {
  const { x, y, shape, color } = point;
  const attrs = `data-sample-id="${esc(point.sampleId)}" data-group="${esc(point.group)}" data-value="${point.value}"`;
  switch (shape) {
    case 'triangle-open':
      return `<path ${attrs} d="M ${x.toFixed(2)} ${(y - 6).toFixed(2)} L ${(x + 5.6).toFixed(2)} ${(y + 4.2).toFixed(2)} L ${(x - 5.6).toFixed(2)} ${(y + 4.2).toFixed(2)} Z" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`;
    case 'square':
      return `<rect ${attrs} x="${(x - 4.4).toFixed(2)}" y="${(y - 4.4).toFixed(2)}" width="8.8" height="8.8" rx="1" fill="${color}"/>`;
    case 'diamond':
      return `<path ${attrs} d="M ${x.toFixed(2)} ${(y - 6).toFixed(2)} L ${(x + 6).toFixed(2)} ${y.toFixed(2)} L ${x.toFixed(2)} ${(y + 6).toFixed(2)} L ${(x - 6).toFixed(2)} ${y.toFixed(2)} Z" fill="${color}"/>`;
    case 'circle':
    default:
      return `<circle ${attrs} cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5" fill="${color}"/>`;
  }
}

export interface RenderFigureOptions {
  layout: FigureLayout;
  title: string;
  subtitle: string;
  footnote?: string;
  meta?: Record<string, unknown>;
}

export function renderFigureSvg(options: RenderFigureOptions): string {
  const { layout } = options;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${esc(options.title)}">`,
  );
  if (options.meta !== undefined) {
    parts.push(`<metadata>${esc(JSON.stringify(options.meta))}</metadata>`);
  }
  parts.push(`<title>${esc(options.title)}</title>`);
  parts.push(`<desc>${esc(options.subtitle)}</desc>`);
  parts.push(`<rect width="${layout.width}" height="${layout.height}" fill="${SURFACE}"/>`);

  parts.push(
    `<text x="32" y="32" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="16" font-weight="600" fill="${INK}">${esc(truncate(options.title, 88))}</text>`,
  );
  parts.push(
    `<text x="32" y="52" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="11.5" fill="${SECONDARY}">${esc(truncate(options.subtitle, 120))}</text>`,
  );

  const headline = layout.headline;
  const headlineText =
    headline.comparison === '未配置主要比较'
      ? '未配置主要比较'
      : `${headline.comparison}  p = ${headline.p}${headline.note === null ? '' : `（${headline.note}）`}`;
  parts.push(
    `<text x="${layout.width - 32}" y="32" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="12.5" font-weight="600" fill="${INK}">${esc(headlineText)}</text>`,
  );
  parts.push(
    `<text x="${layout.width - 32}" y="52" text-anchor="end" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="11" fill="${SECONDARY}">${esc(headline.n)}</text>`,
  );

  // Legend row above the plot.
  const legendY = 78;
  const legendWidth = layout.plot.width / Math.max(1, layout.groups.length);
  layout.groups.forEach((group, index) => {
    const x = layout.plot.x + index * legendWidth;
    parts.push(`<g data-legend-group="${esc(group.group)}">`);
    parts.push(markerMarkup({ sampleId: `legend-${group.group}`, group: group.group, value: 0, x, y: legendY - 4, color: group.color, shape: group.shape, excluded: false }));
    parts.push(
      `<text x="${x + 12}" y="${legendY}" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="11.5" fill="${INK}">${esc(truncate(group.group, Math.max(4, Math.floor(legendWidth / 12))))} <tspan fill="${SECONDARY}">n=${group.n}</tspan></text>`,
    );
    parts.push(`</g>`);
  });

  // Plot frame and grid.
  parts.push(
    `<rect x="${layout.plot.x}" y="${layout.plot.y}" width="${layout.plot.width}" height="${layout.plot.height}" fill="${SURFACE}" stroke="${GRID}"/>`,
  );
  for (const tick of layout.yTicks) {
    parts.push(
      `<line x1="${layout.plot.x}" y1="${tick.y.toFixed(2)}" x2="${(layout.plot.x + layout.plot.width).toFixed(2)}" y2="${tick.y.toFixed(2)}" stroke="${GRID}" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${layout.plot.x - 10}" y="${(tick.y + 3.5).toFixed(2)}" text-anchor="end" font-family="ui-monospace, Consolas, monospace" font-size="10.5" fill="${SECONDARY}">${esc(tick.label)}</text>`,
    );
  }
  parts.push(
    `<line x1="${layout.plot.x}" y1="${layout.plot.y + layout.plot.height}" x2="${layout.plot.x + layout.plot.width}" y2="${layout.plot.y + layout.plot.height}" stroke="${AXIS}"/>`,
  );

  const slotWidth = layout.plot.width / Math.max(1, layout.groups.length);
  layout.groups.forEach((group) => {
    parts.push(
      `<text x="${group.center.toFixed(2)}" y="${(layout.plot.y + layout.plot.height + 22).toFixed(2)}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="12" fill="${INK}">${esc(truncate(group.group, Math.max(3, Math.floor(slotWidth / 10))))}</text>`,
    );
    parts.push(
      `<text x="${group.center.toFixed(2)}" y="${(layout.plot.y + layout.plot.height + 38).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="10" fill="${SECONDARY}">n=${group.n}</text>`,
    );
  });

  for (const label of layout.labels) {
    if (Math.abs(label.dx) > 2 || Math.abs(label.dy) > 2) {
      parts.push(
        `<line x1="${label.pointX.toFixed(2)}" y1="${label.pointY.toFixed(2)}" x2="${label.x.toFixed(2)}" y2="${label.y.toFixed(2)}" stroke="${SECONDARY}" stroke-width="0.8" stroke-dasharray="2 2"/>`,
      );
    }
    parts.push(
      `<text x="${label.x.toFixed(2)}" y="${label.y.toFixed(2)}" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="11" fill="${INK}" stroke="${SURFACE}" stroke-width="3" paint-order="stroke">${esc(label.text)}</text>`,
    );
  }

  for (const point of layout.points) {
    if (point.excluded) continue;
    parts.push(markerMarkup(point));
  }

  if (layout.marginal !== null) {
    const box = layout.marginal;
    const marginalTitle = box.show === 'density' ? '边际分布（按组 · 密度）' : '边际分布（按组 · 计数）';
    parts.push(
      `<text x="${box.x + box.width / 2}" y="${(box.y - 24).toFixed(2)}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="10" fill="${SECONDARY}">${esc(marginalTitle)}</text>`,
    );
    for (const panel of box.groups) {
      parts.push(
        `<text x="${(panel.x + panel.width / 2).toFixed(2)}" y="${(box.y - 8).toFixed(2)}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="9.5" fill="${SECONDARY}">${esc(truncate(panel.group, 6))}</text>`,
      );
      parts.push(
        `<rect x="${panel.x}" y="${box.y}" width="${panel.width}" height="${box.height}" fill="${SURFACE}" stroke="${GRID}"/>`,
      );
      for (const bar of panel.bars) {
        parts.push(
          `<rect x="${bar.x.toFixed(2)}" y="${bar.y.toFixed(2)}" width="${Math.max(0, bar.width).toFixed(2)}" height="${Math.max(0, bar.height).toFixed(2)}" fill="${panel.color}" fill-opacity="0.28" stroke="${panel.color}" stroke-opacity="0.65" data-group="${esc(panel.group)}" data-count="${bar.count}" data-density="${bar.density.toFixed(4)}"/>`,
        );
      }
    }
  }

  if (options.footnote !== undefined && options.footnote.length > 0) {
    parts.push(
      `<text x="32" y="${layout.height - 16}" font-family="system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif" font-size="10" fill="${SECONDARY}">${esc(truncate(options.footnote, 150))}</text>`,
    );
  }
  parts.push('</svg>');
  return parts.join('\n');
}

/** Guard helpers shared by the export route and the settings evidence table. */
export const DEFAULT_EVIDENCE_FIELDS = ['device', 'failure', 'source', 'recordedAt'];

export const EVIDENCE_LABELS: Record<string, string> = {
  device: '设备',
  failure: '故障',
  source: '来源',
  recordedAt: '记录时间',
};

export function evidenceProblems(
  record: EvidenceRecord | undefined,
  requirements: ProjectRequirements,
): string[] {
  if (record === undefined) return ['没有证据记录'];
  const problems: string[] = [];
  if (record.status !== 'documented') problems.push('证据状态不是“已记录”');
  for (const field of requirements.evidenceFields) {
    const value = record[field as keyof EvidenceRecord];
    if (typeof value !== 'string' || value.trim().length < requirements.minEvidenceChars) {
      problems.push(`${EVIDENCE_LABELS[field] ?? field}缺失或过短`);
    }
  }
  return problems;
}

/** The rule values in force at one moment; copied into every run-log entry. */
export function rulesSnapshot(definitions: ProjectDefinitions): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const rule of definitions.rules) snapshot[rule.id] = rule.value;
  return snapshot;
}
