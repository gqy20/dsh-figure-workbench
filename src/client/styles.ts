/**
 * Workbench styles. Only `--dsw-alias-*` tokens style chrome; project colours
 * belong to the figure. Class names carry `dshfw-` so they cannot collide.
 */
export const STYLES = `
.dshfw-root {
  --dshfw-control-size: 32px;
  --dshfw-radius-control: 6px;
  --dshfw-radius-group: 8px;
  --dshfw-radius-panel: 12px;
  --dshfw-ink: #16181d;
  --dshfw-muted: #5c6270;
  --dshfw-line: #e3e5e9;
  --dshfw-line-strong: #cfd3da;
  --dshfw-surface: #ffffff;
  --dshfw-soft: #f5f6f8;
  --dshfw-accent: #2563eb;
  --dshfw-ok: #15803d;
  --dshfw-warn: #b45309;
  --dshfw-error: #c0392b;
  --dsw-alias-bg-base: #ffffff;
  --dsw-alias-bg-layer-1: #ffffff;
  --dsw-alias-bg-layer-2: #f4f5f7;
  --dsw-alias-bg-overlay: #ffffff;
  --dsw-alias-border-l1: #e3e5e9;
  --dsw-alias-border-l2: #cfd3da;
  --dsw-alias-label-primary: #16181d;
  --dsw-alias-label-secondary: #5c6270;
  --dsw-alias-brand-primary: #2563eb;
  --dsw-alias-state-error-primary: #c0392b;
  color-scheme: light;
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base);
  color: var(--dshfw-ink);
  font-size: 13px;
  line-height: 1.5;
}
.dshfw-root *,
.dshfw-root *::before,
.dshfw-root *::after { box-sizing: border-box; }
.dshfw-root select,
.dshfw-root input,
.dshfw-root textarea,
.dshfw-root button { color-scheme: light; }
.dshfw-root svg text { user-select: none; }
.dshfw-root button > svg, .dshfw-marker svg { display: block; flex: none; pointer-events: none; }
.dshfw-root button:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: 2px; }

.dshfw-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  min-height: 52px;
  padding: 8px 18px;
  background: var(--dshfw-surface);
}
.dshfw-brand { display: flex; align-items: center; gap: 9px; flex: none; }
.dshfw-brand-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: #eef3fe;
  color: var(--dshfw-accent);
  flex: none;
}
.dshfw-brand-text { display: flex; flex-direction: column; min-width: 0; }
.dshfw-title { font-size: 13px; font-weight: 600; line-height: 1.25; white-space: nowrap; }
.dshfw-subtitle { font-size: 10.5px; color: var(--dshfw-muted); white-space: nowrap; }
.dshfw-header-spacer { flex: 1; min-width: 12px; }

.dshfw-select {
  height: var(--dshfw-control-size);
  min-width: 0;
  max-width: 230px;
  padding: 0 26px 0 9px;
  border: 1px solid var(--dshfw-line-strong);
  border-radius: 8px;
  background: var(--dshfw-surface);
  color: var(--dshfw-ink);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dshfw-select:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: 1px; }

.dshfw-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex: none;
  height: var(--dshfw-control-size);
  padding: 0 12px;
  border: 1px solid var(--dshfw-line-strong);
  border-radius: 8px;
  background: var(--dshfw-surface);
  color: var(--dshfw-ink);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 110ms ease, border-color 110ms ease, opacity 110ms ease;
}
.dshfw-btn:hover:not(:disabled) { background: var(--dshfw-soft); }
.dshfw-btn:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: 1px; }
.dshfw-btn:disabled { opacity: 0.45; cursor: default; }
.dshfw-btn-primary { border-color: transparent; background: var(--dshfw-accent); color: #fff; }
.dshfw-btn-primary:hover:not(:disabled) { background: #1d54d0; }
.dshfw-btn-danger { border-color: #e7c3bf; color: var(--dshfw-error); background: #fff; }
.dshfw-btn-danger:hover:not(:disabled) { background: #fdf1ef; }
.dshfw-btn-quiet { border-color: transparent; background: transparent; color: var(--dshfw-muted); }
.dshfw-btn-quiet:hover:not(:disabled) { background: var(--dshfw-soft); color: var(--dshfw-ink); }
.dshfw-btn-sm { height: 28px; padding: 0 8px; font-size: 12px; border-radius: var(--dshfw-radius-control); }

.dshfw-subbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  min-height: 36px;
  padding: 4px 18px;
  background: var(--dshfw-soft);
}
.dshfw-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--dshfw-line);
  border-radius: 999px;
  background: var(--dshfw-surface);
  color: var(--dshfw-muted);
  font-size: 11px;
  white-space: nowrap;
}
.dshfw-chip.is-strong { border-color: var(--dshfw-accent); color: var(--dshfw-accent); background: #f2f6ff; }
.dshfw-chip.is-warn { border-color: #ecd8b8; color: var(--dshfw-warn); background: #fdf7ec; }
.dshfw-chip.is-ok { border-color: #c6e3ce; color: var(--dshfw-ok); background: #f1f8f3; }
.dshfw-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
.dshfw-subbar-spacer { flex: 1; min-width: 8px; }
.dshfw-sha { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; color: var(--dshfw-muted); }

.dshfw-body { display: flex; flex: 1; min-height: 0; }
/* Comparison mode: both figures own the full content width; the tool rail
   moves below them instead of shrinking the plots. */
.dshfw-body.is-compare { flex-direction: column; }
.dshfw-body.is-compare .dshfw-main { flex: 1 1 auto; }
.dshfw-rail.is-bottom {
  width: 100%;
  flex: 0 0 auto;
  max-height: 342px;
  border-left: 0;
}
.dshfw-rail.is-bottom .dshfw-tabs { padding: 6px 14px 0; }
.dshfw-rail.is-bottom .dshfw-tab { flex: 0 0 auto; padding: 0 22px; }
.dshfw-rail.is-bottom .dshfw-railbody {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 14px 18px;
  padding: 10px 14px 16px;
}
.dshfw-rail.is-bottom .dshfw-section { flex: 1 1 300px; min-width: 258px; margin-bottom: 0; }
.dshfw-rail.is-bottom .dshfw-section:last-child { flex: 0 1 250px; }
.dshfw-rail.is-bottom .dshfw-message { flex-basis: 100%; margin-top: 0; }
.dshfw-rail.is-bottom .dshfw-textarea { min-height: 54px; }
.dshfw-rail.is-bottom .dshfw-instruction-actions { margin-top: 6px; }
.dshfw-body.is-compare .dshfw-compare { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.dshfw-main { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: 14px 16px 18px; background: var(--dshfw-soft); }

.dshfw-figure-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 10px 10px 6px;
  border: 1px solid var(--dshfw-line);
  border-radius: 12px;
  background: var(--dshfw-surface);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.dshfw-figure-card + .dshfw-figure-card { margin-top: 10px; }
.dshfw-figure-head { display: flex; align-items: center; gap: 8px; padding: 0 4px 6px; }
.dshfw-figure-title { font-size: 12px; font-weight: 600; }
.dshfw-figure-note { font-size: 11px; color: var(--dshfw-muted); }
.dshfw-figure-head-spacer { flex: 1; }
.dshfw-figure { width: 100%; min-width: 0; user-select: none; color-scheme: light; }
.dshfw-figure svg { display: block; width: 100%; height: auto; max-height: 100%; }
.dshfw-figure:focus-within { outline: none; }
.dshfw-hit { cursor: pointer; }
.dshfw-hit:focus { outline: none; }
.dshfw-hit:focus-visible circle,
.dshfw-hit:focus-visible rect,
.dshfw-hit:focus-visible path { outline: none; }
.dshfw-hit:focus-visible .dshfw-focus-ring { stroke: #111827; stroke-width: 2; }
.dshfw-focus-ring { fill: none; stroke: transparent; stroke-width: 2; }
.dshfw-label-text { cursor: grab; }
.dshfw-label-text:active { cursor: grabbing; }
.dshfw-legend-item { cursor: pointer; }
.dshfw-legend-item:focus-visible { outline: none; }
.dshfw-legend-item.is-selected .dshfw-legend-bg { stroke: var(--dshfw-accent); stroke-width: 1.5; }
.dshfw-legend-bg { fill: transparent; stroke: transparent; }
.dshfw-canvas-hint { padding: 0 6px 4px; font-size: 10.5px; color: var(--dshfw-muted); }

.dshfw-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.dshfw-compare .dshfw-figure-card { margin-top: 0; }
.dshfw-compare-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
.dshfw-compare-title { font-size: 12px; font-weight: 600; }
.dshfw-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--dshfw-soft);
  color: var(--dshfw-muted);
  font-size: 10.5px;
  white-space: nowrap;
}
.dshfw-pill.is-accent { background: #eef3fe; color: var(--dshfw-accent); }
.dshfw-pill.is-warn { background: #fdf3e3; color: var(--dshfw-warn); }

.dshfw-rail {
  display: flex;
  flex-direction: column;
  width: 372px;
  flex: none;
  min-height: 0;
  border-left: 1px solid var(--dshfw-line);
  background: var(--dshfw-surface);
}
.dshfw-tabs { display: flex; gap: 4px; flex: none; padding: 8px 10px 0; }
.dshfw-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  height: var(--dshfw-control-size);
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dshfw-muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.dshfw-tab:hover { background: var(--dshfw-soft); }
.dshfw-tab.is-active { background: #eaf1ff; color: var(--dshfw-accent); font-weight: 600; }
.dshfw-tab:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: -2px; }
.dshfw-railbody { flex: 1; min-height: 0; overflow: auto; padding: 12px 12px 18px; }

.dshfw-section { margin-bottom: 14px; }
.dshfw-section-title { display: flex; align-items: center; gap: 6px; margin: 0 0 7px; font-size: 11px; font-weight: 600; letter-spacing: 0.02em; color: var(--dshfw-muted); }
.dshfw-section-title-spacer { flex: 1; }
.dshfw-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.dshfw-row + .dshfw-row { margin-top: 7px; }
.dshfw-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.dshfw-field-label { font-size: 11px; color: var(--dshfw-muted); }
.dshfw-input, .dshfw-textarea, .dshfw-color {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--dshfw-line-strong);
  border-radius: 7px;
  background: var(--dshfw-surface);
  color: var(--dshfw-ink);
  font: inherit;
  font-size: 12px;
}
.dshfw-input { height: 28px; padding: 0 8px; }
.dshfw-textarea { min-height: 76px; padding: 7px 8px; line-height: 1.55; resize: vertical; }
.dshfw-input:focus-visible, .dshfw-textarea:focus-visible, .dshfw-color:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: 1px; }
.dshfw-color { height: 28px; padding: 2px; }
.dshfw-select-sm { height: 28px; padding: 0 22px 0 7px; border: 1px solid var(--dshfw-line-strong); border-radius: 7px; background: #fff; color: var(--dshfw-ink); font: inherit; font-size: 12px; }

.dshfw-instruction-actions { display: flex; align-items: center; gap: 7px; margin-top: 7px; }
.dshfw-instruction-actions .dshfw-hint { flex: 1; font-size: 10.5px; line-height: 1.5; color: var(--dshfw-muted); }
.dshfw-hint { font-size: 10.5px; line-height: 1.55; color: var(--dshfw-muted); }
.dshfw-kbd {
  padding: 0 4px;
  border: 1px solid var(--dshfw-line-strong);
  border-bottom-width: 2px;
  border-radius: 4px;
  background: #fbfbfc;
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 9.5px;
  color: var(--dshfw-muted);
}

.dshfw-shape-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.dshfw-shape-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 50px;
  border: 1px solid var(--dshfw-line);
  border-radius: 8px;
  background: #fff;
  color: var(--dshfw-muted);
  font: inherit;
  font-size: 10px;
  cursor: pointer;
}
.dshfw-shape-btn:hover { background: var(--dshfw-soft); }
.dshfw-shape-btn.is-active { border-color: var(--dshfw-accent); color: var(--dshfw-accent); background: #f2f6ff; }
.dshfw-shape-btn:focus-visible { outline: 2px solid var(--dshfw-accent); outline-offset: 1px; }

.dshfw-version {
  padding: 8px 9px;
  border: 1px solid var(--dshfw-line);
  border-radius: 9px;
  background: #fff;
  transition: border-color 110ms ease, background-color 110ms ease;
}
.dshfw-version + .dshfw-version { margin-top: 7px; }
.dshfw-version.is-current { border-color: var(--dshfw-accent); background: #f7faff; }
.dshfw-version-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dshfw-version-id { font-size: 12px; font-weight: 600; }
.dshfw-version-kind { font-size: 10px; padding: 0 6px; height: 18px; display: inline-flex; align-items: center; border-radius: 5px; background: var(--dshfw-soft); color: var(--dshfw-muted); }
.dshfw-version-kind.is-exclusion { background: #fdf3e3; color: var(--dshfw-warn); }
.dshfw-version-kind.is-script { background: #f0edfb; color: #5b3fb0; }
.dshfw-version-kind.is-appearance { background: #eef3fe; color: var(--dshfw-accent); }
.dshfw-version-meta { margin-top: 3px; font-size: 10.5px; line-height: 1.55; color: var(--dshfw-muted); }
.dshfw-version-actions { display: flex; align-items: center; gap: 5px; margin-top: 6px; flex-wrap: wrap; }
.dshfw-version-title { font-size: 11.5px; color: var(--dshfw-ink); }

.dshfw-log {
  padding: 7px 8px;
  border: 1px solid var(--dshfw-line);
  border-left: 2px solid var(--dshfw-line-strong);
  border-radius: 7px;
  background: #fff;
  width: 100%;
  text-align: left;
  font: inherit;
  cursor: default;
}
.dshfw-log + .dshfw-log { margin-top: 6px; }
.dshfw-log[data-action='export.guarded'] { border-left-color: var(--dshfw-ok); }
.dshfw-log[data-action='sample.excluded'] { border-left-color: var(--dshfw-warn); }
.dshfw-log[data-action='script.previewed'] { border-left-color: #5b3fb0; }
.dshfw-log-locate { display: flex; align-items: center; gap: 6px; margin-top: 5px; }
.dshfw-log-locate .dshfw-code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshfw-log-head { display: flex; align-items: center; gap: 6px; }
.dshfw-log-label { font-size: 12px; font-weight: 600; }
.dshfw-log-time { margin-left: auto; font-size: 10px; color: var(--dshfw-muted); font-variant-numeric: tabular-nums; }
.dshfw-log-sub { margin-top: 2px; font-size: 10.5px; color: var(--dshfw-muted); word-break: break-word; }
.dshfw-log-detail { margin-top: 7px; padding-top: 7px; font-size: 10.5px; }
.dshfw-log-detail pre { margin: 5px 0 0; max-height: 180px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10px; line-height: 1.55; background: var(--dshfw-soft); border-radius: 6px; padding: 6px 7px; }

.dshfw-message {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 10px;
  border: 1px solid var(--dshfw-line);
  border-radius: 8px;
  background: var(--dshfw-soft);
  font-size: 11.5px;
  line-height: 1.6;
}
.dshfw-message.is-error { border-color: #e7c3bf; background: #fdf3f2; color: #8f2b20; }
.dshfw-message.is-success { border-color: #c6e3ce; background: #f1f8f3; color: #116232; }
.dshfw-message-body { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-word; }
.dshfw-message-list { margin: 4px 0 0; padding-left: 16px; }
.dshfw-message-list li { margin: 2px 0; word-break: break-word; }
.dshfw-dismiss { display:inline-grid; place-items:center; width:24px; height:24px; flex: none; border: 0; background: transparent; color: inherit; font-size: 14px; line-height: 1; cursor: pointer; padding: 0 2px; }

.dshfw-toast {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 5;
  max-width: min(620px, calc(100% - 32px));
  padding: 8px 12px;
  border: 1px solid var(--dshfw-line-strong);
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 6px 22px rgba(15, 23, 42, 0.12);
  font-size: 11.5px;
}
.dshfw-toast.is-error { border-color: #e7c3bf; color: #8f2b20; }
.dshfw-toast.is-success { border-color: #c6e3ce; color: #116232; }

.dshfw-modal {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px;
  background: rgba(15, 23, 42, 0.3);
}
.dshfw-modal-card {
  display: flex;
  flex-direction: column;
  width: min(980px, 100%);
  max-height: min(760px, 92vh);
  overflow: hidden;
  border: 1px solid var(--dshfw-line);
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.24);
}
.dshfw-modal-card.is-wide { width: min(1120px, 100%); }
.dshfw-modal-card.is-medium { width: min(760px, 100%); }
.dshfw-modal-head { display: flex; align-items: center; gap: 10px; flex: none; padding: 12px 16px; }
.dshfw-modal-title { font-size: 13px; font-weight: 600; }
.dshfw-modal-sub { font-size: 11px; color: var(--dshfw-muted); }
.dshfw-modal-head-spacer { flex: 1; }
.dshfw-modal-body { flex: 1; min-height: 0; overflow: auto; }
.dshfw-modal-foot { display: flex; align-items: center; gap: 8px; flex: none; padding: 10px 16px; }
.dshfw-modal-foot-spacer { flex: 1; }

.dshfw-settings { display: grid; grid-template-columns: 180px 1fr; min-height: 440px; }
.dshfw-settings-nav { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border-right: 1px solid var(--dshfw-line); background: var(--dshfw-soft); }
.dshfw-settings-tab { height: 32px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: var(--dshfw-muted); font: inherit; font-size: 12.5px; text-align: left; cursor: pointer; }
.dshfw-settings-tab:hover { background: #e9ecf1; }
.dshfw-settings-tab.is-active { background: #e6ecfb; color: var(--dshfw-accent); font-weight: 600; }
.dshfw-settings-body { min-width: 0; padding: 14px 18px 22px; }

.dshfw-pre {
  margin: 0 0 12px;
  padding: 10px 12px;
  max-height: 300px;
  overflow: auto;
  border: 1px solid var(--dshfw-line);
  border-radius: 8px;
  background: var(--dshfw-soft);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;
}
.dshfw-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; }
.dshfw-kv { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 9px 14px; font-size: 12px; }
.dshfw-kv dt { color: var(--dshfw-muted); font-weight: 600; }
.dshfw-kv dd { margin: 0; min-width: 0; word-break: break-word; }
.dshfw-rule, .dshfw-hook { padding: 8px 0; font-size: 12px; line-height: 1.6; }
.dshfw-rule-label, .dshfw-hook-label { font-weight: 600; }
.dshfw-rule-note, .dshfw-hook-effect { color: var(--dshfw-muted); font-size: 11px; }
.dshfw-hook.is-highlight { background: #f2f6ff; box-shadow: inset 2px 0 0 var(--dshfw-accent); padding-left: 8px; }
.dshfw-code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; color: var(--dshfw-muted); }
.dshfw-source-label { margin: 0 0 6px; font-size: 10.5px; color: var(--dshfw-muted); }

.dshfw-evidence { width: 100%; border-collapse: collapse; font-size: 11px; }
.dshfw-evidence th, .dshfw-evidence td { padding: 4px 5px; text-align: left; vertical-align: middle; }
.dshfw-evidence th { position: sticky; top: 0; background: #f4f6f8; font-weight: 600; color: var(--dshfw-muted); z-index: 1; }
.dshfw-evidence tbody tr:nth-child(even) { background: #f9fafb; }
.dshfw-evidence td .dshfw-input { height: 24px; font-size: 11px; }
.dshfw-evidence td .dshfw-select-sm { height: 24px; font-size: 11px; padding-right: 18px; }
.dshfw-evidence-wrap { max-height: 280px; overflow: auto; border: 1px solid var(--dshfw-line); border-radius: 8px; padding: 4px 8px; }

.dshfw-import-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.dshfw-import-fields { margin: 0; padding: 0; border: 0; min-width: 0; }
.dshfw-file-drop[data-dragging=true] { outline: 2px solid var(--dshfw-accent); }
.dshfw-import-section { padding: 12px 16px; }
.dshfw-import-title { margin: 0 0 8px; font-size: 11.5px; font-weight: 600; }
.dshfw-import-meta { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: 7px; }
.dshfw-file-drop {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1.5px dashed var(--dshfw-line-strong);
  border-radius: 9px;
  background: var(--dshfw-soft);
}
.dshfw-file-name { font-size: 11.5px; color: var(--dshfw-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.dshfw-preview-grid { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 14px; padding: 14px 16px; }
.dshfw-preview-figure { border: 1px solid var(--dshfw-line); border-radius: 10px; background: #fff; overflow: auto; }
.dshfw-preview-figure svg { display: block; width: 100%; height: auto; }
.dshfw-preview-side { min-width: 0; }
.dshfw-diff {
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--dshfw-line);
  border-radius: 8px;
  background: var(--dshfw-soft);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.55;
}
.dshfw-diff-line { display: grid; grid-template-columns: 36px 1fr; gap: 0; }
.dshfw-diff-line.is-add { background: #eaf6ee; color: #116232; }
.dshfw-diff-line.is-remove { background: #fdf1ef; color: #8f2b20; }
.dshfw-diff-num { padding: 0 5px; color: var(--dshfw-muted); text-align: right; font-variant-numeric: tabular-nums; }
.dshfw-diff-text { padding: 0 7px; white-space: pre-wrap; word-break: break-word; }

.dshfw-export-group + .dshfw-export-group { margin-top: 16px; }
.dshfw-export-group h3 { margin: 0; font-size: 13px; }
.dshfw-export-file small { margin-inline-start: 8px; color: var(--dshfw-muted); }
.dshfw-export-list { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.dshfw-receipt { display:grid; gap:2px; flex:none; padding:10px 4px 0; }
.dshfw-receipt-row { display:flex; align-items:center; gap:8px; min-height:28px; }
.dshfw-receipt-line, .dshfw-receipt-sub { font-size:12px; line-height:1.55; overflow-wrap:anywhere; }
.dshfw-mark, .dshfw-passed { color:#216346; }
.dshfw-rejected { color:#a53325; }
.dshfw-mark { font-size:14px; }
.dshfw-receipt .dshfw-btn-quiet { color:#39557c; }
.dshfw-script-tabs {
  display: flex;
  gap: 2px;
  flex: none;
  padding: 0 16px;
}
.dshfw-script-tabs .dshfw-tab {
  flex: 0 0 auto;
  height: 32px;
  padding: 0 14px;
}
.dshfw-script-bar { display: flex; align-items: center; gap: 8px; margin: 4px 0 6px; }
.dshfw-source-pre {
  margin: 0;
  max-height: 460px;
  overflow: auto;
  border: 1px solid var(--dshfw-line);
  border-radius: 8px;
  background: var(--dshfw-soft);
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.6;
  white-space: pre;
}
.dshfw-export-file { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12.5px; }
.dshfw-export-file a { color: var(--dshfw-accent); text-decoration: none; }
.dshfw-export-file a:hover { text-decoration: underline; }
.dshfw-export-file .dshfw-mono { margin-left: auto; color: var(--dshfw-muted); }
.dshfw-check { display: flex; align-items: flex-start; gap: 6px; font-size: 11px; line-height: 1.55; }
.dshfw-check + .dshfw-check { margin-top: 3px; }
.dshfw-check.is-ok { color: #116232; }
.dshfw-check.is-bad { color: #8f2b20; }
.dshfw-check-mark { flex: none; width: 13px; text-align: center; }

.dshfw-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 220px; padding: 20px; text-align: center; color: var(--dshfw-muted); font-size: 12px; }
.dshfw-empty-title { font-size: 13px; color: var(--dshfw-ink); font-weight: 600; }

.dshfw-footer-note { margin-top: 10px; font-size: 10.5px; line-height: 1.6; color: var(--dshfw-muted); }

.dshfw-header button, .dshfw-header select { font:inherit; font-size:12px; }
.dshfw-body.is-docked { flex-direction:column; }
.dshfw-main { background:white; padding:16px 22px 12px; }
.dshfw-figure-card { border:0; border-radius:0; box-shadow:none; padding:0; }
.dshfw-figure-head { padding:0; }
.dshfw-figure-title { font-size:14px; }
.dshfw-figure { position:relative; margin:auto; }
.dshfw-body:not(.is-compare) .dshfw-figure { max-width:min(100%, 114vh); }
.dshfw-figure > svg { width:100%; display:block; }
.dshfw-legend-item:focus-visible .dshfw-legend-bg,
.dshfw-legend-item.is-selected .dshfw-legend-bg { fill:#edf3ff; stroke:#6a8fd1; }
.dshfw-legend-item:hover .dshfw-legend-bg { fill:#f1f4f8; }
.dshfw-rail.is-bottom .dshfw-section:only-child { flex:1 1 100%; min-width:0; }
.dshfw-composer-section { width:100%; }
.dshfw-script-dialog { width:min(790px,100%); }
.dshfw-source-pre { font-size:12px; max-height:min(50vh,480px); padding:14px 16px; border:0; background:#f6f7f9; }
.dshfw-source-pre .hljs-attr, .dshfw-source-pre .hljs-title { color:#23588c; }
.dshfw-source-pre .hljs-string { color:#246346; }
.dshfw-source-pre .hljs-number, .dshfw-source-pre .hljs-literal { color:#95531c; }
.dshfw-source-pre .hljs-keyword, .dshfw-source-pre .hljs-type { color:#70478e; }
.dshfw-source-pre .hljs-comment { color:#63707c; }

.dshfw-script-dialog .dshfw-modal-head { flex-wrap:nowrap; gap:10px; padding:12px 18px; }
.dshfw-script-dialog .dshfw-modal-title, .dshfw-script-dialog .dshfw-figure-note { flex:none; }
.dshfw-script-dialog .dshfw-modal-sub { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dshfw-icon-action { display:inline-grid; place-items:center; width:var(--dshfw-control-size); height:var(--dshfw-control-size); padding:0; border:0; border-radius:var(--dshfw-radius-group); background:transparent; color:#4a5565; cursor:pointer; }
.dshfw-icon-action:hover:not(:disabled) { background:#edf1f6; color:#223657; }
.dshfw-icon-action:focus-visible { outline:2px solid var(--dshfw-accent); }
.dshfw-icon-action:disabled { opacity:.45; }
.dshfw-rail.is-bottom:not([data-tab=instructions]) { flex:0 1 60%; max-height:none; min-height:0; container-type:inline-size; }
.dshfw-rail.is-bottom:not([data-tab=instructions]) .dshfw-railbody { display:block; max-height:none; }
.dshfw-rail[data-tab=process] .dshfw-log { display:grid; grid-template-columns:minmax(140px,.85fr) minmax(160px,1.3fr) minmax(180px,1fr); align-items:center; gap:14px; padding:8px 10px; border:0; border-left:2px solid var(--dshfw-line); border-radius:0; }
.dshfw-rail[data-tab=process] .dshfw-log[data-rejected=true] { border-left-color:var(--dshfw-error); }
.dshfw-log-head { flex-wrap:wrap; }
.dshfw-log-time { margin-left:0; }
.dshfw-log-sub, .dshfw-log-locate { margin:0; font-size:12px; min-width:0; }
.dshfw-log-locate .dshfw-code { white-space:normal; overflow-wrap:anywhere; }
.dshfw-log + .dshfw-log { margin-top:3px; }
@container (max-width:660px) {
  .dshfw-rail[data-tab=process] .dshfw-log { grid-template-columns:minmax(0,1fr); gap:4px; }
}
.dshfw-script-tabs { overflow-x:auto; }
.dshfw-script-tabs .dshfw-tab { white-space:nowrap; }
@media (max-width: 1180px) {
  .dshfw-rail { width: 336px; }
}
@media (max-width: 980px) {
  .dshfw-body { flex-direction: column; overflow: auto; }
  .dshfw-rail { width: 100%; border-left: 0; }
  .dshfw-main { overflow: visible; }
  .dshfw-railbody { max-height: 460px; }
  .dshfw-settings { grid-template-columns: 1fr; }
  .dshfw-settings-nav { flex-direction: row; overflow: auto; border-right: 0; }
  .dshfw-preview-grid { grid-template-columns: 1fr; }
  .dshfw-import-grid { grid-template-columns: 1fr; }
}
@media (max-width: 820px) {
  .dshfw-body.is-compare .dshfw-compare { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .dshfw-header { flex-wrap: wrap; }
  .dshfw-file-card, .dshfw-sha { display: none; }
}

/* Use the workbench's space, independent of the width of DSH's sidebar. */
.dshfw-root { container-type:inline-size; }
.dshfw-body[data-process=true] { display:grid; grid-template-columns:minmax(0,1.75fr) minmax(280px,1fr); grid-template-rows:minmax(0,1fr); overflow:hidden; }
.dshfw-body[data-process=true] .dshfw-main { min-height:0; overflow:visible; padding:18px; }
.dshfw-body[data-process=true] .dshfw-rail { min-width:0; width:100%; max-height:none; padding:8px 4px; border:0; align-self:stretch; }
.dshfw-body[data-process=true] .dshfw-rail .dshfw-tab { padding-inline:14px; }
.dshfw-body[data-process=true] .dshfw-figure-card { min-height:0; flex:1; }
.dshfw-body[data-process=true] .dshfw-figure-head, .dshfw-compare-bar { flex:none; }
.dshfw-body[data-process=true] .dshfw-plot-slot { container-type:size; flex:1; min-height:0; display:grid; place-items:center; }
.dshfw-body[data-process=true] .dshfw-figure { max-width:none; width:min(100cqw, calc(100cqh * 640 / 438)); margin:0; }
.dshfw-body[data-process=true].is-compare { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,clamp(210px,40%,350px)); }
.dshfw-body[data-process=true].is-compare .dshfw-compare { flex:1; min-height:0; grid-template-columns:repeat(2,minmax(0,1fr)); grid-template-rows:minmax(0,1fr); }
.dshfw-body[data-process=true].is-compare .dshfw-figure { width:min(100cqw, calc(100cqh * 530 / 338)); }
.dshfw-process { min-height:0; display:flex; flex:1; flex-direction:column; padding:10px 14px 8px; }
.dshfw-scope { display:flex; align-items:center; gap:5px; margin:0 0 10px; flex:none; }
.dshfw-scope button { min-height:var(--dshfw-control-size); border:0; font:inherit; font-size:12px; color:#596675; background:transparent; border-radius:5px; padding:4px 8px; cursor:pointer; }
.dshfw-scope button[aria-pressed=true] { font-weight:600; color:#243349; background:#edf0f4; }
.dshfw-context-version { margin-left:auto; font-size:12px; color:#526174; }
.dshfw-process-scroll { min-height:0; overflow:auto; overscroll-behavior:contain; }
.dshfw-step { display:grid; gap:4px; align-content:start; padding:12px 8px; color:#334156; font-size:13px; line-height:1.55; overflow-wrap:anywhere; }
.dshfw-step strong { font-weight:600; color:#172d43; }
.dshfw-step[data-rejected=true] strong, .dshfw-check[data-ok=false] strong { color:#a13c2f; }
.dshfw-step-links { display:flex; gap:4px 10px; align-items:center; flex-wrap:wrap; }
.dshfw-hook-link, .dshfw-text-action { font:inherit; cursor:pointer; border:0; padding:2px 0; background:transparent; color:#395a81; }
.dshfw-hook-link { font:11px/1.5 ui-monospace,Consolas,monospace; color:#546476; }
.dshfw-hook-link:hover, .dshfw-text-action:hover { text-decoration:underline; }
.dshfw-step .dshfw-text-action { font-size:12px; }
.dshfw-checks .dshfw-check { padding:4px 0; }
.dshfw-rule.is-highlight { background:#edf3ff; padding-left:8px; }
@container (min-width:700px) {
  .dshfw-body.is-compare .dshfw-step { grid-template-columns:minmax(135px,.8fr) minmax(0,1.5fr) minmax(0,1fr); gap:12px; align-items:start; padding:5px 8px; }
}
@container (max-width:760px) {
  .dshfw-body[data-process=true].is-docked { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,43%); }
  .dshfw-body[data-process=true] .dshfw-main { padding:8px 10px; }
  .dshfw-body[data-process=true] .dshfw-rail { padding:0; }
  .dshfw-step { padding:5px; }
}
/* Keep the editing surface and inspector in place when changing tasks. */
.dshfw-header { padding:10px 18px; gap:8px; }
.dshfw-header .dshfw-title { font-size:15px; }
.dshfw-header .dshfw-select { border:0; background:var(--dshfw-soft); padding-right:6px; }
.dshfw-header .dshfw-brand { margin-right:6px; }
.dshfw-header .dshfw-btn-sm { height:var(--dshfw-control-size); border-radius:var(--dshfw-radius-group); }
.dshfw-body .dshfw-main { padding:18px; background:var(--dshfw-soft); }
.dshfw-body .dshfw-figure-card { padding:14px 16px; background:white; border-radius:12px; min-width:0; }
.dshfw-figure-title { display:inline-flex; align-items:center; gap:8px; }
.dshfw-figure-title small { color:var(--dshfw-muted); font:12px ui-monospace,Consolas,monospace; }
.dshfw-hit:hover .dshfw-focus-ring { stroke:currentColor; stroke-opacity:.45; }
.dshfw-body.is-docked { display:grid; grid-template-columns:minmax(0,1fr) clamp(264px,30%,350px); grid-template-rows:minmax(0,1fr); overflow:hidden; }
.dshfw-body.is-docked .dshfw-main { min-height:0; overflow:auto; }
.dshfw-body.is-docked .dshfw-figure-card { flex:1; min-height:0; }
.dshfw-body.is-docked .dshfw-plot-slot { flex:1; min-height:0; container-type:size; display:grid; place-items:center; }
.dshfw-body.is-docked .dshfw-figure { width:min(100cqw,calc(100cqh * 720 / 458)); max-width:none; margin:0; }
.dshfw-body.is-docked .dshfw-rail { width:100%; min-height:0; max-height:none; padding:12px 6px; overflow:hidden; }
.dshfw-rail.is-bottom .dshfw-tabs { align-self:flex-start; display:inline-flex; background:var(--dshfw-soft); border-radius:9px; gap:2px; padding:3px; margin:0 12px 4px; }
.dshfw-rail.is-bottom .dshfw-tab { padding:0 13px; }
.dshfw-rail .dshfw-tab.is-active { color:var(--dshfw-ink); background:white; box-shadow:0 1px 3px #24334a24; }
.dshfw-rail.is-bottom .dshfw-edit-body { display:block; overflow:auto; max-height:none; }
.dshfw-edit-body h3 { font-family:inherit; font-size:13px; font-weight:600; margin:0; }
.dshfw-inspector-head,.dshfw-shape-head,.dshfw-sample-meta { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:30px; }
.dshfw-group-list { display:grid; gap:3px; margin:4px 0; }
.dshfw-group-list button { display:flex; gap:10px; align-items:center; padding:8px; color:inherit; font:inherit; cursor:pointer; border:0; border-radius:6px; background:transparent; text-align:start; }
.dshfw-group-list button:hover,.dshfw-group-list button[aria-pressed=true] { background:#edf2f9; }
.dshfw-group-list small { margin-left:auto; color:var(--dshfw-muted); font-variant-numeric:tabular-nums; }
.dshfw-marker { display:inline-grid; place-items:center; flex:none; }
.dshfw-shape-head { margin:12px 0 6px; }
.dshfw-shape-head label,.dshfw-sample-meta span,.dshfw-edit-hint { color:var(--dshfw-muted); font-size:12px; }
.dshfw-shape-head label { display:inline-flex; align-items:center; gap:4px; }
.dshfw-edit-hint { margin:8px 0 0; }
.dshfw-sample-meta { flex-wrap:wrap; padding:10px 0; justify-content:flex-start; }
.dshfw-sample-meta strong { font-size:18px; }
.dshfw-edit-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.dshfw-edit-actions .dshfw-glyph { width:var(--dshfw-control-size); padding:0; color:#42536a; }
.dshfw-edit-actions .dshfw-glyph[aria-pressed=true] { color:#1c54c4; }
.dshfw-edit-actions button[aria-pressed=true] { background:#edf3ff; border-color:#7092c6; }
.dshfw-inspector + .dshfw-composer-section { margin-top:26px; }
.dshfw-composer-section h3 { margin-bottom:8px; }
.dshfw-body.is-compare .dshfw-rail { padding-top:6px; }
.dshfw-rail[data-tab=versions] .dshfw-section { width:100%; }
@container (max-width:800px) {
  .dshfw-body.is-docked { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr) minmax(0,40%); }
  .dshfw-body.is-docked .dshfw-rail { padding:6px 0 0; }
  .dshfw-body .dshfw-main { padding:8px; }
  .dshfw-group-list { display:flex; flex-wrap:wrap; }
  .dshfw-inspector + .dshfw-composer-section { margin-top:14px; }
}
@container (min-width:520px) and (max-width:800px) {
  .dshfw-rail.is-bottom .dshfw-edit-body:has(.dshfw-inspector) { display:grid; grid-template-columns:1fr 1fr; align-content:start; }
  .dshfw-inspector + .dshfw-composer-section { margin:0; }
}
.dshfw-version-list { list-style:none; padding:0; margin:0; }
.dshfw-version-list .dshfw-version { padding:10px 12px; margin:0 0 4px; border:0; border-radius:8px; }
.dshfw-version-list .dshfw-version.is-current { background:#edf2f8; }
.dshfw-version-head strong { font-weight:600; font-size:13px; overflow-wrap:anywhere; }
.dshfw-version-head small { margin-left:auto; color:#355379; font-size:12px; }
.dshfw-version-id { font:12px ui-monospace,Consolas,monospace; color:var(--dshfw-muted); }
.dshfw-version-list .dshfw-version-meta,.dshfw-version-foot { font-size:12px; color:var(--dshfw-muted); overflow-wrap:anywhere; }
.dshfw-version-foot { display:flex; align-items:center; flex-wrap:wrap; gap:4px 8px; margin-top:4px; }
.dshfw-version-foot button { margin-left:auto; }
.dshfw-rail.is-bottom > .dshfw-message { flex:0 1 auto; margin:4px 12px; max-height:30%; overflow:auto; }
.dshfw-rail .dshfw-text-action:focus-visible { outline:2px solid var(--dshfw-accent); outline-offset:2px; }

.dshfw-root {
  --dshfw-ui: "Segoe UI Variable Text", "Segoe UI", "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  --dshfw-code: "Cascadia Mono", Consolas, "Source Han Sans SC", "Noto Sans CJK SC", monospace;
  font-family:var(--dshfw-ui);
  font-variant-numeric:tabular-nums;
  -webkit-font-smoothing: antialiased;
}
.dshfw-root :is(button,input,select,textarea) {font-family:var(--dshfw-ui)}
.dshfw-origin {display:grid; gap:4px; margin:0 0 14px; padding:12px;background:var(--dshfw-soft);border-radius:var(--dshfw-radius-group); color:var(--dshfw-muted); font-size:13px; overflow-wrap:anywhere}
.dshfw-origin strong{color:var(--dshfw-ink);font-weight:600}
.dshfw-origin span:last-child{font:11px/1.5 var(--dshfw-code)}
.dshfw-root .dshfw-prompt {
  display:flex; flex-direction:column; gap:12px; padding:12px 16px;
  border:1px solid #cdd4df; border-radius:var(--dshfw-radius-panel); background:white;
  box-shadow:0 1px 3px #1f35550a; transition:border-color 140ms,box-shadow 140ms;
}
.dshfw-root .dshfw-prompt:hover{border-color:#9daabd}
.dshfw-root .dshfw-prompt:focus-within{border-color:#5383e9;box-shadow:0 0 0 3px #2563eb13}
.dshfw-root .dshfw-prompt textarea {
  display:block; width:100%; min-height:46px; max-height:min(170px,23vh); margin:0; padding:0 1px;
  font:400 14px/1.6 var(--dshfw-ui); border:0; outline:none; background:transparent;
  color:var(--dshfw-ink); resize:none; overflow-y:auto; box-shadow:none;
}
.dshfw-prompt textarea::placeholder{color:#707b8e}
.dshfw-prompt-actions {
  display:flex; align-items:center; justify-content:flex-end; gap:12px;
  min-height:var(--dshfw-control-size); font-size:12px; line-height:var(--dshfw-control-size);
}
.dshfw-model { margin-right:auto; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:#4e5a6e; }
.dshfw-shortcut { flex:none; white-space:nowrap; color:#637087; user-select:none; }
.dshfw-submit {
  display:inline-flex; align-items:center; justify-content:center; padding:0; line-height:1; flex:none;
  width:var(--dshfw-control-size); height:var(--dshfw-control-size); border:0; border-radius:50%; corner-shape:round;
  background:var(--dshfw-accent); color:white; cursor:pointer; transition:background-color 130ms;
}
.dshfw-submit:hover:not(:disabled){background:#194fc0}
.dshfw-submit:active:not(:disabled){background:#163f96}
.dshfw-submit:disabled{background:#edf0f5;color:#8190a5;cursor:default}
.dshfw-submit:focus-visible{outline:2px solid var(--dshfw-accent);outline-offset:2px}

`;
