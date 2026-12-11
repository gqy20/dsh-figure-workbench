import * as React from 'react';
import type { Translate } from '../i18n';
import type { EvidenceRecord, EvidenceStatus } from '../../shared/types';
import { PALETTE } from '../../shared/figure';
import * as api from '../api';
import type { Inspection } from '../api';
import { dismissMessage, importProject, setImportOpen, useWorkbench } from '../store';
import { MessageBanner } from './MessageBanner';

export interface ImportDialogProps {
  t: Translate;
}

interface ImportForm {
  name: string;
  description: string;
  fileName: string;
  csvText: string;
  mapping: { sampleId: string; group: string; value: string };
  groups: string[];
  colors: Record<string, string>;
  primaryPair: [string, string] | null;
  evidenceFields: string;
  evidence: EvidenceRecord[];
  agentsMd: string;
}

function emptyEvidence(sampleId: string): EvidenceRecord {
  return { sampleId, status: 'not-required', device: '', failure: '', source: '', recordedAt: '' };
}

function baseForm(): ImportForm {
  return {
    name: '',
    description: '',
    fileName: '',
    csvText: '',
    mapping: { sampleId: '', group: '', value: '' },
    groups: [],
    colors: {},
    primaryPair: null,
    evidenceFields: 'device, failure, source, recordedAt',
    evidence: [],
    agentsMd: '',
  };
}

function mergeEvidence(previous: EvidenceRecord[], sampleIds: string[]): EvidenceRecord[] {
  const existing = new Map(previous.map((record) => [record.sampleId, record]));
  return sampleIds.map((sampleId) => existing.get(sampleId) ?? emptyEvidence(sampleId));
}

