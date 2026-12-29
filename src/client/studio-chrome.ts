/* Shared chrome for the main panel, conversation and right sidebar. */
export const STUDIO_CHROME = `
/* The shell has a constant footprint. Only its visible, interactive area unfolds. */
.dsh-ig-gallery-page[data-room] {position:relative}
.dsh-ig-gallery-page > :is(.ig-tabs-only,.ig-assistant-bar) {
  container:ig-nav / inline-size; display:flex; align-items:center; justify-content:center;
  position:relative; z-index:8; flex:none; min-width:0; height:54px; padding-inline:8px;
  pointer-events:none;
}
.dsh-ig-gallery-page[data-room=inspiration] > .ig-tabs-only {background:var(--igx-paper)}
@container sa-page (min-width:950px) {
  .dsh-ig-gallery-page[data-room=gallery] > .ig-tabs-only {
    position:absolute; inset-inline:calc(var(--sa-pad) + var(--sa-search) + var(--sa-actions));
    top:var(--sa-head-top); height:46px; padding:0;
  }
  [data-room=gallery] > .sa-shelf .sa-top {min-height:46px}
}
@container sa-page (min-width:1280px) {
  .dsh-ig-gallery-page[data-room=favorites] > .ig-tabs-only {
    position:absolute; inset-inline:calc(var(--sa-pad) + var(--sa-search) + var(--sa-actions));
    top:var(--sa-head-top); height:46px; padding:0;
  }
  [data-room=favorites] > .sa-shelf .sa-top {min-height:46px}
}
.dsh-ig-gallery-page > .ig-assistant-bar {padding-inline:122px}
.ig-assistant-bar .ig-assistant-toggle {position:absolute; inset-inline-end:16px; pointer-events:auto}
@container sa-page (max-width:620px) {
  .dsh-ig-gallery-page > .ig-assistant-bar {padding-inline:6px 50px}
  .ig-assistant-bar .ig-assistant-toggle {inset-inline-end:8px}
}
.dsh-ig-gallery-page .dsh-ig-studio-tabs-bar {
  --nav-half:72px; --nav-ease:cubic-bezier(.22,.8,.18,1);
  --nav-fg:var(--igx-invert); --nav-bg:var(--igx-ink);
  max-width:100%; flex:none; pointer-events:none;
  filter:drop-shadow(0 2px 2px #00000012) drop-shadow(0 6px 10px #0000000e);
}
[data-room=gallery] .dsh-ig-studio-tabs-bar {--nav-half:62px}
:is([data-room=inspiration],[data-room=favorites]) .dsh-ig-studio-tabs-bar {--nav-half:56px}
.dsh-ig-studio-tabs-bar:not(:lang(zh)) {--nav-half:88px}
.ig-nav-surface {
  position:relative; pointer-events:auto; background:var(--nav-bg); color:var(--nav-fg);
  clip-path:inset(5px max(0px,50% - var(--nav-half)) round 40px);
}
.dsh-ig-studio-tabs-bar[data-open=true] .ig-nav-surface {clip-path:inset(0px 0px round 40px)}
.ig-nav-track {
  display:flex; align-items:center; justify-content:center; padding:5px; gap:2px;
  box-sizing:border-box; height:46px;
}
.ig-nav-surface button {
  appearance:none; display:inline-flex; align-items:center; justify-content:center;
  position:relative; flex:none; margin:0; border:0; border-radius:30px;
  font:500 13px/1.3 var(--igx-ui); background:transparent; color:inherit;
  gap:7px; white-space:nowrap; padding:0 13px; height:36px; cursor:pointer;
}
.ig-nav-surface .ig-nav-trigger {
  position:absolute; z-index:1; inset:0; margin:auto; width:min(100%,2 * var(--nav-half));
  font-weight:600; padding-inline:12px;
}
.ig-nav-trigger span {min-width:0; overflow:hidden; text-overflow:ellipsis}
.ig-nav-trigger svg {flex:none}
.ig-nav-trigger svg:last-child {opacity:.68; margin-inline-start:3px}
.ig-nav-track .dsh-ig-studio-tab-btn {isolation:isolate; border-radius:30px; color:color-mix(in srgb,var(--nav-fg) 80%,var(--nav-bg))}
.ig-nav-track .dsh-ig-studio-tab-btn:not(.is-active):hover {
  color:var(--nav-fg); background:color-mix(in srgb,var(--nav-fg) 12%,transparent);
}
.ig-nav-track .dsh-ig-studio-tab-btn.is-active {color:var(--nav-bg);font-weight:650}
.ig-nav-track .ig-nav-current {
  position:absolute; z-index:-1; inset:0; border-radius:inherit;
  background:var(--nav-fg); pointer-events:none;
}
.dsh-ig-gallery-page .ig-nav-surface button:focus-visible {outline:2px solid currentColor;outline-offset:-4px}
.ig-nav-track[aria-hidden=true] {pointer-events:none; visibility:hidden}
.ig-nav-track[aria-hidden=true] button {opacity:0; transform:translateY(4px) scale(.94)}
.dsh-ig-studio-tabs-bar[data-open=true] .ig-nav-trigger {opacity:0;pointer-events:none;transform:scale(.92)}
@media (prefers-reduced-motion:no-preference) {
  .ig-nav-surface {transition:clip-path .28s var(--nav-ease)}
  .dsh-ig-studio-tabs-bar[data-open=true] .ig-nav-surface {transition-duration:.38s}
  .ig-nav-surface .ig-nav-trigger {transition:opacity .14s ease .1s,transform .2s var(--nav-ease) .1s}
  .dsh-ig-studio-tabs-bar[data-open=true] .ig-nav-trigger {
    transition:opacity .08s,transform .12s,pointer-events 0s .18s allow-discrete;
  }
  .ig-nav-track[aria-hidden=true] {transition:visibility 0s .12s}
  .ig-nav-track .dsh-ig-studio-tab-btn {transition:opacity .12s,transform .15s var(--nav-ease),color .16s,background-color .16s}
  .ig-nav-track[aria-hidden=false] button {transition-duration:.19s,.28s,.16s,.16s}
  .ig-nav-track svg {transition:transform .22s var(--nav-ease)}
  .ig-nav-track button:not(.is-active):hover svg {transform:translateY(-1.5px)}
}
@container ig-nav (max-width:860px) {
  .ig-nav-track:not(:lang(zh)) button {padding-inline:9px;font-size:12px}
}
@container ig-nav (max-width:730px) {
  .ig-nav-track:not(:lang(zh)) button {width:clamp(30px,14cqw,48px);padding:0}
  .ig-nav-track:not(:lang(zh)) span {display:none}
}
@container ig-nav (max-width:606px) {
  .ig-nav-track button {padding-inline:8px;font-size:12px;gap:5px}
}
@container ig-nav (max-width:520px) {
  .ig-nav-track button {padding-inline:7px}
  .ig-nav-track:lang(zh) svg {display:none}
}
@container ig-nav (max-width:372px) {
  .ig-nav-track .dsh-ig-studio-tab-btn {width:clamp(26px,14cqw,46px);padding:0}
  .ig-nav-track span {display:none}
  .ig-nav-track:lang(zh) svg {display:block}
}
@container sa-page (max-width:410px) {
  .dsh-ig-gallery-page .sa-shelf .sa-tools .dsh-ig-studio-toolbar-right {flex-wrap:wrap; gap:5px}
}
.ig-home-conflict {padding:12px; margin:12px; font-size:13px; background:var(--igx-stage); border-radius:12px}
.ig-home-conflict button {color:var(--igx-fg); margin:10px 12px 0 0; cursor:pointer}
.sa-tile .dsh-ig-gallery-card-meta .dsh-ig-gallery-card-prompt-line {
  display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; white-space:normal;
  overflow:hidden; overflow-wrap:anywhere; line-height:1.48; max-height:2.96em; text-wrap:pretty;
}
.dsh-ig-gallery-page[data-room] .dsh-ig-batch-bar {
  position:relative; inset:auto; transform:none; align-self:center; z-index:4; flex:none;
  color:var(--igx-invert); background:var(--igx-ink); border:1px solid var(--igx-line);
  margin:14px auto 0; padding:8px 10px 8px 18px; box-sizing:border-box;
  width:fit-content; max-width:calc(100% - 24px); border-radius:17px; gap:10px;
  box-shadow:0 3px 6px #0001,0 12px 30px -10px #0004;
}
.dsh-ig-gallery-page .dsh-ig-batch-bar :is(.dsh-ig-batch-btn,.dsh-ig-batch-counter) {
  color:inherit; font-variant-numeric:tabular-nums; font-size:13px;
}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn {
  border-radius:10px; border:0; padding:7px 10px; line-height:1.4; background:color-mix(in srgb,currentColor 9%,transparent);
}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn:disabled {opacity:.61}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn:hover:not(:disabled) {
  color:inherit!important; background:color-mix(in srgb,currentColor 17%,transparent)!important;
}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn-danger {color:#ffadb6}
body[data-ds-dark-theme] .dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn-danger {color:#a22234}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn-danger:hover:not(:disabled) {background:#b42336!important;color:white!important}
.dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn-exit {background:none}
.dsh-ig-gallery-page .dsh-ig-batch-bar-right {border-color:color-mix(in srgb,currentColor 20%,transparent)}
@container sa-page (max-width:800px) {
  .dsh-ig-gallery-page[data-room] .dsh-ig-batch-bar {gap:6px; padding:7px; max-height:27vh; overflow-y:auto}
  .dsh-ig-gallery-page .dsh-ig-batch-bar :is(.dsh-ig-batch-bar-left,.dsh-ig-batch-bar-right) {gap:5px;border:0;padding:0}
  .dsh-ig-gallery-page .dsh-ig-batch-bar .dsh-ig-batch-btn {font-size:12px;padding:6px 8px}
}
.ig-studio-notifications {
  position:fixed; inset:clamp(16px,4vh,42px) 16px auto; pointer-events:none; z-index:2147483600;
  display:flex; justify-content:center;
}
.ig-studio-notice,body .ig-home-page .dsh-ig-inspiration-toast {
  display:flex; align-items:center; gap:10px; padding:12px 18px; border-radius:15px; max-width:min(88vw,560px);
  color:var(--igx-invert); background:var(--igx-ink); border:1px solid var(--igx-line);
  box-shadow:0 4px 8px #0001,0 16px 40px -8px #0004;
  font-weight:500; font-size:14px; line-height:1.5; overflow-wrap:anywhere;
}
.ig-studio-notice svg {flex:none}
body .ig-home-page .dsh-ig-inspiration-toast {top:18px;bottom:auto}

/* The viewing mat stays neutral so that its colour never tints the artwork. */
.dsh-ig-lightbox-backdrop.ig-viewer {
  display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:auto minmax(0,1fr);
  align-items:stretch; background:rgb(16 16 17 / 91%); backdrop-filter:blur(24px) saturate(.55);
  padding:0 20px 22px; gap:0 14px; color:white;
}
.ig-viewer.with-details {grid-template-columns:minmax(0,1fr) clamp(336px,23vw,404px)}
.ig-viewer .dsh-ig-lightbox-topbar {grid-column:1/-1; padding:14px 2px; gap:12px; pointer-events:auto; cursor:default}
.ig-viewer .dsh-ig-lightbox-meta {margin-right:auto; font-size:14px; gap:10px; color:#fff}
.ig-viewer .dsh-ig-lightbox-meta {min-width:0}
.ig-viewer .dsh-ig-lightbox-meta>span:first-of-type {overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
.ig-viewer .dsh-ig-lightbox-topbar button {flex:none}
.ig-viewer .dsh-ig-lightbox-meta svg {flex:none}
.ig-viewer .dsh-ig-lightbox-counter {
  background:none; border-left:1px solid #fff3; padding:1px 0 1px 14px; border-radius:0;
  font:13px/1.5 var(--igx-ui); font-variant-numeric:tabular-nums; color:#eee; letter-spacing:.04em;
}
.ig-viewer .ig-viewer-toggle,body .ig-viewer .dsh-ig-lightbox-close-btn {
  background:#ffffff10; color:white; cursor:pointer; border:1px solid #ffffff20; border-radius:12px;
  display:inline-flex; align-items:center; justify-content:center; gap:8px; height:36px;
}
.ig-viewer .ig-viewer-toggle {padding:0 13px;font-size:13px}
.ig-viewer .ig-viewer-toggle[aria-expanded=true] {background:#ffffff20}
.ig-viewer .ig-viewer-toggle:hover,body .ig-viewer .dsh-ig-lightbox-close-btn:hover {background:#ffffff36}
.ig-viewer-stage {display:flex; flex-direction:column; position:relative; min-width:0; min-height:0}
.ig-viewer .dsh-ig-lightbox-img-wrap {padding:0 60px; height:0; flex:1 1 0}
.ig-viewer .dsh-ig-lightbox-img {border-radius:12px; box-shadow:0 20px 44px #0006,0 0 0 1px #ffffff12}
.ig-viewer-art>div {display:grid;place-items:center;grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr)}
.ig-viewer-art img {max-width:100%;max-height:100%;object-fit:contain;border-radius:12px}
.ig-viewer .dsh-ig-lightbox-actions>button:only-child {grid-column:1/-1}
.ig-viewer .ig-viewer-stage .dsh-ig-lightbox-nav-btn {position:absolute; border-radius:50%; width:42px; height:42px; background:#2228}
.ig-viewer .ig-viewer-stage .dsh-ig-lightbox-nav-btn:hover {background:#fff3}
.ig-viewer-stage .dsh-ig-lightbox-nav-next {right:0}
.ig-viewer-stage .dsh-ig-lightbox-nav-prev {left:0}
.ig-viewer .dsh-ig-lightbox-bottombar {
  margin:0; padding:22px; display:flex; gap:18px; width:100%; max-width:none; min-height:0;
  box-sizing:border-box; background:var(--igx-panel); color:var(--igx-fg); border:1px solid var(--igx-line);
  border-radius:21px; box-shadow:0 8px 50px #0002; cursor:default; overflow:auto; overscroll-behavior:contain;
}
.ig-viewer-meta,.ig-viewer-label {display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:space-between}
.ig-viewer-meta {justify-content:flex-start; padding-bottom:18px; border-bottom:1px solid var(--igx-line)}
.ig-viewer-meta .dsh-ig-tag {
  display:inline-block; max-width:100%; overflow-wrap:anywhere; white-space:normal; text-transform:none;
  font-size:12px; background:var(--igx-hover); padding:5px 8px; border-radius:7px; color:var(--igx-dim);
}
.ig-viewer-meta .dsh-ig-tag-model {color:var(--igx-fg); background:color-mix(in srgb,currentColor 9%,transparent)}
.ig-viewer-label h3 {font:600 23px/1.3 var(--igx-ui); letter-spacing:.035em; margin:0}
.ig-viewer-copy {flex:1 1 0; min-height:78px; overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; margin-right:-8px; padding-right:10px}
.ig-viewer-copy .dsh-ig-lightbox-prompt-text {
  display:block; color:inherit; font-size:14px; line-height:1.85; white-space:pre-wrap; user-select:text;
  overflow-wrap:anywhere; max-height:none; overflow:visible; -webkit-line-clamp:unset; margin:0;
}
.ig-viewer-copy [role=note] {color:var(--igx-dim); padding-top:12px}
.ig-viewer .dsh-ig-lightbox-actions {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; border-top:1px solid var(--igx-line); padding-top:18px}
.ig-viewer .dsh-ig-lightbox-btn {
  padding:9px 7px; justify-content:center; gap:6px; background:var(--igx-hover);
  color:var(--igx-fg); border:1px solid transparent; white-space:normal; font-size:13px; line-height:1.4; text-align:center;
}
.ig-viewer .dsh-ig-lightbox-btn svg {flex:none}
.ig-viewer .dsh-ig-lightbox-btn:hover:not(:disabled) {background:var(--igx-stage)!important; border-color:var(--igx-line)!important;color:var(--igx-fg)!important}
.ig-viewer .dsh-ig-lightbox-btn:disabled {cursor:default; opacity:.46}
.ig-viewer-label .dsh-ig-lightbox-btn {padding:6px 10px}
.ig-viewer .dsh-ig-lightbox-actions .dsh-ig-lightbox-btn:has(.lucide-frame) {order:-1;grid-column:1/-1;color:var(--igx-invert);background:var(--igx-ink)}
.ig-viewer .dsh-ig-lightbox-actions .dsh-ig-lightbox-btn:has(.lucide-frame):hover {background:color-mix(in srgb,var(--igx-ink) 85%,var(--igx-bg))!important;color:var(--igx-invert)!important}
.ig-viewer .dsh-ig-lightbox-btn-danger {grid-column:1/-1; margin:4px 0 0; background:transparent; color:var(--igx-dim)}
.ig-viewer .dsh-ig-lightbox-btn-danger:hover:not(:disabled) {background:color-mix(in srgb,var(--igx-danger) 9%,transparent)!important;color:var(--igx-danger)!important}
.ig-viewer .dsh-ig-lightbox-generating-indicator {color:var(--igx-fg); grid-column:1/-1}
.ig-viewer :is(button,a,video,[tabindex]):focus-visible {outline:2px solid var(--igx-blue); outline-offset:1px}
@media (max-width:920px) {
  .dsh-ig-lightbox-backdrop.ig-viewer {padding:0 10px 10px;grid-template-columns:minmax(0,1fr)}
  .ig-viewer.with-details {grid-template-rows:auto minmax(0,1fr) minmax(0,36vh); row-gap:8px}
  .ig-viewer .dsh-ig-lightbox-topbar {padding:8px 0 0}
  .ig-viewer .dsh-ig-lightbox-img-wrap {padding:0 36px}
  .ig-viewer .ig-viewer-stage .dsh-ig-lightbox-nav-btn {width:32px; height:32px}
  .ig-viewer .dsh-ig-lightbox-bottombar {display:block; padding:14px; border-radius:16px}
  .ig-viewer .ig-viewer-meta {border:0; padding:0; float:right; max-width:55%; margin-left:8px}
  .ig-viewer-label h3 {font-size:19px}
  .ig-viewer-copy {margin:10px 0; padding:0; min-height:0; clear:both; max-height:14vh}
  .ig-viewer .dsh-ig-lightbox-actions {display:flex; gap:6px; padding-top:9px}
  .ig-viewer .dsh-ig-lightbox-actions .dsh-ig-lightbox-btn {margin:0; font-size:12px; padding:7px}
}
@media (prefers-reduced-motion:no-preference) {
  .ig-viewer .dsh-ig-lightbox-bottombar {animation:ig-detail-in .27s cubic-bezier(.2,.75,.2,1)}
  .ig-viewer-copy {animation:igx-fade .21s ease-out}
  .ig-viewer .dsh-ig-lightbox-img {animation:dsh-ig-lightbox-in .27s cubic-bezier(.2,.75,.2,1)}
}
@keyframes ig-detail-in {from {opacity:0;transform:translateX(15px) scale(.99)}}
@media (prefers-reduced-motion:reduce) {
  :is(.dsh-ig-gallery-page,.dsh-ig-card,.ig-viewer,.dsh-ig-container) * {animation-duration:.01ms!important;transition-duration:.01ms!important}
}
`
