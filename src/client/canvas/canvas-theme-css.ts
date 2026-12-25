/**
 * DSH theme & chrome styles for the React Flow + perfect-freehand canvas.
 */
export const CANVAS_THEME_CSS = `
.dsh-ig-rf-canvas{
  position:relative;
  flex:1 1 0;
  height:0;
  min-height:0;
  overflow:hidden;
  isolation:isolate;
  background:var(--dsh-ig-bg,#f8fafc);
}
.dsh-ig-page-in-sidebar .dsh-ig-rf-canvas{min-height:280px}
.dsh-ig-rf-canvas .react-flow__attribution{display:none}
.dsh-ig-rf-canvas .react-flow__pane{cursor:default}
.dsh-ig-rf-canvas[data-tool="hand"] .react-flow__pane{cursor:grab}
.dsh-ig-rf-canvas[data-tool="hand"] .react-flow__pane.dragging{cursor:grabbing}
.dsh-ig-rf-canvas[data-tool="draw"] .react-flow__pane,
.dsh-ig-rf-canvas[data-tool="rect"] .react-flow__pane{cursor:crosshair}
.dsh-ig-rf-canvas[data-tool="eraser"] .react-flow__pane{cursor:cell}

/* Floating vertical toolbar (Figma-style left dock) */
.dsh-ig-rf-toolbar{
  position:absolute;
  left:12px;
  top:50%;
  transform:translateY(-50%);
  z-index:20;
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:4px;
  padding:6px;
  border-radius:12px;
  background:var(--dsh-ig-surface,#ffffff);
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.12));
  box-shadow:0 6px 20px rgba(15,23,42,0.12);
}
.dsh-ig-rf-toolbar button{
  position:relative;
  width:36px;
  height:36px;
  padding:0 3px 4px 0;
  box-sizing:border-box;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  border:none;
  border-radius:8px;
  background:transparent;
  color:var(--dsh-ig-text,#1e293b);
  cursor:pointer;
  transition:background .12s,color .12s;
}
.dsh-ig-rf-kbd{
  position:absolute;
  right:3px;
  bottom:2px;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:8.5px;
  font-weight:600;
  line-height:1;
  letter-spacing:-0.03em;
  color:var(--dsh-ig-muted,#64748b);
  opacity:.78;
  pointer-events:none;
  user-select:none;
}
.dsh-ig-rf-toolbar button:hover:not(:disabled){background:var(--dsh-ig-hover,rgba(15,23,42,0.06))}
.dsh-ig-rf-toolbar button.is-active{
  background:var(--dsh-ig-accent,#4f6ef7);
  color:#fff;
}
.dsh-ig-rf-toolbar button.is-active .dsh-ig-rf-kbd{
  color:rgba(255,255,255,0.88);
  opacity:1;
}
.dsh-ig-rf-toolbar button:disabled{opacity:.4;cursor:not-allowed}
.dsh-ig-rf-toolbar-sep{width:20px;height:1px;background:var(--dsh-ig-border,rgba(15,23,42,0.1));margin:2px 0}

/* Compact style bar for drawing / framing */
.dsh-ig-rf-stylebar{
  position:absolute;
  left:68px;
  top:12px;
  z-index:20;
  display:flex;
  align-items:center;
  gap:6px;
  padding:5px 10px;
  border-radius:10px;
  background:var(--dsh-ig-surface,#ffffff);
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.12));
  box-shadow:0 4px 14px rgba(15,23,42,0.1);
}
.dsh-ig-rf-swatch{
  width:18px;
  height:18px;
  border-radius:999px;
  border:2px solid rgba(15,23,42,0.18);
  padding:0;
  cursor:pointer;
  transition:transform .1s;
}
.dsh-ig-rf-swatch.is-active{
  border-color:#4f6ef7;
  transform:scale(1.15);
  box-shadow:0 0 0 2px rgba(79,110,247,0.28);
}
.dsh-ig-rf-size-btn{
  border:1px solid transparent;
  background:transparent;
  color:var(--dsh-ig-text,#1e293b);
  border-radius:6px;
  padding:2px 6px;
  font-size:11px;
  font-weight:600;
  cursor:pointer;
}
.dsh-ig-rf-size-btn.is-active{
  background:rgba(79,110,247,0.14);
  color:#4f6ef7;
  border-color:rgba(79,110,247,0.35);
}

/* Pointer overlay for drawing / rect / eraser modes */
.dsh-ig-rf-draw-overlay{
  position:absolute;
  inset:0;
  z-index:12;
  touch-action:none;
}
.dsh-ig-rf-canvas[data-tool="draw"] .dsh-ig-rf-draw-overlay,
.dsh-ig-rf-canvas[data-tool="rect"] .dsh-ig-rf-draw-overlay{cursor:crosshair}
.dsh-ig-rf-canvas[data-tool="eraser"] .dsh-ig-rf-draw-overlay{cursor:cell}
.dsh-ig-rf-draw-preview{width:100%;height:100%;pointer-events:none;overflow:visible}

/* Nodes */
.dsh-ig-rf-node{width:100%;height:100%;position:relative;box-sizing:border-box}
.dsh-ig-rf-image-node{
  border-radius:8px;
  overflow:visible;
  box-shadow:0 2px 10px rgba(15,23,42,0.12);
}
.dsh-ig-rf-image-node img{
  width:100%;
  height:100%;
  object-fit:contain;
  display:block;
  border-radius:8px;
  user-select:none;
  pointer-events:none;
}
.dsh-ig-rf-image-placeholder{
  width:100%;
  height:100%;
  display:flex;
  align-items:center;
  justify-content:center;
  font-size:12px;
  color:var(--dsh-ig-muted,#64748b);
  background:var(--dsh-ig-surface-alt,#f1f5f9);
  border-radius:8px;
}
.dsh-ig-rf-image-pending{
  width:100%;
  height:100%;
  box-sizing:border-box;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:10px;
  padding:14px;
  border-radius:8px;
  border:1.5px dashed rgba(79,110,247,0.55);
  background:linear-gradient(135deg,rgba(79,110,247,0.08),rgba(99,102,241,0.04));
  color:var(--dsh-ig-text,#1e293b);
  font-size:12px;
  text-align:center;
  animation:dshIgPendingPulse 1.8s ease-in-out infinite;
}
.dsh-ig-rf-image-pending.is-error{
  animation:none;
  border-style:solid;
  border-color:rgba(239,68,68,0.55);
  background:rgba(239,68,68,0.06);
  color:#b91c1c;
}
.dsh-ig-rf-image-pending-err{
  max-width:100%;
  font-size:11.5px;
  line-height:1.45;
  display:-webkit-box;
  -webkit-line-clamp:4;
  -webkit-box-orient:vertical;
  overflow:hidden;
  word-break:break-word;
}
.dsh-ig-rf-image-pending button{
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.18));
  background:var(--dsh-ig-surface,#ffffff);
  color:var(--dsh-ig-text,#1e293b);
  border-radius:6px;
  padding:3px 11px;
  font-size:11.5px;
  cursor:pointer;
}
.dsh-ig-rf-image-pending button:hover{border-color:#4f6ef7;color:#4f6ef7}
@keyframes dshIgPendingPulse{0%,100%{opacity:1}50%{opacity:.78}}
.dsh-ig-rf-handle{
  width:8px!important;
  height:8px!important;
  opacity:0;
  background:#4f6ef7!important;
  border:2px solid #fff!important;
  transition:opacity .12s;
}
.dsh-ig-rf-image-node:hover .dsh-ig-rf-handle,
.dsh-ig-rf-image-node.is-selected .dsh-ig-rf-handle{opacity:.9}
.dsh-ig-rf-resizer-line{border-color:#4f6ef7!important}
.dsh-ig-rf-resizer-handle{
  width:8px!important;
  height:8px!important;
  border-radius:2px!important;
  background:#fff!important;
  border:1.5px solid #4f6ef7!important;
}

.dsh-ig-rf-node-actions{
  position:absolute;
  left:50%;
  top:calc(100% + 8px);
  transform:translateX(-50%);
  display:flex;
  align-items:center;
  gap:4px;
  padding:4px 6px;
  border-radius:9px;
  background:var(--dsh-ig-surface,#fff);
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.12));
  box-shadow:0 6px 16px rgba(15,23,42,0.14);
  white-space:nowrap;
  z-index:30;
}
.dsh-ig-rf-node-actions button{
  display:inline-flex;
  align-items:center;
  gap:4px;
  border:none;
  background:transparent;
  color:var(--dsh-ig-text,#1e293b);
  padding:4px 7px;
  border-radius:6px;
  font-size:12px;
  cursor:pointer;
}
.dsh-ig-rf-node-actions button:hover:not(:disabled){background:var(--dsh-ig-hover,rgba(15,23,42,0.07))}
.dsh-ig-rf-node-actions button:disabled{opacity:.42;cursor:not-allowed}
.dsh-ig-rf-actions-sep{width:1px;height:14px;background:var(--dsh-ig-border,rgba(15,23,42,0.14));margin:0 2px;flex-shrink:0}

.dsh-ig-rf-lineage-edge .react-flow__edge-path{stroke:#4f6ef7;stroke-width:2}
.dsh-ig-rf-lineage-edge.is-pending .react-flow__edge-path{stroke-dasharray:6 4;opacity:.85}
.dsh-ig-rf-lineage-edge.selected .react-flow__edge-path{stroke:#2563eb;stroke-width:2.5}
.dsh-ig-rf-canvas .react-flow__edge-textbg{fill:var(--dsh-ig-surface,#ffffff);stroke:var(--dsh-ig-border,rgba(15,23,42,0.12));stroke-width:1}
.dsh-ig-rf-canvas .react-flow__edge-text{fill:var(--dsh-ig-text,#1e293b);font-size:11px;font-weight:500}

.dsh-ig-rf-draw-node{background:transparent;overflow:visible}
.dsh-ig-rf-draw-svg{width:100%;height:100%;display:block;overflow:visible;pointer-events:none}

.dsh-ig-rf-note-node{
  border-radius:10px;
  padding:10px 12px;
  border:1px solid rgba(217,119,6,0.28);
  box-shadow:0 3px 10px rgba(15,23,42,0.1);
  color:#1e293b;
  font-size:13px;
  line-height:1.45;
  overflow:hidden;
}
.dsh-ig-rf-note-text{width:100%;height:100%;white-space:pre-wrap;word-break:break-word;overflow:auto}
.dsh-ig-rf-note-text.is-empty{color:#92400e;opacity:.65}
.dsh-ig-rf-note-textarea{
  width:100%;
  height:100%;
  border:none;
  outline:none;
  resize:none;
  background:transparent;
  color:#1e293b;
  font:inherit;
  line-height:inherit;
}

.dsh-ig-rf-geo-node{background:transparent}
.dsh-ig-rf-geo-box{
  width:100%;
  height:100%;
  box-sizing:border-box;
  border-style:solid;
  border-radius:6px;
  background:transparent;
  padding:6px;
  font-size:12px;
}
.dsh-ig-rf-geo-box.is-ellipse{border-radius:50%}

/* Erase / local redraw modal overlay */
.dsh-ig-rf-erase-backdrop{
  position:absolute;
  inset:0;
  z-index:50;
  background:rgba(15,23,42,0.58);
  backdrop-filter:blur(3px);
  display:flex;
  align-items:center;
  justify-content:center;
  padding:20px;
}
.dsh-ig-rf-erase-stage{
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:12px;
  max-width:100%;
  max-height:100%;
}
.dsh-ig-rf-erase-canvas-wrap{
  position:relative;
  display:inline-flex;
  max-width:min(86vw,960px);
  max-height:calc(100vh - 220px);
  border-radius:10px;
  overflow:hidden;
  background:#0f172a;
  box-shadow:0 16px 40px rgba(0,0,0,0.35);
}
.dsh-ig-rf-erase-canvas-wrap img{
  display:block;
  max-width:min(86vw,960px);
  max-height:calc(100vh - 220px);
  width:auto;
  height:auto;
  user-select:none;
}
.dsh-ig-rf-erase-svg{
  position:absolute;
  inset:0;
  width:100%;
  height:100%;
  cursor:crosshair;
  touch-action:none;
}
.dsh-ig-rf-erase-running{
  position:absolute;
  inset:0;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:10px;
  background:rgba(15,23,42,0.52);
  color:#fff;
  font-size:13px;
}
.dsh-ig-rf-erase-running button{
  border:1px solid rgba(255,255,255,0.4);
  background:rgba(15,23,42,0.6);
  color:#fff;
  border-radius:6px;
  padding:4px 12px;
  cursor:pointer;
}
.dsh-ig-rf-erase-panel{position:static!important;transform:none!important}
.dsh-ig-rf-erase-panel .dsh-ig-canvas-erase-input{min-width:180px}

/* Status pill */
.dsh-ig-canvas-sync-status{
  position:absolute;
  right:12px;
  bottom:12px;
  z-index:20;
  display:flex;
  align-items:center;
  gap:8px;
  padding:5px 10px;
  border-radius:8px;
  font-size:12px;
  background:var(--dsh-ig-surface,#fff);
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.12));
  box-shadow:0 4px 12px rgba(15,23,42,0.08);
  color:var(--dsh-ig-text,#334155);
}
.dsh-ig-canvas-sync-status[data-phase="error"]{border-color:#ef4444;color:#b91c1c}
.dsh-ig-canvas-sync-status button{
  border:1px solid currentColor;
  background:transparent;
  color:inherit;
  border-radius:5px;
  padding:1px 7px;
  font-size:11px;
  cursor:pointer;
}

/* Dark theme adjustments */
@media(prefers-color-scheme:dark){
  .dsh-ig-rf-canvas{background:#0b1120}
  .dsh-ig-rf-toolbar,.dsh-ig-rf-stylebar,.dsh-ig-rf-node-actions,.dsh-ig-canvas-sync-status{
    background:#1e293b;
    border-color:rgba(148,163,184,0.2);
    color:#e2e8f0;
  }
  .dsh-ig-rf-toolbar button,.dsh-ig-rf-size-btn,.dsh-ig-rf-node-actions button{color:#e2e8f0}
  .dsh-ig-rf-kbd{color:#94a3b8}
  .dsh-ig-rf-canvas .react-flow__edge-textbg{fill:#1e293b;stroke:rgba(148,163,184,0.28)}
  .dsh-ig-rf-canvas .react-flow__edge-text{fill:#e2e8f0}
  .dsh-ig-rf-image-pending{color:#e2e8f0;background:rgba(79,110,247,0.14)}
  .dsh-ig-rf-image-pending.is-error{color:#fca5a5;background:rgba(239,68,68,0.14)}
  .dsh-ig-rf-image-pending button{background:#1e293b;color:#e2e8f0;border-color:rgba(148,163,184,0.3)}
  .dsh-ig-rf-toolbar button:hover:not(:disabled),.dsh-ig-rf-node-actions button:hover:not(:disabled){background:rgba(148,163,184,0.14)}
}
`
