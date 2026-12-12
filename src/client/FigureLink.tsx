import { ControlIcon } from './components/ControlIcon';
import * as React from 'react';
import { request } from './api';
export interface SessionProps {
  sessionId: string;
  onIdle(listener: () => void): (() => void) | undefined;
}
interface Selection {
  label: string;
  unlink: () => void;
}
const linked = new Map<string, Selection>();
// Serialize rapid selections so a delayed A → B response cannot replace a newer C selection.
const pending = new Map<string, Promise<unknown>>();
function enqueue(sessionId: string, send: () => Promise<unknown>) {
  const previous = pending.get(sessionId);
  const next = previous ? previous.then(send, send) : send();
  pending.set(sessionId, next);
  const clear = () => {
    if (pending.get(sessionId) === next) pending.delete(sessionId);
  };
  void next.then(clear, clear);
  return next;
}
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function publish(id: string, value?: Selection) {
  if (value) linked.set(id, value);
  else linked.delete(id);
  for (const notify of listeners) notify();
}

// Display the link separately from the user's editable text and attachment chips.
export function SelectionHint({ sessionId }: { sessionId: string }) {
  const item = React.useSyncExternalStore(subscribe, () => linked.get(sessionId));
  if (!item) return null;
  return (
    <button
      type="button"
      aria-label={'取消图形关联 · ' + item.label}
      title="取消图形关联，保留对话草稿"
      onClick={item.unlink}
      style={{
        background: '#eef4ff',
        borderRadius: 6,
        border: 0,
        color: '#285bb8',
        font: 'inherit',
        fontSize: 12,
        cursor: 'pointer',
        padding: '4px 8px',
        maxWidth: 145,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {item.label}　×
    </button>
  );
}

interface LinkProps<T> extends SessionProps {
  target: Record<string, unknown>;
  label: string;
  automatic: boolean;
  disabled?: boolean;
  receive: (update: T) => void;
}

export function FigureLink<T>({
  sessionId,
  onIdle,
  target,
  label,
  automatic,
  disabled,
  receive,
}: LinkProps<T>) {
  const el = React.useRef<HTMLButtonElement>(null);
  const update = React.useRef(receive);
  update.current = receive;
  const identity = JSON.stringify(target);
  const [override, setOverride] = React.useState<boolean>();
  const [visible, setVisible] = React.useState(false);
  const [status, setStatus] = React.useState<'waiting' | 'ready' | 'error'>('waiting');
  const enabled = !disabled && (override ?? automatic);
  React.useLayoutEffect(() => {
    setOverride(undefined);
  }, [identity]);
  React.useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(el.current!);
    return () => observer.disconnect();
  }, []);
  React.useEffect(() => {
    if (!enabled || !visible) return;
    const token = crypto.randomUUID();
    const body = { sessionId, token };
    const selection = { label, unlink: () => setOverride(false) };
    let lastRef = '',
      cursor = 0,
      stopped = false;
    const focus = (extra: object) =>
      enqueue(sessionId, () => request('/research/focus', 'POST', { ...body, ...extra }));
    setStatus('waiting');
    const fail = () => {
      if (!stopped) {
        if (linked.get(sessionId) === selection) publish(sessionId);
        setStatus('error');
      }
    };
    void focus({ target: JSON.parse(identity) })
      .then(() => {
        if (stopped) return;
        setStatus('ready');
        publish(sessionId, selection);
      })
      .catch(fail);
    const detach = () => {
      void focus({ clear: true }).catch(() => {});
    };
    window.addEventListener('pagehide', detach);
    const timer = setInterval(() => {
      void focus({}).catch(fail);
    }, 25000);
    const release = onIdle(() => {
      void request<T & { ref?: string; cursor: number }>('/research/updates', 'POST', {
        ...body,
        lastRef,
        cursor,
      })
        .then((data) => {
          if (stopped || !data.ref) return;
          lastRef = data.ref;
          cursor = data.cursor;
          update.current(data);
        })
        .catch(fail);
    });
    return () => {
      stopped = true;
      release?.();
      clearInterval(timer);
      if (linked.get(sessionId) === selection) publish(sessionId);
      window.removeEventListener('pagehide', detach);
      detach();
    };
  }, [enabled, visible, sessionId, identity, label, onIdle]);
  const active = enabled && status === 'ready';
  return (
    <button
      ref={el}
      type="button"
      className="dshfw-link-selection"
      aria-label={active ? '解除图形关联' : '关联到对话'}
      data-error={enabled && status === 'error'}
      aria-busy={enabled && status === 'waiting'}
      disabled={disabled}
      aria-pressed={active}
      onClick={() => setOverride(!enabled)}
      title={
        disabled
          ? '请先处理未保存的修改或切回对应版本'
          : active
            ? label + ' · 可直接提问，点击解除关联'
            : '将当前图形关联到原生会话'
      }
    >
      {enabled && status === 'error' ? (
        '关联失败'
      ) : enabled && status === 'waiting' ? (
        '…'
      ) : (
        <ControlIcon name="link" />
      )}
    </button>
  );
}
