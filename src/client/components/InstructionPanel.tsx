import * as React from 'react';
import type { Translate } from '../i18n';
import {
  previewScript,
  tryConventionalInstruction,
  useWorkbench,
} from '../store';
import { SelectionTools } from './SelectionTools';

export interface InstructionPanelProps {
  t: Translate;
}

export function InstructionPanel({ t }: InstructionPanelProps): React.ReactElement | null {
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
  };

  if (state.tab !== 'instructions') return null;
  return (
    <div className="dshfw-railbody dshfw-edit-body">
      <SelectionTools key={state.selected.kind === 'group' ? state.selected.group : state.selected.kind} t={t} />
      <section className="dshfw-composer-section">
        <h3>{t('edit.command')}</h3>
        {state.model?.available === false ? <span className="dshfw-hint" role="status" title={state.model.hint}>{t('status.modelOff')}</span> : null}
        <div className="dshfw-composer">
          <textarea
            className="dshfw-textarea"
            rows={2}
            value={instruction}
            placeholder={t('edit.placeholder')}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (!event.nativeEvent.isComposing && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submit();
              }
            }}
            aria-label={t('instruction.title')}
          />
          <button type="button" className="dshfw-btn dshfw-btn-primary dshfw-btn-sm" title={t('instruction.send') + ' (Ctrl / ⌘ + Enter)'} aria-label={t('instruction.send')} disabled={busy || instruction.trim().length === 0} onClick={submit}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 13V3m-4 4 4-4 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
      </section>
    </div>
  );
}
