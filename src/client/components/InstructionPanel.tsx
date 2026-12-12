import * as React from 'react';
import type { Translate } from '../i18n';
import {
  previewScript,
  tryConventionalInstruction,
  useWorkbench,
} from '../store';
import { Composer } from './Composer';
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
        <Composer value={instruction} onChange={setInstruction} onSend={submit} busy={busy}
          placeholder={t('edit.placeholder')} label={t('instruction.title')} sendLabel={t('instruction.send')} />
      </section>
    </div>
  );
}
