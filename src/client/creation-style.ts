export const CREATION_STYLE = `
.dsh-ig-gallery-page-body:has(.ig-home-page){padding:0!important}
.ig-home-page.dsh-ig-inspiration{color:var(--igx-fg);container:ig-home / inline-size;position:relative;margin:auto}
.ig-home-editor,.ig-home-editor *,.ig-home-library *{box-sizing:border-box}
.ig-home-editor{background:var(--igx-bg);border:1px solid color-mix(in srgb,var(--igx-fg) 13%,var(--igx-bg));padding:16px;border-radius:18px;box-shadow:0 2px 4px #19285004,0 6px 24px #233c7708,0 18px 45px #354e9905;margin:0 auto 28px;max-width:1050px;transition:box-shadow .2s,border-color .2s}
.ig-home-editor:focus-within{border-color:#95aeec;box-shadow:0 2px 4px #3254ac08,0 5px 28px #2f56b512}
.ig-home-editor button,.ig-home-library button,.ig-home-remix,.ig-home-x{display:inline-flex;align-items:center;justify-content:center;gap:6px;color:inherit;cursor:pointer;background:none;border:none;font:inherit;font-size:13px;padding:0;border-radius:8px;line-height:1.25;transition:.15s;white-space:nowrap}
.ig-home-editor button:hover,.ig-home-library button:hover,.ig-home-x:hover{background:var(--igx-stage);color:var(--igx-fg)}
.ig-home-row,.ig-home-files,.ig-home-foot,.ig-home-right,.ig-home-modes,.ig-home-pick,.ig-home-extra{display:flex;align-items:center}
.ig-home-row{gap:14px;align-items:flex-start;padding:1px 1px 0;min-height:76px}
.ig-home-files{gap:8px;flex-wrap:wrap}
.ig-home-editor .ig-home-drop,.ig-home-thumb{width:53px;height:53px;border-radius:10px;background:var(--igx-stage);position:relative}
.ig-home-editor .ig-home-drop{border:1px dashed color-mix(in srgb,var(--igx-fg) 26%,transparent);color:var(--igx-dim)}
.ig-home-editor .ig-home-drop:hover{border-color:var(--igx-fg)}
.ig-home-thumb img{width:100%;height:100%;object-fit:cover;border-radius:inherit}
.ig-home-thumb small{position:absolute;left:0;bottom:0;right:0;background:#1a283b99;border-radius:0 0 10px 10px;color:white;font-size:10px;line-height:17px;text-align:center}
.ig-home-thumb button{position:absolute;top:-5px;right:-5px;background:#323b4a;color:white;border-radius:50%;width:17px;height:17px;border:1px solid white}
.ig-home-editor textarea{flex:1;display:block;border:0;resize:none;outline:none;background:transparent;field-sizing:content;width:100%;min-width:0;min-height:55px;max-height:150px;font:inherit;font-size:15px;line-height:1.65;padding:3px 0 8px;color:inherit}
.ig-home-editor textarea::placeholder{color:var(--igx-dim)}
.ig-home-pick{align-items:flex-end;flex-direction:column;gap:4px}
.ig-home-pick button{font-size:12px;height:28px;padding:0 9px;color:var(--igx-dim);border:1px solid var(--igx-line)}
.ig-home-pick .ig-home-example{font-size:11px;border:0;color:var(--igx-dim)}
.ig-home-foot{gap:10px;justify-content:space-between;flex-wrap:wrap}
.ig-home-modes,.ig-home-right{gap:4px;white-space:nowrap}
.ig-home-modes button{height:33px;padding:0 11px;color:var(--igx-dim)}
.ig-home-modes [aria-pressed=true]{color:var(--igx-fg);background:var(--igx-hover);font-weight:550}
.ig-home-right{margin-left:auto;gap:7px;min-width:0}
.ig-home-right span{display:inline-flex;gap:5px;align-items:center;color:var(--igx-dim);font-size:12px;max-width:160px;overflow:hidden;margin-right:6px}
.ig-home-editor .ig-home-primary,.ig-home-remix,button.ig-home-remix:enabled{padding:0 16px;height:36px;font-size:13px;color:var(--igx-invert);background:var(--igx-ink);font-weight:540;border-radius:10px}
.ig-home-remix{width:100%;margin:5px 0 18px}
.ig-home-editor select,.ig-home-extra input,.ig-home-library input{border:1px solid var(--igx-line);font:inherit;font-size:12px;border-radius:8px;background:var(--igx-bg);color:inherit;height:31px;padding:0 8px}
.ig-home-extra{gap:10px;margin:2px 0 13px}
.ig-home-extra input{flex:1;min-width:0}
.ig-home-error{color:var(--igx-danger);font-size:12px;margin-bottom:10px}
.ig-home-page .dsh-ig-inspiration-head{align-items:center;justify-content:space-between;gap:10px;margin-bottom:13px}
.ig-home-page .dsh-ig-inspiration-head h1{margin:0;font-size:19px;font-weight:650}
.ig-home-page .dsh-ig-inspiration-head-actions{gap:6px}
.ig-home-page .dsh-ig-inspiration-head-actions button{height:28px;padding:0 8px;color:var(--igx-dim);background:transparent;border:0;box-shadow:none;font-size:12px}
.ig-home-page .dsh-ig-inspiration-sources{gap:5px;margin-bottom:14px}
.ig-home-page .dsh-ig-inspiration-source-chip{font-size:13px;padding:0 12px;border:0;border-radius:8px;box-shadow:none;background:transparent;color:var(--igx-dim);font-weight:480;height:33px}
.ig-home-page .dsh-ig-inspiration-source-chip.is-active{background:var(--igx-fg);color:var(--igx-bg);font-weight:550;box-shadow:none}
.ig-home-page .dsh-ig-inspiration-source-chip:hover:not(.is-active){background:var(--igx-stage)}
.ig-home-page .dsh-ig-inspiration-toolbar{background:none;border:0;padding:0;gap:8px;grid-template-columns:minmax(135px,1fr) auto repeat(3,minmax(90px,130px));margin-bottom:8px}
.ig-home-page .dsh-ig-inspiration-toolbar :is(input,select,button){height:34px;border-radius:8px;border:1px solid var(--igx-line);color:var(--igx-dim);font-size:12px}
.ig-home-page .dsh-ig-inspiration-catnav{gap:5px;flex-wrap:nowrap;overflow:auto;scrollbar-width:thin;border:0;border-radius:0;padding:5px 0 10px;margin:0 0 8px;background:var(--igx-bg);scrollbar-color:var(--igx-line) transparent}
.ig-home-page .dsh-ig-inspiration-catnav-chip{white-space:nowrap;flex-shrink:0;border:0;border-radius:6px;background:none;font-weight:450;font-size:12px;padding:0 8px;color:var(--igx-dim)}
.ig-home-page .dsh-ig-inspiration-catnav-chip.is-active{background:var(--igx-hover);color:var(--igx-fg);box-shadow:none}
.ig-home-page .dsh-ig-inspiration-layout{display:block}
.ig-home-page .dsh-ig-inspiration-summary,.ig-home-page .dsh-ig-inspiration-group-head{display:none}
.ig-home-page.ig-idea-filtering .dsh-ig-inspiration-group-head{display:flex;align-items:center;gap:8px;font:600 19px/1.5 var(--igx-ui);color:var(--igx-fg);background:var(--igx-bg)}
.ig-home-page .dsh-ig-inspiration-grid{grid-template-columns:repeat(auto-fill,minmax(183px,1fr));gap:17px 13px}
.ig-home-page .dsh-ig-inspiration-card{border:none;background:none;border-radius:11px;box-shadow:none}
.ig-home-page .dsh-ig-inspiration-visual{border-radius:11px;aspect-ratio:4/5}
.ig-home-page .dsh-ig-inspiration-card-copy{padding:9px 2px 3px}
.ig-home-page .dsh-ig-inspiration-card-copy strong{font-size:13px;font-weight:520}
.ig-home-page .dsh-ig-inspiration-card-copy span{font-size:11px;color:var(--igx-dim)}
.ig-home-page .dsh-ig-inspiration-featured{display:none}
.ig-home-page .dsh-ig-inspiration-card-star{background:var(--igx-panel);color:var(--igx-fg);opacity:0}
.ig-home-page .dsh-ig-inspiration-card-star.is-favorited{background:var(--igx-ink);color:var(--igx-invert);opacity:1}
.ig-home-page .dsh-ig-inspiration-card:is(:hover,:focus-within) .dsh-ig-inspiration-card-star{opacity:1}
.ig-home-page .ig-home-overlay{position:fixed;inset:0;z-index:140;display:grid;place-items:center;background:#121e334a;backdrop-filter:blur(3px);padding:15px}
.ig-home-library,.ig-home-page .dsh-ig-inspiration-inspector{max-height:87vh;width:min(92vw,900px);max-width:100%;padding:20px;border-radius:17px;background:var(--igx-bg);overflow:auto;box-shadow:0 12px 42px #1018281c}
.ig-home-library header{display:flex;align-items:center;gap:12px;font-size:15px;margin-bottom:19px;flex-wrap:wrap}
.ig-home-library header span{color:var(--igx-dim);font-size:12px;margin-right:auto}
.ig-home-library header button,.ig-home-x{width:31px;height:31px}
.ig-home-library>div:not(.ig-home-error){display:grid;gap:10px;grid-template-columns:repeat(auto-fill,minmax(125px,1fr))}
.ig-home-library>div button{aspect-ratio:1;overflow:hidden;display:block}
.ig-home-library>div button:hover{outline:2px solid var(--igx-ink)}
.ig-home-library img{width:100%;height:100%;display:block;object-fit:cover}
.ig-home-page .dsh-ig-inspiration-inspector{position:relative;top:auto;display:grid;grid-template-columns:1.05fr 1fr;gap:23px;box-sizing:border-box}
.ig-home-page .dsh-ig-inspiration-inspector-image{min-height:290px;max-height:none;aspect-ratio:auto;border-radius:11px;overflow:hidden;background:var(--igx-stage)}
.ig-home-page .dsh-ig-inspiration-inspector-image img{position:absolute;inset:0;object-fit:contain}
.ig-home-page .dsh-ig-inspiration-inspector-body{padding:22px 3px 3px;min-width:0}
.ig-home-page .dsh-ig-inspiration-inspector-head h2{font-size:17px}
.ig-home-page .dsh-ig-inspiration-inspector .ig-home-x{position:absolute;right:9px;top:5px;z-index:5}
.ig-home-page .dsh-ig-inspiration-prompt{font-size:12px;max-height:20vh;color:var(--igx-dim)}
.ig-home-page .dsh-ig-inspiration-lightbox{z-index:250}
.ig-home-page .dsh-ig-inspiration-actions button{margin:0;box-shadow:none}
.ig-home-page button:focus-visible{outline:2px solid var(--igx-blue);outline-offset:1px}
.ig-home-conflict{padding:10px;border:1px solid var(--igx-line);border-radius:10px;font-size:13px;margin:12px}
.ig-home-conflict button{margin:8px 8px 0 0;color:var(--igx-fg);cursor:pointer}
@container ig-home (min-width:870px){
 .ig-home-page .dsh-ig-inspiration-head{margin-bottom:0}
.ig-home-page .dsh-ig-inspiration-sources{margin:-31px 182px 15px 86px}
}
@container ig-home (max-width:795px){
 .ig-home-page .dsh-ig-inspiration-toolbar{grid-template-columns:minmax(0,1fr) auto repeat(3,85px)}
.ig-home-editor{padding:12px}
.ig-home-foot{gap:8px}
.ig-home-modes button{font-size:12px;padding:0 7px}
.ig-home-page .dsh-ig-inspiration-grid{grid-template-columns:repeat(auto-fill,minmax(142px,1fr))}
.ig-home-files{max-width:46%}
}
@container ig-home (max-width:640px){
 .ig-home-page .dsh-ig-inspiration-sources{flex-wrap:nowrap;overflow:auto;scrollbar-width:none}
.ig-home-page .dsh-ig-inspiration-source-chip{flex-shrink:0;font-size:12px;padding:0 9px}
.ig-home-page .dsh-ig-inspiration-toolbar{grid-template-columns:repeat(3,minmax(0,1fr))}
.ig-home-page .dsh-ig-inspiration-search{grid-column:1/3}
.ig-home-page .dsh-ig-inspiration-fav-filter{grid-column:3/4}
.ig-home-row{gap:9px;flex-wrap:wrap;min-height:58px}
.ig-home-editor textarea{min-width:113px;font-size:13px}
.ig-home-pick{flex-direction:row;flex-basis:100%;justify-content:space-between;margin-bottom:8px}
.ig-home-modes{justify-content:space-between;flex:1 0 100%;gap:2px}
.ig-home-modes button{flex:1;gap:4px;padding:0 4px}
.ig-home-editor .ig-home-drop,.ig-home-thumb{height:41px;width:41px}
.ig-home-right{padding-top:8px;flex:1 0 100%;border-top:1px solid var(--igx-line)}
.ig-home-editor .ig-home-primary{margin-left:auto;height:33px;padding:0 10px}
.ig-home-editor{margin-bottom:18px}
.ig-home-page .dsh-ig-inspiration-grid{gap:10px;grid-template-columns:repeat(auto-fill,minmax(128px,1fr))}
.ig-home-files{max-width:100%}
.ig-home-page .dsh-ig-inspiration-head h1{font-size:16px}
}
@container ig-home (max-width:395px){
 .ig-home-modes button:not([aria-pressed=true]) svg,.ig-home-page .dsh-ig-inspiration-head-actions svg{display:none}
.ig-home-page .dsh-ig-inspiration-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.ig-home-editor{padding:9px}
.ig-home-modes button{font-size:11px;padding:0 2px}
.ig-home-right{gap:3px}
.ig-home-right span{max-width:92px}
.ig-home-pick button{font-size:11px;padding:0 5px}
}
@media(max-width:720px){
 .ig-home-page .dsh-ig-inspiration-inspector{grid-template-columns:1fr;gap:6px;padding:14px}
.ig-home-page .dsh-ig-inspiration-inspector-image{min-height:28vh;max-height:32vh}
.ig-home-page .dsh-ig-inspiration-inspector-body{padding-top:6px}
.ig-home-library header input{max-width:100%;order:4;width:100%}
}
.dsh-ig-page-in-sidebar .ig-home-page,.dsh-ig-gallery-page-body:has(.ig-home-page):is(.is-narrow) .ig-home-page{padding:13px}
@media(max-width:820px){.ig-home-page.dsh-ig-inspiration{padding:12px}}
.ig-home-page.dsh-ig-inspiration{max-width:none;width:100%;min-height:100%;padding:0;box-sizing:border-box;background:var(--igx-bg)}
.ig-home-page :is(.ig-idea-paths,.ig-idea-title,.ig-idea-filter,.ig-idea-quick,.ig-idea-back){display:flex;align-items:center}
.ig-home-page :is(.ig-idea-print,.ig-idea-paths button,.ig-idea-filter,.ig-idea-quick,.ig-idea-back){appearance:none;background:none;border:none;font:inherit;font-size:13px;cursor:pointer;color:inherit;padding:0;display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:background .2s,color .2s,transform .25s}
.ig-home-page :is(.ig-idea-paths,.ig-home-modes) button{position:relative;isolation:isolate;transition:color .16s,border-color .16s}
.ig-home-page :is(.ig-idea-paths,.ig-home-modes) button[aria-pressed=true]{background:transparent;box-shadow:none}
.ig-idea-hero{position:relative;padding:clamp(44px,4cqw,84px) 0 clamp(32px,3.2cqw,60px);background:linear-gradient(var(--igx-paper) 12%,var(--igx-bg));isolation:isolate;overflow:clip}
.ig-idea-main{width:min(824px,93cqw);margin:auto;position:relative;display:flex;flex-direction:column}
.ig-idea-title{justify-content:center;gap:13px;margin:0 0 29px}
.ig-idea-title svg{width:1.04em;height:1.04em;flex-shrink:0;transform:rotate(9deg)}
.ig-idea-title,.ig-idea-title h2{font-size:clamp(29px,2.65cqw,46px);line-height:1.25;letter-spacing:-.04em;font-weight:650}
.ig-idea-title h2{margin:0;color:var(--igx-fg);font-weight:700;letter-spacing:.012em}
.ig-idea-paths{order:3;justify-content:center;margin:21px 0 0;gap:9px;flex-wrap:wrap}
.ig-home-page .ig-idea-paths button{height:38px;padding:0 15px;border:1px solid var(--igx-line);border-radius:24px;color:var(--igx-dim);background:var(--igx-bg);font-size:13px}
.ig-home-page .ig-idea-paths button:hover,.ig-home-page .ig-idea-paths button[aria-pressed=true]{color:var(--igx-fg);background:var(--igx-hover);border-color:var(--igx-dim)}
.ig-idea-wing{--w:clamp(125px,10cqw,210px);position:absolute;top:49%;width:calc(var(--w)*1.66);transform:translateY(-50%);height:calc(1.36*var(--w));display:none}
.ig-idea-left{right:calc(50% + 460px)}
.ig-idea-right{left:calc(50% + 460px)}
.ig-home-page .ig-idea-print{position:relative;display:block;overflow:hidden;background:var(--igx-stage);box-sizing:border-box}
.ig-home-page .ig-idea-wing .ig-idea-print{border:5px solid white;position:absolute;width:var(--w);aspect-ratio:3/4;border-radius:13px;box-shadow:0 2px 4px #31250e16,0 16px 38px #31250e20;transition:.35s cubic-bezier(.2,.7,.15,1)}
.ig-idea-print img{display:block;width:100%;height:100%;object-fit:cover}
.ig-idea-wing .ig-idea-print:first-child{left:-16%;top:5%;transform:rotate(-16deg)}
.ig-idea-wing .ig-idea-print:nth-child(2){right:-12%;top:0;transform:rotate(16deg)}
.ig-idea-wing .ig-idea-print:nth-child(3){left:18%;top:8%;transform:rotate(-4deg)}
.ig-idea-right .ig-idea-print:nth-child(3){left:23%;transform:rotate(6deg)}
.ig-idea-wing:has(:hover) .ig-idea-print:first-child{transform:translate(-15%,-4%) rotate(-19deg)}
.ig-idea-wing:has(:hover) .ig-idea-print:nth-child(2){transform:translate(15%,-4%) rotate(19deg)}
.ig-idea-wing .ig-idea-print:is(:hover,:focus-visible){z-index:2;translate:0 -12px}
@container ig-home (min-width:1560px){.ig-idea-wing{display:block}}
@container ig-home (min-width:1180px) and (max-width:1559px){.ig-idea-wing{display:block;--w:10cqw}
.ig-idea-left{right:calc(50% + 30cqw)}
.ig-idea-right{left:calc(50% + 30cqw)}
.ig-home-page .ig-idea-main{width:55cqw}}
.ig-idea-main .ig-home-editor{border-radius:23px;margin:0;box-shadow:0 10px 38px #3425070a,0 2px 6px #34250706;padding:19px 20px 16px;border-color:var(--igx-line)}
.ig-idea-main .ig-home-editor:focus-within{border-color:var(--igx-dim)}
.ig-idea-main .ig-home-row{min-height:87px}
.ig-idea-main .ig-home-editor textarea{font-size:16px;line-height:1.65;padding-top:2px}
.ig-idea-main .ig-home-editor .ig-home-drop{border-radius:13px;width:54px;height:54px;border:1px dashed color-mix(in srgb,var(--igx-dim) 55%,transparent);color:var(--igx-dim)}
.ig-idea-main .ig-home-pick button{border:none;font-size:12px}
.ig-idea-main .ig-home-pick button:first-child{background:var(--igx-stage);color:var(--igx-fg);height:32px}
.ig-idea-main .ig-home-pick .ig-home-example{color:var(--igx-dim)}
.ig-idea-main .ig-home-modes button{padding:0 10px}
.ig-idea-main .ig-home-right span{max-width:92px}
.ig-idea-main .ig-home-right .ig-home-primary,.ig-home-page .ig-home-remix{background:var(--igx-fg);color:var(--igx-bg);border-radius:12px;min-height:39px}
.ig-idea-main .ig-home-right .ig-home-primary:hover,.ig-home-page .ig-home-remix:hover{background:color-mix(in srgb,var(--igx-ink) 84%,var(--igx-bg));color:var(--igx-invert)}
.ig-idea-main .ig-home-right .ig-idea-preview{padding:0 7px;color:var(--igx-dim);font-size:12px}
.ig-idea-feed{margin:0 auto;max-width:1880px;padding:0 clamp(18px,3.6cqw,72px) 84px;min-width:0;container:feed / inline-size}
.ig-idea-feed .dsh-ig-inspiration-head{height:40px;justify-content:flex-start;margin:0 0 16px}
.ig-idea-feed .dsh-ig-inspiration-head h1{font-size:23px;display:flex;gap:7px;align-items:baseline;white-space:nowrap}
.ig-idea-feed h1 small{font:500 12px var(--igx-ui);font-variant-numeric:tabular-nums;color:var(--igx-dim)}
.ig-home-page .ig-idea-feed .ig-idea-filter{margin-left:auto;font-size:13px;color:var(--igx-dim);height:34px;flex-shrink:0}
.ig-idea-feed .dsh-ig-inspiration-head-actions{display:none}
.ig-idea-filtering .ig-idea-feed .dsh-ig-inspiration-head-actions{display:flex}
.ig-idea-feed .dsh-ig-inspiration-sources{display:flex;align-items:center;margin:0 0 16px;gap:8px}
@container feed (min-width:870px){.ig-idea-feed .dsh-ig-inspiration-sources{margin:-53px 140px 22px 160px}
.ig-idea-filtering .ig-idea-feed .dsh-ig-inspiration-sources{margin-right:275px}}
.ig-idea-feed .dsh-ig-inspiration-source-chip.is-active{background:var(--igx-hover);color:var(--igx-fg)}
.ig-idea-feed .dsh-ig-inspiration-source-chip{color:var(--igx-dim);border-radius:22px;height:34px;flex-shrink:0}
.ig-home-page:not(.ig-idea-filtering) :is(.dsh-ig-inspiration-toolbar,.dsh-ig-inspiration-catnav){display:none}
.ig-idea-feed .dsh-ig-inspiration-grid{gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,242px),1fr));align-items:start}
.ig-idea-feed .dsh-ig-inspiration-card{position:relative;overflow:hidden;border-radius:15px;display:block;transform:none}
.ig-idea-feed .dsh-ig-inspiration-visual{border-radius:15px;aspect-ratio:4/5;overflow:hidden}
.ig-idea-feed .dsh-ig-inspiration-visual img{transition:transform .38s;object-fit:cover}
.ig-idea-feed .dsh-ig-inspiration-card:hover img{transform:scale(1.035)}
.ig-idea-feed .dsh-ig-inspiration-card-copy{position:absolute;left:0;bottom:0;width:100%;padding:46px 13px 15px;background:linear-gradient(transparent,#111a);color:#fff;opacity:0;transition:.2s;pointer-events:none;text-align:left}
.ig-idea-feed .dsh-ig-inspiration-card-copy strong{font-size:13px;font-weight:500;color:white;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;max-width:calc(100% - 84px);display:block}
.ig-idea-feed .dsh-ig-inspiration-card-copy span{display:none}
.ig-idea-feed .ig-idea-quick{position:absolute;bottom:10px;right:10px;height:32px;background:var(--igx-panel);color:var(--igx-fg);z-index:3;border-radius:18px;padding:0 11px;opacity:0;font-size:12px}
.ig-idea-feed .dsh-ig-inspiration-card:is(:hover,:focus-within) :is(.ig-idea-quick,.dsh-ig-inspiration-card-copy){opacity:1}
.ig-idea-feed .ig-idea-quick:hover{background:var(--igx-ink);color:var(--igx-invert)}
.ig-idea-proof{color:var(--igx-fg);background:var(--igx-bg);border-radius:20px;position:relative;display:grid;grid-template-columns:1.2fr 1fr;gap:25px;width:min(840px,94vw);padding:26px;align-items:center;max-height:90vh;overflow:auto}
.ig-idea-proof>img{width:100%;max-height:64vh;object-fit:contain;border-radius:11px}
.ig-idea-proof .ig-home-x{position:absolute;top:12px;right:12px}
.ig-idea-proof h3{font-size:20px;margin-bottom:19px}
.ig-idea-proof p{line-height:1.8;font-size:15px}
.ig-idea-proof small{display:block;color:var(--igx-dim);line-height:1.7;margin:20px 0}
.ig-idea-proof .ig-idea-back{color:var(--igx-dim);width:100%}
@container feed (max-width:960px){.ig-idea-feed .dsh-ig-inspiration-grid{grid-template-columns:repeat(auto-fill,minmax(182px,1fr))}}
@container feed (max-width:635px){.ig-idea-feed .dsh-ig-inspiration-grid{grid-template-columns:repeat(2,1fr);gap:10px}
.ig-idea-feed .dsh-ig-inspiration-sources{overflow:auto;scrollbar-width:none;flex-wrap:nowrap}
.ig-idea-feed .dsh-ig-inspiration-head-actions{display:none}
.ig-idea-feed .dsh-ig-inspiration-head h1{font-size:18px}}
@container ig-home (max-width:840px){.ig-idea-main .ig-home-right{flex-wrap:wrap}
.ig-idea-main .ig-home-modes{flex-wrap:wrap}
.ig-idea-main .ig-idea-paths{gap:6px}
.ig-idea-main .ig-idea-paths button{padding:0 9px;font-size:12px;height:32px}
.ig-idea-proof{grid-template-columns:1fr}
.ig-idea-proof>img{height:34vh}}
@container ig-home (max-width:620px){.ig-idea-main .ig-home-editor{padding:13px}
.ig-idea-main .ig-home-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px}
.ig-idea-main .ig-home-files{max-width:100%}
.ig-idea-main .ig-home-editor textarea{grid-column:1/-1;grid-row:2;font-size:14px;min-height:64px}
.ig-idea-main .ig-home-pick{flex-direction:column;align-items:flex-end}
.ig-idea-main .ig-home-modes button{padding:0 6px;height:29px;font-size:12px}
.ig-idea-main .ig-home-modes button svg{display:none}
.ig-idea-main .ig-home-right{justify-content:flex-end;max-width:100%}
.ig-idea-main .ig-home-right span{display:none}
.ig-home-page .ig-idea-paths{margin-top:14px}
.ig-idea-title{margin-bottom:20px}
.ig-idea-feed .dsh-ig-inspiration-toolbar{display:flex;flex-wrap:wrap}
.ig-idea-feed .dsh-ig-inspiration-search{width:100%}
.ig-idea-feed .dsh-ig-inspiration-toolbar select{min-width:0;flex:1}}
@media(prefers-reduced-motion:reduce){.ig-idea-layout *{transition:none!important}}
.ig-idea-hero:has(.ig-home-overlay){z-index:20}
.ig-idea-feed:has(.ig-home-overlay){position:relative;z-index:21}
.ig-idea-layout:has(.ig-home-overlay) .ig-idea-proof{box-sizing:border-box}
.ig-idea-layout .ig-home-overlay{position:fixed}
@container ig-home (min-width:1560px){.ig-idea-left{right:calc(50% + 474px + 3cqw)}
.ig-idea-right{left:calc(50% + 474px + 3cqw)}
.ig-idea-wing{--w:clamp(130px,calc(16cqw - 110px),210px)}}
@container ig-home (min-width:1180px) and (max-width:1559px){.ig-idea-wing{--w:8cqw}
.ig-idea-left{right:calc(50% + 31cqw)}
.ig-idea-right{left:calc(50% + 31cqw)}}
@container ig-home (min-width:1000px) and (max-width:1179px){.ig-idea-wing{display:block;--w:68px}
.ig-idea-left{right:calc(50% + 33cqw)}
.ig-idea-right{left:calc(50% + 33cqw)}
.ig-home-page .ig-idea-main{width:60cqw}
.ig-idea-wing .ig-idea-print{border-width:3px}}
.ig-home-page .ig-idea-main .ig-home-row:has(.ig-home-thumb:nth-child(3)){flex-wrap:wrap}
.ig-home-page .ig-idea-main .ig-home-row:has(.ig-home-thumb:nth-child(3)) textarea{flex-basis:100%;order:3}
.ig-home-page .ig-idea-feed .dsh-ig-inspiration-card .ig-idea-quick{pointer-events:none}
.ig-home-page .ig-idea-feed .dsh-ig-inspiration-card:is(:hover,:focus-within) .ig-idea-quick{pointer-events:auto}
@container ig-home (max-width:540px){.ig-idea-proof{display:flex;flex-direction:column}
.ig-home-page .ig-idea-title{margin-top:12px}
.ig-idea-proof>img{height:30vh}
.ig-idea-feed .dsh-ig-inspiration-inspector{display:block}
.ig-idea-feed .dsh-ig-inspiration-inspector-body{padding:8px}
.ig-idea-main .ig-home-files{min-width:0}
.ig-idea-main .ig-home-pick{max-width:130px}
.ig-idea-main .ig-home-right .ig-home-primary{padding:0 12px}}
.ig-idea-guide{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--igx-dim);margin:0 0 13px}
.ig-idea-main .ig-idea-guide button{padding:6px 9px;border-radius:8px;background:var(--igx-stage);color:var(--igx-fg);font-size:12px}
.ig-idea-guide span:first-child{color:var(--igx-dim)}
.ig-idea-proof .ig-idea-back{min-height:32px}
@container ig-home (min-width:800px) and (max-width:999px){.ig-home-page .ig-idea-main{width:82cqw}
.ig-home-page .ig-idea-hero{padding-top:77px}
.ig-home-page .ig-idea-title{margin-bottom:27px}
.ig-home-page .ig-idea-title svg{width:30px;height:30px}}
@container ig-home (max-width:720px){.ig-idea-main .ig-idea-guide{margin:9px 0 12px}}
.ig-home-page .ig-home-glide{position:absolute;inset:0;z-index:-1;pointer-events:none;background:var(--igx-hover)}
.ig-home-page .ig-home-modes button{border-radius:8px}
.ig-home-page .ig-home-right .ig-home-primary,.ig-home-page .ig-idea-wing .ig-idea-print{transition:color .2s,background-color .2s,box-shadow .2s,translate .3s}
.ig-home-page .ig-idea-wing:has(:hover) .ig-idea-print{transition:transform .32s,translate .28s,box-shadow .2s}
.ig-home-page .ig-idea-feed .dsh-ig-inspiration-card{transition:box-shadow .2s}
.ig-home-page .ig-idea-feed .dsh-ig-inspiration-card:hover{transform:none;box-shadow:0 8px 22px #25160b1f}
.ig-home-page .ig-home-pop{display:grid;place-items:center;max-width:100%;min-width:0;width:100%;pointer-events:none}
.ig-home-page .ig-home-pop>*{pointer-events:auto}
.ig-home-page .ig-home-overlay[style*="pointer-events: none"] .ig-home-pop>*{pointer-events:none}
.ig-home-page .ig-home-filters,.ig-home-page .ig-home-extra{overflow:hidden}
.ig-home-page .ig-home-filters .dsh-ig-inspiration-catnav{display:flex}
.ig-home-page .ig-home-filters .dsh-ig-inspiration-toolbar{display:grid}
.ig-home-page .ig-idea-main .ig-home-extra{padding:1px}
.ig-home-reference-flight{position:fixed;z-index:2147482000;object-fit:cover;border:2px solid white;box-shadow:0 10px 36px #18140e3d;border-radius:14px;pointer-events:none;transform-origin:center}
@container ig-home (max-width:590px){.ig-home-page .ig-home-filters .dsh-ig-inspiration-toolbar{display:flex}}
@media(prefers-reduced-motion:reduce){.ig-home-page *{transition:none!important;animation:none!important}}
`
