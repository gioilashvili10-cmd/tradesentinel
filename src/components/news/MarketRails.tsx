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

function Rail({ title, ids, extra, sortByMove }: { title: string; ids: string[]; extra?: React.ReactNode; sortByMove?: boolean }) {
  const { quotes, status, at } = useMarkets();
  const list = ids.map((id) => quotes.find((q) => q.id === id)).filter((q): q is Quote => !!q);
  if (sortByMove) list.sort((a, b) => b.chg - a.chg);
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
const MEGACAPS = ["nvda", "aapl", "msft", "amzn", "meta", "googl", "tsla"];

/** One segment per megacap, lit up or down: how broad the move in the Nasdaq leaders really is. */
function Breadth() {
  const { quotes } = useMarkets();
  const list = MEGACAPS.map((id) => quotes.find((q) => q.id === id)).filter((q): q is Quote => !!q);
  if (list.length < 3) return null;
  const up = list.filter((q) => sign(q.chg) > 0).length;
  const sorted = [...list].sort((a, b) => b.chg - a.chg);
  return (
    <div className="mk-breadth" title="Megacaps up vs down">
      <div className="mk-bsegs" aria-hidden>{sorted.map((q) => <i key={q.id} className={tone(sign(q.chg))} />)}</div>
      <p className="mk-foot">{up} of {list.length} up · led by {sorted[0].label}</p>
    </div>
  );
}

export const StocksRail = () => <Rail title="Megacaps" ids={MEGACAPS} sortByMove extra={<Breadth />} />;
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
      const inDay = events.filter((e) => !e.holiday && e.ts >= a && e.ts < b);
      days.push({ label: d.toLocaleDateString("en-US", { weekday: "short" }), today: i === 0, hi: inDay.filter((e) => e.impact === "High").length, all: inDay.length, start: a });
    }
    const ahead = events.filter((e) => !e.holiday && e.impact === "High" && e.ts > now && e.ts < (days[days.length - 1]?.start ?? 0) + 86400000).length;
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
const ETF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
const WDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/** Weekday and minutes-since-midnight in New York (daylight saving handled by Intl). */
function et(ts: number) {
  const p = ETF.formatToParts(ts);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "0";
  return { wd: WDAY[g("weekday")] ?? 0, mins: (Number(g("hour")) % 24) * 60 + Number(g("minute")) };
}

