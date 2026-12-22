import { useEffect, useMemo, useState } from "react";
import { HORIZONS, type ImpactRow } from "@/lib/news-impact";
import { getNewsImpact } from "@/lib/news-impact.functions";

type Result = Awaited<ReturnType<typeof getNewsImpact>>;
const memo = new Map<string, Promise<Result>>();
const KEEP = 12 * 3_600_000;
const lsKey = (id: string) => `ts-impact-v1:${id}`;

/** What this device already knows about a data series (past reactions don't change, so they are kept for half a day). */
function peek(id: string): Result | null {
  try {
    const raw = localStorage.getItem(lsKey(id));
    if (!raw) return null;
    const v = JSON.parse(raw) as { at: number; res: Result };
    return v && Date.now() - v.at < KEEP && v.res.ok ? v.res : null;
  } catch {
    return null;
  }
}

/** One request per data series per visit, shared by every event that belongs to it (CPI m/m, Core CPI m/m, CPI y/y…). */
export function loadImpact(title: string, id: string): Promise<Result> {
  const hit = memo.get(id);
  if (hit) return hit;
  const have = peek(id);
  if (have) { const p = Promise.resolve(have); memo.set(id, p); return p; }
  const p: Promise<Result> = getNewsImpact({ data: { title } }).catch((): Result => ({ ok: false, error: "source_error" }));
  memo.set(id, p);
  void p.then((r) => {
    if (!r.ok) { memo.delete(id); return; }
    try { localStorage.setItem(lsKey(id), JSON.stringify({ at: Date.now(), res: r })); } catch { /* storage full or blocked: it just loads again next time */ }
  });
  return p;
}

const MINUS = "−";
const sg = (n: number) => (n > 0 ? "+" : n < 0 ? MINUS : "");
const pct = (n: number, d = 2) => `${sg(Math.round(n * 10 ** d) / 10 ** d)}${Math.abs(n).toFixed(d)}%`;
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const HLABEL = ["1 min", "5 min", "15 min", "1 hour"];
const ERR: Record<string, string> = {
  no_fred_key: "The FRED key isn't set on the server yet.",
  bad_fred_key: "The FRED key was rejected. Check FRED_API_KEY in Cloudflare.",
  no_data_key: "The futures data key isn't set on the server.",
  bad_data_key: "The futures data key was rejected.",
  no_data: "Not enough past releases with price data to draw this.",
  unsupported: "There is no history source for this event.",
  source_error: "Couldn't load the history just now. Try again in a minute.",
};


