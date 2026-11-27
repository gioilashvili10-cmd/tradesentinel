import { useEffect, useMemo, useState } from "react";
import { monotonePath } from "@/lib/chart-path";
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
  const line = monotonePath(pts.flatMap((v, i) => (v == null ? [] : [{ x: x(i), y: y(v) }])));
  const cur = hov != null && pts[hov] != null ? hov : null;

  return (
    <>
      <div className="imp-top">
        <div className="imp-t"><b>{label}</b><span>Nasdaq (MNQ) after the last {rows.length} releases</span></div>
        <div className="imp-tabs" role="tablist" aria-label="Time after release">
          {HORIZONS.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={h === i} className={h === i ? "is-on" : ""} onClick={() => setH(i)}>{HLABEL[i]}</button>
          ))}
        </div>
      </div>
      <div className="imp-chart" onMouseLeave={() => setHov(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="imp-svg" role="img" aria-label={`Move ${HLABEL[h]} after each release`}>
          <line x1={PL} x2={W - PR} y1={y(0)} y2={y(0)} className="imp-zero" />
          <line x1={PL} x2={W - PR} y1={y(stats.avg)} y2={y(stats.avg)} className="imp-avg" />
          <line x1={PL} x2={W - PR} y1={y(-stats.avg)} y2={y(-stats.avg)} className="imp-avg" />
          {line && <path d={line} className="imp-line" fill="none" vectorEffect="non-scaling-stroke" />}
          {cur != null && <line x1={x(cur)} x2={x(cur)} y1={PT - 6} y2={H - PB + 4} className="imp-cross" />}
        </svg>
        <div className="imp-dots" aria-hidden>
          {pts.map((v, i) => v == null ? null : (
            <i key={i} className={v >= 0 ? "is-up" : "is-dn"} data-cur={cur === i ? "1" : undefined} style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(v) / H) * 100}%` }} />
          ))}
        </div>
        <div className="imp-lbl" style={{ top: `${(y(stats.avg) / H) * 100}%` }}>avg ±{stats.avg.toFixed(2)}%</div>
        <div className="imp-hit">
          {rows.map((r, i) => <span key={r.t} onMouseEnter={() => setHov(i)} onFocus={() => setHov(i)} tabIndex={0} />)}
        </div>
        <div className="imp-x">{rows.map((r) => <span key={r.t}>{day(r.t)}</span>)}</div>
        {cur != null && (
          <div className="imp-tip" style={{ left: `${Math.min(88, Math.max(12, (x(cur) / W) * 100))}%` }}>
            <b className={(pts[cur] as number) >= 0 ? "is-up" : "is-dn"}>{pct(pts[cur] as number)}</b>
            <span>{day(rows[cur].t)} · range {rows[cur].r.toFixed(2)}%</span>
          </div>
        )}
      </div>
      <div className="imp-stats">
        <div><span>Average move</span><b>{stats.avg.toFixed(2)}%</b></div>
        <div><span>Biggest</span><b className={stats.biggest >= 0 ? "is-up" : "is-dn"}>{pct(stats.biggest)}</b></div>
        <div><span>Up / Down</span><b>{stats.up} / {stats.down}</b></div>
        <div><span>Avg first 15 min range</span><b>{stats.range.toFixed(2)}%</b></div>
      </div>
    </>
  );
}

const CSS = `
.imp{padding:6px 20px 20px;border-top:1px solid var(--line);animation:imp-in .28s ease both}
@keyframes imp-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.imp-note{display:flex;align-items:center;gap:10px;padding:18px 0 6px;font-size:12px;color:var(--dim)}
.imp-pulse{width:6px;height:6px;border-radius:99px;background:rgba(var(--tint-rgb),.4);animation:imp-p 1.1s ease-in-out infinite}
@keyframes imp-p{50%{opacity:.25}}
.imp-top{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 0 10px;flex-wrap:wrap}
.imp-t b{font-size:13px;font-weight:600;letter-spacing:-.01em;margin-right:10px}
.imp-t span{font-size:11px;color:var(--dim)}
.imp-tabs{display:flex;gap:2px;padding:2px;border:1px solid var(--line);border-radius:99px}
.imp-tabs button{padding:4px 11px;border-radius:99px;font-size:10.5px;letter-spacing:.04em;color:var(--dim);background:transparent;border:0;cursor:pointer;transition:background .15s,color .15s}
.imp-tabs button.is-on{background:rgba(var(--tint-rgb),.1);color:var(--foreground)}
.imp-chart{position:relative;height:150px;margin:2px 0 0}
.imp-svg{position:absolute;inset:0;width:100%;height:150px;overflow:visible}
.imp-zero{stroke:rgba(var(--tint-rgb),.22);stroke-width:1;vector-effect:non-scaling-stroke}
.imp-avg{stroke:rgba(var(--tint-rgb),.13);stroke-width:1;stroke-dasharray:3 4;vector-effect:non-scaling-stroke}
.imp-line{stroke:rgba(var(--tint-rgb),.55);stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.imp-cross{stroke:rgba(var(--tint-rgb),.2);stroke-width:1;vector-effect:non-scaling-stroke}
.imp-dots i{position:absolute;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:99px;transition:transform .15s}
.imp-dots i.is-up{background:rgb(var(--theme-metric-rgb))}
.imp-dots i.is-dn{background:rgb(var(--theme-neg-rgb))}
.imp-dots i[data-cur]{transform:scale(1.5)}
.imp-lbl{position:absolute;right:0;transform:translateY(-130%);font-size:9.5px;letter-spacing:.06em;color:var(--dim);pointer-events:none}
.imp-hit{position:absolute;inset:0 0 24px;display:flex}
.imp-hit span{flex:1;outline:none}
.imp-x{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;font-size:9.5px;color:var(--dim);font-variant-numeric:tabular-nums}
.imp-tip{position:absolute;top:-6px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 9px;border:1px solid var(--line);border-radius:10px;background:var(--card, #0b0b0c);pointer-events:none;white-space:nowrap}
.imp-tip b{font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums}
.imp-tip span{font-size:9.5px;color:var(--dim)}
.imp-tip .is-up,.imp-stats .is-up{color:rgb(var(--theme-metric-rgb))}
.imp-tip .is-dn,.imp-stats .is-dn{color:rgb(var(--theme-neg-rgb))}
.imp-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.imp-stats span{display:block;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.imp-stats b{display:block;margin-top:5px;font-size:15px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
@media (max-width:560px){.imp{padding:6px 14px 18px}.imp-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.imp-x span:nth-child(even){visibility:hidden}}
`;
