import * as React from 'react';
import type { Translate } from '../i18n';
import type { VersionRecord } from '../../shared/types';
import { formatP } from '../../shared/figure';
import { currentVersion, openVersion, useWorkbench } from '../store';

export interface VersionsPanelProps {
  t: Translate;
}

const KIND_KEY: Record<VersionRecord['kind'], string> = {
  base: '全样本',
  appearance: '外观',
  exclusion: '排除',
  script: '脚本',
};

function kindLabel(kind: VersionRecord['kind']): string {
  return KIND_KEY[kind] ?? kind;
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function VersionsPanel({ t }: VersionsPanelProps): React.ReactElement {
  const state = useWorkbench();
  const bundle = state.bundle;
  const current = currentVersion();
  const versions = [...(bundle?.versions ?? [])].reverse();

  return (
    <div className="dshfw-railbody">
      <section className="dshfw-section">
        <div className="dshfw-section-title">
          <span>{t('versions.title')}</span>
          <span className="dshfw-section-title-spacer" />
          <span className="dshfw-pill">{versions.length}</span>
        </div>
        {versions.length === 0 ? <p className="dshfw-hint">{t('versions.empty')}</p> : null}
        {versions.map((version) => {
          const isCurrent = current?.id === version.id;
          const primary = isCurrent ? bundle?.current?.receipt.primary ?? null : null;
          return (
            <div key={version.id} className={`dshfw-version${isCurrent ? ' is-current' : ''}`}>
              <div className="dshfw-version-head">
                <span className="dshfw-version-id">{version.id}</span>
                <span className={`dshfw-version-kind is-${version.kind}`}>{kindLabel(version.kind)}</span>
                {isCurrent ? <span className="dshfw-pill is-accent">{t('versions.current')}</span> : null}
                {version.parentId !== null ? <span className="dshfw-pill">{t('versions.parent', { id: version.parentId })}</span> : null}
              </div>
              <div className="dshfw-version-title">{version.title}</div>
              <div className="dshfw-version-meta">
                {t('versions.samples', { n: version.sampleIds.length })}
                {version.exclude.length > 0 ? ` · ${t('versions.excluded', { ids: version.exclude.join('、') })}` : ''}
                {primary !== null ? ` · p=${formatP(primary.p)}` : ''} · {timeLabel(version.createdAt)}
              </div>
              <div className="dshfw-version-actions">
                {isCurrent ? null : (
                  <button type="button" className="dshfw-btn dshfw-btn-sm" disabled={state.busy !== null} onClick={() => void openVersion(version.id)}>
                    {t('action.continue')}
                  </button>
                )}
                {version.model !== null ? <span className="dshfw-code">{version.model.model}</span> : null}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
