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
      .nw{--nw-line:color-mix(in oklab,var(--foreground) 9%,transparent);--nw-soft:color-mix(in oklab,var(--foreground) 4%,transparent);--nw-mute:color-mix(in oklab,var(--foreground) 56%,transparent);border:1px solid var(--nw-line);border-radius:1.5rem;background:linear-gradient(180deg,color-mix(in oklab,var(--card) 94%,transparent),color-mix(in oklab,var(--card) 72%,transparent));box-shadow:0 1px 0 color-mix(in oklab,var(--foreground) 6%,transparent) inset,0 1.875rem 4.375rem -2.5rem rgba(0,0,0,.9);overflow:hidden}
      .nw-sec{padding:1.75rem 2rem 1.875rem;border-top:1px solid var(--nw-line)}
      .nw-sec:first-child{border-top:0}
      .nw-sec-head{display:flex;align-items:center;gap:0.875rem;margin-bottom:1.25rem}
      .nw-num{display:inline-flex;width:1.625rem;height:1.625rem;flex-shrink:0;align-items:center;justify-content:center;border:1px solid var(--nw-line);border-radius:6.1875rem;background:var(--nw-soft);font-size:0.65625rem;font-weight:600;letter-spacing:.04em;color:var(--nw-mute);font-variant-numeric:tabular-nums}
      .nw-title{font-size:1rem;font-weight:600;letter-spacing:-.02em}
      .nw-aside{margin-left:auto;display:flex;align-items:center;gap:0.5rem;min-width:0}
      .nw-lab{display:block;margin-bottom:0.5rem;font-size:0.65625rem;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--nw-mute)}
      .nw-grid{display:grid;gap:1rem}
      .nw-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
      .nw-grid-3{grid-template-columns:repeat(3,minmax(0,1fr));gap:0.75rem}
      .nw-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
      .nw-row{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:1rem}
      .nw-note{margin-top:0.875rem;font-size:0.75rem;line-height:1.55;color:var(--nw-mute)}
      .nw-err{margin-top:0.875rem;font-size:0.78125rem;color:var(--destructive)}
      .nw-seg{display:inline-flex;padding:0.1875rem;border-radius:62.4375rem;border:1px solid var(--nw-line);background:var(--nw-soft)}
      .nw-seg button{height:1.75rem;padding:0 0.9375rem;border-radius:62.4375rem;font-size:0.78125rem;font-weight:500;color:var(--nw-mute);transition:background .15s,color .15s}
      .nw-seg button:hover{color:var(--foreground)}
      .nw-seg button[aria-pressed=true]{background:#f2f2ee;color:#0b0b0d}
      .nw-seg button:focus-visible,.nw-switch:focus-visible{outline:2px solid var(--nw-mute);outline-offset:2px}
      .nw-switch{position:relative;width:2.5rem;height:1.4375rem;flex-shrink:0;border-radius:62.4375rem;border:1px solid var(--nw-line);background:var(--nw-soft);transition:background .15s,border-color .15s}
      .nw-switch span{position:absolute;top:2px;left:2px;width:1.0625rem;height:1.0625rem;border-radius:62.4375rem;background:var(--nw-mute);transition:transform .15s,background .15s}
      .nw-switch[aria-checked=true]{background:#f2f2ee;border-color:#f2f2ee}
      .nw-switch[aria-checked=true] span{transform:translateX(1.0625rem);background:#0b0b0d}
      .nw .bt-chips{min-height:0}
      .nw .bt-chip{height:2.25rem;border-color:var(--nw-line);background:var(--nw-soft);font-size:0.78125rem;font-weight:500}
            .nw .bt-chip-add{border-color:var(--nw-mute);color:var(--nw-mute);background:transparent}
      .nw .bt-chip-add:hover{color:var(--foreground);border-color:var(--foreground)}
      .nw .ctl{height:2.75rem;border-radius:0.875rem;padding-left:0.875rem;border-color:var(--nw-line);background:var(--nw-soft);font-size:0.875rem}
      .nw .ctl:hover{border-color:color-mix(in oklab,var(--foreground) 18%,transparent)}
      .nw .ctl:focus{border-color:var(--nw-mute);box-shadow:0 0 0 0.25rem color-mix(in oklab,var(--foreground) 7%,transparent)}
      .nw-link{font-size:0.78125rem;color:var(--nw-mute);text-decoration:underline;text-underline-offset:0.1875rem;transition:color .15s}
      .nw-link:hover:not(:disabled){color:var(--foreground)}
      .nw-link:disabled{opacity:.5}
      .nw-hint{display:flex;align-items:center;min-height:2.75rem;font-size:0.78125rem;color:var(--nw-mute)}
      .nw-go{display:inline-flex;align-items:center;justify-content:center;gap:0.5625rem;height:2.875rem;padding:0 1.75rem;border-radius:62.4375rem;font-size:0.84375rem;font-weight:600}
      .nw-go:active:not(:disabled){transform:scale(.98)}
      .nw-go:disabled{opacity:.7;cursor:progress}
      .nw-go-ghost{background:transparent;color:var(--foreground);-webkit-text-fill-color:var(--foreground);border:1px solid var(--nw-mute)}
      .nw-go-ghost:hover:not(:disabled){background:var(--nw-soft);opacity:1}
      .nw-loaded{display:flex;flex-wrap:wrap;align-items:center;gap:0.375rem 0.75rem;font-size:0.78125rem;color:var(--nw-mute)}
      .nw-loaded b{color:var(--foreground);font-weight:600}
      .nw-dot{width:0.4375rem;height:0.4375rem;border-radius:6.1875rem;background:var(--theme-metric-accent,#30d158)}
      .nw-when{font-size:1.875rem;font-weight:300;letter-spacing:-.02em;line-height:1.1;font-variant-numeric:tabular-nums}
      .nw-f{display:block;min-width:0}
      .nw-f>span{display:block;margin-bottom:0.375rem;font-size:0.65625rem;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--nw-mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .nw-rules{margin-top:1rem;padding-top:1rem;border-top:1px solid var(--nw-line)}
      .nw-rules .ctl{height:2.25rem;font-size:0.8125rem;border-radius:0.625rem;padding-left:0.6875rem;padding-right:0.5rem}
      .nw-rules .nw-grid-3+.nw-grid-3,.nw-more .nw-grid-3{margin-top:0.75rem}
      .nw-rules .nw-grid-3{margin-top:0}
      .nw-rules .nw-grid-3:first-child{row-gap:0.75rem}
      .nw-more{margin-top:0.875rem}
      .nw-more summary{display:inline-flex;align-items:center;gap:0.375rem;cursor:pointer;list-style:none;font-size:0.78125rem;color:var(--nw-mute);transition:color .15s}
      .nw-more summary::-webkit-details-marker{display:none}
      .nw-more summary::before{content:"+";display:inline-block;width:0.875rem;text-align:center;font-size:0.9375rem;line-height:1}
      .nw-more[open] summary::before{content:"–"}
      .nw-more[open] summary{margin-bottom:0.75rem}
      .nw-more summary:hover{color:var(--foreground)}
      .nw-sub{margin-top:1.375rem;padding:1.125rem 1.25rem;border:1px solid var(--nw-line);border-radius:1.125rem;background:var(--nw-soft)}
      .nw-foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;padding:1.25rem 2rem;border-top:1px solid var(--nw-line);background:var(--nw-soft)}
      @media (max-width:720px){
        .nw-sec{padding:1.5rem 1.125rem 1.625rem}.nw-foot{padding:1rem 1.125rem}
        .nw-grid-2,.nw-grid-4{grid-template-columns:minmax(0,1fr)}
        .nw-grid-3{grid-template-columns:repeat(2,minmax(0,1fr))}
        .nw-when{font-size:1.5rem}
        .nw-foot .nw-go{width:100%}
      }
    `}</style>
  );
}
