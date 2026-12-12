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
.dshfw-root button > svg { display: block; flex: none; pointer-events: none; }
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
.dshfw-railbody { flex: 1; min-height: 0; overflow: auto; padding: 12px 12px 18px; }
.dshfw-section-title { display: flex; align-items: center; gap: 6px; margin: 0 0 7px; font-size: 13px; font-weight: 600; letter-spacing: 0.02em; color: var(--dshfw-muted); }
.dshfw-hint { font-size: 13px; line-height: 1.55; color: var(--dshfw-muted); }
.dshfw-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; }
.dshfw-kv { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 9px 14px; font-size: 12px; }
.dshfw-kv dt { color: var(--dshfw-muted); font-weight: 600; }
.dshfw-kv dd { margin: 0; min-width: 0; word-break: break-word; }
.dshfw-evidence { width: 100%; border-collapse: collapse; font-size: 13px; }
.dshfw-evidence th, .dshfw-evidence td { padding: 4px 5px; text-align: left; vertical-align: middle; }
.dshfw-evidence th { position: sticky; top: 0; background: #f4f6f8; font-weight: 600; color: var(--dshfw-muted); z-index: 1; }
.dshfw-evidence tbody tr:nth-child(even) { background: #f9fafb; }
.fw-shell .dshfw-header{padding:6px 16px;gap:4px;min-height:46px;flex-wrap:wrap;border-bottom:1px solid var(--dshfw-line)}
.fw-shell .dshfw-header .dshfw-select{font-size:14px;color:var(--dshfw-ink);font-weight:500;padding-inline:4px;min-width:78px;max-width:52%;field-sizing:content;cursor:pointer;border:0;background:white}
.fw-shell .dshfw-header .dshfw-select:hover{background:var(--dshfw-soft)}


.fw-shell .fw-action,.fw-shell .dshfw-link-selection{
 display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:32px;height:32px;padding:0 7px;flex:none;
 background:transparent;color:var(--dshfw-muted);font-size:13px;border-radius:var(--dshfw-radius-control);border:none;cursor:pointer
}


.fw-shell .fw-action:hover:enabled,.fw-shell .dshfw-link-selection:hover:enabled{background:var(--dshfw-soft);color:var(--dshfw-ink)}

.fw-shell .fw-export,.fw-shell .dshfw-link-selection[aria-pressed=true]{color:#2457b0}
.fw-shell .dshfw-link-selection[data-error=true]{color:#ac4329}
.fw-shell .dshfw-header button:disabled{cursor:default;opacity:.5}
.fw-shell .fw-detail-tabs{
 display:flex;align-items:center;align-self:stretch;flex:none;flex-wrap:wrap;overflow:visible;white-space:nowrap;
 background:transparent;border:0;border-radius:0;margin:0;padding:0 16px;gap:0 20px;min-height:40px
}
.fw-shell .fw-detail-tabs>button{
 display:inline-flex;align-items:center;justify-content:center;flex:none;position:relative;border:0;
 padding:0;min-width:0;height:40px;color:var(--dshfw-muted);font-size:13px;font-weight:400;
 box-shadow:none;background:none;cursor:pointer
}
.fw-shell .fw-detail-tabs>button:hover{color:var(--dshfw-ink)}
.fw-shell .fw-detail-tabs>button[aria-pressed=true]{color:#224f9b;font-weight:600}
.fw-shell .fw-detail-tabs>button[aria-pressed=true]::after{content:"";position:absolute;inset:auto 0 2px;height:2px;border-radius:2px;background:#4175d1}
.fw-shell .fw-action[aria-pressed=true]{color:#2457b0;background:#edf4ff}
@container (max-width:560px){
 .fw-shell .dshfw-header{padding:6px 10px;gap:2px}

 .fw-shell .dshfw-header-spacer{min-width:0}
 .fw-shell .dshfw-header .dshfw-select{min-width:0;max-width:calc(100% - 166px);font-size:13px}

 .fw-shell .fw-action.fw-export span{display:none}
 .fw-shell .fw-detail-tabs{gap:0 14px;padding-inline:12px}
}
`;
