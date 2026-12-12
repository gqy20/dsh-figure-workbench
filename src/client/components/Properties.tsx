import * as React from 'react';
import { markerFor } from '../../shared/figure';
import type { MarkerShape } from '../../shared/types';
import { ControlIcon } from './ControlIcon';
import type { Caption, Plan, Point, View } from '../../shared/research';
import { captionLabels } from './InteractivePlot';

export function Properties({
  view,
  plan,
  field,
  series,
  sampleId,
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
  sampleId?: string;
  edit: (patch: Partial<Plan>) => void;
  execute: React.ReactNode;
  dirty: boolean;
  discard: () => void;
  disabled: boolean;
}) {
  const task = plan.welch;
  const names = view.output?.receipt?.groupOrder ?? [...new Set(view.output!.points.map((p) => p.series))];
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
      {task && sampleId && (
        <label>
          {sampleId} 标注
          <input
            type="text"
            aria-label="样本标注"
            placeholder="输入文字后可在图上拖动"
            maxLength={60}
            value={task.appearance?.annotations?.[sampleId] ?? ''}
            onChange={(e) => {
              const annotations = { ...task.appearance?.annotations };
              if (e.target.value.trim()) annotations[sampleId] = e.target.value;
              else delete annotations[sampleId];
              edit({ welch: { ...task, appearance: { ...task.appearance, annotations } } });
            }}
          />
        </label>
      )}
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
          <h3>{task ? '分组样式' : '系列颜色'}</h3>
          {names.map((name, i) => (
            <div className={'fw-palette' + (series === name ? ' is-active' : '')} key={name}>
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
              {task && (
                <select
                  aria-label={name + ' 组点形'}
                  value={task.appearance?.markers?.[name] ?? markerFor(i)}
                  onChange={(e) =>
                    edit({
                      welch: {
                        ...task,
                        appearance: {
                          ...task.appearance,
                          markers: { ...task.appearance?.markers, [name]: e.target.value as MarkerShape },
                        },
                      },
                    })
                  }
                >
                  <option value="circle">圆形</option>
                  <option value="triangle-open">三角</option>
                  <option value="square">方形</option>
                  <option value="diamond">菱形</option>
                </select>
              )}
            </div>
          ))}
        </>
      )}
      <p>
        {dirty ? '应用修改后生成新版本，当前图形保留。' : '修改外观会生成新版本，原始字段和数值保持不变。'}
      </p>
      {dirty && (
        <div className="fw-row fw-apply">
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
          const name =
            (p.records.length === 1 &&
              view.output!.rows[p.records[0] - 1].raw[
                view.version?.evidenceMapping?.sampleId ?? 'sample_id'
              ]) ||
            p.id;
          return (
            <div key={p.id}>
              <button onClick={() => select(p.id)}>
                <b>{name}</b>
                <span>{[...new Set([p.series, p.x])].filter((x) => x !== '').join(' · ')}</span>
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
