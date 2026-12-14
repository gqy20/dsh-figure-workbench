import type { Translate } from '../i18n';
import type { EvidenceRecord } from '../../shared/types';
import { ReceiptPanel } from '../components/ReceiptPanel';
import { WelchAction, EvidenceFields } from '../components/Statistics';
import { FigureLink, type SessionProps } from '../FigureLink';
import * as React from 'react';
import { ControlIcon } from '../components/ControlIcon';
import { useResearchActivity } from '../useResearchActivity';
import { request } from '../api';
import { STYLES } from '../styles';
import { RESEARCH_STYLES } from '../researchStyles';
import { VersionComparison } from '../components/VersionComparison';
import { InteractivePlot } from '../components/InteractivePlot';
import { Properties, SelectedList } from '../components/Properties';
import type { Caption } from '../../shared/research';
import { AnalysisRecord, SavedEnvironment } from '../components/AnalysisRecord';
import { DataRecords, SourceInspector, SourceName, UnmatchedRecords } from '../components/SourceInspector';
import { ActivityBar, ProcessLog, RulesPanel } from '../components/Governance';
import { initialPlan, defaultPolicy, type View, type Plan } from '../../shared/research';

const tabs = ['图形', '数据', '统计回执', '版本', '分析记录', '过程', '规则'] as const;
type DataTab = '清洗结果' | '原始记录' | '转换结果' | '未纳入' | '文件信息';
type Tab = (typeof tabs)[number];
const call = (method: string, body: unknown) => request<View>('/research/' + method, 'POST', body);
function asFile(file: File) {
  return new Promise<{ name: string; data: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] });
    reader.onerror = () => reject(Error('无法读取 ' + file.name));
    reader.readAsDataURL(file);
  });
}
export function ResearchPanel({ sessionId, watchRunning, t }: SessionProps & { t: Translate }) {
  const storageKey = 'dshfw-project/' + sessionId;
  const [evidence, setEvidence] = React.useState<EvidenceRecord[]>([]);
  const [view, setView] = React.useState<View>({ projects: [], log: [] });
  const [others, setOthers] = React.useState<View[]>([]);
  const [tab, setTab] = React.useState<Tab>('图形');
  const [ids, setIds] = React.useState<string[]>([]);
  const [dataTab, setDataTab] = React.useState<DataTab>('原始记录');
  const [locateRequest, requestLocation] = React.useReducer((n: number) => n + 1, 0);
  function openData(section: DataTab) {
    // A second locate action must jump back even if the user paged away in the same table.
    if (section === '原始记录') requestLocation();
    setDataTab(section);
    setTab('数据');
  }
  const [record, focusRow] = React.useState<number>();
  const [trialReason, setTrialReason] = React.useState<string>();
  const [brush, setBrush] = React.useState(false);
  const [field, setField] = React.useState<Caption | 'series'>();
  const [series, setSeries] = React.useState<string>();
  const [missing, setMissing] = React.useState<number[]>([]);
  const [plan, setPlan] = React.useState<Plan>();
  const [policy, setPolicy] = React.useState(defaultPolicy);

  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState('');
  const [error, setError] = React.useState('');
  const [requestScope] = React.useState(() => ({ current: new AbortController() }));
  const requestSignal = requestScope.current.signal;
  React.useLayoutEffect(() => () => requestScope.current.abort(), [requestScope]);
  const [sidebar, setSidebar] = React.useState<'source' | 'properties'>('source');
  const inspector = React.useRef<HTMLDivElement>(null);
  const projectPicker = React.useRef<HTMLSelectElement>(null);
  const versionTab = React.useRef<HTMLButtonElement>(null);
  const trialTrigger = React.useRef<HTMLButtonElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const p = view.project,
    v = view.version,
    out = view.output;
  const reuseInput = React.useRef<HTMLInputElement>(null);
  const chart = !!v && v.plan.kind !== 'table';
  const sampleField = v?.evidenceMapping?.sampleId ?? p?.policy.study?.task.mapping.sampleId ?? 'sample_id';
  const dataTabs: DataTab[] = ['原始记录'];
  if (v?.plan.clean) dataTabs.push('清洗结果');
  if (chart) dataTabs.push('转换结果');
  if (out?.dropped?.length) dataTabs.push('未纳入');
  dataTabs.push('文件信息');
  const projectNames = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const project of view.projects) {
    if (projectNames.has(project.name)) duplicateNames.add(project.name);
    projectNames.add(project.name);
  }
  const selected = React.useMemo(() => new Set(ids), [ids]);
  const points = React.useMemo(() => out?.points?.filter((o) => selected.has(o.id)) ?? [], [out, selected]);
  const chosen = points.length === 1 ? points[0] : undefined;
  const marked = React.useMemo(() => new Set(points.flatMap((o) => o.records)), [points]);
  const sampleId =
    chosen?.records.length === 1 ? out?.rows[chosen.records[0] - 1]?.raw[sampleField] : undefined;
  const draftId = (p?.id ?? '') + '/' + (v?.id ?? '') + '/';
  const switching = ['switch', 'import', 'reuse'].includes(busy);
  const running = useResearchActivity(
    switching ? undefined : p?.id,
    watchRunning,
    !!busy,
    requestSignal,
    setView,
    setError,
  );
  const draftKey = draftId + ids.join(',');
  const select = (next: string[], add = false, source?: number) => {
    const merged = new Set(add ? ids : []);
    const remove = add && next.every((id) => merged.has(id));
    for (const id of next)
      if (remove) merged.delete(id);
      else merged.add(id);
    setIds([...merged].sort());
    focusRow(source);
    setSidebar('source');
    setMissing([]);
    setTrialReason(undefined);
    setField(undefined);
    setSeries(undefined);
  };
  const selectPoint = (id: string) => select([id]);
  const changeField = (which: Caption | 'series', name?: string) => {
    setField(which);
    setSeries(name);
    setTab('图形');
    setSidebar('properties');
  };
  const jump = (row: number) => {
    const obj = out?.points?.find((o) => o.records.includes(row));
    if (obj) {
      select([obj.id], false, row);
      setTab('图形');
    }
  };
  React.useEffect(() => {
    setBrush(false);
    if (tab !== '图形') setTrialReason(undefined);
    setMissing([]);
  }, [tab]);
  const comparing = others.length > 0;
  const [pending, setPending] = React.useState(false);
  const [editing, setDirty] = React.useState(false);
  const dirty = editing || pending;
  const [rulesDirty, setRulesDirty] = React.useState(false);
  const ctx = { id: p?.id, version: v?.id };
  const showSource = sidebar === 'source';
  const compareOpen = tab === '版本' && comparing;
  const showInspector = chart && (tab === '图形' || compareOpen);
  const chooseObject = (next: string[], add = false) => {
    select(next, add);
    if (!compareOpen) setTab('图形');
  };
  React.useLayoutEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0;
  }, [draftKey, sidebar, tab, compareOpen, trialReason !== undefined]);
  const reviewing = !!reason || !!(evidence !== view.evidence && evidence.length);
  const canLeave = () =>
    !(dirty || rulesDirty || reviewing) || window.confirm('放弃待确认的方案或未保存的修改？');
  function startRequest(action: string) {
    requestScope.current.abort();
    requestScope.current = new AbortController();
    setBusy(action);
    setError('');
    return requestScope.current.signal;
  }
  async function addComparison(version: string) {
    if (
      busy ||
      !p ||
      !v ||
      others.length >= 3 ||
      v.id === version ||
      others.some((o) => o.version?.id === version)
    )
      return;
    const signal = startRequest('compare');
    try {
      const data = await call('view', { id: p.id, version });
      if (signal.aborted) return;
      if (data.project?.id !== p.id || !data.output || data.version?.id !== version)
        throw Error('未能读取该版本');
      setSidebar('source');
      setOthers((old) => [...old, data]);
      setMissing([]);
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      if (!signal.aborted) setBusy('');
    }
  }
  const compare = tab === '版本' ? others.map((o) => o.version!.id) : [];
  const label =
    [
      v?.id,
      v && !chart ? '清洗表' : '',
      ...compare,
      chosen ? sampleId || chosen.id : points.length ? points.length + ' 个对象' : '',
      pending ? '待确认方案' : '',
    ]
      .filter(Boolean)
      .join(' · ') ||
    p?.name ||
    '';
  function applyView(data: View, action: string, next?: Tab) {
    const projectChanged = data.project?.id !== p?.id;
    const proposalChanged = data.project?.proposal?.id !== p?.proposal?.id;
    setView(data);
    setEvidence(data.evidence ?? []);

    if (['view', 'decideRule', 'revertRule', 'reuse', 'import', 'run', 'agent', 'trial'].includes(action)) {
      setPlan(data.projectDraft ?? data.version?.plan);
      if (projectChanged || action !== 'agent' || data.version?.id !== v?.id) {
        // Match by source records, never by the ordinal p1/p2 of a different version.
        const retained =
          !projectChanged && ['agent', 'view'].includes(action) && marked.size
            ? data.output?.points.filter((point) => point.records.every((row) => marked.has(row))) ?? []
            : [];
        const covered = new Set(retained.flatMap((point) => point.records));
        select(retained.map((point) => point.id));
        setMissing([...marked].filter((row) => !covered.has(row)).sort((a, b) => a - b));
        setDataTab(data.version?.plan.kind === 'table' ? '清洗结果' : '原始记录');
        setBrush(false);
        setOthers(projectChanged ? [] : data.trialBase ? [data.trialBase] : action === 'trial' ? [view] : []);
      }
      if (projectChanged) setDragging(false);
      setReason('');
      setDirty(false);
      setPending(!!data.projectDraft);
      if (data.project) localStorage.setItem(storageKey, data.project.id);
      else localStorage.removeItem(storageKey);
    }
    if (action === 'review') setReason('');
    if (['rules', 'view', 'decideRule', 'revertRule', 'reuse', 'import', 'agent'].includes(action)) {
      setPolicy(data.project?.policy ?? defaultPolicy);
      setRulesDirty(false);
    }
    if (data.project?.proposal && (proposalChanged || action === 'revertRule')) setTab('规则');
    else if (action === 'agent' && tab === '过程' && !data.projectDraft) setTab('过程');
    else if (data.trialBase) setTab('版本');
    else if (action === 'decideRule' && data.version?.id !== v?.id) setTab('过程');
    else if (action === 'agent' && data.version?.id === v?.id && !data.projectDraft && !data.path) return;
    else if (
      data.output?.receipt &&
      !(marked.size && data.version?.validation.sameStatistics) &&
      action === 'agent' &&
      !data.projectDraft
    )
      setTab('统计回执');
    else if (data.projectDraft) setTab('分析记录');
    else if (next)
      setTab(next === '图形' && (!data.version || data.version.plan.kind === 'table') ? '数据' : next);
  }
  async function run(
    action: string,
    extra: Record<string, unknown> | (() => Promise<Record<string, unknown>>) = {},
    next?: Tab,
  ) {
    const switchProject = action === 'switch';
    if (busy && !switchProject) return;
    if (reviewing && ['run', 'trial', 'rules'].includes(action) && !canLeave()) return;
    const signal = startRequest(action);
    const method = switchProject ? 'view' : action;
    try {
      const params = typeof extra === 'function' ? await extra() : extra;
      if (signal.aborted) return;
      const editToken = ['view', 'import'].includes(method) ? undefined : view.editToken;
      const data = await call(method, { ...ctx, ...params, editToken });
      if (signal.aborted) return;
      if (switchProject && (data.project?.id ?? '') !== params.id) throw Error('未能打开该项目');
      applyView(data, method, next);
    } catch (e) {
      if (signal.aborted) return;
      if (action === 'export' && v?.dropped) openData('未纳入');
      setError(String((e as Error).message));
      if (switchProject) projectPicker.current?.focus();
    } finally {
      if (!signal.aborted) setBusy('');
    }
  }
  React.useEffect(() => {
    const signal = startRequest('restore');
    const id = localStorage.getItem(storageKey) ?? '';
    void call('view', { id })
      .catch(() => signal.aborted ? undefined : call('view', {}))
      .then((data) => {
        if (!signal.aborted && data) applyView(data, 'view', '图形');
      })
      .catch((e) => {
        if (!signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!signal.aborted) setBusy('');
      });
  }, [storageKey]);
  async function upload(files: FileList | null, reuse = false) {
    if (!files?.length || busy || !canLeave()) return;
    const list = Array.from(files);
    if (list.reduce((n, f) => n + f.size, 0) > 14 * 1024 ** 2) {
      setError('文件合计请控制在 14 MiB 内');
      return;
    }
    await run(
      reuse ? 'reuse' : 'import',
      async () => ({ files: await Promise.all(list.map(asFile)) }),
      reuse ? '图形' : '数据',
    );
  }
  function edit(patch: Partial<Plan>) {
    if (plan) {
      setPlan({ ...plan, ...patch });
      setDirty(true);
    }
  }
  const importButton = (
    <button
      title="点击或拖入文件 · CSV、TSV、XLSX、JSON、JSONL"
      aria-label="导入数据"
      className={p ? 'fw-action' : 'fw-dropzone'}
      data-dragging={dragging}
      disabled={!!busy}
      onClick={() => input.current?.click()}
    >
      <ControlIcon name="upload" size={p ? 16 : 30} />
    </button>
  );
  const full = plan?.mode === 'full';
  const needsRuntime = full && view.capabilities?.full === false;
  const canTrial = !(v?.plan.mode === 'full' && view.capabilities?.full === false);
  const discard = () => {
    setPlan(v?.plan);
    setPending(false);
    if (!chart) setTab('数据');
    setDirty(false);
  };
  const numericField =
    v?.plan.kind === 'table'
      ? v.validation.fields.find((k) => out?.rows.some((r) => typeof r.cleaned?.[k] === 'number'))
      : undefined;
  const quickPlot = (!v || numericField) && p && !chart && !pending && (
    <button
      className="fw-link"
      disabled={!!busy || rulesDirty}
      title="按首张表的字段自动绘图，不向模型发送数据"
      onClick={() =>
        run(
          'run',
          {
            plan: initialPlan(
              { ...p.profiles[0], columns: v?.validation.fields ?? p.profiles[0].columns },
              numericField,
            ),
          },
          '图形',
        )
      }
    >
      本地快速绘图{numericField && ' · ' + numericField}
    </button>
  );
  const execute = (
    <button
      className="dshfw-btn dshfw-btn-primary"
      disabled={!!busy || rulesDirty || (needsRuntime && tab === '分析记录')}
      onClick={() =>
        full && tab !== '分析记录'
          ? setTab('分析记录')
          : run(
              'run',
              {
                plan,
                approveFull: full,
              },
              '图形',
            )
      }
    >
      {full ? (tab === '分析记录' ? '确认运行并留版' : '核对科研脚本') : '运行并留版'}
    </button>
  );
  const picker = (
    <>
      <input
        hidden
        type="file"
        ref={input}
        multiple
        accept=".csv,.tsv,.json,.jsonl,.xlsx"
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        hidden
        type="file"
        ref={reuseInput}
        multiple
        accept=".csv,.tsv,.json,.jsonl,.xlsx"
        onChange={(e) => {
          void upload(e.target.files, true);
          e.target.value = '';
        }}
      />
      <select
        ref={projectPicker}
        className="dshfw-select"
        aria-label="科研项目"
        title={p?.name}
        value={p?.id ?? ''}
        onChange={(e) => {
          if (canLeave()) void run('switch', { id: e.target.value, version: '' }, '图形');
        }}
      >
        <option value="">选择项目</option>
        {view.projects.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
            {duplicateNames.has(item.name) && ' · ' + item.id.slice(-4)}
          </option>
        ))}
      </select>
      {p && importButton}
    </>
  );
  return (
    <div
      className="dshfw-root fw-lab"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !(e.target as Element).closest('input,textarea,select')) {
          if (brush) setBrush(false);
          else select([]);
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!p && !busy && e.dataTransfer.types.includes('Files')) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <style>{STYLES + RESEARCH_STYLES}</style>
      <header className="dshfw-header">
        {picker}
        <span className="dshfw-header-spacer" />
        {p && (
          <FigureLink<View>
            key={p.id}
            sessionId={sessionId}
            running={running}
            signal={requestSignal}
            target={{ ...ctx, points: ids, compare, projectDraft: pending ? plan : undefined }}
            label={label}
            disabled={
              !!busy || editing || rulesDirty || !!missing.length || trialReason !== undefined || reviewing
            }
            receive={(data) => {
              if (!requestSignal.aborted && data.project?.id === p.id) applyView(data, 'agent', '图形');
            }}
          />
        )}
        {v && (
          <button
            className="fw-action fw-export"
            aria-label={'正式导出 ' + v.id}
            disabled={!!busy || dirty || rulesDirty || trialReason !== undefined || reviewing}
            title={
              reviewing
                ? '请先保存本版复核依据'
                : dirty || rulesDirty
                  ? '请先确认方案、应用修改或保存规则'
                  : '导出包含原始文件、分析记录和规则，分享前请核对'
            }
            onClick={() => run('export')}
          >
            <ControlIcon name="download" />
            <span>导出</span>
          </button>
        )}
        {p && (
          <button
            type="button"
            title="项目规则"
            className="fw-action"
            aria-label="规则"
            aria-pressed={tab === '规则'}
            onClick={() => setTab('规则')}
          >
            <ControlIcon name="settings" />
            {(rulesDirty || p?.proposal) && '•'}
          </button>
        )}
      </header>
      {p && (
        <ActivityBar
          view={view}
          busy={busy}
          running={running}
          open={setTab}
        />
      )}
      {!p && busy && (
        <div role="status" className="fw-status">
          正在核对原始数据…
        </div>
      )}
      {(error || view.note || view.path) && !busy && (
        <div role="status" className={'fw-status' + (error ? ' is-error' : '')}>
          {error || (view.path ? '导出包含原始文件，分享前请核对。\n' + view.path : view.note)}

          {!busy && (
            <button
              aria-label="关闭提示"
              onClick={() => {
                setError('');
                setView({ ...view, note: '', path: '' });
              }}
            >
              <ControlIcon name="close" />
            </button>
          )}
        </div>
      )}
      {!p ? (
        <div className="fw-welcome">
          {importButton}
          <button
            disabled={!!busy}
            className="dshfw-btn dshfw-btn-quiet"
            onClick={() => run('import', { example: true }, '数据')}
          >
            示例数据 <ControlIcon name="forward" />
          </button>
        </div>
      ) : (
        <div
          key={p.id}
          className="fw-body"
          data-detail={!showInspector || trialReason !== undefined}
          data-comparing={compareOpen}
        >
          {chart && v && out && (
            <main>
              {compareOpen ? (
                <section className="fw-content">
                  <VersionComparison
                    current={view}
                    others={others}
                    add={addComparison}
                    back={
                      v.parent && others.some((d) => d.version?.id === v.parent)
                        ? { version: v.parent, open: () => run('view', { version: v.parent }, '图形') }
                        : undefined
                    }
                    busy={!!busy}
                    remove={(version) => {
                      setOthers((old) => old.filter((d) => d.version?.id !== version));
                      setMissing([]);
                    }}
                    marked={marked}
                    missing={missing}
                    select={select}
                    setMissing={setMissing}
                    close={() => {
                      setOthers([]);
                      setMissing([]);
                      versionTab.current?.focus();
                    }}
                  />
                </section>
              ) : (
                <section className="fw-content fw-canvas">
                  <div className="fw-plot-head">
                    <span className="fw-plot-title" title={v.plan.title}>
                      <small>{v.id}</small>
                      {v.plan.welch
                        ? 'Welch 分组检验'
                        : {
                            table: '清洗表',
                            scatter: '散点图',
                            bar: '柱状图',
                            line: '折线图',
                            heatmap: '热力图',
                          }[v.plan.kind]}
                    </span>
                    <div className="fw-tools">
                      {points.length > 0 &&
                        canTrial &&
                        points.length < v.count &&
                        !dirty &&
                        !rulesDirty &&
                        trialReason === undefined && (
                          <button
                            ref={trialTrigger}
                            className="fw-link"
                            disabled={!!busy}
                            onClick={() => {
                              setTab('图形');
                              setSidebar('source');
                              setTrialReason('');
                            }}
                          >
                            排除试算
                          </button>
                        )}
                      <div className="fw-modes" role="group" aria-label="选择工具">
                        <button
                          title="点选，按住 Shift 多选"
                          aria-label="点选"
                          aria-pressed={!brush}
                          onClick={() => setBrush(false)}
                        >
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <path d="M4 3l12 7-6 1-3 6z" />
                          </svg>
                          <span>点选</span>
                        </button>
                        <button
                          title="拖动框选，按住 Shift 追加"
                          aria-label="框选"
                          aria-pressed={brush}
                          onClick={() => setBrush(!brush)}
                        >
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <rect x="2" y="4" width="16" height="12" rx="2" strokeDasharray="3 2" />
                          </svg>
                          <span>框选</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="fw-stage">
                    {' '}
                    <InteractivePlot
                      view={view}
                      selected={selected}
                      select={chooseObject}
                      brush={brush}
                      onBrushEnd={() => setBrush(false)}
                      edit={changeField}
                      draft={pending ? undefined : plan}
                      onMove={
                        !busy && !pending && plan?.welch
                          ? (id, offset) => {
                              const task = plan.welch!;
                              edit({
                                welch: {
                                  ...task,
                                  appearance: {
                                    ...task.appearance,
                                    labels: { ...task.appearance?.labels, [id]: offset },
                                  },
                                },
                              });
                              setTab('图形');
                              setSidebar('properties');
                            }
                          : undefined
                      }
                    />
                  </div>
                  <section className="fw-summary" aria-label="绘图摘要">
                    {!out.receipt && out.analysis && (
                      <dl className="fw-analysis">
                        {Object.entries(out.analysis).map(([k, value]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    <div className="fw-row">
                      <div className="fw-metrics">
                        {v.count !== out.rows.length - v.dropped && (
                          <span>
                            <b>{v.count}</b> 个对象
                          </span>
                        )}
                        <span>
                          <b>{out.rows.length - v.dropped}</b> 条纳入
                        </span>
                        {v.dropped > 0 && (
                          <button
                            className="fw-link"
                            title="核对未纳入记录"
                            onClick={() => openData('未纳入')}
                          >
                            {view.review ? '已复核' : '核对'} {v.dropped} 条未纳入记录{' '}
                            <ControlIcon name="forward" />
                          </button>
                        )}
                      </div>
                      {JSON.stringify(v.policy) !== JSON.stringify(p.policy) ? (
                        <span className="fw-verdict is-error">规则已更新，待重新检查</span>
                      ) : v.verdict === true ? (
                        <span className="fw-verdict">
                          <svg
                            width="16"
                            height="16"
                            aria-hidden="true"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            viewBox="0 0 20 20"
                          >
                            <circle cx="10" cy="10" r="8" />
                            <path d="m6 10 3 3 5-6" strokeLinejoin="round" strokeLinecap="round" />
                          </svg>
                          脚本检查通过
                        </span>
                      ) : (
                        <span className="fw-verdict is-error">{v.verdict}</span>
                      )}
                    </div>
                  </section>
                </section>
              )}
            </main>
          )}
          <aside aria-label="图形详情">
            <nav className="fw-detail-tabs" aria-label="工作区">
              {chart && (
                <>
                  <button
                    aria-pressed={showInspector && showSource}
                    onClick={() => {
                      setSidebar('source');
                      if (!compareOpen) setTab('图形');
                    }}
                  >
                    来源
                  </button>
                  <button
                    aria-pressed={showInspector && !showSource}
                    onClick={() => {
                      setTrialReason(undefined);
                      setSidebar('properties');
                      setTab('图形');
                    }}
                  >
                    属性
                  </button>
                </>
              )}
              {tabs
                .filter(
                  (t) =>
                    (t !== '统计回执' || !!out?.receipt) &&
                    t !== '规则' &&
                    t !== '图形' &&
                    (t !== '分析记录' || !!plan) &&
                    (t !== '版本' || !!v),
                )
                .map((t) => (
                  <button
                    ref={t === '版本' ? versionTab : undefined}
                    key={t}
                    aria-pressed={!showInspector && tab === t}
                    onClick={() => {
                      if (t === '版本' && compareOpen) setOthers([]);
                      setTab(t);
                    }}
                  >
                    {t}
                    {t === '分析记录' && dirty ? ' •' : ''}
                  </button>
                ))}
              <span className="dshfw-header-spacer" />
              {(points.length > 0 || missing.length > 0) && (
                <button className="fw-clear" aria-label="取消选中" onClick={() => select([])}>
                  取消选中
                </button>
              )}
            </nav>
            <div
              className={showInspector ? 'fw-inspect' : 'fw-content'}
              ref={inspector}
              key={tab + String(compareOpen)}
            >
              {showInspector && (
                <>
                  {trialReason !== undefined && (
                    <fieldset className="fw-trial" disabled={!!busy}>
                      <div className="fw-row">
                        <h3>排除试算</h3>
                        <small>
                          基于 {v.id} · {points.length} 个对象 · {marked.size} 条来源
                        </small>
                      </div>
                      <label>
                        试算依据
                        <textarea
                          rows={2}
                          autoFocus
                          maxLength={500}
                          value={trialReason}
                          onChange={(e) => setTrialReason(e.target.value)}
                          placeholder="说明核查目的，或填写预先确定的排除标准"
                        />
                      </label>
                      <div className="fw-row">
                        <small>将排除所选对象的全部来源。保留原版，导出前需复核。</small>
                        <div className="fw-actions">
                          <button
                            className="dshfw-btn dshfw-btn-quiet"
                            onClick={() => {
                              setTrialReason(undefined);
                              trialTrigger.current?.focus();
                            }}
                          >
                            取消
                          </button>
                          <button
                            className="dshfw-btn dshfw-btn-primary"
                            disabled={!trialReason.trim() || dirty || rulesDirty}
                            onClick={() => run('trial', { points: ids, reason: trialReason }, '版本')}
                          >
                            试算并对比
                          </button>
                        </div>
                      </div>
                    </fieldset>
                  )}
                  {trialReason === undefined && (
                    <>
                      {showSource && missing.length > 0 && (
                        <UnmatchedRecords key={missing.join(',')} ids={missing} view={view} />
                      )}
                      {sidebar === 'properties' && v && plan ? (
                        <Properties
                          view={view}
                          plan={plan}
                          field={field}
                          series={series}
                          sampleId={sampleId?.trim()}
                          edit={edit}
                          execute={execute}
                          dirty={dirty}
                          disabled={!!busy || pending}
                          discard={discard}
                        />
                      ) : showSource ? (
                        !points.length && missing.length ? null : points.length > 1 ? (
                          <SelectedList
                            key={draftKey}
                            points={points}
                            view={view}
                            select={selectPoint}
                            toggle={(id) => select([id], true)}
                            locate={() => openData('原始记录')}
                          />
                        ) : (
                          <SourceInspector
                            base={compareOpen ? others.find((d) => d.version?.id === v?.parent) : undefined}
                            view={view}
                            chosen={chosen}
                            comparing={tab === '版本' && comparing}
                            select={selectPoint}
                            record={record}
                            focusRow={focusRow}
                            locate={() => openData('原始记录')}
                          />
                        )
                      ) : null}
                    </>
                  )}
                </>
              )}
              {tab === '统计回执' && out?.receipt && v && (
                <ReceiptPanel t={t} version={v} receipt={out.receipt} />
              )}
              {tab === '数据' && out && (
                <>
                  <div className="fw-row fw-data-bar">
                    <div role="group" aria-label="数据视图" className="fw-modes">
                      {dataTabs.map((t) => (
                        <button key={t} aria-pressed={t === dataTab} onClick={() => setDataTab(t)}>
                          {t}
                        </button>
                      ))}
                    </div>
                    {quickPlot}
                    {dataTab === (v?.plan.clean ? '清洗结果' : '原始记录') &&
                      p.profiles.length === 1 &&
                      p.profiles[0].columns.length >= 3 &&
                      view.capabilities?.stats &&
                      !v?.plan.welch && (
                        <WelchAction
                          rows={out.rows}
                          p={p}
                          disabled={!!busy || dirty || rulesDirty}
                          start={(plan) => run('run', { plan }, '统计回执')}
                        />
                      )}
                  </div>
                  {dataTab === '文件信息' && (
                    <>
                      {p.profiles.map((f, i) => (
                        <section key={i} className="fw-profile">
                          <div className="fw-row">
                            <SourceName name={p.files[f.file].name} sheet={f.sheet} />
                            <small>{f.count} 条</small>
                          </div>
                          <dl className="fw-columns">
                            {f.columns.map((name) => (
                              <div key={name}>
                                <dt>{name}</dt>
                                <dd>{f.missing[name] ? '缺失 ' + f.missing[name] + ' 条' : '无缺失'}</dd>
                              </div>
                            ))}
                          </dl>
                          <small>SHA-256　{p.files[f.file].sha256}</small>
                        </section>
                      ))}
                    </>
                  )}
                  {dataTab === '未纳入' && (
                    <>
                      <DataRecords key={draftId + '-dropped'} view={view} dropped />
                      {view.review && <p className="fw-review-note">本版复核依据　{view.review}</p>}
                      {v && <EvidenceFields view={view} value={evidence} onChange={setEvidence} />}
                      <div className="fw-review">
                        <textarea
                          aria-label="复核依据"
                          placeholder="逐项核对后，填写处理依据及原始记录出处"
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                        <button
                          className="dshfw-btn dshfw-btn-primary"
                          disabled={!reason.trim() || !!busy}
                          onClick={() => run('review', { reason, evidence })}
                        >
                          记录本版复核依据
                        </button>
                      </div>
                    </>
                  )}

                  {(dataTab === '原始记录' || dataTab === '清洗结果' || dataTab === '转换结果') && (
                    <DataRecords
                      key={draftId + dataTab + locateRequest}
                      view={view}
                      cleaned={dataTab === '清洗结果'}
                      mapped={dataTab === '转换结果'}
                      marked={marked}
                      target={record ?? points[0]?.records[0]}
                      jump={jump}
                    />
                  )}
                </>
              )}
              {tab === '分析记录' && plan && (
                <AnalysisRecord
                  reuse={() => reuseInput.current?.click()}
                  key={draftId + String(pending)}
                  plan={plan}
                  view={view}
                  pending={pending}
                  dirty={editing}
                  busy={!!busy}
                  execute={execute}
                  discard={discard}
                />
              )}
              {tab === '版本' && !comparing && (
                <>
                  <div className="fw-row fw-history">
                    <h3>版本历史</h3>
                    {p.versions.length > 2 && <small>选择对照版后可继续添加，共可对比四版</small>}
                  </div>
                  {!v && <p>绘图后会在这里保存版本。</p>}
                  {[...p.versions].reverse().map((r) => (
                    <div key={r.id} className="fw-row fw-version">
                      <b>
                        {r.id} {r.parent && ' ← ' + r.parent}
                      </b>
                      <span>
                        {r.plan.title}
                        <small>
                          {r.plan.kind === 'table'
                            ? '清洗表'
                            : r.plan.mode === 'full'
                              ? '完整科研'
                              : r.plan.welch
                                ? 'Welch'
                                : '轻量'}{' '}
                          · {r.author} · {new Date(r.time).toLocaleString()}
                        </small>
                      </span>
                      {v?.id === r.id ? (
                        <small>当前版</small>
                      ) : (
                        <div className="fw-actions">
                          <button
                            className="dshfw-btn"
                            disabled={!!busy}
                            onClick={() => canLeave() && run('view', { version: r.id }, '图形')}
                          >
                            打开
                          </button>
                          <button
                            className="dshfw-btn"
                            disabled={!!busy || !chart || !r.count}
                            aria-label={'比较 ' + r.id}
                            onClick={() => addComparison(r.id)}
                          >
                            比较
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  <SavedEnvironment view={view} />
                </>
              )}
              {tab === '规则' && (
                <RulesPanel
                  view={view}
                  policy={policy}
                  dirty={rulesDirty}
                  disable={!!busy || running || dirty || reviewing}
                  change={(value) => {
                    setRulesDirty(value !== p.policy);
                    setPolicy(value);
                  }}
                  run={run}
                />
              )}
              {tab === '过程' && (
                <ProcessLog view={view} rules={() => setTab('规则')} evidence={() => openData('未纳入')} />
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
