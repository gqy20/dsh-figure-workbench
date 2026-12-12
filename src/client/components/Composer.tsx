import * as React from 'react';
import { ControlIcon } from './ControlIcon';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  busy: boolean;
  disabled?: boolean;
  label: string;
  placeholder: string;
  sendLabel: string;
  model?: string;
  context?: React.ReactNode;
  stop?: () => void;
  maxLength?: number;
}

/** Keep the submit affordance in the same place as a multiline draft grows. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
  disabled,
  label,
  placeholder,
  sendLabel,
  model,
  context,
  stop,
  maxLength,
}: ComposerProps) {
  const area = React.useRef<HTMLTextAreaElement>(null);
  const sendable = !!value.trim() && !busy && !disabled;
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
  React.useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const resize = () => {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    };
    resize();
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width) {
        width = el.clientWidth;
        resize();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value]);
  return (
    <div className="dshfw-prompt">
      {context}
      <textarea
        ref={area}
        rows={2}
        value={value}
        readOnly={busy}
        maxLength={maxLength}
        aria-label={label}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
          e.preventDefault();
          if (sendable && !e.repeat) onSend();
        }}
      />
      <div className="dshfw-prompt-actions">
        {model && (
          <span className="dshfw-model" title={model}>
            {model}
          </span>
        )}
        {!busy && !stop && !disabled && (
          <span className="dshfw-shortcut" aria-hidden="true">
            {modifier} + Enter
          </span>
        )}
        <button
          type="button"
          aria-label={stop ? '停止分析' : sendLabel}
          title={stop ? '停止分析' : sendLabel + ' (' + modifier + ' + Enter)'}
          aria-keyshortcuts={stop ? undefined : 'Control+Enter Meta+Enter'}
          className="dshfw-submit"
          disabled={!stop && !sendable}
          onClick={stop || onSend}
        >
          <ControlIcon name={stop ? 'stop' : 'send'} size={18} />
        </button>
      </div>
    </div>
  );
}
