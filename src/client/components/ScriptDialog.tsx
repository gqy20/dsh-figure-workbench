import * as React from 'react';
import type { Translate } from '../i18n';
import type { FigureSpec, Project, VersionRecord } from '../../shared/types';
import { figureScriptText } from '../../shared/figure';
import * as api from '../api';

import hljs from 'highlight.js/lib/core';
import json from 'highlight.js/lib/languages/json';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';

hljs.registerLanguage('json', json);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);

function SourceCode({ text, language }: { text: string; language: string }): React.ReactElement {
  // Highlight.js escapes the original source, including literal HTML in strings.
  const html = React.useMemo(() => hljs.highlight(text, { language }).value, [text, language]);
  return <pre className="dshfw-source-pre"><code dangerouslySetInnerHTML={{ __html: html }} /></pre>;
}

type ScriptTab = 'plot' | 'version' | 'figure' | 'stats';

function IconAction({ icon, label, onClick, disabled }: {
  icon: 'close' | 'copy' | 'done'; label: string; onClick: () => void; disabled?: boolean;
}): React.ReactElement {
  return <button className="dshfw-icon-action" type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icon === 'close' ? <path d="m6 6 12 12M18 6 6 18" /> : icon === 'done' ? <path d="m4 12 5 5L20 6" /> :
        <><rect x="8" y="8" width="12" height="13" rx="2.5" /><path d="M15.5 5.5V5A2 2 0 0 0 13.5 3H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h.5" /></>}
    </svg>
  </button>;
}

export interface ScriptDialogProps {
  t: Translate;
  open: boolean;
  version: VersionRecord | null;
  project: Project | null;
  /** The unsaved draft, only when the dialog shows the current version. */
  draft: FigureSpec | null;
  draftDirty: boolean;
  onClose: () => void;
}

export function ScriptDialog({ t, open, version, project, draft, draftDirty, onClose }: ScriptDialogProps): React.ReactElement | null {
  const [tab, setTab] = React.useState<ScriptTab>('plot');
  const [copied, setCopied] = React.useState<string | null>(null);
  const [copyError, setCopyError] = React.useState<string | null>(null);
  const [loaded, setLoaded] = React.useState<{ key: string; source?: api.SourceText; error?: string } | null>(null);
  const projectId = project?.id;
  const versionId = version?.id;
  const key = `${projectId}/${versionId}/${tab}`;

  React.useEffect(() => {
    if (!open) return undefined;
    setTab('plot');
    setCopied(null);
    setCopyError(null);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  React.useEffect(() => {
    if (!open || !projectId || !versionId || tab === 'version') return;
    let active = true;
    const request = api.getVersionSource(projectId, versionId, tab);
    request.then(source => { if (active) setLoaded({ key, source }); })
      .catch(error => { if (active) setLoaded({ key, error: String(error) }); });
    return () => { active = false; };
  }, [open, projectId, versionId, tab, key]);

  const result = loaded?.key === key ? loaded : null;
  if (!open || version === null || project === null) return null;

  const currentText =
    tab === 'version'
      ? version.scriptText.length > 0
        ? version.scriptText
        : figureScriptText(version.figure)
      : result?.source?.text ?? '';
  const currentPath =
    tab === 'version'
      ? `${project.id}/${version.id}/figure.json`
      : result?.source?.path ?? '';

  const copy = async (): Promise<void> => {
    if (currentText.length === 0) return;
    try {
      await navigator.clipboard.writeText(currentText);
      setCopied(tab);
      setCopyError(null);
    } catch (error) {
      setCopyError(`${t('script.copyFailed')}：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="dshfw-modal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dshfw-modal-card dshfw-script-dialog" role="dialog" aria-modal="true" aria-label={t('script.button')} tabIndex={-1}>
        <div className="dshfw-modal-head">
          <span className="dshfw-modal-title">{t('script.button')}</span>
          <span className="dshfw-modal-sub" title={project.name}>{version.archive?.view.name ?? project.name}</span>
          <span className="dshfw-figure-note">{version.id}</span>
          <div className="dshfw-modal-head-spacer" />
          <IconAction icon="close" label={t('action.close')} onClick={onClose} />
        </div>
        <div className="dshfw-script-tabs" role="tablist" aria-label={t('script.button')}>
          {(['plot', 'version', 'stats', 'figure'] as ScriptTab[]).map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={tab === entry}
              className={`dshfw-tab${tab === entry ? ' is-active' : ''}`}
              onClick={() => setTab(entry)}
            >
              {t(`script.tab.${entry}`)}
            </button>
          ))}
        </div>
        <div className="dshfw-modal-body" style={{ padding: '12px 16px 18px' }}>
          {tab === 'version' && version.model !== null ? (
            <p className="dshfw-hint" style={{ margin: '0 0 8px' }}>
              {version.model.model} · {version.model.summary}
            </p>
          ) : null}
          {result?.source?.archived === false && <p className="dshfw-hint">此版本缺少当时的脚本快照，当前显示由已安装插件提供的内容。</p>}
          <div className="dshfw-script-bar">
            <span className="dshfw-code">{currentPath}</span>
            <span className="dshfw-subbar-spacer" />
            <IconAction icon={copied === tab ? 'done' : 'copy'} label={t(copied === tab ? 'script.copied' : 'script.copy')}
              disabled={!currentText} onClick={() => void copy()} />
          </div>
          {copyError !== null ? (
            <p className="dshfw-hint" style={{ color: '#8f2b20', margin: '4px 0' }}>
              {copyError}
            </p>
          ) : null}
          {result === null && tab !== 'version' ? <p className="dshfw-hint">{t('script.loading')}</p> : null}
          {result?.error ? <p className="dshfw-hint" style={{ color: '#8f2b20' }}>{result.error}</p> : null}
          {tab !== 'version' && (!result || result.error) ? null : (
            <SourceCode text={currentText || t('script.empty')} language={tab === 'version' ? 'json' : tab === 'figure' ? 'typescript' : 'python'} />
          )}
          {tab === 'version' && draft !== null && draftDirty ? (
            <>
              <div className="dshfw-section-title" style={{ marginTop: 12 }}>
                {t('script.preview.unsaved')}
              </div>
              <div className="dshfw-script-bar">
                <span className="dshfw-code">当前预览（未保存）</span>
                <span className="dshfw-subbar-spacer" />
                <IconAction icon={copied === 'draft' ? 'done' : 'copy'} label={t(copied === 'draft' ? 'script.copied' : 'script.copy')}
                  onClick={() => void navigator.clipboard.writeText(figureScriptText(draft))
                    .then(() => setCopied('draft')).catch(error => setCopyError(String(error)))} />
              </div>
              <SourceCode text={figureScriptText(draft)} language="json" />
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
