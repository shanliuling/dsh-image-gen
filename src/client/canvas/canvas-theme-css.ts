/**
 * DSH theme & chrome styles for the React Flow + perfect-freehand canvas.
 */
import { CANVAS_CREATE_CSS } from './canvas-create-css.js'

export const CANVAS_THEME_CSS = `
${CANVAS_CREATE_CSS}
.dsh-ig-rf-canvas{
  --dsh-ig-bg:var(--ig-stage);
  --dsh-ig-surface:var(--ig-surface);
  --dsh-ig-text:var(--ig-ink);
  --dsh-ig-muted:var(--ig-muted);
  --dsh-ig-border:var(--ig-rule);
  --dsh-ig-hover:color-mix(in srgb,var(--ig-ink) 7%,transparent);
  --dsh-ig-accent:#345bdf;
  container:ig-canvas / size;
  position:relative;
  flex:1 1 0;
  height:0;
  min-height:0;
  overflow:hidden;
  isolation:isolate;
  background:var(--dsh-ig-bg,#f8fafc);
}
.is-infinite .dsh-ig-rf-canvas{min-height:0}
.dsh-ig-rf-canvas .react-flow__attribution{display:none}
/* Reuse the scaled viewport only during a pinch. Repaint at the final zoom for crisp text. */
.dsh-ig-rf-canvas[data-pinching] .react-flow__viewport{will-change:transform}
.dsh-ig-rf-canvas[data-pinching] .dsh-ig-rf-section-header{backdrop-filter:none}
.dsh-ig-rf-canvas .react-flow__pane{cursor:default}
.dsh-ig-rf-canvas[data-tool="hand"] .react-flow__pane{cursor:grab}
.dsh-ig-rf-canvas[data-tool="hand"] .react-flow__pane.dragging{cursor:grabbing}
.dsh-ig-rf-canvas[data-tool="draw"] .react-flow__pane,
.dsh-ig-rf-canvas[data-tool="rect"] .react-flow__pane{cursor:crosshair}
.dsh-ig-rf-canvas[data-tool="eraser"] .react-flow__pane{cursor:cell}

/* A single horizontal dock keeps the canvas full width. */
.dsh-ig-rf-toolbar{
  position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:26;
  display:flex;align-items:center;gap:3px;padding:5px;
  border-radius:20px;max-width:calc(100% - 16px);width:max-content;
  overflow-x:auto;scrollbar-width:thin;overscroll-behavior:contain
}
.dsh-ig-rf-toolbar button{
  flex:none;position:relative;width:34px;height:34px;padding:0;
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
.dsh-ig-rf-kbd{display:none}
.dsh-ig-rf-toolbar button svg{width:17px;height:17px}
.dsh-ig-rf-toolbar .dsh-ig-rf-add{background:var(--dsh-ig-hover);border-radius:50%}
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
.dsh-ig-rf-toolbar-sep{flex:none;width:1px;height:18px;background:var(--dsh-ig-border,rgba(15,23,42,0.1));margin:2px 0}

/* Compact style bar for drawing / framing */
.dsh-ig-rf-stylebar{
  position:absolute;
  left:50%;transform:translateX(-50%);max-width:calc(100% - 12px);flex-wrap:wrap;
  top:60px;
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
  width:12px!important;
  height:12px!important;
  left:-6px!important;
  opacity:0;
  background:#4f6ef7!important;
  border:2px solid #fff!important;
  transition:opacity .12s,transform .12s,box-shadow .12s;
}
.dsh-ig-rf-canvas[data-connecting="true"] .react-flow__handle.target{
  opacity:1!important;
  width:16px!important;
  height:16px!important;
  left:-8px!important;
  background:#4f6ef7!important;
  box-shadow:0 0 0 4px rgba(79,110,247,0.28);
}
.dsh-ig-rf-handle.is-plus{
  width:20px!important;
  height:20px!important;
  left:auto!important;
  border-radius:999px!important;
  right:-10px!important;
  background:#4f6ef7!important;
  border:2px solid #fff!important;
  box-shadow:0 2px 8px rgba(79,110,247,0.38);
  display:flex!important;
  align-items:center;
  justify-content:center;
}
.dsh-ig-rf-handle.is-plus::after{
  content:'+';
  color:#fff;
  font-size:14px;
  font-weight:700;
  line-height:1;
  pointer-events:none;
}
.dsh-ig-rf-handle.is-plus:hover{transform:translate(0,-50%) scale(1.16)!important}
.dsh-ig-rf-image-node:hover .dsh-ig-rf-handle,
.dsh-ig-rf-image-node.is-selected .dsh-ig-rf-handle,
.dsh-ig-rf-video-node:hover .dsh-ig-rf-handle,
.dsh-ig-rf-video-node.is-selected .dsh-ig-rf-handle,
.dsh-ig-rf-prompt-node:hover .dsh-ig-rf-handle,
.dsh-ig-rf-prompt-node.is-selected .dsh-ig-rf-handle{opacity:1}
.dsh-ig-rf-resizer-line{border-color:#4f6ef7!important}
.dsh-ig-rf-resizer-handle{
  width:8px!important;
  height:8px!important;
  border-radius:2px!important;
  background:#fff!important;
  border:1.5px solid #4f6ef7!important;
}

/* Floating top meta labels (borderless TapNow / Flora style) */
.dsh-ig-rf-node-meta{
  position:absolute;
  left:0;
  right:0;
  bottom:calc(100% + 6px);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  pointer-events:none;
  font-size:11.5px;
  line-height:1.25;
}
.dsh-ig-rf-node-meta-left{
  display:inline-flex;
  align-items:center;
  gap:4px;
  max-width:74%;
  padding:2px 2px;
  color:var(--dsh-ig-muted,#64748b);
  white-space:nowrap;
  overflow:hidden;
  pointer-events:auto;
  cursor:grab;
}
.dsh-ig-rf-node-meta-left:hover{color:var(--dsh-ig-text,#1e293b)}
.dsh-ig-rf-node-meta-left:active{cursor:grabbing}
.dsh-ig-workbench-toast.is-canvas{top:68px;bottom:auto;z-index:60}
.dsh-ig-rf-node-title{overflow:hidden;text-overflow:ellipsis;font-weight:500}
.dsh-ig-rf-node-spec{opacity:.72;font-variant-numeric:tabular-nums}
.dsh-ig-rf-node-meta-right{display:inline-flex;align-items:center;gap:6px;pointer-events:auto}
.dsh-ig-rf-stale-badge{
  display:inline-flex;
  align-items:center;
  gap:4px;
  color:var(--igx-fg);
  font-weight:500;
  font-size:11px;
}
.dsh-ig-rf-stale-dot{
  width:6px;
  height:6px;
  border-radius:999px;
  background:#f59e0b;
  display:inline-block;
  flex-shrink:0;
}
.dsh-ig-rf-version-pills{
  display:inline-flex;
  align-items:center;
  gap:2px;
  padding:1px 2px;
  border-radius:999px;
  background:rgba(15,23,42,0.06);
}
.dsh-ig-rf-version-pills button{
  border:none;
  background:transparent;
  color:var(--dsh-ig-muted,#64748b);
  font-size:10px;
  font-weight:600;
  padding:1px 6px;
  border-radius:999px;
  cursor:pointer;
}
.dsh-ig-rf-version-pills button.is-active{background:#0f172a;color:#fff}

.dsh-ig-rf-node-actions{
  display:flex;align-items:center;gap:2px;padding:4px;
  width:max-content;max-width:calc(100cqw - 16px);overflow-x:auto;scrollbar-width:thin;
  border-radius:12px;white-space:nowrap;animation:dshIgToolsIn .13s var(--ig-ease)
}
.dsh-ig-rf-node-actions>*{flex:none}
.dsh-ig-rf-node-actions :is(button,a) svg{width:15px;height:15px}
.dsh-ig-rf-node-actions :is(button,a){min-height:32px;min-width:32px;justify-content:center}
@keyframes dshIgToolsIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
.dsh-ig-rf-node-actions button,
.dsh-ig-rf-action-link{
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
  text-decoration:none;
}
.dsh-ig-rf-node-actions button:hover:not(:disabled),
.dsh-ig-rf-action-link:hover{background:var(--dsh-ig-hover,rgba(15,23,42,0.07))}
.dsh-ig-rf-node-actions button:disabled{opacity:.42;cursor:not-allowed}
.dsh-ig-rf-actions-sep{width:1px;height:14px;background:var(--dsh-ig-border,rgba(15,23,42,0.14));margin:0 2px;flex-shrink:0}

/* Image draft & generating overlay */
.dsh-ig-rf-image-draft{
  width:100%;
  height:100%;
  box-sizing:border-box;
  border-radius:10px;
  border:1.5px dashed var(--dsh-ig-border,rgba(15,23,42,0.22));
  background:var(--dsh-ig-surface-alt,#f1f5f9);
  color:var(--dsh-ig-muted,#64748b);
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:8px;
  padding:14px;
  text-align:center;
  font-size:12px;
  line-height:1.4;
}
.dsh-ig-rf-image-gen-overlay{
  position:absolute;
  inset:0;
  border-radius:8px;
  background:rgba(15,23,42,0.58);
  backdrop-filter:blur(2px);
  color:#fff;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:8px;
  font-size:12px;
}
.dsh-ig-rf-image-gen-error{
  position:absolute;
  left:8px;
  right:8px;
  bottom:8px;
  padding:4px 8px;
  border-radius:6px;
  background:rgba(185,28,28,0.9);
  color:#fff;
  font-size:11px;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}

/* Unified VideoNode */
.dsh-ig-rf-video-node{
  border-radius:14px;
  background:#0f172a;
  box-shadow:0 8px 28px rgba(15,23,42,0.16);
}
.dsh-ig-rf-video-node.is-selected .dsh-ig-rf-video-stage{box-shadow:0 0 0 2px #4f6ef7}
.dsh-ig-rf-video-stage{
  width:100%;
  height:100%;
  border-radius:14px;
  overflow:hidden;
  position:relative;
  background:#0f172a;
  color:#e2e8f0;
  display:flex;
  align-items:center;
  justify-content:center;
}
.dsh-ig-rf-video-el{width:100%;height:100%;object-fit:cover;display:block;background:#0f172a}
.dsh-ig-rf-video-play-pill,
button.dsh-ig-rf-video-play-pill:enabled{
  position:absolute;
  left:10px;
  bottom:10px;
  display:inline-flex;
  align-items:center;
  gap:5px;
  padding:4px 10px;
  border:none;
  border-radius:999px;
  background:rgba(15,23,42,0.62);
  backdrop-filter:blur(8px);
  color:#fff;
  font-size:11px;
  font-weight:600;
  font-variant-numeric:tabular-nums;
  cursor:pointer;
  transition:transform .12s,background .12s;
}
.dsh-ig-rf-video-play-pill:hover{background:rgba(15,23,42,0.85);transform:scale(1.04)}
.dsh-ig-rf-video-progress{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.dsh-ig-rf-video-backdrop{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.28;filter:blur(3px)}
.dsh-ig-rf-video-progress-inner{
  position:relative;
  z-index:1;
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:8px;
  padding:16px;
  width:80%;
  text-align:center;
  font-size:12px;
}
.dsh-ig-rf-video-timer{font-variant-numeric:tabular-nums;color:#94a3b8;font-size:11px}
.dsh-ig-rf-progress-track{width:100%;height:4px;border-radius:999px;background:rgba(255,255,255,0.2);overflow:hidden}
.dsh-ig-rf-progress-fill{height:100%;border-radius:999px;background:#60a5fa;transition:width .35s ease}
.dsh-ig-rf-video-error{
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:8px;
  padding:14px;
  text-align:center;
  color:#fca5a5;
  font-size:12px;
}
.dsh-ig-rf-video-error-text{
  display:-webkit-box;
  -webkit-line-clamp:3;
  -webkit-box-orient:vertical;
  overflow:hidden;
  word-break:break-word;
}
.dsh-ig-rf-video-error button{
  display:inline-flex;
  align-items:center;
  gap:5px;
  border:1px solid rgba(255,255,255,0.28);
  background:rgba(79,110,247,0.85);
  color:#fff;
  border-radius:7px;
  padding:4px 10px;
  font-size:11.5px;
  cursor:pointer;
}
.dsh-ig-rf-video-idle{
  position:relative;
  width:100%;
  height:100%;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  background:linear-gradient(145deg,#1e293b,#0f172a);
}
.dsh-ig-rf-video-frames-preview{width:100%;height:100%;display:flex;gap:2px}
.dsh-ig-rf-video-frame-slot{position:relative;flex:1 1 0;height:100%;overflow:hidden}
.dsh-ig-rf-video-frame-slot img{width:100%;height:100%;object-fit:cover;opacity:.82}
.dsh-ig-rf-video-frame-slot span{
  position:absolute;
  left:6px;
  top:6px;
  padding:1px 6px;
  border-radius:5px;
  background:rgba(15,23,42,0.72);
  color:#fff;
  font-size:10px;
  font-weight:600;
}
.dsh-ig-rf-video-empty-icon{color:#64748b;margin-bottom:6px}
.dsh-ig-rf-video-idle-caption{
  position:absolute;
  left:10px;
  right:10px;
  bottom:10px;
  padding:5px 9px;
  border-radius:8px;
  background:rgba(15,23,42,0.76);
  backdrop-filter:blur(4px);
  color:#e2e8f0;
  font-size:11.5px;
  line-height:1.35;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
  text-align:center;
}

/* Modern white Character / Style Card (replaces yellow sticky-note feel) */
.dsh-ig-rf-prompt-node{
  display:flex;
  flex-direction:column;
  gap:8px;
  border-radius:14px;
  padding:10px;
  background:#ffffff;
  border:1px solid rgba(15,23,42,0.1);
  box-shadow:0 6px 24px rgba(15,23,42,0.08);
  color:#1e293b;
  overflow:visible;
}
.dsh-ig-rf-prompt-node.is-selected{border-color:#4f6ef7;box-shadow:0 0 0 2px rgba(79,110,247,0.2),0 10px 28px rgba(15,23,42,0.12)}
.dsh-ig-rf-prompt-node.is-drag-over{border-color:#4f6ef7;border-style:dashed;box-shadow:0 0 0 3px rgba(79,110,247,0.22)}
.dsh-ig-rf-prompt-badge{
  padding:1px 6px;
  border-radius:999px;
  background:rgba(15,23,42,0.06);
  color:var(--dsh-ig-muted,#64748b);
  font-size:10px;
  font-weight:600;
}
.dsh-ig-rf-prompt-media{
  position:relative;
  width:100%;
  height:108px;
  border-radius:10px;
  overflow:hidden;
  background:#f1f5f9;
  flex-shrink:0;
}
.dsh-ig-rf-prompt-media img{width:100%;height:100%;object-fit:cover;display:block}
.dsh-ig-rf-prompt-media-actions{
  position:absolute;
  top:6px;
  right:6px;
  display:flex;
  gap:4px;
  opacity:0;
  transition:opacity .12s;
}
.dsh-ig-rf-prompt-media:hover .dsh-ig-rf-prompt-media-actions,
.dsh-ig-rf-prompt-node.is-selected .dsh-ig-rf-prompt-media-actions{opacity:1}
.dsh-ig-rf-prompt-media-actions button{
  width:22px;
  height:22px;
  border-radius:6px;
  border:none;
  background:rgba(15,23,42,0.68);
  color:#fff;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  cursor:pointer;
}
.dsh-ig-rf-prompt-media-actions button:hover{background:rgba(15,23,42,0.9)}
.dsh-ig-rf-prompt-upload{
  width:100%;
  height:76px;
  box-sizing:border-box;
  border-radius:10px;
  border:1px dashed rgba(15,23,42,0.16);
  background:#f8fafc;
  color:#64748b;
  font-size:12px;
  font-weight:500;
  white-space:nowrap;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:6px;
  cursor:pointer;
  flex-shrink:0;
  transition:background .12s,border-color .12s,color .12s;
}
.dsh-ig-rf-prompt-upload:hover{background:#f1f5f9;border-color:rgba(15,23,42,0.3);color:#1e293b}
.dsh-ig-rf-prompt-body{
  flex:1 1 0;
  min-height:0;
  font-size:12px;
  line-height:1.5;
  color:#334155;
  white-space:pre-wrap;
  word-break:break-word;
  overflow:auto;
  padding:0 2px;
}
.dsh-ig-rf-prompt-body.is-empty{color:#94a3b8}
.dsh-ig-rf-prompt-textarea{
  flex:1 1 0;
  min-height:0;
  width:100%;
  border:none;
  outline:none;
  resize:none;
  background:transparent;
  color:#1e293b;
  font:inherit;
  font-size:12px;
  line-height:1.5;
  padding:0 2px;
}

/* Smooth Bezier workflow edges with Focus-Reveal */
.dsh-ig-rf-lineage-edge .react-flow__edge-path{stroke:#4f6ef7;stroke-width:2}
.dsh-ig-rf-lineage-edge.is-workflow .react-flow__edge-path{
  stroke:rgba(148,163,184,0.68);
  stroke-width:1.5;
  transition:stroke .18s,stroke-width .18s,opacity .18s;
}
.dsh-ig-rf-lineage-edge.is-workflow.is-focus-active .react-flow__edge-path{
  stroke:#4f6ef7;
  stroke-width:2.2;
}
.dsh-ig-rf-lineage-edge.is-workflow.is-tail.is-focus-active .react-flow__edge-path{stroke:#10b981}
.dsh-ig-rf-lineage-edge.is-workflow.is-last.is-focus-active .react-flow__edge-path{stroke:#7c3aed}
.dsh-ig-rf-lineage-edge.is-workflow.is-style .react-flow__edge-path{stroke-dasharray:5 4}
.dsh-ig-rf-lineage-edge.is-workflow.is-style.is-focus-active .react-flow__edge-path{stroke:#d97706;stroke-width:1.8}
.dsh-ig-rf-lineage-edge.is-hidden-style{opacity:0!important;pointer-events:none!important}
.dsh-ig-rf-lineage-edge.is-pending .react-flow__edge-path{stroke-dasharray:6 4;opacity:.85}
.dsh-ig-rf-lineage-edge.selected .react-flow__edge-path{stroke:#2563eb;stroke-width:2.5}
.dsh-ig-rf-canvas .react-flow__edge-textbg{fill:var(--dsh-ig-surface,#ffffff);stroke:var(--dsh-ig-border,rgba(15,23,42,0.12));stroke-width:1}
.dsh-ig-rf-canvas .react-flow__edge-text{fill:var(--dsh-ig-text,#1e293b);font-size:11px;font-weight:500}

/* Top-center multi-select pill */
.dsh-ig-rf-multi-pill{
  position:absolute;
  top:60px;
  left:50%;
  max-width:calc(100% - 20px);
  overflow-x:auto;
  scrollbar-width:thin;
  white-space:nowrap;
  transform:translateX(-50%);
  z-index:25;
  display:flex;
  align-items:center;
  gap:10px;
  padding:6px 8px 6px 14px;
  border-radius:999px;
  background:rgba(15,23,42,0.92);
  color:#f8fafc;
  font-size:12.5px;
  font-weight:500;
  box-shadow:0 8px 24px rgba(15,23,42,0.28);
  backdrop-filter:blur(8px);
}
.dsh-ig-rf-multi-pill button{
  display:inline-flex;
  align-items:center;
  gap:5px;
  border:none;
  border-radius:999px;
  background:#4f6ef7;
  color:#fff;
  padding:5px 12px;
  font-size:12px;
  font-weight:600;
  cursor:pointer;
}
.dsh-ig-rf-multi-pill button.is-secondary{
  background:var(--igx-hover);
  color:var(--igx-fg);
  border:1px solid var(--igx-line);
}
.dsh-ig-rf-multi-pill button.is-secondary:hover:not(:disabled){
  background:color-mix(in srgb,var(--igx-fg) 12%,transparent);
}
.dsh-ig-rf-multi-pill button:disabled{opacity:.6;cursor:wait}

/* Figma-style In-Canvas Workspace Sections */
.dsh-ig-rf-canvas .react-flow__node-section{
  pointer-events:none!important;
  z-index:-10!important;
}
.dsh-ig-rf-canvas .react-flow__node-section .react-flow__resize-control{
  pointer-events:auto!important;
}
.dsh-ig-rf-section-node{
  --sec-accent:#3b82f6;
  --sec-bg:rgba(59,130,246,0.048);
  --sec-border:rgba(59,130,246,0.28);
  --sec-header-bg:rgba(255,255,255,0.92);
  border-radius:20px;
  background:var(--sec-bg);
  border:1.5px dashed var(--sec-border);
  box-sizing:border-box;
  transition:border-color .15s,box-shadow .15s,background .15s;
}
.dsh-ig-rf-section-node[data-section-color="violet"]{
  --sec-accent:#8b5cf6;
  --sec-bg:rgba(139,92,246,0.05);
  --sec-border:rgba(139,92,246,0.3);
}
.dsh-ig-rf-section-node[data-section-color="emerald"]{
  --sec-accent:#10b981;
  --sec-bg:rgba(16,185,129,0.05);
  --sec-border:rgba(16,185,129,0.3);
}
.dsh-ig-rf-section-node[data-section-color="amber"]{
  --sec-accent:#f59e0b;
  --sec-bg:rgba(245,158,11,0.055);
  --sec-border:rgba(245,158,11,0.34);
}
.dsh-ig-rf-section-node[data-section-color="slate"]{
  --sec-accent:#64748b;
  --sec-bg:rgba(100,116,139,0.055);
  --sec-border:rgba(100,116,139,0.3);
}
.dsh-ig-rf-section-node.is-selected{
  border-style:solid;
  border-color:var(--sec-accent);
  box-shadow:0 0 0 2px rgba(79,110,247,0.14);
}
.dsh-ig-rf-section-header{
  pointer-events:auto;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  height:36px;
  margin:8px 10px 0;
  padding:0 10px;
  border-radius:12px;
  background:var(--sec-header-bg);
  backdrop-filter:blur(10px);
  border:1px solid rgba(15,23,42,0.08);
  box-shadow:0 2px 10px rgba(15,23,42,0.05);
  cursor:grab;
  user-select:none;
}
.dsh-ig-rf-section-header:active{cursor:grabbing}
.dsh-ig-rf-section-header-left{
  display:flex;
  align-items:center;
  gap:7px;
  min-width:0;
  flex:1 1 0;
}
.dsh-ig-rf-section-color-dot{
  width:11px;
  height:11px;
  border-radius:999px;
  border:none;
  padding:0;
  background:var(--sec-accent);
  box-shadow:0 0 0 2px rgba(255,255,255,0.85),0 0 0 3px var(--sec-border);
  cursor:pointer;
  flex-shrink:0;
  transition:transform .12s;
}
.dsh-ig-rf-section-color-dot:hover{transform:scale(1.18)}
.dsh-ig-rf-section-title{
  font-size:12.5px;
  font-weight:700;
  color:var(--dsh-ig-text,#0f172a);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
}
.dsh-ig-rf-section-rename-btn{
  width:20px;
  height:20px;
  padding:0;
  border:none;
  border-radius:6px;
  background:transparent;
  color:var(--dsh-ig-muted,#64748b);
  display:inline-flex;
  align-items:center;
  justify-content:center;
  cursor:pointer;
  opacity:0;
  transition:opacity .12s,background .12s,color .12s;
  flex-shrink:0;
}
.dsh-ig-rf-section-header:hover .dsh-ig-rf-section-rename-btn,
.dsh-ig-rf-section-node.is-selected .dsh-ig-rf-section-rename-btn{opacity:1}
.dsh-ig-rf-section-rename-btn:hover{background:rgba(15,23,42,0.07);color:var(--dsh-ig-text,#0f172a)}
.dsh-ig-rf-section-title-input{
  height:24px;
  min-width:110px;
  max-width:220px;
  padding:0 7px;
  border-radius:6px;
  border:1.5px solid var(--sec-accent);
  background:#ffffff;
  color:#0f172a;
  font-size:12.5px;
  font-weight:600;
  outline:none;
}
.dsh-ig-rf-section-count{
  padding:1px 7px;
  border-radius:999px;
  background:rgba(15,23,42,0.07);
  color:var(--dsh-ig-muted,#475569);
  font-size:11px;
  font-weight:600;
  font-variant-numeric:tabular-nums;
  flex-shrink:0;
}
.dsh-ig-rf-section-actions{
  display:flex;
  align-items:center;
  gap:4px;
  flex-shrink:0;
}
.dsh-ig-rf-section-actions button{
  height:24px;
  display:inline-flex;
  align-items:center;
  gap:4px;
  padding:0 8px;
  border:1px solid rgba(15,23,42,0.1);
  border-radius:999px;
  background:rgba(255,255,255,0.85);
  color:var(--dsh-ig-text,#334155);
  font-size:11px;
  font-weight:600;
  cursor:pointer;
  white-space:nowrap;
  transition:background .12s,border-color .12s,color .12s;
}
.dsh-ig-rf-section-actions button:hover:not(:disabled){
  background:#ffffff;
  border-color:var(--sec-accent);
  color:var(--sec-accent);
}
.dsh-ig-rf-section-actions button.is-accent{
  background:var(--sec-accent);
  border-color:var(--sec-accent);
  color:#ffffff;
}
.dsh-ig-rf-section-actions button.is-accent:hover:not(:disabled){
  filter:brightness(1.06);
  color:#ffffff;
}
.dsh-ig-rf-section-actions button:disabled{opacity:.42;cursor:not-allowed}
.dsh-ig-rf-multi-pill button.dsh-ig-rf-multi-pill-stop{background:#dc2626}
.dsh-ig-rf-multi-pill button.dsh-ig-rf-multi-pill-stop:hover{background:#b91c1c}
.dsh-ig-rf-multi-pill button.dsh-ig-rf-multi-pill-dismiss{
  background:transparent;
  color:var(--igx-dim);
  padding:4px;
}
.dsh-ig-rf-multi-pill button.dsh-ig-rf-multi-pill-dismiss:hover{color:var(--igx-fg);background:var(--igx-hover)}

/* Batch generation confirmation modal */
.dsh-ig-rf-batch-modal{width:min(480px,94vw);max-height:min(560px,84vh)}
.dsh-ig-rf-batch-title{display:inline-flex;align-items:center;gap:8px;font-size:14px}
.dsh-ig-rf-batch-close{
  display:inline-flex;align-items:center;justify-content:center;
  border:none;background:transparent;color:#64748b;cursor:pointer;
  padding:4px;border-radius:6px;
}
.dsh-ig-rf-batch-close:hover{background:rgba(15,23,42,0.08);color:#0f172a}
.dsh-ig-rf-batch-body{
  display:flex;flex-direction:column;gap:12px;
  padding:14px 18px;overflow-y:auto;
}
.dsh-ig-rf-batch-meta{
  display:grid;grid-template-columns:1fr 1fr;gap:10px;
  padding:10px 12px;border-radius:10px;
  background:#f8fafc;border:1px solid rgba(15,23,42,0.08);
}
.dsh-ig-rf-batch-meta-label{display:block;font-size:11px;color:#64748b;margin-bottom:2px}
.dsh-ig-rf-batch-meta-value{display:block;font-size:12px;font-weight:600;color:#0f172a;word-break:break-word}
.dsh-ig-rf-batch-warn{
  display:flex;align-items:center;gap:8px;
  padding:8px 10px;border-radius:9px;font-size:12px;line-height:1.4;
  background:var(--igx-hover);color:var(--igx-fg);border:1px solid var(--igx-line);
}
.dsh-ig-rf-batch-warn.is-info{color:var(--igx-dim)}
.dsh-ig-rf-batch-warn.is-error{background:color-mix(in srgb,var(--igx-danger) 8%,transparent);color:var(--igx-danger);border-color:currentColor}
.dsh-ig-rf-batch-warn button{
  margin-left:auto;flex-shrink:0;display:inline-flex;align-items:center;gap:4px;
  border:none;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:600;
  background:#991b1b;color:#fff;cursor:pointer;
}
.dsh-ig-rf-batch-list{
  display:flex;flex-direction:column;gap:6px;
  max-height:220px;overflow-y:auto;padding-right:2px;
}
.dsh-ig-rf-batch-item{
  display:flex;align-items:flex-start;gap:10px;
  padding:8px 10px;border-radius:9px;
  border:1px solid rgba(15,23,42,0.08);background:#fff;
}
.dsh-ig-rf-batch-item-idx{
  width:20px;height:20px;border-radius:999px;flex-shrink:0;
  display:inline-flex;align-items:center;justify-content:center;
  font-size:11px;font-weight:700;background:#e0e7ff;color:#3730a3;
}
.dsh-ig-rf-batch-item-text{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.dsh-ig-rf-batch-item-head{display:flex;align-items:center;gap:6px;font-size:12px;color:#0f172a}
.dsh-ig-rf-batch-wave-tag{
  font-size:10px;font-weight:600;padding:1px 6px;border-radius:999px;
  background:#dbeafe;color:#1d4ed8;flex-shrink:0;
}
.dsh-ig-rf-batch-item-sub{
  font-size:11px;color:#64748b;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.dsh-ig-rf-batch-note{margin:0;font-size:11px;color:#64748b;line-height:1.45}
.dsh-ig-rf-batch-confirm-btn,
button.dsh-ig-rf-batch-confirm-btn:enabled{
  display:inline-flex;align-items:center;gap:6px;
  border:none;border-radius:8px;padding:7px 14px;
  font-size:12px;font-weight:600;background:#4f6ef7;color:#fff;cursor:pointer;
}
.dsh-ig-rf-batch-confirm-btn:hover:not(:disabled){background:#3b5bf0}
button.dsh-ig-rf-batch-confirm-btn:disabled{color:#fff;opacity:.5;cursor:not-allowed}

/* Drag-from-+ Quick-Add popover */
.dsh-ig-rf-quick-add{
  position:absolute;
  width:252px;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;
  animation:dshIgPanelEnter .14s var(--ig-ease);
  z-index:40;
  display:flex;
  flex-direction:column;
  gap:3px;
  padding:6px;
  border-radius:12px;
  background:var(--dsh-ig-surface,#ffffff);
  border:1px solid var(--dsh-ig-border,rgba(15,23,42,0.14));
  box-shadow:0 12px 32px rgba(15,23,42,0.2);
}
.dsh-ig-rf-quick-add-title{
  padding:3px 8px 5px;
  font-size:11px;
  font-weight:600;
  color:var(--dsh-ig-muted,#64748b);
}
.dsh-ig-rf-quick-add button{
  display:flex;
  align-items:center;
  gap:9px;
  width:100%;
  text-align:left;
  border:none;
  background:transparent;
  color:var(--dsh-ig-text,#1e293b);
  padding:6px 8px;
  border-radius:8px;
  cursor:pointer;
}
.dsh-ig-rf-quick-add button:hover:not(:disabled){background:var(--dsh-ig-hover,rgba(15,23,42,0.06))}
.dsh-ig-rf-quick-add button:disabled{opacity:.42;cursor:not-allowed}
.dsh-ig-rf-quick-add-icon{
  width:28px;
  height:28px;
  border-radius:8px;
  background:color-mix(in srgb,var(--ig-focus) 12%,transparent);
  color:var(--ig-focus);
  display:inline-flex;
  align-items:center;
  justify-content:center;
  flex-shrink:0;
}
.dsh-ig-rf-quick-add kbd{margin-left:auto;min-width:20px;color:var(--ig-muted);border:1px solid var(--ig-rule);border-radius:5px;font:500 11px/18px var(--igx-ui);text-align:center}
.dsh-ig-rf-quick-add-copy{display:flex;flex-direction:column;gap:1px;min-width:0}
.dsh-ig-rf-quick-add-copy strong{font-size:12.5px;font-weight:600}
.dsh-ig-rf-quick-add-copy small{font-size:11px;color:var(--dsh-ig-muted,#64748b)}

/* Persistent composer, anchored above the tool dock. */
.dsh-ig-rf-capsule{
  position:absolute;
  left:50%;
  bottom:68px;
  transform:translateX(-50%);
  z-index:24;
  width:min(720px,calc(100% - 24px));
  max-height:min(46%,calc(100% - 96px));overflow:auto;overscroll-behavior:contain;
  scrollbar-width:thin;animation:dshIgPanelEnter .16s var(--ig-ease);
  box-sizing:border-box;
  display:flex;
  flex-direction:column;
  gap:8px;
  padding:12px 14px 10px;
  border-radius:16px;
  background:rgba(255,255,255,0.96);
  backdrop-filter:blur(16px);
  border:1px solid rgba(15,23,42,0.09);
  box-shadow:0 12px 32px rgba(15,23,42,0.10),0 2px 6px rgba(15,23,42,0.04);
  color:#1e293b;
  transition:border-color .15s ease,box-shadow .15s ease;
}
.dsh-ig-rf-capsule:focus-within{
  border-color:rgba(79,110,247,0.38);
  box-shadow:0 14px 36px rgba(15,23,42,0.12),0 0 0 3px rgba(79,110,247,0.09);
}
.dsh-ig-rf-composer-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  min-height:30px;color:var(--ig-muted);font-size:12px
}
.dsh-ig-rf-composer-mode{
  display:grid;grid-template-columns:1fr 1fr;position:relative;padding:3px;
  background:color-mix(in srgb,var(--ig-ink) 6%,transparent);border-radius:10px
}
.dsh-ig-rf-composer-mode::before{
  content:"";position:absolute;inset:3px auto 3px 3px;width:calc(50% - 3px);
  border-radius:7px;background:var(--ig-surface);box-shadow:0 1px 4px #0002;
  transition:transform .18s var(--ig-ease)
}
.dsh-ig-rf-composer-mode[data-mode="video"]::before{transform:translateX(100%)}
.dsh-ig-rf-composer-head :is(.ig-create-tools,.dsh-ig-rf-composer-mode)>button,.dsh-ig-rf-composer-subject{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;position:relative;
  font:inherit;font-weight:550;white-space:nowrap;background:none;color:inherit;
  border:0;border-radius:7px;padding:0 11px;height:26px
}
.dsh-ig-rf-composer-head :is(.ig-create-tools,.dsh-ig-rf-composer-mode)>button{cursor:pointer;transition:color .16s,background-color .16s}
.dsh-ig-rf-composer-head :is(.ig-create-tools,.dsh-ig-rf-composer-mode)>button:is(:hover,[aria-pressed="true"]){color:var(--ig-ink)}
.dsh-ig-rf-composer-head :is(.ig-create-tools,.dsh-ig-rf-composer-mode)>button[aria-pressed="true"] svg,.dsh-ig-rf-composer-subject svg{color:inherit}
.dsh-ig-rf-composer-head :is(.ig-create-tools,.dsh-ig-rf-composer-mode)>button:focus-visible{outline:2px solid var(--ig-focus);outline-offset:1px}
.dsh-ig-rf-composer-subject{min-width:0;color:var(--ig-ink);padding:0 2px;animation:dshIgPanelEnter .15s var(--ig-ease)}
.dsh-ig-rf-composer-subject strong{font-weight:600;overflow:hidden;text-overflow:ellipsis}
.dsh-ig-rf-composer-subject svg{flex-shrink:0}
.dsh-ig-rf-composer-head .dsh-ig-rf-composer-new{padding:0 8px;border:1px solid var(--ig-rule)}
.dsh-ig-rf-composer-head .dsh-ig-rf-composer-new:hover{background:var(--dsh-ig-hover)}
.dsh-ig-rf-composer-head kbd{font:500 11px/1.6 var(--igx-ui);padding:0 5px;border:1px solid var(--ig-rule);border-radius:5px}
.dsh-ig-rf-capsule > *{flex-shrink:0}
.dsh-ig-rf-capsule-prompt-top{display:flex;align-items:center;gap:10px}
.dsh-ig-rf-capsule-thumb-slot{position:relative;flex-shrink:0}
.dsh-ig-rf-capsule-thumb-btn{
  width:36px;
  height:36px;
  padding:0;
  border-radius:10px;
  border:1px solid rgba(15,23,42,0.1);
  background:#f1f5f9;
  color:#64748b;
  overflow:hidden;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  cursor:pointer;
}
.dsh-ig-rf-capsule-thumb-btn:hover{border-color:#4f6ef7;color:#4f6ef7}
.dsh-ig-rf-capsule-thumb-btn img{width:100%;height:100%;object-fit:cover;display:block}
.dsh-ig-rf-capsule-thumb-clear{
  position:absolute;
  top:-4px;
  right:-4px;
  width:15px;
  height:15px;
  border-radius:999px;
  border:none;
  background:#0f172a;
  color:#ffffff!important;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  padding:0;
  cursor:pointer;
}
.dsh-ig-rf-capsule-title-input{
  border:none;
  background:transparent;
  color:inherit;
  font-size:13.5px;
  font-weight:600;
  outline:none;
  flex:1 1 0;
  min-width:0;
}
.dsh-ig-rf-capsule-hint{font-size:11px;color:#94a3b8;white-space:nowrap}
.dsh-ig-rf-capsule-warn{
  display:flex;
  align-items:center;
  gap:6px;
  font-size:11.5px;
  color:var(--igx-fg);
  padding:0 2px;
}
.dsh-ig-rf-capsule-chips{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
.dsh-ig-rf-style-picker-wrap{position:relative;display:inline-flex}
.dsh-ig-rf-chip-add{
  display:inline-flex;
  align-items:center;
  gap:3px;
  height:22px;
  padding:0 8px;
  border-radius:999px;
  border:1px dashed rgba(15,23,42,0.22);
  background:transparent;
  color:#475569;
  font-size:11px;
  font-weight:500;
  cursor:pointer;
}
.dsh-ig-rf-chip-add:hover,.dsh-ig-rf-chip-add.is-open{background:#f1f5f9;border-color:#0f172a;color:#0f172a}
.dsh-ig-rf-style-popover{
  position:absolute;
  max-width:var(--ig-room-w);max-height:var(--ig-room-h);overflow:auto;
  width:270px;
  padding:6px;
  border-radius:14px;
  background:#ffffff;
  border:1px solid rgba(15,23,42,0.1);
  box-shadow:0 16px 40px rgba(15,23,42,0.18);
  display:flex;
  flex-direction:column;
  gap:2px;
  z-index:45;
}
.dsh-ig-rf-style-popover-title{
  padding:4px 8px 6px;
  font-size:11px;
  font-weight:600;
  color:#64748b;
}
.dsh-ig-rf-style-popover button{
  display:flex;
  align-items:center;
  gap:8px;
  width:100%;
  text-align:left;
  border:none;
  background:transparent;
  color:#1e293b;
  padding:6px 7px;
  border-radius:9px;
  cursor:pointer;
}
.dsh-ig-rf-style-popover button:hover{background:#f1f5f9}
.dsh-ig-rf-style-popover button.is-active{background:rgba(79,110,247,0.08)}
.dsh-ig-rf-style-popover-thumb{
  width:28px;
  height:28px;
  border-radius:7px;
  background:#f1f5f9;
  color:#64748b;
  overflow:hidden;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  flex-shrink:0;
}
.dsh-ig-rf-style-popover-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.dsh-ig-rf-style-popover-copy{flex:1 1 0;min-width:0;display:flex;flex-direction:column}
.dsh-ig-rf-style-popover-copy strong{font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-rf-style-popover-copy small{font-size:10.5px;color:#94a3b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-rf-style-popover-check{width:16px;color:#4f6ef7;display:inline-flex;justify-content:center;flex-shrink:0}
.dsh-ig-rf-chip{
  display:inline-flex;
  align-items:center;
  gap:4px;
  height:22px;
  padding:0 6px 0 3px;
  border-radius:999px;
  background:var(--igx-hover);
  font-size:11px;
  font-weight:500;
  color:var(--igx-fg);
}
.dsh-ig-rf-chip.is-style{padding-left:6px}
.dsh-ig-rf-chip.is-style:has(img){padding-left:3px}
.dsh-ig-rf-chip-stale{
  display:inline-flex;
  align-items:center;
  gap:4px;
  font-size:11px;
  color:var(--igx-fg);
  margin-left:auto;
}
.dsh-ig-rf-chip img{width:16px;height:16px;border-radius:999px;object-fit:cover}
.dsh-ig-rf-chip button{
  border:none;
  background:transparent;
  color:inherit;
  opacity:.6;
  padding:1px;
  display:inline-flex;
  cursor:pointer;
}
.dsh-ig-rf-chip button:hover{opacity:1}
.dsh-ig-rf-chip-swap{
  border:none;
  background:#f1f5f9;
  color:#475569;
  width:22px;
  height:22px;
  border-radius:999px;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  cursor:pointer;
}
.dsh-ig-rf-chip-swap:hover{background:#e2e8f0}
.dsh-ig-rf-capsule-textarea{
  width:100%;
  box-sizing:border-box;
  border:none;
  background:transparent;
  color:#0f172a;
  padding:2px 2px 4px;
  font:inherit;
  font-size:13.5px;
  line-height:1.55;
  field-sizing:content;
  min-height:52px;
  max-height:180px;
  overflow-y:auto;
  scrollbar-width:thin;
  resize:none;
  outline:none;
}
.dsh-ig-rf-capsule.is-prompt .dsh-ig-rf-capsule-textarea{max-height:220px}
.dsh-ig-rf-capsule-textarea::placeholder{color:#94a3b8}
.dsh-ig-rf-capsule-preview{
  display:flex;
  align-items:center;
  gap:6px;
  padding:2px 4px;
  color:var(--igx-dim);
  font-size:11px;
  line-height:1.3;
}
.dsh-ig-rf-capsule-preview span{
  flex:1 1 0;
  min-width:0;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
.dsh-ig-rf-capsule-preview em{
  font-style:normal;
  flex-shrink:0;
  padding:0 5px;
  border-radius:999px;
  background:var(--igx-hover);
  color:var(--igx-fg);
  font-size:10px;
  font-weight:600;
}
.dsh-ig-rf-capsule-controls{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding-top:8px;
  border-top:1px solid rgba(15,23,42,0.06);
}
.dsh-ig-rf-capsule-selects{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
.dsh-ig-rf-capsule-selects select{
  appearance:none;
  -webkit-appearance:none;
  height:28px;
  line-height:26px;
  max-width:210px;
  box-sizing:border-box;
  padding:0 24px 0 10px;
  border-radius:8px;
  border:1px solid rgba(15,23,42,0.08);
  background-color:#f8fafc;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat:no-repeat;
  background-position:right 7px center;
  background-size:12px 12px;
  color:#334155;
  font:inherit;
  font-size:12px;
  font-weight:500;
  cursor:pointer;
  outline:none;
  transition:background-color .15s,border-color .15s;
}
.dsh-ig-rf-capsule-selects select:hover:not(:disabled){background-color:#f1f5f9;border-color:rgba(15,23,42,0.16)}
.dsh-ig-rf-capsule-selects select:focus-visible{border-color:rgba(79,110,247,0.5);box-shadow:0 0 0 2px rgba(79,110,247,0.12)}
.dsh-ig-rf-capsule-selects select:disabled{opacity:.5;cursor:not-allowed}
.dsh-ig-rf-capsule-link{
  height:28px;
  display:inline-flex;
  align-items:center;
  gap:5px;
  padding:0 10px;
  border-radius:8px;
  border:1px solid rgba(79,110,247,0.24);
  background:rgba(79,110,247,0.08);
  color:#435ce6;
  font:inherit;
  font-size:12px;
  font-weight:600;
  cursor:pointer;
  text-decoration:none;
  white-space:nowrap;
  transition:background-color .15s,border-color .15s;
}
.dsh-ig-rf-capsule-link:hover{background:rgba(79,110,247,0.15);border-color:rgba(79,110,247,0.4)}
.dsh-ig-rf-capsule-actions{display:flex;align-items:center;gap:6px;margin-left:auto}
.dsh-ig-rf-capsule-secondary,
.dsh-ig-rf-capsule-primary{
  height:28px;
  display:inline-flex;
  align-items:center;
  gap:5px;
  padding:0 12px;
  border-radius:8px;
  font-size:12px;
  font-weight:600;
  cursor:pointer;
  white-space:nowrap;
  transition:background-color .15s,border-color .15s,color .15s;
}
.dsh-ig-rf-capsule-secondary{
  border:1px solid rgba(15,23,42,0.08);
  background:#f8fafc;
  color:#334155;
}
.dsh-ig-rf-capsule-secondary:hover{background:#f1f5f9;border-color:rgba(15,23,42,0.16)}
.dsh-ig-rf-capsule-secondary.is-resume{background:rgba(79,110,247,0.12);border-color:rgba(79,110,247,0.24);color:#4f6ef7}
button.dsh-ig-rf-capsule-primary{border:none;padding:0 14px;background:var(--igx-ink)}
button.dsh-ig-rf-capsule-primary:enabled{color:var(--igx-invert)}
.dsh-ig-rf-capsule-primary:hover:not(:disabled){background:color-mix(in srgb,var(--igx-ink) 84%,var(--igx-bg))}
.dsh-ig-rf-capsule-primary:disabled{background:var(--igx-hover);color:var(--igx-dim);opacity:1;cursor:not-allowed}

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

.dsh-ig-rf-text-node{
  background:transparent;
  border:1px dashed transparent;
  border-radius:6px;
  padding:6px 8px;
  box-sizing:border-box;
  overflow:hidden;
}
.dsh-ig-rf-text-node:hover,
.dsh-ig-rf-text-node.is-selected{
  border-color:rgba(79,110,247,0.45);
}
.dsh-ig-rf-text-content{
  width:100%;
  height:100%;
  font-weight:600;
  line-height:1.35;
  white-space:pre-wrap;
  word-break:break-word;
  color:#0f172a;
  overflow:hidden;
}
.dsh-ig-rf-text-content.is-empty{
  color:#94a3b8;
  font-weight:400;
}
.dsh-ig-rf-text-textarea{
  width:100%;
  height:100%;
  border:none;
  outline:none;
  resize:none;
  background:transparent;
  color:#0f172a;
  font-family:inherit;
  font-weight:600;
  line-height:1.35;
  padding:0;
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

.react-flow__node-arrow{pointer-events:none}
.dsh-ig-rf-arrow-node{position:relative;background:transparent;pointer-events:none;overflow:visible}
.dsh-ig-rf-arrow-svg{display:block;width:100%;height:100%;overflow:visible;pointer-events:none}
.dsh-ig-rf-arrow-hit{pointer-events:stroke;cursor:grab}
.dsh-ig-rf-arrow-shaft{pointer-events:none}
.dsh-ig-rf-arrow-head{pointer-events:all;cursor:grab}
.dsh-ig-rf-arrow-node.is-selected .dsh-ig-rf-arrow-svg{filter:drop-shadow(0 0 3px rgba(79,110,247,0.55))}
.dsh-ig-rf-arrow-handle{
  position:absolute;
  width:12px;
  height:12px;
  margin:-6px 0 0 -6px;
  border-radius:999px;
  background:#fff;
  border:2px solid #4f6ef7;
  box-shadow:0 1px 4px rgba(15,23,42,0.28);
  pointer-events:all;
  cursor:crosshair;
  padding:0;
  box-sizing:border-box;
}
.dsh-ig-rf-arrow-handle:hover{transform:scale(1.18)}

/* In-app Gallery / Canvas reference image picker modal */
.dsh-ig-rf-picker-backdrop{
  position:absolute;
  inset:0;
  z-index:55;
  background:rgba(15,23,42,0.42);
  backdrop-filter:blur(4px);
  display:flex;
  align-items:center;
  justify-content:center;
  padding:20px;
}
.dsh-ig-rf-picker-modal{
  width:min(540px,94vw);
  max-height:min(460px,82vh);
  border-radius:18px;
  background:#ffffff;
  border:1px solid rgba(15,23,42,0.1);
  box-shadow:0 24px 60px rgba(15,23,42,0.24);
  display:flex;
  flex-direction:column;
  overflow:hidden;
  color:#1e293b;
}
.dsh-ig-rf-picker-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding:12px 14px;
  border-bottom:1px solid rgba(15,23,42,0.08);
}
.dsh-ig-rf-picker-tabs{display:flex;align-items:center;gap:6px}
.dsh-ig-rf-picker-tabs button{
  display:inline-flex;
  align-items:center;
  gap:5px;
  padding:5px 11px;
  border:none;
  border-radius:999px;
  background:transparent;
  color:#64748b;
  font-size:12.5px;
  font-weight:500;
  cursor:pointer;
}
.dsh-ig-rf-picker-tabs button.is-active{background:#0f172a;color:#fff}
.dsh-ig-rf-picker-tabs button:hover:not(.is-active){background:#f1f5f9;color:#1e293b}
.dsh-ig-rf-picker-header-right{display:flex;align-items:center;gap:6px}
.dsh-ig-rf-picker-fav-toggle{
  display:inline-flex;
  align-items:center;
  gap:4px;
  padding:4px 9px;
  border-radius:999px;
  border:1px solid rgba(15,23,42,0.12);
  background:transparent;
  color:#64748b;
  font-size:11.5px;
  cursor:pointer;
}
.dsh-ig-rf-picker-fav-toggle.is-active{background:rgba(244,63,94,0.1);border-color:rgba(244,63,94,0.35);color:#e11d48}
.dsh-ig-rf-picker-close{
  width:28px;
  height:28px;
  border:none;
  border-radius:999px;
  background:transparent;
  color:#64748b;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  cursor:pointer;
}
.dsh-ig-rf-picker-close:hover{background:#f1f5f9;color:#0f172a}
.dsh-ig-rf-picker-body{
  flex:1 1 0;
  min-height:180px;
  overflow:auto;
  padding:14px;
}
.dsh-ig-rf-picker-grid{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:10px;
}
.dsh-ig-rf-picker-tile{
  position:relative;
  aspect-ratio:1/1;
  padding:0;
  border:1px solid rgba(15,23,42,0.08);
  border-radius:10px;
  overflow:hidden;
  background:#f1f5f9;
  cursor:pointer;
  transition:transform .12s,box-shadow .12s,border-color .12s;
}
.dsh-ig-rf-picker-tile:hover{
  transform:translateY(-2px);
  border-color:#4f6ef7;
  box-shadow:0 6px 16px rgba(79,110,247,0.2);
}
.dsh-ig-rf-picker-tile img{width:100%;height:100%;object-fit:cover;display:block}
.dsh-ig-rf-picker-tile-fav{
  position:absolute;
  top:5px;
  right:5px;
  width:18px;
  height:18px;
  border-radius:999px;
  background:rgba(15,23,42,0.62);
  color:#fb7185;
  display:inline-flex;
  align-items:center;
  justify-content:center;
}
.dsh-ig-rf-picker-tile-label{
  position:absolute;
  left:0;
  right:0;
  bottom:0;
  padding:3px 6px;
  background:linear-gradient(transparent,rgba(15,23,42,0.72));
  color:#fff;
  font-size:10.5px;
  text-align:left;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
.dsh-ig-rf-picker-empty{
  height:180px;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
  gap:8px;
  color:#94a3b8;
  font-size:12.5px;
}
.dsh-ig-rf-picker-footer{
  display:flex;
  align-items:center;
  justify-content:space-between;
  padding:10px 14px;
  border-top:1px solid rgba(15,23,42,0.08);
  background:#f8fafc;
}
.dsh-ig-rf-picker-upload-btn{
  display:inline-flex;
  align-items:center;
  gap:6px;
  padding:6px 12px;
  border-radius:999px;
  border:1px solid rgba(15,23,42,0.14);
  background:#ffffff;
  color:#334155;
  font-size:12px;
  font-weight:500;
  cursor:pointer;
}
.dsh-ig-rf-picker-upload-btn:hover{border-color:#0f172a;color:#0f172a}
.dsh-ig-rf-picker-cancel-btn{
  padding:6px 14px;
  border:none;
  border-radius:999px;
  background:transparent;
  color:#64748b;
  font-size:12px;
  cursor:pointer;
}
.dsh-ig-rf-picker-cancel-btn:hover{background:#e2e8f0;color:#0f172a}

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

/* AI-revised node badge & highlight */
.dsh-ig-rf-image-node.is-agent-revised,
.dsh-ig-rf-video-node.is-agent-revised{
  box-shadow:0 0 0 2px rgba(139,92,246,0.68),0 8px 24px rgba(139,92,246,0.16);
}
.dsh-ig-rf-stale-badge{
  white-space:nowrap;
  flex-shrink:0;
}
.dsh-ig-rf-revised-badge{
  display:inline-flex;
  align-items:center;
  gap:4px;
  padding:2px 7px;
  border-radius:999px;
  font-size:10px;
  font-weight:600;
  color:#6d28d9;
  background:rgba(139,92,246,0.14);
  border:1px solid rgba(139,92,246,0.34);
  white-space:nowrap;
}
.dsh-ig-rf-batch-review-note{
  display:block;
  font-size:11px;
  color:#6d28d9;
  line-height:1.4;
  margin-top:2px;
}
.dsh-ig-rf-batch-wave-tag.is-video{
  background:rgba(124,58,237,0.12);
  color:#6d28d9;
}

/* Film composer modal */
.dsh-ig-rf-film-modal{
  width:min(560px,92vw);
}
.dsh-ig-rf-film-controls{
  display:flex;
  flex-direction:column;
  gap:10px;
  padding:12px;
  border-radius:10px;
  background:#f8fafc;
  border:1px solid rgba(15,23,42,0.08);
}
.dsh-ig-rf-film-field{
  display:flex;
  flex-direction:column;
  gap:5px;
}
.dsh-ig-rf-film-field > span{
  font-size:11px;
  font-weight:600;
  color:#475569;
}
.dsh-ig-rf-film-field input[type="text"]{
  width:100%;
  box-sizing:border-box;
  height:32px;
  padding:0 10px;
  border-radius:7px;
  border:1px solid rgba(15,23,42,0.16);
  background:#fff;
  color:#0f172a;
  font-size:13px;
  outline:none;
}
.dsh-ig-rf-film-field input[type="text"]:focus{
  border-color:#4f6ef7;
  box-shadow:0 0 0 2px rgba(79,110,247,0.16);
}
.dsh-ig-rf-film-audio-toggle{
  display:inline-flex;
  gap:6px;
}
.dsh-ig-rf-film-audio-toggle button{
  display:inline-flex;
  align-items:center;
  gap:5px;
  height:30px;
  padding:0 11px;
  border-radius:7px;
  border:1px solid rgba(15,23,42,0.14);
  background:#fff;
  color:#334155;
  font-size:12px;
  font-weight:500;
  cursor:pointer;
}
.dsh-ig-rf-film-audio-toggle button.is-active{
  background:#0f172a;
  border-color:#0f172a;
  color:#fff;
}
.dsh-ig-rf-film-audio-hint{
  font-size:11px;
  color:#64748b;
  line-height:1.4;
}
.dsh-ig-rf-film-list-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  font-size:12px;
  font-weight:600;
  color:#334155;
}
.dsh-ig-rf-film-list-head small{
  font-size:11px;
  font-weight:400;
  color:#64748b;
}
.dsh-ig-rf-film-item{
  display:flex;
  align-items:center;
  gap:8px;
  padding:7px 9px;
  border-radius:9px;
  background:#f8fafc;
  border:1px solid rgba(15,23,42,0.08);
  cursor:grab;
  transition:border-color 0.15s ease,background-color 0.15s ease,opacity 0.15s ease;
}
.dsh-ig-rf-film-item.is-dragging{opacity:0.45}
.dsh-ig-rf-film-item.is-drag-over{
  border-color:#4f6ef7;
  background:rgba(79,110,247,0.08);
}
.dsh-ig-rf-film-drag-handle{
  color:#94a3b8;
  display:inline-flex;
  align-items:center;
}
.dsh-ig-rf-film-thumb{
  width:52px;
  height:34px;
  border-radius:5px;
  overflow:hidden;
  background:#0f172a;
  flex:0 0 auto;
}
.dsh-ig-rf-film-thumb img,
.dsh-ig-rf-film-thumb video{
  width:100%;
  height:100%;
  object-fit:cover;
  display:block;
}
.dsh-ig-rf-film-item-actions{
  display:inline-flex;
  align-items:center;
  gap:3px;
  flex:0 0 auto;
}
.dsh-ig-rf-film-item-actions button{
  width:24px;
  height:24px;
  padding:0;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  border-radius:6px;
  border:1px solid rgba(15,23,42,0.12);
  background:#fff;
  color:#334155;
  cursor:pointer;
}
.dsh-ig-rf-film-item-actions button:disabled{opacity:0.35;cursor:not-allowed}
.dsh-ig-rf-film-item-actions button.is-danger:hover:not(:disabled){
  border-color:#ef4444;
  color:#dc2626;
  background:rgba(239,68,68,0.08);
}
.dsh-ig-rf-film-removed{
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  gap:6px;
  font-size:11px;
  color:#64748b;
}
.dsh-ig-rf-film-removed-chips{
  display:inline-flex;
  flex-wrap:wrap;
  gap:5px;
}
.dsh-ig-rf-film-removed-chips button{
  display:inline-flex;
  align-items:center;
  gap:4px;
  padding:2px 8px;
  border-radius:999px;
  border:1px dashed rgba(15,23,42,0.22);
  background:transparent;
  color:#475569;
  font-size:11px;
  cursor:pointer;
}
.dsh-ig-rf-film-removed-chips button:hover{
  border-color:#4f6ef7;
  color:#4f6ef7;
}
.dsh-ig-rf-section-actions button.is-film{
  background:#0f172a;
  border-color:#0f172a;
  color:#fff;
}
.dsh-ig-rf-section-actions button.is-film:hover:not(:disabled){
  background:#1e293b;
}

/* Status pill */
.dsh-ig-canvas-sync-status{
  position:absolute;pointer-events:none;
  left:50%;transform:translateX(-50%);width:max-content;
  top:16px;
  margin:0;
  max-width:min(320px,calc(100% - 24px));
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
  pointer-events:auto;flex:none;
  border:1px solid currentColor;
  background:transparent;
  color:inherit;
  border-radius:5px;
  padding:1px 7px;
  font-size:11px;
  cursor:pointer;
}

/* Dark theme adjustments */
:where(body[data-ds-dark-theme]){
  .dsh-ig-rf-toolbar button,.dsh-ig-rf-size-btn,.dsh-ig-rf-node-actions button{color:#e2e8f0}
  .dsh-ig-rf-size-btn.is-active{background:rgba(99,102,241,0.22);color:#a5b4fc;border-color:rgba(129,140,248,0.45)}
  .dsh-ig-rf-kbd{color:#94a3b8}
  .dsh-ig-rf-canvas .react-flow__edge-textbg{fill:#1e293b;stroke:rgba(148,163,184,0.28)}
  .dsh-ig-rf-canvas .react-flow__edge-text{fill:#e2e8f0}
  .dsh-ig-rf-image-pending{color:#e2e8f0;background:rgba(79,110,247,0.14)}
  .dsh-ig-rf-image-pending.is-error{color:#fca5a5;background:rgba(239,68,68,0.14)}
  .dsh-ig-rf-image-pending button{background:#1e293b;color:#e2e8f0;border-color:rgba(148,163,184,0.3)}
  .dsh-ig-rf-toolbar button:hover:not(:disabled),.dsh-ig-rf-node-actions button:hover:not(:disabled){background:rgba(148,163,184,0.14)}
  .dsh-ig-rf-capsule:focus-within{
    border-color:rgba(129,140,248,0.48);
    box-shadow:0 14px 36px rgba(0,0,0,0.34),0 0 0 3px rgba(99,102,241,0.18);
  }
  .dsh-ig-rf-capsule-controls{border-top-color:rgba(148,163,184,0.14)}
  .dsh-ig-rf-node-meta-left{color:#94a3b8}
  .dsh-ig-rf-node-meta-left:hover{color:#f1f5f9}
  .dsh-ig-rf-version-pills{background:rgba(255,255,255,0.08)}
  .dsh-ig-rf-version-pills button.is-active{background:#f8fafc;color:#0f172a}
  .dsh-ig-rf-capsule-textarea{color:#f8fafc}
  .dsh-ig-rf-capsule-selects select{
    background-color:rgba(255,255,255,0.06);
    border-color:rgba(148,163,184,0.2);
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
    color:#e2e8f0;
  }
  .dsh-ig-rf-capsule-selects select:hover:not(:disabled){background-color:rgba(255,255,255,0.11);border-color:rgba(148,163,184,0.34)}
  .dsh-ig-rf-capsule-link{
    background:rgba(79,110,247,0.18);
    border-color:rgba(129,140,248,0.34);
    color:#a5b4fc;
  }
  .dsh-ig-rf-capsule-link:hover{background:rgba(79,110,247,0.28);border-color:rgba(129,140,248,0.52)}
  .dsh-ig-rf-capsule-secondary,.dsh-ig-rf-chip-swap{
    background:rgba(255,255,255,0.08);
    border-color:rgba(148,163,184,0.2);
    color:#e2e8f0;
  }
  .dsh-ig-rf-capsule-secondary:hover{background:rgba(255,255,255,0.14);border-color:rgba(148,163,184,0.34)}
  .dsh-ig-rf-capsule-secondary.is-resume{background:rgba(79,110,247,0.22);border-color:rgba(129,140,248,0.42);color:#a5b4fc}
  .dsh-ig-rf-chip-swap:hover{background:rgba(255,255,255,0.16);color:#f8fafc}
  .dsh-ig-rf-capsule-thumb-btn{background:#0f172a;border-color:rgba(148,163,184,0.25);color:#94a3b8}
  .dsh-ig-rf-chip-add{border-color:rgba(148,163,184,0.3);color:#cbd5e1}
  .dsh-ig-rf-chip-add:hover,.dsh-ig-rf-chip-add.is-open{background:rgba(255,255,255,0.1);color:#fff;border-color:#fff}
  .dsh-ig-rf-style-popover button{color:#e2e8f0}
  .dsh-ig-rf-style-popover button:hover{background:rgba(148,163,184,0.14)}
  .dsh-ig-rf-style-popover-thumb{background:#0f172a}
  .dsh-ig-rf-quick-add button{color:#e2e8f0}
  .dsh-ig-rf-quick-add button:hover:not(:disabled){background:rgba(148,163,184,0.14)}
  .dsh-ig-rf-prompt-node{
    background:#1e293b;
    border-color:rgba(148,163,184,0.2);
    color:#f1f5f9;
  }
  .dsh-ig-rf-prompt-badge{background:rgba(255,255,255,0.1);color:#cbd5e1}
  .dsh-ig-rf-prompt-media{background:#0f172a}
  .dsh-ig-rf-prompt-upload{background:#0f172a;border-color:rgba(148,163,184,0.28);color:#94a3b8}
  .dsh-ig-rf-prompt-upload:hover{background:#1e293b;color:#f1f5f9}
  .dsh-ig-rf-prompt-body{color:#cbd5e1}
  .dsh-ig-rf-prompt-textarea{color:#f8fafc}
  .dsh-ig-rf-prompt-body.is-empty{color:#64748b}
  .dsh-ig-rf-image-draft{
    background:#1e293b;
    border-color:rgba(148,163,184,0.32);
    color:#94a3b8;
  }
  .dsh-ig-rf-action-link{color:#e2e8f0}
  .dsh-ig-rf-action-link:hover{background:rgba(148,163,184,0.14)}
  .dsh-ig-rf-picker-modal{background:#1e293b;border-color:rgba(148,163,184,0.2);color:#e2e8f0}
  .dsh-ig-rf-picker-header,.dsh-ig-rf-picker-footer{border-color:rgba(148,163,184,0.14)}
  .dsh-ig-rf-picker-footer{background:#0f172a}
  .dsh-ig-rf-picker-tabs button{color:#94a3b8}
  .dsh-ig-rf-picker-tabs button:hover:not(.is-active){background:rgba(148,163,184,0.16);color:#f8fafc}
  .dsh-ig-rf-picker-tabs button.is-active{background:#f8fafc;color:#0f172a}
  .dsh-ig-rf-picker-fav-toggle{border-color:rgba(148,163,184,0.26);color:#cbd5e1}
  .dsh-ig-rf-picker-fav-toggle.is-active{background:rgba(244,63,94,0.18);border-color:rgba(251,113,133,0.45);color:#fda4af}
  .dsh-ig-rf-picker-close{color:#94a3b8}
  .dsh-ig-rf-picker-close:hover{background:rgba(148,163,184,0.16);color:#f8fafc}
  .dsh-ig-rf-picker-tile{background:#0f172a;border-color:rgba(148,163,184,0.18)}
  .dsh-ig-rf-picker-upload-btn{background:#1e293b;border-color:rgba(148,163,184,0.26);color:#e2e8f0}
  .dsh-ig-rf-picker-upload-btn:hover{border-color:#94a3b8;color:#f8fafc;background:rgba(148,163,184,0.14)}
  .dsh-ig-rf-picker-cancel-btn:hover{background:rgba(148,163,184,0.16);color:#f8fafc}
  .dsh-ig-rf-batch-close:hover{background:rgba(148,163,184,0.14);color:#f8fafc}
  .dsh-ig-rf-batch-meta{background:#0f172a;border-color:rgba(148,163,184,0.18)}
  .dsh-ig-rf-batch-meta-label,.dsh-ig-rf-batch-item-sub,.dsh-ig-rf-batch-note{color:#94a3b8}
  .dsh-ig-rf-batch-meta-value,.dsh-ig-rf-batch-item-head{color:#f8fafc}
  .dsh-ig-rf-batch-item{background:#0f172a;border-color:rgba(148,163,184,0.18)}
  .dsh-ig-rf-batch-item-idx{background:rgba(79,110,247,0.24);color:#c7d2fe}
  .dsh-ig-rf-batch-wave-tag{background:rgba(59,130,246,0.24);color:#93c5fd}
  .dsh-ig-rf-batch-warn{background:rgba(217,119,6,0.16);color:#fde68a;border-color:rgba(217,119,6,0.34)}
  .dsh-ig-rf-batch-warn.is-info{background:rgba(59,130,246,0.16);color:#bfdbfe;border-color:rgba(59,130,246,0.34)}
  .dsh-ig-rf-batch-warn.is-error{background:rgba(220,38,38,0.18);color:#fecaca;border-color:rgba(220,38,38,0.38)}
  .dsh-ig-rf-section-node{
    --sec-bg:rgba(59,130,246,0.09);
    --sec-border:rgba(96,165,250,0.34);
    --sec-header-bg:rgba(15,23,42,0.88);
  }
  .dsh-ig-rf-section-node[data-section-color="violet"]{--sec-bg:rgba(139,92,246,0.1);--sec-border:rgba(167,139,250,0.36)}
  .dsh-ig-rf-section-node[data-section-color="emerald"]{--sec-bg:rgba(16,185,129,0.09);--sec-border:rgba(52,211,153,0.34)}
  .dsh-ig-rf-section-node[data-section-color="amber"]{--sec-bg:rgba(245,158,11,0.09);--sec-border:rgba(251,191,36,0.36)}
  .dsh-ig-rf-section-node[data-section-color="slate"]{--sec-bg:rgba(148,163,184,0.08);--sec-border:rgba(148,163,184,0.32)}
  .dsh-ig-rf-section-header{border-color:rgba(148,163,184,0.2)}
  .dsh-ig-rf-section-title{color:#f1f5f9}
  .dsh-ig-rf-section-rename-btn{color:#94a3b8}
  .dsh-ig-rf-section-rename-btn:hover{background:rgba(255,255,255,0.1);color:#f8fafc}
  .dsh-ig-rf-section-title-input{background:#0f172a;color:#f8fafc}
  .dsh-ig-rf-section-count{background:rgba(255,255,255,0.1);color:#cbd5e1}
  .dsh-ig-rf-section-actions button:not(.is-accent){
    background:rgba(30,41,59,0.9);
    border-color:rgba(148,163,184,0.24);
    color:#e2e8f0;
  }
  .dsh-ig-rf-section-actions button:not(.is-accent):hover:not(:disabled){
    background:#1e293b;
    border-color:var(--sec-accent);
    color:#fff;
  }
  .dsh-ig-rf-section-actions button.is-film{background:#7c3aed;border-color:#7c3aed;color:#fff}
  .dsh-ig-rf-section-actions button.is-film:hover:not(:disabled){background:#6d28d9}
  .dsh-ig-rf-stale-badge{
  white-space:nowrap;
  flex-shrink:0;
}
.dsh-ig-rf-revised-badge{color:#ddd6fe;background:rgba(139,92,246,0.24);border-color:rgba(167,139,250,0.42)}
  .dsh-ig-rf-batch-review-note{color:#c4b5fd}
  .dsh-ig-rf-batch-wave-tag.is-video{background:rgba(139,92,246,0.26);color:#ddd6fe}
  .dsh-ig-rf-film-controls,.dsh-ig-rf-film-item{background:#0f172a;border-color:rgba(148,163,184,0.18)}
  .dsh-ig-rf-film-field > span,.dsh-ig-rf-film-list-head{color:#cbd5e1}
  .dsh-ig-rf-film-field input[type="text"]{background:#1e293b;border-color:rgba(148,163,184,0.26);color:#f8fafc}
  .dsh-ig-rf-film-audio-toggle button,.dsh-ig-rf-film-item-actions button{background:#1e293b;border-color:rgba(148,163,184,0.24);color:#e2e8f0}
  .dsh-ig-rf-film-audio-toggle button.is-active{background:#f8fafc;border-color:#f8fafc;color:#0f172a}
  .dsh-ig-rf-film-removed-chips button{border-color:rgba(148,163,184,0.3);color:#cbd5e1}
  .dsh-ig-rf-text-content,.dsh-ig-rf-text-textarea{color:#f8fafc}
  .dsh-ig-rf-text-content.is-empty{color:#64748b}
}

.dsh-ig-rf-canvas .react-flow{--xy-background-color:var(--ig-stage);--xy-background-pattern-dots-color:color-mix(in srgb,var(--ig-ink) 16%,transparent)}
.dsh-ig-rf-empty{
  position:absolute;top:clamp(64px,calc(50% - 86px),42%);left:50%;transform:translate(-50%,-50%);
  display:grid;gap:6px;justify-items:center;text-align:center;width:90%;
  font-size:12px;line-height:1.6;color:var(--ig-muted);pointer-events:none;user-select:none
}
.dsh-ig-rf-empty strong{font-size:15px;font-weight:600;color:var(--ig-ink)}
.dsh-ig-rf-empty svg{margin-bottom:6px}
.dsh-ig-rf-canvas :is(.dsh-ig-rf-toolbar,.dsh-ig-rf-capsule,.dsh-ig-rf-stylebar,.dsh-ig-rf-node-actions,.dsh-ig-rf-style-popover,.dsh-ig-rf-quick-add,.dsh-ig-canvas-sync-status){
  background:var(--ig-glass);color:var(--ig-ink);border:1px solid var(--ig-rule);
  box-shadow:var(--ig-shadow);backdrop-filter:blur(12px)
}
.dsh-ig-rf-canvas .dsh-ig-rf-capsule:focus-within{border-color:var(--ig-focus)}
.dsh-ig-rf-canvas .dsh-ig-rf-capsule-textarea{color:var(--ig-ink)}
.dsh-ig-rf-canvas .dsh-ig-rf-capsule-textarea::placeholder{color:var(--ig-muted)}
.dsh-ig-rf-canvas .dsh-ig-rf-capsule-controls{border-top-color:var(--ig-rule)}
.dsh-ig-rf-canvas .dsh-ig-rf-toolbar button.is-active{background:var(--ig-ink);color:var(--ig-surface);border-radius:50%}
.dsh-ig-rf-canvas :is(.dsh-ig-rf-capsule-selects select,.dsh-ig-rf-capsule-secondary){background-color:var(--igx-hover);color:var(--igx-fg);border-color:var(--igx-line)}
.dsh-ig-rf-canvas .dsh-ig-rf-quick-add button:focus-visible{background:var(--dsh-ig-hover)}
.dsh-ig-rf-canvas .dsh-ig-canvas-sync-status[data-phase="error"]{color:var(--ig-danger);border-color:currentColor}
.dsh-ig-rf-canvas:has(.dsh-ig-rf-multi-pill,.dsh-ig-rf-stylebar) .dsh-ig-canvas-sync-status:not([data-phase="error"]){display:none}
.dsh-ig-rf-canvas .dsh-ig-rf-style-popover{max-height:min(320px,var(--ig-room-h));overflow-y:auto}
@container ig-canvas (max-width:860px){
  .dsh-ig-canvas-sync-status{top:60px}
  .dsh-ig-canvas-sync-status[data-phase="ready"]{display:none}
}
@container ig-canvas (max-width:600px){
  .dsh-ig-rf-node-actions button span{display:none}
  .dsh-ig-rf-toolbar{gap:1px;padding:4px}
  .dsh-ig-rf-toolbar button{width:clamp(26px,calc((100cqw - 45px) / 12),32px);height:32px}
  .dsh-ig-rf-capsule{bottom:62px;padding:10px;gap:6px}
  .dsh-ig-rf-capsule-selects select{max-width:144px}
  .dsh-ig-rf-capsule-actions{gap:4px;flex-wrap:wrap}
}
@container ig-canvas (max-height:400px){
  .dsh-ig-rf-empty{display:none}
  .dsh-ig-rf-capsule{padding:8px;gap:4px}
  .dsh-ig-rf-capsule-textarea,
  .dsh-ig-rf-capsule.is-prompt .dsh-ig-rf-capsule-textarea{height:auto;min-height:32px;max-height:68px}
}
@media(prefers-reduced-motion:reduce){
  .dsh-ig-rf-composer-mode::before{transition:none}
  .dsh-ig-rf-canvas :is(.dsh-ig-rf-toolbar button,.dsh-ig-rf-capsule,.dsh-ig-rf-capsule *,.dsh-ig-rf-node-actions,.dsh-ig-rf-quick-add,.dsh-ig-rf-image-pending){animation:none;transition:none}
}
@media(prefers-reduced-transparency:reduce){
  .dsh-ig-rf-canvas :is(.dsh-ig-rf-toolbar,.dsh-ig-rf-capsule,.dsh-ig-rf-stylebar,.dsh-ig-rf-node-actions,.dsh-ig-rf-style-popover,.dsh-ig-rf-quick-add){backdrop-filter:none;background:var(--ig-surface)}
}
`
