import { useEffect, useMemo, useState } from "react";
import { monotonePath } from "@/lib/chart-path";
import { useMarkets } from "@/lib/news-store";
import type { NewsEvent, Quote } from "@/lib/news.functions";

const MINUS = "−";
const group = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const sign = (n: number) => (n > 0.0049 ? 1 : n < -0.0049 ? -1 : 0);
const pctText = (n: number) => `${n > 0.0049 ? "+" : n < -0.0049 ? MINUS : ""}${Math.abs(n).toFixed(2)}`;
const priceText = (q: Quote) => (q.kind === "yield" ? `${q.price.toFixed(3)}%` : group(q.price, q.price >= 1000 ? 2 : 2));
const tone = (s: number) => (s > 0 ? "is-up" : s < 0 ? "is-dn" : "");

/** Intraday line with the previous close as a faint dashed reference, so "above / below yesterday" reads at a glance. */
function Spark({ q }: { q: Quote }) {
  const W = 64, H = 26, P = 2;
  const d = useMemo(() => {
    const v = q.spark;
    if (v.length < 2) return null;
    const lo = Math.min(...v, q.prev), hi = Math.max(...v, q.prev);
    const span = hi - lo || 1;
    const y = (n: number) => P + (1 - (n - lo) / span) * (H - P * 2);
    const pts = v.map((n, i) => ({ x: P + (i / (v.length - 1)) * (W - P * 2), y: y(n) }));
    return { path: monotonePath(pts), base: y(q.prev), end: pts[pts.length - 1] };
  }, [q.spark, q.prev]);
  if (!d) return <span className="mk-spark" />;
  return (
    <svg className={`mk-spark ${tone(sign(q.chg))}`} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <line x1={P} x2={W - P} y1={d.base} y2={d.base} className="mk-base" />
      <path d={d.path} className="mk-line" fill="none" />
      <circle cx={d.end.x} cy={d.end.y} r={1.9} className="mk-dot" />
    </svg>
  );
}

function Row({ q }: { q: Quote }) {
  const s = sign(q.chg);
  const range = q.hi > q.lo ? Math.min(1, Math.max(0, (q.price - q.lo) / (q.hi - q.lo))) : 0.5;
  return (
    <li className="mk-row" title={`${q.name} · day range ${group(q.lo, 2)} – ${group(q.hi, 2)}`}>
      <div className="mk-id">
        <b>{q.label}</b>
        <span>{q.name}</span>
      </div>
      <Spark q={q} />
      <div className={`mk-val ${tone(s)}`}>
        <b>
          <span>{q.kind === "yield" ? `${q.chg > 0.049 ? "+" : q.chg < -0.049 ? MINUS : ""}${Math.abs(q.chg).toFixed(1)}` : pctText(q.chg)}</span>
          <small>{q.kind === "yield" ? "bp" : "%"}</small>
        </b>
        <span className="mk-px">{priceText(q)}</span>
      </div>
      <div className="mk-range" aria-hidden><i style={{ left: `${range * 100}%` }} /></div>
    </li>
  );
}

function Rail({ title, ids, extra }: { title: string; ids: string[]; extra?: React.ReactNode }) {
  const { quotes, status, at } = useMarkets();
  const list = ids.map((id) => quotes.find((q) => q.id === id)).filter((q): q is Quote => !!q);
  const newest = Math.max(0, ...list.map((q) => q.ts));
  const live = newest > 0 && Date.now() - newest < 20 * 60_000;
  return (
    <section className="mk-sec">
      <header className="mk-h">
        <span>{title}</span>
        <i className={live ? "is-live" : ""} title={live ? "Live" : "Market closed or delayed"} />
      </header>
      {list.length ? (
        <ul className="mk-list">{list.map((q) => <Row key={q.id} q={q} />)}</ul>
      ) : (
        <p className="mk-empty">{status === "error" ? "Quotes unavailable right now." : "Loading…"}</p>
      )}
      {list.length > 0 && at > 0 && <p className="mk-foot">vs previous close</p>}
      {extra}
    </section>
  );
}

export const FuturesRail = () => <Rail title="Futures" ids={["nq", "es", "ym", "rty"]} />;
export const MacroRail = () => <Rail title="Macro" ids={["vix", "dxy", "tnx", "gold"]} />;

/** One quiet line for screens too narrow for the side rails. */
export function MarketStrip() {
  const { quotes } = useMarkets();
  const list = ["nq", "es", "ym", "rty"].map((id) => quotes.find((q) => q.id === id)).filter((q): q is Quote => !!q);
  if (!list.length) return null;
  return (
    <ul className="mk-strip" aria-label="Index futures, change on the day">
      {list.map((q) => (
        <li key={q.id} className={tone(sign(q.chg))}>
          <b>{q.label}</b>
          <span><span>{pctText(q.chg)}</span>%</span>
        </li>
      ))}
    </ul>
  );
}