/** The windows traded, in New York time (so daylight saving moves them for you): Asia is the evening before the NY date. */
const WINDOWS = [
  { id: "asia", name: "Asia", from: 20 * 60, to: 24 * 60, days: [0, 1, 2, 3, 4] },
  { id: "london", name: "London", from: 2 * 60, to: 5 * 60, days: [1, 2, 3, 4, 5] },
  { id: "nyam", name: "NY AM", from: 8 * 60 + 30, to: 11 * 60, days: [1, 2, 3, 4, 5] },
  { id: "nypm", name: "NY PM", from: 13 * 60 + 30, to: 16 * 60, days: [1, 2, 3, 4, 5] },
] as const;
const span = (m: number) => {
  const h = Math.floor(m / 60), mm = m % 60;
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h > 0 ? `${h}h ${String(mm).padStart(2, "0")}m` : `${mm}m`;
};
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
function windowState(w: (typeof WINDOWS)[number], at: number) {
  const z = et(at);
  if ((w.days as readonly number[]).includes(z.wd) && z.mins >= w.from && z.mins < w.to) return { open: true as const, left: w.to - z.mins, done: (z.mins - w.from) / (w.to - w.from) };
  for (let d = 0; d < 8; d++) {
    if (!(w.days as readonly number[]).includes((z.wd + d) % 7)) continue;
    if (d === 0 && z.mins >= w.from) continue;
    return { open: false as const, left: d * 1440 + w.from - z.mins, done: 0 };
  }
  return { open: false as const, left: 0, done: 0 };
}
/** The same clock time in the viewer's own zone (New York minutes → local "HH:MM"). */
function localAt(etMins: number, at: number) {
  const ts = at + (etMins - et(at).mins) * 60_000;
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Asia / London / NY AM / NY PM at a glance: open or closed, and how long until it flips. */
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
        {WINDOWS.map((w) => {
          const st = windowState(w, at);
          return (
            <li key={w.id} className={`mk-ses ${st.open ? "is-open" : ""}`}>
              <div className="mk-ses-top">
                <i aria-hidden />
                <b>{w.name}</b>
                <span>{st.open ? `closes in ${span(st.left)}` : `opens in ${span(st.left)}`}</span>
              </div>
              <div className="mk-ses-sub">{hhmm(w.from)}–{hhmm(w.to)} NY · {localAt(w.from, at)}–{localAt(w.to, at)} here</div>
              <div className="mk-ses-bar" aria-hidden><span style={{ width: `${Math.round(st.done * 100)}%` }} /></div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MarketStyles() {
  return (
    <style>{`
      .mk-sec{padding:0 0 1.625rem}
      .mk-h{display:flex;align-items:center;justify-content:space-between;padding:0 0 0.75rem;font-size:0.65625rem;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:var(--dim)}
      .mk-h i{width:0.3125rem;height:0.3125rem;border-radius:6.1875rem;background:rgba(var(--tint-rgb),.25)}
      .mk-h i.is-live{background:rgb(var(--theme-metric-rgb));box-shadow:0 0 0.5rem rgba(var(--theme-metric-rgb),calc(.7*var(--glow)))}
      .mk-list{list-style:none;margin:0;padding:0}
      .mk-row{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 4rem auto;align-items:center;column-gap:0.625rem;padding:0.8125rem 0 0.9375rem;border-top:1px solid var(--line)}
      .mk-id{min-width:0}
      .mk-id b{display:block;font-size:0.75rem;font-weight:600;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mk-id span{display:block;margin-top:2px;font-size:0.625rem;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .mk-val{text-align:right}
      .mk-val b{display:block;font-size:0.875rem;font-weight:600;letter-spacing:-.01em;font-variant-numeric:tabular-nums;line-height:1.1;color:var(--mute)}
      .mk-val b small{margin-left:1px;font-size:0.625rem;font-weight:500;opacity:.7}
      .mk-val.is-up b{color:rgb(var(--theme-metric-rgb))}
      .mk-val.is-dn b{color:rgb(var(--theme-neg-rgb))}
      .mk-px{display:block;margin-top:0.25rem;font-size:0.65625rem;color:var(--dim);font-variant-numeric:tabular-nums}
      .mk-spark{width:4rem;height:1.625rem;flex:none;overflow:visible}
      .mk-base{stroke:rgba(var(--tint-rgb),.16);stroke-width:1;stroke-dasharray:2 3}
      .mk-line{stroke:rgba(var(--tint-rgb),.5);stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}
      .mk-dot{fill:rgba(var(--tint-rgb),.7)}
      .mk-spark.is-up .mk-line{stroke:rgba(var(--theme-metric-rgb),.85)}.mk-spark.is-up .mk-dot{fill:rgb(var(--theme-metric-rgb))}
      .mk-spark.is-dn .mk-line{stroke:rgba(var(--theme-neg-rgb),.85)}.mk-spark.is-dn .mk-dot{fill:rgb(var(--theme-neg-rgb))}
      .mk-range{position:absolute;left:0;right:0;bottom:0.4375rem;height:1px;background:linear-gradient(90deg,transparent,rgba(var(--tint-rgb),.1) 12%,rgba(var(--tint-rgb),.1) 88%,transparent);opacity:0;transition:opacity .2s}
      .mk-range i{position:absolute;top:-2px;width:0.3125rem;height:0.3125rem;margin-left:-2px;border-radius:6.1875rem;background:rgb(var(--theme-ui-rgb))}
      .mk-row:hover .mk-range{opacity:1}
      .mk-ses{padding:0.875rem 0 0.9375rem;border-top:1px solid var(--line)}
      .mk-ses-top{display:flex;align-items:center;gap:0.5625rem}
      .mk-ses-top i{width:0.3125rem;height:0.3125rem;border-radius:6.1875rem;background:rgba(var(--tint-rgb),.22)}
      .mk-ses.is-open .mk-ses-top i{background:rgb(var(--theme-metric-rgb));box-shadow:0 0 0.5rem rgba(var(--theme-metric-rgb),calc(.7*var(--glow)))}
      .mk-ses-top b{font-size:0.8125rem;font-weight:600;letter-spacing:.01em}
      .mk-ses:not(.is-open) .mk-ses-top b{color:var(--mute)}
      .mk-ses-top span{margin-left:auto;font-size:0.65625rem;color:var(--dim);font-variant-numeric:tabular-nums}
      .mk-ses-sub{margin:0.4375rem 0 0 0.875rem;font-size:0.65625rem;letter-spacing:.01em;color:var(--dim);font-variant-numeric:tabular-nums}
      .mk-ses-bar{height:2px;margin-top:0.625rem;border-radius:6.1875rem;background:var(--line);overflow:hidden}
      .mk-ses-bar span{display:block;height:100%;border-radius:6.1875rem;background:rgba(var(--theme-metric-rgb),.8)}
      .mk-breadth{margin-top:0.875rem}.mk-bsegs{display:flex;gap:0.1875rem;margin-bottom:0.5rem}.mk-bsegs i{flex:1;height:0.1875rem;border-radius:2px;background:rgba(255,255,255,.14)}.mk-bsegs i.is-up{background:rgb(var(--theme-metric-rgb))}.mk-bsegs i.is-dn{background:rgb(var(--theme-neg-rgb))}
      .mk-foot{margin:2px 0 0;font-size:0.65625rem;color:var(--dim);letter-spacing:.02em}
      .mk-empty{margin:0;padding:0.875rem 0;font-size:0.75rem;color:var(--dim)}
      .mk-big{display:flex;align-items:baseline;gap:0.625rem;padding:2px 0 1rem}
      .mk-big b{font-size:2.125rem;font-weight:600;letter-spacing:-.03em;line-height:1;font-variant-numeric:tabular-nums}
      .mk-big em{font-style:normal;font-size:0.75rem;color:var(--mute)}
      .mk-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:0.5rem;height:4.625rem;align-items:end}
      .mk-bars>div{display:flex;flex-direction:column;align-items:center;gap:0.4375rem;height:100%;justify-content:flex-end}
      .mk-bar{display:flex;align-items:flex-end;justify-content:center;width:100%;flex:1}
      .mk-bar i{display:block;width:100%;max-width:1.125rem;border-radius:0.3125rem;background:rgba(var(--theme-neg-rgb),.75)}
      .mk-bar i[data-zero]{background:rgba(var(--tint-rgb),.14)}
      .mk-bars .is-today .mk-bar i:not([data-zero]){background:rgb(var(--theme-neg-rgb));box-shadow:0 0 0.75rem rgba(var(--theme-neg-rgb),calc(.5*var(--glow)))}
      .mk-bars small{font-size:0.59375rem;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
      .mk-bars .is-today small{color:var(--foreground)}
      .mk-strip{display:flex;justify-content:space-between;gap:0.5rem;margin:0 0 1rem;padding:0.6875rem 0.25rem;list-style:none;border-block:1px solid var(--line)}
      .mk-strip li{display:flex;align-items:baseline;gap:0.5rem;font-size:0.75rem;color:var(--mute)}
      .mk-strip b{font-size:0.6875rem;font-weight:600;letter-spacing:.08em;color:var(--dim)}
      .mk-strip span{font-weight:600;font-variant-numeric:tabular-nums}
      .mk-strip li.is-up span{color:rgb(var(--theme-metric-rgb))}.mk-strip li.is-dn span{color:rgb(var(--theme-neg-rgb))}
    `}</style>
  );
}
