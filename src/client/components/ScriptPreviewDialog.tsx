import * as React from 'react';
import type { Translate } from '../i18n';
import { FigureCanvas } from './FigureCanvas';
import { discardScript, keepScript, useWorkbench } from '../store';

export interface ScriptPreviewDialogProps {
  t: Translate;
}

export function ScriptPreviewDialog({ t }: ScriptPreviewDialogProps): React.ReactElement | null {
  const state = useWorkbench();
  const preview = state.preview;
  const bundle = state.bundle;
  const receipt = bundle?.current?.receipt ?? null;
  const dialogRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (preview === null) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') discardScript();
    };
    window.addEventListener('keydown', onKey);
    dialogRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  if (preview === null || bundle === null || receipt === null) return null;
  const parent = bundle.versions.find((version) => version.id === preview.parentVersionId);

  return (
    <div className="dshfw-modal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && discardScript()}>
      <div className="dshfw-modal-card is-wide" role="dialog" aria-modal="true" aria-label={t('script.title')} tabIndex={-1} ref={dialogRef}>
        <div className="dshfw-modal-head">
          <div>
            <div className="dshfw-modal-title">{t('script.title')}</div>
            <div className="dshfw-modal-sub">
              {parent?.id ?? preview.parentLabel} → {preview.summary || '声明式脚本'}
            </div>
          </div>
          <div className="dshfw-modal-head-spacer" />
          {preview.model !== null ? (
            <span className="dshfw-pill is-accent">
              {t('script.model', { name: preview.model.name, promptChars: preview.model.promptChars })}
            </span>
          ) : null}
        </div>
        <div className="dshfw-modal-body">
          <div className="dshfw-preview-grid">
            <div className="dshfw-preview-figure">
              <FigureCanvas
                samples={receipt.samples}
                exclude={preview.figure.exclude}
                groupOrder={bundle.project.groupOrder}
                groupColors={bundle.project.groupColors}
                figure={preview.figure}
                groupStats={receipt.groupStats}
                primary={receipt.primary}
                selected={{ kind: 'none' }}
                caption={bundle.project.name}
              />
            </div>
            <div className="dshfw-preview-side">
              {preview.summary.length > 0 ? (
                <>
                  <div className="dshfw-section-title">{t('script.summary')}</div>
                  <p className="dshfw-hint" style={{ margin: '0 0 10px' }}>
                    {preview.summary}
                  </p>
                </>
              ) : null}
              <div className="dshfw-section-title">{t('script.diff')}</div>
              <div className="dshfw-diff">
                {preview.diff.every((line) => line.kind === 'same') ? (
                  <p className="dshfw-hint" style={{ margin: 0, padding: 8 }}>
                    {t('script.none')}
                  </p>
                ) : (
                  preview.diff.map((line, index) => (
                    <div
                      key={`${index}-${line.left ?? 'a'}-${line.right ?? 'b'}`}
                      className={`dshfw-diff-line${line.kind === 'add' ? ' is-add' : line.kind === 'remove' ? ' is-remove' : ''}`}
                    >
                      <span className="dshfw-diff-num">{line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : ' '}</span>
                      <span className="dshfw-diff-text">{line.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="dshfw-modal-foot">
          <span className="dshfw-pill is-warn">{preview.figure.marginals === null ? '仅外观' : '含边际分布'}</span>
          <span className="dshfw-modal-foot-spacer" />
          <button type="button" className="dshfw-btn" onClick={() => discardScript()}>
            {t('script.discard')}
          </button>
          <button type="button" className="dshfw-btn dshfw-btn-primary" disabled={state.busy !== null} onClick={() => void keepScript()}>
            {t('script.keep')}
          </button>
        </div>
      </div>
    </div>
  );
}
