import * as React from 'react';
import type { Translate } from '../i18n';
import { getRuns } from '../api';
import { formatP } from '../../shared/figure';
import type { VersionReceiptSummary } from '../../shared/receipt';
import type { RunEntry } from '../../shared/types';
import { openSettings, useWorkbench } from '../store';

export interface ProcessPanelProps {
  t: Translate;
  summary: VersionReceiptSummary | null;
  onReceipt: () => void;
  onFiles: () => void;
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function summarise(entry: RunEntry): string {
  const details = entry.details;
  if (entry.action === 'sample.excluded' && typeof details.sampleId === 'string') {
    return `排除 ${details.sampleId} · 纳入 ${String(details.branchSamples ?? '')} · 原版 ${String(details.originalSamples ?? '')}`;
  }
  if (entry.action === 'figure.recomputed') {
    return details.primary === null || details.primary === undefined
      ? '已运行 Welch 统计'
      : `重算 ${String(details.primary ?? '')} · p ${String(details.p ?? '—')} · ${String(details.receiptId ?? '')}`;
  }
  if (entry.action === 'export.guarded') {
    return details.ok === true ?  '检查通过' : (Array.isArray(details.missing) ? details.missing.map(item => item.message).filter(Boolean).join('；') || '退回' : '退回');
  }
  if (entry.action === 'export.files-written') {
    return `${String(details.folder ?? '')} · ${Array.isArray(details.files) ? details.files.length : 0} 个文件`;
  }
  if (entry.action === 'script.previewed') {
    return details.ok === true ? `脚本预览 · ${String(details.model ?? '')}` : `未完成 · ${String(details.code ?? '')}`;
  }
  if (entry.action === 'dataset.imported') {
    return `${String(details.dataset ?? '')} · ${String(details.sha256 ?? '').slice(0, 10)}…`;
  }
  if (entry.action === 'version.saved') {
    return `${String(details.kind ?? '')} · ${String(details.samples ?? '')} 个样本`;
  }
  if (entry.action === 'project.configured') {
    return `更新 ${Array.isArray(details.fields) ? details.fields.join('、') : ''}`;
  }
  return '';
}

function HookLink({ id }: { id: string }): React.ReactElement {
  return <button type="button" className="dshfw-hook-link" title={`查看 Hook 定义 · ${id}`}
    onClick={() => openSettings('hooks', id)}>{id}</button>;
}

export function ProcessPanel({ t, summary, onReceipt, onFiles }: ProcessPanelProps): React.ReactElement {
  const { bundle } = useWorkbench();
  const [view, setView] = React.useState<'change' | 'history' | 'checks'>('change');
  const [history, setHistory] = React.useState<RunEntry[] | null>(null);
  const [error, setError] = React.useState('');
  const projectId = bundle?.project.id;
  React.useEffect(() => {
    if (view !== 'history' || !projectId) return;
    let active = true;
    setError('');
    getRuns(projectId).then(result => { if (active) setHistory(result.runs); })
      .catch(reason => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, [projectId, view, bundle?.runs]);
  const runs = history ?? bundle?.runs ?? [];
  const current = bundle?.current;
  const version = current?.version;
  const changes = bundle?.changeRuns ?? [];
  const exclusion = changes.find(run => run.action === 'sample.excluded');
  const recompute = changes.find(run => run.action === 'figure.recomputed');
  const saved = changes.find(run => run.action === 'version.saved');
  const primary = current?.receipt.primary;
  const parent = bundle?.parentPrimary;
  const verdict = summary?.rejection ?? summary?.pass;
  const checks = verdict?.checks ?? [];
  const rejected = summary?.rejection;
  const ruleIds = [...new Set(rejected?.missing.map(item => item.ruleId) ?? [])];
  const excludedGroup = exclusion && current?.receipt.samples.find(row => row.sampleId === exclusion.details.sampleId)?.group;
  const changeTitle = exclusion ? `排除 ${excludedGroup ? excludedGroup + ' 组 ' : ''}${exclusion.details.sampleId}` : '重算';
  return (
    <div className="dshfw-process">
      <nav className="dshfw-scope" aria-label="记录范围">
        <button type="button" aria-pressed={view !== 'history'} onClick={() => setView('change')}>本次改图</button>
        <button type="button" aria-pressed={view === 'history'} onClick={() => setView('history')}>全部记录</button>
        {version && <span className="dshfw-context-version">{version.parentId && version.parentId + ' → '}{version.id}</span>}
      </nav>
      <div className="dshfw-process-scroll" key={view}>
      {view === 'change' && <div className="dshfw-steps">
        {(exclusion || recompute) && <section className="dshfw-step">
          <strong>{changeTitle}{exclusion && recompute ? '并重算' : ''}</strong>
          <div>{exclusion && <span>纳入 {String(exclusion.details.originalSamples)} → {String(exclusion.details.branchSamples)} 个样本</span>}
            {recompute && primary && <div>{primary.key}　p = {parent?.key === primary.key && formatP(parent.p) + ' → '}{formatP(primary.p)}</div>}
          </div>
          <div className="dshfw-step-links">{exclusion && <HookLink id={exclusion.hookId} />}{recompute && <HookLink id={recompute.hookId} />}</div>
        </section>}
        {saved && version && <section className="dshfw-step">
          <strong>保存版本 {version.id}</strong>
          <div>{version.parentId ? `保留父版本 ${version.parentId}` : version.title} · <button className="dshfw-text-action" onClick={onReceipt}>统计回执</button></div>
          <div><HookLink id={saved.hookId} /></div>
        </section>}
        {(verdict || summary?.guardPassedWithoutFiles) && <section className="dshfw-step" data-rejected={!!rejected}>
          <strong>{rejected ? '导出退回' : summary?.pass ? '导出通过' : '导出检查通过'}</strong>
          <div>{rejected ? rejected.missing.map(item => item.message).join('；') : summary?.pass ? <button className="dshfw-text-action" onClick={onFiles}>查看导出文件</button> : '尚未记录导出文件'}
            {checks.length > 0 && <div><button className="dshfw-text-action" onClick={() => setView('checks')}>{checks.filter(item => item.ok).length}/{checks.length} 项检查通过</button></div>}
          </div>
          <div className="dshfw-step-links"><HookLink id="export.guarded" />{ruleIds.map(id => <button key={id} className="dshfw-text-action" onClick={() => openSettings('rules', id)}>
            {bundle?.definitions.rules.find(rule => rule.id === id)?.label ?? id}
          </button>)}</div>
        </section>}
        {!changes.length && !verdict && !summary?.guardPassedWithoutFiles && <p className="dshfw-hint">此版本尚无可关联的检查记录。</p>}
      </div>}
      {view === 'checks' && <section className="dshfw-checks">
        <button className="dshfw-text-action" onClick={() => setView('change')}>返回本次改图</button>
        {checks.map(check => <div key={check.id} className="dshfw-check" data-ok={check.ok}><strong>{check.ok ? '通过' : '退回'}</strong> {check.message}</div>)}
      </section>}
      {view === 'history' && <section>
        {error && <p role="alert">{error}</p>}
        {runs.length === 0 ? <p className="dshfw-hint">{t('process.empty')}</p> : null}
        {runs.map((entry) => (
          <div key={entry.id} className="dshfw-log" data-action={entry.action} data-rejected={entry.action === 'export.guarded' && entry.details.ok === false}>
            <div className="dshfw-log-head">
              <span className="dshfw-log-label">{entry.label}</span>
              {entry.versionId !== null ? <span className="dshfw-pill">{entry.versionId}</span> : null}
              <span className="dshfw-log-time">{timeLabel(entry.at)}</span>
            </div>
            <div className="dshfw-log-sub">
              {summarise(entry)}
            </div>
            <div className="dshfw-log-locate">
              <span className="dshfw-code">
                {entry.definition.hookId}<br />{entry.definition.rules}
              </span>
              <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" onClick={() => openSettings('hooks', entry.hookId)}>
                {t('process.viewDefinition')}
              </button>
            </div>
          </div>
        ))}
      </section>}
      </div>
    </div>
  );
}
