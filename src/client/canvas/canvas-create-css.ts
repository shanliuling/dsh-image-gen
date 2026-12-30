/** The canvas owns these panels, including their colors when mounted in the sidebar. */
export const CANVAS_CREATE_CSS = `
.ig-create-tools,.ig-create-actions,.ig-create-summary,.ig-create-thumbs,.ig-create-slots,.ig-create-slot{
  display:flex;align-items:center;gap:5px;min-width:0
}
.ig-create-tools{margin-left:auto;flex-shrink:0;gap:2px}
.dsh-ig-rf-composer-head .ig-create-tools>button{padding:0 7px;font-size:12px;height:28px;gap:5px}
.ig-create-tools>button:hover,.ig-create-tools>button[aria-expanded=true]{background:var(--dsh-ig-hover)}
.ig-create-tools>button:disabled{opacity:.45;cursor:default}
.ig-create-tools>button em{background:var(--igx-ink);color:var(--igx-invert);font:600 10px/16px var(--igx-ui);min-width:16px;border-radius:8px}
.ig-create-tools .dsh-ig-rf-composer-new{margin-left:5px}
.dsh-ig-rf-fav-popover{
  z-index:55;display:flex;flex-direction:column;width:min(308px,calc(100vw - 24px));
  max-height:min(300px,var(--ig-room-h,300px));padding:8px;box-sizing:border-box;
  border:1px solid var(--ig-rule);border-radius:14px;background:var(--ig-surface);color:var(--ig-ink);
  box-shadow:var(--igx-shadow,0 12px 32px rgba(15,23,42,.18));font:400 12.5px/1.45 var(--igx-ui);
  animation:dshIgPanelEnter .15s var(--ig-ease)
}
.dsh-ig-rf-fav-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 4px 6px}
.dsh-ig-rf-fav-head strong{font-size:12px;font-weight:600;color:var(--ig-muted)}
.dsh-ig-rf-fav-popover button.dsh-ig-rf-fav-save-action{
  display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 9px;border:0;border-radius:999px;
  background:var(--igx-ink);color:var(--igx-invert);font:550 11.5px/1 var(--igx-ui);cursor:pointer;
  transition:opacity 140ms ease
}
.dsh-ig-rf-fav-popover button.dsh-ig-rf-fav-save-action:enabled{color:var(--igx-invert)}
.dsh-ig-rf-fav-popover button.dsh-ig-rf-fav-save-action:hover{opacity:.86}
.dsh-ig-rf-fav-folders{display:flex;gap:4px;overflow-x:auto;padding:0 2px 6px;scrollbar-width:none}
.dsh-ig-rf-fav-folders::-webkit-scrollbar{display:none}
.dsh-ig-rf-fav-popover .dsh-ig-rf-fav-folders button{
  flex:none;height:22px;padding:0 8px;border:1px solid var(--ig-rule);border-radius:999px;background:transparent;
  color:var(--ig-muted);font:500 11px/1 var(--igx-ui);cursor:pointer
}
.dsh-ig-rf-fav-popover .dsh-ig-rf-fav-folders button[aria-pressed=true]:enabled{background:var(--igx-ink);border-color:var(--igx-ink);color:var(--igx-invert)}
.dsh-ig-rf-fav-list{display:block;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin}
.dsh-ig-rf-fav-empty{padding:14px 8px;text-align:center;font-size:12px;color:var(--ig-muted);line-height:1.5}
.dsh-ig-rf-fav-item{display:flex;align-items:center;gap:4px;border-radius:8px;margin-bottom:2px;transition:background-color 140ms ease}
.dsh-ig-rf-fav-item:hover{background:var(--dsh-ig-hover)}
.dsh-ig-rf-fav-pick{
  flex:1;min-width:0;padding:6px 8px;border:0;background:transparent;color:var(--ig-ink);text-align:left;
  font:inherit;cursor:pointer;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden
}
.dsh-ig-rf-fav-pick:disabled{opacity:.48;cursor:not-allowed}
.dsh-ig-rf-fav-del{
  flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin-right:3px;
  border:0;border-radius:6px;background:transparent;color:var(--ig-muted);opacity:0;cursor:pointer;
  transition:opacity 140ms ease,background-color 140ms ease,color 140ms ease
}
.dsh-ig-rf-fav-item:hover .dsh-ig-rf-fav-del,.dsh-ig-rf-fav-del:focus-visible{opacity:1}
.dsh-ig-rf-fav-del:hover{background:color-mix(in srgb,var(--igx-danger,#ef4444) 12%,transparent);color:var(--igx-danger,#ef4444)}
.ig-create-thumbs{overflow-x:auto;padding:2px;gap:8px}
.ig-create-thumbs>span{position:relative;display:flex}
.ig-create-thumbs img,.ig-create-summary img,.ig-create-slot img{width:46px;height:46px;object-fit:cover;border:1px solid var(--ig-rule);border-radius:9px}
.ig-create-thumbs button{position:absolute;top:2px;right:2px;color:#fff;background:#121826c9;border:0;border-radius:6px;cursor:pointer;padding:3px;display:flex}
.ig-create-thumbs button:first-of-type:not(:last-child){left:2px;right:auto;bottom:2px;top:auto}
.ig-create-summary img{width:32px;height:32px}
.ig-create-summary button{background:none;color:var(--ig-muted);font:500 12px var(--igx-ui);display:flex;align-items:center;flex:1;gap:10px;border:0;padding:4px;cursor:pointer}
.ig-create-summary i{display:flex;gap:3px;flex:1}
.ig-create-summary b{height:8px;border-radius:2px;background:#6081dc}
.ig-create-summary b:nth-child(3n+2){background:#36a496}
.ig-create-summary b:nth-child(3n){background:#a986dc}
.ig-create-dialog {
  --ig-bg:var(--ig-surface);--ig-line:var(--ig-rule);--ig-fg:var(--ig-ink);--ig-fg-2:var(--ig-muted);
  --ig-soft:color-mix(in srgb,var(--ig-ink) 5%,var(--ig-surface));--ig-blue:var(--igx-fg);
  --ig-blue-line:color-mix(in srgb,var(--igx-fg) 42%,transparent);
  --ig-blue-soft:color-mix(in srgb,var(--igx-fg) 11%,var(--ig-surface));
  margin:auto;padding:0;border:1px solid var(--ig-rule);border-radius:18px;background:var(--ig-surface);
  color:var(--ig-ink);box-shadow:0 18px 70px #0004;overflow:hidden;width:min(432px,94vw);
  max-height:92dvh;max-width:96vw;font:400 13px/1.55 var(--igx-ui);text-align:left;white-space:normal
}
.ig-create-dialog[open]{animation:dshIgPanelEnter .16s var(--ig-ease)}
.ig-create-dialog::backdrop{background:rgb(10 14 23 / 44%);backdrop-filter:blur(3px)}
.ig-create-inner{display:flex;flex-direction:column;max-height:calc(92dvh - 2px)}
.ig-create-title,.ig-create-inner>footer,.ig-create-inner>nav{flex:none;display:flex;align-items:center;gap:8px;padding:13px 17px}
.ig-create-title{border-bottom:1px solid var(--ig-rule);font-size:15px}
.ig-create-title strong{font-weight:620;flex:1}
.ig-create-inner>footer{border-top:1px solid var(--ig-rule);justify-content:flex-end}
.ig-create-inner>footer>span{margin-right:auto;display:flex;align-items:center;gap:6px;color:var(--ig-muted);font-variant-numeric:tabular-nums}
.ig-create-body{display:flex;flex-direction:column;gap:15px;overflow:auto;padding:18px;scrollbar-width:thin;overscroll-behavior:contain;min-width:0}
.ig-create-body>*{flex-shrink:0}
.ig-create-dialog :is(label,.dsh-ig-field-select){display:grid;gap:6px;font-size:13px;color:inherit;min-width:0}
.ig-create-dialog :is(input:not([type=checkbox]),select,textarea){
  box-sizing:border-box;min-width:0;width:100%;font:inherit;line-height:1.55;border-radius:9px;border:1px solid var(--ig-rule);
  padding:8px 10px;color:var(--ig-ink);background:var(--ig-soft)
}
.ig-create-dialog textarea{resize:vertical}
.ig-create-dialog :is(input,button,select,textarea):focus-visible{outline:2px solid var(--ig-focus);outline-offset:1px}
.ig-create-dialog input[type=checkbox]{accent-color:var(--igx-ink);width:16px;height:16px;flex:none}
.ig-create-dialog label.ig-create-check{display:flex;gap:10px;align-items:center;cursor:pointer;overflow-wrap:anywhere}
.ig-create-dialog :is(small,.ig-create-meta){display:block;color:var(--ig-muted);font-size:12px;overflow-wrap:anywhere}
.ig-create-dialog [role=alert]{font-size:12px;overflow-wrap:anywhere;color:var(--ig-danger,#c15142)}
.ig-create-inner>p{padding:0 16px}
.ig-create-list{display:grid;gap:6px}
.ig-create-list>label{border:1px solid var(--ig-rule);border-radius:10px;padding:10px}
.ig-create-list>label:has(:checked){border-color:var(--ig-blue-line);background:var(--ig-blue-soft)}
.ig-create-dialog:not(.ig-create-pick) button:not(.ig-board button),.ig-create-dialog .ig-create-title button{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font:500 12px/1.45 var(--igx-ui);
  border:1px solid var(--ig-rule);border-radius:8px;padding:6px 11px;background:var(--ig-soft);color:var(--ig-ink);white-space:normal;height:auto
}
.ig-create-dialog:not(.ig-create-pick) button:is(:hover,[aria-pressed=true]):not(:disabled,.ig-board button){
  background:var(--ig-blue-soft);border-color:var(--ig-blue-line);color:var(--igx-fg)
}
.ig-create-dialog .ig-create-inner button.is-primary:not(.ig-board button){background:var(--igx-ink);color:var(--igx-invert);border-color:transparent;padding:8px 15px}
.ig-create-dialog button:disabled{opacity:.45;cursor:default}
.ig-create-dialog .ig-create-title button.ig-create-icon{border:0;background:none;padding:5px;color:var(--ig-muted)}
.ig-create-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ig-create-pick{width:min(570px,96vw)}
.ig-create-pick .dsh-ig-rf-picker-backdrop{position:static;background:none;padding:0;backdrop-filter:none}
.ig-create-pick .dsh-ig-rf-picker-modal{max-height:calc(90dvh - 65px);width:100%;background:var(--ig-surface);color:var(--ig-ink);box-shadow:none;border:0;border-radius:0}
.ig-create-pick .dsh-ig-rf-picker-header{flex-wrap:wrap}
.ig-create-pick .dsh-ig-rf-picker-close{display:none}
.ig-create-pick-content>[role=status]{padding:24px;display:flex;gap:10px}
.ig-create-story{width:min(970px,96vw)}
.ig-create-story:has([data-multi=false]){width:min(480px,96vw)}
.ig-create-board{overflow:auto;container-type:inline-size;overscroll-behavior:contain;scrollbar-width:thin}
.ig-create-board-grid{display:grid;grid-template-columns:minmax(0,1fr)}
.ig-create-board-grid[data-multi=true]{grid-template-columns:minmax(266px,33%) minmax(0,1fr)}
.ig-create-timeline{min-width:0;padding:0;border:0;border-left:1px solid var(--ig-rule);margin:0;background:var(--ig-soft)}
.ig-create-board .ig-board{height:auto;max-height:calc(92dvh - 135px);box-sizing:border-box}
.ig-create-board .ig-board .ig-film-line button{min-width:69px}
.ig-create-board .ig-board .ig-film-line button:focus-visible{outline-color:var(--ig-focus)}
.ig-create-board .ig-board .ig-overview button{background:var(--ig-surface)}
.ig-create-board .ig-board .ig-shot-frame{flex-wrap:wrap}
.ig-create-board .ig-board .ig-film-row{flex-wrap:wrap}
.ig-create-board .ig-board textarea{background:var(--ig-surface)}
.ig-create-slots{flex-wrap:wrap}
.ig-create-slots:empty{display:none}
.ig-create-slot{gap:2px}
.ig-create-slot img{width:28px;height:28px}
.ig-create-tasks{width:min(620px,96vw)}
.ig-create-tasks nav{flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--ig-rule);padding:10px 14px}
.ig-create-tasks nav button:last-child{margin-left:auto}
.ig-create-tasks .ig-create-body{gap:0;padding:0 18px;min-height:140px}
.ig-create-task{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:13px;align-items:start;padding:15px 0;border-bottom:1px solid var(--ig-rule)}
.ig-create-task:last-child{border:0}
.ig-create-task strong{display:block;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ig-create-task>span{font-size:12px;color:var(--ig-muted)}
.ig-create-task[data-state=running]>span{color:var(--igx-fg)}
.ig-create-task[data-state=failed]>span{color:var(--ig-danger)}
.ig-create-thumb{height:44px;display:grid;place-items:center;background:var(--ig-soft);border-radius:9px;color:var(--ig-muted)}
.ig-create-thumb img{width:44px;height:44px;object-fit:cover;border-radius:9px}
.ig-create-actions{flex-wrap:wrap;margin-top:8px}
.ig-create-tasks .ig-create-actions button:not(.ig-board button){padding:4px 8px}
@container ig-canvas (max-width:680px) {
  .ig-create-tools>button:not(.dsh-ig-rf-composer-new)>span{display:none}
  .dsh-ig-rf-composer-head .ig-create-tools>button{padding:0 6px}
}
@container ig-canvas (max-width:440px) {
  .dsh-ig-rf-capsule-selects:has(select:first-child){flex:1 1 100%;flex-wrap:nowrap;gap:4px}
  .dsh-ig-rf-capsule .dsh-ig-rf-capsule-selects select{min-width:0;padding:0 18px 0 6px;background-position:right 4px center}
  .dsh-ig-rf-capsule-selects select:first-child{flex:1 1 auto;max-width:none}
  .dsh-ig-rf-capsule-selects select:not(:first-child){flex-shrink:0;max-width:23%}
}
@container ig-canvas (max-width:360px) {
  .dsh-ig-rf-composer-mode button{padding:0 5px}
  .dsh-ig-rf-composer-head{gap:3px}
}
@container (max-width:690px){
  .ig-create-board-grid[data-multi=true]{grid-template-columns:minmax(0,1fr)}
  .ig-create-timeline{border:0;border-top:1px solid var(--ig-rule)}
  .ig-create-board .ig-board{max-height:none}
}
@media (prefers-reduced-motion:reduce){.ig-create-dialog[open]{animation:none}}
`