export function ImpactPanel({ title, familyId }: { title: string; familyId: string }) {
  const [res, setRes] = useState<Result | null>(() => peek(familyId));
  const [h, setH] = useState(2);
  const [hov, setHov] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const have = peek(familyId);
    setRes(have);
    if (!have) void loadImpact(title, familyId).then((r) => live && setRes(r));
    return () => { live = false; };
  }, [title, familyId, tick]);

  return (
    <div className="imp" role="region" aria-label="Past market reaction">
      <style>{CSS}</style>
      {!res ? (
        <Skeleton />
      ) : !res.ok ? (
        <div className="imp-err">
          <span>{ERR[res.error] ?? ERR.source_error}</span>
          {res.error === "source_error" && <button type="button" onClick={() => { memo.delete(familyId); setRes(null); setTick((n) => n + 1); }}>Try again</button>}
        </div>
      ) : (
        <Body rows={res.rows} label={res.label} h={h} setH={setH} hov={hov} setHov={setHov} />
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="imp-skel" aria-busy="true" aria-label="Loading the last releases">
      <div className="imp-hero">
        {[0, 1, 2].map((i) => <div key={i} className="imp-card"><i className="sk sk-s" /><i className="sk sk-l" /><i className="sk sk-m" /></div>)}
      </div>
      <div className="imp-skel-chart">
        {[44, 70, 30, 86, 52, 64, 38, 76, 48, 58].map((v, i) => <i key={i} className="sk" style={{ height: `${v}%`, animationDelay: `${i * 70}ms` }} />)}
      </div>
      <div className="imp-skel-note"><i className="imp-pulse" />Reading how Nasdaq moved after the last releases…</div>
    </div>
  );
}

function Body({ rows, label, h, setH, hov, setHov }: { rows: ImpactRow[]; label: string; h: number; setH: (n: number) => void; hov: number | null; setHov: (n: number | null) => void }) {
  const [all, setAll] = useState(false);
  const pts = rows.map((r) => r.p[h]);
  const vals = pts.filter((v): v is number => v != null);
  const stats = useMemo(() => {
    const abs = vals.map((v) => Math.abs(v));
    const avg = abs.length ? abs.reduce((a, b) => a + b, 0) / abs.length : 0;
    const up = vals.filter((v) => v > 0).length;
    const biggest = vals.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    const rr = rows.map((r) => r.r);
    const range = rr.length ? rr.reduce((a, b) => a + b, 0) / rr.length : 0;
    return { avg, up, down: vals.length - up, biggest, range };
  }, [vals, rows]);
  const lim = Math.max(0.04, ...vals.map((v) => Math.abs(v)), stats.avg) * 1.15;
  const yp = (v: number) => (1 - (v + lim) / (2 * lim)) * 100; // % from the top of the plot
  const cur = hov != null && pts[hov] != null ? hov : null;
  const total = Math.max(1, stats.up + stats.down);
  const share = stats.up / total;
  const lean = share >= 0.65 ? "Leans up" : share <= 0.35 ? "Leans down" : "No clear lean";
  const leanCls = share >= 0.65 ? "is-up" : share <= 0.35 ? "is-dn" : "";
  const maxAbs = Math.max(0.01, ...rows.flatMap((r) => r.p.filter((v): v is number => v != null).map((v) => Math.abs(v))));
  const newest = rows.map((r, i) => i).reverse();
  const shown = all ? newest : newest.slice(0, 5);
  const heat = (v: number | null) => {
    if (v == null) return undefined;
    const a = 0.06 + Math.min(1, Math.abs(v) / maxAbs) * 0.42;
    return { background: `rgba(var(${v >= 0 ? "--theme-metric-rgb" : "--theme-neg-rgb"}),${a.toFixed(3)})` };
  };

  return (
    <>
      <div className="imp-top">
        <div className="imp-t"><b>{label}</b><span>Nasdaq (MNQ) · last {rows.length} releases</span></div>
        <div className="imp-tabs" role="tablist" aria-label="Time after release" style={{ ["--i" as string]: h }}>
          <i className="imp-thumb" aria-hidden />
          {HORIZONS.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={h === i} className={h === i ? "is-on" : ""} onClick={() => setH(i)}>{HLABEL[i]}</button>
          ))}
        </div>
      </div>

      <div className="imp-hero">
        <div className="imp-card">
          <span className="imp-eyebrow">Average move</span>
          <b className="imp-num">{stats.avg.toFixed(2)}<small>%</small></b>
          <span className="imp-cap">{HLABEL[h]} after, either direction</span>
        </div>
        <div className="imp-card">
          <span className="imp-eyebrow">Direction</span>
          <b className={`imp-num imp-word ${leanCls}`}>{lean}</b>
          <em className="imp-ud" aria-hidden><i style={{ width: `${share * 100}%` }} /></em>
          <span className="imp-cap">{stats.up} up · {stats.down} down</span>
        </div>
        <div className="imp-card">
          <span className="imp-eyebrow">Biggest move</span>
          <b className={`imp-num ${stats.biggest >= 0 ? "is-up" : "is-dn"}`}>{pct(stats.biggest)}</b>
          <span className="imp-cap">first 15 min range avg {stats.range.toFixed(2)}%</span>
        </div>
      </div>

      <div className="imp-plot" onMouseLeave={() => setHov(null)} role="img" aria-label={`Move ${HLABEL[h]} after each release`}>
        <div className="imp-area">
          <div className="imp-band" style={{ top: `${yp(stats.avg)}%`, height: `${yp(-stats.avg) - yp(stats.avg)}%` }} />
          <div className="imp-zero" style={{ top: `${yp(0)}%` }}><span>0%</span></div>
          <div className="imp-lbl" style={{ top: `${yp(stats.avg)}%` }}>avg ±{stats.avg.toFixed(2)}%</div>
          <div className="imp-bars">
            {rows.map((r, i) => {
              const v = pts[i];
              const up = (v ?? 0) >= 0;
              const top = v == null ? yp(0) : Math.min(yp(0), yp(v));
              const height = v == null ? 0 : Math.abs(yp(v) - yp(0));
              return (
                <div key={r.t} className="imp-slot" data-cur={cur === i ? "1" : undefined} onMouseEnter={() => setHov(i)} onFocus={() => setHov(i)} onClick={() => setHov(i)} tabIndex={0}>
                  {v != null && <i className={`imp-bar ${up ? "is-up" : "is-dn"}`} style={{ top: `${top}%`, height: `max(3px, ${height}%)`, animationDelay: `${i * 40}ms` }} />}
                </div>
              );
            })}
          </div>
          {cur != null && (
            <div className="imp-tip" style={{ left: `${Math.min(88, Math.max(12, ((cur + 0.5) / rows.length) * 100))}%` }}>
              <b className={(pts[cur] as number) >= 0 ? "is-up" : "is-dn"}>{pct(pts[cur] as number)}</b>
              <span>{day(rows[cur].t)} · range {rows[cur].r.toFixed(2)}%</span>
            </div>
          )}
        </div>
        <div className="imp-x">{rows.map((r, i) => <span key={r.t} data-cur={cur === i ? "1" : undefined}>{day(r.t)}</span>)}</div>
      </div>

      <div className="imp-table" role="table" aria-label="Every release">
        <div className="imp-tr imp-th" role="row">
          <span>Release</span>{HLABEL.map((l, i) => <span key={l} className={i === h ? "is-on" : ""}>{l}</span>)}<span>Range</span>
        </div>
        {shown.map((i) => (
          <div key={rows[i].t} className="imp-tr" role="row" data-cur={cur === i ? "1" : undefined} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
            <span className="imp-date">{day(rows[i].t)}</span>
            {rows[i].p.map((v, k) => (
              <span key={k} className={`imp-cell ${k === h ? "is-on" : ""}`} style={heat(v)}>{v == null ? "—" : pct(v)}</span>
            ))}
            <span className="imp-rng">{rows[i].r.toFixed(2)}%</span>
          </div>
        ))}
        {rows.length > 5 && (
          <button type="button" className="imp-more" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>
        )}
      </div>
      <p className="imp-foot">A small sample: past reactions show how it has gone, not how the next one will.</p>
    </>
  );
}

