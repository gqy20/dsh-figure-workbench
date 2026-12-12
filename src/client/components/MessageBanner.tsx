import * as React from 'react';
import { ControlIcon } from './ControlIcon';
import type { Message } from '../store';
import type { Translate } from '../i18n';

export interface MessageBannerProps {
  message: Message | null;
  t: Translate;
  onDismiss: () => void;
  compact?: boolean;
}

export function MessageBanner({ message, t, onDismiss, compact = false }: MessageBannerProps): React.ReactElement | null {
  if (message === null) return null;
  return (
    <div
      className={`dshfw-message${message.kind === 'error' ? ' is-error' : message.kind === 'success' ? ' is-success' : ''}`}
      role={message.kind === 'error' ? 'alert' : 'status'}
    >
      <div className="dshfw-message-body">
        {message.text}
        {message.details !== undefined && message.details.length > 0 ? (
          <ul className="dshfw-message-list">
            {message.details.slice(0, 8).map((detail, index) => (
              <li key={`${index}-${detail.slice(0, 20)}`}>{detail}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className="dshfw-dismiss" aria-label={t('action.close')} onClick={onDismiss}>
        <ControlIcon name="close" />
      </button>
    </div>
  );
}
