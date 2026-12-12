import * as React from 'react';

const strokes = {
  upload: 'M10 13V3m-4 4 4-4 4 4M3 12v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4',
  download: 'M10 2v11m-4-4 4 4 4-4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3',
  link: 'M8 6L10 4a4.25 4.25 0 0 1 6 6l-2 2M6 8l-2 2a4.25 4.25 0 0 0 6 6l2-2M7 13l6-6',
  settings: 'M3 6h4m4 0h6M3 14h7m4 0h3M7 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0M10 14a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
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
