import { useEffect, useMemo, useState } from "react";
import { HORIZONS, type ImpactRow } from "@/lib/news-impact";
import { getNewsImpact } from "@/lib/news-impact.functions";

type Result = Awaited<ReturnType<typeof getNewsImpact>>;
const memo = new Map<string, Promise<Result>>();
/** One request per data series per visit, shared by every event that belongs to it (CPI m/m, Core CPI m/m, CPI y/y…). */
function load(title: string, id: string): Promise<Result> {
  const hit = memo.get(id);
  if (hit) return hit;
  const p: Promise<Result> = getNewsImpact({ data: { title } }).catch((): Result => ({ ok: false, error: "source_error" }));
  memo.set(id, p);
  void p.then((r) => { if (!r.ok) memo.delete(id); });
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
  const [res, setRes] = useState<Result | null>(null);
  const [h, setH] = useState(2);
  const [hov, setHov] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    setRes(null);
    void load(title, familyId).then((r) => live && setRes(r));
    return () => { live = false; };
  }, [title, familyId]);

  return (
    <div className="imp" role="region" aria-label="Past market reaction">
      <style>{CSS}</style>
      {!res ? (
        <div className="imp-note"><i className="imp-pulse" />Loading the last releases…</div>
      ) : !res.ok ? (
        <div className="imp-note">{ERR[res.error] ?? ERR.source_error}</div>
      ) : (
        <Body rows={res.rows} label={res.label} h={h} setH={setH} hov={hov} setHov={setHov} />
      )}
    </div>
  );
}

