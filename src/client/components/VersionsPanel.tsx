import * as React from 'react';
import type { Translate } from '../i18n';
import { formatP } from '../../shared/figure';
import { currentVersion, openVersion, useWorkbench } from '../store';

export function VersionsPanel({ t, draftDirty }: { t: Translate; draftDirty: boolean }): React.ReactElement {
  const state = useWorkbench();
  const current = currentVersion();
  const versions = [...(state.bundle?.versions ?? [])].reverse();
  return <section className="dshfw-railbody" aria-label={t('versions.title')}>
    {versions.length === 0 && <p className="dshfw-hint">{t('versions.empty')}</p>}
    <ol className="dshfw-version-list">{versions.map(version => {
      const active = current?.id === version.id;
      const comparison = active ? state.bundle?.current?.receipt.primary : null;
      const excluded = version.exclude.length ? t('versions.excluded', { ids:version.exclude.join('、') }) : '';
      const details = [t('versions.samples', { n:version.sampleIds.length })];
      if (excluded && excluded !== version.title) details.push(excluded);
      if (comparison) details.push('p = ' + formatP(comparison.p));
      if (version.model) details.push(version.model.model);
      const time = new Date(version.createdAt);
      return <li key={version.id} className={'dshfw-version' + (active ? ' is-current' : '')} aria-current={active ? 'true' : undefined}>
        <div className="dshfw-version-head"><span className="dshfw-version-id">{version.id}</span>
          <strong>{version.title}</strong>{active && <small>{t('versions.current')}</small>}</div>
        <div className="dshfw-version-meta">{details.join(' · ')}</div>
        <div className="dshfw-version-foot">
          {version.parentId && <span>{t('versions.parent', { id:version.parentId })}</span>}
          <time dateTime={version.createdAt}>{Number.isNaN(time.getTime()) ? version.createdAt : time.toLocaleString(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</time>
          {!active && <button type="button" className="dshfw-text-action" disabled={state.busy !== null}
            aria-label={draftDirty ? t('versions.discardAndOpen', { id: version.id }) : t('versions.open') + ' ' + version.id}
            onClick={() => void openVersion(version.id)}>
            {draftDirty ? t('versions.discardAndOpen', { id: version.id }) : t('action.continue')}
          </button>}
        </div>
      </li>;
    })}</ol>
  </section>;
}
