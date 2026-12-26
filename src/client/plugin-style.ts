export const PLUGIN_STYLE = `
.dsh-ig-clips{min-width:0;--clip-accent:var(--dsw-alias-brand-primary,#366bf5)}
.dsh-ig-clip-nav{display:flex;align-items:center;gap:7px;font-weight:500;margin-bottom:6px}
.dsh-ig-clip-nav span:first-of-type{margin-right:auto}
.dsh-ig-clip-nav span:last-of-type{font-size:12px;min-width:44px;text-align:center;font-variant-numeric:tabular-nums}
.dsh-ig-clips button{display:grid;place-items:center;position:relative;border:0;padding:0;cursor:pointer;background:transparent;color:inherit}
.dsh-ig-clip-nav button{height:26px;width:26px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,#8884)}
.dsh-ig-clip-nav button:disabled{opacity:.35;cursor:default}
.dsh-ig-clip-nav button:enabled:hover{color:var(--clip-accent);border-color:currentColor}
.dsh-ig-clip-strip{display:flex;gap:7px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;padding-bottom:4px}
.dsh-ig-clip-strip button{flex:0 0 91px;height:54px;border-radius:7px;background:#24262b;overflow:hidden;isolation:isolate;color:#fff;font-size:11px;line-height:1;font-variant-numeric:tabular-nums}
.dsh-ig-clip-strip canvas{position:absolute;width:100%;height:100%;object-fit:cover;z-index:-1;opacity:.85}
.dsh-ig-clip-strip button:hover canvas,.dsh-ig-clip-strip button[aria-pressed=true] canvas{opacity:1}
.dsh-ig-clip-strip button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--clip-accent),inset 0 0 0 3px #fff}
.dsh-ig-clip-strip button[aria-pressed=true] canvas{width:calc(100% - 6px);height:calc(100% - 6px);border-radius:4px}
.dsh-ig-clip-strip button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
.dsh-ig-clip-strip span{position:absolute;background:#0009;padding:3px 4px;border-radius:4px}
.dsh-ig-clip-strip span:first-of-type{top:5px;left:5px}
.dsh-ig-clip-strip span:last-of-type{bottom:5px;right:5px}
.dsh-ig-card{list-style:none;border:0;background:none;padding:0}
.dsh-ig-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 0 6px}
.dsh-ig-head-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.dsh-ig-title{display:block;font-size:15px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-desc{display:block;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#7b818b)}
.dsh-ig-body{padding:0}
.dsh-ig-tabs{display:flex;gap:4px;margin:10px 0 4px;border-bottom:1px solid var(--dsw-alias-border-l2,#e8ebf0)}
.dsh-ig-tab{appearance:none;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-tertiary,#7b818b);padding:9px 14px;font:inherit;font-size:13px;cursor:pointer}
.dsh-ig-tab:hover{color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-tab-active{color:var(--dsw-alias-label-primary,inherit);border-bottom-color:var(--dsw-alias-brand-primary,#4c78ff);font-weight:600}
.dsh-ig-settings-summary{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:16px 0 20px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l2,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-layer-2,#fff)}
.dsh-ig-summary-title{display:block;margin-bottom:4px;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-summary-controls{display:flex;align-items:center;justify-content:flex-end;gap:9px;min-width:0}
.dsh-ig-summary-select-label{display:block;min-width:0}
.dsh-ig-default-select{box-sizing:border-box;max-width:230px;height:32px;padding:0 28px 0 10px;border:1px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:7px;background:var(--dsw-alias-bg-layer-3,#fff);color:inherit;font:inherit;font-size:12px;outline:none}
.dsh-ig-default-select:focus{border-color:var(--dsw-alias-brand-primary,#4c78ff)}
.dsh-ig-channel-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:18px 2px 9px}
.dsh-ig-channel-toolbar>div:first-child{display:flex;align-items:center;gap:7px}
.dsh-ig-channel-filter{display:flex;gap:6px}
.dsh-ig-channel-filter button{appearance:none;border:1px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:999px;padding:4px 9px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-tertiary,#7b818b);font:inherit;font-size:11px;cursor:pointer}
.dsh-ig-channel-filter button:hover{border-color:var(--dsw-alias-label-dimmed,#9ca3af)}
.dsh-ig-channel-filter button.dsh-ig-filter-active{border-color:rgba(76,120,255,.4);background:rgba(76,120,255,.08);color:var(--dsw-alias-brand-primary,#4c78ff);font-weight:600}
.dsh-ig-provider-group{margin:18px 0}
.dsh-ig-provider-group-head{display:flex;align-items:center;gap:7px;margin:0 2px 8px}
.dsh-ig-count{color:var(--dsw-alias-label-tertiary,#7b818b);font-size:11px;font-variant-numeric:tabular-nums}
.dsh-ig-empty-channels{padding:18px 4px}
.dsh-ig-default-hint{display:block;margin:10px 0 4px}
.dsh-ig-shared-timeout-field{margin-top:20px;border-top:1px solid var(--dsw-alias-border-l2,#e8ebf0)}
.dsh-ig-field{display:flex;flex-direction:column;gap:6px;padding:12px 0}
.dsh-ig-field + .dsh-ig-field{border-top:0.5px solid var(--dsw-alias-border-l2,#e8ebf0)}
.dsh-ig-label{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-input{box-sizing:border-box;width:100%;height:34px;padding:0 12px;font-size:13px;border:0.5px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:var(--dsw-radius-md,6px);background:var(--dsw-alias-bg-layer-3,transparent);color:inherit;outline:none;transition:border-color .15s}
.dsh-ig-input:focus{border-color:var(--dsw-alias-brand-primary,#4c78ff)}
.dsh-ig-textarea{resize:vertical;min-height:56px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:1.5}
.dsh-ig-input-group{display:flex;gap:8px;align-items:center}
.dsh-ig-file-row{display:flex;align-items:center;gap:10px;min-width:0}
.dsh-ig-file-input{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;clip-path:inset(50%)}
.dsh-ig-file-button{appearance:none;flex:none;border:1px solid var(--dsw-alias-border-l2,#d7dbe0);border-radius:8px;padding:7px 12px;background:var(--dsw-alias-bg-layer-3,#f9fafb);color:var(--dsw-alias-label-secondary,inherit);font-size:13px;cursor:pointer;transition:background .15s,border-color .15s}
.dsh-ig-file-button:hover{background:var(--dsw-alias-bg-layer-2,#edf0f3);border-color:var(--dsw-alias-label-dimmed,#9ca3af)}
.dsh-ig-file-button:focus-within{outline:2px solid var(--dsw-alias-brand-primary,#4c78ff);outline-offset:2px}
.dsh-ig-file-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,inherit);font-size:12px}
.dsh-ig-workflow-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.dsh-ig-workflow-row{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--dsw-alias-border-l2,#eee);border-radius:8px}
.dsh-ig-workflow-main{display:flex;align-items:center;gap:8px}
.dsh-ig-workflow-active{display:inline-flex;align-items:center;cursor:pointer;flex:none}
.dsh-ig-workflow-active input[type=radio]{width:15px;height:15px;accent-color:var(--dsw-alias-brand-primary,#4c78ff);margin:0;cursor:pointer}
.dsh-ig-workflow-name{flex:1;min-width:0}
.dsh-ig-btn-reset{appearance:none;border:0.5px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:var(--dsw-radius-md,6px);padding:5px 12px;background:var(--dsw-alias-bg-layer-3,#f9fafb);color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s}
.dsh-ig-btn-reset:hover{background:var(--dsw-alias-bg-layer-2,#edf0f3);border-color:var(--dsw-alias-label-dimmed,#9ca3af)}
.dsh-ig-hint,.dsh-ig-status{margin:0;color:var(--dsw-alias-label-tertiary,#7b818b);font-size:12px;line-height:1.4}
.dsh-ig-link{color:var(--dsw-alias-label-link,#2563eb);text-decoration:none;white-space:nowrap}.dsh-ig-link:hover{text-decoration:underline}
.dsh-ig-hint-error{color:var(--dsw-alias-label-error,#d33)}
.dsh-ig-sponsor-line{margin:0;display:flex;align-items:center;flex-wrap:wrap;gap:6px;color:var(--dsw-alias-label-primary,inherit);font-size:12px;line-height:1.4}
.dsh-ig-sponsor-tag{display:inline-flex;align-items:center;gap:3px;padding:0 6px;border:1px solid rgba(76,120,255,.25);border-radius:5px;background:rgba(76,120,255,.06);color:var(--dsw-alias-brand-primary,#3b63d9);font-size:11px;font-weight:500;line-height:17px}
.dsh-ig-status-error{color:var(--dsw-alias-label-error,#d33);font-weight:500}
.dsh-ig-default-warning{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsh-ig-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l2,#eee)}
.dsh-ig-check-row{display:flex;align-items:center;gap:8px;cursor:pointer}
.dsh-ig-check-row input[type=checkbox]{width:15px;height:15px;accent-color:var(--dsw-alias-brand-primary,#4c78ff);margin:0}
.dsh-ig-model-picker{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px 12px;max-height:180px;overflow-y:auto;padding:2px 0}
.dsh-ig-model-picker .dsh-ig-check-row{min-width:0}
.dsh-ig-model-option{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}
.dsh-ig-model-default{flex:none;color:var(--dsw-alias-label-tertiary,#7b818b);font-size:11px}
.dsh-ig-fetched-model-option{appearance:none;display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;padding:6px 9px;border:1px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:7px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:12px;line-height:1.2;text-align:left;cursor:pointer}
.dsh-ig-fetched-model-picker{display:flex;flex-wrap:wrap;gap:7px;max-height:180px;overflow-y:auto;padding:1px 0}
.dsh-ig-fetched-model-picker .dsh-ig-fetched-model-option{margin:0}
.dsh-ig-fetched-model-option>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-fetched-model-option:hover{border-color:var(--dsw-alias-label-dimmed,#9ca3af);background:var(--dsw-alias-bg-layer-2,#edf0f3)}
.dsh-ig-fetched-model-option.is-active{border-color:var(--dsw-alias-brand-primary,#4c78ff);background:var(--dsw-alias-bg-layer-2,#edf3ff)}
.dsh-ig-selected-model{display:inline-flex;align-items:center;min-width:0;max-width:100%;border:1px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:7px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-label-secondary,inherit)}
.dsh-ig-selected-model.is-active{border-color:var(--dsw-alias-brand-primary,#4c78ff);background:var(--dsw-alias-bg-layer-2,#edf3ff)}
.dsh-ig-selected-model-pick{appearance:none;display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;padding:6px 4px 6px 9px;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;line-height:1.2;text-align:left;cursor:pointer}
.dsh-ig-selected-model-pick>span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-selected-model-remove{appearance:none;flex:none;padding:6px 8px 6px 2px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#7b818b);font:inherit;font-size:14px;line-height:1;cursor:pointer}
.dsh-ig-selected-model-remove:hover:not(:disabled){color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-selected-model-remove:disabled{opacity:.35;cursor:not-allowed}
.dsh-ig-provider-advanced{margin-top:12px;border:1px solid var(--dsw-alias-border-l2,#e0e4ea);border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f8f9fb);overflow:hidden}
.dsh-ig-inline-disclosure{appearance:none;display:flex;align-items:center;justify-content:space-between;width:100%;min-height:48px;padding:9px 12px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.dsh-ig-inline-disclosure:hover{background:var(--dsw-alias-bg-layer-1,#f1f3f6);color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-inline-disclosure:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:-2px;border-radius:8px}
.dsh-ig-inline-disclosure-copy{display:flex;flex-direction:column;gap:2px;min-width:0}
.dsh-ig-inline-disclosure-title{font-size:13px;font-weight:550;line-height:18px;color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-inline-disclosure-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#7b818b)}
.dsh-ig-advanced-body{padding:10px 12px 4px;background:var(--dsw-alias-bg-layer-3,#fff);border-top:1px solid var(--dsw-alias-border-l2,#e0e4ea)}
.dsh-ig-savedto{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#7b818b);word-break:break-all}
.dsh-ig-save{appearance:none;border:0;border-radius:var(--dsw-radius-md,6px);padding:5px 14px;background:var(--dsw-alias-label-primary,#111827);color:var(--dsw-alias-bg-layer-3,#fff);font:inherit;font-size:13px;font-weight:400;cursor:pointer;transition:opacity .15s}
.dsh-ig-save:disabled{opacity:.4;cursor:default}

/* Provider list: one expandable row per provider, each saving independently. */
.dsh-ig-providers{display:flex;flex-direction:column;gap:8px;margin-top:0;overflow:visible;border:0;background:none}
.dsh-ig-provider-row{border:1px solid var(--dsw-alias-border-l2,#e8ebf0);border-radius:10px;background:var(--dsw-alias-bg-layer-3,#fff);padding:0 14px}
.dsh-ig-provider-row + .dsh-ig-provider-row{border-top:1px solid var(--dsw-alias-border-l2,#e8ebf0)}
.dsh-ig-provider-head-row{display:flex;align-items:center;gap:8px;min-height:48px}
.dsh-ig-provider-head{flex:1;min-width:0;width:100%;min-height:48px;appearance:none;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;display:flex;align-items:center;gap:10px;padding:0}
.dsh-ig-provider-mark{display:grid;place-items:center;flex:none;width:29px;height:29px;border:1px solid var(--dsw-alias-border-l2,#e8ebf0);border-radius:8px;background:var(--dsw-alias-bg-layer-3,#fff);color:var(--dsw-alias-brand-primary,#4c78ff);font-size:12px;font-weight:700}
.dsh-ig-provider-main{display:flex;flex-direction:column;justify-content:center;gap:2px;flex:1;min-width:0}
.dsh-ig-channel-add.dsh-ig-btn-secondary{display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:26px;height:26px;padding:0;border:0;border-radius:7px;background:var(--dsw-alias-bg-layer-2,#f3f4f6);color:var(--dsw-alias-label-tertiary,#7b818b);line-height:1;transition:background .15s,color .15s}
.dsh-ig-channel-add.dsh-ig-btn-secondary:hover:not(:disabled){border:0;background:var(--dsw-alias-bg-layer-1,#e5e7eb);color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-channel-add svg{width:14px;height:14px}
.dsh-ig-provider-head:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#4c78ff);outline-offset:2px;border-radius:var(--dsw-radius-sm,4px)}
.dsh-ig-provider-head:hover .dsh-ig-provider-name{color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-provider-head:hover .dsh-ig-provider-chevron{color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-provider-name{min-width:0;font-size:13px;font-weight:550;line-height:18px;color:var(--dsw-alias-label-primary,inherit);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-provider-meta{min-width:0;color:var(--dsw-alias-label-tertiary,#7b818b);font-size:11px;line-height:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-provider-chevron{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;color:var(--dsw-alias-label-tertiary,#7b818b);transition:transform .16s,color .15s}
.dsh-ig-provider-chevron-open{transform:rotate(180deg)}
.dsh-ig-provider-body{border-top:0;padding:0 0 14px}
.dsh-ig-badge{flex:none;display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;min-height:22px;padding:1px 8px;border:1px solid transparent;border-radius:6px;font-size:11px;font-weight:500;line-height:18px;color:var(--dsw-alias-label-secondary,inherit);white-space:nowrap;max-width:60%;overflow:hidden;text-overflow:ellipsis}
.dsh-ig-badge-dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:none}
.dsh-ig-badge-ok{border-color:rgba(34,197,94,.2);color:#15803d;background:rgba(34,197,94,.08)}
.dsh-ig-badge-missing{border-color:rgba(239,68,68,.18);color:#b91c1c;background:rgba(239,68,68,.06)}
.dsh-ig-badge-neutral{border-color:var(--dsw-alias-border-l2,#e8ebf0);color:var(--dsw-alias-label-tertiary,#7b818b);background:var(--dsw-alias-bg-layer-2,transparent)}
.dsh-ig-badge-checking .dsh-ig-badge-dot{animation:dsh-ig-pulse 1s ease-in-out infinite}
@keyframes dsh-ig-pulse{50%{opacity:.25}}

/* Default provider radio pills. */
.dsh-ig-radios{display:flex;flex-wrap:wrap;gap:8px}
.dsh-ig-radio{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--dsw-alias-border-l2,#d7dbe0);border-radius:999px;padding:5px 12px;cursor:pointer;font-size:12.5px;color:var(--dsw-alias-label-secondary,inherit);transition:border-color .15s,background .15s}
.dsh-ig-radio:hover{border-color:var(--dsw-alias-label-dimmed,#9ca3af)}
.dsh-ig-radio-checked{border-color:var(--dsw-alias-brand-primary,#4c78ff);background:rgba(76,120,255,.08);color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-radio input[type=radio]{width:14px;height:14px;accent-color:var(--dsw-alias-brand-primary,#4c78ff);margin:0;cursor:pointer}
.dsh-ig-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:620px){
  .dsh-ig-settings-summary{align-items:flex-start;flex-direction:column}
  .dsh-ig-summary-controls{justify-content:flex-start;width:100%;flex-wrap:wrap}
  .dsh-ig-default-select{max-width:100%}
  .dsh-ig-channel-toolbar{align-items:flex-start;flex-direction:column}
}

/* Row-level actions: test connection, clear key, save. */
.dsh-ig-row-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap}
.dsh-ig-row-buttons{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dsh-ig-btn-secondary{appearance:none;border:0.5px solid var(--dsw-alias-border-l4,#d7dbe0);border-radius:var(--dsw-radius-md,6px);padding:5px 14px;background:var(--dsw-alias-bg-layer-3,#f9fafb);color:var(--dsw-alias-label-secondary,inherit);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,opacity .15s}
.dsh-ig-btn-secondary:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#edf0f3);border-color:var(--dsw-alias-label-dimmed,#9ca3af)}
.dsh-ig-btn-secondary:disabled{opacity:.45;cursor:default}
.dsh-ig-btn-danger{color:#b91c1c;border-color:rgba(239,68,68,.4)}
.dsh-ig-btn-danger:hover:not(:disabled){background:rgba(239,68,68,.08);border-color:rgba(239,68,68,.6)}

/* Advanced panel subsections reuse the provider list and form controls. */
.dsh-ig-proxy-panel-head{display:flex;align-items:center;gap:8px;margin:14px 0 12px}
.dsh-ig-proxy-panel-head:first-child{margin-top:0}
.dsh-ig-proxy-toolbar{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:0 0 12px}
.dsh-ig-proxy-row{display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap;border-top:1px solid var(--dsw-alias-border-l2,transparent);padding:8px 0}
.dsh-ig-proxy-row:last-child{padding-bottom:0}
.dsh-ig-proxy-label{display:flex;align-items:center;gap:8px;flex:1 1 12rem;min-width:0;flex-wrap:wrap}
.dsh-ig-proxy-controls{display:flex;align-items:center;gap:8px;flex:0 1 auto;flex-wrap:wrap;min-width:0;max-width:100%}
.dsh-ig-proxy-mode{width:auto;max-width:100%;min-width:min(9rem,100%)}
.dsh-ig-proxy-url{width:min(17rem,100%);min-width:0}
.dsh-ig-proxy-status{flex:0 0 100%}

/* Workspace section within the settings card. */
.dsh-ig-section{display:flex;flex-direction:column;gap:6px;margin-top:20px;padding-top:14px;border-top:0.5px solid var(--dsw-alias-border-l2,#e8ebf0)}
.dsh-ig-section-title{font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-status-readonly{color:var(--dsw-alias-label-tertiary,#7b818b);font-style:italic}

.dsh-ig-result{display:grid;gap:10px;max-width:520px}
.dsh-ig-promoted-results{display:grid;gap:16px}
.dsh-ig-image-collection{display:grid;gap:8px;max-width:520px;min-width:0}
.dsh-ig-image-strip{min-width:0;padding:8px 10px 7px;border:1px solid var(--dsw-alias-border-l2,#e2e8f0);border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f8fafc)}
.dsh-ig-image-strip-nav{display:flex;align-items:center;gap:7px;margin-bottom:7px;font-size:12px;font-weight:500}
.dsh-ig-image-strip-nav>span:first-child{margin-right:auto}
.dsh-ig-image-strip-nav>span:nth-of-type(2){min-width:38px;text-align:center;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#64748b)}
.dsh-ig-image-strip-nav button{appearance:none;width:25px;height:25px;padding:0;border:1px solid var(--dsw-alias-border-l2,#d7dce5);border-radius:6px;background:var(--dsw-alias-bg-layer-1,#fff);color:inherit;display:grid;place-items:center;cursor:pointer}
.dsh-ig-image-strip-nav .dsh-ig-image-download-all{width:auto;padding-inline:8px;display:inline-flex;align-items:center;gap:4px;margin-left:0;color:var(--dsw-alias-label-secondary,#64748b);font-size:11px}
.dsh-ig-image-strip-nav .dsh-ig-image-download-all:hover:not(:disabled){color:var(--dsw-alias-brand-primary,#366bf5);border-color:currentColor}
.dsh-ig-image-strip-nav button:hover:not(:disabled){color:var(--dsw-alias-brand-primary,#366bf5);border-color:currentColor}
.dsh-ig-image-strip-nav button:disabled{opacity:.35;cursor:default}
.dsh-ig-image-download-status{margin:-2px 0 6px;color:var(--dsw-alias-label-secondary,#64748b);font-size:11px;line-height:1.4}
.dsh-ig-image-strip-list{display:flex;gap:7px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;padding-bottom:2px}
.dsh-ig-image-strip-list button{position:relative;flex:0 0 76px;height:58px;padding:0;border:0;border-radius:7px;overflow:hidden;background:#dfe3e8;color:#fff;cursor:pointer;isolation:isolate;font-size:11px;line-height:1;font-variant-numeric:tabular-nums}
.dsh-ig-image-strip-list button img{display:block;width:100%;height:100%;object-fit:cover;opacity:.85}
.dsh-ig-image-strip-list button:hover img,.dsh-ig-image-strip-list button[aria-pressed=true] img{opacity:1}
.dsh-ig-image-strip-list button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--dsw-alias-brand-primary,#366bf5),inset 0 0 0 3px #fff}
.dsh-ig-image-strip-list button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#366bf5);outline-offset:2px}
.dsh-ig-image-strip-list button>span{position:absolute;left:5px;bottom:5px;padding:3px 4px;border-radius:4px;background:#0009;color:#fff}
.dsh-ig-image-strip-list button>span:first-child:last-child{inset:0;display:grid;place-items:center;font-size:14px;background:transparent}
.dsh-ig-result-title{font-size:14px;font-weight:600}
.dsh-ig-container{position:relative;display:inline-block;width:fit-content;max-width:100%;justify-self:start;border-radius:12px;overflow:hidden;line-height:0;isolation:isolate}
.dsh-ig-container:hover .dsh-ig-toolbar,.dsh-ig-container:focus-within .dsh-ig-toolbar{opacity:1;pointer-events:auto}
.dsh-ig-toolbar{position:absolute;top:8px;left:8px;display:flex;align-items:center;gap:5px;padding:3px 5px;border-radius:8px;background:rgba(0,0,0,0.65);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .18s ease;z-index:2;line-height:1}
.dsh-ig-tool-btn{appearance:none;border:0;background:transparent;color:#fff;padding:5px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s,color .15s}
.dsh-ig-tool-btn:hover{background:rgba(255,255,255,0.25)}
.dsh-ig-tool-btn-danger:hover{background:rgba(239,68,68,0.75)!important;color:#fff!important}
.dsh-ig-toast{position:absolute;top:100%;left:0;margin-top:5px;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,0.85);color:#fff;font-size:11px;white-space:nowrap;pointer-events:none;z-index:4}
.dsh-ig-image{display:block;max-width:100%;max-height:520px;border-radius:12px;background:#f2f3f5;cursor:pointer}
.dsh-ig-version-nav{position:absolute;right:8px;bottom:8px;display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:rgba(15,23,42,.72);color:#fff;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:11px;line-height:1;z-index:2}
.dsh-ig-version-nav button{appearance:none;border:0;background:transparent;color:inherit;width:25px;height:25px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:17px;line-height:1}
.dsh-ig-version-nav button:hover:not(:disabled){background:rgba(255,255,255,.2)}
.dsh-ig-version-nav button:disabled{opacity:.3;cursor:default}
.dsh-ig-version-count{min-width:34px;text-align:center;font-variant-numeric:tabular-nums}
.dsh-ig-regenerate-overlay{position:absolute;inset:0;background:rgba(15,23,42,0.52);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;z-index:3;animation:dsh-ig-fade .18s ease-out;line-height:1.4;border-radius:12px}
.dsh-ig-regenerate-spinner{width:28px;height:28px;border:3px solid rgba(255,255,255,0.25);border-top-color:#fff;border-radius:50%;animation:dsh-ig-spin .8s linear infinite}
.dsh-ig-regenerate-overlay-text{font-size:12.5px;font-weight:550;color:#fff;letter-spacing:0.2px;text-shadow:0 1px 2px rgba(0,0,0,0.4)}
.dsh-ig-regenerate-overlay-cancel{appearance:none;border:1px solid rgba(255,255,255,0.4);border-radius:6px;background:rgba(255,255,255,0.15);color:#fff;padding:3px 12px;font-size:11.5px;cursor:pointer;transition:background .15s}
.dsh-ig-regenerate-overlay-cancel:hover{background:rgba(255,255,255,0.3)}
@keyframes dsh-ig-spin{to{transform:rotate(360deg)}}
.dsh-ig-regenerate-backdrop{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(11,17,29,.6);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);animation:dsh-ig-fade .15s ease-out}
.dsh-ig-regenerate-dialog{width:min(520px,100%);border:1px solid var(--dsw-alias-border-l2,#dfe3ea);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#172033);box-shadow:0 24px 72px rgba(11,17,29,.28);padding:20px;box-sizing:border-box;line-height:1.4}
.dsh-ig-regenerate-dialog h3{margin:0;font-size:16px;font-weight:650}
.dsh-ig-regenerate-dialog p{margin:7px 0 16px;color:var(--dsw-alias-label-tertiary,#737d8f);font-size:12.5px;line-height:1.55}
.dsh-ig-regenerate-dialog label{display:grid;gap:7px;font-size:12.5px;font-weight:600}
.dsh-ig-regenerate-dialog textarea{box-sizing:border-box;width:100%;min-height:132px;resize:vertical;border:1px solid var(--dsw-alias-border-l2,#d7dce5);border-radius:9px;padding:11px 12px;background:var(--dsw-alias-bg-layer-2,#fff);color:inherit;font:inherit;font-size:13px;line-height:1.55;outline:none}
.dsh-ig-regenerate-dialog textarea:focus{border-color:var(--dsw-alias-brand-primary,#4c78ff);box-shadow:0 0 0 3px rgba(76,120,255,.12)}
.dsh-ig-regenerate-error{margin-top:10px!important;color:var(--dsw-alias-label-error,#d33)!important}
.dsh-ig-regenerate-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:16px}
.dsh-ig-regenerate-actions button{height:35px;padding:0 14px;border-radius:7px;font:inherit;font-size:13px;font-weight:550;cursor:pointer}
.dsh-ig-regenerate-cancel{border:1px solid var(--dsw-alias-border-l2,#d7dce5);background:transparent;color:inherit}
.dsh-ig-regenerate-confirm{border:1px solid var(--dsw-alias-brand-primary,#3569ed);background:var(--dsw-alias-brand-primary,#3569ed);color:var(--dsw-alias-label-primary-inverted,#fff)}
.dsh-ig-regenerate-actions button:disabled{opacity:.5;cursor:default}
@media(hover:none){.dsh-ig-container .dsh-ig-toolbar{opacity:1;pointer-events:auto}}
@keyframes dsh-ig-fade{from{opacity:0}to{opacity:1}}
.dsh-ig-error{color:var(--dsw-alias-label-error,#d33);font-size:13px}
.dsh-ig-loading{color:var(--dsw-alias-label-tertiary,#7b818b);font-size:13px}

/* Native Workspace Gallery & Studio View (Renders seamlessly inside DSH Session View) */
.dsh-ig-gallery-page{width:100%;height:100%;background:var(--dsw-alias-bg-layer-1,#ffffff);display:flex;flex-direction:column;overflow:hidden;flex:1}

/* 1. Top Navigation Tab Bar */
.dsh-ig-studio-tabs-bar{display:flex;overflow-x:auto;scrollbar-width:thin;white-space:nowrap;align-items:center;gap:6px;padding:6px 24px;border-bottom:1px solid var(--dsw-alias-border-l2,#e5e7eb);background:var(--dsw-alias-bg-layer-1,#ffffff);flex-shrink:0}
.dsh-ig-studio-tab-btn{appearance:none;-webkit-appearance:none;border:0;background:transparent;display:inline-flex;align-items:center;gap:7px;padding:7px 14px;font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary,#64748b);cursor:pointer;border-radius:6px;transition:color .15s ease,background-color .15s ease}
.dsh-ig-studio-tab-btn:hover{color:var(--dsw-alias-label-primary,#0f172a);background:var(--dsw-alias-bg-layer-2,#f1f5f9)}
.dsh-ig-studio-tab-btn.is-active{color:var(--dsw-alias-brand-primary,#2563eb);font-weight:600;background:rgba(37,99,235,0.08)}

/* 2. Secondary Filter & Search Toolbar */
.dsh-ig-studio-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 24px;background:var(--dsw-alias-bg-layer-1,#ffffff);border-bottom:1px solid var(--dsw-alias-border-l2,#f1f5f9);flex-shrink:0;flex-wrap:wrap;row-gap:8px;min-width:0}
/* Controls that do not fit move to the next row instead of sliding under each other (#130); a wide page still fits one row. */
.dsh-ig-studio-toolbar-left{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:1 1 auto;min-width:0}
.dsh-ig-studio-toolbar-right{display:flex;align-items:center;gap:10px;flex-shrink:0;margin-left:auto}
.dsh-ig-studio-toolbar-left>*,.dsh-ig-studio-toolbar-right>*{flex-shrink:0;white-space:nowrap}
.dsh-ig-studio-toolbar-left>.dsh-ig-studio-search-wrap{flex:1 1 140px;flex-shrink:1}
.dsh-ig-page-in-sidebar .dsh-ig-studio-toolbar{padding:10px 14px}

/* Modern Custom Select (Removes OS default arrows & ugly borders) */
.dsh-ig-studio-select{appearance:none;-webkit-appearance:none;-moz-appearance:none;height:32px;line-height:30px;padding:0 28px 0 12px;font-size:12.5px;color:var(--dsw-alias-label-primary,#334155);background-color:var(--dsw-alias-bg-layer-2,#ffffff);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 9px center;border:1px solid var(--dsw-alias-border-l2,#e2e8f0);border-radius:6px;outline:none;cursor:pointer;box-sizing:border-box;transition:border-color .15s ease,box-shadow .15s ease,background-color .15s ease}
.dsh-ig-studio-select:hover{border-color:var(--dsw-alias-border-l1,#cbd5e1);background-color:var(--dsw-alias-bg-layer-1,#f8fafc)}
.dsh-ig-studio-select:focus{border-color:var(--dsw-alias-brand-primary,#3b82f6);box-shadow:0 0 0 2px rgba(59,130,246,0.15)}
.dsh-ig-studio-select-sort{font-weight:500}

/* Unified Search Input */
.dsh-ig-studio-search-wrap{position:relative;display:flex;align-items:center;min-width:140px;max-width:320px;flex:1}
.dsh-ig-studio-search-icon{position:absolute;left:10px;color:var(--dsw-alias-label-tertiary,#94a3b8);pointer-events:none}
.dsh-ig-studio-search-input{width:100%;height:32px;line-height:30px;padding:0 12px 0 32px;font-size:12.5px;border:1px solid var(--dsw-alias-border-l2,#e2e8f0);border-radius:6px;background-color:var(--dsw-alias-bg-layer-2,#ffffff);color:inherit;outline:none;box-sizing:border-box;transition:border-color .15s ease,box-shadow .15s ease}
.dsh-ig-studio-search-input:hover{border-color:var(--dsw-alias-border-l1,#cbd5e1)}
.dsh-ig-studio-search-input:focus{border-color:var(--dsw-alias-brand-primary,#3b82f6);box-shadow:0 0 0 2px rgba(59,130,246,0.15)}
.dsh-ig-studio-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#94a3b8)}

/* 3. Grid & Responsive Cards */
.dsh-ig-gallery-page .dsh-ig-workspace-filter-label{border-color:var(--dsw-alias-border-l2,#e2e8f0)}
.dsh-ig-library-controls{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:14px 24px 2px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-ig-library-filters{display:inline-flex;align-items:center;gap:3px;padding:3px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#f2f4f7);border:1px solid var(--dsw-alias-border-l2,#e5e7eb)}
.dsh-ig-library-filters button{display:flex;align-items:center;justify-content:center;white-space:nowrap;gap:6px;height:29px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#5c677a);font-size:13px;font-weight:500;border-radius:6px;padding:0 12px;cursor:pointer}
.dsh-ig-library-filters button span{font-size:11px;font-variant-numeric:tabular-nums;opacity:.8}
.dsh-ig-library-filters button:hover{color:var(--dsw-alias-label-primary,#182033)}
.dsh-ig-library-filters button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-brand-primary-new-colorprimary-new-color,#3264ed);box-shadow:0 1px 5px #17243e1c;font-weight:600}
.dsh-ig-library-note{border:0;text-align:left;padding:6px 24px;background:transparent;color:var(--dsw-alias-label-secondary,#64748b);font-size:13px}
button.dsh-ig-library-note{cursor:pointer}
.dsh-ig-clip-group{position:relative;min-width:0}
.dsh-ig-clip-body{display:flex;flex-direction:column;width:100%;flex:1;background:none;border:0;padding:0;font:inherit;text-align:left;color:inherit;cursor:pointer}
.dsh-ig-clip-group:focus-within .dsh-ig-card-toolbar,.dsh-ig-clip-group:focus-within .dsh-ig-card-checkbox{opacity:1;pointer-events:auto}
.dsh-ig-clip-group .dsh-ig-gallery-card-meta{min-width:0;align-self:stretch}
.dsh-ig-clip-group .dsh-ig-gallery-card-media{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(2,minmax(0,1fr));gap:2px}
.dsh-ig-clip-group canvas{object-fit:cover;width:100%;height:100%;min-width:0;min-height:0}
.dsh-ig-clip-group canvas:first-child{grid-column:1/-1}
.dsh-ig-clip-group canvas:nth-child(2):nth-last-of-type(1){grid-column:1/-1}
.dsh-ig-open-clips,.dsh-ig-clip-back{display:inline-flex;align-items:center;gap:3px;font-size:12px;color:var(--dsw-alias-brand-primary,#366bf5)}
.dsh-ig-clip-heading{display:flex;align-items:center;gap:14px;padding:6px 24px;font-size:13px;font-weight:500}
.dsh-ig-clip-back{background:none;border:0;cursor:pointer;padding:4px 0;font-size:13px}
.dsh-ig-video-tile canvas,.dsh-ig-video-tile video{width:100%;height:100%;object-fit:cover}
.dsh-ig-video-tile video{position:absolute;inset:0;pointer-events:none}
.dsh-ig-video-open{position:absolute;right:9px;bottom:9px;display:flex;gap:5px;align-items:center;border:0;border-radius:5px;background:#0b1225bf;color:white;font-size:12px;font-weight:500;padding:3px 7px;cursor:pointer;font-variant-numeric:tabular-nums}
.dsh-ig-video-parts{left:9px;right:auto;gap:3px;backdrop-filter:blur(6px);padding-inline:6px}
button.dsh-ig-video-parts:is(:hover,:focus-visible){background:var(--dsw-alias-brand-primary,#366bf5)}
@media(max-width:680px){.dsh-ig-video-tile .dsh-ig-video-open{font-size:11px;gap:2px;padding-inline:4px;bottom:6px}.dsh-ig-video-parts{left:5px}}
.dsh-ig-video-tile a,.dsh-ig-lightbox-actions a{text-decoration:none}
.dsh-ig-gallery-card:focus-within .dsh-ig-card-toolbar{opacity:1;pointer-events:auto}
.dsh-ig-page-in-sidebar .dsh-ig-library-controls{padding-inline:14px}
.dsh-ig-page-in-sidebar .dsh-ig-library-filters button{padding-inline:8px}
@media(max-width:680px){
  .dsh-ig-gallery-page .dsh-ig-studio-tabs-bar,.dsh-ig-gallery-page .dsh-ig-studio-toolbar,.dsh-ig-library-controls,.dsh-ig-gallery-page .dsh-ig-gallery-page-body:not(.is-workbench){padding-inline:12px}
  .dsh-ig-library-filters button{padding-inline:8px}
  .dsh-ig-gallery-page .dsh-ig-gallery-grid{grid-template-columns:repeat(auto-fill,minmax(min(155px,100%),1fr));gap:12px}
  .dsh-ig-gallery-page .dsh-ig-lightbox-img-wrap{padding:8px 40px}
  .dsh-ig-gallery-page .dsh-ig-lightbox-nav-prev{left:3px}
  .dsh-ig-gallery-page .dsh-ig-lightbox-nav-next{right:3px}
}
.dsh-ig-gallery-page-body{flex:1;overflow-y:auto;padding:20px 24px}
.dsh-ig-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:18px}
.dsh-ig-gallery-sentinel{grid-column:1/-1;height:1px;width:100%}
.dsh-ig-gallery-card{background:var(--dsw-alias-bg-layer-2,#ffffff);border:1px solid var(--dsw-alias-border-l2,#e2e8f0);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;cursor:pointer;transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease;content-visibility:auto;contain-intrinsic-size:auto 280px}
.dsh-ig-gallery-card:hover{transform:translateY(-2px);box-shadow:0 10px 20px -5px rgba(0,0,0,0.06),0 4px 6px -2px rgba(0,0,0,0.03);border-color:var(--dsw-alias-border-l1,#cbd5e1)}
.dsh-ig-gallery-card-media{position:relative;width:100%;aspect-ratio:1/1;background:#f1f5f9;overflow:hidden;display:flex;align-items:center;justify-content:center}
.dsh-ig-gallery-card-img{width:100%;height:100%;object-fit:cover;transition:transform .25s ease;animation:dsh-ig-fade .3s ease}
.dsh-ig-gallery-card:hover .dsh-ig-gallery-card-img{transform:scale(1.03)}
.dsh-ig-gallery-card-loading{font-size:12px;color:#94a3b8}
.dsh-ig-gallery-card-error{font-size:12px;color:#ef4444;padding:8px;text-align:center}

/* Floating Action Toolbar on Card Hover */
.dsh-ig-gallery-card:hover .dsh-ig-card-toolbar{opacity:1;pointer-events:auto}
.dsh-ig-gallery-card.is-manage-mode .dsh-ig-card-toolbar{display:none}
.dsh-ig-card-toolbar{position:absolute;top:6px;right:6px;display:flex;align-items:center;gap:3px;padding:3px 5px;border-radius:6px;background:rgba(15,23,42,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .18s ease;z-index:10;line-height:1}

/* Card Bottom Metadata */
.dsh-ig-gallery-card-meta{padding:10px 12px;display:flex;flex-direction:column;gap:5px;background:var(--dsw-alias-bg-layer-2,#ffffff);flex:1}
.dsh-ig-card-badge-row{display:flex;align-items:center}
.dsh-ig-card-badge{display:inline-block;padding:0;border-radius:0;background:transparent;color:var(--dsw-alias-label-caption,#929bad);font-size:10.5px;font-weight:500;letter-spacing:.01em;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-ig-gallery-card-prompt-line{font-size:12.5px;font-weight:500;color:var(--dsw-alias-label-primary,#1e293b);line-height:1.4;min-height:1.4em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* An imported image has no prompt: its line keeps one row of height and the footer sits at the bottom, so mixed rows align (#113). */
.dsh-ig-card-footer-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding-top:2px}
.dsh-ig-card-meta-text{font-size:11px;color:var(--dsw-alias-label-tertiary,#94a3b8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-ig-card-fav-btn{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#94a3b8);padding:2px;border-radius:4px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:color .15s,transform .15s;flex-shrink:0}
.dsh-ig-card-fav-btn:hover{color:#ef4444;transform:scale(1.15)}
.dsh-ig-card-fav-btn.is-favorited{color:#ef4444}

/* Placeholders for Upcoming Routes */
.dsh-ig-placeholder-view{display:flex;align-items:center;justify-content:center;min-height:360px;height:100%;padding:24px}
.dsh-ig-placeholder-card{max-width:500px;width:100%;text-align:center;padding:36px 28px;background:var(--dsw-alias-bg-layer-2,#ffffff);border:1px dashed var(--dsw-alias-border-l2,#e2e8f0);border-radius:14px;display:flex;flex-direction:column;align-items:center;gap:12px}
.dsh-ig-placeholder-icon{font-size:40px;line-height:1}
.dsh-ig-placeholder-header{display:flex;align-items:center;gap:8px;justify-content:center}
.dsh-ig-placeholder-title{font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);margin:0}
.dsh-ig-placeholder-badge{font-size:11px;font-weight:500;background:rgba(37,99,235,0.1);color:#2563eb;padding:2px 8px;border-radius:12px}
.dsh-ig-placeholder-desc{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary,#64748b);margin:0}
.dsh-ig-placeholder-tip{margin-top:6px;padding:8px 12px;font-size:12px;background:var(--dsw-alias-bg-layer-3,#f8fafc);border-radius:8px;color:var(--dsw-alias-label-tertiary,#64748b);text-align:left}

/* Empty State */
.dsh-ig-gallery-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:360px;text-align:center;color:var(--dsw-alias-label-tertiary,#94a3b8)}
.dsh-ig-gallery-empty-icon{display:block;width:44px;height:44px;margin-bottom:10px;color:var(--dsw-alias-label-tertiary,#94a3b8);opacity:.7}
.dsh-ig-gallery-empty-title{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary,inherit);margin-bottom:4px}
.dsh-ig-gallery-empty-desc{font-size:13px;max-width:360px;line-height:1.5}

/* Pure Centered Lightbox */
.dsh-ig-lightbox-backdrop{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.88);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:0;box-sizing:border-box;cursor:zoom-out;animation:dsh-ig-fade .15s ease-out}
.dsh-ig-lightbox-topbar{position:relative;width:100%;box-sizing:border-box;padding:16px 24px 4px;display:flex;flex-shrink:0;align-items:center;justify-content:space-between;z-index:10;pointer-events:none}
.dsh-ig-lightbox-meta{display:flex;align-items:center;gap:8px;pointer-events:auto}
.dsh-ig-tag{display:inline-block;padding:2px 6px;border-radius:4px;background:var(--dsw-alias-bg-layer-3,#edf0f3);color:var(--dsw-alias-label-secondary,inherit);font-weight:500;text-transform:uppercase;font-size:10px}
.dsh-ig-tag-model{background:rgba(76,120,255,0.1);color:#4c78ff}
.dsh-ig-lightbox-close-btn{appearance:none;border:0;background:rgba(255,255,255,0.15);color:#fff;border-radius:50%;width:34px;height:34px;font-size:16px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s;pointer-events:auto}
.dsh-ig-lightbox-close-btn:hover{background:rgba(255,255,255,0.3)}
.dsh-ig-lightbox-img-wrap{flex:1;min-height:0;width:100%;box-sizing:border-box;padding:8px 88px;display:flex;align-items:center;justify-content:center;cursor:default}
.dsh-ig-lightbox-img{max-width:100%;max-height:100%;object-fit:contain;border-radius:8px;box-shadow:0 24px 60px rgba(0,0,0,0.7);user-select:none;animation:dsh-ig-lightbox-in .22s cubic-bezier(0.16,1,0.3,1)}
@keyframes dsh-ig-lightbox-in{from{opacity:0;transform:scale(0.985)}to{opacity:1;transform:scale(1)}}
.dsh-ig-lightbox-bottombar{position:relative;flex-shrink:0;margin:0 auto 20px;max-width:min(92vw,760px);background:rgba(20,22,26,0.85);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,0.15);border-radius:14px;padding:10px 16px;display:flex;flex-direction:column;gap:8px;color:#fff;box-shadow:0 16px 40px rgba(0,0,0,0.5);cursor:default}
.dsh-ig-lightbox-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsh-ig-lightbox-prompt-text{font-size:13px;line-height:1.4;color:rgba(255,255,255,0.92);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.dsh-ig-lightbox-counter{display:inline-flex;align-items:center;padding:2px 8px;border-radius:4px;background:rgba(255,255,255,0.15);color:#fff;font-size:11.5px;font-weight:500;font-variant-numeric:tabular-nums}
.dsh-ig-lightbox-nav-btn{position:fixed;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.12);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:100;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:background-color .15s ease,transform .15s ease,opacity .15s ease;outline:none}
.dsh-ig-lightbox-nav-btn:hover:not(:disabled){background:rgba(255,255,255,0.28);transform:translateY(-50%) scale(1.08)}
.dsh-ig-lightbox-nav-btn:disabled{opacity:0.2;cursor:not-allowed;pointer-events:none}
.dsh-ig-lightbox-nav-prev{left:24px}
.dsh-ig-lightbox-nav-next{right:24px}
.dsh-ig-lightbox-loading{display:flex;align-items:center;justify-content:center;min-width:180px;min-height:180px}
.dsh-ig-lightbox-spinner{width:36px;height:36px;border:3px solid rgba(255,255,255,0.2);border-top-color:#fff;border-radius:50%;animation:dsh-ig-spin .8s linear infinite}
@keyframes dsh-ig-spin{to{transform:rotate(360deg)}}
.dsh-ig-lightbox-btn{appearance:none;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#fff;border-radius:8px;padding:6px 11px;font-size:12.5px;white-space:nowrap;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:background .15s,border-color .15s,color .15s}
.dsh-ig-lightbox-btn:hover{background:rgba(255,255,255,0.22)}
.dsh-ig-lightbox-btn-danger{border-color:rgba(239,68,68,0.4);color:#fca5a5;margin-left:auto}
.dsh-ig-lightbox-btn-danger:hover{background:rgba(239,68,68,0.35)!important;color:#fff!important;border-color:rgba(239,68,68,0.7)!important}
.dsh-ig-gallery-page-toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.85);color:#fff;padding:6px 14px;border-radius:8px;font-size:13px;z-index:99999;animation:dsh-ig-fade .15s}

/* Card selection and checkbox */
.dsh-ig-gallery-card.is-selected{box-shadow:0 0 0 2px var(--dsw-alias-brand-primary,#2563eb);border-color:transparent}
.dsh-ig-card-checkbox{position:absolute;top:8px;left:8px;width:22px;height:22px;border-radius:50%;border:1.5px solid rgba(255,255,255,0.7);background:rgba(0,0,0,0.35);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;z-index:5;opacity:0;transition:opacity .15s ease,background-color .15s ease,border-color .15s ease;padding:0;outline:none}
.dsh-ig-gallery-card:hover .dsh-ig-card-checkbox,.dsh-ig-gallery-card.is-manage-mode .dsh-ig-card-checkbox,.dsh-ig-card-checkbox.is-checked{opacity:1}
.dsh-ig-card-checkbox.is-checked{background:var(--dsw-alias-brand-primary,#2563eb);border-color:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-label-primary-inverted,#fff)}

/* Studio button in toolbar */
.dsh-ig-studio-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;box-sizing:border-box;border-radius:6px;border:1px solid var(--dsw-alias-border-subtle,rgba(0,0,0,0.12));background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,inherit);font-size:12.5px;font-weight:500;cursor:pointer;transition:border-color .15s,background .15s,color .15s}
.dsh-ig-studio-btn:hover{background:var(--dsw-alias-bg-layer-3,#f3f4f6);border-color:var(--dsw-alias-border-default,rgba(0,0,0,0.2))}
.dsh-ig-studio-btn.is-active{background:var(--dsw-alias-brand-primary,#2563eb);border-color:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-label-primary-inverted,#fff)}
.dsh-ig-studio-btn-danger{color:#ef4444;border-color:rgba(239,68,68,0.35);background:rgba(239,68,68,0.06)}
.dsh-ig-studio-btn-danger:hover{background:rgba(239,68,68,0.14);border-color:rgba(239,68,68,0.6);color:#dc2626}
.dsh-ig-studio-btn-danger.is-active{background:#dc2626;border-color:#dc2626;color:#fff}

/* Floating Batch Action Bar */
.dsh-ig-batch-bar{box-sizing:border-box;width:max-content;max-width:calc(100vw - 24px);flex-wrap:wrap;justify-content:center;white-space:nowrap;position:fixed;bottom:24px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:16px;background:rgba(20,24,32,0.92);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,0.18);border-radius:40px;padding:8px 16px;box-shadow:0 16px 40px rgba(0,0,0,0.5);z-index:99990;animation:dsh-ig-slide-up .2s cubic-bezier(0.16,1,0.3,1);color:#fff}
@keyframes dsh-ig-slide-up{from{transform:translate(-50%,20px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
.dsh-ig-batch-bar-left,.dsh-ig-batch-bar-right{flex-wrap:wrap;justify-content:center;max-width:100%}
.dsh-ig-batch-bar-left{display:flex;align-items:center;gap:10px}
.dsh-ig-batch-bar-right{display:flex;align-items:center;gap:8px;border-left:1px solid rgba(255,255,255,0.15);padding-left:12px}
@media (max-width:960px){
  .dsh-ig-batch-bar{flex-direction:column;gap:8px;padding:10px 12px;border-radius:18px}
  .dsh-ig-batch-bar-right{padding-left:0;border-left:0}
  .dsh-ig-batch-bar .dsh-ig-batch-btn{padding:5px 8px}
}
.dsh-ig-batch-counter{font-size:13px;font-weight:600;color:rgba(255,255,255,0.95);margin-right:4px}
.dsh-ig-batch-btn{appearance:none;border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.08);color:#fff;border-radius:20px;padding:5px 12px;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:background .15s,border-color .15s,color .15s}
.dsh-ig-batch-btn:hover:not(:disabled){background:rgba(255,255,255,0.2)}
.dsh-ig-batch-btn:disabled{opacity:0.4;cursor:not-allowed}
.dsh-ig-batch-btn.is-favorited{background:rgba(239,68,68,0.15);border-color:rgba(239,68,68,0.4);color:#fca5a5}
.dsh-ig-batch-btn.is-favorited:hover:not(:disabled){background:rgba(239,68,68,0.25)!important;border-color:rgba(239,68,68,0.6)!important;color:#fff!important}
.dsh-ig-batch-btn-download:hover:not(:disabled){background:rgba(59,130,246,0.2)!important;border-color:rgba(59,130,246,0.5)!important;color:#93c5fd!important}
.dsh-ig-batch-divider{width:1px;height:16px;background:rgba(255,255,255,0.18);margin:0 2px;display:inline-block}
.dsh-ig-batch-btn-danger{background:rgba(239,68,68,0.2);border-color:rgba(239,68,68,0.5);color:#fca5a5}
.dsh-ig-batch-btn-danger:hover:not(:disabled){background:rgba(239,68,68,0.4)!important;border-color:rgba(239,68,68,0.8)!important;color:#fff!important}
.dsh-ig-batch-btn-exit{border-color:transparent;background:transparent;color:rgba(255,255,255,0.7)}
.dsh-ig-batch-btn-exit:hover{background:rgba(255,255,255,0.1);color:#fff}

/* Batch Delete Confirmation Modal */
.dsh-ig-modal-backdrop{position:fixed;inset:0;background:rgba(0,0,0,0.65);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);z-index:100005;display:flex;align-items:center;justify-content:center;padding:16px;animation:dsh-ig-fade .15s ease-out}
.dsh-ig-modal-box{width:100%;max-width:440px;background:var(--dsw-alias-bg-layer-1,#1c1e24);border:1px solid var(--dsw-alias-border-subtle,rgba(255,255,255,0.12));border-radius:12px;padding:22px;box-sizing:border-box;box-shadow:0 20px 50px rgba(0,0,0,0.45);color:var(--dsw-alias-label-primary,#fff);animation:dsh-ig-scale-up .15s ease-out}
@keyframes dsh-ig-scale-up{from{transform:scale(0.95);opacity:0}to{transform:scale(1);opacity:1}}
.dsh-ig-modal-header{display:flex;align-items:flex-start;gap:12px;margin-bottom:12px}
.dsh-ig-modal-icon-danger{width:36px;height:36px;border-radius:50%;background:rgba(239,68,68,0.12);color:#ef4444;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dsh-ig-modal-title{font-size:16px;font-weight:600;line-height:1.4}
.dsh-ig-modal-body{margin-bottom:20px;padding-left:48px}
.dsh-ig-modal-desc{font-size:13.5px;color:var(--dsw-alias-label-secondary,rgba(255,255,255,0.7));margin:0 0 14px 0;line-height:1.5}
.dsh-ig-modal-checkbox-label{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-primary,inherit);cursor:pointer;user-select:none}
.dsh-ig-modal-checkbox-label input{margin:0;cursor:pointer;width:15px;height:15px}
.dsh-ig-modal-footer{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.dsh-ig-modal-btn{height:34px;padding:0 14px;border-radius:6px;font-size:13px;font-weight:500;cursor:pointer;transition:background .15s,border-color .15s,color .15s;outline:none}
.dsh-ig-modal-btn-cancel{background:transparent;border:1px solid var(--dsw-alias-border-subtle,rgba(255,255,255,0.2));color:var(--dsw-alias-label-primary,inherit)}
.dsh-ig-modal-btn-cancel:hover{background:var(--dsw-alias-bg-layer-3,rgba(255,255,255,0.08))}
.dsh-ig-modal-btn-danger{background:#dc2626;border:1px solid #dc2626;color:#fff}
.dsh-ig-modal-btn-danger:hover{background:#b91c1c;border-color:#b91c1c}
.dsh-ig-modal-btn-primary{background:linear-gradient(135deg,#3b82f6,#2563eb);border:1px solid #2563eb;color:#fff;display:inline-flex;align-items:center;gap:6px}
.dsh-ig-modal-btn-primary:hover:not(:disabled){background:linear-gradient(135deg,#2563eb,#1d4ed8)}
.dsh-ig-modal-btn-primary:disabled{opacity:0.5;cursor:not-allowed}
.dsh-ig-regenerate-modal-box{max-width:520px}
.dsh-ig-regenerate-modal-icon{width:36px;height:36px;border-radius:50%;background:rgba(59,130,246,0.15);color:#3b82f6;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dsh-ig-regenerate-modal-title-wrap{display:flex;flex-direction:column;gap:4px}
.dsh-ig-regenerate-modal-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsh-ig-regenerate-modal-textarea{width:100%;box-sizing:border-box;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,0.25));border:1px solid var(--dsw-alias-border-subtle,rgba(255,255,255,0.15));border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary,#fff);resize:vertical;font-family:inherit;outline:none;transition:border-color .15s,box-shadow .15s}
.dsh-ig-regenerate-modal-textarea:focus{border-color:#3b82f6;box-shadow:0 0 0 2px rgba(59,130,246,0.2)}
.dsh-ig-lightbox-btn-regenerate:hover{color:#60a5fa!important;border-color:rgba(96,165,250,0.5)!important;background:rgba(96,165,250,0.12)!important}
.dsh-ig-lightbox-generating-indicator{display:inline-flex;align-items:center;gap:8px;padding:4px 12px;background:rgba(37,99,235,0.2);border:1px solid rgba(59,130,246,0.5);border-radius:20px;font-size:12px;color:#93c5fd;animation:dsh-ig-fade .15s ease-out}
.dsh-ig-lightbox-spinner-sm{width:12px;height:12px;border:2px solid rgba(147,197,253,0.3);border-top-color:#93c5fd;border-radius:50%;animation:dsh-ig-spin .8s linear infinite;flex-shrink:0}
.dsh-ig-lightbox-abort-btn{appearance:none;background:transparent;border:0;color:#fca5a5;font-size:11.5px;cursor:pointer;padding:0 4px;margin-left:4px;text-decoration:underline;text-underline-offset:2px}
.dsh-ig-lightbox-abort-btn:hover{color:#ef4444}

/* Hide floating chat composer and width handles when the conversation-view
   gallery page is active. The right-sidebar variant (dsh-ig-page-in-sidebar)
   is excluded: the native conversation runs beside it and needs its composer
   and the column handles untouched. */
[data-conversation-scroll]:has(.dsh-ig-gallery-page:not(.dsh-ig-page-in-sidebar)) [data-composer-seat]{display:none!important}
:has(> [data-conversation-scroll]:has(.dsh-ig-gallery-page:not(.dsh-ig-page-in-sidebar))) > [class*="widthHandle"],
:has(.dsh-ig-gallery-page:not(.dsh-ig-page-in-sidebar)) [class*="widthHandle"],
.root:has(.dsh-ig-gallery-page:not(.dsh-ig-page-in-sidebar)) [class*="widthHandle"]{display:none!important}

/* Custom channel proposal card rendered in chat. */
.dsh-ig-custom-card{display:grid;gap:10px;max-width:520px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l2,#dfe3ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,inherit);font-size:13px;line-height:1.5}
.dsh-ig-custom-card-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dsh-ig-custom-card-title{display:inline-flex;align-items:center;gap:6px;font-size:14px;font-weight:600}
.dsh-ig-custom-card-url{font-size:12px;color:var(--dsw-alias-label-tertiary,#6b7280);word-break:break-all}
.dsh-ig-custom-card-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsh-ig-custom-card-meta{display:grid;gap:4px;font-size:12.5px}
.dsh-ig-custom-card-meta code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#f1f5f9)}
.dsh-ig-custom-card-details summary{cursor:pointer;font-size:12px;color:var(--dsw-alias-label-secondary,#64748b)}
.dsh-ig-custom-card-details pre{margin:6px 0 0;padding:8px 10px;max-height:220px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f8fafc);border:1px solid var(--dsw-alias-border-l2,#e2e8f0);font-size:11.5px;line-height:1.45}
.dsh-ig-custom-card-preview{display:flex;align-items:center;gap:10px}
.dsh-ig-custom-card-preview img{border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#e2e8f0);object-fit:contain;background:#fff}
.dsh-ig-custom-card-error{display:grid;gap:8px;padding:10px;border-radius:8px;background:rgba(239,68,68,.06);border:1px solid rgba(239,68,68,.25)}

/* Inline AI setup guide under OpenAI-compatible channel group headers. */
.dsh-ig-ai-trigger{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:4px 10px}
.dsh-ig-ai-trigger-copied{color:#047857;border-color:rgba(16,185,129,.45);background:rgba(16,185,129,.1)}
.dsh-ig-ai-guide{display:grid;gap:8px;margin:8px 0 10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2,#d7dbe0);border-radius:10px;background:var(--dsw-alias-bg-layer-2,#f8fafc);font-size:12.5px;line-height:1.5}
.dsh-ig-ai-guide-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.dsh-ig-ai-guide-steps{margin:0;padding-left:18px;display:grid;gap:3px;color:var(--dsw-alias-label-secondary,#475569)}
.dsh-ig-ai-guide-steps code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;padding:1px 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2,#e2e8f0)}
.dsh-ig-ai-guide-preview{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.45;resize:none;background:var(--dsw-alias-bg-layer-3,#f1f5f9);color:var(--dsw-alias-label-secondary,#64748b)}
.dsh-ig-ai-guide-preview:disabled{opacity:.72;cursor:not-allowed;background:var(--dsw-alias-bg-layer-3,#f1f5f9);border-style:dashed}
`
