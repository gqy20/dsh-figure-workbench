import * as React from 'react';

const strokes = {
  close: 'M5 5l10 10M15 5L5 15',
  back: 'M12.5 5l-5 5 5 5',
  next: 'M7.5 5l5 5-5 5',
  forward: 'M3 10h14m-6-6 6 6-6 6',
  send: 'M10 17V3m-6 6 6-6 6 6',
};

export function ControlIcon({ name, size = 16 }: { name: keyof typeof strokes | 'stop'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      {name === 'stop' ? (
        <rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" />
      ) : (
        <path
          d={strokes[name]}
          stroke="currentColor"
          strokeWidth={name === 'send' ? 2 : 1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