export function ImportDialog({ t }: ImportDialogProps): React.ReactElement | null {
  const state = useWorkbench();
  const open = state.importOpen;
  const [form, setForm] = React.useState<ImportForm>(baseForm);
  const [inspection, setInspection] = React.useState<Inspection | null>(null);
  const [inspecting, setInspecting] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const configRef = React.useRef<HTMLInputElement | null>(null);
  const dialogRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return undefined;
    setForm(baseForm());
    setInspection(null);
    setLocalError(null);
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setImportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const update = (change: Partial<ImportForm>): void => setForm((current) => ({ ...current, ...change }));

  const applyInspection = (result: Inspection, current: ImportForm): void => {
    if (!result.ok || result.header === undefined || result.groups === undefined || result.samples === undefined) {
      setInspection(result);
      setLocalError(result.message ?? '无法读取这份数据表');
      return;
    }
    const header = result.header;
    const configuredMapping = current.mapping.sampleId.length > 0 ? current.mapping : result.mapping!;
    const mappingValid =
      header.includes(configuredMapping.sampleId) &&
      header.includes(configuredMapping.group) &&
      header.includes(configuredMapping.value);
    const mapping = mappingValid ? configuredMapping : result.mapping!;
    const groups = current.groups.length > 0
      ? [...current.groups.filter((group) => result.groups!.includes(group)), ...result.groups!.filter((group) => !current.groups!.includes(group))]
      : result.groups;
    const colors: Record<string, string> = {};
    groups.forEach((group, index) => {
      colors[group] = current.colors[group] ?? PALETTE[index % PALETTE.length] ?? '#2f6fed';
    });
    const primaryConfigured =
      current.primaryPair !== null &&
      groups.includes(current.primaryPair[0]) &&
      groups.includes(current.primaryPair[1]);
    const primaryPair: [string, string] | null = primaryConfigured
      ? current.primaryPair
      : groups.length >= 2
        ? [groups[0], groups[1]]
        : null;
    const sampleIds = result.samples.map((sample) => sample.sampleId);
    setInspection(result);
    setLocalError(null);
    setForm({
      ...current,
      mapping,
      groups,
      colors,
      primaryPair,
      evidence: mergeEvidence(current.evidence, sampleIds),
    });
  };

  const inspect = async (csvText: string, current: ImportForm): Promise<void> => {
    setInspecting(true);
    setLocalError(null);
    try {
      const mappingValid =
        current.mapping.sampleId.length > 0 &&
        current.mapping.group.length > 0 &&
        current.mapping.value.length > 0;
      const result = await api.inspectImport(csvText, mappingValid ? current.mapping : undefined);
      applyInspection(result, current);
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : String(error));
    } finally {
      setInspecting(false);
    }
  };

  const chooseCsv = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    const text = await file.text();
    const next: ImportForm = {
      ...form,
      csvText: text,
      fileName: file.name,
      name: form.name.length > 0 ? form.name : file.name.replace(/\.csv$/i, ''),
    };
    setForm(next);
    await inspect(text, next);
  };

  const chooseConfig = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      if (typeof parsed !== 'object' || parsed === null) throw new Error('任务配置必须是 JSON 对象');
      const mapping = (parsed.mapping ?? {}) as Record<string, unknown>;
      const requirements = (parsed.requirements ?? {}) as Record<string, unknown>;
      const evidence = Array.isArray(parsed.evidence) ? (parsed.evidence as EvidenceRecord[]) : [];
      const next: ImportForm = {
        ...form,
        name: typeof parsed.name === 'string' && parsed.name.length > 0 ? parsed.name : form.name,
        description: typeof parsed.description === 'string' ? parsed.description : form.description,
        mapping: {
          sampleId: typeof mapping.sampleId === 'string' ? mapping.sampleId : form.mapping.sampleId,
          group: typeof mapping.group === 'string' ? mapping.group : form.mapping.group,
          value: typeof mapping.value === 'string' ? mapping.value : form.mapping.value,
        },
        groups: Array.isArray(parsed.groupOrder) ? parsed.groupOrder.filter((group): group is string => typeof group === 'string') : form.groups,
        colors:
          typeof parsed.groupColors === 'object' && parsed.groupColors !== null
            ? (parsed.groupColors as Record<string, string>)
            : form.colors,
        primaryPair: Array.isArray(parsed.primaryPair) && parsed.primaryPair.length === 2 ? (parsed.primaryPair as [string, string]) : form.primaryPair,
        evidenceFields: Array.isArray(requirements.evidenceFields)
          ? requirements.evidenceFields.filter((field): field is string => typeof field === 'string').join(', ')
          : form.evidenceFields,
        agentsMd: typeof parsed.agentsMd === 'string' ? parsed.agentsMd : form.agentsMd,
        evidence: evidence.length > 0 ? evidence : form.evidence,
      };
      setForm(next);
      setLocalError(null);
      if (next.csvText.length > 0) await inspect(next.csvText, next);
    } catch (error) {
      setLocalError(`任务配置读取失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const submit = (): void => {
    if (form.csvText.length === 0) {
      setLocalError('请先选择 CSV 文件');
      return;
    }
    if (inspection === null || inspection.ok !== true) {
      setLocalError('数据表还没有成功读取，先重新检查列映射');
      return;
    }
    if (form.mapping.sampleId === '' || form.mapping.group === '' || form.mapping.value === '') {
      setLocalError('列映射三项都要选择');
      return;
    }
    if (form.name.trim().length === 0) {
      setLocalError('项目名不能为空');
      return;
    }
    void importProject({
      name: form.name.trim(),
      description: form.description,
      fileName: form.fileName,
      csvText: form.csvText,
      mapping: form.mapping,
      groupOrder: form.groups,
      groupColors: form.colors,
      primaryPair: form.primaryPair,
      evidence: form.evidence,
      evidenceFields: form.evidenceFields.split(',').map((field) => field.trim()).filter((field) => field.length > 0),
      agentsMd: form.agentsMd,
    });
  };

  const header = inspection?.header ?? [];
  const sampleCount = inspection?.samples?.length ?? 0;
  const invalidCount = inspection?.invalid?.length ?? 0;

  return (
    <div className="dshfw-modal" role="presentation">
      <div className="dshfw-modal-card is-wide" role="dialog" aria-modal="true" aria-label={t('import.title')} tabIndex={-1} ref={dialogRef}>
        <div className="dshfw-modal-head">
          <div className="dshfw-modal-title">{t('import.title')}</div>
          <div className="dshfw-modal-head-spacer" />
          <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={() => setImportOpen(false)}>
            {t('action.close')}
          </button>
        </div>
        <div className="dshfw-modal-body">
          <MessageBanner message={state.message} t={t} onDismiss={dismissMessage} />
          {localError !== null ? (
            <div className="dshfw-message is-error" role="alert" style={{ margin: '0 16px 12px' }}>
              <div className="dshfw-message-body">{localError}</div>
            </div>
          ) : null}

          <div className="dshfw-import-section">
            <div className="dshfw-file-drop">
              <button type="button" className="dshfw-btn" onClick={() => fileRef.current?.click()}>
                {t('import.file')}
              </button>
              <span className="dshfw-file-name">{form.fileName.length > 0 ? form.fileName : t('import.chooseFile')}</span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(event) => void chooseCsv(event.target.files?.[0])}
              />
              <span className="dshfw-subbar-spacer" />
              <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={() => configRef.current?.click()}>
                任务 JSON（可选）
              </button>
              <input
                ref={configRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(event) => void chooseConfig(event.target.files?.[0])}
              />
            </div>
            <div className="dshfw-import-meta">
              {inspecting ? <span className="dshfw-chip">读取数据表…</span> : null}
              {inspection?.ok === true ? (
                <>
                  <span className="dshfw-chip is-ok">{t('import.samples', { count: sampleCount })}</span>
                  <span className={`dshfw-chip${invalidCount > 0 ? ' is-warn' : ''}`}>{t('import.invalid', { count: invalidCount })}</span>
                </>
              ) : null}
            </div>
          </div>

          <div className="dshfw-import-section">
            <div className="dshfw-import-grid">
              <div className="dshfw-field">
                <label className="dshfw-field-label">{t('import.name')}</label>
                <input className="dshfw-input" value={form.name} onChange={(event) => update({ name: event.target.value })} />
              </div>
              <div className="dshfw-field">
                <label className="dshfw-field-label">{t('import.description')}</label>
                <input className="dshfw-input" value={form.description} onChange={(event) => update({ description: event.target.value })} />
              </div>
              <div className="dshfw-field">
                <label className="dshfw-field-label">{t('settings.requirements')}</label>
                <input
                  className="dshfw-input"
                  value={form.evidenceFields}
                  onChange={(event) => update({ evidenceFields: event.target.value })}
                  aria-label={t('import.evidenceFields')}
                />
              </div>
            </div>
          </div>

          <div className="dshfw-import-section">
            <div className="dshfw-import-title">{t('import.mapping')}</div>
            <div className="dshfw-import-grid">
              {([
                ['sampleId', 'import.sampleId'],
                ['group', 'import.group'],
                ['value', 'import.value'],
              ] as const).map(([role, labelKey]) => (
                <div className="dshfw-field" key={role}>
                  <label className="dshfw-field-label">{t(labelKey)}</label>
                  <select
                    className="dshfw-select-sm"
                    value={form.mapping[role]}
                    onChange={(event) => update({ mapping: { ...form.mapping, [role]: event.target.value } })}
                  >
                    <option value="">—</option>
                    {header.map((column) => (
                      <option key={column} value={column}>
                        {column}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="dshfw-row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="dshfw-btn dshfw-btn-sm"
                disabled={inspecting || form.csvText.length === 0}
                onClick={() => void inspect(form.csvText, form)}
              >
                {t('action.reload')}
              </button>
              {inspection?.ok === true ? (
                <span className="dshfw-hint">
                  {form.groups.length} 组 · {sampleCount} 样本
                </span>
              ) : null}
            </div>
          </div>

          {form.groups.length > 0 ? (
            <div className="dshfw-import-section">
              <div className="dshfw-import-title">{t('import.groups')}</div>
              <div className="dshfw-import-grid">
                {form.groups.map((group) => (
                  <div className="dshfw-field" key={group}>
                    <label className="dshfw-field-label">{group}</label>
                    <input
                      type="color"
                      className="dshfw-color"
                      value={form.colors[group] ?? '#2f6fed'}
                      onChange={(event) => update({ colors: { ...form.colors, [group]: event.target.value } })}
                    />
                  </div>
                ))}
              </div>
              <div className="dshfw-field" style={{ marginTop: 10 }}>
                <label className="dshfw-field-label">{t('import.primary')}</label>
                <select
                  className="dshfw-select-sm"
                  value={form.primaryPair === null ? '' : `${form.primaryPair[0]}|${form.primaryPair[1]}`}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === '') update({ primaryPair: null });
                    else update({ primaryPair: value.split('|') as [string, string] });
                  }}
                >
                  <option value="">{t('import.none')}</option>
                  {form.groups.flatMap((first) =>
                    form.groups
                      .filter((second) => second !== first)
                      .map((second) => (
                        <option key={`${first}|${second}`} value={`${first}|${second}`}>
                          {first} – {second}
                        </option>
                      )),
                  )}
                </select>
              </div>
            </div>
          ) : null}

          {form.evidence.length > 0 ? (
            <div className="dshfw-import-section">
              <div className="dshfw-import-title">{t('import.evidence')}</div>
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
                    {form.evidence.map((record, index) => (
                      <tr key={record.sampleId}>
                        <td className="dshfw-mono">{record.sampleId}</td>
                        <td>
                          <select
                            className="dshfw-select-sm"
                            value={record.status}
                            aria-label={`${record.sampleId} status`}
                            onChange={(event) => {
                              const evidence = [...form.evidence];
                              evidence[index] = { ...record, status: event.target.value as EvidenceStatus };
                              update({ evidence });
                            }}
                          >
                            <option value="documented">已记录</option>
                            <option value="missing">缺失</option>
                            <option value="not-required">不需要</option>
                          </select>
                        </td>
                        {(['device', 'failure', 'source', 'recordedAt'] as const).map((field) => (
                          <td key={field}>
                            <input
                              className="dshfw-input"
                              value={record[field]}
                              aria-label={`${record.sampleId} ${field}`}
                              onChange={(event) => {
                                const evidence = [...form.evidence];
                                evidence[index] = { ...record, [field]: event.target.value };
                                update({ evidence });
                              }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="dshfw-import-section">
            <div className="dshfw-import-title">{t('import.agents')}</div>
            <textarea
              className="dshfw-textarea"
              style={{ minHeight: 88 }}
              placeholder="留空则使用插件默认项目约定"
              value={form.agentsMd}
              onChange={(event) => update({ agentsMd: event.target.value })}
              aria-label={t('import.agents')}
            />
          </div>
        </div>
        <div className="dshfw-modal-foot">
          <span className="dshfw-hint">原表只读，复制后计算 SHA-256。</span>
          <span className="dshfw-modal-foot-spacer" />
          <button type="button" className="dshfw-btn" onClick={() => setImportOpen(false)}>
            {t('action.close')}
          </button>
          <button
            type="button"
            className="dshfw-btn dshfw-btn-primary"
            disabled={state.busy === 'import' || inspecting || inspection?.ok !== true}
            onClick={submit}
          >
            {t('import.create')}
          </button>
        </div>
      </div>
    </div>
  );
}
