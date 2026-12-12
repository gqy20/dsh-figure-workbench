import * as React from 'react';
import { ControlIcon } from '../components/ControlIcon';
import { request } from '../api';
import { STYLES } from '../styles';
import { RESEARCH_STYLES } from '../researchStyles';
import { VersionComparison } from '../components/VersionComparison';
import { InteractivePlot } from '../components/InteractivePlot';
import { Properties, SelectedList } from '../components/Properties';
import type { Caption } from '../../shared/research';
import { AnalysisRecord, SavedEnvironment } from '../components/AnalysisRecord';
import { Composer } from '../components/Composer';
import { DataRecords, SourceInspector, SourceName, UnmatchedRecords } from '../components/SourceInspector';
import { PanelIcon } from '../components/PanelIcon';
import { initialPlan, defaultPolicy, type View, type Plan } from '../../shared/research';

const tabs = ['图形', '数据', '分析记录', '版本', '规则', '过程'] as const;
type DataTab = '原始记录' | '转换结果' | '未纳入' | '文件信息';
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
export function ResearchPanel({ classic }: { classic: () => void }) {
  const [view, setView] = React.useState<View>({ agent: '', projects: [], log: [] });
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
  const [sidebar, setSidebar] = React.useState<'source' | 'messages' | 'properties'>('source');
  const inspector = React.useRef<HTMLDivElement>(null);
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const input = React.useRef<HTMLInputElement>(null);
  const p = view.project,
    v = view.version,
    out = view.output;
  const dataTabs: DataTab[] = ['原始记录'];
  if (v) dataTabs.push('转换结果');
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
  const sampleId = chosen?.records.length === 1 ? out?.rows[chosen.records[0] - 1]?.raw.sample_id : undefined;
  const draftId = (p?.id ?? '') + '/' + (v?.id ?? '') + '/';
  const draftKey = draftId + ids.join(',');
  const prompt = drafts[draftKey] ?? '';
  const setPrompt = (text: string) =>
    setDrafts((all) => {
      const next = { ...all };
      delete next[draftKey];
      if (text) next[draftKey] = text;
      return next;
    });
  const savedDraft = Object.keys(drafts)
    .reverse()
    .find((k) => k.startsWith(draftId) && k !== draftKey);
  function draftLabel(key: string) {
    const saved = key.slice(draftId.length);
    if (!saved) return '整个项目';
    const list = saved.split(',');
    if (list.length > 1) return list.length + ' 个对象';
    const obj = out?.points?.find((o) => o.id === saved);
    return (obj?.records.length === 1 && out?.rows[obj.records[0] - 1]?.raw.sample_id) || saved;
  }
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
    setTrialReason(undefined);
    setMissing([]);
  }, [tab]);
  const comparing = others.length > 0;
  const [pending, setPending] = React.useState(false);
  const [editing, setDirty] = React.useState(false);
  const dirty = editing || pending;
  const [rulesDirty, setRulesDirty] = React.useState(false);
  const ctx = { id: p?.id, version: v?.id };
  const messages = view.log.filter((e) => ['assistant', 'user', 'agent.failed'].includes(e.event));
  const showSource = sidebar === 'source' && !!v;
  React.useLayoutEffect(() => {
    const el = inspector.current;
    if (el) el.scrollTop = sidebar === 'messages' ? el.scrollHeight : 0;
  }, [draftKey, sidebar, view.log.length]);
  const stop = () => call('cancel', ctx).catch((e) => setError(e.message));
  const canLeave = () => !(dirty || rulesDirty) || window.confirm('放弃待确认的方案或未保存的修改？');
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
    setBusy('compare');
    setError('');
    try {
      const data = await call('view', { id: p.id, version });
      if (data.project?.id !== p.id || !data.output || data.version?.id !== version)
        throw Error('未能读取该版本');
      setOthers((old) => [...old, data]);
      setMissing([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  const composer = React.useRef<HTMLDivElement>(null);
  function compose(text?: string) {
    setSidebar('messages');
    if (text && !prompt) setPrompt(text);
    composer.current?.querySelector('textarea')?.focus();
  }
  async function run(action: string, extra: Record<string, unknown> = {}, next?: Tab) {
    if (busy) return;
    setError('');
    setBusy(action);
    try {
      const data = await call(action, { ...ctx, ...extra });

      setView(
        action === 'ask' && data.log.some((e) => e.event === 'assistant' && e.message === data.note)
          ? { ...data, note: '' }
          : data,
      );
      if (['view', 'import', 'run', 'ask', 'trial'].includes(action)) {
        setPlan(
          data.projectDraft ?? (action === 'ask' && v?.id === data.version?.id ? plan : data.version?.plan),
        );
        if (action !== 'ask' || v?.id !== data.version?.id) {
          select([]);
          setDataTab('原始记录');
          setBrush(false);
        }
        setSidebar(action === 'ask' || !data.version ? 'messages' : 'source');
        setReason('');
        if (action !== 'ask' || v?.id !== data.version?.id) setOthers(action === 'trial' ? [view] : []);
        setDirty(false);
        setPending(!!data.projectDraft);
        if (data.project) localStorage.setItem('dshfw-research', data.project.id);
      }
      if (action === 'ask') setPrompt('');
      if (action === 'review') setReason('');
      if (action === 'rules' || action === 'view' || action === 'import' || action === 'ask') {
        setPolicy(data.project?.policy ?? defaultPolicy);
        setRulesDirty(false);
      }
      if (data.proposal && data.project) {
        setPolicy({ ...data.project.policy, check: data.proposal });
        setRulesDirty(true);
        setTab('规则');
      } else if (data.projectDraft) setTab('分析记录');
      else if (action === 'ask' && data.version?.id === v?.id) setTab(tab);
      else if (next) setTab(next === '图形' && !data.version ? '数据' : next);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy('');
    }
  }
  React.useEffect(() => {
    const id = localStorage.getItem('dshfw-research') ?? '';
    void call('view', { id })
      .catch(() => call('view', {}))
      .then((data) => {
        setView(data);
        if (data.project) {
          setPlan(data.version?.plan);
          if (!data.version) {
            setTab('数据');
            setSidebar('messages');
          }
          setPolicy(data.project.policy);
        }
      })
      .catch((e) => setError(e.message));
  }, []);
  async function upload(files: FileList | null) {
    if (!files?.length || busy || !canLeave()) return;
    const list = Array.from(files);
    if (list.reduce((n, f) => n + f.size, 0) > 14 * 1024 ** 2) {
      setError('文件合计请控制在 14 MiB 内');
      return;
    }
    try {
      await run('import', { files: await Promise.all(list.map(asFile)) }, '数据');
    } catch (e) {
      setError(String(e));
    }
  }
  function edit(patch: Partial<Plan>) {
    if (plan) {
      setPlan({ ...plan, ...patch });
      setDirty(true);
    }
  }
  const importButton = (
    <button
      className={p ? 'dshfw-btn' : 'dshfw-btn dshfw-btn-primary'}
      disabled={!!busy}
      onClick={() => input.current?.click()}
    >
      <svg
        width="16"
        height="16"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        viewBox="0 0 20 20"
      >
        <path d="M10 13V3m-4 4 4-4 4 4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" />
      </svg>
      导入数据
    </button>
  );
  const full = plan?.mode === 'full';
  const builtin = view.capabilities?.uv === false;
  const statsUnavailable = view.capabilities?.stats === false;
  const needsRuntime = full && view.capabilities?.full === false;
  const canTrial = !(v?.plan.mode === 'full' && view.capabilities?.full === false);
  const discard = () => {
    setPlan(v?.plan);
    setPending(false);
    if (!v) setTab('数据');
    setDirty(false);
  };
  const quickPlot = p && !v && !pending && (
    <button
      className="fw-link"
      disabled={!!busy || rulesDirty}
      title="按首张表的字段自动绘图，不向模型发送数据"
      onClick={() => run('run', { plan: initialPlan(p.profiles[0]) }, '图形')}
    >
      本地快速绘图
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
  return (
    <div
      className="dshfw-root fw-lab"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !(e.target as Element).closest('input,textarea,select')) {
          if (brush) setBrush(false);
          else select([]);
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void upload(e.dataTransfer.files);
      }}
    >
      <style>{STYLES + RESEARCH_STYLES}</style>
      <input
        hidden
        type="file"
        ref={input}
        multiple
        accept={builtin ? '.csv,.tsv,.json,.jsonl' : '.csv,.tsv,.json,.jsonl,.xlsx'}
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = '';
        }}
      />
      <header className="dshfw-header">
        <span className="dshfw-brand-icon">
          <PanelIcon size={20} />
        </span>
        <b>交互改图</b>
        <span className="fw-path" aria-hidden="true">
          /
        </span>
        <select
          className="dshfw-select"
          aria-label="科研项目"
          value={p?.id ?? ''}
          disabled={!!busy}
          onChange={(e) => canLeave() && run('view', { id: e.target.value, version: '' }, '图形')}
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
        <span className="dshfw-header-spacer" />
        {!statsUnavailable && (
          <button
            disabled={!!busy}
            className="dshfw-btn dshfw-btn-quiet"
            onClick={() => canLeave() && classic()}
          >
            分组统计
          </button>
        )}
        {v && (
          <button
            className="dshfw-btn fw-export"
            disabled={!!busy || dirty || rulesDirty}
            title={
              dirty || rulesDirty
                ? '请先确认方案、应用修改或保存规则'
                : '导出包含原始文件、分析记录和规则，分享前请核对'
            }
            onClick={() => run('export')}
          >
            <svg
              width="16"
              height="16"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
              viewBox="0 0 20 20"
            >
              <path d="M10 2v11m-4-4 4 4 4-4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" />
            </svg>
            正式导出 {v.id}
          </button>
        )}
      </header>
      {(busy || error || view.note || view.path) && (
        <div role="status" className={'fw-status' + (error ? ' is-error' : '')}>
          {busy
            ? busy === 'ask'
              ? 'DSH Agent 正在分析…'
              : busy === 'run' && full
                ? '正在准备项目环境并运行科研脚本，首次解析依赖可能需要几分钟…'
                : '正在处理，请稍候…'
            : error || (view.path ? '导出包含原始文件，分享前请核对。\n' + view.path : view.note)}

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
          <div>
            <PanelIcon size={38} />
            <h2>从原始数据开始</h2>
            <p>拖入表格，让 Agent 清洗和绘图，再点选图上的数据查看来源。</p>
            {importButton}
            <small>
              {builtin
                ? '支持 CSV、TSV、JSON 和 JSONL。Excel 请先另存为 CSV。'
                : '支持 CSV、TSV、XLSX 多工作表、JSON 和 JSONL。'}
            </small>
            <button
              disabled={!!busy}
              className="dshfw-btn dshfw-btn-quiet"
              onClick={() => run('import', { example: true }, '数据')}
            >
              试用第九课数据 <ControlIcon name="forward" />
            </button>
          </div>
        </div>
      ) : (
        <div className="fw-body">
          <main>
            <nav aria-label="工作区">
              {tabs
                .filter((t) => !!plan || !['图形', '分析记录', '版本'].includes(t))
                .map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {
                      setTab(t);
                      if (t === '分析记录') setSidebar('messages');
                    }}
                  >
                    {t}
                    {(t === '分析记录' && dirty) || (t === '规则' && rulesDirty) ? ' •' : ''}
                  </button>
                ))}
              <span className="dshfw-header-spacer" />
              {tab === '图形' && v && out && (
                <div className="fw-tools">
                  {points.length > 0 &&
                    canTrial &&
                    points.length < v.count &&
                    !dirty &&
                    !rulesDirty &&
                    trialReason === undefined && (
                      <button className="fw-link" disabled={!!busy} onClick={() => setTrialReason('')}>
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
              )}
            </nav>
            <section
              className={'fw-content' + (tab === '图形' && v && out ? ' fw-canvas' : '')}
              key={tab === '版本' && comparing ? 'compare' : tab}
            >
              {tab === '图形' &&
                (v && out ? (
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
                              onClick={() => setTrialReason(undefined)}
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
                    {!out.regions && <p>此版本未记录完整点击区域。可请 Agent 按原方案重绘并留版。</p>}
                    <div className="fw-stage">
                      {' '}
                      <InteractivePlot
                        view={view}
                        selected={selected}
                        select={select}
                        brush={brush}
                        onBrushEnd={() => setBrush(false)}
                        edit={changeField}
                      />
                    </div>
                    <section className="fw-summary" aria-label="绘图摘要">
                      {out.analysis && (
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
                        {v.verdict === true ? (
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
                  </>
                ) : (
                  <>
                    <h3>分析方案待确认</h3>
                    <button className="fw-link" onClick={() => setTab('分析记录')}>
                      查看方案
                    </button>
                  </>
                ))}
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
                          onClick={() => run('review', { reason })}
                        >
                          记录本版复核依据
                        </button>
                      </div>
                    </>
                  )}

                  {(dataTab === '原始记录' || dataTab === '转换结果') && (
                    <DataRecords
                      key={draftId + dataTab + locateRequest}
                      view={view}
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
                  key={draftId + String(pending)}
                  plan={plan}
                  view={view}
                  pending={pending}
                  dirty={editing}
                  busy={!!busy}
                  execute={execute}
                  discard={discard}
                  revise={() => compose()}
                />
              )}
              {tab === '版本' && (
                <>
                  {comparing ? (
                    <VersionComparison
                      current={view}
                      others={others}
                      add={addComparison}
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
                      }}
                    />
                  ) : (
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
                              {r.plan.mode === 'full' ? '完整科研' : r.portable ? '内置轻量' : '轻量'} ·{' '}
                              {r.author} · {new Date(r.time).toLocaleString()}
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
                                disabled={!!busy}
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
                </>
              )}
              {tab === '规则' && (
                <fieldset disabled={!!busy}>
                  <h3>项目约定 · AGENTS.md</h3>
                  <p>这些要求会随分析任务交给 DSH Agent。下方 Python 检查独立执行。</p>
                  <textarea
                    rows={5}
                    value={policy.instructions}
                    onChange={(e) => {
                      setRulesDirty(true);
                      setPolicy({ ...policy, instructions: e.target.value });
                    }}
                  />
                  <h3>专题规则 · rules/analysis.md</h3>
                  <textarea
                    rows={4}
                    value={policy.rules ?? ''}
                    onChange={(e) => {
                      setRulesDirty(true);
                      setPolicy({ ...policy, rules: e.target.value });
                    }}
                  />
                  <h3>正式导出检查 · Rules</h3>
                  {view.proposal && rulesDirty && <b>Agent 草案，尚未生效。请核对后保存。</b>}
                  <p>
                    可读取 points、dropped、total、plan、analysis。通过时返回
                    True，退回时返回原因。保存后重新运行才能正式导出。
                  </p>
                  <textarea
                    className="fw-code"
                    rows={4}
                    value={policy.check}
                    onChange={(e) => {
                      setRulesDirty(true);
                      setPolicy({ ...policy, check: e.target.value });
                    }}
                  />
                  <button className="dshfw-btn dshfw-btn-primary" onClick={() => run('rules', { policy })}>
                    保存规则
                  </button>
                  <h3>自动检查 · Hooks</h3>
                  <p>
                    导入时登记原件指纹。执行时逐行绑定来源，聚合时合并来源。导出时核对原件、脚本、产物与规则快照，未纳入记录须人工复核。
                  </p>
                  {v && (
                    <section className="fw-snapshot">
                      <h3>{v.id} 运行时的规则</h3>
                      <pre>
                        {v.policy.instructions}
                        {'\n'}
                        {v.policy.rules}
                        {'\n'}
                        {v.policy.check}
                      </pre>
                    </section>
                  )}
                </fieldset>
              )}
              {tab === '过程' &&
                [...view.log].reverse().map((e, i) => (
                  <article key={i}>
                    <b>
                      {e.event}　{e.version}
                    </b>
                    <small>　{new Date(e.time).toLocaleString()}</small>
                    <pre>{e.message}</pre>
                  </article>
                ))}
            </section>
          </main>
          <aside aria-label="溯源和对话">
            <nav aria-label="侧栏视图">
              {v && (
                <button
                  className="fw-sidebar-title"
                  aria-pressed={showSource}
                  onClick={() => setSidebar('source')}
                >
                  数据溯源
                </button>
              )}
              {v && (
                <button
                  className="fw-sidebar-title"
                  aria-pressed={sidebar === 'properties'}
                  onClick={() => setSidebar('properties')}
                >
                  属性
                </button>
              )}
              <button
                className="fw-sidebar-title"
                aria-pressed={sidebar === 'messages' || !v}
                onClick={() => setSidebar('messages')}
              >
                对话
              </button>
              <span className="dshfw-header-spacer" />
              {(points.length > 0 || missing.length > 0) && (
                <button className="fw-clear" aria-label="取消选中" onClick={() => select([])}>
                  取消选中
                </button>
              )}
            </nav>
            <div className="fw-inspect" ref={inspector}>
              {showSource && missing.length > 0 && (
                <UnmatchedRecords key={missing.join(',')} ids={missing} view={view} />
              )}
              {sidebar === 'properties' && v && plan ? (
                <Properties
                  view={view}
                  plan={plan}
                  field={field}
                  series={series}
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
                    view={view}
                    chosen={chosen}
                    comparing={tab === '版本' && comparing}
                    select={selectPoint}
                    record={record}
                    focusRow={focusRow}
                    locate={() => openData('原始记录')}
                  />
                )
              ) : (
                <>
                  {!messages.length && (
                    <div className="fw-empty-chat">
                      <h3>{v ? '想怎样修改这张图？' : '想从数据里看什么？'}</h3>
                      <p>
                        {view.agent
                          ? '直接说出目标，Agent 会检查数据、编写脚本并绘图。'
                          : '在 DSH 设置默认模型后即可对话。' + (!v ? '也可以从数据页本地快速绘图。' : '')}
                      </p>
                      {view.agent && !v && !prompt && (
                        <div className="fw-suggestions">
                          {[
                            '检查字段和缺失值，先给我分析建议。',
                            '画一张能看出数据分布的图，保留每个点的来源。',
                            '按组比较均值，标出每组的有效样本数。',
                          ].map((text) => (
                            <button key={text} className="fw-link" onClick={() => compose(text)}>
                              {text} <ControlIcon name="forward" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {messages.map((e, i) => (
                    <article className="fw-message" key={i}>
                      <b>{e.event === 'user' ? '你' : 'DSH Agent'}</b>
                      <p>{e.message}</p>
                    </article>
                  ))}
                </>
              )}
            </div>
            <div className="fw-compose" ref={composer}>
              <Composer
                label="给 Agent 的指令"
                sendLabel="发送给 Agent"
                busy={!!busy || !!missing.length}
                disabled={editing || rulesDirty || !view.agent || !!missing.length}
                model={view.agent || '未配置模型'}
                maxLength={6000}
                value={missing.length ? '' : prompt}
                onChange={setPrompt}
                onSend={() =>
                  run(
                    'ask',
                    {
                      prompt,
                      points: ids,
                      projectDraft: pending ? plan : undefined,
                      compare: tab === '版本' ? others.map((d) => d.version?.id) : undefined,
                    },
                    '图形',
                  )
                }
                stop={busy === 'ask' ? stop : undefined}
                placeholder={
                  missing.length
                    ? '请在对应版本中提问'
                    : pending
                      ? '告诉 Agent 方案需要怎样调整…'
                      : points.length
                        ? '询问所选数据，或描述要做的修改…'
                        : tab === '版本' && comparing
                          ? '询问这几版的变化或排除依据…'
                          : '描述清洗、分析或绘图要求…'
                }
                context={
                  points.length > 0 ? (
                    <div className="fw-context">
                      <svg
                        aria-hidden="true"
                        width="15"
                        height="15"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      >
                        <circle cx="10" cy="10" r="6.5" />
                        <circle cx="10" cy="10" r="2" fill="currentColor" />
                        <path d="M10 0v4m0 12v4M0 10h4m12 0h4" />
                      </svg>
                      <span className="fw-context-label">
                        已选 {chosen ? sampleId || chosen.id : points.length + ' 个对象'}
                        {marked.size > 1 && ' · ' + marked.size + ' 条来源'}
                      </span>
                    </div>
                  ) : null
                }
              />
              {savedDraft && !prompt && !missing.length && (
                <button
                  className="fw-link fw-restore"
                  onClick={() => {
                    const key = savedDraft.slice(draftId.length);
                    select(key ? key.split(',') : []);
                  }}
                >
                  返回上次草稿 · {draftLabel(savedDraft)}
                </button>
              )}
              <small className={editing || rulesDirty || !view.agent ? 'fw-hint-warn' : ''}>
                {missing.length
                  ? '旧版选择含当前版未纳入的记录。请清空选择，或打开旧版提问。'
                  : rulesDirty
                    ? '请先保存规则。'
                    : editing
                      ? '请先应用或放弃属性修改。'
                      : !view.agent
                        ? '请在 DSH 中配置默认模型。'
                        : full
                          ? '模型可读取所需样本，科研脚本经你确认后运行。'
                          : '发送后，模型可读取项目字段和所需样本。'}
              </small>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
