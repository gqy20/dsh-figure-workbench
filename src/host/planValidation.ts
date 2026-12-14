import { parseTask } from './welch.js';
import { welchPlan, type Plan } from '../shared/research.js';

export function str(x: unknown, limit = 4000) {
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
  const known = [
    'mode',
    'kind',
    'map',
    'reduce',
    'analysis',
    'script',
    'colors',
    'dependencies',
    'title',
    'xlabel',
    'ylabel',
    'clean',
    'labels',
    'welch',
    'exclusions',
  ];
  if (Object.keys(raw ?? {}).some((k) => !known.includes(k)))
    throw Error('未识别绘图参数。修改已有图请用 figure_edit，不会保存未生效的参数');
  const clean = raw?.clean === undefined ? undefined : str(raw.clean, 12000).trim();
  if (raw?.kind === 'table') {
    if (!clean || raw.mode === 'full' || raw.welch || raw.labels) throw Error('清洗表需要独立的清洗脚本');
    return { kind: 'table', title: str(raw.title, 160), clean, xlabel: '', ylabel: '', map: '', reduce: '' };
  }
  const labels = raw?.labels;
  if (
    labels &&
    (!Array.isArray(labels) ||
      labels.length > 200 ||
      labels.some(
        (l) =>
          !l?.text?.trim() ||
          l.text.length > 60 ||
          !Array.isArray(l.records) ||
          !l.records.length ||
          l.records.some((i) => !Number.isSafeInteger(i)),
      ))
  )
    throw Error('标注必须包含文字和来源记录');
  if (raw?.welch) {
    if (labels) throw Error('分组图标注请使用 figure_edit');
    if (raw.mode === 'full' || raw.kind !== 'scatter') throw Error('Welch 检验使用逐样本散点图');
    const task = parseTask(raw.welch);
    const canonical = welchPlan(task, raw.colors);
    if ((raw.map && raw.map !== canonical.map) || raw.reduce || raw.analysis || raw.script)
      throw Error('Welch 采用固定映射，改变数据请使用独立清洗步骤');
    return {
      ...planOf({ ...canonical, welch: undefined, title: raw.title, xlabel: raw.xlabel, ylabel: raw.ylabel }),
      welch: task,
      clean,
    };
  }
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
    (!Array.isArray(raw.colors) ||
      raw.colors.length > 60 ||
      raw.colors.some((c) => !/^#[0-9a-f]{6}$/i.test(c)))
  )
    throw Error('颜色须为 #RRGGBB');
  return {
    title: str(raw.title, 160),
    xlabel: str(raw.xlabel, 128),
    ylabel: str(raw.ylabel, 128),
    kind: raw.kind,
    clean,
    labels,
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
