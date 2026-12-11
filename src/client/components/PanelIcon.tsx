import * as React from 'react';

export interface PanelIconProps {
  readonly size?: number;
  readonly active?: boolean;
}

/** Sidebar glyph: axes with three grouped markers and a label tick. */
export function PanelIcon(props: PanelIconProps): React.ReactElement {
  const size = props.size ?? 18;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M4.2 4.2v15.1h15.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8.6" cy="14.6" r="1.55" fill="currentColor" />
      <rect x="11.7" y="9.6" width="3" height="3" rx="0.5" fill="currentColor" />
      <path d="M18.9 6.9l1.5 2.6h-3z" fill="currentColor" />
      <path d="M16.9 12.7v3.2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}
