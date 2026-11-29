import type { ReactNode } from "react";

/** Small presentational pieces for the "new session" page. No state, no data logic: the page owns all of that. */

export function NwPanel({ children }: { children: ReactNode }) {
  return <div className="nw">{children}</div>;
}

export function NwSection({ n, title, aside, children }: { n?: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="nw-sec">
      <header className="nw-sec-head">
        {n != null && <span className="nw-num">{String(n).padStart(2, "0")}</span>}
        <h2 className="nw-title">{title}</h2>
        {aside && <div className="nw-aside">{aside}</div>}
      </header>
      <div className="nw-body">{children}</div>
    </section>
  );
}

export function NwSeg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="nw-seg" role="group" aria-label={label}>
      {options.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

export function NwSwitch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className="nw-switch"><span /></button>
  );
}

/** Compact labelled control (short label, never wraps). */
export function NwField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="nw-f">
      <span title={label}>{label}</span>
      {children}
    </label>
  );
}

/** Label above a block of controls. */
export function NwLabel({ children }: { children: ReactNode }) {
  return <span className="nw-lab">{children}</span>;
}

export function NwStyles() {
  return (
    <style>{`
      .nw{--nw-line:color-mix(in oklab,var(--foreground) 9%,transparent);--nw-soft:color-mix(in oklab,var(--foreground) 4%,transparent);--nw-mute:color-mix(in oklab,var(--foreground) 56%,transparent);border:1px solid var(--nw-line);border-radius:24px;background:linear-gradient(180deg,color-mix(in oklab,var(--card) 94%,transparent),color-mix(in oklab,var(--card) 72%,transparent));box-shadow:0 1px 0 color-mix(in oklab,var(--foreground) 6%,transparent) inset,0 30px 70px -40px rgba(0,0,0,.9);overflow:hidden}
      .nw-sec{padding:28px 32px 30px;border-top:1px solid var(--nw-line)}
      .nw-sec:first-child{border-top:0}
      .nw-sec-head{display:flex;align-items:center;gap:14px;margin-bottom:20px}
      .nw-num{display:inline-flex;width:26px;height:26px;flex-shrink:0;align-items:center;justify-content:center;border:1px solid var(--nw-line);border-radius:99px;background:var(--nw-soft);font-size:10.5px;font-weight:600;letter-spacing:.04em;color:var(--nw-mute);font-variant-numeric:tabular-nums}
      .nw-title{font-size:16px;font-weight:600;letter-spacing:-.02em}
      .nw-aside{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
      .nw-lab{display:block;margin-bottom:8px;font-size:10.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--nw-mute)}
      .nw-grid{display:grid;gap:16px}
      .nw-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
      .nw-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
      .nw-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
      .nw-row{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px}
      .nw-note{margin-top:14px;font-size:12px;line-height:1.55;color:var(--nw-mute)}
      .nw-err{margin-top:14px;font-size:12.5px;color:var(--destructive)}
      .nw-seg{display:inline-flex;padding:3px;border-radius:999px;border:1px solid var(--nw-line);background:var(--nw-soft)}
      .nw-seg button{height:28px;padding:0 15px;border-radius:999px;font-size:12.5px;font-weight:500;color:var(--nw-mute);transition:background .15s,color .15s}
      .nw-seg button:hover{color:var(--foreground)}
      .nw-seg button[aria-pressed=true]{background:#f2f2ee;color:#0b0b0d}
      .nw-seg button:focus-visible,.nw-switch:focus-visible{outline:2px solid var(--nw-mute);outline-offset:2px}
      .nw-switch{position:relative;width:40px;height:23px;flex-shrink:0;border-radius:999px;border:1px solid var(--nw-line);background:var(--nw-soft);transition:background .15s,border-color .15s}
      .nw-switch span{position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:999px;background:var(--nw-mute);transition:transform .15s,background .15s}
      .nw-switch[aria-checked=true]{background:#f2f2ee;border-color:#f2f2ee}
      .nw-switch[aria-checked=true] span{transform:translateX(17px);background:#0b0b0d}
      .nw .bt-chips{min-height:0}
      .nw .bt-chip{height:36px;border-color:var(--nw-line);background:var(--nw-soft);font-size:12.5px;font-weight:500}
            .nw .bt-chip-add{border-color:var(--nw-mute);color:var(--nw-mute);background:transparent}
      .nw .bt-chip-add:hover{color:var(--foreground);border-color:var(--foreground)}
      .nw .ctl{height:44px;border-radius:14px;padding-left:14px;border-color:var(--nw-line);background:var(--nw-soft);font-size:14px}
      .nw .ctl:hover{border-color:color-mix(in oklab,var(--foreground) 18%,transparent)}
      .nw .ctl:focus{border-color:var(--nw-mute);box-shadow:0 0 0 4px color-mix(in oklab,var(--foreground) 7%,transparent)}
      .nw-link{font-size:12.5px;color:var(--nw-mute);text-decoration:underline;text-underline-offset:3px;transition:color .15s}
      .nw-link:hover:not(:disabled){color:var(--foreground)}
      .nw-link:disabled{opacity:.5}
      .nw-hint{display:flex;align-items:center;min-height:44px;font-size:12.5px;color:var(--nw-mute)}
      .nw-go{display:inline-flex;align-items:center;justify-content:center;gap:9px;height:46px;padding:0 28px;border-radius:999px;font-size:13.5px;font-weight:600}
      .nw-go:active:not(:disabled){transform:scale(.98)}
      .nw-go:disabled{opacity:.7;cursor:progress}
      .nw-go-ghost{background:transparent;color:var(--foreground);-webkit-text-fill-color:var(--foreground);border:1px solid var(--nw-mute)}
      .nw-go-ghost:hover:not(:disabled){background:var(--nw-soft);opacity:1}
      .nw-loaded{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;font-size:12.5px;color:var(--nw-mute)}
      .nw-loaded b{color:var(--foreground);font-weight:600}
      .nw-dot{width:7px;height:7px;border-radius:99px;background:var(--theme-metric-accent,#30d158)}
      .nw-when{font-size:30px;font-weight:300;letter-spacing:-.02em;line-height:1.1;font-variant-numeric:tabular-nums}
      .nw-f{display:block;min-width:0}
      .nw-f>span{display:block;margin-bottom:6px;font-size:10.5px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--nw-mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .nw-rules{margin-top:16px;padding-top:16px;border-top:1px solid var(--nw-line)}
      .nw-rules .ctl{height:36px;font-size:13px;border-radius:10px;padding-left:11px;padding-right:8px}
      .nw-rules .nw-grid-3+.nw-grid-3,.nw-more .nw-grid-3{margin-top:12px}
      .nw-rules .nw-grid-3{margin-top:0}
      .nw-rules .nw-grid-3:first-child{row-gap:12px}
      .nw-more{margin-top:14px}
      .nw-more summary{display:inline-flex;align-items:center;gap:6px;cursor:pointer;list-style:none;font-size:12.5px;color:var(--nw-mute);transition:color .15s}
      .nw-more summary::-webkit-details-marker{display:none}
      .nw-more summary::before{content:"+";display:inline-block;width:14px;text-align:center;font-size:15px;line-height:1}
      .nw-more[open] summary::before{content:"–"}
      .nw-more[open] summary{margin-bottom:12px}
      .nw-more summary:hover{color:var(--foreground)}
      .nw-sub{margin-top:22px;padding:18px 20px;border:1px solid var(--nw-line);border-radius:18px;background:var(--nw-soft)}
      .nw-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:20px 32px;border-top:1px solid var(--nw-line);background:var(--nw-soft)}
      @media (max-width:720px){
        .nw-sec{padding:24px 18px 26px}.nw-foot{padding:16px 18px}
        .nw-grid-2,.nw-grid-4{grid-template-columns:minmax(0,1fr)}
        .nw-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}
        .nw-when{font-size:24px}
        .nw-foot .nw-go{width:100%}
      }
    `}</style>
  );
}
