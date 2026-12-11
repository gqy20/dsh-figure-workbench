/** Interactive grouped scatter plot. The Host exports the same geometry to SVG. */
import * as React from 'react';
import { layoutFigure } from '../../shared/figure';
import type { Domain, FigureLayout } from '../../shared/figure';
import type {
  FigureSpec,
  GroupStats,
  MarkerShape,
  PrimaryComparison,
  SampleRow,
  SelectedObject,
} from '../../shared/types';

export interface FigureCanvasProps {
  samples: SampleRow[];
  exclude: string[];
  groupOrder: string[];
  groupColors: Record<string, string>;
  figure: FigureSpec;
  groupStats: Record<string, GroupStats>;
  primary: PrimaryComparison | null;
  selected: SelectedObject;
  yDomain?: Domain;
  width?: number;
  height?: number;
  caption?: string;
  tools?: React.ReactNode;
  onClearSelection?: () => void;
  onSelectSample?: (sampleId: string, group: string) => void;
  onSelectGroup?: (group: string) => void;
  onLabelDrag?: (sampleId: string, dx: number, dy: number) => void;
  onLabelNudge?: (sampleId: string, deltaX: number, deltaY: number) => void;
}

interface ShapeProps {
  shape: MarkerShape;
  x: number;
  y: number;
  color: string;
  size?: number;
}

function markerElement(shape: MarkerShape, x: number, y: number, color: string, size = 1): React.ReactElement {
  const r = 5 * size;
  switch (shape) {
    case 'triangle-open':
      return (
        <path
          d={`M ${x} ${y - r * 1.2} L ${x + r * 1.12} ${y + r * 0.84} L ${x - r * 1.12} ${y + r * 0.84} Z`}
          fill="none"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      );
    case 'square':
      return <rect x={x - r * 0.88} y={y - r * 0.88} width={r * 1.76} height={r * 1.76} rx={1} fill={color} />;
    case 'diamond':
      return <path d={`M ${x} ${y - r * 1.2} L ${x + r * 1.2} ${y} L ${x} ${y + r * 1.2} L ${x - r * 1.2} ${y} Z`} fill={color} />;
    case 'circle':
    default:
      return <circle cx={x} cy={y} r={r} fill={color} />;
  }
}

function Marker(props: ShapeProps): React.ReactElement {
  return markerElement(props.shape, props.x, props.y, props.color, props.size ?? 1);
}

const FONT = "system-ui, -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif";
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const INK = '#16181d';
const MUTED = '#5c6270';
const GRID = '#e3e5e9';
const AXIS = '#b9bec8';

