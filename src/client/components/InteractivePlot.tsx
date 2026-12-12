import * as React from 'react';
import { renderFigureSvg, type LayoutLabel } from '../../shared/figure';
import {
  welchLayout,
  type Plan,
  type Bounds,
  type Caption,
  type Point,
  type View,
} from '../../shared/research';

export const captionLabels = { title: '标题', xlabel: '横轴名称', ylabel: '纵轴名称' };
type Position = { x: number; y: number };
type Props = {
  view: View;
  draft?: Plan;
  onMove?: (id: string, offset: { dx: number; dy: number }) => void;
  selected: Set<string>;
  select: (ids: string[], add: boolean) => void;
  brush?: boolean;
  edit?: (field: Caption | 'series', series?: string) => void;
  onBrushEnd?: () => void;
};

function style([x, y, w, h]: Bounds) {
  return { left: x + '%', top: y + '%', width: w + '%', height: h + '%' };
}

export function InteractivePlot({ view, selected, select, brush, edit, onBrushEnd, draft, onMove }: Props) {
  const preview = React.useMemo(() => {
    if (!draft?.welch || !view.output?.receipt) return;
    const { layout, options } = welchLayout(draft, view.output.receipt);
    return {
      layout,
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderFigureSvg({ layout, ...options })),
    };
  }, [draft, view.output]);
  const drag = React.useRef<{ x: number; y: number; label: LayoutLabel } | undefined>(undefined);
  function move(label: LayoutLabel, dx: number, dy: number) {
    if (!preview) return;
    const { width, height } = preview.layout;
    const maxX = width - label.pointX - Math.min(180, label.text.length * 13);
    onMove?.(label.sampleId, {
      dx: Math.max(-240, Math.min(240, Math.round(Math.max(4 - label.pointX, Math.min(maxX, dx))))),
      dy: Math.max(
        -200,
        Math.min(200, Math.round(Math.max(16 - label.pointY, Math.min(height - label.pointY - 6, dy)))),
      ),
    });
  }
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
        src={preview?.src ?? 'data:image/svg+xml;base64,' + view.svg}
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
        const label = [
          row?.raw[
            view.version?.evidenceMapping?.sampleId ??
              view.project?.policy.study?.task.mapping.sampleId ??
              'sample_id'
          ] || p.id,
          p.series,
          p.x === p.series ? '' : p.x,
          p.y,
          p.records.length + ' 条来源',
        ]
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
      {preview &&
        onMove &&
        preview.layout.labels.map((label) => {
          const { width, height } = preview.layout;
          return (
            <button
              type="button"
              className="fw-label-move"
              key={'label:' + label.sampleId}
              aria-label={'移动标注 ' + label.sampleId}
              title="拖动标注，或用方向键微调"
              style={style([
                (100 * label.x) / width,
                (100 * (label.y - 14)) / height,
                (100 * Math.min(180, Math.max(22, label.text.length * 13))) / width,
                1800 / height,
              ])}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { x: e.clientX, y: e.clientY, label };
              }}
              onLostPointerCapture={() => {
                drag.current = undefined;
              }}
              onPointerMove={(e) => {
                const start = drag.current;
                if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const box = e.currentTarget.parentElement!.getBoundingClientRect();
                move(
                  start.label,
                  start.label.dx + ((e.clientX - start.x) * width) / box.width,
                  start.label.dy + ((e.clientY - start.y) * height) / box.height,
                );
              }}
              onKeyDown={(e) => {
                const i = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key);
                if (i < 0) return;
                e.preventDefault();
                move(label, label.dx + [-1, 1, 0, 0][i], label.dy + [0, 0, -1, 1][i]);
              }}
            />
          );
        })}
      {box && <div className="fw-brush" style={style(box)} />}
    </div>
  );
}
