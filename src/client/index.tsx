import { SelectionHint, type SessionProps } from './FigureLink';
import * as React from 'react';
import { DICTIONARIES, NS, createTranslate } from './i18n';
import type { LocaleLike } from './i18n';
import { PanelIcon } from './components/PanelIcon';
import { ResearchPanel } from './pages/ResearchPanel';

const PANEL_ID = 'dsh-figure-workbench';

interface Binding {
  ctx: unknown;
  session: {
    getSnapshot(): { running: boolean };
    subscribe(listener: () => void): () => void;
  };
}
interface PluginContext {
  sidebarRightTabs: { register(def: Record<string, unknown>): () => void };
  sidebarRight: { openTabIn(id: string, kind: string): void };
  sessions: { binding(id: string): Binding | undefined };
  slots: {
    inject(key: string, register: () => unknown): () => void;
    register<P>(options: Record<string, unknown>, component: React.ComponentType<P>): unknown;
  };
  readonly locale: LocaleLike;
  effect(execute: () => void | (() => void), label: string): void;
}

export const inject = ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'sessions', 'conversation'];

export function apply(ctx: PluginContext): void {
  const slot = <P,>(name: string, options: Record<string, unknown>, component: React.ComponentType<P>) =>
    ctx.effect(
      () => ctx.slots.inject(name, () => ctx.slots.register({ name, locale: NS, ...options }, component)),
      'figure: ' + name,
    );

  for (const language of ['zh', 'en'] as const) {
    ctx.effect(() => {
      let dispose: unknown;
      try {
        dispose = ctx.locale?.register?.(NS, language, DICTIONARIES[language]);
      } catch {
        dispose = undefined;
      }
      return typeof dispose === 'function' ? (dispose as () => void) : undefined;
    }, `dsh-figure-workbench: ${language} dictionary`);
  }

  const t = createTranslate(ctx.locale);

  const title = () => t('panel.label');
  const id = '@gqy20/dsh-figure-workbench';
  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id,
        kind: PANEL_ID,
        title,
        keepMounted: true,
        guide: [
          { id: 'open', order: 30, title, description: () => '导入数据、查看图形与来源', icon: PanelIcon },
        ],
      }),
    'figure: native tab',
  );
  const panel = (sessionId: string) => ({
    sessionId,
    watchRunning(listener: (state: boolean) => void) {
      const session = ctx.sessions.binding(sessionId)?.session;
      if (!session) return;
      let running = session.getSnapshot().running;
      listener(running);
      return session.subscribe(() => {
        const next = session.getSnapshot().running;
        if (running !== next) listener(next);
        running = next;
      });
    },
  });
  function Canvas(props: SessionProps) {
    return (
      <div className="fw-shell">
        <style>{`
        .fw-shell {height:100%;display:flex;flex-direction:column;background:white;color:#202329;min-width:0}
        .fw-shell>section {flex:1;min-height:0;min-width:0}
      `}</style>

        <ResearchPanel {...props} t={t} />
      </div>
    );
  }
  slot('sidebar.right.pane.tab', { key: id, inject: panel }, (props: SessionProps) => (
    <Canvas key={props.sessionId} {...props} />
  ));
  slot('conversation.input.left', { id, inject: (sessionId: string) => ({ sessionId }) }, SelectionHint);
  const openTab = (sessionId: string) => ({ open: () => ctx.sidebarRight.openTabIn(sessionId, PANEL_ID) });
  slot(
    'conversation.session.header.actions',
    { id, inject: openTab },
    ({ open }: ReturnType<typeof openTab>) => (
      <button
        type="button"
        title={title()}
        aria-label={title()}
        onClick={open}
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 32,
          height: 32,
          padding: 0,
          border: 0,
          background: 'transparent',
          color: 'inherit',
          cursor: 'pointer',
        }}
      >
        <PanelIcon />
      </button>
    ),
  );
}