function Body({ rows, label, h, setH, hov, setHov }: { rows: ImpactRow[]; label: string; h: number; setH: (n: number) => void; hov: number | null; setHov: (n: number | null) => void }) {
  const W = 640, H = 150, PL = 8, PR = 8, PT = 14, PB = 24;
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
  const lim = Math.max(0.04, ...vals.map((v) => Math.abs(v)), stats.avg) * 1.18;
  const x = (i: number) => PL + (rows.length === 1 ? (W - PL - PR) / 2 : (i / (rows.length - 1)) * (W - PL - PR));
  const y = (v: number) => PT + (1 - (v + lim) / (2 * lim)) * (H - PT - PB);
  const pc = (v: number) => `${(v / H) * 100}%`;
  const cur = hov != null && pts[hov] != null ? hov : null;
  const total = Math.max(1, stats.up + stats.down);

  return (
    <>
      <div className="imp-top">
        <div className="imp-t"><b>{label}</b><span>Nasdaq (MNQ) · last {rows.length} releases</span></div>
        <div className="imp-ctl">
          <span className="imp-eyebrow">Move after release</span>
          <div className="imp-tabs" role="tablist" aria-label="Time after release" style={{ ["--i" as string]: h }}>
            <i className="imp-thumb" aria-hidden />
            {HORIZONS.map((_, i) => (
              <button key={i} type="button" role="tab" aria-selected={h === i} className={h === i ? "is-on" : ""} onClick={() => setH(i)}>{HLABEL[i]}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="imp-chart" onMouseLeave={() => setHov(null)} role="img" aria-label={`Move ${HLABEL[h]} after each release`}>
        <div className="imp-band" style={{ top: pc(y(stats.avg)), height: pc(y(-stats.avg) - y(stats.avg)) }} />
        <div className="imp-zero" style={{ top: pc(y(0)) }}><span>0%</span></div>
        <div className="imp-lbl" style={{ top: pc(y(stats.avg)) }}>avg ±{stats.avg.toFixed(2)}%</div>
        {pts.map((v, i) => {
          if (v == null) return null;
          const up = v >= 0;
          const y0 = y(0), yv = y(v);
          return (
            <div key={i} className={`imp-col ${up ? "is-up" : "is-dn"}`} data-cur={cur === i ? "1" : undefined} style={{ left: `${(x(i) / W) * 100}%` }}>
              <i className="imp-stem" style={{ top: pc(Math.min(y0, yv)), height: pc(Math.abs(yv - y0)), animationDelay: `${i * 45}ms` }} />
              <i className="imp-dot" style={{ top: pc(yv) }} />
            </div>
          );
        })}
        <div className="imp-hit">
          {rows.map((r, i) => <span key={r.t} onMouseEnter={() => setHov(i)} onFocus={() => setHov(i)} onClick={() => setHov(i)} tabIndex={0} />)}
        </div>
        <div className="imp-x">{rows.map((r) => <span key={r.t}>{day(r.t)}</span>)}</div>
        {cur != null && (
          <div className="imp-tip" style={{ left: `${Math.min(86, Math.max(14, (x(cur) / W) * 100))}%` }}>
            <b className={(pts[cur] as number) >= 0 ? "is-up" : "is-dn"}>{pct(pts[cur] as number)}</b>
            <span>{day(rows[cur].t)} · range {rows[cur].r.toFixed(2)}%</span>
          </div>
        )}
      </div>
      <div className="imp-stats">
        <div><span>Average move</span><b>{stats.avg.toFixed(2)}%</b></div>
        <div><span>Biggest</span><b className={stats.biggest >= 0 ? "is-up" : "is-dn"}>{pct(stats.biggest)}</b></div>
        <div>
          <span>Up / Down</span><b>{stats.up} / {stats.down}</b>
          <em className="imp-ud" aria-hidden><i style={{ width: `${(stats.up / total) * 100}%` }} /></em>
        </div>
        <div><span>Avg 15 min range</span><b>{stats.range.toFixed(2)}%</b></div>
      </div>
    </>
  );
}

const CSS = `
.imp{padding:6px 20px 22px;border-top:1px solid var(--line);animation:imp-in .32s cubic-bezier(.2,.8,.2,1) both}
@keyframes imp-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.imp-note{display:flex;align-items:center;gap:10px;padding:18px 0 6px;font-size:12px;color:var(--dim)}
.imp-pulse{width:6px;height:6px;border-radius:99px;background:rgba(var(--tint-rgb),.4);animation:imp-p 1.1s ease-in-out infinite}
@keyframes imp-p{50%{opacity:.25}}
.imp-top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px 24px;padding:18px 0 14px;flex-wrap:wrap}
.imp-t{display:flex;flex-direction:column;gap:4px;min-width:0}
.imp-t b{font-size:15px;font-weight:600;letter-spacing:-.015em}
.imp-t span{font-size:11px;color:var(--dim)}
.imp-ctl{display:flex;flex-direction:column;gap:7px}
.imp-eyebrow{font-size:9px;letter-spacing:.2em;text-transform:uppercase;color:var(--dim)}
.imp-tabs{position:relative;display:grid;grid-template-columns:repeat(4,1fr);padding:3px;border:1px solid var(--line);border-radius:12px;background:rgba(var(--tint-rgb),.025);min-width:248px}
.imp-thumb{position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px) / 4);border-radius:9px;background:rgba(var(--tint-rgb),.1);box-shadow:inset 0 0 0 1px rgba(var(--tint-rgb),.12);transform:translateX(calc(var(--i,0) * 100%));transition:transform .45s cubic-bezier(.2,.8,.2,1)}
.imp-tabs button{position:relative;z-index:1;min-height:30px;padding:0 8px;border:0;background:transparent;border-radius:9px;font-size:10.5px;letter-spacing:.04em;font-variant-numeric:tabular-nums;color:var(--dim);cursor:pointer;transition:color .25s}
.imp-tabs button:hover{color:var(--foreground)}
.imp-tabs button.is-on{color:var(--foreground)}
.imp-chart{position:relative;height:168px;margin:6px 0 0}
.imp-band{position:absolute;left:0;right:0;border-block:1px dashed rgba(var(--tint-rgb),.16);background:linear-gradient(180deg,rgba(var(--tint-rgb),.035),rgba(var(--tint-rgb),.012));transition:top .5s cubic-bezier(.2,.8,.2,1),height .5s cubic-bezier(.2,.8,.2,1)}
.imp-zero{position:absolute;left:0;right:0;height:0;border-top:1px solid rgba(var(--tint-rgb),.3);transition:top .5s cubic-bezier(.2,.8,.2,1)}
.imp-zero span{position:absolute;left:0;top:3px;font-size:9px;letter-spacing:.08em;color:var(--dim)}
.imp-lbl{position:absolute;right:0;transform:translateY(-135%);font-size:9px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);pointer-events:none;transition:top .5s cubic-bezier(.2,.8,.2,1)}
.imp-col{position:absolute;top:0;bottom:24px;width:0;transition:opacity .25s}
.imp-chart:has(.imp-col[data-cur]) .imp-col:not([data-cur]){opacity:.35}
.imp-stem{position:absolute;left:-1px;width:2px;border-radius:2px;transition:top .55s cubic-bezier(.2,.8,.2,1),height .55s cubic-bezier(.2,.8,.2,1);animation:imp-grow .8s cubic-bezier(.2,.8,.2,1) both}
.imp-col.is-up .imp-stem{background:linear-gradient(0deg,rgba(var(--theme-metric-rgb),.12),rgb(var(--theme-metric-rgb)));transform-origin:50% 100%}
.imp-col.is-dn .imp-stem{background:linear-gradient(180deg,rgba(var(--theme-neg-rgb),.12),rgb(var(--theme-neg-rgb)));transform-origin:50% 0}
@keyframes imp-grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.imp-dot{position:absolute;left:0;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:99px;transition:top .55s cubic-bezier(.2,.8,.2,1),transform .2s}
.imp-col.is-up .imp-dot{background:rgb(var(--theme-metric-rgb));box-shadow:0 0 0 4px rgba(var(--theme-metric-rgb),.14),0 0 14px rgba(var(--theme-metric-rgb),.45)}
.imp-col.is-dn .imp-dot{background:rgb(var(--theme-neg-rgb));box-shadow:0 0 0 4px rgba(var(--theme-neg-rgb),.14),0 0 14px rgba(var(--theme-neg-rgb),.45)}
.imp-col[data-cur] .imp-dot{transform:scale(1.35)}
.imp-hit{position:absolute;inset:0 0 24px;display:flex}
.imp-hit span{flex:1;outline:none;cursor:crosshair}
.imp-x{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;font-size:9.5px;color:var(--dim);font-variant-numeric:tabular-nums}
.imp-tip{position:absolute;top:-8px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:1px;padding:6px 11px;border:1px solid var(--line);border-radius:11px;background:var(--card,#0b0b0c);box-shadow:0 10px 30px -10px rgba(0,0,0,.6);pointer-events:none;white-space:nowrap;z-index:2}
.imp-tip b{font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.imp-tip span{font-size:9.5px;color:var(--dim)}
.imp-tip .is-up,.imp-stats .is-up{color:rgb(var(--theme-metric-rgb))}
.imp-tip .is-dn,.imp-stats .is-dn{color:rgb(var(--theme-neg-rgb))}
.imp-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:18px;border-top:1px solid var(--line)}
.imp-stats>div{padding:14px 14px 0 0}
.imp-stats>div+div{padding-left:16px;border-left:1px solid var(--line)}
.imp-stats span{display:block;font-size:9px;letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}
.imp-stats b{display:block;margin-top:6px;font-size:18px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.imp-ud{display:block;height:3px;margin-top:9px;border-radius:3px;background:rgb(var(--theme-neg-rgb));overflow:hidden}
.imp-ud i{display:block;height:100%;background:rgb(var(--theme-metric-rgb));transition:width .55s cubic-bezier(.2,.8,.2,1)}
@media (max-width:640px){
  .imp{padding:6px 16px 20px}
  .imp-top{align-items:stretch}
  .imp-ctl{width:100%}
  .imp-tabs{min-width:0;width:100%}
  .imp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .imp-stats>div:nth-child(3){padding-left:0;border-left:0}
  .imp-stats>div:nth-child(n+3){margin-top:14px;border-top:1px solid var(--line)}
  .imp-x span:nth-child(even){visibility:hidden}
}
@media (prefers-reduced-motion:reduce){.imp-stem{animation:none}.imp-thumb,.imp-band,.imp-zero,.imp-lbl,.imp-stem,.imp-dot{transition:none}}
`;
