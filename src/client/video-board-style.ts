export const VIDEO_BOARD_STYLE = `
.ig-film-dialog{width:min(1220px,96vw);height:min(860px,94dvh);max-width:96vw;max-height:94dvh;padding:0;margin:auto;border:0;border-radius:16px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;box-shadow:0 32px 120px #0004}
.ig-film-dialog::backdrop{background:rgba(14,23,39,.44);backdrop-filter:blur(5px)}
.ig-film-dialog>.ig-vs{min-height:0;height:100%;overflow:hidden}
.dsh-ig-workbench.ig-plan-card{min-height:0}
.ig-plan-card.dsh-ig-workbench{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;width:100%;max-width:660px;height:auto;padding:16px;margin-block:10px;font-size:14px;line-height:1.55;border:1px solid var(--ig-line);border-radius:15px;background:var(--ig-bg);box-shadow:0 5px 17px #24385d08;overflow-wrap:anywhere}
.ig-film-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ig-film-row>b{display:flex;align-items:center;gap:7px;margin-right:auto;font-size:14px;font-weight:600}
.ig-plan-card small,.ig-board small{color:var(--ig-fg-2);font-size:12px}
.ig-plan-card button,.ig-vs .ig-board button,.ig-vs .ig-takes button,.ig-vs button.ig-edit-shots,.ig-vs .ig-target button{display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;border:1px solid var(--ig-line);border-radius:8px;padding:7px 11px;font:inherit;font-size:13px;color:var(--ig-fg);background:var(--ig-bg)}
.ig-plan-card button:hover,.ig-vs .ig-board button:hover,.ig-vs button.ig-edit-shots:hover{color:var(--ig-blue);border-color:var(--ig-blue-line)}
.ig-plan-card button:disabled,.ig-vs .ig-board button:disabled{cursor:default;opacity:.45}
.ig-plan-card .ig-primary,.ig-vs .ig-target button{background:var(--igx-ink);color:var(--igx-invert)}
.ig-plan-card button.ig-primary:hover,.ig-vs .ig-target button:hover{color:var(--igx-invert);filter:brightness(1.05)}
.ig-plan-card .ig-plan-actions{border-top:1px solid var(--ig-line);padding-top:12px;justify-content:flex-end}
.ig-plan-card .ig-options button{font-size:12px;padding:4px 11px;border-radius:20px}
.ig-plan-card [role=alert]{display:flex;gap:8px;align-items:baseline;justify-content:space-between;font-size:13px;color:var(--ig-danger)}
.ig-plan-card .ig-film-complete{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;font-size:12px;font-weight:550;border-radius:16px;color:color-mix(in srgb,#159474 75%,var(--ig-fg));background:color-mix(in srgb,#159474 10%,var(--ig-bg))}
.ig-plan-card summary{cursor:pointer;font-size:13px}
.ig-plan-card .ig-plan-details summary{color:var(--ig-fg-2)}
.ig-plan-card .ig-plan-details>div{margin-top:10px}
.ig-summary-shot{display:grid;grid-template-columns:22px 1fr auto;gap:8px;align-items:baseline;font-size:13px}
.ig-summary-shot strong{font-variant-numeric:tabular-nums;font-weight:550}
.ig-plan-summary{white-space:pre-wrap;font-weight:500}
.ig-film-line{display:flex;gap:4px;align-items:stretch;padding:3px 3px 26px;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;font-variant-numeric:tabular-nums}
.ig-film-line>em{position:relative;align-self:flex-start;top:63px;margin-left:-30px;width:26px;flex:none;text-align:right;font-size:11px;font-style:normal;color:var(--ig-fg-2)}
.ig-film-line>div,.ig-vs .ig-film-line>button{--film:#294f88;position:relative;display:flex;align-items:center;justify-content:space-between;gap:3px;flex-basis:0;min-width:72px;height:58px;padding:0 10px;color:white;border:0;border-radius:7px;background:linear-gradient(110deg,var(--film),color-mix(in srgb,var(--film),#94cef5 24%));font-size:12px}
.ig-film-line>div:nth-child(3n+2),.ig-vs .ig-film-line>button:nth-child(3n+2){--film:#14675f}
.ig-film-line>div:nth-child(3n+3),.ig-vs .ig-film-line>button:nth-child(3n+3){--film:#8b552f}
.ig-film-line>div:before,.ig-vs .ig-film-line>button:before{content:"";position:absolute;inset:5px 7px auto;height:5px;background:repeating-linear-gradient(90deg,#ffffff55 0 1px,transparent 1px 10px)}
.ig-film-line small,.ig-vs .ig-film-line small{position:absolute;top:62px;left:0;font-size:11px;color:var(--ig-fg-2)}
.ig-vs .ig-film-line>button:hover,.ig-vs .ig-film-line>button[aria-pressed=true]{color:white;outline:2px solid var(--ig-blue);outline-offset:1px}
.ig-vs .ig-film-line>button[aria-pressed=false]{opacity:.74}
.ig-vs .ig-board{display:flex;flex-direction:column;gap:16px;overflow:auto;padding:clamp(12px,2.2cqw,26px);scrollbar-width:thin}
.ig-vs .ig-board .ig-film-line{flex:none}
.ig-vs .ig-board b small{display:inline-flex;gap:3px;align-items:center;font-weight:400}
.ig-vs .ig-board textarea{flex:none;min-height:112px;padding:14px;line-height:1.75;font-size:14px;background:var(--ig-bg)}
.ig-overview{border-top:1px solid var(--ig-line);padding-block:14px 4px;display:grid;gap:5px;flex:none}
.ig-overview>small{margin-bottom:4px}
.ig-vs .ig-board .ig-overview button{display:grid;grid-template-columns:22px minmax(0,1fr) auto;text-align:left;gap:8px;padding:10px 12px;align-items:baseline}
.ig-vs .ig-overview button[aria-pressed=true]{border-color:var(--ig-blue-line);background:color-mix(in srgb,var(--ig-bg) 96%,var(--ig-blue));color:var(--ig-blue)}
.ig-overview button span{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.ig-vs .ig-board .ig-overview button small{font-variant-numeric:tabular-nums}
.ig-vs .ig-overview b{margin:0;color:inherit}
.ig-vs .ig-shot-tools>button{padding:7px}
.ig-vs .ig-step{display:flex;align-items:center;gap:2px;border-radius:8px;border:1px solid var(--ig-line);background:var(--ig-bg)}
.ig-vs .ig-step button{padding:8px;border:none}
.ig-step strong{min-width:36px;text-align:center;font-weight:550;font-variant-numeric:tabular-nums}
.ig-vs .ig-add{margin-right:auto}
.ig-vs .ig-coast{width:min(240px,94%);border-radius:11px;overflow:hidden;background:linear-gradient(#787fa8,#ffbd8c 54%,#f6c487);box-shadow:0 10px 26px #141a3320;margin-bottom:10px;flex:none}
.ig-coast svg{width:100%;display:block}
.ig-vs .ig-modes{display:flex;padding:3px;border-radius:10px;background:var(--ig-soft);gap:3px}
.ig-vs .ig-modes button{flex:1;border-radius:8px;padding:8px 2px;gap:6px;font-size:13px;font-weight:500}
.ig-vs .ig-modes button[aria-pressed=true]{background:var(--ig-bg);box-shadow:0 1px 4px #1921311c;font-weight:600}
.ig-vs .ig-duration{display:grid;gap:9px}
.ig-duration .ig-film-row>span{font-size:13px;color:var(--ig-blue);font-weight:600}
.ig-vs .ig-times{display:flex;gap:5px;flex-wrap:wrap}
.ig-vs .ig-times button{flex:1 0 auto;padding:7px 4px;border:1px solid var(--ig-line);border-radius:7px;white-space:nowrap;min-width:32px}
.ig-vs .ig-times button[aria-pressed=true],.ig-vs .ig-board .ig-film-row button[aria-pressed=true],.ig-plan-card .ig-options button[aria-pressed=true]{color:var(--ig-blue);border-color:var(--ig-blue-line);background:color-mix(in srgb,var(--ig-blue) 7%,var(--ig-bg))}
.ig-vs .ig-extra-time{justify-self:start;color:var(--ig-blue);font-weight:500}
.ig-vs .ig-extra-time[aria-expanded=true] svg{transform:rotate(180deg)}
.ig-vs .ig-target{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px}
.ig-target small{grid-column:1/-1}
.ig-vs .ig-takes{display:flex;gap:6px;padding:8px;overflow:auto;flex:none}
.ig-vs .ig-takes button{white-space:nowrap;flex:none}
.ig-vs footer button.ig-save,.ig-vs footer button.ig-save:hover{color:var(--ig-blue);border:1px solid var(--ig-blue-line);background:var(--ig-bg);padding:8px;font-size:13px}
.ig-vs .ig-edit-shots{overflow-wrap:anywhere}
.ig-vs .ig-vs-settings{gap:16px}
.ig-vs .ig-vs-settings,.ig-vs .ig-vs-preview,.ig-vs .ig-board{scroll-padding-block:10px}
.ig-vs .ig-vs-settings select{font-size:12px}
.ig-vs .ig-switcher{font-size:12px;color:var(--ig-blue);margin-left:auto}
.ig-vs .ig-mode-note{margin-top:-8px}
.ig-vs .ig-frame-modes button{font-size:12px;padding:6px 2px}
.ig-vs .ig-lint{margin:0;padding-left:18px;display:grid;gap:2px}
.ig-vs .ig-shot-frame{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px;border:1px solid var(--ig-line);border-radius:10px;background:var(--ig-bg)}
.ig-vs .ig-shot-frame img{width:48px;height:54px;object-fit:contain;border-radius:6px;background:var(--ig-line)}
.ig-vs .ig-shot-frame strong,.ig-vs .ig-shot-frame small{display:block;font-size:12px}
.ig-vs .ig-shot-frame small{color:var(--ig-fg-2);font-size:11px}
.ig-vs .ig-shot-frame>div{margin-right:auto;min-width:0}
.ig-vs .ig-overview button{position:relative}
.ig-lint-dot{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--ig-warn)}
.ig-board>*{flex-shrink:0}
.ig-vs-grid .ig-vs-preview:has(.ig-board){background:linear-gradient(180deg,var(--ig-bg) 38%,color-mix(in srgb,var(--ig-blue) 3%,var(--ig-bg)))}
.ig-vs .ig-vs-preview header{flex-shrink:0;flex-wrap:wrap;height:auto;padding-block:8px;min-height:var(--ig-header-h)}
@container(max-width:620px){
  .ig-vs .ig-vs-grid{min-height:0}
  .ig-vs .ig-vs-preview:has(.ig-board){height:auto;min-height:360px}
  .ig-vs .ig-board{gap:12px}
  .ig-vs .ig-board textarea{min-height:88px}
  .ig-vs .ig-board .ig-film-row{gap:5px}
}
`
