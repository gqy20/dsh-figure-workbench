import * as React from 'react';
import type { Translate } from '../i18n';
import type { MarkerShape } from '../../shared/types';
import { annotate, excludeSample, removeAnnotation, setMarker, useWorkbench } from '../store';

const shapes: Array<[MarkerShape, string, string]> = [
  ['circle', '●', 'shape.circle'],
  ['triangle-open', '△', 'shape.triangle'],
  ['square', '■', 'shape.square'],
  ['diamond', '◆', 'shape.diamond'],
];

export function SelectionTools({ t }: { t: Translate }): React.ReactElement | null {
  const { selected, draft, bundle, busy } = useWorkbench();
  const [all, setAll] = React.useState(false);
  if (!draft || !bundle || selected.kind === 'none') return null;

  if (selected.kind === 'sample') {
    const id = selected.sampleId;
    const labelled = draft.annotations[id] !== undefined;
    return <div className="dshfw-context-tools" role="group" aria-label={id}>
      <strong>{id}</strong>
      <button type="button" aria-pressed={labelled} onClick={() => labelled ? removeAnnotation(id) : annotate(id)}>
        {t(labelled ? 'action.removeAnnotation' : 'action.annotate')}
      </button>
      <button type="button" disabled={busy !== null} onClick={() => void excludeSample(id)}>{t('action.exclude')}</button>
    </div>;
  }

  const group = selected.group;
  const groups = all ? bundle.project.groupOrder : [group];
  return <div className="dshfw-context-tools" role="group" aria-label={t('shape.label')}>
    <select aria-label={t('shape.scope')} value={all ? 'all' : 'selected'} onChange={event => setAll(event.target.value === 'all')}>
      <option value="selected">{group}</option>
      <option value="all">{t('shape.allGroups')}</option>
    </select>
    {shapes.map(([shape, glyph, key]) => <button key={shape} type="button" className="dshfw-glyph"
      title={t(key)} aria-label={t(key)} aria-pressed={groups.every(g => draft.markers[g] === shape)}
      onClick={() => setMarker(all ? 'all' : group, shape)}>{glyph}</button>)}
  </div>;
}
