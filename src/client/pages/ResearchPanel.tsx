import * as React from 'react';
import { ControlIcon } from '../components/ControlIcon';
import { request } from '../api';
import { STYLES } from '../styles';
import { RESEARCH_STYLES } from '../researchStyles';
import { InteractivePlot } from '../components/InteractivePlot';
import { Properties, SelectedList } from '../components/Properties';
import type { Caption } from '../../shared/research';
import { RuntimeChoice, ProjectScript, SavedEnvironment } from '../components/RuntimeEditor';
import { Composer } from '../components/Composer';
import { DataRecords, SourceInspector, SourceName, UnmatchedRecords } from '../components/SourceInspector';
import { PanelIcon } from '../components/PanelIcon';
import { initialPlan, defaultPolicy, type View, type Plan } from '../../shared/research';

const tabs = ['图形', '数据', '处理脚本', '版本', '规则', '过程'] as const;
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
  const [other, setOther] = React.useState<View>();
  const [tab, setTab] = React.useState<Tab>('图形');
  const [ids, setIds] = React.useState<string[]>([]);
  const [record, focusRow] = React.useState<number>();
  const [trialReason, setTrialReason] = React.useState<string>();
  const [brush, setBrush] = React.useState(false);
  const [field, setField] = React.useState<Caption | 'series'>();
  const [series, setSeries] = React.useState<string>();
  const [missing, setMissing] = React.useState<number[]>([]);
  const omitted = React.useMemo(() => new Set(missing), [missing]);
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
  const compareRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (other) compareRef.current?.scrollTo(0, 0);
  }, [other]);
  const sameCode =
    !!other?.version &&
    ['mode', 'script', 'dependencies', 'map', 'reduce', 'analysis'].every(
      (key) =>
        JSON.stringify(v?.plan[key as keyof Plan]) === JSON.stringify(other.version!.plan[key as keyof Plan]),
    );
  const [dirty, setDirty] = React.useState(false);
  const [rulesDirty, setRulesDirty] = React.useState(false);
  const ctx = { id: p?.id, version: v?.id };
  const messages = view.log.filter((e) => ['assistant', 'user', 'agent.failed'].includes(e.event));
  const showSource = sidebar === 'source' && !!v;
  React.useLayoutEffect(() => {
    const el = inspector.current;
    if (el) el.scrollTop = sidebar === 'messages' ? el.scrollHeight : 0;
  }, [draftKey, sidebar, view.log.length]);
  const stop = () => call('cancel', ctx).catch((e) => setError(e.message));
  const canLeave = () => !(dirty || rulesDirty) || window.confirm('放弃尚未运行的脚本或未保存的规则？');
  async function run(action: string, extra: Record<string, unknown> = {}, next?: Tab) {
    if (busy) return;
    setError('');
    setBusy(action);
    try {
      const data = await call(action, { ...ctx, ...extra });

      setView(data);
      if (['view', 'import', 'run', 'ask', 'trial'].includes(action)) {
        setPlan(
          data.projectDraft ??
            (action === 'ask' && v?.id === data.version?.id
              ? plan
              : (data.version?.plan ?? (data.project ? initialPlan(data.project.profiles[0]) : undefined))),
        );
        if (action !== 'ask' || v?.id !== data.version?.id) {
          select([]);
          setBrush(false);
        }
        setSidebar(action === 'ask' || !data.version ? 'messages' : 'source');
        setReason('');
        setOther(action === 'trial' ? view : undefined);
        setDirty(!!data.projectDraft);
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
      } else if (data.projectDraft) setTab('处理脚本');
      else if (next) setTab(next);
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
          setPlan(data.version?.plan ?? initialPlan(data.project.profiles[0]));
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
    <button className="dshfw-btn" disabled={!!busy} onClick={() => input.current?.click()}>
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
    setPlan(v?.plan ?? initialPlan(p!.profiles[0]));
    setDirty(false);
  };
  const execute = (
    <button
      className="dshfw-btn dshfw-btn-primary"
      disabled={!!busy || rulesDirty || (needsRuntime && tab === '处理脚本')}
      onClick={() =>
        full && tab !== '处理脚本'
          ? setTab('处理脚本')
          : run(
              'run',
              {
                plan: full ? { ...plan, dependencies: plan?.dependencies?.filter((d) => d.trim()) } : plan,
                approveFull: full,
              },
              '图形',
            )
      }
    >
      {full ? (tab === '处理脚本' ? '确认运行并留版' : '核对科研脚本') : '运行并留版'}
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
          <PanelIcon size={18} />
        </span>
        <b>交互改图</b>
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
              {item.name} · {item.id.slice(-4)}
            </option>
          ))}
        </select>
        {importButton}
        {builtin && (
          <span className="fw-context" title="未检测到 uv，已启用内置 Monty。可导入 CSV、TSV、JSON 和 JSONL。">
            内置轻量模式
          </span>
        )}
        <span className="dshfw-header-spacer" />
        <button
          disabled={!!busy || statsUnavailable}
          title={statsUnavailable ? '分组统计需要 Python 3 或 uv' : undefined}
          className="dshfw-btn dshfw-btn-quiet"
          onClick={() => canLeave() && classic()}
        >
          分组统计
        </button>
        {v && (
          <button
            className="dshfw-btn dshfw-btn-primary"
            disabled={!!busy || dirty || rulesDirty}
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
            : error || view.path || view.note}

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
            <p>拖入一份或多份数据，查看字段，再让 DSH Agent 清洗和绘图。</p>
            {importButton}
            <p>{builtin ? 'CSV · TSV · JSON · JSONL' : 'CSV · TSV · XLSX 多工作表 · JSON · JSONL'}</p>
            {builtin ? (
              <>
                <p>未检测到 uv，已启用内置分析。Excel 工作表可另存为 CSV 后导入。</p>
                <button
                  disabled={!!busy}
                  className="dshfw-btn dshfw-btn-quiet"
                  onClick={() => run('import', { example: true }, '处理脚本')}
                >
                  试用第九课数据 <ControlIcon name="forward" />
                </button>
              </>
            ) : (
              <button className="dshfw-btn dshfw-btn-quiet" onClick={classic}>
                打开第九课示例与分组统计 <ControlIcon name="forward" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="fw-body">
          <main>
            <nav>
              {tabs.map((t) => (
                <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                  {(t === '处理脚本' && dirty) || (t === '规则' && rulesDirty) ? ' •' : ''}
                </button>
              ))}
              <span className="dshfw-header-spacer" />
              <strong>{v?.id ?? '原始数据'}</strong>
            </nav>
            <section className="fw-content" ref={compareRef} key={tab}>
              {tab === '图形' &&
                (v && out ? (
                  <>
                    <div className="fw-tools">
                      <div>
                        <button aria-pressed={!brush} onClick={() => setBrush(false)}>
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <path d="M4 3l12 7-6 1-3 6z" />
                          </svg>
                          点选
                        </button>
                        <button aria-pressed={brush} onClick={() => setBrush(!brush)}>
                          <svg aria-hidden="true" viewBox="0 0 20 20">
                            <rect x="2" y="4" width="16" height="12" rx="2" strokeDasharray="3 2" />
                          </svg>
                          框选
                        </button>
                      </div>
                      <small>
                        {brush
                          ? '拖动选择对象，Shift 可追加'
                          : points.length
                            ? '已选 ' + points.length + ' 个对象'
                            : 'Shift 多选'}
                      </small>
                      {points.length > 0 && (
                        <button className="fw-link" onClick={() => setTab('数据')}>
                          定位原表
                        </button>
                      )}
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
                      {dirty && (
                        <button className="fw-link" onClick={() => setTab('处理脚本')}>
                          有未运行的修改
                        </button>
                      )}
                    </div>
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
                    {!out.regions && (
                      <p>此版本未记录完整点击区域。可通过「处理脚本」运行并留版，生成可交互的新图。</p>
                    )}
                    <InteractivePlot
                      view={view}
                      selected={selected}
                      select={select}
                      brush={brush}
                      onBrushEnd={() => setBrush(false)}
                      edit={changeField}
                    />
                    <section className="fw-result" aria-label="绘图摘要">
                      <div className="fw-row">
                        <div className="fw-metrics">
                          <span>
                            <b>{v.count}</b> 个对象
                          </span>
                          <span>
                            <b>{out.rows.length - v.dropped}</b> 条纳入
                          </span>
                          <span>
                            <b>{v.dropped}</b> 条未纳入
                          </span>
                        </div>
                        {v.dropped > 0 && (
                          <button className="dshfw-btn" onClick={() => setTab('数据')}>
                            核对未纳入记录
                          </button>
                        )}
                      </div>
                      {Object.entries(out.analysis ?? {}).map(([k, value]) => (
                        <div key={k}>
                          <b>{k}</b>　{value}
                        </div>
                      ))}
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
                    </section>

                    <small>正式导出包含原始文件、处理脚本和规则，请核对后再对外分享。</small>
                  </>
                ) : (
                  <>
                    <h3>还没有生成图形</h3>
                    <p>向右侧 Agent 描述任务，或检查自动拟定的处理脚本。</p>
                    <button className="dshfw-btn" onClick={() => setTab('处理脚本')}>
                      查看处理脚本
                    </button>
                  </>
                ))}
              {tab === '数据' && out && (
                <>
                  <div className="fw-row">
                    <h3>
                      {p.files.length} 个文件 · {out.rows.length} 条记录
                    </h3>
                    <button className="dshfw-btn" onClick={() => setTab('处理脚本')}>
                      检查处理脚本 <ControlIcon name="forward" />
                    </button>
                  </div>
                  {p.profiles.map((f, i) => (
                    <section key={i} className="fw-profile">
                      <div className="fw-row">
                        <SourceName name={p.files[f.file].name} sheet={f.sheet} />
                        <small>{f.count} 条</small>
                      </div>
                      <div>
                        {f.columns
                          .map((c) => c + (f.missing[c] ? '（缺 ' + f.missing[c] + '）' : ''))
                          .join('　')}
                      </div>
                      <small>SHA-256　{p.files[f.file].sha256}</small>
                    </section>
                  ))}
                  {!!out.dropped?.length && (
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
                          className="dshfw-btn"
                          disabled={!reason.trim() || !!busy}
                          onClick={() => run('review', { reason })}
                        >
                          记录本版复核依据
                        </button>
                      </div>
                    </>
                  )}
                  <DataRecords
                    key={draftId}
                    view={view}
                    marked={marked}
                    target={record ?? points[0]?.records[0]}
                    jump={jump}
                  />
                </>
              )}
              {tab === '处理脚本' && plan && (
                <fieldset disabled={!!busy}>
                  <div className="fw-row">
                    <h3>Python 处理脚本</h3>
                    <div className="fw-actions">
                      {dirty && (
                        <button className="dshfw-btn" onClick={discard}>
                          放弃修改
                        </button>
                      )}
                      {execute}
                    </div>
                  </div>
                  <RuntimeChoice plan={plan} view={view} dirty={dirty} choose={setPlan} />
                  <p>
                    {needsRuntime
                      ? '当前环境只能查看完整科研脚本。可切换到轻量模式，根据表头另建分析。'
                      : full
                        ? '请先核对脚本和依赖。确认后 uv 可联网解析并安装依赖，脚本在受限进程中运行。'
                        : '逐行读取 row、file、sheet、index。返回 x、y、series，或带原因的 drop。请核对自动建议的字段。'}
                  </p>
                  {full && <ProjectScript plan={plan} edit={edit} />}
                  <div className="fw-grid">
                    <label>
                      标题
                      <input value={plan.title} onChange={(e) => edit({ title: e.target.value })} />
                    </label>
                    <label>
                      图型
                      <select
                        value={plan.kind}
                        onChange={(e) => edit({ kind: e.target.value as Plan['kind'] })}
                      >
                        <option value="scatter">散点图</option>
                        <option value="line">折线图</option>
                        <option value="bar">柱状图</option>
                        <option value="heatmap">热力图</option>
                      </select>
                    </label>
                    <label>
                      横轴
                      <input value={plan.xlabel} onChange={(e) => edit({ xlabel: e.target.value })} />
                    </label>
                    <label>
                      纵轴
                      <input value={plan.ylabel} onChange={(e) => edit({ ylabel: e.target.value })} />
                    </label>
                  </div>
                  {!!plan.exclusions?.length && (
                    <div className="fw-result">
                      <b>已继承的试算排除</b>
                      {plan.exclusions.map((step, i) => (
                        <span key={i}>
                          {step.records.length} 条 · {step.reason}
                        </span>
                      ))}
                      <small>这些记录在映射前移除。可从排除前的版本继续分析。</small>
                    </div>
                  )}
                  {!full && (
                    <>
                      <label>
                        逐行清洗与映射
                        <textarea
                          className="fw-code"
                          rows={11}
                          value={plan.map}
                          spellCheck={false}
                          onChange={(e) => edit({ map: e.target.value })}
                        />
                      </label>
                      <label>
                        按系列和横坐标聚合（可选）
                        <textarea
                          className="fw-code"
                          placeholder="例如 sum(ys) / len(ys)，留空保留每条记录"
                          value={plan.reduce}
                          onChange={(e) => edit({ reduce: e.target.value })}
                        />
                      </label>
                      <label>
                        汇总分析（可选，输入为所有图形对象 points 和对应数值 ys）
                        <textarea
                          className="fw-code"
                          placeholder='例如 {"均值": sum(ys)/len(ys)}'
                          value={plan.analysis ?? ''}
                          onChange={(e) => edit({ analysis: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    系列颜色（可选，每行一个 #RRGGBB）
                    <textarea
                      value={plan.colors?.join('\n') ?? ''}
                      onChange={(e) => edit({ colors: e.target.value ? e.target.value.split('\n') : [] })}
                    />
                  </label>
                </fieldset>
              )}
              {tab === '版本' && (
                <>
                  {other && other.project?.id === p.id && (
                    <>
                      <div className="fw-row">
                        <h3>版本对比</h3>
                        <button
                          className="dshfw-btn"
                          onClick={() => {
                            setOther(undefined);
                            setMissing([]);
                          }}
                        >
                          关闭对比
                        </button>
                      </div>
                      <p>
                        按原始记录联动，侧栏显示 {v?.id}。各图坐标范围独立。
                        {missing.length > 0 && '有 ' + missing.length + ' 条在当前版未纳入。'}
                      </p>
                      <div className="fw-grid fw-compare">
                        {[view, other].map((d) => (
                          <div key={d.version?.id}>
                            <h3>
                              {d.version?.id} · {d.version?.plan.title}
                            </h3>
                            <InteractivePlot
                              view={d}
                              selected={
                                new Set(
                                  d
                                    .output!.points.filter((o) =>
                                      o.records.some((r) => marked.has(r) || omitted.has(r)),
                                    )
                                    .map((o) => o.id),
                                )
                              }
                              select={(keys, add) => {
                                const picked = new Set(keys);
                                const refs = new Set(
                                  d.output!.points.filter((o) => picked.has(o.id)).flatMap((o) => o.records),
                                );
                                const matches = out!.points.filter((o) => o.records.some((r) => refs.has(r)));
                                select(
                                  matches.map((o) => o.id),
                                  add,
                                  refs.size === 1 ? [...refs][0] : undefined,
                                );
                                const found = new Set(matches.flatMap((o) => o.records));
                                setMissing([...refs].filter((r) => !found.has(r)));
                              }}
                            />
                            <small>
                              {d.version?.count} 个对象 · {d.version?.dropped} 条未纳入
                            </small>
                            {Object.entries(d.output?.analysis ?? {}).map(([k, val]) => (
                              <div key={k}>
                                {k}　{val}
                              </div>
                            ))}
                            {d.version?.plan.exclusions?.map((step, i) => (
                              <p key={i}>
                                排除 {step.records.length} 条 · {step.reason}
                              </p>
                            ))}
                            {!sameCode && (
                              <pre>
                                {d.version?.plan.mode === 'full'
                                  ? [...(d.version.plan.dependencies ?? []), d.version.plan.script].join('\n')
                                  : d.version?.plan.map}
                                {'\n'}
                                {d.version?.plan.reduce}
                                {'\n'}
                                {d.version?.plan.analysis}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                      {sameCode && <small>两版的清洗、聚合与汇总脚本相同。</small>}
                    </>
                  )}
                  <SavedEnvironment view={view} />
                  <h3>从任意版本继续分析</h3>
                  {!v && <p>运行处理脚本后会在这里保存版本。</p>}
                  {[...p.versions].reverse().map((r) => (
                    <div key={r.id} className="fw-row fw-version">
                      <b>
                        {r.id} {r.parent && ' ← ' + r.parent}
                      </b>
                      <span>
                        {r.plan.title} · {r.count} 个对象 · {r.dropped} 条未纳入
                        <br />
                        {r.plan.mode === 'full' ? '完整科研' : r.portable ? '内置轻量' : '轻量'} · {r.author} ·{' '}
                        {new Date(r.time).toLocaleString()}
                      </span>
                      <div className="fw-actions">
                        <button
                          className="dshfw-btn"
                          disabled={!!busy || v?.id === r.id}
                          onClick={() => canLeave() && run('view', { version: r.id }, '图形')}
                        >
                          {v?.id === r.id ? '当前' : '打开'}
                        </button>
                        <button
                          className="dshfw-btn"
                          disabled={!!busy || v?.id === r.id}
                          onClick={() =>
                            call('view', { id: p.id, version: r.id })
                              .then((data) => {
                                setOther(data);
                                setMissing([]);
                              })
                              .catch((e) => setError(e.message))
                          }
                        >
                          比较
                        </button>
                      </div>
                    </div>
                  ))}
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
                  disabled={!!busy}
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
                  />
                ) : (
                  <SourceInspector
                    view={view}
                    chosen={chosen}
                    select={selectPoint}
                    record={record}
                    focusRow={focusRow}
                    locate={() => setTab('数据')}
                  />
                )
              ) : (
                <>
                  {!messages.length && (
                    <div className="fw-empty-chat">
                      <h3>DSH Agent</h3>
                      <p>描述要检查的数据、处理方法或绘图要求。可以先在图上点选对象，再针对它提问。</p>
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
            <div className="fw-compose">
              <Composer
                label="给 Agent 的指令"
                sendLabel="发送给 Agent"
                busy={!!busy || !!missing.length}
                disabled={dirty || rulesDirty || !view.agent || !!missing.length}
                model={view.agent || '未配置模型'}
                maxLength={6000}
                value={missing.length ? '' : prompt}
                onChange={setPrompt}
                onSend={() => run('ask', { prompt, mode: full ? 'full' : 'light', points: ids }, '图形')}
                stop={busy === 'ask' ? stop : undefined}
                placeholder={
                  missing.length
                    ? '请在对应版本中提问'
                    : points.length
                      ? '询问所选数据，或描述要做的修改…'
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
                        已选 {chosen ? sampleId || chosen.id : points.length + ' 个对象'} · {marked.size} 条来源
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
              <small className={dirty || rulesDirty || !view.agent ? 'fw-hint-warn' : ''}>
                {missing.length
                  ? '旧版选择含当前版未纳入的记录。请清空选择，或打开旧版提问。'
                  : rulesDirty
                    ? '请先保存规则。'
                    : dirty
                      ? '请先运行修改后的脚本。'
                      : !view.agent
                        ? '请在 DSH 中配置默认模型。'
                        : full
                          ? '完整科研模式 · 模型可读取样本，脚本待确认后运行。'
                          : '发送后，模型可读取项目字段和所需样本。'}
              </small>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
