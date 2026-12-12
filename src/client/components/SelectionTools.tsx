import * as React from 'react';
import { Marker } from './Marker';
import type { Translate } from '../i18n';
import type { MarkerShape } from '../../shared/types';
import { annotate, clearSelection, excludeSample, removeAnnotation, selectGroup, setMarker, useWorkbench } from '../store';

const shapes: Array<[MarkerShape, string]> = [
  ['circle', 'shape.circle'], ['triangle-open', 'shape.triangle'],
  ['square', 'shape.square'], ['diamond', 'shape.diamond'],
];

function MarkerIcon({ shape }: { shape: MarkerShape }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <Marker shape={shape} x={9} y={shape === 'triangle-open' ? 10 : 9} color="currentColor" size={1.1} />
    </svg>
  );
}

export function SelectionTools({ t }: { t: Translate }): React.ReactElement | null {
  const { selected, draft, bundle, busy, compare } = useWorkbench();
  const [all, setAll] = React.useState(false);
  const receipt = bundle?.current?.receipt;
  if (!draft || !bundle || !receipt || compare) return null;
  const { groupOrder, groupColors } = bundle.current?.version.archive?.view ?? bundle.project;
  const sample = selected.kind === 'sample' ? receipt.samples.find(s => s.sampleId === selected.sampleId && !s.excluded) : undefined;
  const group = selected.kind === 'group' ? selected.group : undefined;
  const labelled = sample !== undefined && draft.annotations[sample.sampleId] !== undefined;

  return <section className="dshfw-inspector">
    <div className="dshfw-inspector-head">
      <h3>{t(sample ? 'edit.sample' : 'edit.groups')}</h3>
      {selected.kind !== 'none' && <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" onClick={clearSelection}>{t('edit.clear')}</button>}
    </div>
    {sample ? <>
      <div className="dshfw-sample-meta"><strong>{sample.sampleId}</strong>
        <span>{t('edit.groupValue', { group:sample.group, value:sample.value })}</span>
      </div>
      <div className="dshfw-origin">
        <strong>原始记录</strong>
        <span>{receipt.inputName} · 第 {sample.row} 条</span>
        <span>{receipt.request?.mapping.value} = {sample.value}</span>
        <span>回执 {receipt.id} · {receipt.request?.exclude.join('、') || '无排除'}</span>
        <span>SHA-256 · {receipt.inputSha256}</span>
      </div>
      <div className="dshfw-edit-actions">
        <button type="button" className="dshfw-btn" aria-pressed={labelled} onClick={() => labelled ? removeAnnotation(sample.sampleId) : annotate(sample.sampleId)}>{t(labelled ? 'action.removeAnnotation' : 'action.annotate')}</button>
        <button type="button" className="dshfw-btn" disabled={busy !== null} onClick={() => void excludeSample(sample.sampleId)}>{t('action.exclude')}</button>
      </div>
    </> : <>
      <div className="dshfw-group-list">
        {groupOrder.map(name => <button key={name} type="button" aria-pressed={group === name} onClick={() => selectGroup(name)}>
          <span className="dshfw-marker" style={{color:groupColors[name]}} aria-hidden="true"><MarkerIcon shape={draft.markers[name] ?? 'circle'} /></span>
          <span>{name}</span><small>n = {receipt.groupStats[name]?.n ?? 0}</small>
        </button>)}
      </div>
      {group ? <>
        <div className="dshfw-shape-head"><strong>{t('shape.label')}</strong><label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />{t('shape.allGroups')}</label></div>
        <div className="dshfw-edit-actions" role="group" aria-label={t('shape.label')}>{shapes.map(([shape, key]) =>
          <button key={shape} type="button" className="dshfw-btn dshfw-glyph" title={t(key)} aria-label={t(key)}
            aria-pressed={(all ? groupOrder : [group]).every(g => draft.markers[g] === shape)}
            onClick={() => setMarker(all ? 'all' : group, shape)}><MarkerIcon shape={shape} /></button>)}</div>
      </> : <p className="dshfw-edit-hint">{t('edit.pickHint')}</p>}
    </>}
  </section>;
}
