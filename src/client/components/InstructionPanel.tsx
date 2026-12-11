import * as React from 'react';
import type { Translate } from '../i18n';
import {
  dismissMessage,
  previewScript,
  tryConventionalInstruction,
  useWorkbench,
} from '../store';
import { MessageBanner } from './MessageBanner';

export interface InstructionPanelProps {
  t: Translate;
}

export function InstructionPanel({ t }: InstructionPanelProps): React.ReactElement {
  const state = useWorkbench();
  const [instruction, setInstruction] = React.useState('');
  const busy = state.busy !== null;
  const submit = (): void => {
    const text = instruction.trim();
    if (text.length === 0 || busy) return;
    if (tryConventionalInstruction(text)) {
      setInstruction('');
      return;
    }
    void previewScript(text);
    setInstruction('');
  };

  return (
    <div className="dshfw-railbody">
      <section className="dshfw-composer-section">
        {state.model?.available === false ? <span className="dshfw-hint" role="status" title={state.model.hint}>{t('status.modelOff')}</span> : null}
        <div className="dshfw-composer">
          <textarea
            className="dshfw-textarea"
            rows={1}
            value={instruction}
            placeholder={t('instruction.placeholder', { group: state.bundle?.project.groupOrder[1] ?? state.bundle?.project.groupOrder[0] ?? 'B' })}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submit();
              }
            }}
            aria-label={t('instruction.title')}
          />
          <button type="button" className="dshfw-btn dshfw-btn-primary dshfw-btn-sm" title={t('instruction.send')} aria-label={t('instruction.send')} disabled={busy || instruction.trim().length === 0} onClick={submit}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 13V3m-4 4 4-4 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
        <MessageBanner message={state.message} t={t} onDismiss={dismissMessage} />
      </section>
    </div>
  );
}
