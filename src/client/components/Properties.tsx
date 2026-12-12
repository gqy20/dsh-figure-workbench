import * as React from 'react';
import { ControlIcon } from './ControlIcon';
import type { Caption, Plan, Point, View } from '../../shared/research';
import { captionLabels } from './InteractivePlot';

export function Properties({
  view,
  plan,
  field,
  series,
  edit,
  execute,
  dirty,
  discard,
  disabled,
}: {
  view: View;
  plan: Plan;
  field?: Caption | 'series';
  series?: string;
  edit: (patch: Partial<Plan>) => void;
  execute: React.ReactNode;
  dirty: boolean;
  discard: () => void;
  disabled: boolean;
}) {
  const names = [...new Set(view.output!.points.map((p) => p.series))];
  const colors = view.output!.palette;
  const fields = React.useRef<HTMLFieldSetElement>(null);
  React.useEffect(() => {
    if (!field) return;
    const key = field === 'series' ? 'color-' + names.indexOf(series ?? '') : field;
    const input = fields.current?.querySelector<HTMLInputElement>('[name="' + key + '"]');
    input?.focus();
    if (input?.type === 'text') input.select();
  }, [field, series]);
  return (
    <fieldset className="fw-props" ref={fields} disabled={disabled}>
      <h3>图形文字</h3>
      {(Object.keys(captionLabels) as Caption[]).map((k) => (
        <label key={k}>
          {captionLabels[k]}
          <input
            type="text"
            name={k}
            maxLength={k === 'title' ? 160 : 128}
            value={plan[k]}
            onChange={(e) => edit({ [k]: e.target.value })}
          />
        </label>
      ))}
      {plan.kind !== 'heatmap' && colors && (
        <>
          <h3>系列颜色</h3>
          {names.map((name, i) => (
            <label className={'fw-palette' + (series === name ? ' is-active' : '')} key={name}>
              <input
                type="color"
                name={'color-' + i}
                aria-label={'系列颜色 ' + name}
                value={plan.colors?.length ? plan.colors[i % plan.colors.length] : colors[i]}
                onChange={(e) => {
                  const next = colors.map((c, j) =>
                    plan.colors?.length ? plan.colors[j % plan.colors.length] : c,
                  );
                  next[i] = e.target.value;
                  edit({ colors: next });
                }}
              />
              <span>{name || '未分组'}</span>
              <small>{view.output!.points.filter((p) => p.series === name).length} 个对象</small>
            </label>
          ))}
        </>
      )}
      <p>
        {dirty
          ? '应用修改后生成新版本，当前图形保留。'
          : '修改显示文字或颜色会生成新版本，原始字段和数值保持不变。'}
      </p>
      {dirty && (
        <div className="fw-row">
          <button className="dshfw-btn" onClick={discard}>
            放弃全部修改
          </button>
          {execute}
        </div>
      )}
    </fieldset>
  );
}

export function SelectedList({
  points,
  view,
  select,
  toggle,
  locate,
}: {
  points: Point[];
  view: View;
  select: (id: string) => void;
  locate: () => void;
  toggle: (id: string) => void;
}) {
  const [limit, setLimit] = React.useState(30);
  return (
    <>
      <div className="fw-row">
        <h3>已选 {points.length} 个对象</h3>
        <button className="fw-link" onClick={locate}>
          定位原表
        </button>
      </div>
      <div className="fw-picks">
        {points.slice(0, limit).map((p) => {
          const name = (p.records.length === 1 && view.output!.rows[p.records[0] - 1].raw.sample_id) || p.id;
          return (
            <div key={p.id}>
              <button onClick={() => select(p.id)}>
                <b>{name}</b>
                <span>{[p.series, p.x].filter((x) => x !== '').join(' · ')}</span>
                <strong>{p.y}</strong>
              </button>
              <button className="fw-remove" aria-label={'移除 ' + name} onClick={() => toggle(p.id)}>
                <ControlIcon name="close" />
              </button>
            </div>
          );
        })}
      </div>
      {limit < points.length && (
        <button className="dshfw-btn" onClick={() => setLimit(limit + 30)}>
          显示更多
        </button>
      )}
    </>
  );
}
