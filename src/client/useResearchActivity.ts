import * as React from 'react';
import { request } from './api';
import type { SessionProps } from './FigureLink';
import type { View } from '../shared/research';

export function useResearchActivity(
  projectId: string | undefined,
  watchRunning: SessionProps['watchRunning'],
  busy: boolean,
  signal: AbortSignal,
  setView: React.Dispatch<React.SetStateAction<View>>,
  setError: (message: string) => void,
) {
  const [running, setRunning] = React.useState(false);
  React.useEffect(() => watchRunning(setRunning), [watchRunning]);
  React.useEffect(() => {
    if (!projectId || signal.aborted) return;
    let closed = false,
      fetching = false,
      tick: number | undefined;
    const sync = async () => {
      if (closed || signal.aborted || fetching) return;
      fetching = true;
      try {
        const data = await request<{ tick: number; log?: View['log'] }>('/research/activity', 'POST', {
          id: projectId,
          tick,
        });
        if (!closed && !signal.aborted && data.log) {
          tick = data.tick;
          setView((old) => (!signal.aborted && old.project?.id === projectId ? { ...old, log: data.log! } : old));
        }
      } catch (e) {
        if (!closed && !signal.aborted) setError('读取执行记录失败 · ' + String(e));
      } finally {
        fetching = false;
      }
    };
    void sync();
    const timer = running || busy ? setInterval(sync, 380) : undefined;
    return () => {
      closed = true;
      clearInterval(timer);
    };
  }, [projectId, running, busy, signal, setView, setError]);
  return running;
}
