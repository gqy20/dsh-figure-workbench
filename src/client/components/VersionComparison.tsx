import * as React from 'react';
import type { View } from '../../shared/research';
import { ControlIcon } from './ControlIcon';
import { InteractivePlot } from './InteractivePlot';
import { planSource } from './AnalysisRecord';

type Props = {
  current: View;
  others: View[];
  add: (version: string) => void;
  remove: (version: string) => void;
  busy: boolean;
  marked: Set<number>;
  missing: number[];
  select: (ids: string[], add: boolean, source?: number) => void;
  setMissing: (rows: number[]) => void;
  close: () => void;
  back?: { version: string; open: () => void };
};

function RecordChanges({
  views,
  pick,
}: {
  views: View[];
  pick: (view: View, keys: string[], append: boolean) => void;
}) {
  const [current, ...others] = views;
  const included = (d: View) => new Set(d.output!.points.flatMap((o) => o.records));
  const base = included(current);
  function delta(view: View, from: Set<number>, to: Set<number>) {
    const ids = [...from].filter((id) => !to.has(id));
    if (!ids.length) return <span>—</span>;
    const records = new Set(ids);
    const matches = view.output!.points.filter((o) => o.records.some((r) => records.has(r)));
    return (
      <button
        className="fw-link"
        title={
          '查看相关对象 · ' +
          ids
            .slice(0, 10)
            .map((id) => '#' + id)
            .join(' ')
        }
        onClick={() =>
          pick(
            view,
            matches.map((o) => o.id),
            false,
          )
        }
      >
        {ids.length} 条
      </button>
    );
  }
  return (
    <div className="fw-deltas">
      <h3>纳入差异</h3>
      <table className="fw-data-table">
        <thead>
          <tr>
            <th>对照版</th>
            <th>仅 {current.version!.id}</th>
            <th>仅对照版</th>
          </tr>
        </thead>
        <tbody>
          {others.map((d) => {
            const rows = included(d);
            return (
              <tr key={d.version!.id}>
                <th scope="row">{d.version!.id}</th>
                <td>{delta(current, base, rows)}</td>
                <td>{delta(d, rows, base)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <small>点击数量，定位对应图形对象。</small>
    </div>
  );
}

function Overview({ views }: { views: View[] }) {
  const metrics = [...new Set(views.flatMap((d) => Object.keys(d.output?.analysis ?? {})))];
  const counts: [string, (v: View) => number][] = [
    ['纳入记录', (d) => d.output!.rows.length - d.version!.dropped],
    ['未纳入记录', (d) => d.version!.dropped],
  ];
  if (views.some((d) => d.output!.rows.length - d.version!.dropped !== d.version!.count))
    counts.push(['图形对象', (d) => d.version!.count]);
  const steps = new Map<string, { versions: string[]; records: number[]; reason: string }>();
  for (const d of views) {
    for (const { records, reason } of d.version!.plan.exclusions ?? []) {
      const key = JSON.stringify([records, reason]);
      const group = steps.get(key) ?? { versions: [] as string[], records, reason };
      group.versions.push(d.version!.id);
      steps.set(key, group);
    }
  }
  return (
    <>
      <table className="fw-data-table fw-comparison-values">
        <thead>
          <tr>
            <th>指标</th>
            {views.map((d, i) => (
              <th key={d.version!.id}>
                {d.version!.id}
                {!i && ' · 当前'}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {counts.map(([label, get]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {views.map((d) => (
                <td key={d.version!.id}>{get(d)}</td>
              ))}
            </tr>
          ))}
          {metrics.map((name) => (
            <tr key={'analysis-' + name}>
              <th scope="row">{name}</th>
              {views.map((d) => {
                const value = Object.hasOwn(d.output!.analysis ?? {}, name)
                  ? d.output!.analysis![name]
                  : undefined;
                return (
                  <td key={d.version!.id} title={value?.toString()}>
                    {value === undefined ? '—' : Number(value.toPrecision(7))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {metrics.length > 0 && (
        <small>汇总值最多显示 7 位有效数字，悬停查看原值。破折号表示该版没有此指标。</small>
      )}
      {steps.size > 0 && (
        <>
          <h3>试算排除</h3>
          {[...steps].map(([key, step]) => (
            <div key={key} className="fw-evidence">
              <div>{step.versions.join(' · ')}</div>
              <div>
                <b>
                  {step.records
                    .slice(0, 4)
                    .map(
                      (id) =>
                        views[0].output!.rows[id - 1]?.raw[
                          views[0].version?.evidenceMapping?.sampleId ?? 'sample_id'
                        ] || '#' + id,
                    )
                    .join('、')}
                  {step.records.length > 4 && ' 等 ' + step.records.length + ' 条'}
                </b>
                <p>{step.reason}</p>
              </div>
            </div>
          ))}
        </>
      )}
      {views.some((d) => d.review) && (
        <>
          <h3>复核依据</h3>
          {views
            .filter((d) => d.review)
            .map((d) => (
              <div key={d.version!.id} className="fw-evidence">
                <b>{d.version!.id}</b>
                <div>{d.review}</div>
              </div>
            ))}
        </>
      )}
    </>
  );
}

export function VersionComparison({
  current,
  others,
  add,
  remove,
  busy,
  marked,
  missing,
  select,
  setMissing,
  close,
  back,
}: Props) {
  const [section, setSection] = React.useState('图形对比');
  const [zoom, setZoom] = React.useState('');
  const [codeId, setCodeId] = React.useState('');
  const views = [current, ...others];
  const available = current
    .project!.versions.filter((r) => r.count && !views.some((d) => d.version!.id === r.id))
    .reverse();
  const focus = views.find((d) => d.version!.id === zoom);
  const code =
    others.find((d) => d.version!.id === codeId) ??
    others.find((d) => planSource(d.version!.plan) !== planSource(current.version!.plan)) ??
    others[0];
  const different = others.some((d) => planSource(d.version!.plan) !== planSource(current.version!.plan));
  const active = section === '脚本对比' && !different ? '图形对比' : section;
  const linked = new Set([...marked, ...missing]);
  // Original record IDs are stable across regrouping, filtering and reordering.
  function pick(view: View, keys: string[], append: boolean) {
    const picked = new Set(keys);
    const refs = new Set(view.output!.points.filter((o) => picked.has(o.id)).flatMap((o) => o.records));
    const matches = current.output!.points.filter((o) => o.records.some((r) => refs.has(r)));
    select(
      matches.map((o) => o.id),
      append,
      refs.size === 1 ? [...refs][0] : undefined,
    );
    const found = new Set(matches.flatMap((o) => o.records));
    const absent = [...refs].filter((r) => !found.has(r));
    const next = new Set(append ? missing : []);
    const remove =
      append &&
      absent.every((r) => next.has(r)) &&
      matches.every((o) => o.records.some((r) => marked.has(r)));
    for (const row of absent)
      if (remove) next.delete(row);
      else next.add(row);
    setMissing([...next]);
  }
  return (
    <>
      <div className="fw-row fw-compare-bar">
        <div className="fw-modes" role="group" aria-label="比较内容">
          {(different ? ['图形对比', '指标对比', '脚本对比'] : ['图形对比', '指标对比']).map((label) => (
            <button
              key={label}
              aria-pressed={active === label}
              onClick={() => {
                setSection(label);
                setZoom('');
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="fw-actions">
          {back && (
            <button className="fw-link" disabled={busy} onClick={back.open}>
              回到 {back.version}
            </button>
          )}
          {available.length > 0 && views.length < 4 && (
            <select
              className="fw-add-version"
              aria-label="添加对比版本"
              disabled={busy}
              value=""
              onChange={(e) => {
                setZoom('');
                add(e.target.value);
              }}
            >
              <option disabled value="">
                添加版本
              </option>
              {available.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {r.plan.title}
                </option>
              ))}
            </select>
          )}
          <button className="fw-link" disabled={busy} onClick={close}>
            关闭对比 <ControlIcon name="close" />
          </button>
        </div>
      </div>
      {active === '指标对比' ? (
        <>
          <Overview views={views} />
          <RecordChanges
            views={views}
            pick={(view, keys, add) => {
              setSection('图形对比');
              pick(view, keys, add);
            }}
          />
        </>
      ) : active === '脚本对比' ? (
        <div className="fw-grid fw-code-pair">
          {[current, code].map((d, i) => (
            <div key={d.version!.id}>
              <div className="fw-row">
                {!i ? (
                  <h3>{d.version!.id} · 当前版</h3>
                ) : (
                  <select
                    className="fw-add-version"
                    aria-label="脚本对照版"
                    value={code.version!.id}
                    onChange={(e) => setCodeId(e.target.value)}
                  >
                    {others.map((o) => (
                      <option key={o.version!.id} value={o.version!.id}>
                        {o.version!.id} · 对照版
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <pre>{planSource(d.version!.plan)}</pre>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="fw-row fw-compare-note">
            <small>按原始记录联动 · 各图刻度独立</small>
            {focus && (
              <button className="fw-link" onClick={() => setZoom('')}>
                返回总览
              </button>
            )}
          </div>
          <div className={'fw-grid fw-compare' + (focus ? ' is-zoomed' : '')}>
            {(focus ? [focus] : views).map((d) => {
              const version = d.version!,
                isCurrent = d === current;
              return (
                <section key={version.id} aria-label={'版本 ' + version.id}>
                  <div className="fw-row">
                    <h3>
                      {version.id}
                      {isCurrent && <span>当前</span>}
                    </h3>
                    <small>
                      {version.count} 个对象 · {version.dropped} 条未纳入
                    </small>
                    <div className="fw-actions">
                      <button
                        className="fw-link"
                        aria-label={(focus ? '还原 ' : '放大 ') + version.id}
                        title={focus ? '还原' : '放大查看'}
                        onClick={() => setZoom(focus ? '' : version.id)}
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 20 20"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          aria-hidden="true"
                        >
                          <circle cx="8.5" cy="8.5" r="5.5" />
                          <path d="M13 13l4 4M6 8.5h5" />
                          {!focus && <path d="M8.5 6v5" />}
                        </svg>
                      </button>
                      {!isCurrent && (
                        <button
                          disabled={busy}
                          className="fw-link"
                          aria-label={'移出对比 ' + version.id}
                          title="移出对比"
                          onClick={() => {
                            setZoom('');
                            remove(version.id);
                          }}
                        >
                          <ControlIcon name="close" />
                        </button>
                      )}
                    </div>
                  </div>
                  <InteractivePlot
                    view={d}
                    selected={
                      new Set(
                        d.output!.points.filter((o) => o.records.some((r) => linked.has(r))).map((o) => o.id),
                      )
                    }
                    select={(keys, append) => pick(d, keys, append)}
                  />
                </section>
              );
            })}
            {!focus && views.length === 3 && <RecordChanges views={views} pick={pick} />}
          </div>
        </>
      )}
    </>
  );
}
