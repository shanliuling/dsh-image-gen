/** Shared media controls, scoped to conversation results and the draft dialog. */
export const CHAT_MEDIA_STYLE = `
:is(.dsh-ig-result,.ig-chat,.ig-chat-dialog,.ig-chat-launch) {
  --chat-fg:var(--dsw-alias-label-primary, #252830);
  --chat-quiet:var(--dsw-alias-label-secondary, #656a74);
  --chat-soft:color-mix(in srgb,var(--chat-fg) 5%,var(--chat-base));
  --chat-base:var(--dsw-alias-bg-layer-1, #fff);
  --chat-brd:var(--dsw-alias-border-l2, #e0e3e9);
  --chat-active:var(--dsw-alias-link, #4176e6);
  --chat-tint:color-mix(in srgb,var(--chat-active) 10%,var(--chat-base));
  --chat-ease:cubic-bezier(.2,.8,.2,1);
  color:var(--chat-fg);
  font-size:13px;
  line-height:1.5;
  min-width:0;
}
.dsh-ig-result,.dsh-ig-image-collection,.dsh-ig-video.ig-chat{display:grid;gap:9px;grid-template-columns:minmax(0,1fr);width:100%;max-width:640px;min-width:0;container-type:inline-size}
.dsh-ig-promoted-results{min-width:0;padding-block:5px}
.dsh-ig-result .dsh-ig-container{justify-self:start;animation:ig-chat-in .34s var(--chat-ease)}
.dsh-ig-result .dsh-ig-image{max-height:min(62vh,580px);background:var(--chat-soft)}
/* A resizes-content keyboard also shrinks svh and can flip CSS orientation.
   Use the stable width on phones. On wider touch screens, keep the normal
   tablet cap with a landscape floor (62% of a 16:9 screen is ~35vw). */
@media(pointer:coarse) and (max-width:960px){
  .dsh-ig-result .dsh-ig-image{max-height:clamp(min(35vw,300px),62vh,580px)}
}
@media(pointer:coarse) and (max-width:540px){
  .dsh-ig-result .dsh-ig-image{max-height:min(130vw,580px)}
}
.dsh-ig-result .dsh-ig-gif-badge{justify-self:start}
.ig-chat-row{display:flex;flex-wrap:wrap;align-items:center;gap:5px;min-width:0}
:is(.ig-chat-row,.ig-chat-switch,.ig-chat-collection,:where(.ig-chat-row) .dsh-ig-dl)>:is(button,a),button.ig-chat-launch,.ig-chat-grid button,.ig-chat-play{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;
  appearance:none;font:inherit;line-height:1.35;padding:0 9px;min-height:32px;
  border-radius:9px;border:0;box-shadow:none;background:transparent;color:inherit;cursor:pointer;
  text-decoration:none;transition:background .16s,color .16s,transform .22s var(--chat-ease),box-shadow .23s var(--chat-ease)
}
.ig-chat-row button[aria-label]:has(>svg:only-child){min-width:32px;padding-inline:7px}
:is(.ig-chat-row,.ig-chat-switch,.ig-chat-collection,:where(.ig-chat-row) .dsh-ig-dl)>:is(button,a):is(:hover,:focus-visible):not(:disabled),button.ig-chat-launch:hover{background:color-mix(in srgb,var(--chat-fg) 8%,var(--chat-base));color:var(--chat-fg)}
.ig-chat-row :is(button,a):active:not(:disabled),.ig-chat-grid button:active{transform:scale(.965)}
.ig-chat-row :is(button,a):focus-visible,.ig-chat-grid button:focus-visible,.ig-chat-launch:focus-visible,.ig-compare:focus-within{outline:2px solid var(--chat-active);outline-offset:2px}
.ig-chat-row button:disabled{opacity:.42;cursor:default}
.ig-chat-row svg,.ig-chat-launch svg{flex-shrink:0;stroke-width:1.75}
.ig-chat-row .ig-chat-end{margin-inline-start:auto}
.ig-chat-row .ig-chat-note{flex-basis:100%;order:5}
.ig-chat-row button.ig-chat-word,.ig-chat-actions a[download]{background:var(--chat-soft);color:var(--chat-fg);padding-inline:13px;min-height:34px;font-size:13px;font-weight:500;border-radius:18px}
.ig-chat-row>:is([aria-expanded=true],[aria-pressed=true]){background:var(--chat-tint);color:var(--chat-active)}
.ig-chat-actions,.ig-chat-collection,.ig-chat-versions,.ig-chat-note{color:var(--chat-quiet);font-size:12px;font-variant-numeric:tabular-nums}
.ig-chat-collection{display:flex;align-items:center;gap:2px;border-right:1px solid var(--chat-brd);padding-right:9px;margin-right:5px;height:20px}
.ig-chat-collection>span{min-width:34px;text-align:center}
.ig-chat-collection button[aria-label]:has(>svg:only-child){min-width:26px;min-height:28px;padding:4px}
.ig-chat-versions button{min-height:28px}
.ig-chat-row.ig-chat-actions{gap:6px}
.ig-chat-row .dsh-ig-tool-btn{color:var(--chat-quiet)}
.ig-chat-actions .dsh-ig-dl-menu{left:auto;right:0;top:auto;bottom:calc(100% + 6px)}
.ig-chat-actions .dsh-ig-dl-item{display:flex;align-items:flex-start;gap:2px;min-height:44px}
.ig-chat-row .ig-chat-word:hover:not(:disabled){color:var(--chat-active);background:var(--chat-tint)}
.ig-chat-actions>.ig-chat-word+.ig-chat-word{margin-left:2px}
.ig-chat-versions{padding:4px;justify-self:start;background:var(--chat-soft);border-radius:12px}
.ig-chat-details{display:grid;gap:6px;background:var(--chat-soft);border-radius:12px;padding:10px 12px;animation:ig-chat-in .22s var(--chat-ease);min-width:0;overflow-wrap:anywhere}
.ig-chat-details>span,.ig-chat-details .ig-chat-row{font-size:12px;color:var(--chat-quiet)}
.ig-chat-details p{margin:0;white-space:pre-wrap;max-height:12em;overflow:auto}
.ig-chat-grid{min-width:0;display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));padding:3px}
.ig-chat-grid[data-columns="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}
.ig-chat-grid .ig-grid-tile,.ig-grid-failed{position:relative;isolation:isolate;width:100%;min-width:0;padding:0;aspect-ratio:var(--ig-grid-ratio);border-radius:12px;overflow:hidden;background:var(--chat-soft);animation:ig-chat-in .37s var(--chat-ease) var(--ig-delay,0ms) backwards}
.ig-grid-tile>img{width:100%;height:100%;object-fit:contain;position:absolute;inset:0;transition:transform .36s var(--chat-ease)}
.ig-grid-tile[aria-pressed=true]{box-shadow:0 0 0 1.5px var(--chat-base),0 0 0 3px var(--chat-active)}
.ig-grid-tile[aria-pressed=true]:focus-visible{outline-offset:5px}
.ig-grid-index,.ig-chat-play small,.ig-compare>span{position:absolute;left:9px;bottom:9px;display:inline-flex;align-items:center;justify-content:center;gap:3px;min-width:21px;box-sizing:border-box;padding:2px 6px;border-radius:6px;background:#101522a6;color:white;font-size:12px;font-weight:500;line-height:17px;backdrop-filter:blur(7px);font-variant-numeric:tabular-nums}
.ig-grid-check{position:absolute;display:grid;place-items:center;top:9px;right:9px;width:21px;height:21px;border-radius:50%;background:var(--chat-active);color:white;box-shadow:0 0 0 1.5px white,0 1px 6px #10254933;animation:ig-chat-check .26s var(--chat-ease)}
.ig-chat-grid.is-strip .ig-grid-check{width:15px;height:15px;top:5px;right:5px}
.ig-chat-grid.is-strip .ig-grid-tile img{object-fit:cover}
.ig-grid-failed,.ig-grid-missing{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:5px;font-size:12px;color:var(--chat-quiet);text-align:center}
.ig-grid-failed{box-sizing:border-box;min-height:76px;border:1px dashed color-mix(in srgb,var(--chat-quiet) 34%,transparent);background:var(--chat-soft)}
.ig-grid-failed .ig-grid-index{top:5px;bottom:auto;left:5px;background:var(--chat-base);color:var(--chat-quiet)}
.ig-grid-failed button,.ig-chat-grid .ig-grid-toggle{background:var(--chat-base);color:var(--chat-fg);font-size:12px}
.ig-grid-failed button:hover,.ig-chat-grid .ig-grid-toggle:hover{background:var(--chat-tint);color:var(--chat-active)}
.ig-chat-grid .ig-grid-toggle{grid-column:1/-1;justify-self:center}
.ig-chat-grid.is-strip{order:1;display:flex;align-items:center;overflow:auto;scrollbar-width:thin;padding:5px;gap:9px}
.ig-chat-grid.is-strip>:is(.ig-grid-tile,.ig-grid-failed){width:84px;min-height:0;flex:none;aspect-ratio:1.44;border-radius:8px}
.ig-chat-grid.is-strip .ig-grid-failed{width:108px}
.ig-chat-grid.is-strip .ig-grid-failed>svg,.ig-chat-grid.is-strip .ig-grid-failed>span:not(.ig-grid-index){display:none}
.ig-chat-grid.is-strip .ig-grid-index{font-size:11px;bottom:4px;left:4px;top:auto;padding:0 3px}
.ig-chat-grid.is-strip .ig-grid-failed button{align-self:end;padding:0 5px}
.ig-chat-grid.is-strip .ig-grid-failed button svg{display:none}
.ig-chat-fetch{font-size:12px;color:var(--chat-quiet);animation:ig-chat-in .32s var(--chat-ease) .15s backwards}
.ig-chat-fetch>span{margin-inline:auto}
.ig-chat-note{animation:ig-chat-in .2s var(--chat-ease)}
.ig-chat-error,.ig-chat-event.is-error{color:var(--dsw-alias-label-error,#c34b36);overflow-wrap:anywhere}
.ig-chat-error summary{cursor:pointer;display:flex;gap:6px;align-items:center}
.ig-chat-event{font-size:13px;min-width:0;color:var(--dsw-alias-label-secondary,#666)}
.ig-chat-pending{display:flex;align-items:center;gap:9px;background:var(--chat-soft,var(--dsw-alias-bg-layer-2,#f4f5f7));min-height:46px;max-width:380px;box-sizing:border-box;padding:10px 14px;position:relative;border-radius:11px;isolation:isolate;overflow:hidden;font-size:13px}
.ig-chat-pending::before{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 30%,color-mix(in srgb,var(--chat-active,#3569ed) 10%,transparent),transparent 70%);animation:ig-chat-wash 2s ease-in-out infinite;z-index:-1}
.ig-chat-clock{margin-left:auto;color:var(--chat-quiet);font-size:12px;font-variant-numeric:tabular-nums}
.ig-chat-movie{position:relative;overflow:hidden;max-width:100%;border-radius:13px;background:#101114;animation:ig-chat-in .35s var(--chat-ease)}
.ig-chat-movie video,.ig-chat-play{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.ig-chat-play span{position:relative;display:grid;place-items:center;border-radius:50%;width:48px;height:48px;background:#17192180;color:white;backdrop-filter:blur(12px);box-shadow:inset 0 0 0 1px #ffffff45;transition:transform .26s var(--chat-ease)}
.ig-chat-play small{left:auto;right:10px}
.ig-chat-play:focus-visible{outline:2px solid white;outline-offset:-4px}
.ig-chat-caption{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:42%;font-weight:500;color:var(--chat-fg);margin-right:6px}
.ig-compare{position:relative;border-radius:12px;overflow:hidden;background:var(--chat-soft);animation:ig-chat-in .24s var(--chat-ease)}
.ig-compare img{display:block;width:100%;max-height:55vh;object-fit:contain}
.ig-compare img+img,.ig-compare input{position:absolute;inset:0;width:100%;height:100%;background:var(--chat-soft);margin:0}
.ig-compare>span+span{left:auto;right:9px}
.ig-compare>div{position:absolute;top:0;height:100%;width:2px;background:white;display:grid;align-items:center;box-shadow:0 0 5px #0004}
.ig-compare>div svg{margin-left:-14px;background:#fff;color:#222;padding:7px;box-sizing:content-box;border-radius:50%;box-shadow:0 1px 6px #0003}
.ig-compare input{opacity:0;cursor:ew-resize;touch-action:pan-y}
button.ig-chat-launch{min-height:26px;width:26px;padding:0;color:var(--chat-quiet)}
dialog.ig-chat-dialog{position:fixed;width:min(484px,calc(100vw - 32px));max-height:calc(100dvh - 36px);padding:0;box-sizing:border-box;border:1px solid var(--chat-brd);border-radius:22px;background:var(--chat-base);margin:auto;box-shadow:0 24px 90px #0c142638,0 4px 14px #131c2b0d;color:var(--chat-fg);overflow:auto;font-family:inherit}
.ig-chat-dialog[open]{animation:ig-chat-in .26s var(--chat-ease)}
.ig-chat-dialog::backdrop{background:#0b112839;backdrop-filter:blur(5px)}
.ig-chat-body{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;padding:20px}
.ig-chat-body strong{font-size:16px;letter-spacing:.01em;font-weight:600}
.ig-chat-regen{gap:12px}
.ig-chat-regen img{width:76px;height:52px;border-radius:9px;object-fit:contain;background:var(--chat-soft)}
.ig-chat-regen>div{display:grid;gap:2px;min-width:0;overflow-wrap:anywhere}
.ig-chat-switch{position:relative;isolation:isolate;display:grid;grid-template-columns:repeat(2,1fr);background:var(--chat-soft);border-radius:13px;padding:3px}
.ig-chat-switch:before{content:'';position:absolute;z-index:-1;inset:3px auto 3px 3px;width:calc(50% - 3px);border-radius:10px;background:var(--chat-base);box-shadow:0 1px 4px #0c18321a,0 0 0 1px #0c183208;transition:transform .25s var(--chat-ease)}
.ig-chat-switch:is([data-video=true],[data-redraw=true]):before{transform:translateX(100%)}
.ig-chat-switch button{padding-inline:16px;color:var(--chat-quiet)}
.ig-chat-switch button[aria-pressed=true]{color:var(--chat-fg);background:transparent;font-weight:500}
.ig-chat-frames{display:flex;align-items:center;justify-content:center;gap:10px;color:var(--chat-quiet)}
.ig-chat-frame,.ig-chat-choices button{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;flex:1;min-width:0;position:relative;aspect-ratio:16/9;border-radius:13px;overflow:hidden;background:var(--chat-soft);color:inherit;font:inherit;font-size:12px;border:0;padding:0}
.ig-chat-frame:only-child{flex:0 1 auto;width:auto;height:min(36vw,168px);max-width:100%}
.ig-chat-frame img,.ig-chat-choices img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;animation:ig-chat-in .28s var(--chat-ease)}
.ig-chat-frame span,.ig-chat-choices span{position:absolute;bottom:7px;left:7px;padding:2px 7px;line-height:18px;background:#10152290;color:#fff;border-radius:7px;backdrop-filter:blur(8px)}
button.ig-chat-frame,.ig-chat-choices button{cursor:pointer;transition:color .18s,background .18s}
button.ig-chat-frame:not(:has(img)){outline:1px dashed color-mix(in srgb,var(--chat-quiet) 38%,transparent);outline-offset:-1px}
button.ig-chat-frame:is(:hover,:focus-visible,[aria-expanded=true]),.ig-chat-choices button:is(:hover,:focus-visible,[aria-pressed=true]){color:var(--chat-active);background:var(--chat-tint);outline:2px solid var(--chat-active);outline-offset:1px}
.ig-chat-swap{display:grid;place-items:center;flex:none;cursor:pointer;width:28px;height:28px;color:var(--chat-quiet);background:var(--chat-soft);border-radius:50%;padding:0;border:0;transition:background .18s,transform .28s var(--chat-ease)}
.ig-chat-swap:hover{background:var(--chat-tint);color:var(--chat-active)}
.ig-chat-swap:active{transform:rotate(180deg)}
.ig-chat-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:8px;animation:ig-chat-in .2s var(--chat-ease)}
.ig-chat-choices button{border-radius:8px;color:var(--chat-quiet)}
.ig-chat-choices span{bottom:3px;left:3px;font-size:11px;line-height:15px;padding-inline:5px}
.ig-chat-brief{border-radius:15px;box-shadow:0 0 0 1px var(--chat-brd);transition:box-shadow .2s;padding:12px;display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.ig-chat-brief:focus-within{box-shadow:0 0 0 1px color-mix(in srgb,var(--chat-active) 65%,var(--chat-base)),0 0 0 4px var(--chat-tint)}
.ig-chat-dialog textarea{width:100%;min-height:80px;box-sizing:border-box;padding:0 2px;resize:vertical;font:inherit;font-size:14px;line-height:1.7;border:none;outline:none;color:inherit;background:transparent}
.ig-chat-dialog textarea::placeholder{color:var(--chat-quiet);opacity:.78}
.ig-chat-sr{position:absolute;clip-path:inset(50%);white-space:nowrap;overflow:hidden;width:1px;height:1px}
.ig-chat-fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(98px,.45fr) minmax(88px,.4fr);gap:6px}
.ig-chat-fields label{position:relative;display:flex;align-items:center;min-width:0}
.ig-chat-fields label>svg{position:absolute;left:10px;pointer-events:none}
.ig-chat-fields label>svg:last-child{left:auto;right:8px}
.ig-chat-fields select{appearance:none;cursor:pointer;font:inherit;width:100%;min-width:0;border-radius:10px;border:0;outline-offset:2px;padding:0 24px 0 31px;height:34px;overflow:hidden;text-overflow:ellipsis;background:var(--chat-soft);color:var(--chat-fg);transition:background .16s}
.ig-chat-fields select:hover{background:var(--chat-tint)}
.ig-chat-fields select:focus-visible{outline:2px solid var(--chat-active)}
.ig-chat-fields option{background:var(--chat-base)}
.ig-chat-fields label,.ig-chat-body small{font-size:12px;color:var(--chat-quiet)}
.ig-chat-row button.ig-chat-primary,.ig-chat-row button.ig-chat-primary:is(:hover,:focus-visible):not(:disabled){background:color-mix(in srgb,var(--chat-active) 87%,#123095);color:white;border-radius:18px;min-height:36px;padding-inline:16px}
.ig-chat-row .ig-chat-primary:hover:not(:disabled){filter:brightness(1.08)}
@container(max-width:510px){
  .ig-chat-actions .ig-chat-collection>button:not(.ig-grid-back){display:none}
  .ig-chat-actions .ig-chat-collection{padding-right:6px;margin-right:2px}
  .ig-chat-row.ig-chat-actions{gap:3px}
  .ig-chat-actions .ig-chat-word+.ig-chat-word{margin-left:0}
  .ig-grid-failed>svg{display:none}
}
@container(max-width:425px){
  .ig-chat-grid[data-columns="3"]{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ig-grid-index{bottom:5px;left:5px}
  .ig-chat-actions:has(.ig-chat-collection) .ig-chat-zoom{display:none}
  .ig-chat-row button.ig-chat-word{font-size:12px;gap:4px;padding-inline:7px}
  .ig-chat-row button[aria-label]:has(>svg:only-child){min-width:29px;padding-inline:5px}
  .ig-chat-caption{max-width:36%}
}
@container(max-width:330px){.ig-chat-actions .ig-chat-collection{display:none}.ig-chat-actions .ig-chat-collection:has(.ig-grid-back){display:flex;border:0;margin:0;padding:0}.ig-chat-actions .ig-chat-collection>span{display:none}.ig-grid-failed .ig-grid-index{background:none;padding:0;left:0;top:2px}}
@media(max-width:480px){.ig-chat-fields{grid-template-columns:repeat(2,minmax(0,1fr))}.ig-chat-fields>label:first-child{grid-column:1/-1}}
@media(hover:hover){.ig-grid-tile:hover>img{transform:scale(1.035)}.ig-chat-play:hover span{transform:scale(1.1)}}
@media(pointer:coarse){.ig-chat-row :is(button,a),.ig-grid-failed button{min-height:42px;min-width:40px}}
@keyframes ig-chat-in{from{transform:translateY(6px) scale(.992);opacity:0}to{transform:none;opacity:1}}
@keyframes ig-chat-check{from{transform:scale(.42)}to{transform:scale(1)}}
@keyframes ig-chat-wash{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@media(prefers-reduced-motion:reduce){
  :is(.ig-chat-dialog,.dsh-ig-result,.ig-chat,.ig-chat-launch),:is(.ig-chat-dialog,.dsh-ig-result,.ig-chat) *,.ig-chat-switch:before,.ig-chat-pending::before{animation:none!important;transition:none!important}
  .ig-grid-tile:hover>img,.ig-chat-play:hover span{transform:none}
}
`
