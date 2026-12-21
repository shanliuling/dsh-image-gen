export const VIDEO_STUDIO_STYLE = `
.ig-vs{container-type:inline-size;font-size:13px;line-height:1.5}
.ig-vs-grid{display:grid;flex:1;min-height:0;grid-template-columns:104px minmax(0,1fr) clamp(288px,29%,352px);grid-template-rows:minmax(0,1fr);background:var(--ig-bg);border:1px solid var(--ig-line);border-radius:12px;overflow:hidden}
.ig-vs-grid>*,.ig-vs-message,.ig-vs-settings,.ig-vs label,.ig-vs-list,.ig-vs footer{display:flex;flex-direction:column;min-height:0;min-width:0}
.ig-vs header,.ig-vs b,.ig-vs button,.ig-vs a,.ig-vs-count,.ig-vs fieldset>div{display:flex;align-items:center;gap:7px}
.ig-vs header{padding:0 15px;min-height:var(--ig-header-h);border-bottom:1px solid var(--ig-line);gap:12px}
.ig-vs b{margin-right:auto;font-weight:600;white-space:nowrap}
.ig-vs button,.ig-vs a{border:0;background:transparent;color:var(--ig-fg-2);padding:0;cursor:pointer;justify-content:center;text-decoration:none;font-size:12px}
.ig-vs button:hover,.ig-vs a:hover,.ig-vs button[aria-pressed=true]{color:var(--ig-blue)}
.ig-vs button:disabled{opacity:.55;cursor:default}
.ig-vs-history{border-right:1px solid var(--ig-line)}
.ig-vs-history header,.ig-vs-count{justify-content:space-between}
.ig-vs-list{overflow:auto;scrollbar-width:thin;gap:9px;padding:9px}
.ig-vs-list button{position:relative;flex:none;overflow:hidden;aspect-ratio:1;flex-direction:column;border-radius:8px;background:var(--ig-soft);font-size:11px}
.ig-vs-list button[aria-pressed=true]{outline:2px solid var(--ig-blue);outline-offset:1px}
.ig-vs-list canvas{object-fit:cover;width:100%;height:100%;background:#14161b}
.ig-vs-list span:not(.ig-vs-none){position:absolute;bottom:4px;right:4px;background:#000a;color:white;border-radius:4px;font-size:10px;padding:1px 4px;display:flex;gap:3px;align-items:center}
.ig-vs-list span.ig-vs-stack{top:4px;left:4px;bottom:auto;right:auto;background:#0b1225bf;backdrop-filter:blur(5px)}
.ig-vs-preview .dsh-ig-clips{flex:none;padding:9px 16px 6px;border-top:1px solid var(--ig-line);--clip-accent:var(--ig-blue)}
.ig-vs-preview .dsh-ig-clip-nav{color:var(--ig-fg-2);font-size:12px}
.ig-vs-preview .dsh-ig-clip-nav button{border:1px solid var(--ig-line)}
.ig-vs-preview button.dsh-ig-clip-overview{display:flex;width:auto;padding:0 9px;gap:5px;margin-right:5px;font-weight:500}
.ig-vs-preview .dsh-ig-clip-overview[aria-pressed=true]{border-color:var(--ig-blue-line);background:color-mix(in srgb,var(--ig-blue) 8%,transparent)}
.ig-vs-preview .dsh-ig-clip-strip button{display:grid;color:white;background:#1d2430;font-size:11px}
.ig-vs-preview .dsh-ig-clip-strip button[aria-pressed=true]{color:white}
.ig-vs-none{font-size:12px;color:var(--ig-fg-3);text-align:center;padding-block:14px}
.ig-vs-stage{flex:1;min-height:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;background-color:color-mix(in srgb,var(--ig-blue) 2%,var(--ig-bg));background-image:radial-gradient(var(--ig-line) .8px,transparent .9px);background-size:18px 18px;padding:16px}
.ig-vs-preview header{flex-wrap:wrap;row-gap:4px;height:auto;padding-block:7px;flex-shrink:0}
.ig-vs-stage video,.ig-vs-stage .ig-vs-still{max-width:100%;max-height:100%;border-radius:8px;background:#111;box-shadow:0 5px 20px #0002}
.ig-vs-message{align-items:center;max-width:360px;padding:14px;gap:10px;text-align:center;overflow-wrap:anywhere;max-height:100%;overflow:auto;color:var(--ig-fg-2)}
.ig-vs-message strong{font-size:16px;color:var(--ig-fg)}
.ig-vs-frame{flex:none;display:grid;place-items:center;color:var(--ig-blue);width:88px;height:58px;border-radius:11px;border:2px solid var(--ig-blue-line);background:var(--ig-bg);box-shadow:0 -6px 0 -2px var(--ig-bg),0 -8px 0 -2px var(--ig-blue-line);margin-block:12px}
.ig-vs-message button{color:var(--ig-blue);background:var(--ig-bg);border:1px solid var(--ig-blue-line);padding:6px 12px;border-radius:7px;margin-top:6px}
.ig-vs-info{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;padding:12px 16px;overflow:auto;max-height:26%;overflow-wrap:anywhere;border-top:1px solid var(--ig-line)}
.ig-vs-info span,.ig-vs small,.ig-vs-count{font-size:12px;color:var(--ig-fg-3)}
.ig-vs-prompt summary{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none}
.ig-vs-prompt summary::-webkit-details-marker{display:none}
.ig-vs-prompt summary span:last-of-type{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ig-fg);font-size:13px}
.ig-vs-prompt summary svg{margin-left:auto;flex:none;color:var(--ig-fg-2)}
.ig-vs-prompt summary:hover :is(span:first-child,svg){color:var(--ig-blue)}
.ig-vs-prompt[open] summary span:last-of-type{visibility:hidden}
.ig-vs-prompt[open] summary svg{transform:rotate(180deg)}
.ig-vs-prompt>div{white-space:pre-wrap;margin-top:6px;line-height:1.65}
.ig-vs form{border-left:1px solid var(--ig-line);margin:0}
.ig-vs-reference{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;border:1px solid var(--ig-line);background:var(--ig-bg)}
.ig-vs-reference img{width:48px;height:54px;object-fit:contain;border-radius:6px;background:var(--ig-line)}
.ig-vs-reference strong,.ig-vs-reference small{display:block;font-size:12px}
.ig-vs-reference small{color:var(--ig-fg-2);font-size:11px}
.ig-vs-reference button:last-child{margin-left:auto;color:var(--ig-blue);flex:none}
.ig-vs-reference-add{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px dashed var(--ig-blue-line);border-radius:10px;color:var(--ig-fg-2);font-size:11px}
.ig-vs-reference-add button{display:inline-flex;align-items:center;gap:6px;color:var(--ig-blue);font-size:12px}
.ig-vs-reference-add small{flex:1 1 180px;color:var(--ig-fg-2)}
.ig-vs-handoff{display:flex;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--ig-line);background:color-mix(in srgb,var(--ig-blue) 6%,var(--ig-bg));color:var(--ig-blue);font-size:12px}
.ig-vs-handoff small{color:var(--ig-fg-2);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ig-vs-handoff button{margin-left:auto;flex:none;color:var(--ig-blue)}
.ig-vs-handoff button:hover{text-decoration:underline}
.ig-vs-settings{gap:18px;overflow:auto;flex:1;padding:18px;scrollbar-width:thin}
.ig-vs-settings>*{flex:none}
.ig-vs label,.ig-vs legend{gap:8px;font-weight:600}
.ig-vs select,.ig-vs textarea,.ig-vs input,.ig-vs fieldset button{padding:9px 10px;width:100%;min-width:0;border-radius:8px;border:1px solid var(--ig-line);background:var(--ig-bg);font:inherit;font-weight:400;color:var(--ig-fg)}
.ig-vs textarea{resize:vertical;min-height:98px;line-height:1.65}
.ig-vs input:focus,.ig-vs textarea:focus,.ig-vs select:focus{outline:2px solid var(--ig-blue-line)}
.ig-vs fieldset,.ig-vs legend{border:0;padding:0;margin:0;min-width:0}
.ig-vs fieldset>div{margin-top:8px}
.ig-vs fieldset i{display:block;border:1.5px solid currentColor;border-radius:2px}
.ig-vs fieldset button[aria-pressed=true]{border-color:var(--ig-blue-line);background:color-mix(in srgb,var(--ig-blue) 7%,transparent)}
.ig-vs label+small,.ig-vs-count{margin-top:-11px}
.ig-vs-count button{color:var(--ig-blue)}
.ig-vs footer{padding:12px 16px;align-items:center;gap:8px;border-top:1px solid var(--ig-line);flex:none}
.ig-vs footer button,.ig-vs footer button:hover{width:100%;padding:12px;color:#fff;background:var(--ig-blue);font-size:15px;font-weight:600;border-radius:8px}
.ig-vs footer button:enabled:hover{filter:brightness(1.06)}
.ig-vs [role=alert]{color:var(--ig-danger);overflow-wrap:anywhere}
.ig-vs [role=note]{font-size:12px;color:var(--ig-warn)}
.ig-vs-spin{animation:ig-vs-spin 1.3s linear infinite;color:var(--ig-blue)}
@keyframes ig-vs-spin{to{transform:rotate(360deg)}}
@container (max-width:800px){
  .ig-vs-grid{grid-template-columns:minmax(0,1fr) 276px;grid-template-rows:minmax(0,1fr) 92px}
  .ig-vs-history{grid-area:2/1;flex-direction:row;border-top:1px solid var(--ig-line);border-right:none}
  .ig-vs-history header{flex-direction:column;justify-content:center;padding:0 10px;border:none}
  .ig-vs-list{flex-direction:row}
  .ig-vs-list button{width:70px}
  .ig-vs form{grid-column:2;grid-row:1/3}
  .ig-vs-preview header{gap:7px;padding:0 10px}
}
@container (max-width:620px){
  .ig-vs-grid{display:flex;flex-direction:column;overflow:auto}
  .ig-vs-history{order:2;min-height:90px;flex:none}
  .ig-vs-preview{order:1;flex:none;height:380px}
  .ig-vs form{order:3;border-left:0;border-top:1px solid var(--ig-line);flex:none}
  .ig-vs-preview b svg{display:none}
  .ig-vs-info{max-height:100px}
  .ig-vs-preview:has(.dsh-ig-clips){height:490px}
}
`
