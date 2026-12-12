import * as React from 'react';
import type { Translate } from '../i18n';
import type { ReceiptPass } from '../../shared/receipt';
import type { Project, VersionRecord } from '../../shared/types';

export interface ExportDialogProps {
  t: Translate;
  open: boolean;
  pass: ReceiptPass | null;
  version: VersionRecord | null;
  project: Project | null;
  onClose: () => void;
}

const fileTitles: Record<string, string> = {
  'figure.svg': 'export.figure', 'samples.csv': 'export.samples', 'plot.py': 'export.python',
  'receipt.json': 'export.receipt', 'manifest.json': 'export.manifest',
};

export function ExportDialog({ t, open, pass, version, project, onClose }: ExportDialogProps): React.ReactElement | null {
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || pass === null || version === null || project === null) return null;

  const sourceText = pass.snapshotMissing
    ? t('receipt.noSource')
    : pass.sources.length > 0
      ? `${t('receipt.sourcePrefix')} ${pass.sources.join('、')}`
      : t('receipt.noExcluded');

  return (
    <div className="dshfw-modal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dshfw-modal-card is-medium" role="dialog" aria-modal="true" aria-label={t('receipt.files')} tabIndex={-1}>
        <div className="dshfw-modal-head">
          <div>
            <div className="dshfw-modal-title">{t('receipt.files')}</div>
            <div className="dshfw-modal-sub">
              <span title={pass.folder}>{project.name} · {version.id}</span>
            </div>
          </div>
          <div className="dshfw-modal-head-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={onClose}>
            {t('action.close')}
          </button>
        </div>
        <div className="dshfw-modal-body" style={{ padding: '14px 16px 22px' }}>
          {(['results','support'] as const).map(group => {
            const files = pass.files.filter(file => (fileTitles[file.name] !== undefined) === (group === 'results'));
            if (!files.length) return null;
            return <section className="dshfw-export-group" key={group}>
              <h3>{t('export.' + group)}</h3>
              <div className="dshfw-export-list">{files.map(file => <div className="dshfw-export-file" key={file.name}>
                <a href={file.url} target="_blank" rel="noreferrer">
                  {fileTitles[file.name] ? t(fileTitles[file.name]) : file.name}
                  {fileTitles[file.name] && <small>{file.name}</small>}
                </a>
                <span className="dshfw-mono" title={'SHA-256 · ' + file.sha256}>
                  {file.bytes < 1024 ? file.bytes + ' B' : (file.bytes / 1024).toFixed(1) + ' KiB'}
                </span>
              </div>)}</div>
            </section>;
          })}
          <p className="dshfw-hint" style={{ marginTop: 10 }}>
            {t('receipt.included', { n: pass.included })} · {sourceText}
          </p>
          <div className="dshfw-section-title" style={{ marginTop: 12 }}>
            {t('export.checks')}
          </div>
          {pass.checks.map((check) => (
            <div key={check.id} className={`dshfw-check ${check.ok ? 'is-ok' : 'is-bad'}`}>
              <span className="dshfw-check-mark">{check.ok ? '✓' : '×'}</span>
              <span>{check.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
