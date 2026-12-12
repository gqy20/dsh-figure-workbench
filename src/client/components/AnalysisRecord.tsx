import * as React from 'react';
import type { Plan, View } from '../../shared/research';

export function planSource(plan: Plan) {
  if (plan.mode === 'full')
    return [...(plan.dependencies ?? []).map((dep) => '# ' + dep), plan.script].join('\n');
  return [
    '# 逐行清洗',
    plan.map,
    plan.reduce && '\n# 分组聚合\n' + plan.reduce,
    plan.analysis && '\n# 汇总分析\n' + plan.analysis,
  ]
    .filter(Boolean)
    .join('\n');
}

export function AnalysisRecord({
  plan,
  view,
  pending,
  dirty,
  execute,
  discard,
  revise,
  busy,
}: {
  plan: Plan;
  view: View;
  pending: boolean;
  dirty: boolean;
  execute: React.ReactNode;
  discard: () => void;
  revise: () => void;
  busy: boolean;
}) {
  const [source, setSource] = React.useState(false);
  const full = plan.mode === 'full';
  const saved = !pending && !dirty;
  const canRerun =
    !saved || !view.agent || JSON.stringify(view.version?.policy) !== JSON.stringify(view.project?.policy);
  return (
    <div className="fw-analysis-record">
      <div className="fw-row">
        <h3>
          {pending
            ? 'Agent 方案待确认'
            : dirty
              ? '待应用的图形修改'
              : view.version?.id + ' · ' + view.version?.author}
        </h3>
        <div className="fw-actions">
          {!saved && (
            <button className="dshfw-btn" disabled={busy} onClick={discard}>
              放弃修改
            </button>
          )}
          {(!dirty || pending) && view.agent && (
            <button className="fw-link" disabled={busy} onClick={revise}>
              对话修改
            </button>
          )}
          {canRerun && execute}
        </div>
      </div>
      <h2>{plan.title}</h2>
      <p>
        {{ scatter: '散点图', bar: '柱状图', line: '折线图', heatmap: '热力图' }[plan.kind]} · 横轴{' '}
        {plan.xlabel || '未命名'} · 纵轴 {plan.ylabel || '未命名'}
      </p>
      {plan.exclusions?.map((step, i) => (
        <p key={i}>
          排除 {step.records.length} 条 · {step.reason}
        </p>
      ))}
      {full && <p>项目依赖　{plan.dependencies?.join('、') || '仅 Python 标准库'}</p>}
      {full && canRerun && (
        <p>
          {view.capabilities?.full === false
            ? '当前环境无法运行完整科研脚本。'
            : '确认后 uv 可联网安装依赖，脚本在受限进程中运行。'}
        </p>
      )}
      {!full && saved && (
        <p>
          {view.version?.portable ? '内置轻量模式' : '轻量模式'} ·{' '}
          {plan.reduce ? '按系列和横坐标聚合' : '逐条绘图'}
          {plan.analysis ? ' · 含汇总统计' : ''}
        </p>
      )}
      {saved && !full && (
        <div className="fw-modes" role="group" aria-label="处理详情">
          <button aria-pressed={!source} onClick={() => setSource(false)}>
            处理结果
          </button>
          <button aria-pressed={source} onClick={() => setSource(true)}>
            查看代码
          </button>
        </div>
      )}
      {source || full || !saved ? (
        <pre>{planSource(plan)}</pre>
      ) : (
        <>
          <p>
            {view.output!.rows.length} 条原始记录，{view.version!.dropped} 条未纳入，生成 {view.version!.count}{' '}
            个图形对象。
          </p>
          {Object.entries(view.output!.analysis ?? {}).map(([name, value]) => (
            <div key={name}>
              {name}　{value}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function SavedEnvironment({ view }: { view: View }) {
  const env = view.output?.environment;
  if (view.version?.portable)
    return (
      <div className="fw-result fw-env">
        <b>{view.version.id} · 内置运行环境</b>
        <span>Monty {view.output?.runtime?.monty} · WebAssembly · SVG</span>
        <small title="在导出目录执行 node portable/portable.mjs">导出包支持离线重算</small>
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
