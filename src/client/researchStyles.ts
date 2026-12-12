export const RESEARCH_STYLES = `
.fw-lab{
  --dshfw-line:#e1e7ef;--dshfw-muted:#56657a;--dshfw-ink:#1e293b;
  --fw-gutter:16px;--fw-inset:24px;--fw-tint:#eef4ff;--fw-subtle:#f5f7fa;
  background:var(--fw-subtle);overflow:auto;container:fw-workspace / inline-size;font-size:14px;line-height:1.55;
}
.fw-lab .dshfw-header{border-bottom:1px solid var(--dshfw-line);flex-wrap:wrap;gap:12px;padding:12px var(--fw-gutter)}
.fw-lab .dshfw-header b{font-size:15px;font-weight:600;margin-right:4px}
.fw-lab .dshfw-btn,.fw-lab .dshfw-select{font-size:13px;height:36px;border-radius:var(--dshfw-radius-group);padding-inline:12px;gap:8px}
.fw-lab .dshfw-select{max-width:240px}
.fw-lab .dshfw-header .dshfw-select:hover{background:#edf1f6}
.fw-lab h3{font-weight:600;font-size:14px;margin:24px 0 12px}
.fw-lab :is(.fw-content,fieldset)>h3:first-child{margin-top:0}
.fw-lab p,.fw-lab small{color:var(--dshfw-muted);line-height:1.65;overflow-wrap:anywhere}
.fw-lab small{font-size:12px}
.fw-welcome{margin:auto;padding:20px;width:min(90%,680px);text-align:center}
.fw-welcome>div{background:white;padding:48px 20px;border-radius:var(--dshfw-radius-panel);border:1px dashed #bac7d9}
.fw-welcome svg{color:var(--dshfw-accent)}
.fw-welcome h2{font-size:21px;margin:12px 0}
.fw-welcome .dshfw-btn:not(.dshfw-btn-quiet){background:var(--dshfw-accent);color:white;padding:9px 20px;margin:12px 0 0}
.fw-body{display:grid;grid-template-columns:minmax(0,1fr) clamp(312px,31%,400px);gap:var(--fw-gutter);min-height:0;flex:1;padding:var(--fw-gutter)}
.fw-body main,.fw-body aside{display:flex;flex-direction:column;min-height:0;min-width:0;background:white;border:1px solid var(--dshfw-line);border-radius:var(--dshfw-radius-panel);overflow:hidden}
.fw-body nav,.fw-row,.fw-status{display:flex;align-items:center;gap:12px}
.fw-body nav{padding:12px;gap:4px;overflow:auto;flex:none;border-bottom:1px solid var(--dshfw-line);white-space:nowrap}
.fw-body nav button,.fw-status button{color:var(--dshfw-muted);font:inherit;font-weight:500;background:transparent;border:0;cursor:pointer;padding:6px 12px;line-height:22px;border-radius:var(--dshfw-radius-group)}
.fw-body nav button:hover{background:var(--fw-subtle);color:var(--dshfw-ink)}
.fw-body nav button[aria-pressed=true]{color:#1c54c4;background:var(--fw-tint);font-weight:600}
.fw-body nav strong{font-size:13px;color:var(--dshfw-muted);font-weight:500;margin-right:12px}
.fw-body nav .fw-clear{font-size:13px;font-weight:400;padding-inline:8px}
.fw-content,.fw-inspect{overflow:auto;min-height:0;flex:1}
.fw-content{padding:var(--fw-inset)}
.fw-inspect{padding:var(--fw-gutter);overscroll-behavior:contain}
.fw-row,.fw-status{justify-content:space-between;flex-wrap:wrap}
.fw-status{margin:var(--fw-gutter) var(--fw-gutter) 0;border-radius:var(--dshfw-radius-group);background:#e8f0ff;color:#164899;padding:8px 16px;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere;max-height:125px;flex:none}
.fw-status.is-error{background:#fff0ed;color:#a12b20}
.fw-status button,.fw-picks .fw-remove{
  display:inline-grid;place-items:center;padding:0;flex:none;width:var(--dshfw-control-size);height:var(--dshfw-control-size)
}
.fw-status button:hover{background:#132c5010}
.fw-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.fw-version>span{flex:1 1 190px;min-width:0}
.fw-version>b{min-width:5em}
.fw-version .fw-actions .dshfw-btn{height:var(--dshfw-control-size)}
.fw-body fieldset{border:none;margin:0;padding:0;min-width:0}
.fw-body label{display:block;margin-top:8px;font-weight:500;font-size:13px}
.fw-body textarea,.fw-body input,.fw-body select{display:block;resize:vertical;margin:6px 0 12px;width:100%;border:1px solid #d5dce6;border-radius:var(--dshfw-radius-control);background:white;color:inherit;font:inherit}
.fw-body :focus-visible{outline:2px solid var(--dshfw-accent);outline-offset:1px}
.fw-runtime{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin-top:16px}
.fw-modes{display:inline-flex;align-items:center;gap:4px;padding:4px;background:var(--fw-subtle);border-radius:var(--dshfw-radius-group)}
.fw-modes button{display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 12px;border:0;background:transparent;font:inherit;font-weight:500;font-size:13px;color:var(--dshfw-muted);border-radius:var(--dshfw-radius-control);cursor:pointer}
.fw-modes button:hover:enabled{background:var(--fw-tint)}
.fw-modes button[aria-pressed=true]{color:#1d4ed8;background:white;box-shadow:0 1px 3px #152c4c20,0 0 0 1px var(--dshfw-line)}
.fw-modes button:disabled{cursor:default}
.fw-body label.fw-project-field{margin-top:16px}
.fw-project-field small{display:block;font-weight:400;margin-block:4px}
.fw-env{margin-top:16px;font-size:13px}
.fw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}
.fw-body article,.fw-version{padding:10px 0;border-bottom:1px solid var(--dshfw-line);overflow-wrap:anywhere}
.fw-plot{width:100%;position:relative;margin:0 auto 24px}
.fw-plot img{display:block;width:100%;height:auto}
.fw-plot .fw-target{position:absolute;transform:translate(-50%,-50%);width:15px;height:15px;border-radius:50%;padding:0;border:2px solid transparent;background:transparent;cursor:pointer}
.fw-plot .fw-target:hover,.fw-plot .fw-target[aria-pressed=true]{border-color:#1749bd;box-shadow:0 0 0 2px white}
.fw-body .fw-row h3{margin:0}
.fw-section-heading{margin:24px 0 12px}
.fw-inspect .fw-object-line{font-size:13px;line-height:24px;color:var(--dshfw-muted);margin-bottom:18px}
.fw-inspect .fw-source-help{font-size:13px;margin:12px 0}
.fw-stepper{display:flex;align-items:center;gap:8px;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--dshfw-muted)}
.fw-stepper button{display:grid;place-items:center;color:#354359;background:white;border:1px solid #dbe0e7;border-radius:var(--dshfw-radius-control);width:var(--dshfw-control-size);height:var(--dshfw-control-size);padding:0;cursor:pointer}
.fw-stepper button:disabled{color:#acb6c3;background:#f9fafc;cursor:default}
.fw-stepper button:hover:not(:disabled){color:#1d54d0;background:#eef4ff;border-color:#c8dafc}
.fw-body .fw-stepper input{font-size:13px;line-height:26px;text-align:center;font-weight:600;padding:0;margin:0;width:44px;height:var(--dshfw-control-size);color:var(--dshfw-ink);border-color:#dbe0e7;border-radius:var(--dshfw-radius-control)}
.fw-stepper span{line-height:var(--dshfw-control-size)}
.fw-record{border:1px solid var(--dshfw-line);border-radius:var(--dshfw-radius-group);overflow:hidden}
.fw-source-name{display:flex;align-items:center;gap:8px;font-weight:500;min-width:0;line-height:1.5}
.fw-source-name span{overflow-wrap:anywhere}
.fw-source-name svg{color:#516c91;flex:none}
.fw-record .fw-source-name{padding:12px 16px;background:var(--fw-subtle);border-bottom:1px solid var(--dshfw-line)}
.fw-source-name small{margin-left:auto;white-space:nowrap;font-weight:400}
.fw-fields{margin:0;font-size:14px}
.fw-fields>div{display:grid;grid-template-columns:minmax(0,45%) minmax(0,1fr);gap:14px;align-items:baseline;padding:10px 0}
.fw-fields>div+div{border-top:1px solid #eef1f5}
.fw-fields dt,.fw-fields dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.fw-fields dt{color:var(--dshfw-muted);font-size:13px}
.fw-fields dd{font-weight:500;color:#162337}
.fw-fields dd span{color:var(--dshfw-muted);font-weight:400}
.fw-record .fw-fields{margin:2px 16px}
.fw-inspect>.fw-fields{padding:2px 16px;background:var(--fw-subtle);border-radius:var(--dshfw-radius-group)}
.fw-empty-chat p,.fw-message p{font-size:14px;white-space:pre-wrap;word-break:break-word}
.fw-message p{margin:6px 0;color:var(--dshfw-ink)}
.fw-message b{font-weight:600}
.fw-compose{flex:none;padding:12px var(--fw-gutter) var(--fw-gutter);background:var(--dshfw-surface);border:0}
.fw-compose>small{display:block;padding:8px 3px 0;font-size:12px;line-height:1.5}
.fw-compose .fw-hint-warn{color:var(--dshfw-warn)}
.fw-lab .dshfw-header .fw-context{align-self:center}
.fw-context{display:flex;align-items:center;gap:6px;align-self:flex-start;max-width:100%;border-radius:var(--dshfw-radius-control);background:var(--fw-tint);padding:4px 8px;color:#2452a2;font-size:12px;font-weight:500}
.fw-context svg{flex:none}
.fw-body fieldset :is(input,select,textarea),.fw-review textarea{
  padding:9px 12px;line-height:1.6;font-size:14px;border-radius:var(--dshfw-radius-group);
  transition:border-color 130ms,box-shadow 130ms;
}
.fw-body fieldset :is(input,select,textarea):focus,.fw-review textarea:focus,.fw-body .fw-stepper input:focus{
  border-color:#5383e9;box-shadow:0 0 0 3px #2563eb13;outline:0;
}
.fw-body pre,.fw-body fieldset .fw-code{font:13px/1.65 var(--dshfw-code);color:#273d54;background:#f7f9fc}
.fw-body fieldset .fw-code:focus{background:#fff}
.fw-profile{padding:16px;margin-top:16px;background:var(--fw-subtle);border-radius:var(--dshfw-radius-group);display:grid;gap:8px;overflow-wrap:anywhere}
.fw-profile>div:not(.fw-row){font-size:13px;color:var(--dshfw-muted)}
.fw-profile>small{font:11.5px/1.55 var(--dshfw-code);color:#687487}
.fw-table-wrap{max-width:100%;overflow:auto;border:1px solid var(--dshfw-line);border-radius:var(--dshfw-radius-group)}
.fw-data-table{border-collapse:collapse;color:var(--dshfw-ink);width:100%;text-align:left;font-size:13px;white-space:nowrap}
.fw-data-table th,.fw-data-table td{padding:9px 12px;text-align:left;line-height:1.55}
.fw-data-table th{background:#f6f8fb;font-weight:500;color:#45556a}
.fw-data-table tbody th{background:transparent;color:var(--dshfw-muted);font-weight:400}
.fw-data-table tr{border-bottom:1px solid #e9edf2}
.fw-data-table tbody tr:last-child{border:0}
.fw-data-table tbody tr:hover{background:#f5f9ff}
.fw-review{display:flex;flex-direction:column;align-items:flex-end;margin:16px 0 24px}
.fw-review textarea{margin:0 0 12px;min-height:80px}
.fw-snapshot{margin-top:18px;border-top:1px solid var(--dshfw-line)}
.fw-context-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fw-body pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;border-radius:var(--dshfw-radius-group)}
.fw-body .fw-review-note{font:inherit;overflow-wrap:anywhere;margin:14px 0 0}
.fw-result{display:grid;gap:8px;padding:16px var(--fw-gutter);background:var(--fw-subtle);border-radius:var(--dshfw-radius-group);overflow-wrap:anywhere;margin-bottom:12px}
.fw-metrics{display:flex;gap:8px 24px;align-items:baseline;flex-wrap:wrap;font-size:13px;color:var(--dshfw-muted)}
.fw-metrics b{font-size:16px;font-weight:600;color:var(--dshfw-ink);margin-right:2px}
.fw-verdict{display:flex;align-items:center;gap:6px;color:var(--dshfw-ok);font-size:13px}
.fw-verdict.is-error{color:var(--dshfw-error)}
.fw-result+small{display:block;margin-inline:4px}
.fw-tools,.fw-tools>div,.fw-tools>div button,.fw-palette,.fw-picks>div,.fw-picks button{display:flex;align-items:center;gap:8px}
.fw-tools{gap:8px;flex-wrap:wrap}
.fw-tools>div{background:var(--fw-subtle);border-radius:var(--dshfw-radius-group);padding:3px;gap:2px}
.fw-tools button,.fw-link,.fw-picks button{background:transparent;border:0;font:inherit;font-size:13px;cursor:pointer;color:var(--dshfw-muted);padding:6px 10px;border-radius:var(--dshfw-radius-control)}
.fw-tools button[aria-pressed=true]{color:#1752bd;background:white;box-shadow:0 1px 3px #223b6021;font-weight:500}
.fw-tools svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}
.fw-tools .fw-link,.fw-link{padding:2px 4px;color:#2456a1}
.fw-tools button,.fw-tools .fw-link,.fw-tools small{display:inline-flex;align-items:center;min-height:var(--dshfw-control-size);line-height:20px;padding-block:0}
.fw-tools small,.fw-tools .fw-link{padding-inline:6px}
.fw-tools button:hover,.fw-link:hover,.fw-picks button:hover{background:var(--fw-tint)}
.fw-restore{font-size:12px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fw-plot{user-select:none;outline:none;touch-action:pan-y}
.fw-plot img{pointer-events:none}
.fw-plot .fw-target.is-area,.fw-region,.fw-brush{position:absolute;transform:none;min-width:3px;min-height:4px;border-radius:2px;padding:0;cursor:pointer;border:none;background:transparent}
.fw-plot .fw-target.is-area:is(:hover,[aria-pressed=true]){box-shadow:inset 0 0 0 2px #124fcf,inset 0 0 0 3px white;background:#ffffff22}
.fw-region:hover,.fw-region:focus-visible{outline:1px solid #5288dc;outline-offset:3px;background:#347aff13}
.fw-lines,.fw-brush{pointer-events:none}
.fw-lines{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.fw-lines polyline{fill:none;stroke:transparent;stroke-width:12px;pointer-events:stroke;cursor:pointer}
.fw-lines polyline:hover{stroke:#477bd52b}
.fw-plot.is-brushing{cursor:crosshair;touch-action:none}
.fw-plot.is-brushing :is(button,polyline){pointer-events:none}
.fw-brush{border:1px solid #3672d4;background:#3672d422}
.fw-data-table tr:has(.fw-link){cursor:pointer}
.fw-data-table tr.is-linked{background:var(--fw-tint)}
.fw-data-table .fw-link{padding:0}
.fw-body .fw-palette{display:flex;gap:12px;padding:6px 8px;border-radius:var(--dshfw-radius-group);cursor:pointer}
.fw-palette.is-active,.fw-palette:hover{background:var(--fw-subtle)}
.fw-body .fw-props .fw-palette input{height:30px;width:36px;padding:2px;margin:0;cursor:pointer}
.fw-palette span,.fw-picks button span,.fw-picks button b{overflow-wrap:anywhere;min-width:0}
.fw-palette small,.fw-picks strong{margin-left:auto;white-space:nowrap}
.fw-props p,.fw-picks+p{font-size:13px}
.fw-picks>div{border-bottom:1px solid var(--dshfw-line);padding-block:4px}
.fw-picks button:first-child{flex:1;min-width:0;min-height:var(--dshfw-control-size);padding-block:4px;line-height:20px;text-align:left}
.fw-picks b,.fw-picks strong{color:var(--dshfw-ink);font-weight:500}
.fw-body aside nav button{padding-inline:8px}
.fw-body aside nav{gap:2px}
.fw-body aside nav .dshfw-header-spacer{min-width:0}
.fw-body aside nav .fw-clear{font-size:12px}
.fw-trial{overflow-wrap:anywhere}
.fw-body fieldset.fw-trial{padding:16px;margin-block:12px;background:var(--fw-subtle);border-radius:var(--dshfw-radius-group)}
.fw-inspect .fw-omitted{white-space:pre-wrap;color:#874c14;background:#fff7eb;border-radius:var(--dshfw-radius-group);padding:12px}
.fw-inspect>.fw-section-heading:first-child{margin-top:0}
.fw-compare{margin-bottom:12px}
.fw-compare>div{min-width:0;overflow-wrap:anywhere}
.fw-body aside{container:fw-inspector / size}
@container fw-inspector (max-height:750px){
  .fw-body aside .fw-inspect{padding-block:8px}
  .fw-context{padding-block:2px}
  .fw-inspect .fw-object-line{margin-bottom:8px}
  .fw-inspect .fw-section-heading,.fw-inspect>h3{margin:10px 0 6px}
  .fw-record .fw-source-name{padding-block:8px}
  .fw-fields>div{padding-block:5px}
  .fw-compose{padding-block:8px}
  .fw-compose .dshfw-prompt{gap:6px;padding-block:8px}
}
@container fw-workspace (max-width:1000px){
  .fw-body{--fw-gutter:12px;--fw-inset:16px}
  .fw-body nav{padding:8px}
  .fw-body nav button{padding-inline:8px}
  .fw-metrics{column-gap:12px}
}
@container fw-workspace (max-width:750px){
  .fw-body{display:flex;flex-direction:column;overflow:auto}
  .fw-body main{min-height:420px;flex:1}
  .fw-body aside{min-height:530px}
  .fw-lab .dshfw-select{max-width:150px}
}
@container fw-workspace (max-width:470px){
  .fw-body{padding:8px;--fw-inset:12px}
  .fw-body main{min-height:370px}
  .fw-body nav{font-size:13px}
  .fw-grid{grid-template-columns:1fr}
  .fw-lab .dshfw-header{gap:8px;padding:8px 12px}
}


`;
