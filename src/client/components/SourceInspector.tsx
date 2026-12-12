import * as React from 'react';
import { ControlIcon } from './ControlIcon';
import type { Point, RecordRow, View } from '../../shared/research';

export function SourceName({ name, sheet, row }: { name: string; sheet?: string; row?: number }) {
  return (
    <div className="fw-source-name">
      <svg
        viewBox="0 0 20 20"
        width="17"
        height="17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2.5" y="3" width="15" height="14" rx="2" />
        <path d="M3 8h14M3 12.5h14M8 8v9" />
      </svg>
      <span>
        {name}
        {sheet && ' / ' + sheet}
      </span>
      {row !== undefined && <small>第 {row} 条</small>}
    </div>
  );
}

function Stepper({
  label,
  index,
  count,
  go,
}: {
  label: string;
  index: number;
  count: number;
  go: (next: number) => void;
}) {
  const [draft, setDraft] = React.useState<string>();
  React.useEffect(() => setDraft(undefined), [index, count]);
  const commit = () => {
    const n = Number(draft);
    if (Number.isInteger(n) && n > 0 && n <= count && n !== index + 1) go(n - 1);
    setDraft(undefined);
  };
  return (
    <div className="fw-stepper">
      <button aria-label={'上一个' + label} disabled={index < 1} onClick={() => go(index - 1)}>
        <ControlIcon name="back" />
      </button>
      <input
        aria-label={label + '序号'}
        title="输入序号后按回车跳转"
        inputMode="numeric"
        maxLength={String(count).length}
        value={draft ?? (index < 0 ? '' : String(index + 1))}
        placeholder="—"
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(undefined);
          }
        }}
      />
      <span>/ {count}</span>
      <button aria-label={'下一个' + label} disabled={index >= count - 1} onClick={() => go(index + 1)}>
        <ControlIcon name="next" />
      </button>
    </div>
  );
}

