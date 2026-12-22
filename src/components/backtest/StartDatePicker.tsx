import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const pad = (n: number) => String(n).padStart(2, "0");
const parse = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
};
const fmt = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const dim = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const subMonths = (s: string, n: number) => {
  const p = parse(s)!;
  let y = p.y, m = p.m - n;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return fmt(y, m, Math.min(p.d, dim(y, m)));
};
const long = (s: string) => {
  const p = parse(s);
  if (!p) return s;
  return new Date(Date.UTC(p.y, p.m, p.d)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
const todayStr = () => { const d = new Date(); return fmt(d.getFullYear(), d.getMonth(), d.getDate()); };

const QUICK: [string, number][] = [["1 month", 1], ["3 months", 3], ["6 months", 6], ["1 year", 12], ["2 years", 24], ["5 years", 60], ["10 years", 120]];

const CSS = `
.sdp-trig{display:inline-flex;align-items:center;gap:0.625rem;height:2.625rem;padding:0 0.875rem;border-radius:0.75rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.035);color:inherit;font:inherit;font-size:0.875rem;font-weight:500;cursor:pointer;transition:border-color .15s,background .15s}
.sdp-trig:hover:not(:disabled){border-color:rgba(255,255,255,.28);background:rgba(255,255,255,.06)}
.sdp-trig:focus-visible{outline:2px solid rgba(255,255,255,.5);outline-offset:2px}
.sdp-trig:disabled{opacity:.5;cursor:progress}
.sdp-pop{position:fixed;z-index:300;width:19rem;max-width:calc(100vw - 1.5rem);padding:0.875rem;border-radius:1.125rem;border:1px solid rgba(255,255,255,.1);background:linear-gradient(180deg,#18181c,#101013);box-shadow:0 1.875rem 5rem rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.05);color:#ececee;font-family:inherit}
.sdp-head{display:flex;align-items:center;gap:0.375rem;margin-bottom:0.625rem}
.sdp-nav{width:1.875rem;height:1.875rem;border-radius:0.5625rem;border:0;background:transparent;color:rgba(255,255,255,.7);font-size:1.125rem;line-height:1;cursor:pointer}
.sdp-nav:hover:not(:disabled){background:rgba(255,255,255,.08);color:#fff}
.sdp-nav:disabled{opacity:.25;cursor:default}
.sdp-sel{flex:1;min-width:0;height:1.875rem;border-radius:0.5625rem;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:inherit;font:inherit;font-size:0.8125rem;padding:0 0.5rem;cursor:pointer;color-scheme:dark}
.sdp-sel:focus-visible{outline:2px solid rgba(255,255,255,.5)}
.sdp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px}
.sdp-dow{text-align:center;font-size:0.65625rem;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.38);padding:0.25rem 0 0.375rem}
.sdp-day{aspect-ratio:1;border-radius:0.625rem;border:0;background:transparent;color:rgba(255,255,255,.88);font:inherit;font-size:0.8125rem;cursor:pointer;position:relative}
.sdp-day:hover:not(:disabled){background:rgba(255,255,255,.1)}
.sdp-day:disabled{color:rgba(255,255,255,.2);cursor:default}
.sdp-day[aria-pressed=true]{background:#f2f2ee;color:#0b0b0d;font-weight:700}
.sdp-day[data-today=true]:not([aria-pressed=true])::after{content:"";position:absolute;left:50%;bottom:0.25rem;width:0.25rem;height:0.25rem;margin-left:-2px;border-radius:6.1875rem;background:rgba(255,255,255,.55)}
.sdp-foot{display:flex;justify-content:space-between;margin-top:0.625rem;padding-top:0.625rem;border-top:1px solid rgba(255,255,255,.07)}
.sdp-link{border:0;background:none;color:rgba(255,255,255,.6);font:inherit;font-size:0.75rem;cursor:pointer;padding:0.25rem 2px}
.sdp-link:hover{color:#fff}
.sdp-chips{display:flex;flex-wrap:wrap;gap:0.375rem}
.sdp-chip{height:1.75rem;padding:0 0.6875rem;border-radius:62.4375rem;border:1px solid rgba(255,255,255,.1);background:transparent;color:rgba(255,255,255,.62);font:inherit;font-size:0.75rem;cursor:pointer;transition:all .12s}
.sdp-chip:hover:not(:disabled){border-color:rgba(255,255,255,.3);color:#fff;background:rgba(255,255,255,.05)}
.sdp-chip:disabled{opacity:.35;cursor:default}
`;

/**
 * Start-date picker of the backtest setup: a calendar with month / year selects (so 10 years back is two clicks)
 * plus one-tap "N months / years back" chips. All dates are plain yyyy-mm-dd strings (no time zones involved).
 */
export function StartDatePicker({ value, min, max, onChange, disabled, quick = true }: { value: string; min: string; max: string; onChange: (v: string) => void; disabled?: boolean; quick?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const trig = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const clamp = (s: string) => (s < min ? min : s > max ? max : s);
  const cur = parse(value) ? clamp(value) : max;
  const [view, setView] = useState(() => { const p = parse(cur)!; return { y: p.y, m: p.m }; });
  const pmin = parse(min)!, pmax = parse(max)!;

  const toggle = () => {
    if (open) return setOpen(false);
    const p = parse(cur)!;
    setView({ y: p.y, m: p.m });
    setOpen(true);
  };

  // place the popover under the button (above it when there is no room), inside the window
  useLayoutEffect(() => {
    if (!open || !trig.current || !pop.current) return;
    const r = trig.current.getBoundingClientRect();
    const h = pop.current.offsetHeight, w = pop.current.offsetWidth;
    const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    const below = r.bottom + 8;
    const top = below + h > window.innerHeight - 12 ? Math.max(12, r.top - h - 8) : below;
    setPos({ left, top });
  }, [open, view]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (pop.current?.contains(t) || trig.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); trig.current?.focus(); } };
    const away = () => setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", away);
    window.addEventListener("scroll", away, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", away);
      window.removeEventListener("scroll", away, true);
    };
  }, [open]);

  const pick = (s: string) => { onChange(clamp(s)); setOpen(false); };
  const monthOk = (y: number, m: number) => (y > pmin.y || (y === pmin.y && m >= pmin.m)) && (y < pmax.y || (y === pmax.y && m <= pmax.m));
  const go = (dm: number) => {
    let y = view.y, m = view.m + dm;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    if (monthOk(y, m)) setView({ y, m });
  };
  const setYear = (y: number) => {
    let m = view.m;
    if (y === pmin.y && m < pmin.m) m = pmin.m;
    if (y === pmax.y && m > pmax.m) m = pmax.m;
    setView({ y, m });
  };
  const years: number[] = [];
  for (let y = pmax.y; y >= pmin.y; y--) years.push(y);
  const first = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7; // Monday first
  const n = dim(view.y, view.m);
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)];
  const today = todayStr();

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <style>{CSS}</style>
      <button ref={trig} type="button" className="sdp-trig" aria-haspopup="dialog" aria-expanded={open} aria-label={`Start date, ${long(cur)}. Change`} disabled={disabled} onClick={toggle} style={{ justifySelf: "start" }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ opacity: 0.7 }}>
          <rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
        <span className="metric-num">{long(cur)}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ opacity: 0.55 }}><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {quick && <div className="sdp-chips" role="group" aria-label="Jump back from the latest day">
        {QUICK.map(([label, k]) => {
          const t = subMonths(max, k);
          return (
            <button key={label} type="button" className="sdp-chip" disabled={disabled || t < min} onClick={() => pick(t)}>{label} ago</button>
          );
        })}
      </div>}
      {open && createPortal(
        <div ref={pop} role="dialog" aria-label="Choose start date" className="sdp-pop" style={{ left: pos.left, top: pos.top }}>
          <style>{CSS}</style>
          <div className="sdp-head">
            <button type="button" className="sdp-nav" aria-label="Previous month" disabled={!monthOk(view.m === 0 ? view.y - 1 : view.y, (view.m + 11) % 12)} onClick={() => go(-1)}>‹</button>
            <select className="sdp-sel" aria-label="Month" value={view.m} onChange={(e) => setView({ y: view.y, m: Number(e.target.value) })} style={{ flex: 1.3 }}>
              {MONTHS.map((nm, i) => <option key={nm} value={i} disabled={!monthOk(view.y, i)}>{nm}</option>)}
            </select>
            <select className="sdp-sel" aria-label="Year" value={view.y} onChange={(e) => setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button type="button" className="sdp-nav" aria-label="Next month" disabled={!monthOk(view.m === 11 ? view.y + 1 : view.y, (view.m + 1) % 12)} onClick={() => go(1)}>›</button>
          </div>
          <div className="sdp-grid">
            {DOW.map((d) => <div key={d} className="sdp-dow">{d}</div>)}
            {cells.map((d, i) => {
              if (d == null) return <span key={`e${i}`} />;
              const s = fmt(view.y, view.m, d);
              return (
                <button key={s} type="button" className="sdp-day" aria-pressed={s === cur} data-today={s === today} aria-label={long(s)} disabled={s < min || s > max} onClick={() => pick(s)}>{d}</button>
              );
            })}
          </div>
          <div className="sdp-foot">
            <button type="button" className="sdp-link" onClick={() => pick(min)}>Earliest</button>
            <button type="button" className="sdp-link" onClick={() => pick(max)}>Latest</button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
