/** The backtester's control styles. Shared with the Trade Log chart, which runs on the same engine. */
export const BT_CSS = `
      .bt-ws{position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;z-index:100;display:flex;flex-direction:column;background:#050506}
      .bt-top,.bt-bottom{display:flex;align-items:center;gap:0.25rem;padding:0 0.625rem;background:rgba(10,10,12,.98);flex-shrink:0}
      .bt-top{height:3rem;border-bottom:1px solid rgba(255,255,255,.08)}
      .bt-bottom{height:3.5rem;border-top:1px solid rgba(255,255,255,.08);gap:0.5rem;padding:0 0.875rem}
      .bt-sep{width:1px;height:1.375rem;background:rgba(255,255,255,.1);margin:0 0.375rem;flex-shrink:0}
      .bt-hsep{height:1px;width:1.625rem;background:rgba(255,255,255,.1);margin:0.375rem 0}
      .bt-zoom{position:absolute;top:0.5rem;right:5.25rem;z-index:6;width:1.875rem;height:1.875rem;display:flex;align-items:center;justify-content:center;border-radius:0.5rem;background:rgba(14,14,17,.8);border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.7);opacity:0;transition:opacity .15s,background .15s}
      .bt-grid > div:hover .bt-zoom,.bt-zoom:focus-visible{opacity:1}
      .bt-zoom:hover{background:rgba(40,40,46,.95);color:#fff}
      .bt-tbtn{display:inline-flex;align-items:center;gap:0.4375rem;height:2.125rem;min-width:2.125rem;padding:0 0.5625rem;justify-content:center;border-radius:0.5625rem;font-size:0.8125rem;opacity:.82;transition:background .15s,opacity .15s}
      .bt-tbtn:hover:not(:disabled){background:rgba(255,255,255,.1);opacity:1}
      .bt-tbtn:disabled{opacity:.3;cursor:not-allowed}
      .bt-tbtn[aria-expanded=true]{background:rgba(255,255,255,.12);opacity:1}
      .bt-badge{display:inline-flex;align-items:center;justify-content:center;min-width:1.125rem;height:1.125rem;padding:0 0.3125rem;border-radius:6.1875rem;background:rgba(255,255,255,.18);font-size:0.6875rem;font-weight:600}
      html .bt-plain,html .bt-plain.metric-num{color:var(--foreground) !important;text-shadow:none !important}
      .bt-clock{font-size:0.75rem;opacity:.6;margin-right:0.5rem;white-space:nowrap}
      .bt-left{width:3rem;flex-shrink:0;display:flex;flex-direction:column;align-items:center;padding:0.5rem 0;gap:2px;background:rgba(10,10,12,.98);border-right:1px solid rgba(255,255,255,.08)}
      .bt-tool{display:inline-flex;align-items:center;justify-content:center;width:2.25rem;height:2.25rem;border-radius:0.5625rem;opacity:.7;transition:background .15s,opacity .15s}
      .bt-tool:hover:not(:disabled){background:rgba(255,255,255,.1);opacity:1}
      .bt-tool[aria-pressed=true]{background:rgba(255,255,255,.18);opacity:1}
      .bt-tool:disabled{opacity:.28;cursor:not-allowed}
      .bt-tgroup{position:relative;display:flex;align-items:center}
      .bt-tgroup .bt-tool[data-active='1']{background:rgba(255,255,255,.12);opacity:1}
      .bt-tchev{position:absolute;z-index:2;right:-0.3125rem;top:0.1875rem;bottom:0.1875rem;width:0.75rem;display:flex;align-items:center;justify-content:center;border-radius:0.375rem;opacity:0;color:inherit;transition:opacity .15s,background .15s}
      .bt-tgroup:hover .bt-tchev,.bt-tchev[aria-expanded=true]{opacity:.85}
      .bt-tchev:hover{background:rgba(255,255,255,.14)}
      @media (hover:none){.bt-tchev{opacity:.7}}
      .bt-fly{position:fixed;left:3.375rem;width:17rem;max-height:min(35rem,calc(100vh - 1.5rem));overflow-y:auto;z-index:140;padding:0.375rem;border-radius:0.875rem;background:#111114;border:1px solid rgba(255,255,255,.12);box-shadow:0 1.375rem 3.75rem rgba(0,0,0,.6)}
      .bt-fly-h{padding:0.625rem 0.625rem 0.3125rem;font-size:0.65625rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;opacity:.5}
      .bt-fly-i{display:flex;align-items:center;gap:0.75rem;width:100%;padding:0.4375rem 0.625rem;border-radius:0.5625rem;font-size:0.84375rem;text-align:left;transition:background .12s}
      .bt-fly-i:hover{background:rgba(255,255,255,.09)}
      .bt-fly-i[data-on='1']{background:rgba(255,255,255,.14)}
      .bt-fly-k{font-size:0.71875rem;opacity:.45;white-space:nowrap}
      .bt-style-wrap{position:absolute;top:0.625rem;left:0;right:0;display:flex;justify-content:center;z-index:25;pointer-events:none}
      .bt-style{pointer-events:auto;display:flex;align-items:center;gap:0.5rem;padding:0.375rem 0.625rem;border-radius:0.75rem;background:rgba(17,17,20,.96);border:1px solid rgba(255,255,255,.14);box-shadow:0 0.75rem 2.125rem rgba(0,0,0,.5);backdrop-filter:blur(0.5rem);max-width:calc(100% - 1.25rem);overflow-x:auto}
      .bt-style-n{font-size:0.75rem;font-weight:600;white-space:nowrap;opacity:.85}
      .bt-style-sep{width:1px;height:1.25rem;background:rgba(255,255,255,.14);flex-shrink:0}
      .bt-swatches{display:flex;align-items:center;gap:0.3125rem}
      .bt-sw{width:1.125rem;height:1.125rem;border-radius:50%;border:2px solid transparent;box-shadow:inset 0 0 0 1px rgba(0,0,0,.4);flex-shrink:0;cursor:pointer}
      .bt-sw[aria-pressed=true]{border-color:#fff}
      .bt-sw-custom{background:conic-gradient(#f66,#fd4,#5e8,#4df,#85f,#f6c,#f66);position:relative;overflow:hidden}
      .bt-sw-custom input{position:absolute;inset:-0.375rem;opacity:0;cursor:pointer;width:2.125rem;height:2.125rem}
      .bt-cbtn{flex-direction:column;gap:2px;width:1.875rem;padding:0}
      .bt-cbtn i{display:block;width:1.125rem;height:3px;border-radius:2px}
      .bt-widths{display:flex;gap:0.1875rem}
      .bt-wd{width:1.75rem;height:1.625rem;border-radius:0.4375rem;display:flex;align-items:center;justify-content:center}
      .bt-wd span{display:block;width:1rem;background:currentColor;border-radius:2px}
      .bt-wd:hover,.bt-sbtn:hover{background:rgba(255,255,255,.1)}
      .bt-wd[aria-pressed=true],.bt-sbtn[aria-pressed=true]{background:rgba(255,255,255,.18)}
      .bt-leg-ctl{opacity:.9;transition:opacity .12s}.bt-leg-ctl button{transition:background .12s,transform .12s}.bt-leg-ctl button:hover{background:rgba(127,127,127,.28)!important;transform:scale(1.06)}.bt-leg-row:hover{background:rgba(127,127,127,.16)}.bt-leg-row:hover .bt-leg-ctl{opacity:1}
      .bt-sbtn{min-width:1.75rem;height:1.75rem;padding:0 0.375rem;border-radius:0.4375rem;display:inline-flex;align-items:center;justify-content:center;font-size:0.75rem;font-weight:600}
      .bt-grid{flex:1;min-width:0;display:grid;gap:1px;background:rgba(255,255,255,.1)}
      .bt-div{position:absolute;z-index:30;touch-action:none}
      .bt-div::after{content:"";position:absolute;background:rgba(255,255,255,0);transition:background .12s}
      .bt-div-c{width:0.6875rem;margin-left:-0.3125rem;cursor:col-resize}
      .bt-div-c::after{left:0.25rem;right:0.25rem;top:0;bottom:0}
      .bt-div-r{height:0.6875rem;margin-top:-0.3125rem;cursor:row-resize}
      .bt-div-r::after{top:0.25rem;bottom:0.25rem;left:0;right:0}
      .bt-div:hover::after,.bt-div[data-on]::after{background:rgba(41,98,255,.85)}
      .bt-rail{width:3.75rem;flex-shrink:0;display:flex;flex-direction:column;align-items:center;padding:0.5rem 0;gap:0.25rem;background:rgba(10,10,12,.98);border-left:1px solid rgba(255,255,255,.08)}
      .bt-rbtn{display:flex;flex-direction:column;align-items:center;gap:0.1875rem;width:3.125rem;padding:0.5rem 0;border-radius:0.625rem;font-size:0.625rem;opacity:.7;transition:background .15s,opacity .15s}
      .bt-rbtn:hover{background:rgba(255,255,255,.08);opacity:1}
      .bt-rbtn[aria-pressed=true]{background:rgba(255,255,255,.16);opacity:1}
      .bt-ws[data-focus] .bt-top,.bt-ws[data-focus] .bt-bottom,.bt-ws[data-focus] .bt-panel,.bt-ws[data-focus] .bt-rail,.bt-ws[data-focus] .bt-zoom{display:none !important}
      .bt-panel{width:21.25rem;max-width:60vw;flex-shrink:0;display:flex;flex-direction:column;background:rgba(10,10,12,.99);border-left:1px solid rgba(255,255,255,.08)}
      .bt-panel-h{display:flex;align-items:center;justify-content:space-between;padding:0.625rem 0.875rem;font-size:0.875rem;font-weight:600;border-bottom:1px solid rgba(255,255,255,.08)}
      .bt-sec{padding:0.875rem;border-bottom:1px solid rgba(255,255,255,.06)}
      .bt-sec-h{display:flex;align-items:baseline;justify-content:space-between;font-size:0.8125rem;font-weight:600}
      .bt-cap2{font-size:0.6875rem;letter-spacing:.14em;text-transform:uppercase;opacity:.6;margin-bottom:0.5rem}
      .bt-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:0.5rem}
      .bt-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0.5rem}
      .bt-orow,.bt-trade{display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-top:0.5rem;padding:0.4375rem 0.625rem;border:1px solid rgba(255,255,255,.1);border-radius:0.5625rem;font-size:0.75rem}
      .bt-orow button{opacity:.7}.bt-orow button:hover{opacity:1}
      .bt-trade{border:none;border-bottom:1px solid rgba(255,255,255,.05);border-radius:0;margin:0;padding:0.4375rem 0}
      .bt-menu{position:absolute;top:calc(100% + 0.375rem);left:0;z-index:130;min-width:11.25rem;padding:0.375rem;border:1px solid rgba(255,255,255,.12);border-radius:0.875rem;background:rgba(11,11,13,.98);backdrop-filter:blur(1.125rem);box-shadow:0 1.25rem 3.125rem rgba(0,0,0,.6)}
      .bt-mitem{display:flex;align-items:center;gap:0.5rem;width:100%;padding:0.5rem 0.625rem;border-radius:0.5625rem;text-align:left;font-size:0.8125rem;transition:background .12s}
      .bt-mitem:hover,.bt-mitem[aria-selected=true]{background:rgba(255,255,255,.09)}
      .bt-msearch{display:flex;align-items:center;gap:0.5rem;padding:0 0.625rem;height:2.25rem;margin-bottom:0.375rem;border:1px solid rgba(255,255,255,.14);border-radius:0.5625rem}
      .bt-msearch input,.bt-search input,.bt-mcustom input{flex:1;min-width:0;background:transparent;outline:none;font-size:0.8125rem;color:inherit}
      .bt-mcustom{display:flex;gap:0.375rem;align-items:center;margin-top:0.375rem;padding:0.375rem;border-top:1px solid rgba(255,255,255,.08)}
      .bt-mcustom input{height:1.875rem;padding:0 0.5rem;border:1px solid rgba(255,255,255,.14);border-radius:0.5rem;width:100%}
      .bt-mcustom .btn-ghost{height:1.875rem;padding:0 0.75rem}
      .bt-scrub{flex:1;min-width:3.75rem;display:flex;align-items:center}
      .bt-scrub input{width:100%;accent-color:#fff;cursor:pointer}
      /* backtest uses its own vivid trading colours instead of the (soft) site accents */
      .bt-ws,.bt-page{--theme-metric-accent:#30d158;--theme-neg-accent:#ff453a}
      /* the replay is always dark: without this a light theme paints its buttons (and its pop-ups on body) dark on dark */
      html body:has(.bt-ws){--theme-text-accent:#ececee;--theme-text-rgb:236,236,238;--foreground:#ececee;--color-foreground:#ececee}
      .bt-head{margin-bottom:1.875rem}
      .bt-head-eye{display:inline-flex;align-items:center;gap:0.5rem;font-size:0.65625rem;font-weight:500;letter-spacing:.2em;text-transform:uppercase;color:color-mix(in oklab,var(--foreground) 52%,transparent)}
      .bt-head-h{margin-top:0.625rem;font-size:2.5rem;font-weight:600;line-height:1;letter-spacing:-.04em}
      .bt-head-p{margin-top:0.75rem;max-width:28.75rem;font-size:0.875rem;line-height:1.6;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-card{padding:0 !important;border-radius:1.375rem;overflow:hidden}
      .bts-head{display:flex;align-items:center;gap:0.625rem;padding:1rem 1.5rem;border-bottom:1px solid color-mix(in oklab,var(--foreground) 9%,transparent);font-size:0.65625rem;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-count{padding:1px 0.5rem;border-radius:62.4375rem;background:color-mix(in oklab,var(--foreground) 9%,transparent);font-size:0.6875rem;letter-spacing:0;color:var(--foreground)}
      .bts-row{display:flex;align-items:center;gap:1rem;padding:0.875rem 1.5rem;transition:background .15s}
      .bts-row+.bts-row{border-top:1px solid color-mix(in oklab,var(--foreground) 6%,transparent)}
      .bts-row:hover{background:color-mix(in oklab,var(--foreground) 3%,transparent)}
      .bts-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.875rem;font-weight:600;letter-spacing:-.01em}
      .bts-meta{margin-top:0.1875rem;font-size:0.71875rem;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-meta i{margin:0 0.4375rem;font-style:normal;opacity:.5}
      .bts-pl{font-size:0.90625rem;font-weight:700;font-variant-numeric:tabular-nums}
      .bts-del{display:flex;width:2.125rem;height:2.125rem;align-items:center;justify-content:center;border-radius:6.1875rem;color:color-mix(in oklab,var(--foreground) 48%,transparent);transition:background .15s,color .15s}
      .bts-del:hover{background:color-mix(in oklab,var(--theme-neg-accent) 14%,transparent);color:var(--theme-neg-accent)}
      @media (max-width:720px){.bt-head{margin-bottom:1.5rem}.bt-head-h{font-size:2.125rem}.bts-head,.bts-row{padding-left:1.125rem;padding-right:1.125rem}}
      .bt-buy,.bt-sell{height:2.125rem;padding:0 1.25rem;border-radius:0.5625rem;font-size:0.8125rem;font-weight:700;transition:filter .15s}
      html .bt-buy,html .bt-sell{color:#050505 !important}
      .bt-buy{background:var(--theme-metric-accent)}.bt-sell{background:var(--theme-neg-accent)}
      .bt-buy:hover:not(:disabled),.bt-sell:hover:not(:disabled){filter:brightness(1.1)}
      .bt-buy:disabled,.bt-sell:disabled{opacity:.4;cursor:not-allowed}
      .bt-bal{display:flex;flex-direction:column;align-items:flex-end;line-height:1.2;font-size:0.84375rem;font-weight:600;min-width:5.625rem}
      .bt-hide-sm{display:inline}.bt-symname,.bt-tbtn span{white-space:nowrap}
      @media (max-width:760px){.bt-hide-sm,.bt-clock,.bt-bal,.bt-bottom .bt-sep{display:none}.bt-symname{max-width:5.25rem;overflow:hidden;text-overflow:ellipsis}.bt-bottom input.ctl{width:3.25rem !important}.bt-panel{position:absolute;right:3.75rem;top:3rem;bottom:3.5rem;z-index:50;width:min(21.25rem,calc(100vw - 7.5rem))}.bt-bottom{gap:0.3125rem;padding:0 0.5rem}.bt-buy,.bt-sell{padding:0 0.75rem}}
      .bt-modal-back{position:fixed;inset:0;z-index:140;background:rgba(0,0,0,.6);backdrop-filter:blur(0.375rem);display:flex;align-items:center;justify-content:center;padding:1rem}
      .bt-modal{width:40rem;max-width:100%;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;background:#0b0b0d;color:#f1f2f4;border:1px solid rgba(255,255,255,.12);border-radius:1.125rem}
      .bt-modal :is(.bt-srow,.bt-srow div,.bt-srow span:not([style*="color"]),.bt-tbtn){color:inherit !important}
      .bt-modal button[aria-pressed=false]:not(.bt-srow){color:#f1f2f4 !important}
      .bt-modal input::placeholder{color:rgba(241,242,244,.5) !important}
      .bt-modal-head{display:flex;align-items:flex-start;justify-content:space-between;padding:1.25rem 1.25rem 0.875rem}
      .bt-search{display:flex;align-items:center;gap:0.625rem;height:2.625rem;padding:0 0.75rem;border:1px solid rgba(255,255,255,.22);border-radius:0.75rem}
      .bt-modal-body{overflow-y:auto;padding:0.5rem 1.25rem 1.25rem}
      .bt-cap{margin:0.875rem 0 0.25rem;font-size:0.65625rem;letter-spacing:.14em;text-transform:uppercase;opacity:.55}
      .bt-row{display:flex;align-items:center;gap:0.625rem;padding:0.625rem 0;border-bottom:1px solid rgba(255,255,255,.06)}
      .bt-chips{display:flex;flex-wrap:wrap;gap:0.375rem;min-height:2.375rem;align-items:center}
      .bt-chip{display:inline-flex;align-items:center;gap:0.4375rem;height:2.125rem;padding:0 0.375rem 0 0.75rem;border:1px solid rgba(255,255,255,.14);border-radius:6.1875rem;background:rgba(255,255,255,.05);font-size:0.8125rem}
      .bt-chip em{font-style:normal;font-size:0.625rem;letter-spacing:.1em;text-transform:uppercase;padding:2px 0.4375rem;border-radius:6.1875rem;background:rgba(255,255,255,.16)}
      .bt-chip button{display:inline-flex;align-items:center;justify-content:center;width:1.375rem;height:1.375rem;border-radius:6.1875rem;opacity:.65}
      .bt-chip button:hover{background:rgba(255,255,255,.14);opacity:1}
      .bt-chip-add{padding:0 0.875rem 0 0.625rem;gap:0.3125rem;border-style:dashed}
      .bt-chip-add:hover{background:rgba(255,255,255,.1)}
      .bt-srow{display:flex;align-items:center;gap:0.875rem;width:100%;padding:0.625rem 1.25rem;text-align:left;font-size:0.875rem;transition:background .12s}
      .bt-srow:hover,.bt-srow[aria-pressed=true]{background:rgba(255,255,255,.07)}
      .bt-sico{display:inline-flex;align-items:center;justify-content:center;width:2.125rem;height:2.125rem;flex-shrink:0;border-radius:6.1875rem;background:rgba(255,255,255,.1);font-size:0.75rem;font-weight:700;text-transform:uppercase}
      .bt-scat{display:inline-block;padding:1px 0.4375rem;border-radius:0.3125rem;background:rgba(255,255,255,.09);font-size:0.625rem;letter-spacing:.06em;text-transform:uppercase;opacity:.85;white-space:nowrap}
      .bt-prompt-back{position:fixed;inset:0;z-index:150;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35)}
      .bt-prompt{width:15.5rem;padding:0.875rem 0.875rem 0.875rem;border:1px solid rgba(255,255,255,.1);border-radius:1rem;background:rgba(10,10,12,.98);box-shadow:0 1.5rem 3.75rem rgba(0,0,0,.6)}
      .bt-prompt-h{display:flex;justify-content:space-between;font-size:0.625rem;letter-spacing:.16em;text-transform:uppercase;opacity:.45;margin-bottom:0.5rem}
      .bt-prompt-l{margin-top:0.5rem;font-size:0.75rem;font-weight:500;letter-spacing:.01em}
      .bt-prompt input{width:100%;height:2.625rem;padding:0 0.75rem;font-size:1.25rem;font-weight:600;letter-spacing:.01em;border:1px solid rgba(255,255,255,.16);border-radius:0.625rem;background:rgba(255,255,255,.04);outline:none;color:inherit;caret-color:currentColor}.bt-prompt input:focus{border-color:rgba(255,255,255,.55)}.bt-unit{flex:1;height:1.625rem;border-radius:0.4375rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;font-size:0.8125rem;font-weight:600;cursor:pointer}.bt-unit:hover{background:rgba(255,255,255,.1)}
      .ctl{width:100%;height:2.375rem;border-radius:0.625rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:0 0.75rem;font-size:0.8125rem;color:inherit;outline:none;transition:border-color .15s,background .15s}
      .ctl:focus{border-color:rgba(255,255,255,.35);background:rgba(255,255,255,.06)}
      .ctl option{background:#0c0c0e;color:#f2f2ee}
      .btn-primary{display:inline-flex;align-items:center;justify-content:center;gap:0.5rem;height:2.5rem;padding:0 1.375rem;border-radius:62.4375rem;font-size:0.8125rem;font-weight:600}
      .btn-primary:disabled{opacity:.45;cursor:not-allowed}
      .btn-ghost{height:2.125rem;padding:0 0.875rem;border-radius:62.4375rem;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.03);font-size:0.78125rem;font-weight:500;transition:background .15s}
      .btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.1)}
      .btn-icon{display:inline-flex;align-items:center;justify-content:center;height:2.125rem;width:2.125rem;border-radius:0.5625rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);transition:background .15s}
      .btn-icon:hover:not(:disabled){background:rgba(255,255,255,.12)}
      .btn-icon:disabled,.btn-ghost:disabled,.btn-buy:disabled,.btn-sell:disabled,.btn-ghost-buy:disabled,.btn-ghost-sell:disabled{opacity:.4;cursor:not-allowed}
      .btn-buy,.btn-sell{height:2.625rem;border-radius:0.625rem;font-size:0.84375rem;font-weight:700;transition:filter .15s}
      html .btn-buy,html .btn-sell{color:#050505 !important}
      .btn-buy{background:var(--theme-metric-accent)}
      .btn-sell{background:var(--theme-neg-accent)}
      .btn-buy:hover:not(:disabled),.btn-sell:hover:not(:disabled){filter:brightness(1.1)}
      .btn-ghost-buy,.btn-ghost-sell{height:2.125rem;border-radius:0.5625rem;font-size:0.75rem;font-weight:600;background:transparent;transition:background .15s}
      .btn-ghost-buy{border:1px solid var(--theme-metric-accent)}
      .btn-ghost-sell{border:1px solid var(--theme-neg-accent)}
      html .btn-ghost-buy{color:var(--theme-metric-accent) !important}
      html .btn-ghost-sell{color:var(--theme-neg-accent) !important}
      .btn-ghost-buy:hover:not(:disabled),.btn-ghost-sell:hover:not(:disabled){background:rgba(255,255,255,.06)}
    `;
