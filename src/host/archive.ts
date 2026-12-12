import { createHash, randomUUID } from 'node:crypto';
import { link, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import pkg from '../../package.json';
import { layoutFigure, renderFigureSvg } from '../shared/figure.js';
import type { Project, ProjectDefinitions, StatsReceipt, VersionRecord } from '../shared/types.js';
import { ensureDir, PACKAGE_ROOT, projectDir } from './paths.js';

export const PLUGIN_NAME = pkg.name;
export const PLUGIN_VERSION = pkg.version;
export const digest = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

export async function installOnce(path: string, data: Buffer | string): Promise<boolean> {
  await ensureDir(dirname(path));
  const temp = path + '.' + randomUUID() + '.tmp';
  await writeFile(temp, data, { flag: 'wx' });
  try {
    await link(temp, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    return false;
  } finally {
    await unlink(temp);
  }
}

function kindLabel(kind: VersionRecord['kind']): string {
  switch (kind) {
    case 'base':
      return '全样本';
    case 'appearance':
      return '外观';
    case 'exclusion':
      return '排除分支';
    case 'script':
      return '脚本';
    default:
      return kind;
  }
}

export function renderSpec(project: Project, version: VersionRecord, receipt: StatsReceipt) {
  const input = {
    samples: receipt.samples,
    exclude: version.exclude,
    groupOrder: project.groupOrder,
    groupColors: project.groupColors,
    figure: version.figure,
    groupStats: receipt.groupStats,
    primary: receipt.primary,
  };
  const excludedLabel =
    version.exclude.length === 0 ? '无剔除' : `排除 ${version.exclude.join('、')}`;
  const options = {
    title: project.name,
    subtitle: `版本 ${version.id} · ${kindLabel(version.kind)} · 纳入 ${version.sampleIds.length} 个样本 · ${excludedLabel}`,
    footnote: `原表 ${project.dataset.name} · SHA-256 ${project.dataset.sha256.slice(0, 20)}… · 回执 ${receipt.id} · 统计脚本 ${receipt.scriptVersion}`,
    meta: {
      plugin: PLUGIN_NAME,
      pluginVersion: PLUGIN_VERSION,
      projectId: project.id,
      versionId: version.id,
      parentId: version.parentId,
      kind: version.kind,
      receiptId: receipt.id,
      datasetSha256: project.dataset.sha256,
      sampleIds: version.sampleIds,
      excluded: version.exclude,
      primary: receipt.primary,
    },
  };

  return { input, options };
}

export function renderSavedSvg(spec: ReturnType<typeof renderSpec>) {
  return renderFigureSvg({ layout: layoutFigure(spec.input), ...spec.options });
}

export async function plotSource(project: Project, version: VersionRecord, receipt: StatsReceipt) {
  const layout = layoutFigure(renderSpec(project, version, receipt).input);
  const snapshot = {
    version: version.id, title: project.name, groups: project.groupOrder,
    colors: Object.fromEntries(layout.groups.map(group => [group.group, group.color])),
    figure: { ...version.figure, markers: Object.fromEntries(layout.groups.map(group => [group.group, group.shape])) },
    samples: receipt.samples, domain: [layout.yDomain.min, layout.yDomain.max],
    comparison: receipt.primary ? `${layout.headline.comparison}  p = ${layout.headline.p}` : '',
  };
  const template = await readFile(join(PACKAGE_ROOT, 'python', 'plot_version.py'), 'utf8');
  return template.replace('SNAPSHOT_JSON = "{}"', () => 'SNAPSHOT_JSON = ' + JSON.stringify(JSON.stringify(snapshot)));
}

const pretty = (data: unknown) => JSON.stringify(data, null, 2) + '\n';
const bundled = (name: string) => readFile(join(PACKAGE_ROOT, name), 'utf8');
const replay = `import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { layoutFigure, renderFigureSvg } from './renderer.mjs';
const file = name => new URL(name, import.meta.url);
const { input, options } = JSON.parse(await readFile(file('render-input.json'), 'utf8'));
const env = JSON.parse(await readFile(file('environment.json'), 'utf8'));
const svg = renderFigureSvg({ layout: layoutFigure(input), ...options });
const hash = createHash('sha256').update(svg).digest('hex');
if (hash !== env.svgSha256) throw new Error('SVG SHA-256 mismatch: ' + hash);
await writeFile(file('replayed.svg'), svg);
console.log(hash);
`;

export type FrozenFiles = Record<string, string>;
export async function captureVersion(project: Project, definitions: ProjectDefinitions, version: VersionRecord, receipt: StatsReceipt) {
  const spec = renderSpec(project, version, receipt);
  const svg = renderSavedSvg(spec);
  const [plot, lock, renderer, source] = await Promise.all([
    plotSource(project, version, receipt), bundled('python/plot_version.py.lock'),
    bundled('shared/figure.mjs'), bundled('src/shared/figure.ts'),
  ]);
  const files: FrozenFiles = {
    'figure.svg': svg, 'plot.py': plot, 'plot.py.lock': lock, 'renderer.mjs': renderer, 'figure.ts': source,
    'replay.mjs': replay, 'render-input.json': pretty(spec),
    'project-snapshot.json': pretty({ project: { id: project.id, name: project.name, dataset: project.dataset,
      mapping: project.mapping, groupOrder: project.groupOrder, groupColors: project.groupColors,
      requirements: project.requirements }, definitions, figure: version.figure, receiptId: receipt.id }),
    'environment.json': pretty({ pluginVersion: PLUGIN_VERSION, node: process.versions.node, v8: process.versions.v8,
      platform: process.platform, arch: process.arch, statistics: receipt.runtime ?? null,
      svgSha256: digest(svg), plotDependencyLock: 'plot.py.lock' }),
  };
  if (receipt.request) files['stats-request.json'] = pretty({ input: 'source.csv', ...receipt.request });
  if (receipt.runtime) {
    const hash = receipt.runtime.sourceSha256;
    const stats = await readFile(statsPath(project.id, hash), 'utf8');
    if (digest(stats) !== hash) throw new Error('统计回执的脚本校验失败');
    files['figure_stats.py'] = stats;
  }
  const body = JSON.stringify(files);
  const sha256 = digest(body);
  const path = archivePath(project.id, sha256);
  if (!await installOnce(path, body) && digest(await readFile(path)) !== sha256) throw new Error('版本归档校验失败');
  const { name, groupColors, groupOrder } = project;
  return { sha256, rendererVersion: PLUGIN_VERSION, view: { name, groupColors, groupOrder } };
}

export function statsPath(projectId: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('统计脚本指纹无效');
  return join(projectDir(projectId), 'archives', 'statistics', hash + '.py');
}

function archivePath(projectId: string, hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('版本归档指纹无效');
  return join(projectDir(projectId), 'archives', hash + '.json');
}

export async function readArchive(version: VersionRecord): Promise<FrozenFiles | null> {
  if (!version.archive) return null;
  const body = await readFile(archivePath(version.projectId, version.archive.sha256));
  if (digest(body) !== version.archive.sha256) throw new Error('版本归档校验失败');
  return JSON.parse(body.toString('utf8')) as FrozenFiles;
}
