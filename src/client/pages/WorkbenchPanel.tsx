import * as React from 'react';
import type { Translate } from '../i18n';
import {
  bootstrap,
  exportCurrent,
  resetDraft,
  saveVersion,
  closeCompare,
  dismissMessage,
  clearSelection,
  currentVersion,
  isDirty,
  openSettings,
  selectGroup,
  selectProject,
  selectSample,
  setImportOpen,
  setLabelOffset,
  setTab,
  sharedCompareDomain,
  useWorkbench,
} from '../store';
import { ResearchPanel } from './ResearchPanel';
import { STYLES } from '../styles';
import { FigureCanvas } from '../components/FigureCanvas';
import { InstructionPanel } from '../components/InstructionPanel';
import { VersionsPanel } from '../components/VersionsPanel';
import { ProcessPanel } from '../components/ProcessPanel';
import { SettingsDialog } from '../components/SettingsDialog';
import { ImportDialog } from '../components/ImportDialog';
import { ScriptPreviewDialog } from '../components/ScriptPreviewDialog';
import { PanelIcon } from '../components/PanelIcon';
import { MessageBanner } from '../components/MessageBanner';
import { ReceiptStrip } from '../components/ReceiptStrip';
import { ReceiptDialog } from '../components/ReceiptDialog';
import { ExportDialog } from '../components/ExportDialog';
import { ScriptDialog } from '../components/ScriptDialog';
import { deriveVersionReceipt } from '../../shared/receipt';

export interface WorkbenchPanelProps {
  readonly t: Translate;
}

export function WorkbenchPanel({ t }: WorkbenchPanelProps): React.ReactElement {
  const [classic,setClassic]=React.useState(()=>localStorage.getItem('dshfw-mode')==='classic');
  const change=(mode:boolean)=>{localStorage.setItem('dshfw-mode',mode?'classic':'research');setClassic(mode);};
  return classic?<ClassicPanel t={t} research={()=>change(false)}/>:<ResearchPanel classic={()=>change(true)}/>;
}

