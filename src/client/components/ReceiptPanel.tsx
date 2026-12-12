import * as React from 'react';
import type { Translate } from '../i18n';
import type { StatsReceipt } from '../../shared/types';
import { formatP } from '../../shared/figure';

const INVALID_LABEL: Record<string, string> = {
  missing_id: '样本编号为空',
  missing_group: '分组为空',
  missing_value: '取值为空',
  non_numeric: '取值不是数字',
  duplicate_id: '样本编号重复',
  unknown_group: '分组不在任务配置中',
};

export interface ReceiptPanelProps {
  t: Translate;
  receipt: StatsReceipt | null;
  version: { id: string } | null;
}

export function ReceiptPanel({ t, receipt, version }: ReceiptPanelProps): React.ReactElement | null {
  if (receipt === null || version === null) return null;
  const pairs = Object.entries(receipt.pairs);

  return (
    <section className="dshfw-railbody fw-detail" aria-label={t('receipt.button')}>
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
      <dl className="dshfw-kv" style={{ marginTop: 16 }}>
        <dt>回执</dt>
        <dd>
          {version.id} · {receipt.id}
        </dd>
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
    </section>
  );
}
