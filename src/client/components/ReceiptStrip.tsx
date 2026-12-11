import * as React from 'react';
import type { Translate } from '../i18n';
import type { VersionReceiptSummary } from '../../shared/receipt';

export interface ReceiptStripProps {
  t: Translate;
  summary: VersionReceiptSummary | null;
  onReceipt: () => void;
  onRules: () => void;
  onFiles: () => void;
}

export function ReceiptStrip({ t, summary, onReceipt, onRules, onFiles }: ReceiptStripProps): React.ReactElement | null {
  if (summary === null) return null;
  const rejection = summary.rejection;
  const pass = summary.pass;

  const sourceText =
    pass === null
      ? ''
      : pass.snapshotMissing
        ? t('receipt.noSource')
        : pass.sources.length > 0
          ? `${t('receipt.sourcePrefix')} ${pass.sources.join('、')}`
          : t('receipt.noExcluded');

  return (
    <section className="dshfw-receipt" aria-label={t('receipt.aria')}>
      <div className="dshfw-receipt-row">
        <span className="dshfw-mark" aria-hidden="true">✓</span>
        <span className="dshfw-receipt-line">{summary.statusLine}</span>
        <span className="dshfw-subbar-spacer" />
        <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" onClick={onReceipt} title={summary.receiptId}>
          {t('receipt.button')}
        </button>
      </div>

      {rejection !== null ? (
        <div className="dshfw-receipt-row">
          <span className="dshfw-receipt-sub" role="status">
            <strong className="dshfw-rejected"><span aria-hidden="true">⊘ </span>{t('receipt.rejected')}</strong>　{rejection.missing.map((missing) => missing.message).join('；')}
            {rejection.snapshotMissing ? `（${t('receipt.snapshotMissing')}）` : ''}
          </span>
          <span className="dshfw-subbar-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" onClick={onRules}>
              {t('receipt.rules')}
          </button>
        </div>
      ) : null}

      {pass !== null ? (
        <div className="dshfw-receipt-row">
          <span className="dshfw-receipt-sub" role="status">
            <strong className="dshfw-passed"><span aria-hidden="true">✓ </span>{t('receipt.passed')}</strong>　{sourceText} · {t('receipt.included', { n: pass.included })}
          </span>
          <span className="dshfw-subbar-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" onClick={onFiles}>
              {t('receipt.files')}
          </button>
        </div>
      ) : null}

      {summary.guardPassedWithoutFiles ? <div className="dshfw-receipt-sub">{t('receipt.notWritten')}</div> : null}
    </section>
  );
}
