export const STUDIO_STYLE = `
.dsh-ig-recent-select{display:block;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:transparent;cursor:pointer}
.dsh-ig-recent-send{position:absolute;right:3px;bottom:3px;display:flex;align-items:center;justify-content:center;width:25px;height:25px;padding:0;border:1px solid var(--ig-line);border-radius:5px;background:var(--ig-bg-panel);cursor:pointer}
.dsh-ig-recent-send:disabled{opacity:.45;cursor:not-allowed}
.dsh-ig-gallery-page-body.is-workbench{flex:1 1 0;height:100%;min-height:0;padding:0;overflow:hidden;display:flex;flex-direction:column}
.dsh-ig-workbench{--ig-blue:var(--dsw-alias-brand-primary-new-colorprimary-new-color,#2f64f5);--ig-blue-line:color-mix(in srgb,var(--ig-blue) 45%,transparent);--ig-line:var(--dsw-alias-border-l2,color-mix(in srgb,currentColor 11%,transparent));--ig-soft:color-mix(in srgb,currentColor 4%,transparent);--ig-fg:var(--dsw-alias-label-primary,var(--foreground,#182033));--ig-fg-2:var(--dsw-alias-label-secondary,#5a6478);--ig-fg-3:var(--dsw-alias-label-tertiary,#717b90);--ig-fg-cap:var(--dsw-alias-label-caption,#929bad);--ig-bg:var(--dsw-alias-bg-layer-1,var(--background,#fff));--ig-bg-panel:var(--dsw-alias-bg-layer-2,color-mix(in srgb,var(--background,#fff) 96%,#f5f7fb));--ig-bg-thumb:var(--dsw-alias-bg-skeleton,#eef1f7);--ig-danger:#b63737;--ig-warn:#8b671c;--ig-header-h:48px;position:relative;display:flex;flex-direction:column;min-height:0;height:100%;overflow:hidden;padding:10px 12px 12px;color:var(--ig-fg);box-sizing:border-box;background:radial-gradient(circle at 60% -20%,rgba(63,104,246,.07),transparent 30%)}
body[data-ds-dark-theme] .dsh-ig-workbench{--ig-danger:#f08c8c;--ig-warn:#e5b76a}
.dsh-ig-workbench *{box-sizing:border-box}.dsh-ig-workbench button,.dsh-ig-workbench select,.dsh-ig-workbench textarea{font:inherit;color:inherit}
.dsh-ig-workbench-grid{display:grid;grid-template-columns:minmax(190px,238px) minmax(0,1fr) minmax(286px,340px);grid-template-rows:minmax(0,1fr);min-height:0;height:0;flex:1 1 0;border:1px solid var(--ig-line);border-radius:12px;overflow:hidden;background:var(--ig-bg);box-shadow:0 12px 32px rgba(30,42,76,.05);transition:grid-template-columns .2s ease}
.dsh-ig-workbench-grid.is-sidebar-collapsed{grid-template-columns:minmax(0,1fr) minmax(286px,340px)}
.dsh-ig-workbench-grid.is-generate-collapsed{grid-template-columns:minmax(190px,238px) minmax(0,1fr)}
.dsh-ig-workbench-grid.is-sidebar-collapsed.is-generate-collapsed{grid-template-columns:minmax(0,1fr)}
.dsh-ig-workbench-grid.is-rail-slim{grid-template-columns:84px minmax(0,1fr) minmax(286px,340px)}
.dsh-ig-workbench-grid.is-rail-slim.is-generate-collapsed{grid-template-columns:84px minmax(0,1fr)}
.dsh-ig-workbench-grid.is-rail-slim .dsh-ig-recent-panel .dsh-ig-rail-tabs{display:none}
.dsh-ig-workbench-grid.is-rail-slim .dsh-ig-recent-panel .dsh-ig-panel-title{padding:0 4px;justify-content:center}
.dsh-ig-workbench-grid.is-rail-slim .dsh-ig-load-more{display:none}
.dsh-ig-workbench-grid.is-rail-slim .dsh-ig-recent-scroll{padding:6px}
.dsh-ig-recent-panel,.dsh-ig-generate-panel{min-width:0;min-height:0;overflow:hidden;background:var(--ig-bg-panel)}.dsh-ig-recent-panel{display:flex;flex-direction:column;border-right:1px solid var(--ig-line)}
.dsh-ig-panel-title{height:var(--ig-header-h);flex:0 0 var(--ig-header-h);padding:0 12px 0 14px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--ig-line);font-size:13px;font-weight:650}
.dsh-ig-count-badge{font-size:11px;min-width:22px;text-align:center;padding:2px 6px;border-radius:999px;background:var(--ig-soft);color:var(--ig-fg-3);font-weight:500}
.dsh-ig-collapse-btn{width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--ig-fg-3);cursor:pointer;transition:all .15s}
.dsh-ig-collapse-btn:hover{border-color:var(--ig-line);background:var(--ig-soft);color:var(--ig-fg)}
.dsh-ig-recent-scroll{flex:1 1 0;height:0;padding:8px;overflow-x:hidden;overflow-y:auto;min-height:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px;align-content:start}.dsh-ig-recent-empty{min-height:180px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:10px;color:var(--ig-fg-cap);text-align:center;font-size:12px;grid-column:1/-1}
.dsh-ig-fav-folder-add{margin-left:auto;padding:0 5px;border:0;background:transparent;color:var(--ig-fg-3);font-size:12px;line-height:16px;cursor:pointer;border-radius:4px}.dsh-ig-fav-folder-add:hover{color:var(--ig-blue);background:var(--ig-bg-thumb)}
.dsh-ig-fav-folders{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}
.dsh-ig-fav-folder-chip{display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border:1px solid var(--ig-line);border-radius:999px;background:transparent;color:var(--ig-fg-3);font-size:10.5px}
.dsh-ig-fav-folder-chip.is-active{border-color:var(--ig-blue-line);color:var(--ig-blue);background:color-mix(in srgb,var(--ig-blue) 10%,transparent)}
.dsh-ig-fav-folder-chip>button:first-child{border:0;background:transparent;color:inherit;font-size:inherit;padding:0;cursor:pointer}
.dsh-ig-fav-folder-del{border:0;background:transparent;color:var(--ig-fg-3);cursor:pointer;display:inline-flex;padding:0}.dsh-ig-fav-folder-del:hover{color:var(--ig-danger)}
.dsh-ig-fav-folder-draft{display:flex;gap:4px;margin:2px 0 6px}
.dsh-ig-fav-folder-draft input{flex:1;min-width:0;padding:3px 6px;border:1px solid var(--ig-line);border-radius:5px;background:var(--ig-bg);color:var(--ig-fg);font-size:11px}
.dsh-ig-fav-folder-draft button{padding:3px 8px;border:1px solid var(--ig-line);border-radius:5px;background:transparent;color:var(--ig-fg-2);font-size:11px;cursor:pointer}
.dsh-ig-fav-folder-draft button:first-of-type{border-color:var(--ig-blue-line);color:var(--ig-blue)}
.dsh-ig-fav-dialog-wrap{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(15,20,34,.45)}
.dsh-ig-fav-dialog{width:min(420px,92vw);max-height:70vh;overflow:auto;padding:14px;border-radius:10px;background:var(--ig-bg-panel);border:1px solid var(--ig-line);box-shadow:0 12px 32px rgba(10,14,26,.25);display:flex;flex-direction:column;gap:10px}
.dsh-ig-fav-dialog-title{font-size:12.5px;font-weight:600;color:var(--ig-fg)}
.dsh-ig-fav-dialog-textarea{width:100%;resize:vertical;padding:8px;border:1px solid var(--ig-line);border-radius:6px;background:var(--ig-bg);color:var(--ig-fg);font-size:12px;line-height:1.5}
.dsh-ig-fav-dialog-folder-label{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--ig-fg-2)}
.dsh-ig-fav-dialog-folder-label select{flex:1;padding:4px 6px;border:1px solid var(--ig-line);border-radius:5px;background:var(--ig-bg);color:var(--ig-fg);font-size:11.5px}
.dsh-ig-fav-dialog-actions{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap}
.dsh-ig-fav-dialog-actions button{padding:5px 12px;border:1px solid var(--ig-line);border-radius:6px;background:transparent;color:var(--ig-fg-2);font-size:12px;cursor:pointer}
.dsh-ig-fav-dialog-actions button.is-primary{border-color:var(--ig-blue);background:var(--ig-blue);color:#fff}
.dsh-ig-fav-dialog-folders{display:flex;flex-direction:column;gap:4px}
.dsh-ig-fav-dialog-folders button{text-align:left;padding:6px 10px;border:1px solid var(--ig-line);border-radius:6px;background:transparent;color:var(--ig-fg-2);font-size:12px;cursor:pointer}
.dsh-ig-fav-dialog-folders button:hover,.dsh-ig-fav-dialog-folders button.is-current{border-color:var(--ig-blue-line);color:var(--ig-blue);background:color-mix(in srgb,var(--ig-blue) 8%,transparent)}
.dsh-ig-fav-del{position:absolute;top:-5px;right:-5px;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--ig-line);border-radius:50%;background:var(--ig-bg);color:var(--ig-fg-3);cursor:pointer;z-index:2;opacity:0;pointer-events:none;transition:opacity .12s,color .15s,border-color .15s}.dsh-ig-fav-del:hover{color:#d5495c;border-color:#e6a3ad}.dsh-ig-fav-prompt:hover .dsh-ig-fav-del,.dsh-ig-fav-del:focus-visible{opacity:1;pointer-events:auto}.dsh-ig-fav-del:focus-visible{outline:2px solid var(--ig-blue);outline-offset:1px}
.dsh-ig-fav-prompt{position:relative;display:flex;align-items:flex-start;gap:2px}
.dsh-ig-fav-prompt-text{flex:1;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-align:left;padding:5px 8px;border:1px solid var(--ig-line);border-radius:6px;background:transparent;font-size:11px;line-height:1.45;color:var(--ig-fg);cursor:pointer;transition:all .15s}.dsh-ig-fav-prompt-text:hover{border-color:var(--ig-blue-line);background:var(--ig-soft)}
.dsh-ig-fav-save-btn{display:inline-flex;align-items:center;justify-content:center;padding:2px 4px;border:0;background:transparent;color:var(--ig-fg-cap);cursor:pointer;transition:color .15s}.dsh-ig-fav-save-btn:hover{color:#e8a33d}
.dsh-ig-rail-tabs{flex:none;display:flex;gap:4px;padding:4px 8px 6px;border-bottom:1px solid var(--ig-line)}
.dsh-ig-rail-tab{flex:1;height:26px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;border-radius:6px;background:transparent;font-size:12px;color:var(--ig-fg-3);cursor:pointer;transition:all .15s}.dsh-ig-rail-tab:hover{background:var(--ig-soft);color:var(--ig-fg)}.dsh-ig-rail-tab.is-active{border-color:var(--ig-blue-line);background:var(--ig-soft);color:var(--ig-blue);font-weight:600}
.dsh-ig-fav-scroll{flex:1 1 0;height:0;overflow-x:hidden;overflow-y:auto;min-height:0;padding:8px}
.dsh-ig-fav-section-label{padding:4px 2px 6px;font-size:11px;font-weight:600;color:var(--ig-fg-3)}
.dsh-ig-fav-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px}
.dsh-ig-fav-empty{min-height:64px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;color:var(--ig-fg-cap);text-align:center;font-size:11px;border:1px dashed var(--ig-line);border-radius:8px;margin-bottom:8px;padding:8px}
.dsh-ig-fav-prompts{display:flex;flex-direction:column;gap:4px}
.dsh-ig-recent-item{position:relative;width:100%;aspect-ratio:1;align-self:start;content-visibility:auto;contain-intrinsic-size:auto 140px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;cursor:pointer;transition:border-color .16s,box-shadow .16s}.dsh-ig-recent-item:hover{border-color:var(--ig-blue-line);box-shadow:0 1px 4px rgba(30,42,76,.14)}.dsh-ig-recent-item.is-active{border-color:var(--ig-blue);box-shadow:0 0 0 2px rgba(47,100,245,.18)}.dsh-ig-recent-thumb{width:100%;height:100%;border-radius:7px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:var(--ig-bg-thumb);color:var(--ig-fg-cap)}.dsh-ig-recent-thumb img{width:100%;height:100%;object-fit:cover}
.dsh-ig-load-more{grid-column:1/-1;width:100%;height:32px;margin:4px 0 2px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--ig-line);border-radius:7px;background:transparent;font-size:11px;color:var(--ig-fg-2);cursor:pointer;transition:background .15s,color .15s}.dsh-ig-load-more:hover{background:var(--ig-soft);color:var(--ig-blue);border-color:var(--ig-blue-line)}
.dsh-ig-mini-btn{height:22px;padding:0 7px;display:inline-flex;align-items:center;gap:3px;border:1px solid var(--ig-line);border-radius:5px;background:var(--ig-bg);font-size:10.5px;font-weight:500;color:var(--ig-fg);cursor:pointer;transition:all .15s}.dsh-ig-mini-btn:hover{border-color:var(--ig-blue-line);color:var(--ig-blue);background:rgba(47,100,245,.06)}
.dsh-ig-canvas-column{min-width:0;min-height:0;height:100%;overflow:hidden;display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-2,var(--ig-bg))}
.dsh-ig-canvas-toolbar{height:var(--ig-header-h);flex:0 0 var(--ig-header-h);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:0 14px;border-bottom:1px solid var(--ig-line)}
.dsh-ig-canvas-toolbar-left,.dsh-ig-canvas-toolbar-right{display:flex;align-items:center;gap:6px;min-width:0}
.dsh-ig-canvas-toolbar-left{justify-self:start}
.dsh-ig-canvas-toolbar-right{justify-self:end}
.dsh-ig-canvas-toolbar-center{display:flex;align-items:center;justify-self:center;gap:6px;min-width:0}
.dsh-ig-toolbar-divider{width:1px;height:16px;background:var(--ig-line);flex-shrink:0;margin:0 2px}
.dsh-ig-canvas-toolbar button{height:30px;min-width:30px;padding:0 9px;display:inline-flex;align-items:center;justify-content:center;gap:5px;border:1px solid var(--ig-line);border-radius:7px;background:var(--ig-bg);color:var(--ig-fg);font-size:11.5px;font-weight:500;cursor:pointer;transition:border-color .15s,background .15s,color .15s}
.dsh-ig-canvas-toolbar button:hover{border-color:var(--ig-blue-line);background:rgba(47,100,245,.05);color:var(--ig-blue)}
/* A label never wraps inside its button; a narrow column (#130) shows icons only and keeps the words in each title. */
.dsh-ig-canvas-toolbar button,.dsh-ig-status-badge{white-space:nowrap;flex-shrink:0}
.dsh-ig-canvas-toolbar.is-compact{padding:0 8px;gap:6px}
.dsh-ig-canvas-toolbar.is-compact button>span,.dsh-ig-canvas-toolbar.is-compact .dsh-ig-status-text,.dsh-ig-canvas-toolbar.is-compact .dsh-ig-toolbar-divider{display:none}
.dsh-ig-canvas-toolbar button.is-active{border-color:var(--ig-blue-line);background:rgba(47,100,245,.08);color:var(--ig-blue);font-weight:550}
.dsh-ig-canvas-toolbar-center button.is-active{border-color:var(--ig-blue);background:rgba(47,100,245,.09);color:var(--ig-blue);font-weight:600;box-shadow:inset 0 0 0 1px rgba(47,100,245,.28)}
.dsh-ig-zoom-display{font-size:11px;min-width:38px;text-align:center;color:var(--ig-fg-2);user-select:none;font-variant-numeric:tabular-nums}
.dsh-ig-canvas-hint{flex:0 0 auto;display:flex;align-items:flex-start;gap:8px;padding:7px 12px;border-bottom:1px solid rgba(47,100,245,.14);background:rgba(47,100,245,.055);color:var(--ig-fg-2);font-size:11.5px;line-height:17px}.dsh-ig-canvas-hint>svg:first-child{flex-shrink:0;color:var(--ig-blue);margin-top:1px}.dsh-ig-canvas-hint>span{flex:1 1 0;min-width:0}.dsh-ig-canvas-hint>button{flex-shrink:0;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:5px;background:transparent;color:var(--ig-fg-cap);cursor:pointer;transition:background .15s,color .15s}.dsh-ig-canvas-hint>button:hover{background:rgba(47,100,245,.1);color:var(--ig-blue)}
.dsh-ig-status-badge-wrap{position:relative;display:inline-flex;align-items:center}
.dsh-ig-status-badge{height:30px;display:inline-flex;align-items:center;gap:7px;padding:0 10px;border:1px solid var(--ig-line);border-radius:7px;background:var(--ig-bg);cursor:pointer;user-select:none;transition:border-color .15s,background .15s,box-shadow .15s}
.dsh-ig-status-badge:hover{border-color:var(--ig-blue-line);background:rgba(47,100,245,.04)}
.dsh-ig-status-dot{width:7px;height:7px;min-width:7px;max-width:7px;border-radius:50%;flex-shrink:0;box-sizing:border-box}
.dsh-ig-status-dot.is-ready{background:#10b981;box-shadow:0 0 0 2px rgba(16,185,129,.2)}
.dsh-ig-status-dot.is-muted{background:#ef4444;box-shadow:0 0 0 2px rgba(239,68,68,.2)}
.dsh-ig-status-text{font-size:11.5px;font-weight:500;color:var(--ig-fg);line-height:1}
.dsh-ig-status-arrow{color:var(--ig-fg-cap);transition:transform .15s,color .15s}
.dsh-ig-status-badge-wrap:hover .dsh-ig-status-arrow{transform:rotate(180deg);color:var(--ig-blue)}
.dsh-ig-status-popover{position:absolute;left:0;top:calc(100% + 6px);width:260px;background:var(--ig-bg);border:1px solid var(--ig-line);border-radius:9px;box-shadow:0 12px 36px rgba(20,28,45,.14);padding:10px 12px;z-index:40;opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .15s cubic-bezier(.16,1,.3,1),transform .15s cubic-bezier(.16,1,.3,1)}
.dsh-ig-status-badge-wrap:hover .dsh-ig-status-popover{opacity:1;pointer-events:auto;transform:translateY(0)}
.dsh-ig-status-popover-title{display:flex;align-items:center;justify-content:space-between;font-size:10px;font-weight:650;color:var(--ig-fg-cap);margin-bottom:8px;letter-spacing:.02em;text-transform:uppercase}
.dsh-ig-status-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px}
.dsh-ig-status-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:6px;transition:background .12s}
.dsh-ig-status-list li.is-configured{background:rgba(16,185,129,.05);border:1px solid rgba(16,185,129,.12)}
.dsh-ig-status-list li.is-missing{background:rgba(239,68,68,.04);border:1px solid rgba(239,68,68,.12);opacity:.75}
.dsh-ig-status-item-name{display:flex;flex-direction:column;min-width:0}
.dsh-ig-status-item-name strong{font-size:11.5px;font-weight:600;color:var(--ig-fg);line-height:16px}
.dsh-ig-status-item-name small{font-size:9.5px;color:var(--ig-fg-cap);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:145px;line-height:14px}
.dsh-ig-status-item-tag{font-size:10px;font-weight:600;padding:2px 6px;border-radius:4px;flex-shrink:0}
.is-configured .dsh-ig-status-item-tag{color:#059669;background:rgba(16,185,129,.14)}
.is-missing .dsh-ig-status-item-tag{color:#dc2626;background:rgba(239,68,68,.14)}
.dsh-ig-canvas{position:relative;flex:1 1 0;height:0;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:24px;touch-action:none;user-select:none;cursor:grab;background-image:linear-gradient(45deg,rgba(114,128,156,.035) 25%,transparent 25%),linear-gradient(-45deg,rgba(114,128,156,.035) 25%,transparent 25%),linear-gradient(45deg,transparent 75%,rgba(114,128,156,.035) 75%),linear-gradient(-45deg,transparent 75%,rgba(114,128,156,.035) 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}
.dsh-ig-canvas.is-dragging,.dsh-ig-canvas.is-dragging *{cursor:grabbing!important}
.dsh-ig-canvas img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;border-radius:10px;box-shadow:0 14px 45px rgba(25,35,63,.18);user-select:none;-webkit-user-drag:none;pointer-events:auto;animation:dshIgCanvasImgIn .28s ease-out}
@keyframes dshIgCanvasImgIn{from{opacity:0}to{opacity:1}}
.dsh-ig-canvas-empty,.dsh-ig-generating-state{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:14px;color:var(--ig-fg-cap);font-size:12.5px;line-height:1.6;padding:26px;cursor:default}
.dsh-ig-canvas-empty>svg{width:52px;height:52px;padding:18px;box-sizing:content-box;border-radius:50%;background:var(--ig-soft);color:var(--ig-fg-3)}
.dsh-ig-canvas-empty>span{max-width:280px}
.dsh-ig-canvas-quick-row{display:flex;gap:10px;justify-content:center;margin-top:6px}
.dsh-ig-canvas-quick{width:76px;height:76px;padding:0;border:1px solid var(--ig-line);border-radius:10px;overflow:hidden;background:var(--ig-bg-thumb);cursor:pointer;transition:border-color .15s,box-shadow .15s,transform .15s}
.dsh-ig-canvas-quick:hover{border-color:var(--ig-blue-line);box-shadow:0 4px 14px rgba(30,42,76,.16);transform:translateY(-2px)}
.dsh-ig-canvas-quick img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.dsh-ig-canvas-thumb{object-fit:contain;pointer-events:none;opacity:.92}
.dsh-ig-canvas-loading-pill{position:absolute;right:16px;bottom:16px;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:rgba(20,24,32,.72);color:#fff;font-size:11px;pointer-events:none}
.dsh-ig-generating-state strong{font-size:15px;color:var(--ig-fg)}.dsh-ig-generating-state span{font-size:11px}.dsh-ig-generation-orbit{position:relative;width:66px;height:66px;border-radius:50%;display:grid;place-items:center;color:var(--ig-blue);background:rgba(47,100,245,.09);box-shadow:0 0 0 10px rgba(47,100,245,.035);animation:dshIgPulse 1.8s ease-in-out infinite}
.dsh-ig-generation-orbit::after{content:'';position:absolute;inset:-8px;border-radius:50%;border:2px solid transparent;border-top-color:var(--ig-blue);border-right-color:color-mix(in srgb,var(--ig-blue) 35%,transparent);animation:dshIgOrbitSpin 1.1s linear infinite}
@keyframes dshIgOrbitSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.dsh-ig-generation-orbit::after{animation:none}}
.dsh-ig-generating-elapsed{font-size:11px;color:var(--ig-fg-cap);font-variant-numeric:tabular-nums}
.dsh-ig-generating-hint{font-size:10.5px;color:var(--ig-fg-cap);opacity:.85}
.dsh-ig-result-strip{flex:0 0 auto;min-height:52px;padding:8px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--ig-line)}.dsh-ig-result-strip>span{font-size:12px;font-weight:650}.dsh-ig-result-strip>div,.dsh-ig-result-actions>div{display:flex;gap:7px}.dsh-ig-result-strip button,.dsh-ig-result-actions button{height:32px;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border:1px solid var(--ig-line);border-radius:7px;background:var(--ig-bg);font-size:11px;cursor:pointer}.dsh-ig-result-strip button:hover,.dsh-ig-result-actions button:hover{border-color:var(--ig-blue-line);color:var(--ig-blue)}.dsh-ig-result-actions{flex:0 0 auto;min-height:54px;padding:8px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--ig-line)}.dsh-ig-result-actions p{margin:0;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:11.5px;line-height:18px;color:var(--ig-fg-2)}.dsh-ig-result-meta{flex:0 0 auto;min-height:32px;padding:6px 14px;display:flex;gap:13px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--ig-line);font-size:10px;color:var(--ig-fg-cap)}.dsh-ig-result-meta span+span:before{content:'·';margin-right:13px}
.dsh-ig-result-actions{container-type:inline-size}
.dsh-ig-result-actions p{flex:1 1 0}
.dsh-ig-result-actions>div,.dsh-ig-result-actions button{flex:0 0 auto}
.dsh-ig-result-actions button{white-space:nowrap}
@container (max-width:430px){.dsh-ig-result-actions>div{gap:5px}.dsh-ig-result-actions button{width:32px;padding:0;justify-content:center;gap:0}.dsh-ig-result-actions button span{display:none}}
.dsh-ig-generate-panel{height:100%;display:flex;flex-direction:column;border-left:1px solid var(--ig-line);overflow:hidden}.dsh-ig-generator-form{flex:1 1 0;height:0;padding:15px;display:flex;flex-direction:column;gap:15px;overflow-x:hidden;overflow-y:auto;min-height:0}.dsh-ig-mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:8px}.dsh-ig-mode-switch button{height:39px;border:1px solid var(--ig-line);border-radius:8px;background:var(--ig-bg);display:flex;align-items:center;justify-content:center;gap:7px;font-size:12px;cursor:pointer}.dsh-ig-mode-switch button.is-active{border-color:var(--ig-blue-line);color:var(--ig-blue);background:rgba(47,100,245,.065);box-shadow:inset 0 0 0 1px rgba(47,100,245,.1)}
.dsh-ig-field{position:relative;display:flex;flex-direction:column;gap:7px}.dsh-ig-field>label,.dsh-ig-field-label label{font-size:11.5px;font-weight:630}.dsh-ig-field>label span{font-weight:400;color:var(--ig-fg-cap)}.dsh-ig-field-label{display:flex;align-items:center;justify-content:space-between}.dsh-ig-field-label b{color:#e14d4d}.dsh-ig-field-label button{border:0;background:transparent;color:var(--ig-fg-2);font-size:11px;cursor:pointer;padding:2px 3px;border-radius:4px;transition:color .15s,background .15s}
.dsh-ig-field-label button:hover{color:var(--ig-blue);background:var(--ig-soft)}.dsh-ig-field textarea{width:100%;height:118px;padding:12px 13px 22px;resize:vertical;border:1px solid var(--ig-line);border-radius:9px;background:var(--ig-bg);font-size:13px;line-height:20px;outline:none}.dsh-ig-field textarea:focus{border-color:var(--ig-blue);box-shadow:0 0 0 3px rgba(47,100,245,.09)}.dsh-ig-field>small{position:absolute;right:9px;bottom:7px;color:var(--ig-fg-cap);font-size:9.5px}.dsh-ig-field-grid{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.dsh-ig-generator-form>.dsh-ig-field-grid{border:1px solid var(--ig-line);border-radius:10px;padding:10px}.dsh-ig-field-select{display:flex;flex-direction:column;gap:6px;min-width:0}.dsh-ig-field-select>span{font-size:11px;font-weight:620}.dsh-ig-field-select select{width:100%;height:36px;padding:0 26px 0 9px;border:1px solid var(--ig-line);border-radius:8px;background:var(--ig-bg);font-size:11px;outline:none;text-overflow:ellipsis}.dsh-ig-field-select select:focus{border-color:var(--ig-blue)}.dsh-ig-count-row{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.dsh-ig-count-pill{height:34px;border:1px solid var(--ig-line);border-radius:7px;background:var(--ig-bg);font-size:12px;font-weight:600;color:var(--ig-fg-2);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .15s}.dsh-ig-count-pill:hover{border-color:var(--ig-blue-line);color:var(--ig-blue)}.dsh-ig-count-pill.is-active{border-color:var(--ig-blue);background:rgba(47,100,245,.08);color:var(--ig-blue);box-shadow:inset 0 0 0 1px var(--ig-blue)}
.dsh-ig-generation-kind{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;border:1px solid var(--ig-line);border-radius:9px;background:var(--ig-soft)}.dsh-ig-generation-kind button{height:31px;border:0;border-radius:6px;background:transparent;color:var(--ig-fg-3);font-size:11.5px;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;transition:background .15s,color .15s,box-shadow .15s}.dsh-ig-generation-kind button.is-active{background:var(--ig-bg);color:var(--ig-blue);font-weight:650;box-shadow:0 2px 8px rgba(30,42,76,.09)}
.dsh-ig-compare-box{padding:10px;border:1px solid rgba(47,100,245,.2);border-radius:10px;background:linear-gradient(145deg,rgba(47,100,245,.055),rgba(99,102,241,.018));display:flex;flex-direction:column;gap:9px}.dsh-ig-compare-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.dsh-ig-compare-heading>div{min-width:0;display:flex;flex-direction:column;gap:2px}.dsh-ig-compare-heading strong{font-size:11.5px}.dsh-ig-compare-heading small{font-size:9.5px;color:var(--ig-fg-cap)}.dsh-ig-compare-heading>span{flex:none;padding:2px 6px;border-radius:999px;background:rgba(47,100,245,.11);color:var(--ig-blue);font-size:9.5px;font-weight:650}.dsh-ig-model-checks{display:flex;flex-direction:column;gap:6px}.dsh-ig-model-checks>button{min-height:43px;width:100%;padding:6px 7px;display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:7px;border:1px solid var(--ig-line);border-radius:8px;background:var(--ig-bg);text-align:left;cursor:pointer;transition:border-color .15s,background .15s,transform .15s}.dsh-ig-model-checks>button:hover{border-color:var(--ig-blue-line);transform:translateY(-1px)}.dsh-ig-model-checks>button.is-selected{border-color:var(--ig-blue-line);background:rgba(47,100,245,.055);box-shadow:inset 3px 0 0 var(--ig-blue)}.dsh-ig-model-checkmark{width:17px;height:17px;border:1px solid var(--ig-line);border-radius:5px;display:grid;place-items:center;color:#fff;background:var(--ig-bg)}.dsh-ig-model-checks>button.is-selected .dsh-ig-model-checkmark{border-color:var(--ig-blue);background:var(--ig-blue)}.dsh-ig-model-copy{display:flex;flex-direction:column;min-width:0}.dsh-ig-model-copy strong{font-size:11px;line-height:15px}.dsh-ig-model-copy small{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ig-fg-cap);font-size:9.5px;line-height:14px}.dsh-ig-model-settings{display:flex;flex-direction:column;align-items:flex-end;gap:2px;color:var(--ig-fg-2);font-size:9.5px;white-space:nowrap}.dsh-ig-model-settings em{font-style:normal;color:var(--ig-warn);font-size:8.5px}.dsh-ig-compare-box>p{margin:0;color:var(--ig-fg-3);font-size:9.5px;line-height:14px}
.dsh-ig-upload{height:92px;border:1px dashed var(--ig-line);border-radius:9px;background:color-mix(in srgb,var(--ig-bg) 55%,transparent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;color:var(--ig-fg-3);cursor:pointer}.dsh-ig-upload strong{font-size:11px;font-weight:570}.dsh-ig-upload small{font-size:9.5px}.dsh-ig-upload:hover,.dsh-ig-upload.is-dragging{border-color:var(--ig-blue);background:rgba(47,100,245,.05);color:var(--ig-blue)}
.dsh-ig-reference-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px}
.dsh-ig-reference-card{position:relative;aspect-ratio:1;border-radius:8px;overflow:hidden;background:var(--ig-bg-thumb);border:1px solid var(--ig-line)}
.dsh-ig-reference-card img{width:100%;height:100%;object-fit:cover}
.dsh-ig-reference-card button{position:absolute;right:4px;top:4px;width:18px;height:18px;border:0;border-radius:50%;display:grid;place-items:center;background:rgba(20,28,45,.75);color:#fff;cursor:pointer;padding:0;transition:background .15s}
.dsh-ig-reference-card button:hover{background:#ef4444}
.dsh-ig-reference-add{aspect-ratio:1;border:1px dashed var(--ig-line);border-radius:8px;background:color-mix(in srgb,var(--ig-bg) 55%,transparent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:var(--ig-fg-3);cursor:pointer;font-size:10px;transition:border-color .15s,color .15s,background .15s}
.dsh-ig-reference-add:hover{border-color:var(--ig-blue);background:rgba(47,100,245,.05);color:var(--ig-blue)}
.dsh-ig-reference-preview{position:relative;height:108px;border-radius:9px;overflow:hidden;background:var(--ig-bg-thumb)}.dsh-ig-reference-preview img{width:100%;height:100%;object-fit:contain}.dsh-ig-reference-preview button{position:absolute;right:7px;top:7px;width:25px;height:25px;border:0;border-radius:50%;display:grid;place-items:center;background:rgba(20,28,45,.72);color:#fff;cursor:pointer}
.dsh-ig-generator-form textarea:focus{border-color:rgba(47,100,245,.55);box-shadow:0 0 0 3px rgba(47,100,245,.12)}
.dsh-ig-inline-note,.dsh-ig-form-error{padding:10px 12px;border-radius:8px;font-size:11.5px;line-height:18px}.dsh-ig-inline-note{background:rgba(245,158,11,.1);color:var(--ig-warn);border:1px solid rgba(245,158,11,.35)}
.dsh-ig-inline-note.is-info{background:rgba(47,100,245,.055);color:var(--ig-fg-2);border:1px solid rgba(47,100,245,.16)}.dsh-ig-form-error{background:rgba(239,68,68,.08);color:var(--ig-danger);border:1px solid rgba(239,68,68,.3)}.dsh-ig-form-loading{height:70px;display:grid;place-items:center;color:var(--ig-blue)}
.dsh-ig-config-error{padding:14px;display:flex;flex-direction:column;align-items:center;gap:10px;background:rgba(239,68,68,.07);border:1px solid rgba(239,68,68,.3);border-radius:8px;color:var(--ig-danger);font-size:11.5px;text-align:center}.dsh-ig-config-error p{margin:0;line-height:17px}.dsh-ig-config-error button{height:30px;display:inline-flex;align-items:center;gap:6px;padding:0 12px;border:1px solid rgba(239,68,68,.35);border-radius:6px;background:var(--ig-bg);color:var(--ig-danger);font-size:11.5px;font-weight:600;cursor:pointer}.dsh-ig-config-error button:hover{background:rgba(239,68,68,.12)}
.dsh-ig-generate-dock{flex:0 0 auto;padding:12px 15px;border-top:1px solid var(--ig-line);background:var(--ig-bg-panel)}
.dsh-ig-generate-button{height:44px;flex:0 0 auto;width:100%;border:0;border-radius:9px;background:linear-gradient(135deg,#386cf6,#2758e7);color:#fff!important;display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;font-weight:650;cursor:pointer;box-shadow:0 8px 18px rgba(47,100,245,.22);transition:transform .16s,box-shadow .16s}.dsh-ig-generate-button:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 10px 24px rgba(47,100,245,.28)}.dsh-ig-generate-button:disabled{opacity:.55;cursor:not-allowed;box-shadow:none}
.dsh-ig-generate-button.is-cancel{background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 8px 18px rgba(239,68,68,.25)}.dsh-ig-generate-button.is-cancel:hover{background:linear-gradient(135deg,#dc2626,#b91c1c);box-shadow:0 10px 24px rgba(239,68,68,.35)}
.dsh-ig-details{padding:16px;margin:0;overflow:auto}.dsh-ig-details>div{padding:12px 0;border-bottom:1px solid var(--ig-line)}.dsh-ig-details dt{font-size:10.5px;color:var(--ig-fg-cap);margin-bottom:5px}.dsh-ig-details dd{margin:0;font-size:11.5px;line-height:18px;word-break:break-word}.dsh-ig-details-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;height:220px;padding:20px;color:var(--ig-fg-cap);font-size:11px;text-align:center}
.dsh-ig-workbench-modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.45);backdrop-filter:blur(3px);z-index:999;display:grid;place-items:center;padding:16px}
.dsh-ig-workbench-modal-box{width:100%;max-width:380px;background:var(--ig-bg);border-radius:12px;padding:20px;box-shadow:0 20px 48px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:14px}
.dsh-ig-workbench-modal-header{display:flex;align-items:center;gap:10px}
.dsh-ig-workbench-modal-header strong{font-size:14px;font-weight:650;color:#b91c1c}
.dsh-ig-workbench-modal-desc{font-size:12px;line-height:18px;color:var(--ig-fg-2);margin:0}
.dsh-ig-workbench-modal-option{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--ig-fg-2);cursor:pointer}
.dsh-ig-workbench-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
.dsh-ig-workbench-modal-actions button{height:32px;padding:0 14px;border-radius:7px;font-size:11.5px;font-weight:600;cursor:pointer}
.dsh-ig-workbench-modal-cancel{border:1px solid var(--ig-line);background:var(--ig-bg);color:var(--ig-fg-2)}
.dsh-ig-workbench-modal-cancel:hover{background:var(--ig-soft)}
.dsh-ig-workbench-modal-danger{border:0;background:#dc2626;color:#fff}
.dsh-ig-workbench-modal-danger:hover{background:#b91c1c}
@keyframes dshIgPulse{50%{transform:scale(1.06);box-shadow:0 0 0 16px rgba(47,100,245,.025)}}
.dsh-ig-workbench-toast{position:fixed;bottom:28px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#fff;padding:8px 18px;border-radius:10px;font-size:12.5px;font-weight:500;box-shadow:0 12px 32px rgba(0,0,0,0.3);z-index:99999;animation:dshIgFade .15s ease-out;pointer-events:none}
@keyframes dshIgFade{from{opacity:0;transform:translate(-50%,6px)}to{opacity:1;transform:translate(-50%,0)}}
@media(max-width:1120px){.dsh-ig-workbench-grid{grid-template-columns:190px minmax(360px,1fr) 300px}.dsh-ig-result-actions button,.dsh-ig-result-strip button{padding:0 7px;font-size:10px;gap:4px}.dsh-ig-result-actions>div,.dsh-ig-result-strip>div{gap:5px}}
@media(max-width:900px){.dsh-ig-gallery-page-body.is-workbench{height:auto;overflow:auto}.dsh-ig-workbench{height:auto;min-height:100%;overflow:visible;padding:12px}.dsh-ig-workbench-heading{height:auto;padding-bottom:12px;align-items:center}.dsh-ig-provider-quick>span{display:none}.dsh-ig-workbench-grid{height:auto;display:flex;flex:none;flex-direction:column;overflow:visible}.dsh-ig-recent-panel{height:auto;overflow:hidden;border-right:0;border-bottom:1px solid var(--ig-line)}.dsh-ig-recent-scroll{height:auto;display:flex;overflow-x:auto;overflow-y:hidden;padding:8px}.dsh-ig-fav-scroll{height:auto;flex:none;overflow:visible}.dsh-ig-recent-item{min-width:220px}.dsh-ig-canvas-column{height:auto;min-height:560px}.dsh-ig-generate-panel{height:auto;border-left:0;border-top:1px solid var(--ig-line);min-height:560px}.dsh-ig-generator-form{height:auto;overflow:visible}.dsh-ig-canvas{height:auto;min-height:360px}}
@media(max-width:560px){.dsh-ig-workbench-heading>div{display:block}.dsh-ig-workbench-heading h1{font-size:15px}.dsh-ig-provider-quick select{min-width:128px;max-width:150px}.dsh-ig-canvas{padding:12px;min-height:300px}.dsh-ig-result-strip,.dsh-ig-result-actions{align-items:flex-start;flex-direction:column}.dsh-ig-result-strip>div,.dsh-ig-result-actions>div{width:100%}.dsh-ig-result-strip button,.dsh-ig-result-actions button{flex:1;justify-content:center}.dsh-ig-field-grid{grid-template-columns:1fr}.dsh-ig-result-meta span+span:before{display:none}}
/* The tldraw canvas keeps its own motion (#130): flattening its transitions strands the shared tooltip at stale coordinates. */
@media(prefers-reduced-motion:reduce){.dsh-ig-workbench :not(.dsh-ig-tl-canvas,.dsh-ig-tl-canvas *){scroll-behavior:auto!important;animation-duration:.01ms!important;transition-duration:.01ms!important}}
.dsh-ig-field-label>span{display:flex;align-items:center;gap:5px}.dsh-ig-field-label .dsh-ig-find-inspiration{display:inline-flex;align-items:center;gap:3px;color:var(--ig-blue);font-weight:600}.dsh-ig-field-label .dsh-ig-find-inspiration:hover{color:color-mix(in srgb,var(--ig-blue) 78%,#fff)}
.dsh-ig-provider-picker{display:flex;flex-direction:column;gap:5px;min-width:0}
.dsh-ig-provider-filter{height:20px;display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--ig-fg-2);cursor:pointer;user-select:none}
.dsh-ig-workspace-filter-label{height:30px;display:inline-flex;align-items:center;gap:6px;padding:0 10px;border:1px solid var(--ig-line,rgba(0,0,0,.1));border-radius:7px;background:var(--ig-bg);font-size:11.5px;color:var(--ig-fg);cursor:pointer;user-select:none;transition:border-color .15s,background .15s}
.dsh-ig-workspace-filter-label:hover{border-color:var(--ig-blue-line);background:rgba(47,100,245,.04)}
.dsh-ig-workspace-checkbox{cursor:pointer;accent-color:#2f64f5;width:13.5px;height:13.5px;margin:0}
.dsh-ig-workspace-filter-text{font-weight:500;white-space:nowrap}
.dsh-ig-workspace-filter-badge{font-size:10px;font-weight:600;padding:1px 6px;border-radius:999px;background:color-mix(in srgb,currentColor 7%,transparent);color:var(--ig-fg-2);font-variant-numeric:tabular-nums}
.dsh-ig-canvas-cluster{display:grid;gap:16px;align-items:center;justify-content:center;user-select:none;pointer-events:auto;flex-shrink:0}
.dsh-ig-canvas-cluster[data-count="2"]{grid-template-columns:repeat(2,1fr);max-width:880px}
.dsh-ig-canvas-cluster[data-count="3"],.dsh-ig-canvas-cluster[data-count="4"]{grid-template-columns:repeat(2,1fr);max-width:760px}
.dsh-ig-canvas-item{position:relative;display:flex;align-items:center;justify-content:center;border-radius:10px;cursor:pointer;transition:transform .12s ease-out}
.dsh-ig-canvas-item img{display:block;max-width:100%;max-height:360px;width:auto;height:auto;object-fit:contain;border-radius:10px;box-shadow:0 10px 30px rgba(25,35,63,.16);user-select:none;-webkit-user-drag:none;pointer-events:auto;transition:box-shadow .15s,outline .15s}
.dsh-ig-canvas-item:hover img{box-shadow:0 14px 40px rgba(47,100,245,.2)}
.dsh-ig-canvas-item.is-active img{box-shadow:0 14px 40px rgba(47,100,245,.28)}
.dsh-ig-canvas-item.is-checked img{outline:3px solid var(--ig-blue);outline-offset:2px;box-shadow:0 14px 40px rgba(47,100,245,.35)}
.dsh-ig-canvas-badge{position:absolute;top:10px;left:10px;background:rgba(15,23,42,.7);color:#fff;font-size:11px;font-weight:700;padding:2px 7px;border-radius:5px;backdrop-filter:blur(4px);pointer-events:none;transition:background .15s;z-index:2}
.dsh-ig-canvas-badge.is-model{max-width:calc(100% - 20px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.dsh-ig-canvas-item.is-checked .dsh-ig-canvas-badge{background:var(--ig-blue)}
.dsh-ig-canvas-check{position:absolute;top:10px;right:10px;width:22px;height:22px;border:1.5px solid rgba(255,255,255,.85);border-radius:50%;display:grid;place-items:center;background:rgba(15,23,42,.48);color:#fff;box-shadow:0 2px 8px rgba(15,23,42,.18);backdrop-filter:blur(4px);z-index:2;pointer-events:none}.dsh-ig-canvas-item.is-checked .dsh-ig-canvas-check{border-color:#fff;background:var(--ig-blue)}
.dsh-ig-canvas-item-loading{width:260px;height:260px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--ig-bg) 55%,transparent);border:1px solid var(--ig-line);border-radius:10px;color:var(--ig-fg-cap)}
.dsh-ig-lightbox-nav{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;border:0;background:rgba(15,23,42,.65);color:#fff;display:grid;place-items:center;cursor:pointer;transition:background .15s,transform .15s;z-index:10;backdrop-filter:blur(4px)}
.dsh-ig-lightbox-nav:hover{background:rgba(47,100,245,.85);transform:translateY(-50%) scale(1.08)}
.dsh-ig-lightbox-nav.is-prev{left:18px}
.dsh-ig-lightbox-nav.is-next{right:18px}
.dsh-ig-save-gallery-btn{color:var(--ig-blue)!important;border-color:rgba(47,100,245,.35)!important;background:rgba(47,100,245,.06)!important}
.dsh-ig-save-gallery-btn:hover{background:rgba(47,100,245,.12)!important}
.dsh-ig-save-gallery-btn.is-saved{color:var(--ig-fg-2)!important;border-color:var(--ig-line)!important;background:transparent!important}

/* tldraw infinite canvas surface (P0 spike) */
.dsh-ig-tl-canvas{display:flex;flex-direction:column;container-type:inline-size;position:relative;flex:1 1 0;height:0;min-height:0;overflow:hidden;isolation:isolate}
.dsh-ig-tl-canvas>.tl-container{flex:1 1 0;min-height:0}
.dsh-ig-media-actions{order:-1;flex:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px 12px;border-bottom:1px solid var(--ig-line);background:var(--ig-bg);padding:6px 10px;color:var(--ig-fg);font-size:12px}
.dsh-ig-media-actions>div,.dsh-ig-media-actions button{display:flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap}
.dsh-ig-media-actions button{border:0;border-radius:8px;color:inherit;background:transparent;cursor:pointer;font-size:12px;padding:7px 9px}
.dsh-ig-media-actions button:hover{background:var(--ig-line)}
.dsh-ig-media-actions button.ig-media-primary{background:#315ee6;color:white}
.dsh-ig-media-actions button.ig-media-primary:hover{background:#254bc5}
.dsh-ig-media-actions input{min-width:40px;flex:1;width:105px;accent-color:#315ee6}
.dsh-ig-media-actions small{font-size:11px;color:var(--ig-fg-2);font-variant-numeric:tabular-nums;padding:0 4px}
.dsh-ig-media-actions .ig-media-shots{overflow-x:auto;justify-content:flex-start;border-left:1px solid var(--ig-line);padding-left:6px;max-width:min(100%,320px);scrollbar-width:thin}
@container (max-width:820px){.dsh-ig-media-actions .ig-media-shots{border-left:0;max-width:100%;padding-left:0}}
.dsh-ig-media-actions [role=alert]{color:var(--ig-danger)}
.dsh-ig-canvas-sync-status{position:absolute;z-index:500;bottom:48px;left:60px;right:16px;display:flex;align-items:center;justify-content:center;gap:8px;max-width:560px;margin:auto;padding:7px 12px;border:1px solid var(--ig-line);border-radius:10px;background:var(--ig-bg);color:var(--ig-fg-2);box-shadow:0 2px 8px #0001;font-size:12px;pointer-events:none}
.dsh-ig-media-actions ~ .dsh-ig-canvas-sync-status[data-phase='ready']{max-width:max-content;bottom:10px;left:0;right:0;padding:4px 10px;font-size:11px}
.dsh-ig-canvas-sync-status[data-phase='error']{color:var(--ig-danger);border-color:rgba(239,68,68,.4)}
.dsh-ig-canvas-sync-status button{pointer-events:auto;flex-shrink:0;border:1px solid currentColor;border-radius:6px;padding:3px 9px;background:transparent;color:inherit;cursor:pointer}
.dsh-ig-canvas-erase-actions{position:absolute;z-index:520;transform:translateX(-50%);pointer-events:auto;display:flex;align-items:center;gap:6px}
.dsh-ig-canvas-erase-button{border:1px solid var(--ig-line);border-radius:8px;padding:5px 10px;background:var(--ig-bg);color:var(--ig-fg-2);box-shadow:0 2px 8px #0001;font-size:12px;cursor:pointer;white-space:nowrap}
.dsh-ig-canvas-erase-button:disabled{cursor:not-allowed;opacity:.55}
.dsh-ig-canvas-erase-panel{position:absolute;z-index:520;transform:translateX(-50%);pointer-events:auto;display:flex;flex-wrap:wrap;align-items:center;gap:6px;box-sizing:border-box;max-width:calc(100% - 80px);padding:7px 9px;border:1px solid var(--ig-line);border-radius:10px;background:var(--ig-bg);color:var(--ig-fg-2);box-shadow:0 2px 8px #0001;font-size:12px;white-space:nowrap}
.dsh-ig-canvas-erase-panel.is-redraw{flex-direction:column;align-items:stretch;gap:4px}
.dsh-ig-canvas-erase-panel.is-error{width:520px}
.dsh-ig-canvas-erase-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0;max-width:100%}
.dsh-ig-canvas-erase-input{flex:1 1 72px;min-width:0;border:1px solid var(--ig-line);border-radius:6px;padding:4px 7px;background:var(--ig-bg);color:var(--ig-fg);font:inherit;outline:none}
.dsh-ig-canvas-erase-input:focus{border-color:var(--ig-blue)}
.dsh-ig-canvas-erase-caption{overflow:hidden;color:var(--ig-fg-cap);font-size:11px;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-canvas-erase-panel button{flex-shrink:0;border:1px solid var(--ig-line);border-radius:6px;padding:3px 8px;background:transparent;color:inherit;font-size:12px;cursor:pointer}
.dsh-ig-canvas-erase-panel button:disabled{cursor:not-allowed;opacity:.5}
.dsh-ig-canvas-erase-panel button.is-active{border-color:var(--ig-blue);color:var(--ig-blue)}
.dsh-ig-canvas-erase-panel button.is-primary{border-color:var(--ig-blue);background:var(--ig-blue);color:#fff}
.dsh-ig-canvas-erase-label{color:var(--ig-fg-cap)}
.dsh-ig-canvas-erase-divider{width:1px;height:18px;background:var(--ig-line)}
.dsh-ig-canvas-erase-error{display:-webkit-box;flex:0 1 420px;min-width:160px;max-width:420px;overflow:hidden;color:var(--ig-danger);white-space:normal;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.dsh-ig-canvas-erase-running{position:absolute;z-index:521;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--ig-bg) 58%,transparent);border:1px solid var(--ig-line);border-radius:8px}
.dsh-ig-canvas-erase-running-card{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--ig-line);border-radius:10px;background:var(--ig-bg);color:var(--ig-fg-2);box-shadow:0 2px 8px #0001;font-size:12px}
.dsh-ig-canvas-erase-running-card button{border:1px solid currentColor;border-radius:6px;padding:3px 9px;background:transparent;color:inherit;cursor:pointer}
.dsh-ig-canvas-erase-spinner{width:14px;height:14px;border:2px solid var(--ig-line);border-top-color:var(--ig-blue);border-radius:50%;animation:dsh-ig-erase-spin .8s linear infinite}
@keyframes dsh-ig-erase-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.dsh-ig-canvas-erase-spinner{animation:none}}

/* ---- Right-sidebar seat variant (DSH 0.1.5 'sidebar.right.pane.tab') ----
   The seat is a narrow panel beside the conversation column, not a full
   conversation tab. Specificity (0,2,0) outranks every viewport media query
   above, so these apply regardless of window size: tabs scroll instead of
   wrapping, the page fills the seat box, and the workbench grid shrinks its
   rail and generate-form columns. StudioView's narrow-width observer
   (ResizeObserver) folds the recent rail under 560px. */
.dsh-ig-page-in-sidebar .dsh-ig-studio-tabs-bar{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}
.dsh-ig-page-in-sidebar .dsh-ig-studio-tab-btn{flex:0 0 auto;white-space:nowrap}
.dsh-ig-page-in-sidebar .dsh-ig-gallery-page-body{padding:14px 14px 16px}
.dsh-ig-page-in-sidebar .dsh-ig-workbench{padding:8px}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid{grid-template-columns:minmax(150px,190px) minmax(0,1fr) minmax(206px,264px)}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid.is-sidebar-collapsed{grid-template-columns:minmax(0,1fr) minmax(206px,264px)}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid.is-generate-collapsed{grid-template-columns:minmax(150px,190px) minmax(0,1fr)}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid.is-sidebar-collapsed.is-generate-collapsed{grid-template-columns:minmax(0,1fr)}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid.is-rail-slim{grid-template-columns:64px minmax(0,1fr) minmax(206px,264px)}
.dsh-ig-page-in-sidebar .dsh-ig-workbench-grid.is-rail-slim.is-generate-collapsed{grid-template-columns:64px minmax(0,1fr)}
.dsh-ig-field-grid.is-output-grid{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}
.dsh-ig-page-in-sidebar .dsh-ig-recent-item{min-width:0}
.dsh-ig-page-in-sidebar .dsh-ig-generate-panel .dsh-ig-field-grid{grid-template-columns:1fr}
.dsh-ig-page-in-sidebar .dsh-ig-tl-canvas{min-height:280px}
.dsh-ig-shot-inspector{position:absolute;z-index:510;top:10px;right:10px;width:min(302px,calc(100% - 20px));max-height:calc(100% - 20px);overflow:auto;padding:14px;border:1px solid var(--ig-line);border-radius:14px;background:color-mix(in srgb,var(--ig-bg) 97%,transparent);box-shadow:0 16px 36px rgba(23,35,68,.16);backdrop-filter:blur(14px);color:var(--ig-fg)}
.dsh-ig-shot-inspector-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--ig-line)}
.dsh-ig-shot-inspector-head>div{display:flex;flex-direction:column;gap:3px;min-width:0}.dsh-ig-shot-inspector-head small,.dsh-ig-shot-section-label{color:var(--ig-fg-cap);font-size:10px}.dsh-ig-shot-inspector-head strong{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}.dsh-ig-shot-inspector-head>span{flex:none;color:var(--ig-blue);font-size:10px;font-weight:650}
.dsh-ig-shot-inspector-tabs{display:flex;gap:5px;padding:10px 0;overflow-x:auto}.dsh-ig-shot-inspector-tabs button{display:flex;align-items:center;gap:5px;min-width:58px;padding:6px 8px;border:1px solid var(--ig-line);border-radius:8px;background:var(--ig-bg);cursor:pointer;color:var(--ig-fg-2)}.dsh-ig-shot-inspector-tabs button.is-active{border-color:var(--ig-blue);background:rgba(47,100,245,.08);color:var(--ig-blue);box-shadow:inset 0 0 0 1px var(--ig-blue)}.dsh-ig-shot-inspector-tabs b{font-size:11px}.dsh-ig-shot-inspector-tabs small{font-size:10px}
.dsh-ig-shot-inspector-title{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:2px 0 12px}.dsh-ig-shot-inspector-title strong{font-size:15px}.dsh-ig-shot-inspector-title span{color:var(--ig-fg-2);font-size:10.5px;font-variant-numeric:tabular-nums}
.dsh-ig-shot-sources,.dsh-ig-shot-prompt{display:flex;flex-direction:column;gap:6px}.dsh-ig-shot-sources{margin-bottom:12px}.dsh-ig-shot-source{display:flex;align-items:center;gap:8px;min-height:48px;padding:6px;border:1px solid var(--ig-line);border-radius:9px;background:var(--ig-bg)}.dsh-ig-shot-source>div:last-child{display:flex;flex-direction:column;gap:2px;min-width:0}.dsh-ig-shot-source b{font-size:11px}.dsh-ig-shot-source span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ig-fg-2);font-size:9.5px}.dsh-ig-shot-source img,.dsh-ig-shot-thumb{width:38px;height:42px;flex:none;border-radius:6px;background:var(--ig-bg-thumb);object-fit:cover;overflow:hidden}.dsh-ig-shot-thumb video{width:100%;height:100%;object-fit:cover}.dsh-ig-shot-source-mark{display:grid;place-items:center;width:38px;height:42px;border-radius:6px;background:rgba(47,100,245,.08);color:var(--ig-blue);font-size:17px}.dsh-ig-shot-source.is-muted{border-style:dashed;background:transparent}.dsh-ig-shot-source.is-empty{border-style:dashed;color:var(--ig-fg-3);min-height:42px}
.dsh-ig-shot-prompt{padding-top:10px;border-top:1px solid var(--ig-line)}.dsh-ig-shot-prompt p{margin:0;color:var(--ig-fg-2);font-size:11px;line-height:17px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.dsh-ig-shot-primary,.dsh-ig-shot-review{width:100%;display:flex;align-items:center;justify-content:center;gap:6px;min-height:34px;margin-top:11px;border-radius:8px;cursor:pointer;font-size:11px}.dsh-ig-shot-primary{border:0;background:#315ee6;color:#fff}.dsh-ig-shot-primary:hover{background:#254bc5}.dsh-ig-shot-review{border:1px solid var(--ig-line);background:var(--ig-bg);color:var(--ig-fg-2)}.dsh-ig-shot-review:hover{border-color:var(--ig-blue-line);color:var(--ig-blue)}.dsh-ig-shot-scope{display:flex;flex-direction:column;gap:4px;margin-top:8px;padding:9px;border-radius:8px;background:rgba(47,100,245,.07);color:var(--ig-fg-2);font-size:10px;line-height:15px}.dsh-ig-shot-scope b{color:var(--ig-fg);font-size:10.5px}.dsh-ig-shot-scope small{color:var(--ig-fg-cap)}
.dsh-ig-shot-hint{display:block;padding:0 10px 5px;color:var(--ig-fg-cap);font-size:10px;text-align:center}
.dsh-ig-shot-chat{width:100%;display:flex;align-items:center;justify-content:center;gap:6px;min-height:30px;margin-top:6px;border:1px solid var(--ig-blue-line)!important;border-radius:8px!important;background:rgba(47,100,245,.06)!important;color:var(--ig-blue)!important;cursor:pointer;font-size:11px!important}
.ig-recent-section{grid-column:1/-1;color:var(--ig-fg-cap);font-size:11px;margin-top:3px}
.ig-canvas-film{cursor:grab;overflow:hidden}.ig-canvas-film canvas{display:block;width:100%;height:100%;object-fit:cover}
.ig-canvas-film span{position:absolute;right:4px;bottom:4px;display:flex;align-items:center;gap:3px;background:#0d1323bf;border-radius:5px;padding:3px 5px;color:white;font:500 10px/1.2 system-ui}
.ig-film-layer{position:absolute;z-index:405;overflow:hidden;pointer-events:none;user-select:none;--ig-link:#0c9582}
.ig-film-outline,.ig-film-source{position:absolute}
.ig-film-outline{outline:1px solid var(--ig-blue);outline-offset:6px;border-radius:6px;box-shadow:0 0 0 6px var(--ig-bg),0 7px 22px #1836741f}
.ig-film-outline>header,.ig-film-strip{position:absolute;left:-7px;right:-7px;display:flex;align-items:center;gap:6px;background:var(--ig-bg);border:1px solid var(--ig-blue);padding:6px}
.ig-film-outline>header{bottom:100%;border-bottom:0;border-radius:11px 11px 0 0;color:var(--ig-fg);font-size:11px;line-height:17px;white-space:nowrap}
.ig-film-outline>header strong{overflow:hidden;text-overflow:ellipsis;flex:1}.ig-film-outline>header span{color:var(--ig-fg-2);font-size:10px}
.ig-film-strip{top:100%;border-top:0;border-radius:0 0 11px 11px;overflow:auto;scrollbar-width:thin;pointer-events:auto;box-shadow:0 10px 16px #1b3e7512}
.ig-film-strip button{flex:1 0 72px;position:relative;height:52px;border-radius:6px;overflow:hidden;background:#1b2435;isolation:isolate;padding:0;color:white}
.ig-film-strip button:hover{background:#24334d}
.ig-film-strip button[data-connected=true]::after{content:'';position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:#10aa90;border:1px solid white}
.dsh-ig-tl-canvas:has(.ig-film-outline>header) .tlui-video__toolbar{translate:0 -35px}
.ig-film-strip button[aria-pressed=true]{outline:2px solid var(--ig-blue);outline-offset:1px}
.ig-film-strip canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.ig-film-strip span{align-self:flex-end;width:100%;padding:10px 0 3px;background:linear-gradient(transparent,#0a1226bf);color:white;font-size:10px;font-variant-numeric:tabular-nums}
.ig-film-source{border-radius:5px;outline:1px solid var(--ig-line);outline-offset:5px;box-shadow:0 0 0 5px var(--ig-bg),0 4px 12px #1733711c}
.ig-film-source>span{position:absolute;white-space:nowrap;left:-5px;right:-5px;top:100%;padding:6px 0;border-radius:0 0 8px 8px;background:var(--ig-bg);box-shadow:0 5px 12px #15306814;color:var(--ig-fg-2);font-size:10px;text-align:center;overflow:hidden;text-overflow:ellipsis}
.ig-film-source[data-linked=true]{outline-color:var(--ig-link)}
.ig-film-source[data-linked=true]>span{background:var(--ig-link);color:white}
.ig-film-inlet,.ig-film-source .ig-film-port{position:absolute;top:50%;border:2px solid var(--ig-bg);transform:translate(-50%,-50%);border-radius:50%;background:var(--ig-link);color:white;box-shadow:0 1px 5px #092d433d}
.ig-film-inlet{left:-6px;width:11px;height:11px}
.ig-film-source .ig-film-port{width:24px;height:24px;pointer-events:auto;cursor:crosshair;touch-action:none;padding:0}
.ig-film-source .ig-film-port:hover,.ig-film-port:focus-visible{background:#087162;box-shadow:0 0 0 5px #10ac9029}
.ig-film-wire{position:absolute;inset:0;color:var(--ig-link);fill:currentColor}.ig-film-wire path{stroke:currentColor;fill:none;stroke-width:2.5}
.ig-film-target{display:none;position:absolute;inset:0;align-items:center;justify-content:center;background:#103e42aa;color:#fff;font-size:13px;font-weight:600}
.ig-film-layer[data-linking=hit] .ig-film-target,[data-ig-over-film] .ig-film-target{display:flex}
.dsh-ig-shot-drop{border-style:dashed;transition:border-color .15s,background .15s}.dsh-ig-shot-drop>div{flex:1;display:flex;flex-direction:column;min-width:0;gap:3px}
.dsh-ig-shot-drop.is-linked,[data-ig-over-film] .dsh-ig-shot-drop{border-color:#10aa90;background:#10aa9012;border-style:solid}
.dsh-ig-shot-drop.is-linked button{padding:6px}
.dsh-ig-shot-sources .ig-use-previous{color:var(--ig-blue);font-size:11px;justify-content:flex-start;padding:6px 0}
.dsh-ig-shot-inspector .dsh-ig-shot-primary{background:#315ee6;color:white}.dsh-ig-shot-inspector .dsh-ig-shot-primary:hover{background:#254bc5}
.dsh-ig-shot-inspector .dsh-ig-shot-review{border:1px solid var(--ig-line)}
.dsh-ig-shot-inspector button:disabled{opacity:.55;cursor:wait}
@container (min-width:761px){.dsh-ig-tl-canvas:has(.dsh-ig-shot-inspector)>.tl-container{width:calc(100% - 288px)}.dsh-ig-media-actions .dsh-ig-shot-inspector{box-sizing:border-box;top:0;right:0;width:288px;height:100%;max-height:100%;border:0;border-left:1px solid var(--ig-line);border-radius:0;box-shadow:none;background:var(--ig-bg)}.dsh-ig-media-actions:has(.dsh-ig-shot-inspector){margin-right:288px}}
.dsh-ig-media-actions .ig-media-shots button.is-active{background:rgba(47,100,245,.1);color:var(--ig-blue);box-shadow:inset 0 0 0 1px var(--ig-blue)}
@container (max-width:760px){
  .dsh-ig-media-actions:has(.dsh-ig-shot-inspector){display:contents}
  .dsh-ig-media-actions:has(.dsh-ig-shot-inspector)>div,.dsh-ig-media-actions>[role=alert]{order:-1;flex:none;gap:6px;font-size:11px}
  .dsh-ig-shot-inspector{position:relative;top:auto;right:auto;width:auto;max-height:42%;flex:none;margin:0;border-radius:0;box-shadow:none;backdrop-filter:none}
  .dsh-ig-shot-inspector-head{display:none}
  .dsh-ig-tl-canvas:has(.dsh-ig-shot-inspector)>.tl-container{min-height:180px}
  .dsh-ig-media-actions:has(.dsh-ig-shot-inspector)~.dsh-ig-canvas-sync-status[data-phase=ready]{display:none}
}
`
