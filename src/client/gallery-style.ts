export const GALLERY_STYLE = `
.dsh-ig-gallery-page[data-room]{
  color:var(--igx-fg);
  --sa-pad:max(clamp(18px,3%,68px),calc(50% - 968px));
  --sa-head-top:clamp(16px,1.6cqw,34px);
  --sa-search:380px;
  --sa-actions:116px;
  container:sa-page / inline-size;
}
.dsh-ig-gallery-page:is([data-room=gallery],[data-room=favorites]){background:linear-gradient(var(--igx-paper),var(--igx-bg) 340px)}
.sa-shelf{color:var(--igx-fg);flex:none;padding:var(--sa-head-top) var(--sa-pad) 0}
.sa-shelf :is(button,select),.sa-intro button,.sa-camera button{font:inherit;cursor:pointer;color:inherit;background:none;border:0}
.sa-shelf :is(button:disabled,select:disabled){opacity:.4;cursor:default}
.sa-shelf :is(button,select,input),.sa-intro button,.sa-camera button{transition:background .2s,color .2s,box-shadow .2s,border-color .2s}
.sa-shelf :is(.sa-top,.sa-row,.sa-tools,.sa-density,.sa-drawer>div),.sa-shelf h2,.sa-shelf button,.sa-intro button,.sa-camera,.sa-camera button{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sa-shelf .sa-top{gap:14px}
.sa-shelf h2,.sa-intro h3{margin:0;color:var(--igx-fg);font:600 clamp(25px,2.1cqw,36px)/1.28 var(--igx-ui);letter-spacing:.015em}
.sa-shelf h2{margin-right:auto;gap:13px}
.sa-shelf h2>svg{transform:rotate(-13deg)}
.sa-stamp{width:31px;height:30px;position:relative;display:inline-block}
.sa-stamp i{position:absolute;bottom:1px;left:2px;width:20px;height:26px;border-radius:4px;background:var(--igx-dim);box-shadow:0 0 0 1.5px var(--igx-paper);transform:rotate(-15deg)}
.sa-stamp i:nth-child(2){background:color-mix(in srgb,var(--igx-fg) 32%,var(--igx-bg));left:7px;transform:rotate(1deg)}
.sa-stamp i:last-child{background:var(--igx-fg);left:11px;transform:rotate(14deg)}
.sa-shelf .dsh-ig-studio-search-wrap{max-width:var(--sa-search);min-width:155px}
/* Keep the capsule in the title row when it fits between the title and tools. */
.dsh-ig-gallery-page[data-room=favorites] {--sa-actions:280px}
@container sa-page (min-width:950px) {
  [data-room=gallery] > :is(.ig-tabs-only,.sa-shelf) {--sa-search:clamp(166px,47cqw - 434px,380px)}
}
@container sa-page (min-width:1280px) {
  [data-room=favorites] > :is(.ig-tabs-only,.sa-shelf) {--sa-search:clamp(166px,47cqw - 598px,380px)}
}
.sa-shelf .dsh-ig-studio-search-input{border:1px solid var(--igx-line);height:38px;border-radius:11px;background:var(--igx-bg);color:var(--igx-fg);padding-left:36px}
.sa-shelf .sa-density,.sa-shelf .dsh-ig-library-filters{border:0;background:var(--igx-hover);padding:4px;gap:2px;border-radius:11px}
.sa-shelf .sa-density button,.sa-shelf .dsh-ig-library-filters button{position:relative;isolation:isolate;justify-content:center;color:var(--igx-dim);background:transparent;box-shadow:none;font-size:13px;height:31px;border-radius:8px}
.sa-shelf .sa-density button{width:34px}
.sa-shelf .dsh-ig-library-filters button{padding:0 15px;gap:7px}
.sa-shelf button[aria-pressed=true]{color:var(--igx-fg)}
.sa-shelf .ig-home-glide{position:absolute;inset:0;z-index:-1;background:var(--igx-bg);border-radius:inherit;box-shadow:0 1px 4px #3523061a}
.sa-shelf .dsh-ig-library-filters button[aria-pressed=true]{color:var(--igx-invert);background:transparent;box-shadow:none}
.sa-shelf .dsh-ig-library-filters button[aria-pressed=true] .ig-home-glide{background:var(--igx-ink)}
.sa-shelf .sa-row{justify-content:space-between;gap:12px;margin-top:clamp(14px,1.5cqw,27px)}
.sa-shelf :is(.sa-tools,.dsh-ig-studio-toolbar-right,.dsh-ig-studio-toolbar-left){gap:7px;flex-wrap:wrap;margin:0}
.sa-shelf .dsh-ig-studio-toolbar-left{flex:0 1 auto}
.sa-shelf .sa-tools,.sa-shelf .sa-drawer,.sa-shelf .sa-link{font-size:13px;font-weight:500}
.sa-shelf :is(.sa-link,.sa-tools button,.sa-tools select,.sa-drawer select,.sa-drawer button,.dsh-ig-workspace-filter-label),.sa-intro button{border:1px solid var(--igx-line);background-color:var(--igx-bg);border-radius:10px;height:35px;box-sizing:border-box;padding:0 12px;font-size:13px;gap:7px;white-space:nowrap;flex-wrap:nowrap;justify-content:center}
.sa-shelf .sa-tools select,.sa-shelf .sa-drawer select{padding-right:29px;appearance:auto;padding-right:5px;background-image:none;cursor:pointer}
.sa-shelf .dsh-ig-workspace-filter-label{display:inline-flex;align-items:center}
.sa-shelf .sa-drawer{overflow:hidden}
.sa-shelf .sa-drawer>div{padding:13px 0 1px}
.sa-shelf button:hover:not(:disabled),.sa-intro button:hover,.sa-camera button:hover{background:var(--igx-hover)}
.sa-shelf .sa-tools .is-active,.sa-shelf button.sa-filter[aria-expanded=true]{color:var(--igx-fg);background:var(--igx-hover);border-color:var(--igx-dim)}
.sa-filter b{background:var(--igx-ink);color:var(--igx-invert);border-radius:20px;font-size:11px;padding:2px 5px}
.sa-shelf .sa-tools .sa-import,.sa-intro .sa-starters button:first-child{background:var(--igx-ink);color:var(--igx-invert);order:5}
.sa-shelf .sa-tools .sa-import:hover,.sa-intro .sa-starters button:first-child:hover{background:color-mix(in srgb,var(--igx-ink) 84%,var(--igx-bg))}
.sa-shelf .sa-tools .sa-import{padding:0 17px}
/* Keep the measured row width constant when filtering removes the last scrollable row. */
.dsh-ig-gallery-page:is([data-room=gallery],[data-room=favorites])>.dsh-ig-gallery-page-body{padding:24px var(--sa-pad) 48px;overflow-anchor:none;scrollbar-gutter:stable}
.dsh-ig-gallery-page[data-room] .dsh-ig-gallery-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,244px),1fr));gap:26px 17px}
.dsh-ig-gallery-page[data-room=favorites] .dsh-ig-gallery-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,292px),1fr));gap:30px 22px}
.dsh-ig-gallery-page[data-room][data-scale=small] .dsh-ig-gallery-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,166px),1fr));gap:19px 12px}
.sa-tile{min-width:0;align-self:start}
.sa-tile .dsh-ig-gallery-card,.sa-tile .dsh-ig-gallery-card:hover{border:0;background:none;box-shadow:none;transform:none;border-radius:14px;overflow:hidden}
.sa-tile .dsh-ig-gallery-card.is-selected{outline:2px solid var(--igx-fg);outline-offset:3px}
.sa-tile .dsh-ig-gallery-card-media{border-radius:14px;background:var(--igx-hover);aspect-ratio:1.1}
[data-room=favorites] .sa-tile .dsh-ig-gallery-card-media{aspect-ratio:.86}
.sa-tile .dsh-ig-gallery-card-media img{transition:transform .46s cubic-bezier(.21,.78,.22,1)}
.sa-tile .dsh-ig-gallery-card-meta{padding:11px 4px 0;gap:3px;background:none;position:relative}
.sa-tile .dsh-ig-gallery-card-prompt-line{order:-1;font-weight:500;font-size:14px;color:var(--igx-fg);padding-right:28px}
.sa-tile .dsh-ig-card-badge-row{max-width:calc(100% - 25px)}
.sa-tile .dsh-ig-card-badge,.sa-tile .dsh-ig-card-meta-text{background:none;color:var(--igx-dim);font-size:11.5px;padding:0}
.sa-tile .dsh-ig-card-fav-btn{position:absolute;top:8px;right:0;width:26px;height:26px;transition:transform .24s,color .2s}
.sa-tile .dsh-ig-card-fav-btn:hover{transform:scale(1.2)}
.sa-tile .dsh-ig-card-fav-btn.is-favorited{color:var(--igx-fg)}
[data-scale=small] .sa-tile .dsh-ig-card-badge-row{display:none}
[data-scale=small] .sa-tile .dsh-ig-gallery-card-prompt-line{font-size:13px}
.sa-picks,.sa-board{display:flex;align-items:center;justify-content:center;flex-direction:column;color:var(--igx-fg);text-align:center}
.sa-picks{min-height:88%;padding:38px 0}
.sa-ribbon{display:flex;justify-content:center;margin:0 0 clamp(52px,5cqw,84px)}
.sa-ribbon button{width:clamp(69px,15cqw,185px);aspect-ratio:4/5;background:white;padding:5px;border:0;border-radius:14px;box-shadow:0 1px 3px #43291218,0 16px 40px -12px #351b0e45;cursor:pointer;position:relative}
.sa-ribbon button+button{margin-left:clamp(-32px,-2.4cqw,-13px)}
.sa-ribbon img,.sa-sketch img{width:100%;height:100%;object-fit:cover;display:block;border-radius:10px}
.sa-ribbon button span{position:absolute;display:grid;place-items:center;right:11px;top:11px;color:var(--igx-dim);background:var(--igx-panel);width:32px;height:32px;border-radius:50%;transition:color .2s}
.sa-ribbon button span{opacity:0;transition:opacity .18s}
.sa-ribbon button:is(:focus-visible,:hover) span{color:var(--igx-fg);opacity:1}
.sa-ribbon button:focus-visible{z-index:11}
.dsh-ig-gallery-page[data-room] .dsh-ig-gallery-grid[data-prints]{display:flex;flex-wrap:wrap;align-items:start;column-gap:16px}
.dsh-ig-gallery-grid[data-prints] .sa-tile .dsh-ig-gallery-card-media{height:var(--sa-height);aspect-ratio:auto}
.dsh-ig-gallery-grid[data-prints] .sa-tile .dsh-ig-gallery-card-img{object-fit:contain}
.sa-ribbon button:is(:focus-visible,:hover) svg{fill:currentColor}
.sa-intro p{font-size:14px;color:var(--igx-dim);line-height:1.65;margin:10px 0 22px}
.sa-intro>button{margin:auto}
.sa-intro button{cursor:pointer;padding:0 15px;height:38px;box-shadow:0 2px 5px #37201c06}
@container sa-page (max-width:820px){
  .sa-shelf .sa-row,.sa-shelf .sa-top{gap:9px}
.sa-shelf .dsh-ig-library-filters button{padding:0 9px}
.sa-shelf .sa-tools{gap:6px}
.sa-shelf .sa-top .dsh-ig-studio-search-wrap{flex-basis:100%;order:5;max-width:none}
.dsh-ig-gallery-page[data-room] .dsh-ig-gallery-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 12px}
}
@container sa-page (max-width:530px){
  .sa-shelf .sa-density{display:none}
.sa-shelf .sa-tools{flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:thin}
.sa-shelf .dsh-ig-studio-toolbar-right{flex-wrap:nowrap}
.sa-shelf .sa-link{padding:0 8px}
.sa-shelf h2{font-size:21px}
.sa-shelf .sa-drawer>div{max-height:106px;overflow-y:auto}
.sa-shelf .sa-row .dsh-ig-library-filters{max-width:100%;overflow:auto}
.sa-ribbon button{padding:3px;width:17cqw}
.sa-ribbon button span{width:21px;height:21px;top:6px;right:6px}
.sa-ribbon svg{width:13px}
}
.dsh-ig-gallery-page[data-room=canvas]{
  --ig-shadow:0 2px 4px #25191206,0 9px 32px -10px #32200a22;
  --ig-rule:var(--igx-line)
}
[data-room=canvas] .dsh-ig-rf-canvas{--dsh-ig-accent:var(--igx-fg);background:var(--ig-stage)}
[data-room=canvas] .react-flow__background{opacity:.68}
[data-room=canvas] .react-flow__background pattern circle{fill:color-mix(in srgb,var(--igx-fg) 24%,transparent)}
[data-room=canvas] .dsh-ig-canvas-toolbar{top:16px;padding:0 18px}
[data-room=canvas] .dsh-ig-canvas-toolbar :is(button,.dsh-ig-status-badge){height:33px;font-size:13px}
.sa-board{position:absolute;left:50%;top:calc(50% - 68px);width:min(580px,80%);transform:translate(-50%,-50%);user-select:none;pointer-events:none}
.sa-sketch{display:grid;place-items:center;position:relative;width:420px;height:180px;margin-bottom:30px;pointer-events:none}
.sa-sketch svg{width:100%;color:var(--igx-fg);position:absolute;inset:0}
.sa-sketch span{grid-area:1/1;width:116px;height:145px;background:var(--igx-float);border-radius:13px;box-shadow:0 2px 4px #392b1415,0 15px 26px -9px #35200b36;padding:5px}
.sa-sketch span:nth-of-type(2){z-index:1}
.sa-sketch b{display:grid;place-items:center;height:100%;font:85px/1 var(--igx-ui);color:var(--igx-invert);border-radius:9px;background:var(--igx-dim)}
.sa-sketch span:nth-of-type(2) b{background:var(--igx-paper);color:var(--igx-fg)}
.sa-sketch span:nth-of-type(3) b{background:var(--igx-ink);color:var(--igx-invert)}
.sa-sketch i{position:absolute;font:38px/1 var(--igx-ui);right:75px;top:-12px;color:var(--igx-fg)}
.sa-board h3{font-size:clamp(24px,2.4cqw,34px)}
.sa-board .sa-intro p{margin:10px 0 23px}
.sa-starters{pointer-events:auto;display:flex;align-items:center;justify-content:center;gap:9px}
.sa-intro .sa-starters button:first-child{order:0}
.sa-intro .sa-starters button:not(:first-child):hover{background:var(--igx-paper)}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{border-radius:16px;gap:4px;padding:6px}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button{border-radius:10px}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{border-radius:19px;box-shadow:0 2px 3px #201b1105,0 12px 40px -6px #382d181a;background:var(--igx-bg);padding:14px 16px 12px}
[data-room=canvas] .dsh-ig-rf-capsule-textarea{font-size:15px}
.sa-camera{position:absolute;bottom:20px;right:20px;background:var(--ig-glass);box-shadow:var(--ig-shadow);border:1px solid var(--ig-rule);border-radius:14px;gap:3px;z-index:23;padding:5px;color:var(--ig-ink)}
.sa-camera .sa-zoom{display:inline-flex;align-items:center;justify-content:center;font:500 12px/1 var(--igx-ui);min-width:46px;font-variant-numeric:tabular-nums}
.sa-camera button{width:32px;height:32px;justify-content:center;border-radius:9px;padding:0}
.sa-camera button:last-child{border-left:1px solid var(--ig-rule);border-radius:0 9px 9px 0}
@container ig-canvas (min-width:780px) and (min-height:610px){
  [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{top:50%;transform:translateY(-50%);left:18px;bottom:auto;flex-direction:column;overflow:visible}
[data-room=canvas] .dsh-ig-rf-toolbar .dsh-ig-rf-toolbar-sep{width:21px;height:1px}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{bottom:21px;width:min(770px,calc(100% - 170px))}
}
@container ig-canvas (max-width:1160px){
  .sa-camera{bottom:14px;right:14px}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{bottom:69px}
}
@container ig-canvas (max-width:779px) or (max-height:609px){
  [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{left:12px;transform:none;bottom:10px;max-width:calc(100% - 202px);padding:4px;gap:2px}
.sa-camera{bottom:10px;right:12px}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{padding:10px;bottom:62px}
}
@container ig-canvas (max-height:850px) or (max-width:779px){
  .sa-board{top:calc(50% - 87px)}
.sa-sketch{zoom:.74;margin-bottom:19px}
.sa-board .sa-intro p{margin:6px 0 14px;font-size:13px}
}
@container ig-canvas (max-height:700px) or (max-width:530px){
  .sa-sketch{zoom:.56}
.sa-board{width:96%}
.sa-starters{gap:5px}
.sa-intro .sa-starters button{padding:0 9px;font-size:12px;gap:4px}
.sa-camera .sa-zoom{display:none}
.sa-camera{gap:0}
[data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{max-width:calc(100% - 154px)}
}
@container ig-canvas (max-height:609px){.sa-sketch{display:none}}
@container ig-canvas (max-height:500px){.sa-board{display:none}}
@media(prefers-reduced-motion:reduce){.sa-tile *, .sa-shelf *, .sa-board *, .sa-camera *{transition:none!important}}
`
