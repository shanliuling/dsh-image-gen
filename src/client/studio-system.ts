export const STUDIO_SYSTEM = `
/* All tokens read the current DSH body. Never force a host color scheme. */
body{
 --igx-bg:var(--dsw-alias-bg-layer-1,#fff);--igx-panel:var(--dsw-alias-bg-layer-2,#fff);--igx-float:var(--dsw-alias-bg-layer-3,#fff);
 --igx-fg:var(--dsw-alias-label-primary,#0f1115);--igx-dim:var(--dsw-alias-label-secondary,#565963);
 --igx-line:var(--dsw-alias-border-l2,#1111);--igx-faint:var(--dsw-alias-border-l1,#1111);
 --igx-ink:var(--igx-fg);--igx-invert:var(--igx-bg);
 --igx-blue:var(--dsw-alias-brand-primary-new-colorprimary-new-color,#4176e6);--igx-danger:#b42336;
 --igx-hover:color-mix(in srgb,var(--igx-fg) 5%,transparent);
 --igx-tint:color-mix(in srgb,var(--igx-blue) 11%,var(--igx-bg));
 --igx-stage:color-mix(in srgb,var(--igx-bg) 96%,var(--igx-fg));--igx-paper:color-mix(in srgb,var(--igx-bg) 95%,var(--igx-fg));
 --igx-ui:var(--dsw-font-family,system-ui,"Microsoft YaHei",sans-serif);
 --igx-r:13px;--igx-s:9px;--igx-motion:160ms cubic-bezier(.22,.75,.2,1);
 --igx-shadow:0 2px 4px #0d132209,0 12px 32px -7px #0d132224;
 --igx-raise:0 1px 2px #171c2907,0 5px 18px -8px #171c291a
}
body[data-ds-dark-theme]{
 --igx-danger:#ff949f;--igx-stage:color-mix(in srgb,var(--igx-bg) 81%,black);--igx-paper:color-mix(in srgb,var(--igx-bg) 94%,var(--igx-fg));
 --igx-shadow:0 2px 5px #0002,0 16px 40px -8px #0008;--igx-raise:0 3px 14px #0002
}
/* Share the host typeface across mounted views and dialogs rendered into portals. */
body :is(.dsh-ig-gallery-page,.dsh-ig-card,.dsh-ig-container,.dsh-ig-custom-card,.dsh-ig-fav-dialog,.dsh-ig-regenerate-dialog,.dsh-ig-status-popover,.ig-plan-card,.ig-viewer,.ig-studio-notice,.ig-create-dialog){font-family:var(--igx-ui)}
.dsh-ig-gallery-page .sa-shelf .dsh-ig-studio-toolbar-left select{color:var(--igx-fg)}
.dsh-ig-gallery-page .sa-tile .dsh-ig-gallery-card-media{border-radius:var(--igx-r)}
body .dsh-ig-gallery-page[data-room=canvas]{--ig-stage:var(--igx-stage);--ig-ink:var(--igx-fg);--ig-muted:var(--igx-dim);--ig-shadow:var(--igx-raise);--ig-surface:var(--igx-panel);--ig-glass:var(--igx-panel);--ig-rule:var(--igx-line);--ig-focus:var(--igx-blue)}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{gap:3px;padding:5px;border-radius:calc(var(--igx-r) + 2px)}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button{width:47px;height:38px;gap:3px;border-radius:var(--igx-s);color:var(--igx-fg);transition:background var(--igx-motion),color var(--igx-motion)}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button.is-active{background:var(--igx-ink);color:var(--igx-invert)}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button.dsh-ig-rf-add{background:var(--igx-hover);color:var(--igx-fg);border:1px solid var(--igx-line)}
body [data-room=canvas] .dsh-ig-rf-toolbar button.is-active .dsh-ig-rf-kbd{color:inherit;opacity:.92}
body [data-room=canvas] .dsh-ig-rf-toolbar button:disabled{opacity:.58}
body [data-room=canvas] .dsh-ig-rf-toolbar button:disabled .dsh-ig-rf-kbd{opacity:1}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button:is(:hover,:focus-visible):not(:disabled):not(.is-active){background:var(--igx-hover);color:var(--igx-fg)}
body [data-room=canvas] :is(.dsh-ig-rf-kbd,.ig-key){display:inline-flex;align-items:center;justify-content:center;min-width:12px;font:500 10.5px/1.15 var(--igx-ui);letter-spacing:-.02em;background:none;color:inherit;opacity:.75;white-space:nowrap;border:none;padding:0}
body [data-room=canvas] .dsh-ig-rf-toolbar button:has(kbd){display:flex;justify-content:space-evenly;padding:0 4px}
body [data-room=canvas] .dsh-ig-rf-toolbar button:has(svg.lucide-undo-2),body [data-room=canvas] .dsh-ig-rf-toolbar button:has(svg.lucide-redo-2){flex-direction:column;gap:0;padding:2px}
body [data-room=canvas] .sa-camera button:has(kbd){width:48px;gap:4px}
body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-quick-add{animation:none;background:var(--igx-panel);padding:7px;border:1px solid var(--igx-line);box-shadow:var(--igx-shadow);border-radius:calc(var(--igx-r) + 2px);width:274px;gap:2px;box-sizing:border-box;backdrop-filter:none}
.dsh-ig-rf-quick-add .dsh-ig-rf-quick-add-title{padding:6px 10px 5px;font:600 12px/1.35 var(--igx-ui);color:var(--igx-dim);letter-spacing:.025em}
.dsh-ig-rf-quick-add .ig-menu-rule{height:1px;flex:none;background:var(--igx-line);margin:5px 9px}
.dsh-ig-rf-quick-add button[data-action]{border-radius:var(--igx-s);gap:11px;padding:8px 10px;transition:background var(--igx-motion);color:var(--igx-fg)}
.dsh-ig-rf-quick-add button[data-action] .dsh-ig-rf-quick-add-icon{border-radius:var(--igx-s);width:32px;height:32px;background:var(--igx-hover);color:var(--igx-fg)}
.dsh-ig-rf-quick-add button[data-action] .dsh-ig-rf-quick-add-icon svg{height:17px;width:17px}
.dsh-ig-rf-quick-add button[data-action] strong{font-size:13px;font-weight:550;line-height:1.5}
.dsh-ig-rf-quick-add button[data-action] small{color:var(--igx-dim);font-size:11.5px;line-height:1.45}
.dsh-ig-rf-quick-add button[data-action]:is(:hover,:focus-visible):not(:disabled){background:var(--igx-hover);color:var(--igx-fg)}
.dsh-ig-rf-quick-add button[data-action]:is(:hover,:focus-visible) .dsh-ig-rf-quick-add-icon{background:var(--igx-panel);color:var(--igx-fg)}
.dsh-ig-rf-quick-add button:is([data-action=note],[data-action=text]) .dsh-ig-rf-quick-add-icon{height:21px;background:transparent}
.dsh-ig-rf-quick-add button[data-action] kbd{margin-left:auto;background:var(--igx-hover);color:var(--igx-dim);font:12px/19px var(--igx-ui);border:1px solid var(--igx-line);border-radius:5px;min-width:21px;padding:0;text-align:center}
@container ig-canvas (max-width:779px) or (max-height:609px){
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{max-width:calc(100% - 218px);left:10px}
}
@container ig-canvas (max-width:710px){
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{max-width:calc(100% - 148px);gap:1px;padding:4px}
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar button{width:clamp(26px,calc((100cqw - 175px)/9),36px);height:32px;padding:0}
 body [data-room=canvas] .dsh-ig-rf-canvas :is(.dsh-ig-rf-toolbar,.sa-camera) kbd,
 body [data-room=canvas] .sa-camera .sa-zoom{display:none}
 body [data-room=canvas] .sa-camera button:has(kbd){width:32px}
 body [data-room=canvas] .sa-camera{right:10px;gap:0}
}
@container ig-canvas (max-width:408px){
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-toolbar{flex-wrap:wrap;justify-content:center}
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{bottom:94px}
 body [data-room=canvas] .dsh-ig-rf-toolbar-sep{display:none}
}
@container ig-canvas (min-height:610px) and (min-width:780px) and (max-width:1200px){
 body [data-room=canvas] .dsh-ig-rf-canvas .dsh-ig-rf-capsule{bottom:70px}
}

/* Shared controls and surfaces, including plugin portals outside GalleryView. */
body .dsh-ig-gallery-page .ig-vs footer button,body .dsh-ig-gallery-page .ig-vs footer button:hover{background:var(--igx-ink);color:var(--igx-invert);border-radius:var(--igx-s)}

body .dsh-ig-gallery-page :is(.ig-assistant-bar,.ig-assistant){--ig-assistant-blue:var(--igx-fg);background:var(--igx-bg);border-color:var(--igx-line)}
body .dsh-ig-gallery-page .ig-assistant-toggle{border-radius:var(--igx-s);color:var(--igx-fg)}
body .dsh-ig-gallery-page .ig-assistant-toggle[aria-expanded=true]{background:var(--igx-hover)}
body .dsh-ig-gallery-page .sa-shelf h2,.dsh-ig-gallery-page .sa-intro h3{line-height:1.3}
body .dsh-ig-gallery-page .sa-shelf .dsh-ig-studio-search-input{background:var(--igx-panel)}
body .dsh-ig-gallery-page .sa-shelf .dsh-ig-studio-search-input:focus{border-color:var(--igx-blue);box-shadow:0 0 0 3px var(--igx-tint)}
:is(.dsh-ig-gallery-page,.dsh-ig-card,.dsh-ig-container,.dsh-ig-custom-card,.dsh-ig-regenerate-dialog,.ig-plan-card,.dsh-ig-fav-dialog,.dsh-ig-status-popover) :is(button,a,select,input,textarea):focus-visible{
 outline:2px solid var(--igx-blue);outline-offset:2px
}
:is(.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-workbench,.ig-plan-card,.dsh-ig-container,.dsh-ig-regenerate-dialog,.dsh-ig-gallery-page) :is(button,select,input,textarea){accent-color:var(--igx-ink);font-family:var(--igx-ui)}
body :is(.dsh-ig-gallery-page,.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-workbench,.ig-plan-card,.dsh-ig-fav-dialog,.dsh-ig-regenerate-dialog,.ig-create-dialog) select option{background-color:var(--igx-panel);color:var(--igx-fg)}
body :is(.dsh-ig-workbench,.ig-vs,.ig-plan-card,.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-fav-dialog,.dsh-ig-gallery-page){
 --ig-blue:var(--igx-fg);--ig-blue-line:color-mix(in srgb,var(--igx-fg) 34%,transparent);--ig-blue-soft:var(--igx-hover);--ig-fg-3:var(--igx-dim);--ig-line:var(--igx-line);--ig-soft:var(--igx-hover);--ig-fg:var(--igx-fg);--ig-fg-2:var(--igx-dim);--ig-muted:var(--igx-dim);
 --ig-bg:var(--igx-stage);--ig-bg-panel:var(--igx-panel);--ig-bg-thumb:var(--igx-stage);color:var(--igx-fg)
}
body .ig-vs [role=note]{color:var(--igx-dim)}
body .dsh-ig-workbench .dsh-ig-inline-note,body .dsh-ig-workbench .dsh-ig-inline-note-action{color:var(--igx-fg);background:var(--igx-hover);border-color:var(--igx-line)}
body .dsh-ig-workbench .dsh-ig-inline-note-action:hover{border-color:var(--igx-fg);background:var(--igx-bg)}
body .dsh-ig-gallery-page[data-room] .dsh-ig-workbench:not(.is-infinite){background:var(--igx-bg)}
body .dsh-ig-gallery-page[data-room] :is(.dsh-ig-workbench:not(.is-infinite) .dsh-ig-workbench-grid,.ig-vs-grid){
 background:var(--igx-stage);border:1px solid var(--igx-line);border-radius:var(--igx-r);box-shadow:var(--igx-raise)
}
body .dsh-ig-workbench :is(.dsh-ig-panel-title,.dsh-ig-canvas-toolbar,.ig-vs-grid header,.dsh-ig-recent-panel,.dsh-ig-generate-panel,.ig-vs-history,.ig-vs-settings){
 border-color:var(--igx-line);color:var(--igx-fg);background:var(--igx-panel)
}
body .dsh-ig-workbench.is-infinite .dsh-ig-canvas-toolbar{background:transparent}
.dsh-ig-gallery-page[data-room] .dsh-ig-workbench :is(.dsh-ig-panel-title,.ig-vs-grid header){font-size:14px;font-weight:600;letter-spacing:.01em}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-generate-panel>.dsh-ig-panel-title>span:first-child,.ig-vs-grid form>header>b),
body .dsh-ig-card .dsh-ig-head .dsh-ig-title {
 font:600 19px/1.35 var(--igx-ui);letter-spacing:.025em;display:inline-flex;align-items:center;gap:9px
}
.dsh-ig-generate-panel>.dsh-ig-panel-title>span:first-child:before,.dsh-ig-card .dsh-ig-head .dsh-ig-title:before {
 content:"";width:.72em;height:.72em;background:currentColor;clip-path:polygon(50% 0,63% 37%,100% 50%,63% 63%,50% 100%,37% 63%,0 50%,37% 37%)
}
body .dsh-ig-workbench :is(.dsh-ig-mode-switch,.ig-modes),body .dsh-ig-card .dsh-ig-tabs {
 padding:4px;gap:4px;background:var(--igx-hover);border-radius:12px;border:none
}
body .dsh-ig-workbench :is(.dsh-ig-mode-switch,.ig-modes) button,body .dsh-ig-card .dsh-ig-tab {
 border:0;background:transparent;border-radius:9px;color:var(--igx-dim);font-size:13px;box-shadow:none;min-height:33px
}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-mode-switch,.ig-modes) button:is(.is-active,[aria-pressed=true]),
body .dsh-ig-card .dsh-ig-tabs .dsh-ig-tab-active {
 background:var(--igx-ink);color:var(--igx-invert);box-shadow:var(--igx-raise);font-weight:600
}
body .dsh-ig-gallery-page .dsh-ig-workbench .dsh-ig-generation-kind button.is-active,
body .dsh-ig-gallery-page .ig-vs fieldset button[aria-pressed=true] {
 color:var(--igx-fg);background:var(--igx-hover);border-color:var(--igx-ink);font-weight:600
}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-generate-button,.ig-vs-grid form>footer button) {
 font-size:14px;letter-spacing:.015em;border-radius:12px
}
body .dsh-ig-workbench .dsh-ig-generate-button:not(.is-cancel):disabled,body .dsh-ig-gallery-page .ig-vs footer button:disabled {
 color:var(--igx-dim);background:var(--igx-hover);opacity:1;box-shadow:none
}
body .dsh-ig-workbench .dsh-ig-generate-button:not(.is-cancel):hover:not(:disabled),body .dsh-ig-gallery-page .ig-vs footer button:hover:not(:disabled) {
 transform:translateY(-1px);box-shadow:var(--igx-shadow)
}
body .dsh-ig-workbench .dsh-ig-generator-form,body .dsh-ig-workbench .ig-vs-settings {scrollbar-width:thin;scrollbar-color:var(--igx-line) transparent}
body .dsh-ig-workbench .dsh-ig-panel-title,body .dsh-ig-workbench .ig-vs-grid header {min-height:47px}
body .dsh-ig-card .dsh-ig-provider-head {min-height:40px;border-radius:var(--igx-s)}
body .dsh-ig-card .dsh-ig-channel-filter {padding:4px}
body .dsh-ig-card .dsh-ig-tab {padding:5px 14px}
body .dsh-ig-container .dsh-ig-toolbar {background:var(--igx-ink);color:var(--igx-invert);border:1px solid var(--igx-line);border-radius:12px;box-shadow:var(--igx-shadow)}
body .dsh-ig-container .dsh-ig-toolbar .dsh-ig-tool-btn {color:inherit}
body .dsh-ig-container .dsh-ig-toolbar .dsh-ig-tool-btn:hover {background:color-mix(in srgb,currentColor 14%,transparent)}
@media(prefers-reduced-motion:no-preference) {
 .dsh-ig-workbench :is(.dsh-ig-mode-switch,.ig-modes) button:is(.is-active,[aria-pressed=true]),.dsh-ig-card .dsh-ig-tab-active {animation:igx-select .22s cubic-bezier(.19,.78,.25,1)}
 .dsh-ig-workbench :is(.dsh-ig-recent-item,.ig-vs-list button):nth-child(-n+8) {animation:igx-open .23s ease-out}
 .dsh-ig-container .dsh-ig-toolbar {transition:opacity var(--igx-motion),translate var(--igx-motion)}
}
@keyframes igx-select {from {transform:scale(.96);opacity:.7}}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-canvas,.dsh-ig-canvas-empty,.ig-vs-stage){background-color:var(--igx-stage)}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-canvas-empty,.ig-vs-none){color:var(--igx-dim)}
body :is(.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-container,.dsh-ig-fav-dialog,.dsh-ig-workbench,.ig-plan-card,.dsh-ig-regenerate-dialog) :is(button,select,textarea,input:not([type=checkbox],[type=radio],[type=range],[type=color])){
 transition:color var(--igx-motion),background-color var(--igx-motion),border-color var(--igx-motion),box-shadow var(--igx-motion)
}
body :is(.dsh-ig-workbench:not(.is-infinite),.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-fav-dialog,.dsh-ig-regenerate-dialog,.ig-plan-card) :is(select,textarea,.dsh-ig-input,.dsh-ig-textarea,.dsh-ig-btn-secondary,.dsh-ig-inline-disclosure,.dsh-ig-default-select,.dsh-ig-model-settings){
 background-color:var(--igx-bg);border-color:var(--igx-line);border-radius:var(--igx-s);color:var(--igx-fg)
}
body :is(.dsh-ig-card,.dsh-ig-custom-card,.dsh-ig-workbench,.dsh-ig-fav-dialog,.dsh-ig-regenerate-dialog) :is(select,input,textarea):focus{border-color:var(--igx-blue);box-shadow:0 0 0 3px color-mix(in srgb,var(--igx-blue) 13%,transparent)}
body .dsh-ig-workbench .dsh-ig-recent-item{border-radius:var(--igx-s)}
body :is(.dsh-ig-workbench,.dsh-ig-card,.dsh-ig-custom-card,.ig-plan-card,.dsh-ig-regenerate-dialog) :is(.dsh-ig-generate-button:not(.is-cancel),.dsh-ig-save,.ig-primary,.dsh-ig-regenerate-confirm,.dsh-ig-channel-add,.dsh-ig-save-gallery-btn){border-radius:var(--igx-s);background:var(--igx-ink);border-color:transparent;color:var(--igx-invert);font-weight:600;box-shadow:none}
body .dsh-ig-workbench :is(.dsh-ig-generate-button,.ig-primary):disabled{background:var(--igx-hover);color:var(--igx-dim);opacity:.65}
body .dsh-ig-gallery-page .dsh-ig-workbench :is(.dsh-ig-rail-tab.is-active,.dsh-ig-status-item-btn.is-active,.dsh-ig-status-item-btn:hover,.dsh-ig-canvas-quick:hover,.ig-vs-reference-add:hover),body .dsh-ig-card :is(.dsh-ig-filter-active,.dsh-ig-provider-head:hover){color:var(--igx-fg);background:var(--igx-hover);border-radius:var(--igx-s)}
body .dsh-ig-gallery-page .dsh-ig-workbench .dsh-ig-count-badge{color:var(--igx-dim);background:var(--igx-hover);font-variant-numeric:tabular-nums}
body :is(.dsh-ig-regenerate-dialog,.dsh-ig-workbench-modal-box,.dsh-ig-fav-dialog,.dsh-ig-status-popover,.ig-film-dialog,.dsh-ig-rf-picker,.dsh-ig-rf-style-popover,.dsh-ig-rf-node-actions,.dsh-ig-rf-batch-confirm,.dsh-ig-batch-bar,.dsh-ig-rf-multi-pill){
 background-color:var(--igx-panel);color:var(--igx-fg);border:1px solid var(--igx-line);border-radius:var(--igx-r);box-shadow:var(--igx-shadow)
}
body .dsh-ig-gallery-page :is(.dsh-ig-rf-node-actions,.dsh-ig-rf-stylebar,.dsh-ig-rf-capsule,.dsh-ig-rf-style-popover,.sa-camera,.dsh-ig-canvas-toolbar-left,.dsh-ig-canvas-toolbar-right){border-radius:var(--igx-r)}
body .dsh-ig-rf-canvas :is(.dsh-ig-rf-node-actions button,.dsh-ig-rf-capsule select,.dsh-ig-rf-node-actions a,.dsh-ig-rf-picker-tabs button){border-radius:var(--igx-s)}
body .dsh-ig-rf-canvas :is(.dsh-ig-rf-node-meta,.dsh-ig-rf-node-title){color:var(--igx-fg)}
body .dsh-ig-rf-canvas .dsh-ig-rf-node-spec{color:var(--igx-dim)}
body .dsh-ig-gallery-page .dsh-ig-rf-canvas .dsh-ig-rf-capsule{background:var(--igx-panel);border-color:var(--igx-line);box-shadow:var(--igx-shadow)}
body .dsh-ig-gallery-page .dsh-ig-rf-canvas .dsh-ig-rf-capsule:focus-within{border-color:var(--igx-blue);box-shadow:0 0 0 3px var(--igx-tint),var(--igx-shadow)}
body .dsh-ig-gallery-page .dsh-ig-rf-canvas .dsh-ig-rf-capsule :is(.dsh-ig-rf-capsule-textarea,.dsh-ig-rf-capsule-title-input):focus-visible{outline:none}
body .dsh-ig-card,body .dsh-ig-custom-card,body .ig-plan-card{background:var(--igx-bg);color:var(--igx-fg);border-color:var(--igx-line);border-radius:var(--igx-r)}
body .dsh-ig-card :is(.dsh-ig-section,.dsh-ig-provider-row,.dsh-ig-provider-group,.dsh-ig-settings-summary,.dsh-ig-compat-channel-row,.dsh-ig-workflow-row,.dsh-ig-provider-body),body .dsh-ig-custom-card :is(.dsh-ig-custom-card-preview,.dsh-ig-custom-card-details){
 background:var(--igx-panel);border-color:var(--igx-line);border-radius:var(--igx-r)
}
body .dsh-ig-card :is(.dsh-ig-hint,.dsh-ig-desc,.dsh-ig-default-hint,.dsh-ig-provider-meta),body .dsh-ig-container .dsh-ig-savedto{color:var(--igx-dim)}
body .dsh-ig-card :is(.dsh-ig-title,.dsh-ig-provider-name,.dsh-ig-label,.dsh-ig-section-title){color:var(--igx-fg)}
body .dsh-ig-card :is(.dsh-ig-summary-controls,.dsh-ig-tabs,.dsh-ig-channel-filter){border-radius:var(--igx-s);border-color:var(--igx-line)}
body .dsh-ig-container :is(.dsh-ig-result,.dsh-ig-image,.dsh-ig-video,.dsh-ig-image-strip,.dsh-ig-video-draft){border-radius:var(--igx-r);border-color:var(--igx-line)}
body .dsh-ig-container :is(.dsh-ig-result-title,.dsh-ig-video-draft,.dsh-ig-version-nav){color:var(--igx-fg)}
body .dsh-ig-container :is(.dsh-ig-version-nav,.dsh-ig-regenerate-actions){background-color:var(--igx-panel);border-radius:var(--igx-s)}
body .dsh-ig-lightbox-backdrop :is(.dsh-ig-lightbox-btn,.dsh-ig-lightbox-close-btn,.dsh-ig-lightbox-nav-btn){border-radius:var(--igx-s);transition:background var(--igx-motion)}
@keyframes igx-open{from{opacity:0;translate:0 6px}
to{opacity:1;translate:0 0}}
@keyframes igx-fade{from{opacity:0}
to{opacity:1}}
@media(prefers-reduced-motion:no-preference){
 :is(.dsh-ig-regenerate-dialog,.dsh-ig-workbench-modal-box,.dsh-ig-fav-dialog,.dsh-ig-status-popover,.ig-film-dialog,.dsh-ig-card .dsh-ig-provider-body,.dsh-ig-rf-picker,.dsh-ig-batch-bar,.dsh-ig-workbench:not(.is-infinite) .dsh-ig-generator-form,.ig-vs-settings,.dsh-ig-settings-summary,.ig-plan-card,.dsh-ig-custom-card){animation:igx-open .18s cubic-bezier(.22,.75,.2,1)}
:is(.dsh-ig-lightbox-backdrop,.dsh-ig-container .dsh-ig-result,.dsh-ig-workbench:not(.is-infinite) .dsh-ig-workbench-grid,.ig-vs-grid,.dsh-ig-card .dsh-ig-section,.dsh-ig-rf-node-actions){animation:igx-fade .16s ease-out}
}
@media(prefers-reduced-motion:reduce){
 :is(.dsh-ig-gallery-page,.dsh-ig-card,.dsh-ig-regenerate-dialog,.dsh-ig-container,.dsh-ig-custom-card,.ig-plan-card) :is(button,input,textarea,select,a,.sa-tile,.dsh-ig-gallery-card-img,.ig-idea-print){transition:none!important;animation:none!important}
}
body .ig-home-page .ig-home-editor{border-color:var(--igx-line);background:var(--igx-panel);box-shadow:var(--igx-shadow);border-radius:calc(var(--igx-r) + 5px)}
body .ig-home-page .ig-home-editor .ig-home-primary{border-radius:var(--igx-s)}
body .ig-home-page :is(.ig-home-overlay .dsh-ig-inspiration-inspector,.ig-home-pop>section){background-color:var(--igx-panel);color:var(--igx-fg);border-radius:var(--igx-r);box-shadow:var(--igx-shadow)}
body .ig-home-page :is(.dsh-ig-inspiration-visual,.ig-idea-paths button){border-radius:var(--igx-s)}
body .ig-home-page .ig-idea-wing .ig-idea-print{border-color:var(--igx-float)}
body .dsh-ig-gallery-page[data-room] :is(.sa-shelf h2,.sa-intro h3){font-family:var(--igx-ui);font-size:clamp(24px,2.1cqw,34px);font-weight:650}
@container sa-page (max-width:620px){
 .dsh-ig-gallery-page .sa-shelf .sa-row{margin-top:10px;gap:7px}
.dsh-ig-gallery-page .sa-shelf .sa-top{gap:7px}
.dsh-ig-gallery-page .sa-shelf .sa-tools{width:100%}
.dsh-ig-gallery-page .sa-shelf .sa-tools button{padding-inline:7px}
.dsh-ig-gallery-page .sa-ribbon button:nth-child(n+4){display:none}
.dsh-ig-gallery-page .sa-ribbon button{width:25cqw}
}
`
