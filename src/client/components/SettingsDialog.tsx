import * as React from 'react';
import { MessageBanner } from './MessageBanner';
import { dismissMessage } from '../store';
import type { Translate } from '../i18n';
import type { EvidenceRecord, EvidenceStatus, Project } from '../../shared/types';
import { closeSettings, saveConfig, setSettingsTab, useWorkbench } from '../store';

export interface SettingsDialogProps {
  t: Translate;
}

interface SettingsDraft {
  description: string;
  groupColors: Record<string, string>;
  primaryPair: [string, string] | null;
  evidenceFields: string;
  evidence: EvidenceRecord[];
}

function draftOf(project: Project): SettingsDraft {
  return {
    description: project.description,
    groupColors: { ...project.groupColors },
    primaryPair: project.primaryPair === null ? null : [project.primaryPair[0], project.primaryPair[1]],
    evidenceFields: project.requirements.evidenceFields.join(', '),
    evidence: project.evidence.map((record) => ({ ...record })),
  };
}

const STATUS_LABEL: Record<EvidenceStatus, string> = {
  documented: '已记录',
  missing: '缺失',
  'not-required': '不需要',
};

export function SettingsDialog({ t }: SettingsDialogProps): React.ReactElement | null {
  const state = useWorkbench();
  const bundle = state.bundle;
  const settings = state.settings;
  const [draft, setDraft] = React.useState<SettingsDraft | null>(bundle === null ? null : draftOf(bundle.project));
  const hookRefs = React.useRef<Record<string, HTMLDivElement | null>>({});

  React.useEffect(() => {
    if (bundle !== null && settings.open) setDraft(draftOf(bundle.project));
  }, [settings.open, bundle?.project.id, bundle?.project.updatedAt]);

  React.useEffect(() => {
    if (!settings.open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeSettings();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settings.open]);

  React.useEffect(() => {
    if (!settings.open || (settings.tab !== 'hooks' && settings.tab !== 'rules') || settings.hook === null) return;
    const node = hookRefs.current[settings.hook];
    node?.scrollIntoView({ block: 'nearest' });
  }, [settings.open, settings.tab, settings.hook, bundle?.definitions.hooks.length]);

  if (!settings.open || bundle === null || draft === null) return null;
  const definitions = bundle.definitions;
  const groups = bundle.project.groupOrder;

  const update = (change: Partial<SettingsDraft>): void => setDraft({ ...draft, ...change });
  const updateEvidence = (sampleId: string, change: Partial<EvidenceRecord>): void => {
    update({
      evidence: draft.evidence.map((record) => (record.sampleId === sampleId ? { ...record, ...change } : record)),
    });
  };

  const primaryValue = draft.primaryPair === null ? '' : `${draft.primaryPair[0]}|${draft.primaryPair[1]}`;

  const tabs: Array<{ id: 'project' | 'agents' | 'rules' | 'hooks'; label: string }> = [
    { id: 'project', label: t('settings.project') },
    { id: 'agents', label: t('settings.agents') },
    { id: 'rules', label: t('settings.rules') },
    { id: 'hooks', label: t('settings.hooks') },
  ];

  return (
    <div className="dshfw-modal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeSettings()}>
      <div className="dshfw-modal-card" role="dialog" aria-modal="true" aria-label={t('settings.title')} tabIndex={-1}>
        <div className="dshfw-modal-head">
          <div className="dshfw-modal-title">{t('settings.title')}</div>
          <span className="dshfw-modal-sub">{bundle.project.name}</span>
          <div className="dshfw-modal-head-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={closeSettings}>
            {t('action.close')}
          </button>
        </div>
        <MessageBanner message={state.message?.kind === 'error' ? state.message : null} t={t} onDismiss={dismissMessage} />
        <div className="dshfw-modal-body">
          <div className="dshfw-settings">
            <div className="dshfw-settings-nav" role="tablist" aria-label={t('settings.title')}>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={settings.tab === tab.id}
                  className={`dshfw-settings-tab${settings.tab === tab.id ? ' is-active' : ''}`}
                  onClick={() => setSettingsTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="dshfw-settings-body">
              {settings.tab === 'project' ? (
                <>
                  <div className="dshfw-field" style={{ marginBottom: 12 }}>
                    <label className="dshfw-field-label">{t('settings.description')}</label>
                    <input
                      className="dshfw-input"
                      value={draft.description}
                      onChange={(event) => update({ description: event.target.value })}
                    />
                  </div>
                  <div className="dshfw-section-title">{t('settings.colors')}</div>
                  <div className="dshfw-import-grid" style={{ marginBottom: 12 }}>
                    {groups.map((group) => (
                      <div className="dshfw-field" key={group}>
                        <label className="dshfw-field-label">{group}</label>
                        <input
                          type="color"
                          className="dshfw-color"
                          value={draft.groupColors[group] ?? '#2f6fed'}
                          onChange={(event) => update({ groupColors: { ...draft.groupColors, [group]: event.target.value } })}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="dshfw-field" style={{ marginBottom: 12 }}>
                    <label className="dshfw-field-label">{t('settings.primary')}</label>
                    <select
                      className="dshfw-select-sm"
                      value={primaryValue}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === '') update({ primaryPair: null });
                        else {
                          const [first, second] = value.split('|');
                          update({ primaryPair: [first, second] });
                        }
                      }}
                    >
                      <option value="">{t('import.none')}</option>
                      {groups.flatMap((first) =>
                        groups
                          .filter((second) => second !== first)
                          .map((second) => (
                            <option key={`${first}|${second}`} value={`${first}|${second}`}>
                              {first} – {second}
                            </option>
                          )),
                      )}
                    </select>
                  </div>
                  <div className="dshfw-section-title">{t('settings.requirements')}</div>
                  <div className="dshfw-field" style={{ marginBottom: 12 }}>
                    <label className="dshfw-field-label">{t('settings.evidenceFields')}</label>
                    <input
                      className="dshfw-input"
                      value={draft.evidenceFields}
                      onChange={(event) => update({ evidenceFields: event.target.value })}
                    />
                  </div>
                  <div className="dshfw-section-title">{t('settings.evidence')}</div>
                  <div className="dshfw-evidence-wrap">
                    <table className="dshfw-evidence">
                      <thead>
                        <tr>
                          <th>{t('settings.evidenceTitle')}</th>
                          <th>{t('settings.status')}</th>
                          <th>{t('settings.device')}</th>
                          <th>{t('settings.failure')}</th>
                          <th>{t('settings.source')}</th>
                          <th>{t('settings.recordedAt')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.evidence.map((record) => (
                          <tr key={record.sampleId}>
                            <td className="dshfw-mono">{record.sampleId}</td>
                            <td>
                              <select
                                className="dshfw-select-sm"
                                value={record.status}
                                onChange={(event) => updateEvidence(record.sampleId, { status: event.target.value as EvidenceStatus })}
                                aria-label={`${record.sampleId} ${t('settings.status')}`}
                              >
                                {(['documented', 'missing', 'not-required'] as EvidenceStatus[]).map((status) => (
                                  <option key={status} value={status}>
                                    {STATUS_LABEL[status]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            {(['device', 'failure', 'source', 'recordedAt'] as const).map((field) => (
                              <td key={field}>
                                <input
                                  className="dshfw-input"
                                  value={record[field]}
                                  aria-label={`${record.sampleId} ${field}`}
                                  onChange={(event) => updateEvidence(record.sampleId, { [field]: event.target.value })}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="dshfw-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="dshfw-btn dshfw-btn-primary"
                      disabled={state.busy !== null}
                      onClick={() =>
                        void saveConfig({
                          description: draft.description,
                          groupColors: draft.groupColors,
                          primaryPair: draft.primaryPair,
                          requirements: {
                            guard: 'strict',
                            evidenceFields: draft.evidenceFields
                              .split(',')
                              .map((field) => field.trim())
                              .filter((field) => field.length > 0),
                            minEvidenceChars: bundle.project.requirements.minEvidenceChars,
                          },
                          evidence: draft.evidence,
                        })
                      }
                    >
                      {t('action.save')}
                    </button>
                  </div>
                </>
              ) : null}

              {settings.tab === 'agents' ? (
                <>
                  <p className="dshfw-source-label">
                    {bundle.project.definitions.agents} · {bundle.project.id}
                  </p>
                  <pre className="dshfw-pre" style={{ maxHeight: 520 }}>
                    {definitions.agentsMd}
                  </pre>
                </>
              ) : null}

              {settings.tab === 'rules' ? (
                <>
                  <p className="dshfw-source-label">{bundle.project.definitions.rules}</p>
                  {definitions.rules.map((rule) => (
                    <div className={`dshfw-rule${settings.hook === rule.id ? ' is-highlight' : ''}`} key={rule.id} ref={node => { hookRefs.current[rule.id] = node; }}>
                      <div className="dshfw-rule-label">
                        {rule.label} <span className="dshfw-code">{rule.id}</span>
                      </div>
                      <div>{rule.value}</div>
                      <div className="dshfw-rule-note">{rule.note}</div>
                    </div>
                  ))}
                </>
              ) : null}

              {settings.tab === 'hooks' ? (
                <>
                  <p className="dshfw-source-label">{bundle.project.definitions.rules}</p>
                  {definitions.hooks.map((hook) => (
                    <div
                      className={`dshfw-hook${settings.hook === hook.id ? ' is-highlight' : ''}`}
                      key={hook.id}
                      ref={(node) => {
                        hookRefs.current[hook.id] = node;
                      }}
                    >
                      <div className="dshfw-hook-label">
                        {hook.label} <span className="dshfw-code">{hook.id}</span>
                      </div>
                      <div>{hook.when}</div>
                      <div className="dshfw-hook-effect">{hook.effect}</div>
                    </div>
                  ))}
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