/** How loaded the coming days are: one bar per trading day, height = number of high-impact releases. */
export function WeekLoad({ events, now }: { events: NewsEvent[]; now: number }) {
  const data = useMemo(() => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const days: { label: string; today: boolean; hi: number; all: number; start: number }[] = [];
    for (let i = 0; days.length < 5 && i < 9; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      const a = d.getTime();
      const b = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      const inDay = events.filter((e) => e.ts >= a && e.ts < b);
      days.push({ label: d.toLocaleDateString("en-US", { weekday: "short" }), today: i === 0, hi: inDay.filter((e) => e.impact === "High").length, all: inDay.length, start: a });
    }
    const ahead = events.filter((e) => e.impact === "High" && e.ts > now && e.ts < (days[days.length - 1]?.start ?? 0) + 86400000).length;
    const busiest = days.reduce<(typeof days)[number] | null>((m, d) => (d.hi > (m?.hi ?? 0) ? d : m), null);
    return { days, ahead, busiest, max: Math.max(1, ...days.map((d) => d.hi)) };
  }, [events, now]);
  if (!events.length) return null;
  return (
    <section className="mk-sec">
      <header className="mk-h"><span>Ahead</span></header>
      <div className="mk-big">
        <b><span>{data.ahead}</span></b>
        <em>high-impact {data.ahead === 1 ? "release" : "releases"}</em>
      </div>
      <div className="mk-bars" role="img" aria-label="High-impact releases per day">
        {data.days.map((d) => (
          <div key={d.start} className={d.today ? "is-today" : ""} title={`${d.hi} high-impact · ${d.all} total`}>
            <span className="mk-bar"><i style={{ height: `${d.hi ? 14 + (d.hi / data.max) * 86 : 6}%` }} data-zero={d.hi === 0 || undefined} /></span>
            <small>{d.label}</small>
          </div>
        ))}
      </div>
      {data.busiest && data.busiest.hi > 0 && <p className="mk-foot">Busiest · {data.busiest.label} ({data.busiest.hi})</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ trading sessions */
const SESSIONS = [
  { id: "tokyo", name: "Tokyo", tz: "Asia/Tokyo", open: 9 * 60, close: 15 * 60 },
  { id: "london", name: "London", tz: "Europe/London", open: 8 * 60, close: 16 * 60 + 30 },
  { id: "ny", name: "New York", tz: "America/New_York", open: 9 * 60 + 30, close: 16 * 60 },
] as const;
const WD: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };

/** Local weekday + minutes since midnight in a time zone (DST-correct, no tables). */
function zoned(tz: string, at: number) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { wd: WD[get("weekday")] ?? 1, mins: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}
const span = (m: number) => {
  const h = Math.floor(m / 60), mm = m % 60;
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h > 0 ? `${h}h ${String(mm).padStart(2, "0")}m` : `${mm}m`;
};
function sessionState(s: (typeof SESSIONS)[number], at: number) {
  const z = zoned(s.tz, at);
  const weekday = z.wd >= 1 && z.wd <= 5;
  if (weekday && z.mins >= s.open && z.mins < s.close) return { open: true as const, left: s.close - z.mins, done: (z.mins - s.open) / (s.close - s.open) };
  for (let d = 0; d < 8; d++) {
    const wd = (z.wd + d) % 7;
    if (wd < 1 || wd > 5) continue;
    if (d === 0 && z.mins >= s.open) continue;
    return { open: false as const, left: d * 1440 + s.open - z.mins, done: 0 };
  }
  return { open: false as const, left: 0, done: 0 };
}

/** Tokyo / London / New York at a glance: open or closed, and how long until it flips. */
export function SessionsRail() {
  const [at, setAt] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAt(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <section className="mk-sec">
      <header className="mk-h"><span>Sessions</span></header>
      <ul className="mk-list">
        {SESSIONS.map((s) => {
          const st = sessionState(s, at);
          return (
            <li key={s.id} className={`mk-ses ${st.open ? "is-open" : ""}`}>
              <div className="mk-ses-top">
                <i aria-hidden />
                <b>{s.name}</b>
                <span>{st.open ? `closes in ${span(st.left)}` : `opens in ${span(st.left)}`}</span>
              </div>
              <div className="mk-ses-bar" aria-hidden><span style={{ width: `${Math.round(st.done * 100)}%` }} /></div>
            </li>
          );
        })}
      </ul>
      <p className="mk-foot">Cash-market hours, your clock</p>
    </section>
  );
}

export function MarketStyles() {
  return (
    <style>{`
      .mk-sec{padding:0 0 26px}
      .mk-h{display:flex;align-items:center;justify-content:space-between;padding:0 0 12px;font-size:10.5px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:var(--dim)}
      .mk-h i{width:5px;height:5px;border-radius:99px;background:rgba(var(--tint-rgb),.25)}
      .mk-h i.is-live{background:rgb(var(--theme-metric-rgb));box-shadow:0 0 8px rgba(var(--theme-metric-rgb),calc(.7*var(--glow)))}
      .mk-list{list-style:none;margin:0;padding:0}
      .mk-row{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 64px 80px;align-items:center;column-gap:12px;padding:15px 0 17px;border-top:1px solid var(--line)}
      .mk-id b{display:block;font-size:13px;font-weight:600;letter-spacing:.02em}
      .mk-id span{display:block;margin-top:3px;font-size:10.5px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mk-val{text-align:right}
      .mk-val b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums;line-height:1.1;color:var(--mute)}
      .mk-val b small{margin-left:1px;font-size:10px;font-weight:500;opacity:.7}
      .mk-val.is-up b{color:rgb(var(--theme-metric-rgb))}
      .mk-val.is-dn b{color:rgb(var(--theme-neg-rgb))}
      .mk-px{display:block;margin-top:4px;font-size:10.5px;color:var(--dim);font-variant-numeric:tabular-nums}
      .mk-spark{width:64px;height:26px;overflow:visible}
      .mk-base{stroke:rgba(var(--tint-rgb),.16);stroke-width:1;stroke-dasharray:2 3}
      .mk-line{stroke:rgba(var(--tint-rgb),.5);stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
      .mk-dot{fill:rgba(var(--tint-rgb),.7)}
      .mk-spark.is-up .mk-line{stroke:rgba(var(--theme-metric-rgb),.85)}.mk-spark.is-up .mk-dot{fill:rgb(var(--theme-metric-rgb))}
      .mk-spark.is-dn .mk-line{stroke:rgba(var(--theme-neg-rgb),.85)}.mk-spark.is-dn .mk-dot{fill:rgb(var(--theme-neg-rgb))}
      .mk-range{position:absolute;left:0;right:0;bottom:7px;height:1px;background:linear-gradient(90deg,transparent,rgba(var(--tint-rgb),.1) 12%,rgba(var(--tint-rgb),.1) 88%,transparent);opacity:0;transition:opacity .2s}
      .mk-range i{position:absolute;top:-2px;width:5px;height:5px;margin-left:-2px;border-radius:99px;background:rgb(var(--theme-ui-rgb))}
      .mk-row:hover .mk-range{opacity:1}
      .mk-ses{padding:14px 0 15px;border-top:1px solid var(--line)}
      .mk-ses-top{display:flex;align-items:center;gap:9px}
      .mk-ses-top i{width:5px;height:5px;border-radius:99px;background:rgba(var(--tint-rgb),.22)}
      .mk-ses.is-open .mk-ses-top i{background:rgb(var(--theme-metric-rgb));box-shadow:0 0 8px rgba(var(--theme-metric-rgb),calc(.7*var(--glow)))}
      .mk-ses-top b{font-size:13px;font-weight:600;letter-spacing:.01em}
      .mk-ses:not(.is-open) .mk-ses-top b{color:var(--mute)}
      .mk-ses-top span{margin-left:auto;font-size:10.5px;color:var(--dim);font-variant-numeric:tabular-nums}
      .mk-ses-bar{height:2px;margin-top:11px;border-radius:99px;background:var(--line);overflow:hidden}
      .mk-ses-bar span{display:block;height:100%;border-radius:99px;background:rgba(var(--theme-metric-rgb),.8)}
      .mk-foot{margin:2px 0 0;font-size:10.5px;color:var(--dim);letter-spacing:.02em}
      .mk-empty{margin:0;padding:14px 0;font-size:12px;color:var(--dim)}
      .mk-big{display:flex;align-items:baseline;gap:10px;padding:2px 0 16px}
      .mk-big b{font-size:34px;font-weight:600;letter-spacing:-.03em;line-height:1;font-variant-numeric:tabular-nums}
      .mk-big em{font-style:normal;font-size:12px;color:var(--mute)}
      .mk-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;height:74px;align-items:end}
      .mk-bars>div{display:flex;flex-direction:column;align-items:center;gap:7px;height:100%;justify-content:flex-end}
      .mk-bar{display:flex;align-items:flex-end;justify-content:center;width:100%;flex:1}
      .mk-bar i{display:block;width:100%;max-width:18px;border-radius:5px;background:rgba(var(--theme-neg-rgb),.75)}
      .mk-bar i[data-zero]{background:rgba(var(--tint-rgb),.14)}
      .mk-bars .is-today .mk-bar i:not([data-zero]){background:rgb(var(--theme-neg-rgb));box-shadow:0 0 12px rgba(var(--theme-neg-rgb),calc(.5*var(--glow)))}
      .mk-bars small{font-size:9.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
      .mk-bars .is-today small{color:var(--foreground)}
      .mk-strip{display:flex;justify-content:space-between;gap:8px;margin:0 0 16px;padding:11px 4px;list-style:none;border-block:1px solid var(--line)}
      .mk-strip li{display:flex;align-items:baseline;gap:8px;font-size:12px;color:var(--mute)}
      .mk-strip b{font-size:11px;font-weight:600;letter-spacing:.08em;color:var(--dim)}
      .mk-strip span{font-weight:600;font-variant-numeric:tabular-nums}
      .mk-strip li.is-up span{color:rgb(var(--theme-metric-rgb))}.mk-strip li.is-dn span{color:rgb(var(--theme-neg-rgb))}
    `}</style>
  );
}
