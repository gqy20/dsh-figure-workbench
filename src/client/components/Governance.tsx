import * as React from 'react';
import type { View, Policy, Journal } from '../../shared/research';

const operations: Record<string, string> = {
  figure_clean: '清洗数据',
  figure_edit: '修改图形',
  figure_trial: '排除试算',
  figure_run: '运行分析',
  figure_welch: '分组检验',
  figure_validate: '检查导出条件',
  figure_export: '正式导出',
  figure_propose_rule: '试跑规则',
  figure_trace: '追溯原始记录',
  figure_selection: '读取所选对象',
  figure_inspect: '检查数据',
  figure_governance: '核对执行记录',
  figure_environment: '核对环境',
};
const events: Record<string, string> = {
  'data.imported': '导入原件',
  'data.profiled': '读取数据',
  'study.imported': '加载任务配置',
  'tools/context': '读取项目与规则',
  'reference.bound': '关联当前会话',
  'selection.bound': '绑定图形选择',
  'rules.checked': '分析检查',
  'rules.proposed': '规则草案待确认',
  'rules.preview': '检查历史版本',
  'rules.before': '执行规则',
  'rules.changed': '启用新规则',
  'rules.dismissed': '放弃草案',
  'rules.failed': '规则试跑失败',
  'transform.before': '准备处理',
  'workflow.input': '核对输入',
  'transform.completed': '处理完成',
  'analysis.completed': '分析结果',
  'analysis.failed': '分析失败',
  'statistics.before': '核对统计',
  'statistics.welch': '统计回执',
  'labels.verified': '核对图中标注',
  'trial.excluded': '排除试算',
  'version.created': '保存版本',
  'table.created': '保存数据表',
  'figure.rendered': '绘图完成',
  'check.start': '开始导出检查',
  'check.input': '原件指纹',
  'check.archive': '归档完整性',
  'check.policy': '规则快照',
  'check.evidence': '排除证据',
  'check.review': '人工复核',
  'check.passed': '导出检查通过',
  'review.recorded': '复核已保存',
  'export.completed': '导出成功',
  'export.blocked': '导出退回',
  'workflow.stages': '步骤来源',
  'workflow.reused': '复用方案',
  'workflow.failed': '复用失败',
  'environment.proposed': '科研脚本待确认',
  'environment.approved': '已确认科研脚本',
  'environment.locked': '环境已锁定',
  'environment.prepare': '准备运行环境',
  'environment.trial': '复用已确认环境',
  'comparison.bound': '绑定对比版本',
};
function describe(e: Journal) {
  let title = events[e.event] ?? e.event,
    detail = e.message.replace(/^Error: /, '');
  const name = e.event;
  if (name.startsWith('tools.') || name === 'tools/result') {
    const [op, ...rest] = detail.split(' · ');
    title = operations[op] ?? op;
    detail = name === 'tools.failed' ? rest.join(' · ') : name === 'tools.started' ? '执行中' : '完成';
  }
  if (name === 'reference.bound' || name === 'tools/context') detail = '';
  if (name === 'rules.checked' && detail === 'true') detail = '通过';
  try {
    if (name === 'workflow.stages') {
      const s = JSON.parse(detail);
      detail = ['数据 ' + s.table, s.analysis && '分析 ' + s.analysis, s.plot && '绘图 ' + s.plot]
        .filter(Boolean)
        .join(' → ');
    }
    if (name === 'statistics.welch') {
      const r = JSON.parse(detail).primary;
      if (r) detail = r.key + ' · ' + r.n1 + ' / ' + r.n2 + ' · p = ' + (r.p ?? '不可计算');
    }
    if (name === 'analysis.completed')
      detail = Object.entries(JSON.parse(detail))
        .map(([k, v]) => k + ' = ' + v)
        .join('　');
  } catch {
    /* Keep the original message when a long event was truncated. */
  }
  return {
    title,
    detail,
    failed:
      name.endsWith('.failed') ||
      name === 'export.blocked' ||
      (name === 'rules.checked' && detail !== '通过'),
  };
}
export function ActivityBar({
  view,
  busy,
  running,
  open,
}: {
  view: View;
  busy: string;
  running: boolean;
  open: (t: '规则' | '过程') => void;
}) {
  const v = view.version,
    p = view.project!,
    active = !!busy || running;
  const rows = [...view.log].reverse().filter((item) => active || !item.version || item.version === v?.id);
  const transient = [
    'reference.bound',
    'selection.bound',
    'comparison.bound',
    'tools/context',
    'tools.started',
    'tools/result',
  ];
  const durable = rows.find(
    (item) =>
      !transient.includes(item.event) &&
      !(item.event === 'tools.failed' && item.message.startsWith('figure_export · ')),
  );
  const latest = rows[0];
  const e =
    active &&
    latest &&
    latest.event !== 'tools/result' &&
    !(latest.event === 'tools.failed' && latest.message.startsWith('figure_export · '))
      ? latest
      : durable;
  const info = e && describe(e);
  const stale = v && JSON.stringify(v.policy) !== JSON.stringify(p.policy);
  const denied = !active && !stale && v && v.verdict !== true && !p.proposal;
  const fail = info?.failed || denied;
  const steps = v?.validation.stages;
  const stages =
    steps &&
    [
      v.plan.clean ? '清洗 ' + steps.table : '原表',
      steps.analysis && '分析 ' + steps.analysis,
      steps.plot && '绘图 ' + steps.plot,
    ]
      .filter(Boolean)
      .join(' → ');
  const label = denied
    ? '分析检查未通过'
    : fail
      ? info?.title
      : !active && p.proposal
        ? '规则待确认'
        : stale
          ? '待重新检查'
          : info?.title ?? '已关联项目';
  const text = denied
    ? v?.verdict
    : fail
      ? info?.detail
      : !active && p.proposal
        ? p.proposal.reason
        : stale
          ? '规则已更新，重新运行后才能导出'
          : e?.event === 'version.created'
            ? v?.verdict !== true
              ? v?.verdict
              : stages
            : e?.event === 'export.completed'
              ? '已核对原件、规则与产物'
              : info?.detail;
  return (
    <button
      className="fw-activity"
      data-warn={!!fail || !!stale}
      data-live={active && latest?.event !== 'tools/result'}
      onClick={() => open(!fail && p.proposal ? '规则' : '过程')}
      title={label + ' · ' + (text ?? '')}
    >
      <span aria-live="polite">
        <i /> {label}
      </span>
      <span>{text}</span>
      <b>{!fail && p.proposal ? '查看草案' : '查看过程'} ›</b>
    </button>
  );
}
export function ProcessLog({
  view,
  rules,
  evidence,
}: {
  view: View;
  rules: () => void;
  evidence: () => void;
}) {
  const [raw, setRaw] = React.useState(false);
  const history = [...view.log]
    .reverse()
    .filter(
      (e) =>
        raw ||
        !(
          (e.event === 'tools/result' &&
            !/^(figure_trace|figure_inspect|figure_selection|figure_governance) · /.test(e.message)) ||
          e.event === 'tools.started' ||
          (e.event === 'tools.failed' &&
            e.message.startsWith('figure_export') &&
            view.log.some((x) => x.version === e.version && x.event === 'export.blocked'))
        ),
    );
  return (
    <section className="fw-timeline">
      <div className="fw-row">
        <strong>执行记录</strong>
        <div className="fw-actions">
          <button className="fw-link" onClick={rules}>
            查看规则
          </button>
          <button className="fw-link" onClick={() => setRaw(!raw)}>
            {raw ? '执行摘要' : '原始事件'}
          </button>
        </div>
      </div>
      {history.map((e, i) => {
        const { title, detail, failed } = describe(e);
        return (
          <div className="fw-event" data-error={failed} key={e.time + e.event + i}>
            <time>{new Date(e.time).toLocaleTimeString('zh-CN', { hour12: false })}</time>
            <div>
              <strong>{raw ? e.event : title}</strong> <small>{e.version}</small>
              {raw ? <pre>{e.message}</pre> : detail && <p>{detail}</p>}
              {e.event === 'export.blocked' && view.version?.id === e.version && !!view.version?.dropped && (
                <button className="fw-link" onClick={evidence}>
                  核对未纳入记录
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
type Props = {
  view: View;
  policy: Policy;
  dirty: boolean;
  disable: boolean;
  change: (p: Policy) => void;
  run: (action: string, extra: Record<string, unknown>, next?: '图形' | '规则') => void;
};
const fields = ['instructions', 'rules', 'check'] as const;
const names = { instructions: '项目约定', rules: '专题规则', check: '可执行检查' };
export function RulesPanel({ view, policy, dirty, disable, change, run }: Props) {
  const p = view.project!,
    draft = p.proposal,
    v = view.version,
    last = p.ruleHistory?.at(-1);
  const [edit, setEdit] = React.useState(dirty);
  const verdict = (value: true | string) => (value === true ? '通过' : value);
  const outdated = v && JSON.stringify(v.policy) !== JSON.stringify(p.policy);
  return (
    <fieldset className="fw-governance" disabled={disable}>
      {draft && (
        <>
          <div className="fw-row">
            <strong>规则草案 · 尚未启用</strong>
            <small>{draft.version} 基准</small>
          </div>
          <p>{draft.reason}</p>
          <table>
            <thead>
              <tr>
                <th>试跑版本</th>
                <th>现行检查</th>
                <th>拟议检查</th>
              </tr>
            </thead>
            <tbody>
              {draft.tests.map((t) => (
                <tr key={t.version}>
                  <td>{t.version}</td>
                  <td>{verdict(t.before)}</td>
                  <td className={t.after !== true ? 'fw-retired' : ''}>{verdict(t.after)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>可在左侧继续修订。试跑仅检查分析规则，不代替证据核验。</p>
          <div className="fw-actions">
            <button
              className="dshfw-btn dshfw-btn-primary"
              disabled={v?.id !== draft.version || dirty}
              onClick={() => run('decideRule', { token: draft.id, approve: true }, '图形')}
            >
              {v?.plan.mode === 'full' ? '启用规则' : '启用并重新检查'}
            </button>
            <button
              className="dshfw-btn"
              onClick={() => run('decideRule', { token: draft.id, approve: false }, '规则')}
            >
              放弃草案
            </button>
          </div>
          {fields
            .filter((k) => draft.candidate[k] !== p.policy[k])
            .map((k) => (
              <div key={k}>
                <h3>{names[k]}变更</h3>
                <small>当前</small>
                <pre>{p.policy[k]}</pre>
                <small>拟议</small>
                <pre>{draft.candidate[k]}</pre>
              </div>
            ))}
          {v?.id !== draft.version && <p>请打开 {draft.version} 核对后启用。</p>}
        </>
      )}
      {!draft && (
        <>
          <div className="fw-row">
            <strong>现行规则</strong>
            <button
              className="fw-link"
              onClick={() => {
                if (edit) change(p.policy);
                setEdit(!edit);
              }}
            >
              {edit ? '取消编辑' : '手动编辑'}
            </button>
          </div>
          <p>在左侧描述想增加或调整的检查，Agent 会提交草案并试跑。</p>
          {fields.map((k) => (
            <div key={k}>
              <h3>{names[k]}</h3>
              {edit ? (
                <textarea
                  aria-label={names[k]}
                  rows={4}
                  value={policy[k] ?? ''}
                  onChange={(e) => change({ ...policy, [k]: e.target.value })}
                />
              ) : k === 'check' ? (
                <pre>{policy[k]}</pre>
              ) : (
                <p>{policy[k]}</p>
              )}
            </div>
          ))}
          {edit && (
            <button
              className="dshfw-btn dshfw-btn-primary"
              disabled={!dirty}
              onClick={() => run('rules', { policy }, '规则')}
            >
              保存规则
            </button>
          )}
        </>
      )}
      <h3>Host 固定检查</h3>
      <p>
        导入时记录原件指纹，分析时核对来源与图形。导出前核验规则快照、文件和人工复核。对话不能跳过这些检查。
      </p>
      {outdated && (
        <>
          <h3>{v.id} 留版时的规则</h3>
          <pre>{[v.policy.instructions, v.policy.rules, v.policy.check].join('\n')}</pre>
        </>
      )}
      {last && (
        <>
          <div className="fw-row">
            <strong>变更历史</strong>
            {!draft && v && (
              <button className="fw-link" onClick={() => run('revertRule', { time: last.time }, '规则')}>
                试跑上一版规则
              </button>
            )}
          </div>
          {p.ruleHistory
            ?.slice()
            .reverse()
            .map((r) => (
              <p key={r.time}>
                {r.reason} · {new Date(r.time).toLocaleString()}
              </p>
            ))}
        </>
      )}
    </fieldset>
  );
}