function ClassicPanel({t,research}: WorkbenchPanelProps & {research:()=>void}){
  const state = useWorkbench();
  const [receiptOpen, setReceiptOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [scriptVersionId, setScriptVersionId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (state.phase === 'booting') void bootstrap();
  }, [state.phase]);

  const bundle = state.bundle;
  const version = currentVersion();
  const receipt = bundle?.current?.receipt ?? null;
  const processView = state.tab === 'process';
  const draft = state.draft;
  const figure = processView ? version?.figure ?? null : draft;
  const closeScript = React.useCallback(() => setScriptVersionId(null), []);
  const dirty = isDirty();
  const receiptSummary = React.useMemo(
    () =>
      bundle === null || bundle.current === null
        ? null
        : deriveVersionReceipt(bundle.project, bundle.current.version, bundle.versions, bundle.receiptRuns),
    [bundle],
  );
  const scriptVersion =
    scriptVersionId === null || bundle === null
      ? null
      : bundle.versions.find((entry) => entry.id === scriptVersionId) ?? null;
  const savedView = version?.archive?.view ?? bundle?.project;
  const figureProps = React.useMemo(() => {
    if (!savedView || figure === null || receipt === null) return null;
    return {
      samples: receipt.samples,
      exclude: figure.exclude,
      groupOrder: savedView.groupOrder,
      groupColors: savedView.groupColors,
      figure,
      groupStats: receipt.groupStats,
      primary: receipt.primary,
    };
  }, [savedView, figure, receipt]);

  return (
    <div className="dshfw-root">
      <style>{STYLES}</style>
      <header className="dshfw-header">
        <div className="dshfw-brand">
          <span className="dshfw-brand-icon">
            <PanelIcon size={18} />
          </span>
          <div className="dshfw-brand-text">
            <div className="dshfw-title">{t('app.title')}</div>
          </div>
        </div>
        <select
          className="dshfw-select"
          aria-label={t('project.label')}
          disabled={state.busy !== null}
          value={state.projectId}
          onChange={(event) => void selectProject(event.target.value)}
        >
          {state.projects.length === 0 ? <option value="">{t('empty.none')}</option> : null}
          {state.projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <button type="button" className="dshfw-btn dshfw-btn-sm" disabled={state.busy !== null} onClick={() => setImportOpen(true)}>
          {t('project.import')}
        </button>
        <button type="button" className="dshfw-btn dshfw-btn-sm" disabled={state.busy!==null} onClick={research}>通用分析</button>
        <span className="dshfw-header-spacer" />
        {dirty ? <>
          <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet" disabled={state.busy !== null} onClick={resetDraft}>{t('action.reset')}</button>
          <button type="button" className="dshfw-btn dshfw-btn-sm dshfw-btn-primary" disabled={state.busy !== null} onClick={() => void saveVersion()}>{t('action.save')}</button>
        </> : null}
        {version !== null ? <button type="button" className="dshfw-btn dshfw-btn-sm" disabled={state.busy !== null} title={dirty ? t('export.saveFirst') : t('action.export')} onClick={() => void exportCurrent()}>{dirty ? t('export.savedVersion', { id:version.id }) : t('action.export')}</button> : null}
        <button type="button" className="dshfw-icon-action" aria-label={t('project.settings')} title={t('project.settings')} onClick={() => openSettings('project')}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M4 7h6m4 0h6M4 17h9m4 0h3"/><circle cx="12" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>
        </button>
      </header>

      <div data-process={processView} className={`dshfw-body${state.compare !== null ? ' is-compare' : ' is-docked'}`}>
        <main className="dshfw-main">
          {state.phase === 'booting' ? <div className="dshfw-empty">{t('empty.loading')}</div> : null}
          {state.phase === 'error' ? (
            <div className="dshfw-empty">
              <div className="dshfw-empty-title">{t('empty.error')}</div>
              <div>{state.bootError}</div>
              <button type="button" className="dshfw-btn" onClick={() => void bootstrap()}>
                {t('error.retry')}
              </button>
            </div>
          ) : null}
          {state.phase === 'ready' && bundle === null ? (
            <div className="dshfw-empty">
              <div className="dshfw-empty-title">{t('empty.none')}</div>
              <button type="button" className="dshfw-btn dshfw-btn-primary" onClick={() => setImportOpen(true)}>
                {t('project.import')}
              </button>
            </div>
          ) : null}

          {bundle !== null && state.compare !== null ? (
            <>
              <div className="dshfw-compare-bar">
                <span className="dshfw-compare-title">{t('compare.title')}</span>
                <span className="dshfw-subbar-spacer" />
                <button type="button" className="dshfw-btn dshfw-btn-sm" onClick={closeCompare}>
                  {t('compare.close')}
                </button>
              </div>
              <div className="dshfw-compare">
                {([
                  ['left', state.compare.left],
                  ['right', state.compare.right],
                ] as const).map(([side, pair]) => (
                  <div className="dshfw-figure-card" key={side}>
                    <div className="dshfw-figure-head">
                      <span className="dshfw-figure-title">
                        {side === 'left'
                          ? t('compare.original', { id: pair.version.id })
                          : t('compare.branch', { id: pair.version.id, ids: pair.version.exclude.join('、') })}
                      </span>
                      <span className="dshfw-figure-head-spacer" />
                      <button
                        type="button"
                        className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet"
                        onClick={() => setScriptVersionId(pair.version.id)}
                      >
                        {t('script.button')}
                      </button>
                    </div>
                    <div className="dshfw-plot-slot"><FigureCanvas
                      samples={pair.receipt.samples}
                      exclude={pair.version.exclude}
                      groupOrder={pair.version.archive?.view.groupOrder ?? bundle.project.groupOrder}
                      groupColors={pair.version.archive?.view.groupColors ?? bundle.project.groupColors}
                      figure={pair.version.figure}
                      groupStats={pair.receipt.groupStats}
                      primary={pair.receipt.primary}
                      selected={state.selected}
                      yDomain={state.compare === null ? undefined : sharedCompareDomain(state.compare)}
                      width={processView ? 530 : 720}
                      height={processView ? 390 : 460}
                      caption={pair.version.archive?.view.name ?? bundle.project.name}
                    /></div>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {bundle !== null && state.compare === null && figureProps !== null ? (
            <div className="dshfw-figure-card">
              <div className="dshfw-figure-head">
                <span className="dshfw-figure-title">
                  <small>{version?.id}</small>{version?.title}
                </span>
                {dirty && !processView ? <span className="dshfw-figure-note">{t('status.preview')}</span> : null}
                <span className="dshfw-figure-head-spacer" />
                {version !== null ? (
                  <button
                    type="button"
                    className="dshfw-btn dshfw-btn-sm dshfw-btn-quiet"
                    onClick={() => setScriptVersionId(version.id)}
                  >
                    {t('script.button')}
                  </button>
                ) : null}
              </div>
              <div className="dshfw-plot-slot"><FigureCanvas
                {...figureProps}
                width={720}
                height={510}
                selected={state.selected}
                caption={savedView?.name}
                {...(!processView ? {
                  onClearSelection: clearSelection,
                  onSelectSample: selectSample,
                  onSelectGroup: selectGroup,
                  onLabelDrag: setLabelOffset,
                  onLabelNudge: (sampleId: string, dx: number, dy: number) => {
                  const offset = draft?.labels[sampleId] ?? { dx: 12, dy: -16 };
                  setLabelOffset(sampleId, offset.dx + dx, offset.dy + dy);
                  },
                } : {})}
              /></div>
            </div>
          ) : null}

          {!processView && <ReceiptStrip
            t={t}
            summary={receiptSummary}
            onReceipt={() => setReceiptOpen(true)}
            onRules={() => openSettings('rules')}
            onFiles={() => setExportOpen(true)}
          />}
        </main>

        <aside className="dshfw-rail is-bottom" data-tab={state.tab}>
          <div className="dshfw-tabs" role="tablist" aria-label={t('app.title')}>
            {([
              ['instructions', 'tab.instructions'],
              ['versions', 'tab.versions'],
              ['process', 'tab.process'],
            ] as const).map(([id, key]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={state.tab === id}
                className={`dshfw-tab${state.tab === id ? ' is-active' : ''}`}
                onClick={() => setTab(id)}
              >
                {t(key)}
              </button>
            ))}
          </div>
          {!state.importOpen && !state.settings.open && <MessageBanner message={state.message} t={t} onDismiss={dismissMessage} />}
          <InstructionPanel key={state.projectId} t={t} />
          {state.tab === 'versions' ? <VersionsPanel t={t} draftDirty={dirty} /> : null}
          {state.tab === 'process' ? <ProcessPanel key={bundle?.project.id + String(version?.id)} t={t} summary={receiptSummary} onReceipt={() => setReceiptOpen(true)} onFiles={() => setExportOpen(true)} /> : null}
        </aside>
      </div>

      <SettingsDialog t={t} />
      <ImportDialog t={t} />
      <ScriptPreviewDialog t={t} />
      <ReceiptDialog
        t={t}
        open={receiptOpen}
        receipt={bundle?.current?.receipt ?? null}
        version={version}
        project={bundle?.project ?? null}
        onClose={() => setReceiptOpen(false)}
      />
      <ExportDialog
        t={t}
        open={exportOpen}
        pass={receiptSummary?.pass ?? null}
        version={version}
        project={bundle?.project ?? null}
        onClose={() => setExportOpen(false)}
      />
      <ScriptDialog
        t={t}
        open={scriptVersionId !== null}
        version={scriptVersion}
        project={bundle?.project ?? null}
        draft={scriptVersion !== null && version !== null && scriptVersion.id === version.id ? draft : null}
        draftDirty={dirty}
        onClose={closeScript}
      />
    </div>
  );
}
