import * as React from 'react';
import type { Plan, View } from '../../shared/research';

export function planSource(plan: Plan) {
  const cleaning = plan.clean ? '# 逐行清洗\n' + plan.clean + '\n' : '';
  if (plan.kind === 'table') return cleaning;
  if (plan.mode === 'full')
    return [cleaning, ...(plan.dependencies ?? []).map((dep) => '# ' + dep), plan.script].join('\n');
  return [
    cleaning,
    '# 映射绘图值',
    plan.map,
    plan.labels?.length && '\n# 标注\n' + JSON.stringify(plan.labels, null, 2),
    plan.reduce && '\n# 分组聚合\n' + plan.reduce,
    plan.welch && '\n# 双侧 Welch t 检验 · figure_stats.py\n' + JSON.stringify(plan.welch, null, 2),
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
  reuse,
  discard,
  busy,
}: {
  plan: Plan;
  view: View;
  pending: boolean;
  dirty: boolean;
  execute: React.ReactNode;
  reuse: () => void;
  discard: () => void;
  busy: boolean;
}) {
  const result = view.version?.validation,
    stages = result?.stages;
  const full = plan.mode === 'full';
  const saved = !pending && !dirty;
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
          {saved && result && (
            <button
              className="dshfw-btn"
              disabled={busy}
              onClick={reuse}
              title="在新项目重跑。不会带入排除决定、样本标注和复核证据"
            >
              换数据复用
            </button>
          )}
          {execute}
        </div>
      </div>
      {saved && result && stages && (
        <div className="fw-steps">
          <b>
            {plan.clean ? '清洗' : '原表'} {stages.table}
            {stages.analysis && ' → 分析 ' + stages.analysis}
            {stages.plot && ' → 绘图 ' + stages.plot}
          </b>
          <span>
            本版更新 · {result.changes.join('、')}
            {result.sameStatistics && stages.analysis && '　统计结果未变'}
          </span>
          {result.recipe && (
            <span title={result.recipe.hash}>
              流程来自 {result.recipe.project} · {result.recipe.version}
            </span>
          )}
          {result.annotations.map((a) => (
            <span key={a.target}>
              图中已核对 · {a.target}　{a.text}
            </span>
          ))}
        </div>
      )}
      {!saved && (
        <>
          <h2>{plan.title}</h2>
          <p>
            横轴 {plan.xlabel || '未命名'} · 纵轴 {plan.ylabel || '未命名'}
          </p>
        </>
      )}
      {plan.exclusions?.map((step, i) => (
        <p key={i}>
          排除 {step.records.length} 条 · {step.reason}
        </p>
      ))}
      {full && <p>项目依赖　{plan.dependencies?.join('、') || '仅 Python 标准库'}</p>}
      {full && (
        <p>
          {view.capabilities?.full === false
            ? '当前环境无法运行完整科研脚本。'
            : '确认后 uv 可联网安装依赖，脚本在受限进程中运行。'}
        </p>
      )}
      {!full && saved && plan.kind !== 'table' && (
        <p>
          {plan.welch ? 'Welch 分组检验' : '轻量模式'} · {plan.reduce ? '按系列和横坐标聚合' : '逐条绘图'}
          {plan.analysis ? ' · 含汇总统计' : ''}
        </p>
      )}
      <pre>{planSource(plan)}</pre>
    </div>
  );
}

export function SavedEnvironment({ view }: { view: View }) {
  const env = view.output?.environment;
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