export function FigureCanvas(props: FigureCanvasProps): React.ReactElement {
  const {
    samples,
    exclude,
    groupOrder,
    groupColors,
    figure,
    groupStats,
    primary,
    selected,
    yDomain,
    onSelectSample,
    onSelectGroup,
    onLabelDrag,
    onLabelNudge,
  } = props;
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const drag = React.useRef<{ sampleId: string; startX: number; startY: number; baseDx: number; baseDy: number } | null>(null);

  const layout: FigureLayout = React.useMemo(
    () =>
      layoutFigure({
        samples,
        exclude,
        groupOrder,
        groupColors,
        figure,
        groupStats,
        primary,
        yDomain,
        width: props.width,
        height: props.height,
      }),
    [samples, exclude, groupOrder, groupColors, figure, groupStats, primary, yDomain, props.width, props.height],
  );

  React.useEffect(() => {
    if (onLabelDrag === undefined) return undefined;
    const move = (event: PointerEvent): void => {
      const current = drag.current;
      if (current === null || svgRef.current === null) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width === 0) return;
      const scale = layout.width / rect.width;
      const dx = current.baseDx + (event.clientX - current.startX) * scale;
      const dy = current.baseDy + (event.clientY - current.startY) * scale;
      onLabelDrag(current.sampleId, Math.round(dx), Math.round(dy));
    };
    const up = (): void => {
      drag.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [layout.width, onLabelDrag]);

  const selectedSample = selected.kind === 'sample' ? selected.sampleId : undefined;
  const selectedGroup = selected.kind === 'group' ? selected.group : undefined;

  const point = layout.points.find(item => item.sampleId === selectedSample && !item.excluded);
  const groupAnchor = layout.groups.find(item => item.group === selectedGroup);
  const anchor = point ?? (groupAnchor ? { x: groupAnchor.center, y: layout.plot.y + layout.plot.height } : null);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      props.onClearSelection?.();
      return;
    }
    if (!event.altKey || selectedSample === undefined || onLabelNudge === undefined) return;
    const step = event.shiftKey ? 8 : 2;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      onLabelNudge(selectedSample, -step, 0);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      onLabelNudge(selectedSample, step, 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      onLabelNudge(selectedSample, 0, -step);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      onLabelNudge(selectedSample, 0, step);
    }
  };

  const startDrag = (event: React.PointerEvent<SVGTextElement>, label: FigureLayout['labels'][number]): void => {
    if (onLabelDrag === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    drag.current = {
      sampleId: label.sampleId,
      startX: event.clientX,
      startY: event.clientY,
      baseDx: label.dx,
      baseDy: label.dy,
    };
  };

  return (
    <div className="dshfw-figure" onKeyDown={onKeyDown}>
      <svg
        ref={svgRef}
        onClick={event => {
          if (!(event.target as Element).closest('[role="button"], .dshfw-label-text')) props.onClearSelection?.();
        }}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 52 ${layout.width} ${layout.height - 52}`}
        role="group"
        aria-label={props.caption ?? '分组散点图'}
      >
        <rect width={layout.width} height={layout.height} fill="#ffffff" />
        <text x={layout.plot.x + layout.plot.width} y={layout.plot.y - 18} textAnchor="end" fontFamily={FONT} fontSize={14} fontWeight={600} fill={INK}>
          {layout.headline.comparison}{primary === null ? '' : `  p = ${layout.headline.p}`}
          <title>{layout.headline.note ?? layout.headline.n}</title>
        </text>

        {layout.yTicks.map((tick) => (
          <g key={`tick-${tick.value}`}>
            <line x1={layout.plot.x - 4} y1={tick.y} x2={layout.plot.x} y2={tick.y} stroke={AXIS} strokeWidth={1} />
            <text x={layout.plot.x - 10} y={tick.y + 3.5} textAnchor="end" fontFamily={MONO} fontSize={10.5} fill={MUTED}>
              {tick.label}
            </text>
          </g>
        ))}
        <line x1={layout.plot.x} y1={layout.plot.y + layout.plot.height} x2={layout.plot.x + layout.plot.width} y2={layout.plot.y + layout.plot.height} stroke={AXIS} />

        {layout.groups.map((group) => {
          const active = selectedGroup === group.group;
          const slot = layout.plot.width / Math.max(1, layout.groups.length);
          const maxChars = Math.max(2, Math.floor((slot - 22) / 12));
          const name = group.group.length > maxChars ? group.group.slice(0, maxChars - 1) + '…' : group.group;
          const labelWidth = Math.min(slot, Math.max(42, name.length * 13 + 26));
          const y = layout.plot.y + layout.plot.height;
          return (
            <g key={group.group} className={onSelectGroup ? `dshfw-legend-item${active ? ' is-selected' : ''}` : ''}
              role={onSelectGroup ? 'button' : undefined} tabIndex={onSelectGroup ? 0 : undefined}
              aria-label={`分组 ${group.group}，n=${group.n}`} aria-pressed={onSelectGroup ? active : undefined}
              onClick={() => onSelectGroup?.(group.group)}
              onKeyDown={event => {
                if (onSelectGroup && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  onSelectGroup(group.group);
                }
              }}>
              <title>{group.group}</title>
              <rect className="dshfw-legend-bg" x={group.center - labelWidth / 2} y={y + 5} width={labelWidth} height={24} rx={6} />
              <Marker shape={group.shape} x={group.center - labelWidth / 2 + 10} y={y + 17} color={group.color} size={0.8} />
              <text x={group.center + 7} y={y + 22} textAnchor="middle" fontFamily={FONT} fontSize={13} fill={INK}>{name}</text>
              <text x={group.center} y={y + 43} textAnchor="middle" fontFamily={MONO} fontSize={11} fill={MUTED}>n={group.n}</text>
            </g>
          );
        })}

        {layout.labels.map((label) => (
          <g key={`label-${label.sampleId}`}>
            {Math.abs(label.dx) > 2 || Math.abs(label.dy) > 2 ? (
              <line x1={label.pointX} y1={label.pointY} x2={label.x} y2={label.y} stroke={MUTED} strokeWidth={0.8} strokeDasharray="2 2" />
            ) : null}
            <text
              className="dshfw-label-text"
              x={label.x}
              y={label.y}
              fontFamily={FONT}
              fontSize={11}
              fill={INK}
              stroke="#ffffff"
              strokeWidth={3}
              paintOrder="stroke"
              onPointerDown={(event) => startDrag(event, label)}
              aria-label={`样本 ${label.sampleId} 的标注，可拖动`}
            >
              {label.text}
            </text>
          </g>
        ))}

        {layout.points.map((point) => {
          const isSelected = selectedSample === point.sampleId;
          if (point.excluded) return null;
          const label = `${point.sampleId}，${point.group} 组，数值 ${point.value}${point.excluded ? '，已排除' : ''}`;
          return (
            <g
              key={point.sampleId}
              className={onSelectSample ? 'dshfw-hit' : ''}
              role={onSelectSample ? 'button' : undefined}
              tabIndex={onSelectSample ? 0 : undefined}
              aria-label={label}
              aria-pressed={isSelected}
              onClick={() => onSelectSample?.(point.sampleId, point.group)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectSample?.(point.sampleId, point.group);
                }
              }}
            >
              {point.excluded ? null : (
                <>
                  <circle cx={point.x} cy={point.y} r={12} fill="rgba(0,0,0,0)" pointerEvents="all" />
                  <circle className="dshfw-focus-ring" cx={point.x} cy={point.y} r={9} />
                  {isSelected ? <circle cx={point.x} cy={point.y} r={8.5} fill="none" stroke="#111827" strokeWidth={2} /> : null}
                  {isSelected && !figure.annotations[point.sampleId] && !props.tools ? <text x={point.x + 13} y={point.y + 4} fontFamily={FONT} fontSize={12} fill={INK} stroke="white" strokeWidth={3} paintOrder="stroke">{point.sampleId}</text> : null}
                  <Marker shape={point.shape} x={point.x} y={point.y} color={point.color} />
                </>
              )}
            </g>
          );
        })}

        {layout.marginal === null ? null : (
          <g>
            <text
              x={layout.marginal.x + layout.marginal.width / 2}
              y={layout.marginal.y - 24}
              textAnchor="middle"
              fontFamily={FONT}
              fontSize={10}
              fill={MUTED}
            >
              {layout.marginal.show === 'density' ? '边际分布（按组 · 密度）' : '边际分布（按组 · 计数）'}
            </text>
            {layout.marginal.groups.map((panel) => (
              <g key={`marginal-${panel.group}`}>
                <text x={panel.x + panel.width / 2} y={layout.marginal!.y - 8} textAnchor="middle" fontFamily={FONT} fontSize={9.5} fill={MUTED}>
                  {panel.group.length > 6 ? `${panel.group.slice(0, 5)}…` : panel.group}
                </text>
                <rect x={panel.x} y={layout.marginal!.y} width={panel.width} height={layout.marginal!.height} fill="#ffffff" stroke={GRID} />
                {panel.bars.map((bar) => (
                  <rect
                    key={`${panel.group}-${bar.from}`}
                    x={bar.x}
                    y={bar.y}
                    width={Math.max(0, bar.width)}
                    height={Math.max(0, bar.height)}
                    fill={panel.color}
                    fillOpacity={0.28}
                    stroke={panel.color}
                    strokeOpacity={0.65}
                  />
                ))}
              </g>
            ))}
          </g>
        )}
      </svg>
      {props.tools && anchor ? <div className="dshfw-context-anchor" key={selectedSample ?? selectedGroup} style={{
        left: `clamp(min(108px, 50%), ${anchor.x / layout.width * 100}%, max(50%, calc(100% - 108px)))`,
        top: `${(anchor.y - 52) / (layout.height - 52) * 100}%`,
        transform: point && anchor.y < layout.plot.y + 40 ? 'translate(-50%, 12px)' : 'translate(-50%, calc(-100% - 12px))',
      }}>{props.tools}</div> : null}
    </div>
  );
}