const CSS = `
.imp{padding:0 1.75rem 1.625rem;animation:imp-in .32s cubic-bezier(.2,.8,.2,1) both}
@keyframes imp-in{from{opacity:0;transform:translateY(-0.25rem)}to{opacity:1;transform:none}}
.imp-eyebrow{display:block;font-size:0.5625rem;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:var(--dim)}
.imp-top{display:flex;align-items:center;justify-content:space-between;gap:0.875rem 1.5rem;padding:1rem 0 0.875rem;border-top:1px solid var(--line);flex-wrap:wrap}
.imp-t{display:flex;flex-direction:column;gap:0.1875rem;min-width:0}
.imp-t b{font-size:0.875rem;font-weight:600;letter-spacing:-.01em}
.imp-t span{font-size:0.6875rem;color:var(--dim)}
.imp-tabs{position:relative;display:grid;grid-template-columns:repeat(4,1fr);padding:0.1875rem;border:1px solid var(--line);border-radius:62.4375rem;background:rgba(var(--tint-rgb),.03);min-width:16.75rem}
.imp-thumb{position:absolute;top:0.1875rem;bottom:0.1875rem;left:0.1875rem;width:calc((100% - 0.375rem) / 4);border-radius:62.4375rem;background:rgba(var(--theme-ui-rgb),.16);box-shadow:inset 0 0 0 1px rgba(var(--theme-ui-rgb),.4),0 0 1.125rem -0.375rem rgba(var(--theme-ui-rgb),calc(.7*var(--glow)));transform:translateX(calc(var(--i,0) * 100%));transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.imp-tabs button{position:relative;z-index:1;min-height:1.75rem;padding:0 0.5rem;border:0;background:transparent;border-radius:62.4375rem;font-size:0.65625rem;font-weight:600;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:var(--dim);cursor:pointer;transition:color .25s}
.imp-tabs button:hover,.imp-tabs button.is-on{color:var(--foreground)}
.imp-hero{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0.625rem}
.imp-card{display:flex;flex-direction:column;gap:0.4375rem;padding:0.875rem 1rem 0.8125rem;border:1px solid var(--line);border-radius:1rem;background:linear-gradient(180deg,rgba(var(--tint-rgb),.045),rgba(var(--tint-rgb),.012));box-shadow:inset 0 1px 0 rgba(var(--tint-rgb),.05)}
.imp-num{font-size:1.625rem;font-weight:700;letter-spacing:-.035em;line-height:1;font-variant-numeric:tabular-nums}
.imp-num small{font-size:.5em;margin-left:2px;opacity:.5;letter-spacing:0}
.imp-word{font-size:1.1875rem;letter-spacing:-.02em;padding-top:0.3125rem}
.imp-cap{font-size:0.65625rem;color:var(--dim);line-height:1.3}
.is-up{color:rgb(var(--theme-metric-rgb))}
.is-dn{color:rgb(var(--theme-neg-rgb))}
.imp-ud{display:block;height:0.1875rem;border-radius:0.1875rem;background:rgb(var(--theme-neg-rgb));overflow:hidden}
.imp-ud i{display:block;height:100%;background:rgb(var(--theme-metric-rgb));transition:width .55s cubic-bezier(.2,.8,.2,1)}
.imp-plot{margin-top:1rem;padding:0.875rem 0.75rem 0.5rem;border:1px solid var(--line);border-radius:1rem;background:rgba(var(--tint-rgb),.02)}
.imp-area{position:relative;height:9.375rem}
.imp-band{position:absolute;left:0;right:0;border-block:1px dashed rgba(var(--tint-rgb),.18);background:rgba(var(--tint-rgb),.03);transition:top .5s cubic-bezier(.2,.8,.2,1),height .5s cubic-bezier(.2,.8,.2,1)}
.imp-zero{position:absolute;left:0;right:0;height:0;border-top:1px solid rgba(var(--tint-rgb),.34);transition:top .5s cubic-bezier(.2,.8,.2,1)}
.imp-zero span{position:absolute;left:0;top:0.1875rem;font-size:0.5625rem;letter-spacing:.08em;color:var(--dim)}
.imp-lbl{position:absolute;right:0;transform:translateY(-135%);font-size:0.5625rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);pointer-events:none;transition:top .5s cubic-bezier(.2,.8,.2,1)}
.imp-bars{position:absolute;inset:0;display:flex}
.imp-slot{position:relative;flex:1;outline:none;cursor:crosshair}
.imp-bar{position:absolute;left:50%;width:min(60%,1.875rem);transform:translateX(-50%);border-radius:0.4375rem;transform-origin:50% 100%;animation:imp-grow .7s cubic-bezier(.2,.8,.2,1) both;transition:top .55s cubic-bezier(.2,.8,.2,1),height .55s cubic-bezier(.2,.8,.2,1),opacity .2s,filter .2s}
.imp-bar.is-up{background:linear-gradient(180deg,rgb(var(--theme-metric-rgb)),rgba(var(--theme-metric-rgb),.45));box-shadow:0 0 1.125rem -0.25rem rgba(var(--theme-metric-rgb),calc(.55*var(--glow)))}
.imp-bar.is-dn{background:linear-gradient(0deg,rgb(var(--theme-neg-rgb)),rgba(var(--theme-neg-rgb),.45));box-shadow:0 0 1.125rem -0.25rem rgba(var(--theme-neg-rgb),calc(.55*var(--glow)))}
@keyframes imp-grow{from{opacity:0;transform:translateX(-50%) scaleY(.2)}to{opacity:1;transform:translateX(-50%) scaleY(1)}}
.imp-plot:has([data-cur]) .imp-bar{opacity:.4}
.imp-slot[data-cur] .imp-bar{opacity:1;filter:brightness(1.15)}
.imp-x{display:flex;margin-top:0.5rem}
.imp-x span{flex:1;text-align:center;font-size:0.59375rem;color:var(--dim);font-variant-numeric:tabular-nums;transition:color .2s}
.imp-x span[data-cur]{color:var(--foreground)}
.imp-tip{position:absolute;top:-0.625rem;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:1px;padding:0.375rem 0.6875rem;border:1px solid var(--line);border-radius:0.6875rem;background:var(--card,#0b0b0c);box-shadow:0 0.625rem 1.875rem -0.625rem rgba(0,0,0,.7);pointer-events:none;white-space:nowrap;z-index:2}
.imp-tip b{font-size:0.8125rem;font-weight:600;font-variant-numeric:tabular-nums}
.imp-tip span{font-size:0.59375rem;color:var(--dim)}
.imp-table{margin-top:0.875rem;border:1px solid var(--line);border-radius:1rem;overflow:hidden}
.imp-tr{display:grid;grid-template-columns:1.1fr repeat(4,1fr) .9fr;align-items:center;gap:0.25rem;padding:0.3125rem 0.625rem;font-size:0.71875rem;font-variant-numeric:tabular-nums;border-top:1px solid var(--line);transition:background .2s}
.imp-tr[data-cur]{background:rgba(var(--tint-rgb),.045)}
.imp-th{border-top:0;padding-block:0.5625rem;font-size:0.5625rem;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);background:rgba(var(--tint-rgb),.03)}
.imp-th span{text-align:center}.imp-th span:first-child{text-align:left}
.imp-th .is-on{color:var(--foreground)}
.imp-date{color:var(--dim)}
.imp-cell{text-align:center;padding:0.3125rem 0;border-radius:0.5rem;font-weight:600}
.imp-cell.is-on{box-shadow:inset 0 0 0 1px rgba(var(--tint-rgb),.2)}
.imp-rng{text-align:center;color:var(--dim)}
.imp-more{display:block;width:100%;padding:0.5625rem;border:0;border-top:1px solid var(--line);background:transparent;font-size:0.6875rem;font-weight:600;letter-spacing:.04em;color:var(--dim);cursor:pointer;transition:color .2s,background .2s}
.imp-more:hover{color:var(--foreground);background:rgba(var(--tint-rgb),.04)}
.imp-foot{margin:0.75rem 2px 0;font-size:0.65625rem;color:var(--dim)}
.imp-err{display:flex;align-items:center;justify-content:space-between;gap:0.75rem;margin-top:0.375rem;padding:0.875rem 1rem;border:1px solid var(--line);border-radius:0.875rem;font-size:0.75rem;color:var(--dim)}
.imp-err button{flex:none;padding:0.375rem 0.75rem;border-radius:62.4375rem;border:1px solid rgba(var(--theme-ui-rgb),.4);background:rgba(var(--theme-ui-rgb),.12);color:var(--foreground);font-size:0.6875rem;font-weight:600;cursor:pointer}
.imp-skel{padding-top:0.375rem;border-top:1px solid var(--line);margin-top:0}
.imp-skel .imp-hero{margin-top:1rem}
.sk{display:block;border-radius:0.5rem;background:linear-gradient(90deg,rgba(var(--tint-rgb),.05),rgba(var(--tint-rgb),.12),rgba(var(--tint-rgb),.05));background-size:200% 100%;animation:imp-sh 1.3s ease-in-out infinite}
.sk-s{width:42%;height:0.5rem}.sk-l{width:62%;height:1.5rem;margin-top:2px}.sk-m{width:78%;height:0.5rem}
.imp-skel-chart{display:flex;align-items:flex-end;gap:0.625rem;height:9.375rem;margin-top:1rem;padding:0.875rem 1.125rem;border:1px solid var(--line);border-radius:1rem}
.imp-skel-chart .sk{flex:1;border-radius:0.4375rem 0.4375rem 0.1875rem 0.1875rem}
.imp-skel-note{display:flex;align-items:center;gap:0.625rem;margin-top:0.875rem;font-size:0.71875rem;color:var(--dim)}
.imp-pulse{width:0.375rem;height:0.375rem;border-radius:6.1875rem;background:rgba(var(--tint-rgb),.4);animation:imp-p 1.1s ease-in-out infinite}
@keyframes imp-p{50%{opacity:.25}}
@keyframes imp-sh{0%{background-position:200% 0}100%{background-position:-200% 0}}
@media (max-width:640px){
  .imp{padding:0 1rem 1.25rem}
  .imp-tabs{min-width:0;width:100%}
  .imp-hero{grid-template-columns:1fr;gap:0.5rem}
  .imp-card{flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:0.25rem 0.75rem}
  .imp-card .imp-eyebrow{flex:1 0 100%}
  .imp-tr{grid-template-columns:1fr repeat(4,1fr);padding-inline:0.375rem;font-size:0.65625rem}
  .imp-tr>:last-child{display:none}
  .imp-x span:nth-child(even){visibility:hidden}
}
@media (prefers-reduced-motion:reduce){.imp-bar,.sk,.imp-pulse{animation:none}.imp-thumb,.imp-band,.imp-zero,.imp-lbl,.imp-bar,.imp-ud i{transition:none}}
`;
