import * as React from 'react';
import type { Bounds, Caption, Point, View } from '../../shared/research';

export const captionLabels = { title: '标题', xlabel: '横轴名称', ylabel: '纵轴名称' };
type Position = { x: number; y: number };
type Props = {
  view: View;
  selected: Set<string>;
  select: (ids: string[], add: boolean) => void;
  brush?: boolean;
  edit?: (field: Caption | 'series', series?: string) => void;
  onBrushEnd?: () => void;
};

function style([x, y, w, h]: Bounds) {
  return { left: x + '%', top: y + '%', width: w + '%', height: h + '%' };
}

export function InteractivePlot({ view, selected, select, brush, edit, onBrushEnd }: Props) {
  const pts = view.output!.points;
  const lines = React.useMemo(() => {
    const series = new Map<string, Point[]>();
    if (view.version?.plan.kind === 'line')
      for (const p of pts) {
        if (!series.has(p.series)) series.set(p.series, []);
        series.get(p.series)!.push(p);
      }
    for (const line of series.values()) line.sort((a, b) => a.left - b.left || b.top - a.top);
    return [...series].filter(([, line]) => line.length > 1);
  }, [pts, view.version]);

  const start = React.useRef<Position | null>(null);
  const [box, setBox] = React.useState<Bounds>();
  const pos = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const percent = (v: number) => Math.min(100, Math.max(0, 100 * v));
    return { x: percent((e.clientX - r.left) / r.width), y: percent((e.clientY - r.top) / r.height) };
  };
  function reset() {
    start.current = null;
    setBox(undefined);
  }
  function pickSeries(name: string, add: boolean) {
    const ids = pts.filter((p) => p.series === name).map((p) => p.id);
    if (!ids.length) return;
    select(ids, add);
    if (!add && edit) edit('series', name);
  }
  const regions = view.output!.regions ?? [];
  return (
    <div
      className={'fw-plot' + (brush ? ' is-brushing' : '')}
      onPointerDown={(e) => {
        if (e.button !== 0 || (!brush && e.target !== e.currentTarget)) return;
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = pos(e);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const { x, y } = pos(e),
          a = start.current;
        setBox([Math.min(x, a.x), Math.min(y, a.y), Math.abs(x - a.x), Math.abs(y - a.y)]);
      }}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
      onPointerUp={(e) => {
        if (!start.current) return;
        const { x, y } = pos(e),
          a = start.current;
        const x1 = Math.min(a.x, x),
          x2 = Math.max(a.x, x),
          y1 = Math.min(a.y, y),
          y2 = Math.max(a.y, y);
        const ids =
          x2 - x1 < 0.5 && y2 - y1 < 0.5
            ? []
            : pts
                .filter((p) => {
                  const b = p.bounds;
                  return b
                    ? b[0] < x2 && b[0] + b[2] > x1 && b[1] < y2 && b[1] + b[3] > y1
                    : p.left >= x1 && p.left <= x2 && p.top >= y1 && p.top <= y2;
                })
                .map((p) => p.id);
        select(ids, e.shiftKey);
        reset();
        onBrushEnd?.();
      }}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          reset();
          if (!brush) select([], false);
          onBrushEnd?.();
          e.stopPropagation();
        }
      }}
    >
      <img
        onLoad={({ currentTarget: img }) => {
          if (img.naturalHeight)
            img.parentElement?.style.setProperty('--fw-aspect', String(img.naturalWidth / img.naturalHeight));
        }}
        draggable={false}
        alt={view.version?.plan.title}
        src={'data:image/svg+xml;base64,' + view.svg}
      />
      {!!lines.length && (
        <svg className="fw-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {lines.map(([name, line]) => (
            <polyline
              key={name}
              points={line.map((p) => p.left + ',' + p.top).join(' ')}
              vectorEffect="non-scaling-stroke"
              onClick={(e) => pickSeries(name, e.shiftKey)}
            >
              <title>选择系列 {name}</title>
            </polyline>
          ))}
        </svg>
      )}
      {pts.map((p) => {
        const rect = p.bounds;
        const row = p.records.length === 1 ? view.output!.rows[p.records[0] - 1] : undefined;
        const label = [row?.raw.sample_id || p.id, p.series, p.x, p.y, p.records.length + ' 条来源']
          .filter((i) => i !== '')
          .join(' · ');
        return (
          <button
            className={'fw-target' + (rect ? ' is-area' : '')}
            key={p.id}
            style={rect ? style(rect) : { left: p.left + '%', top: p.top + '%' }}
            title={label}
            aria-label={label}
            aria-pressed={selected.has(p.id)}
            onClick={(e) => select([p.id], e.shiftKey)}
          />
        );
      })}
      {regions.map(({ role, bounds, series }, i) => {
        if (role !== 'series' && !edit) return null;
        const label = role === 'series' ? '选择系列 ' + series : '修改' + captionLabels[role];
        return (
          <button
            key={i}
            className="fw-region"
            style={style(bounds)}
            aria-label={label}
            title={label}
            onClick={(e) => (role === 'series' ? pickSeries(series ?? '', e.shiftKey) : edit?.(role))}
          />
        );
      })}
      {box && <div className="fw-brush" style={style(box)} />}
    </div>
  );
}
