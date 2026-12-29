/** The DSH conversation owns its scrollport, typography, transcript and input. */
export const ASSISTANT_STYLE = `
.ig-tabs-only { display:contents }
.ig-assistant-bar, .ig-assistant { --ig-assistant-blue:#3859bf }
body[data-ds-dark-theme] :is(.ig-assistant-bar,.ig-assistant) { --ig-assistant-blue:#a9bffc }
.ig-assistant-bar {
  display:flex; align-items:center; flex:none; gap:8px; padding-right:14px;
  border-bottom:1px solid var(--ig-rule); background:var(--ig-surface)
}
.ig-assistant-bar .dsh-ig-studio-tabs-bar { flex:1; min-width:0; border:0; padding-right:6px }
.ig-assistant-toggle, .ig-assistant-header button, .ig-assistant-topics button, .ig-assistant-notice button {
  display:inline-flex; align-items:center; justify-content:center; flex:none; cursor:pointer;
  color:inherit; border:0; background:transparent; padding:0; font:inherit; border-radius:8px;
  transition:color .16s, background-color .16s, border-color .16s
}
.ig-assistant-toggle {
  height:30px; padding:0 11px 0 6px; gap:6px; font-size:13px; font-weight:550; white-space:nowrap;
  border:1px solid var(--ig-rule); box-shadow:0 1px 2px #12204108
}
.ig-assistant-toggle .ig-assistant-frames { width:25px; height:20px }
.ig-assistant-toggle:hover, .ig-assistant-toggle[aria-expanded=true] {
  background:color-mix(in srgb,var(--ig-assistant-blue) 8%,var(--ig-surface));
  border-color:color-mix(in srgb,var(--ig-assistant-blue) 28%,var(--ig-rule)); color:var(--ig-assistant-blue)
}
.ig-canvas-split { display:flex; position:relative; flex:1; min-height:0; min-width:0 }
.ig-canvas-stage { display:flex; flex:1; min-width:0; min-height:0; flex-direction:column; container:ig / inline-size }
.ig-assistant {
  display:flex; flex-direction:column; width:clamp(350px,34%,420px); flex:none; box-sizing:border-box;
  min-height:0; min-width:0; background:var(--ig-surface); border-left:1px solid var(--ig-rule);
  isolation:isolate; animation:igAssistantEnter .18s var(--ig-ease)
}
.ig-assistant-header {
  display:flex; flex:none; align-items:center; gap:3px; height:48px; padding:0 10px 0 17px;
  color:var(--ig-muted); border-bottom:1px solid color-mix(in srgb,var(--ig-rule) 65%,transparent)
}
.ig-assistant-header strong {
  flex:1; margin:0 7px; min-width:0; font-size:13px; font-weight:600; color:var(--ig-ink);
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis
}
.ig-assistant-header button { width:29px; height:29px }
.ig-assistant-header button:hover { background:var(--ig-stage); color:var(--ig-ink) }
.ig-assistant-intro, .ig-assistant-notice {
  display:flex; flex-direction:column; justify-content:center; align-items:center; gap:8px;
  flex:1 0 auto; align-self:center; box-sizing:border-box; width:min(100%,340px); padding:24px;
  text-align:center; color:var(--ig-muted); font-size:13px; line-height:1.55
}
.ig-assistant-intro .ig-assistant-frames { width:90px; height:68px; margin-bottom:8px }
.ig-assistant-intro h3 { margin:0; font:600 19px/1.4 system-ui,sans-serif; letter-spacing:-.02em; color:var(--ig-ink) }
.ig-assistant-intro p, .ig-assistant-notice p { margin:0 }
.ig-assistant-topics { display:grid; gap:8px; width:100%; margin-top:14px }
.ig-assistant-topics button {
  justify-content:flex-start; gap:11px; padding:11px 13px; text-align:left; line-height:1.45;
  border:1px solid var(--ig-rule); border-radius:11px; color:var(--ig-ink)
}
.ig-assistant-topics svg { flex:none; color:var(--ig-assistant-blue) }
.ig-assistant-topics svg:last-child { margin-left:auto; color:var(--ig-muted); opacity:.72 }
.ig-assistant-topics button:hover { background:var(--ig-stage); border-color:color-mix(in srgb,var(--ig-assistant-blue) 25%,var(--ig-rule)) }
.ig-assistant-topics button:hover svg { color:var(--ig-assistant-blue) }
.ig-assistant-notice button { padding:6px; gap:4px; color:var(--ig-assistant-blue) }
/* The native sidebar shortcut has no session surface to open on a global panel. */
.ig-assistant .dsh-image-quick-button { display:none !important }
@container ig (max-width:790px) {
  .ig-canvas-split:has(> .ig-assistant) > .ig-canvas-stage { visibility:hidden }
  .ig-assistant { position:absolute; inset:0; width:100%; border-left:0 }
}
@container ig (max-width:620px) {
  .ig-assistant-bar { padding-right:7px; gap:4px }
  .ig-assistant-toggle { padding-inline:4px }
  .ig-assistant-toggle span { display:none }
}
@keyframes igAssistantEnter { from { opacity:0; transform:translateX(8px) } to { opacity:1; transform:none } }
@media (prefers-reduced-motion:reduce) {
  .ig-assistant { animation:none }
  .ig-assistant-toggle, .ig-assistant-header button, .ig-assistant-topics button { transition:none }
}
`
