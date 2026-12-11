import * as React from 'react';
import type { Translate } from '../i18n';
import type { Project, StatsReceipt, VersionRecord } from '../../shared/types';
import { formatP } from '../../shared/figure';

const INVALID_LABEL: Record<string, string> = {
  missing_id: '样本编号为空',
  missing_group: '分组为空',
  missing_value: '取值为空',
  non_numeric: '取值不是数字',
  duplicate_id: '样本编号重复',
  unknown_group: '分组不在任务配置中',
};

export interface ReceiptDialogProps {
  t: Translate;
  open: boolean;
  receipt: StatsReceipt | null;
  version: VersionRecord | null;
  project: Project | null;
  onClose: () => void;
}

export function ReceiptDialog({ t, open, receipt, version, project, onClose }: ReceiptDialogProps): React.ReactElement | null {
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || receipt === null || version === null || project === null) return null;
  const pairs = Object.entries(receipt.pairs);

  return (
    <div className="dshfw-modal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dshfw-modal-card is-medium" role="dialog" aria-modal="true" aria-label={t('receipt.button')} tabIndex={-1}>
        <div className="dshfw-modal-head">
          <div>
            <div className="dshfw-modal-title">{t('receipt.button')}</div>
            <div className="dshfw-modal-sub">
              {project.name} · {version.id} · {receipt.id}
            </div>
          </div>
          <div className="dshfw-modal-head-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={onClose}>
            {t('action.close')}
          </button>
        </div>
        <div className="dshfw-modal-body" style={{ padding: '14px 16px 22px' }}>
          <dl className="dshfw-kv" style={{ marginBottom: 14 }}>
            <dt>{t('receipt.input')}</dt>
            <dd>
              {receipt.inputName} <span className="dshfw-mono">{receipt.inputSha256.slice(0, 16)}…</span>
            </dd>
            <dt>统计脚本</dt>
            <dd className="dshfw-mono">figure_stats.py {receipt.scriptVersion}</dd>
            <dt>生成时间</dt>
            <dd>{receipt.createdAt}</dd>
            <dt>纳入 / 排除 / 无效</dt>
            <dd>
              {receipt.sampleIds.length} / {receipt.excluded.length} / {receipt.invalid.length}
            </dd>
          </dl>

          <div className="dshfw-section-title">{t('receipt.groups')}</div>
          <table className="dshfw-evidence" style={{ marginBottom: 14 }}>
            <thead>
              <tr>
                <th>分组</th>
                <th>n</th>
                <th>均值</th>
                <th>标准差</th>
                <th>最小</th>
                <th>最大</th>
              </tr>
            </thead>
            <tbody>
              {receipt.groupOrder.map((group) => {
                const stats = receipt.groupStats[group];
                return (
                  <tr key={group}>
                    <td>{group}</td>
                    <td>{stats?.n ?? 0}</td>
                    <td>{stats?.mean ?? '—'}</td>
                    <td>{stats?.sd ?? '—'}</td>
                    <td>{stats?.min ?? '—'}</td>
                    <td>{stats?.max ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="dshfw-section-title">{t('receipt.pairs')}</div>
          <table className="dshfw-evidence" style={{ marginBottom: 14 }}>
            <thead>
              <tr>
                <th>比较</th>
                <th>n</th>
                <th>t</th>
                <th>df</th>
                <th>p</th>
                <th>标记</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map(([key, pair]) => (
                <tr key={key} style={receipt.primary?.key === key ? { background: '#f2f6ff' } : undefined}>
                  <td>{key}</td>
                  <td>
                    {pair.n1} / {pair.n2}
                  </td>
                  <td>{pair.t ?? '—'}</td>
                  <td>{pair.df ?? '—'}</td>
                  <td>{formatP(pair.p)}</td>
                  <td>{pair.stars}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="dshfw-section-title">{t('receipt.samples')}</div>
          <p className="dshfw-hint" style={{ margin: '0 0 6px' }}>
            纳入 {receipt.sampleIds.length}：
            <span className="dshfw-mono">{receipt.sampleIds.join('、') || '无'}</span>
          </p>
          <p className="dshfw-hint" style={{ margin: '0 0 8px' }}>
            排除 {receipt.excluded.length}：
            <span className="dshfw-mono">{receipt.excluded.join('、') || '无'}</span>
          </p>
          {receipt.invalid.length > 0 ? (
            <table className="dshfw-evidence">
              <thead>
                <tr>
                  <th>行</th>
                  <th>样本</th>
                  <th>原因</th>
                </tr>
              </thead>
              <tbody>
                {receipt.invalid.map((record) => (
                  <tr key={`${record.row}-${record.sampleId}`}>
                    <td>{record.row}</td>
                    <td className="dshfw-mono">{record.sampleId || '—'}</td>
                    <td>{INVALID_LABEL[record.reason] ?? record.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </div>
    </div>
  );
}
