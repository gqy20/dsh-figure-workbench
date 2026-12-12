import * as React from 'react';
import type { MarkerShape } from '../../shared/types';

interface ShapeProps {
  shape: MarkerShape;
  x: number;
  y: number;
  color: string;
  size?: number;
}

export function Marker({ shape, x, y, color, size = 1 }: ShapeProps): React.ReactElement {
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
      return (
        <path
          d={`M ${x} ${y - r * 1.2} L ${x + r * 1.2} ${y} L ${x} ${y + r * 1.2} L ${x - r * 1.2} ${y} Z`}
          fill={color}
        />
      );
    case 'circle':
    default:
      return <circle cx={x} cy={y} r={r} fill={color} />;
  }
}
