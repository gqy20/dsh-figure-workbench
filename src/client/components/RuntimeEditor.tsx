import * as React from 'react';
import { initialPlan, type Plan, type Profile, type View } from '../../shared/research';

export function changeMode(plan: Plan, profile: Profile, mode: 'light' | 'full'): Plan {
  // Only scaffold from the schema. Never translate a user's Monty code into CPython implicitly.
  const template = initialPlan(profile);
  if (mode === 'light') return { ...plan, mode, map: plan.map || template.map };
  const body = template.map
    .split('\n')
    .slice(0, -1)
    .map((line) => '    ' + line)
    .join('\n');
  const script = [
    'def map_row(row, file, sheet, index):',
    body,
    '    return result',
    '',
    'def transform(records):',
    '    return {',
    '        r["id"]: map_row(r["raw"], r["file"], r["sheet"], r["id"])',
    '        for r in records',
    '    }',
  ].join('\n');
  return { ...plan, mode, script: plan.script ?? script, dependencies: plan.dependencies ?? [] };
}

export function RuntimeChoice({
  plan,
  view,
  dirty,
  choose,
}: {
  plan: Plan;
  view: View;
  dirty: boolean;
  choose: (p: Plan) => void;
}) {
  const full = plan.mode === 'full';
  const saved = view.version?.plan.mode === 'full';
  return (
    <div className="fw-runtime">
      <div className="fw-modes" role="group" aria-label="运行模式">
        {(['light', 'full'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={(plan.mode ?? 'light') === mode}
            disabled={dirty || (mode === 'full' && view.capabilities?.full === false)}
            title={
              mode === 'full' && view.capabilities?.full === false
                ? '完整科研模式需要 Windows 和 uv'
                : undefined
            }
            onClick={() => choose(changeMode(plan, view.project!.profiles[0], mode))}
          >
            {mode === 'light' ? '轻量模式' : '完整科研模式'}
          </button>
        ))}
      </div>
      <small>
        {full
          ? '项目独立环境 · CPython 3.13 · Windows AppContainer'
          : view.capabilities?.uv === false
            ? '内置 Monty · 无需本机 Python'
            : '脚本独立环境 · Monty 受限 Python'}
      </small>
      {view.capabilities?.full === false && (
        <small>
          {view.capabilities.uv
            ? '完整科研模式需要 Windows。'
            : '安装 uv 并重启 DSH 后，可在 Windows 上运行完整科研脚本。'}
        </small>
      )}
      {dirty && <small>运行或放弃修改后可切换模式。</small>}
      {view.version && saved !== full && !dirty && (
        <small>已按原始字段生成模板。请核对字段与算法，原版脚本保留在版本记录中。</small>
      )}
    </div>
  );
}

export function ProjectScript({ plan, edit }: { plan: Plan; edit: (patch: Partial<Plan>) => void }) {
  return (
    <>
      <label className="fw-project-field">
        项目依赖 <small>每行一个 PyPI 包，可指定版本范围。仅使用标准库时留空。</small>
        <textarea
          className="fw-code"
          spellCheck={false}
          rows={2}
          placeholder="例如 numpy>=2"
          value={plan.dependencies?.join('\n') ?? ''}
          onChange={(e) => edit({ dependencies: e.target.value.split('\n') })}
        />
      </label>
      <label className="fw-project-field">
        analysis.py
        <small>
          transform(records) 按记录编号返回绘图值或排除原因。可另写 aggregate(ys, x, series) 聚合，或用
          summarize(points) 汇总指标。
        </small>
        <textarea
          className="fw-code"
          spellCheck={false}
          rows={18}
          value={plan.script ?? ''}
          onChange={(e) => edit({ script: e.target.value })}
        />
      </label>
    </>
  );
}

export function SavedEnvironment({ view }: { view: View }) {
  const env = view.output?.environment;
  if (view.version?.portable)
    return (
      <div className="fw-result fw-env">
        <b>{view.version.id} · 内置运行环境</b>
        <span>Monty {view.output?.runtime?.monty} · WebAssembly · SVG</span>
        <small>导出包含运行器。在导出目录执行 node portable/portable.mjs 可离线重算。</small>
      </div>
    );
  if (!env) return null;
  const deps = Object.entries(env.packages).map(([name, version]) => name + ' ' + version);
  return (
    <div className="fw-result fw-env">
      <div className="fw-row">
        <b>{view.version?.id} · 运行环境</b>
        <small>
          {env.system} {env.arch} · {env.isolation}
        </small>
      </div>
      <span>
        Python {env.python} · <span title={env.uv}>{env.uv.split(' (')[0]}</span>
      </span>
      <span>{deps.join(' · ') || '仅标准库'}</span>
      <small title={env.lock}>uv.lock · SHA-256 {env.lock.slice(0, 16)}…</small>
    </div>
  );
}