function Fields({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="fw-fields">
      {items.map(([key, value], i) => (
        <div key={i}>
          <dt>{key}</dt>
          <dd>{value === '' ? <span>（空）</span> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Focus = { record?: number; focusRow: (id: number) => void; locate: () => void };
function SourceLocation({ chosen, view, record }: { chosen: Point; view: View; record?: number }) {
  const current = Math.max(0, chosen.records.indexOf(record ?? 0));
  const row = view.output!.rows[chosen.records[current] - 1];
  return <SourceName name={view.project!.files[row.file].name} sheet={row.sheet} row={row.row} />;
}
function CleanedFields({ row }: { row: RecordRow }) {
  const changes = Object.entries(row.cleaned ?? {}).filter(
    ([k, value]) => String(value ?? '') !== row.raw[k],
  );
  return (
    <>
      {changes.length > 0 && (
        <div className="fw-clean-diff">
          <div className="fw-row fw-section-heading">
            <h3>清洗后</h3>
          </div>
          <Fields items={changes.map(([k, value]) => [k, String(value ?? '—')])} />
        </div>
      )}
    </>
  );
}
function SourceRecord({ view, chosen, record, focusRow, locate }: { view: View; chosen: Point } & Focus) {
  const current = Math.max(0, chosen.records.indexOf(record ?? 0));
  const row = view.output!.rows[chosen.records[current] - 1];
  const plan = view.version!.plan;
  const multi = chosen.records.length > 1;
  const stats = view.output?.receipt?.groupStats[chosen.series];
  return (
    <>
      <div className="fw-source-grid">
        <section className="fw-record">
          <div className="fw-row fw-section-heading">
            <h3>原始记录</h3>
            <button className="fw-link" onClick={locate}>
              定位原表
            </button>
          </div>

          {multi && (
            <Stepper
              label="来源"
              count={chosen.records.length}
              index={current}
              go={(i) => focusRow(chosen.records[i])}
            />
          )}
          <Fields items={Object.entries(row.raw)} />
        </section>
        <section>
          <CleanedFields row={row} />
          <div className="fw-row fw-section-heading">
            <h3>{stats ? chosen.series + ' 组参照' : '绘图值'}</h3>
          </div>
          <Fields
            items={
              stats
                ? [
                    ['纳入样本', stats.n],
                    ['组均值', stats.mean ?? '—'],
                    ['与均值之差', stats.mean == null ? '—' : Number((chosen.y - stats.mean).toPrecision(5))],
                  ]
                : [
                    ...(chosen.series && chosen.series !== chosen.x
                      ? [['系列', chosen.series] as [string, string]]
                      : []),
                    [plan.xlabel || '横坐标', chosen.x],
                    [plan.kind === 'heatmap' ? '色阶值' : plan.ylabel || '纵坐标', chosen.y],
                  ]
            }
          />
        </section>
      </div>
      {(plan.reduce || view.output?.grouped) && (
        <>
          <h3>聚合计算</h3>
          <small>
            共 {chosen.records.length} 条输入，当前记录的值为 {row.mapped?.y}
          </small>
          <pre>{plan.reduce || 'analysis.py · aggregate(ys, x, series)'}</pre>
        </>
      )}
    </>
  );
}

export function UnmatchedRecords({ view, ids }: { view: View; ids: number[] }) {
  const [index, setIndex] = React.useState(0);
  const row = view.output!.rows[ids[index] - 1];
  const reason = view.output!.dropped.find((d) => d.id === row.id)?.reason;
  return (
    <>
      <div className="fw-row fw-section-heading">
        <h3>{view.version!.id} 未纳入</h3>
        {ids.length > 1 && <Stepper label="未纳入来源" count={ids.length} index={index} go={setIndex} />}
      </div>
      <section className="fw-record">
        <SourceName name={view.project!.files[row.file].name} sheet={row.sheet} row={row.row} />
        <Fields items={Object.entries(row.raw)} />
        <CleanedFields row={row} />
      </section>
      <p className="fw-omitted">{reason || '当前版本没有对应的图形对象。'}</p>
    </>
  );
}

export function SourceInspector({
  view,
  chosen,
  select,
  comparing,
  base,
  ...focus
}: {
  view: View;
  chosen?: Point;
  comparing: boolean;
  base?: View;
  select: (id: string) => void;
} & Focus) {
  const points = view.output?.points ?? [];
  const index = chosen ? points.indexOf(chosen) : -1;
  const before = base?.output?.receipt,
    after = view.output?.receipt;
  const trial = view.version?.plan.exclusions?.at(-1);
  if (
    !chosen &&
    base &&
    trial &&
    trial.records.length &&
    view.version?.plan.exclusions?.length !== (base.version?.plan.exclusions?.length ?? 0)
  ) {
    return (
      <div className="fw-trial-summary">
        <h3>
          排除试算 · {base.version?.id} → {view.version?.id}
        </h3>
        <p>
          {trial.samples?.join('、') ?? trial.records.map((n) => '#' + n).join('、')}　{trial.reason}
        </p>
        <Fields
          items={[
            [
              '纳入记录',
              base.output!.rows.length -
                base.output!.dropped.length +
                ' → ' +
                (view.output!.rows.length - view.output!.dropped.length),
            ],
            ...(!before || !after
              ? []
              : before.groupOrder.map(
                  (g) =>
                    [g + ' 组', before.groupStats[g].n + ' → ' + (after.groupStats[g]?.n ?? '—')] as [
                      string,
                      string,
                    ],
                )),
            ...(before?.primary && after?.primary
              ? [
                  [
                    before.primary.key + ' · p',
                    (before.primary.p ?? '—') + ' → ' + (after.primary.p ?? '—'),
                  ] as [string, string],
                ]
              : []),
          ]}
        />
        <p>试算保留原版，正式导出前仍需复核。</p>
      </div>
    );
  }
  return (
    <>
      <div className="fw-row fw-object-line">
        {chosen && <SourceLocation chosen={chosen} view={view} record={focus.record} />}
        {!chosen && <span>浏览图中数据</span>}
        <Stepper label="图形对象" count={points.length} index={index} go={(i) => select(points[i].id)} />
      </div>
      {chosen ? (
        <SourceRecord {...focus} key={chosen.id} view={view} chosen={chosen} />
      ) : (
        <p className="fw-source-help">
          {comparing
            ? '点选任一图中的数据，查看它在当前版的来源。'
            : '点击数据查看来源，按住 Shift 多选。点击标题、轴名或图例修改属性。'}
        </p>
      )}
    </>
  );
}

type LinkProps = {
  cleaned?: boolean;
  mapped?: boolean;
  marked?: Set<number>;
  jump?: (id: number) => void;
  target?: number;
};
export function RecordTable({
  rows,
  view,
  reason,
  mapped,
  cleaned,
  marked,
  jump,
  target,
}: {
  rows: RecordRow[];
  view: View;
  reason?: Map<number, string>;
} & LinkProps) {
  const anchor = React.useRef<HTMLTableRowElement>(null);
  React.useLayoutEffect(() => {
    anchor.current?.scrollIntoView({ block: 'nearest' });
  }, [target]);
  const columns = mapped
    ? []
    : [...new Set(rows.flatMap((row) => Object.keys(cleaned ? row.cleaned ?? {} : row.raw)))];
  const sources = view.project!.files;
  return (
    <div
      className="fw-table-wrap"
      tabIndex={0}
      role="region"
      aria-label={reason ? '未纳入明细' : mapped ? '转换结果表' : '原始数据表'}
    >
      <table className="fw-data-table">
        <thead>
          <tr>
            <th>编号</th>
            {reason && <th>未纳入原因</th>}
            <th>原始位置</th>
            {columns.map((key) => (
              <th key={key}>{key}</th>
            ))}
            {mapped && (
              <>
                <th>系列</th>
                <th>横坐标</th>
                <th>绘图数值</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              ref={target === row.id ? anchor : undefined}
              className={marked?.has(row.id) ? 'is-linked' : ''}
              onClick={jump && row.mapped ? () => jump(row.id) : undefined}
            >
              <th scope="row">
                {jump && row.mapped ? (
                  <button className="fw-link" title="在图中定位" aria-label={'在图中定位记录 ' + row.id}>
                    #{row.id}
                  </button>
                ) : (
                  '#' + row.id
                )}
              </th>
              {reason && <td>{reason.get(row.id)}</td>}
              <td>
                {sources.length > 1 && sources[row.file].name + ' '}
                {row.sheet && row.sheet + ' · '}第 {row.row} 条
              </td>
              {columns.map((key) =>
                cleaned ? (
                  <td
                    key={key}
                    className={String(row.cleaned?.[key] ?? '') !== row.raw[key] ? 'fw-changed' : ''}
                    title={
                      Object.hasOwn(row.raw, key) ? '原始值 · ' + (row.raw[key] || '（空）') : '新增字段'
                    }
                  >
                    {String(row.cleaned?.[key] ?? '—')}
                  </td>
                ) : (
                  <td key={key}>{!Object.hasOwn(row.raw, key) ? '—' : row.raw[key] || '（空）'}</td>
                ),
              )}
              {mapped &&
                (row.mapped ? (
                  <>
                    <td>{row.mapped.series || '—'}</td>
                    <td>{row.mapped.x}</td>
                    <td>{row.mapped.y}</td>
                  </>
                ) : (
                  <td colSpan={3}>未纳入</td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DataRecords({
  view,
  dropped = false,
  ...links
}: { view: View; dropped?: boolean } & LinkProps) {
  const [page, setPage] = React.useState(Math.floor(((links.target ?? 1) - 1) / 15));
  React.useEffect(() => {
    if (links.target) setPage(Math.floor((links.target - 1) / 15));
  }, [links.target]);
  const output = view.output!;
  const total = dropped ? output.dropped.length : output.rows.length;
  const start = page * 15;
  const slice = dropped ? output.dropped.slice(start, start + 15) : [];
  const rows = dropped ? slice.map((d) => output.rows[d.id - 1]) : output.rows.slice(start, start + 15);
  return (
    <>
      <div className="fw-row fw-section-heading">
        <span>
          {view.project!.files.length === 1
            ? view.project!.files[0].name
            : view.project!.files.length + ' 个文件'}{' '}
          · {total} 条{dropped ? '未纳入' : '记录'}
        </span>
        {total > 15 && (
          <Stepper
            label={dropped ? '未纳入分页' : '记录分页'}
            index={page}
            count={Math.ceil(total / 15)}
            go={setPage}
          />
        )}
      </div>
      <RecordTable
        key={page}
        {...links}
        view={view}
        rows={rows}
        reason={dropped ? new Map(slice.map((d) => [d.id, d.reason])) : undefined}
      />
    </>
  );
}
