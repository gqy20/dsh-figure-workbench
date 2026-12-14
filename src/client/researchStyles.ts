export const RESEARCH_STYLES = `
.fw-lab .fw-activity{display:flex;align-items:center;gap:12px;border:0;border-bottom:1px solid var(--dshfw-line);padding:9px var(--fw-inset);background:#f8fafc;font:inherit;font-size:13px;color:var(--dshfw-muted);cursor:pointer;text-align:left;width:100%;min-width:0;flex:none}
.fw-lab .fw-activity:hover{background:#f0f5fc}
.fw-activity span:first-child,.fw-activity b{display:flex;align-items:center;white-space:nowrap;font-weight:500;color:var(--dshfw-ink);gap:8px}
.fw-activity span:nth-child(2){flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fw-activity b{color:var(--dshfw-accent);font-weight:400}
.fw-activity i{width:7px;height:7px;background:#72869c;border-radius:50%}
.fw-activity[data-live=true] i{background:#2563eb;box-shadow:0 0 0 4px #dfeaff}
.fw-activity[data-warn=true] i{background:#bd4a27;box-shadow:none}
.fw-lab .fw-activity[data-warn=true]{background:#fff6f0;color:#943813}
.fw-timeline .fw-event{display:grid;grid-template-columns:70px minmax(0,1fr);gap:12px;padding:12px 0;border-bottom:1px solid var(--dshfw-line);font-size:13px}
.fw-event time{font-variant-numeric:tabular-nums;color:var(--dshfw-muted)}
.fw-event p{margin:3px 0 0}
.fw-event[data-error=true] strong,.fw-governance .fw-retired{color:#ad391f}
.fw-governance table{border-collapse:collapse;width:100%;font-size:13px}
.fw-governance td,.fw-governance th{padding:7px 8px;text-align:left;border-bottom:1px solid var(--dshfw-line);overflow-wrap:anywhere;white-space:normal}
.fw-governance pre,.fw-event pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 12px;font-size:12px}
.fw-lab .fw-trial-summary h3{margin:0}
.fw-lab .fw-trial-summary p{margin:6px 0}
.fw-lab .fw-trial-summary .fw-fields{max-width:480px}
.fw-lab .fw-governance h3{margin:16px 0 4px}
.fw-lab .fw-governance p{margin:5px 0 12px}

.fw-lab td.fw-changed{background:#eff6ff;color:#1753a7}
.fw-lab .fw-clean-diff{margin-bottom:10px;color:#1753a7}
.fw-lab .fw-steps{display:grid;gap:6px;margin:12px 0;color:var(--dshfw-muted);font-size:13px}
.fw-lab .fw-steps b{color:var(--dshfw-ink);font-weight:550}
.fw-lab{
  --dshfw-line:#ebedf0;--dshfw-muted:#626975;--dshfw-ink:#202329;
  --fw-edge:#dfe3e8;--fw-rail:24px;
  --fw-gutter:16px;--fw-inset:24px;--fw-tint:#eef4ff;--fw-subtle:#f6f7f9;
  background:white;overflow:auto;container:fw-workspace / inline-size;font-size:14px;line-height:1.55;
}
.fw-lab .dshfw-btn,.fw-lab .dshfw-select{font-size:13px;height:var(--dshfw-control-size);border-radius:var(--dshfw-radius-group);padding-inline:10px;gap:6px}
.fw-lab .dshfw-btn:not(.dshfw-btn-primary){border-color:transparent;color:var(--dshfw-muted);background:transparent}
.fw-lab .dshfw-btn:not(.dshfw-btn-primary):hover:enabled{color:var(--dshfw-ink);background:var(--fw-subtle)}
.fw-lab h3{font-weight:600;font-size:14px;margin:24px 0 12px}
.fw-lab :is(.fw-content,fieldset)>h3:first-child{margin-top:0}
.fw-lab p,.fw-lab small{color:var(--dshfw-muted);line-height:1.65;overflow-wrap:anywhere}
.fw-lab small{font-size:12px}
.fw-welcome{margin:auto;display:grid;justify-items:center;gap:12px;width:min(80%,264px);padding:12px 0}
.fw-dropzone{display:grid;place-items:center;width:100%;height:clamp(76px,16vh,136px);border:1.5px dashed #adc4ee;border-radius:var(--dshfw-radius-panel);background:#f8faff;color:var(--dshfw-accent);cursor:pointer}
.fw-dropzone:hover:enabled,.fw-dropzone[data-dragging=true]{background:#edf4ff;border-color:var(--dshfw-accent)}
.fw-dropzone[data-dragging=true]{border-style:solid}
.fw-dropzone:focus-visible{outline:2px solid var(--dshfw-accent);outline-offset:3px}
.fw-dropzone:disabled{opacity:.5;cursor:wait}
.fw-body{display:grid;grid-template-columns:minmax(0,1fr) clamp(370px,40%,540px);min-height:0;flex:1}
.fw-body main,.fw-body aside{display:flex;flex-direction:column;min-height:0;min-width:0;overflow:hidden}
.fw-body nav,.fw-row,.fw-status{display:flex;align-items:center;gap:12px}
.fw-body main{container:fw-main / inline-size}
.fw-body nav{flex:none;overflow:auto;padding-inline:var(--fw-inset);gap:24px;white-space:nowrap}
.fw-body nav>button,.fw-status button{color:var(--dshfw-muted);font:inherit;background:transparent;border:0;cursor:pointer;padding:0}
.fw-body nav>button{position:relative;height:56px}
.fw-lab .fw-body nav>button:focus-visible{outline-offset:-2px}
.fw-body nav>button:hover,.fw-body nav>button[aria-pressed=true]{color:var(--dshfw-ink)}
.fw-body nav>button[aria-pressed=true]::after{content:"";position:absolute;inset:auto 0 6px;height:2px;border-radius:2px;background:var(--dshfw-accent)}
.fw-body nav .fw-clear{font-size:12px;font-weight:400}
.fw-content,.fw-inspect{overflow:auto;min-height:0;flex:1}
.fw-content{padding:var(--fw-inset)}
.fw-inspect{padding:var(--fw-gutter) var(--fw-rail);overscroll-behavior:contain}
.fw-row,.fw-status{justify-content:space-between;flex-wrap:wrap}
.fw-status{background:#f4f7fc;color:#355585;padding:4px var(--fw-inset);font-size:13px;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere;max-height:125px;flex:none}
.fw-status.is-error{background:#fff0ed;color:#a12b20}
.fw-status button,.fw-picks .fw-remove{
  display:inline-grid;place-items:center;padding:0;flex:none;width:var(--dshfw-control-size);height:var(--dshfw-control-size)
}
.fw-status button:hover{background:#132c5010}
.fw-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.fw-version>span{flex:1 1 190px;min-width:0}
.fw-version>b{min-width:5em;font-weight:500}
.fw-version>span small{display:block;margin-top:4px}
.fw-version+.fw-env{margin-top:var(--fw-inset)}
.fw-version .fw-actions .dshfw-btn{height:var(--dshfw-control-size)}
.fw-body fieldset{border:none;margin:0;padding:0;min-width:0}
.fw-body label{display:block;margin-top:8px;font-weight:500;font-size:13px}
.fw-body textarea,.fw-body input,.fw-body select{display:block;resize:vertical;margin:6px 0 12px;width:100%;border:1px solid var(--fw-edge);border-radius:var(--dshfw-radius-control);background:white;color:inherit;font:inherit}
.fw-body :focus-visible{outline:2px solid var(--dshfw-accent);outline-offset:1px}
.fw-modes{display:inline-flex;align-items:center;gap:4px}
.fw-modes button{display:inline-flex;align-items:center;justify-content:center;height:var(--dshfw-control-size);padding:0 10px;border:0;background:transparent;font:inherit;font-size:13px;color:var(--dshfw-muted);border-radius:var(--dshfw-radius-control);cursor:pointer}
.fw-modes button:hover:enabled{background:var(--fw-subtle);color:var(--dshfw-ink)}
.fw-modes button[aria-pressed=true]{color:#2453b2;background:var(--fw-tint)}
.fw-modes button:disabled{cursor:default}
.fw-modes button:disabled:not([aria-pressed=true]){color:#737986}
.fw-env{margin-top:16px;font-size:13px}
.fw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}
.fw-body article,.fw-version{padding:10px 0;border-bottom:1px solid var(--dshfw-line);overflow-wrap:anywhere}
.fw-plot{width:100%;position:relative;margin:0 auto 24px}
.fw-plot .fw-label-move{position:absolute;touch-action:none;background:transparent;cursor:grab;padding:0;border:none}
.fw-plot .fw-label-move:hover{outline:1px dashed var(--dshfw-accent)}
.fw-plot .fw-label-move:active{cursor:grabbing}
.fw-body .fw-palette select{width:auto;min-width:80px;height:30px;margin:0;font-size:13px}
.fw-plot img{display:block;width:100%;height:auto}
.fw-plot .fw-target{position:absolute;transform:translate(-50%,-50%);width:15px;height:15px;border-radius:50%;corner-shape:round;padding:0;border:2px solid transparent;background:transparent;cursor:pointer}
.fw-plot .fw-target:hover,.fw-plot .fw-target[aria-pressed=true]{border-color:var(--dshfw-accent);box-shadow:0 0 0 1px white}
.fw-body .fw-row h3{margin:0}
.fw-body .fw-link:focus-visible,.fw-body .fw-stepper button:focus-visible{outline-offset:-2px}
.fw-body .fw-stepper button:focus-visible{background:var(--fw-tint)}
.fw-body .fw-review button:disabled{background:var(--fw-subtle);color:var(--dshfw-muted);opacity:1}
.fw-section-heading{margin:24px 0 12px}
.fw-inspect .fw-object-line{font-size:13px;line-height:24px;color:var(--dshfw-muted);margin-bottom:18px}
.fw-inspect .fw-source-help{font-size:13px;margin:12px 0}
.fw-stepper{display:flex;align-items:center;gap:2px;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--dshfw-muted)}
.fw-stepper button{display:grid;place-items:center;color:var(--dshfw-muted);background:transparent;border:0;border-radius:var(--dshfw-radius-control);width:var(--dshfw-control-size);height:var(--dshfw-control-size);padding:0;cursor:pointer}
.fw-stepper button:disabled{color:#bdc3cb;cursor:default}
.fw-stepper button:hover:enabled,.fw-body .fw-stepper input:hover{color:var(--dshfw-ink);background:var(--fw-subtle)}
.fw-body .fw-stepper input{font-size:13px;text-align:center;padding:0;margin:0;width:40px;height:var(--dshfw-control-size);color:var(--dshfw-ink);border-color:transparent;resize:none}
.fw-stepper span{line-height:var(--dshfw-control-size);padding-right:6px}
.fw-source-name{display:flex;align-items:center;gap:8px;font-weight:500;min-width:0;line-height:1.5}
.fw-source-name span{overflow-wrap:anywhere}
.fw-source-name svg{color:#516c91;flex:none}
.fw-record .fw-source-name{font-size:13px;font-weight:400;color:var(--dshfw-muted);margin-bottom:6px}
.fw-source-name small{margin-left:auto;white-space:nowrap;font-weight:400}
.fw-fields{margin:0;font-size:14px}
.fw-fields>div{display:grid;grid-template-columns:minmax(0,45%) minmax(0,1fr);gap:14px;align-items:baseline;padding:7px 0}
.fw-fields dt,.fw-fields dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.fw-fields dt{color:var(--dshfw-muted);font-size:13px}
.fw-fields dd{font-weight:400;color:var(--dshfw-ink)}
.fw-fields dd span{color:var(--dshfw-muted);font-weight:400}
.fw-inspect>.fw-fields{padding-block:4px}
.fw-body fieldset :is(input,select,textarea),.fw-review textarea{
  padding:8px 12px;line-height:1.6;font-size:14px;font-weight:400;border-radius:var(--dshfw-radius-group);
  transition:border-color 130ms,box-shadow 130ms;
}
.fw-body fieldset :is(input,select,textarea):focus,.fw-review textarea:focus,.fw-body .fw-stepper input:focus{
  border-color:#5383e9;box-shadow:0 0 0 3px #2563eb13;outline:0;
}
.fw-body pre{font:13px/1.65 var(--dshfw-code);color:#303c4c;background:var(--fw-subtle);border-color:transparent}
.fw-profile{padding:16px;margin-top:16px;background:var(--fw-subtle);border-radius:var(--dshfw-radius-group);display:grid;gap:8px;overflow-wrap:anywhere}
.fw-columns{margin:0;font-size:13px;font-variant-numeric:tabular-nums}
.fw-columns>div{display:flex;justify-content:space-between;gap:16px;padding:6px 0}
.fw-columns dd{margin:0;white-space:nowrap;color:var(--dshfw-muted)}
.fw-profile>small{font:11.5px/1.55 var(--dshfw-code);color:#687487}
.fw-table-wrap{max-width:100%;max-height:60vh;overflow:auto;border-radius:var(--dshfw-radius-group)}
.fw-data-table{border-collapse:collapse;color:var(--dshfw-ink);width:100%;text-align:left;font-size:13px;white-space:nowrap}
.fw-data-table th,.fw-data-table td{padding:9px 12px;text-align:left;line-height:1.55}
.fw-data-table th{background:var(--fw-subtle);font-weight:400;color:var(--dshfw-muted)}
.fw-data-table tbody th{background:transparent;color:var(--dshfw-muted);font-weight:400}
.fw-data-table tr{border-bottom:1px solid var(--dshfw-line)}
.fw-data-table tbody tr:last-child{border:0}
.fw-data-table tbody tr:hover{background:#f5f9ff}
.fw-review{display:flex;flex-direction:column;align-items:flex-end;margin:16px 0 24px}
.fw-review textarea{margin:0 0 12px;min-height:80px}
.fw-snapshot{margin-top:18px;border-top:1px solid var(--dshfw-line)}
.fw-body pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:12px;border-radius:var(--dshfw-radius-group)}
.fw-body .fw-review-note{font:inherit;overflow-wrap:anywhere;margin:14px 0 0}
.fw-result{display:grid;gap:8px;padding:16px var(--fw-gutter);background:var(--fw-subtle);border-radius:var(--dshfw-radius-group);overflow-wrap:anywhere;margin-bottom:12px}
.fw-canvas{display:flex;flex-direction:column;gap:var(--fw-gutter);padding-block:var(--fw-gutter)}
.fw-canvas>*{flex:none}
.fw-stage{display:grid;place-items:center;container-type:size;flex:1;min-height:min(180px,42cqw)}
.fw-stage .fw-plot{margin:0;width:min(100%,calc(100cqh * var(--fw-aspect,1.5)))}
.fw-summary{padding-top:8px;font-size:13px}
.fw-summary,.fw-compare,.fw-data-table,.fw-section-heading,.fw-version{font-variant-numeric:tabular-nums}
.fw-metrics{display:flex;gap:4px 16px;align-items:center;flex-wrap:wrap;color:var(--dshfw-muted)}
.fw-metrics b{font-weight:600;color:var(--dshfw-ink)}
.fw-analysis{display:flex;flex-wrap:wrap;gap:12px 24px;margin:0 0 12px}
.fw-analysis:empty{display:none}
.fw-analysis dt{color:var(--dshfw-muted);font-size:12px}
.fw-analysis dd{font-size:15px;font-weight:600;margin:2px 0 0}
.fw-analysis>div{max-width:100%;overflow-wrap:anywhere}
.fw-verdict{display:flex;align-items:center;gap:6px;color:var(--dshfw-muted);font-size:13px}
.fw-verdict svg{color:var(--dshfw-ok)}
.fw-verdict.is-error{color:var(--dshfw-error);overflow-wrap:anywhere}
.fw-tools,.fw-palette,.fw-picks>div,.fw-picks button{display:flex;align-items:center;gap:8px}
.fw-tools .fw-modes{gap:2px}
.fw-tools .fw-modes button{gap:6px;padding-inline:10px}
.fw-tools svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}
.fw-link,.fw-picks button{background:transparent;border:0;font:inherit;font-size:13px;cursor:pointer;color:var(--dshfw-muted);padding:6px 10px;border-radius:var(--dshfw-radius-control)}
.fw-link{display:inline-flex;align-items:center;gap:4px;padding:2px 4px;color:#2456a1}
.fw-link:hover,.fw-picks button:hover{background:var(--fw-tint)}
.fw-tools .fw-link,.fw-compare-bar .fw-link,.fw-summary .fw-link{min-height:var(--dshfw-control-size)}
.fw-data-bar+.fw-section-heading{overflow-wrap:anywhere;font-size:13px;color:var(--dshfw-muted);margin:16px 0 10px}
.fw-data-bar .fw-modes{flex-wrap:wrap}
.fw-table-wrap thead th{position:sticky;top:0}
.fw-table-wrap tbody tr{scroll-margin-top:44px}
.fw-comparison-values{table-layout:fixed;margin-top:var(--fw-inset);white-space:normal;overflow-wrap:anywhere}
.fw-comparison-values :is(td,thead th:not(:first-child)){text-align:right}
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
.fw-body .fw-props label:not(.fw-palette){display:grid;grid-template-columns:5em minmax(0,1fr);gap:12px;align-items:center;color:var(--dshfw-muted);font-weight:400}
.fw-body .fw-props input[type=text]{margin:0;color:var(--dshfw-ink);padding:6px 10px;background:var(--fw-subtle);border-color:transparent}
.fw-body .fw-props input[type=text]:hover{border-color:var(--fw-edge)}
.fw-body .fw-props input[type=text]:focus{background:white;border-color:#5383e9}
.fw-body .fw-palette{display:flex;gap:8px;margin:0;padding:4px 8px 4px 0;border-radius:var(--dshfw-radius-group);font-weight:400;cursor:pointer}
.fw-palette.is-active,.fw-palette:hover{background:var(--fw-subtle)}
.fw-body .fw-props .fw-palette input{appearance:none;flex:none;height:var(--dshfw-control-size);width:var(--dshfw-control-size);padding:7px;margin:0;cursor:pointer;background:transparent;border:0;resize:none}
.fw-palette input::-webkit-color-swatch-wrapper{padding:0}
.fw-palette input::-webkit-color-swatch{border:0;border-radius:50%;corner-shape:round;box-shadow:inset 0 0 0 1px #0001}
.fw-palette input::-moz-color-swatch{border:0;border-radius:50%;box-shadow:inset 0 0 0 1px #0001}
.fw-palette span,.fw-picks button span,.fw-picks button b{overflow-wrap:anywhere;min-width:0}
.fw-palette small,.fw-picks strong{margin-left:auto;white-space:nowrap}
.fw-props .fw-apply{position:sticky;bottom:-8px;background:white;justify-content:flex-end;border-top:1px solid var(--fw-edge);padding-block:8px;gap:8px;z-index:2}
.fw-props p,.fw-picks+p{font-size:13px}
.fw-picks>div{border-bottom:1px solid var(--dshfw-line);padding-block:4px}
.fw-picks button:first-child{flex:1;min-width:0;min-height:var(--dshfw-control-size);padding-block:4px;line-height:20px;text-align:left}
.fw-picks b,.fw-picks strong{color:var(--dshfw-ink);font-weight:500}
.fw-body aside nav{gap:16px;padding-inline:var(--fw-rail)}
.fw-body aside nav .dshfw-header-spacer{min-width:0}
.fw-trial{overflow-wrap:anywhere}

.fw-inspect .fw-omitted{white-space:pre-wrap;color:#874c14;background:#fff7eb;border-radius:var(--dshfw-radius-group);padding:12px}
.fw-inspect>.fw-section-heading:first-child{margin-top:0}
.fw-history{margin-bottom:12px}
.fw-compare-bar{gap:8px}
.fw-compare-bar .fw-link{color:var(--dshfw-muted);white-space:nowrap}
.fw-body .fw-add-version{font:inherit;font-size:13px;color:#2456a1;cursor:pointer;border:0;padding:0 4px;resize:none;width:auto;max-width:110px;margin:0;height:var(--dshfw-control-size);field-sizing:content}
.fw-body .fw-add-version:hover{background:var(--fw-subtle)}
.fw-compare-note{margin:10px 0 12px;min-height:24px}
.fw-compare{gap:16px 24px}
.fw-compare section,.fw-code-pair>div{min-width:0}
.fw-compare section>.fw-row{gap:8px;min-height:32px}
.fw-compare h3 span{margin-left:8px;font-size:12px;font-weight:400;color:#2456a1}
.fw-compare .fw-actions{gap:0}
.fw-compare .fw-link{height:32px;width:30px;justify-content:center;color:var(--dshfw-muted)}
.fw-compare .fw-plot{margin:4px auto 0}
.fw-compare.is-zoomed{grid-template-columns:minmax(0,1fr)}
.fw-code-pair{margin-top:16px}
.fw-code-pair .fw-row{min-height:32px}
.fw-deltas{align-self:center;padding-inline:8px}
.fw-deltas h3{margin:0 0 12px}
.fw-content>.fw-deltas{margin-top:24px;padding:0}
.fw-deltas :is(td,th){padding:8px;text-align:right}
.fw-deltas th:first-child{text-align:left}
.fw-deltas td .fw-link{padding:2px 0}
.fw-deltas small{display:block;margin-top:12px}
.fw-evidence{display:grid;grid-template-columns:minmax(94px,20%) minmax(0,1fr);gap:16px;font-size:13px;padding:16px 0;border-bottom:1px solid var(--dshfw-line);overflow-wrap:anywhere}
.fw-evidence p{margin:4px 0 0}
.fw-analysis-record h2{font-size:18px;font-weight:600;margin:28px 0 8px;overflow-wrap:anywhere}
.fw-analysis-record p{font-size:13px}
.fw-analysis-record .fw-modes{margin-top:12px}
.fw-analysis-record pre,.fw-code-pair pre{tab-size:4}
@container fw-main (max-width:640px){
  .fw-tools .fw-modes button{padding-inline:8px}
  .fw-tools .fw-modes button span{display:none}
  .fw-data-bar .fw-modes button{padding-inline:8px}
  .fw-grid.fw-code-pair{grid-template-columns:1fr}
  .fw-grid.fw-compare{gap:12px 16px}
  .fw-compare section>.fw-row{gap:4px}
  .fw-compare .fw-link{width:26px}
  .fw-compare .fw-row small{font-size:11px}
  .fw-compare-note{margin:6px 0}
  .fw-deltas{padding:0}
  .fw-deltas :is(td,th){padding:6px}
  .fw-compare-bar .fw-modes button{padding-inline:6px}
}
@container fw-main (max-width:510px){
  .fw-grid.fw-compare{grid-template-columns:1fr}
  .fw-tools{margin-left:auto;padding-block:4px}
  .fw-tools .fw-modes button span{display:inline}
}

.fw-body aside{container:fw-inspector / size;border-left:1px solid var(--dshfw-line)}
@container fw-inspector (max-height:750px){
  .fw-body aside .fw-inspect{padding-block:8px}
  .fw-inspect .fw-object-line{margin-bottom:8px}
  .fw-inspect .fw-section-heading,.fw-inspect>h3{margin:10px 0 6px}
  .fw-fields>div{padding-block:4px}
}
@container fw-workspace (max-width:1000px){
  .fw-body,.fw-lab .dshfw-header{--fw-gutter:12px;--fw-inset:16px;--fw-rail:16px}
  .fw-body nav>button{height:44px}
  .fw-metrics{column-gap:12px}
}
@container fw-workspace (max-width:470px){
  .fw-body{--fw-inset:12px;--fw-rail:12px}
  .fw-lab .fw-body main:not(:has(.fw-compare)){flex:0 1 calc(70cqw + 108px)}
  .fw-lab .fw-body main+aside{flex:1 0 236px}

  .fw-body nav{font-size:13px}
  .fw-grid{grid-template-columns:1fr}
}



.fw-body aside:only-child{grid-column:1/-1;border:0;flex:1 0 100%}
.fw-body .fw-plot-head{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px}
.fw-plot-title{font-size:14px;font-weight:600;text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
.fw-plot-title small{margin-right:10px;font-weight:400}
.fw-body .fw-tools{flex:none}
.fw-lab .fw-body .fw-canvas{padding-block:8px;gap:6px}
.fw-inspect .fw-object-line .fw-source-name{flex:1 1 150px;gap:8px}
.fw-inspect .fw-object-line .fw-source-name small{margin:0}
.fw-inspect .fw-object-line .fw-source-name span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fw-body .fw-source-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}
.fw-body .fw-source-grid .fw-section-heading{margin:0 0 6px;min-height:28px}
.fw-body .fw-source-grid .fw-section-heading h3{font-size:13px}
.fw-body .fw-source-grid .fw-fields>div{padding-block:3px}

.fw-body .fw-inspect .fw-object-line{margin:0 0 4px}
.fw-body .fw-source-grid section{min-width:0}
.fw-body .fw-plot-head .fw-modes button{font-size:12px}

.fw-body fieldset.fw-trial{margin:0;padding:0;background:white}
.fw-body .fw-content:has(.fw-compare){padding:10px 16px}
@container fw-inspector (max-width:480px){
 .fw-body .fw-source-grid{grid-template-columns:minmax(0,1fr);gap:12px}
 .fw-shell .fw-detail-tabs{gap:0 13px}
}
@container fw-workspace (max-width:900px){
 .fw-lab .fw-body{display:flex;flex-direction:column;overflow:auto}
 .fw-body main{min-height:285px;flex:1}
 .fw-body aside{flex:0 0 clamp(232px,35%,360px);border-left:0;border-top:1px solid var(--dshfw-line)}
 .fw-body[data-detail=true] main+aside{flex-basis:50%}
 .fw-body main:has(.fw-compare){flex:0 0 auto;overflow:visible}
 .fw-content:has(.fw-compare){flex:none;overflow:visible}
}

.fw-body .fw-proof fieldset{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;padding-block:10px 14px;border-bottom:1px solid var(--dshfw-line);margin-bottom:12px}
.fw-proof label{flex:1 1 84px;min-width:0;color:var(--dshfw-muted)}
.fw-body .fw-proof input{margin:4px 0 0;padding:4px 7px;height:32px}
.fw-proof legend{font-weight:600}
.fw-lab .fw-detail{padding:0;overflow:visible}
.fw-lab .dshfw-evidence{font-size:13px}
`;
