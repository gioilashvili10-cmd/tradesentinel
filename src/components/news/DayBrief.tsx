import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { LANE, briefFor, et, fmt12, keyDate, macroState, weekKeys, weekLine, type Brief } from "@/lib/news-brief";
import type { NewsEvent } from "@/lib/news.functions";
import { cn } from "@/lib/utils";

const pct = (m: number) => `${(((m - LANE.from) / (LANE.to - LANE.from)) * 100).toFixed(3)}%`;
const wpct = (a: number, b: number) => `${(((b - a) / (LANE.to - LANE.from)) * 100).toFixed(3)}%`;
const local = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
const span = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`);
const dayName = (key: string, o: Intl.DateTimeFormatOptions) => keyDate(key).toLocaleDateString("en-US", { timeZone: "UTC", ...o });

/** The "trading day plan": for each New York day, which windows are clean and which sit around a red-folder release. */
export function DayBrief({ events, status, now }: { events: NewsEvent[]; status: "idle" | "loading" | "ready" | "error"; now: number }) {
  const [off, setOff] = useState<0 | 1>(0);
  const [sel, setSel] = useState<string | null>(null);
  const today = et(now);
  const keys = useMemo(() => weekKeys(now, off), [now, off]);
  const briefs = useMemo(() => keys.map((k) => briefFor(events, k)), [events, keys]);
  const cur: Brief = briefs.find((b) => b.key === sel) ?? briefs.find((b) => b.key === today.key) ?? briefs[0];
  const isToday = cur.key === today.key;
  const mac = isToday ? macroState(now) : null;
  const ti = off === 0 ? keys.indexOf(today.key) : -1; // days before today in this week are dimmed

  if (!events.length && status !== "ready") {
    return <Card className="dashboard-widget nws-card nws-empty">{status === "error" ? "Couldn't load the calendar, so there is no brief yet. Try Refresh in a moment." : "Loading…"}</Card>;
  }

  // pins on the lane: one per minute (several releases at 8:30 read as one pin)
  const pins = [...new Map(cur.events.map((e) => [e.mins + (e.blocking ? "b" : "s"), e])).values()].map((e) => ({
    ...e,
    n: cur.events.filter((x) => x.mins === e.mins && x.blocking === e.blocking).length,
  }));
  const nowEt = isToday ? today.mins : -1;

  return (
    <div className="br">
      <BriefStyles />
      <div className="br-top">
        <div className="br-weeks" role="tablist" aria-label="Week">
          {([0, 1] as const).map((o) => (
            <button key={o} type="button" role="tab" aria-selected={off === o} onClick={() => { setOff(o); setSel(null); }}>
              {o === 0 ? "This week" : "Next week"}
            </button>
          ))}
        </div>
        <span className="br-clock">NY <b className="metric-num">{fmt12(today.mins)}</b></span>
      </div>

      <nav className="br-days" aria-label="Day">
        {briefs.map((b, i) => {
          const t = b.key === today.key;
          const past = ti > 0 && i < ti;
          return (
            <button key={b.key} type="button" aria-pressed={b.key === cur.key} onClick={() => setSel(b.key)} className={cn("br-day", b.key === cur.key && "is-on", t && "is-today", past && "is-past")}>
              <span className="br-day-n">{dayName(b.key, { weekday: "short" })}</span>
              <b className="metric-num">{dayName(b.key, { day: "numeric" })}</b>
              <i className={b.clean ? "is-clean" : "is-news"} aria-label={b.clean ? "Clean" : "Red-folder news"} />
            </button>
          );
        })}
      </nav>

      <Card className="dashboard-widget br-card">
        <div className="br-kicker">
          {dayName(cur.key, { weekday: "long", month: "short", day: "numeric" })}
          {isToday && <em>Today</em>}
        </div>
        <h2 className={cn("br-title", cur.clean ? "is-clean" : "is-news")}>
          <i aria-hidden />
          {cur.title}
        </h2>
        <p className="br-line">{cur.line}</p>

        {/* the plan, drawn: sessions as bands, shaded where a release makes the tape unreliable */}
        <div className="br-lane" role="img" aria-label={`Focus: ${cur.focus.join(", ") || "none"}. Caution: ${cur.caution.join(", ") || "none"}.`}>
          <div className="br-pins">
            {pins.map((p) => (
              <span key={p.id} className={cn("br-pin", !p.blocking && "is-soft")} style={{ left: pct(p.mins) }} title={`${p.title} · ${fmt12(p.mins)} NY · ${local(p.ts)} your time`}>
                <em>{fmt12(p.mins).replace(":00", "").replace(" ", "").toLowerCase()}{p.n > 1 ? ` ×${p.n}` : ""}</em>
                <i />
              </span>
            ))}
          </div>
          <div className="br-bars">
            {cur.zones.map(([a, b], i) => <span key={i} className="br-zone" style={{ left: pct(a), width: wpct(a, b) }} />)}
            {cur.segs.map(({ seg, caution }) => (
              <span key={seg.id} className={cn("br-seg", caution ? "is-caution" : "is-focus")} style={{ left: pct(seg.from), width: wpct(seg.from, seg.to) }} title={`${seg.group}${seg.part ? " " + seg.part : ""} · ${caution ? "caution" : "focus"}`} />
            ))}
            {nowEt >= LANE.from && nowEt <= LANE.to && <span className="br-now" style={{ left: pct(nowEt) }} />}
          </div>
          <div className="br-names">
            {([["London", 120, 300], ["NY AM", 510, 660], ["NY PM", 810, 960]] as const).map(([n, a, b]) => (
              <span key={n} style={{ left: pct(a), width: wpct(a, b) }}>{n}</span>
            ))}
          </div>
          <div className="br-axis" aria-hidden>
            {[2, 4, 6, 8, 10, 12, 14, 16].map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h).padStart(2, "0")}</span>)}
          </div>
        </div>

        <dl className="br-plan">
          <div className="is-focus"><dt><i />Focus</dt><dd>{cur.focus.length ? cur.focus.join(" · ") : "None. Let this one pass."}</dd></div>
          <div className="is-caution"><dt><i />Caution</dt><dd>{cur.caution.length ? cur.caution.join(" · ") : "Nothing blocked."}</dd></div>
        </dl>

        {cur.events.length > 0 && (
          <div className="br-cal">
            <div className="br-lab">Calendar · red folder</div>
            <ul>
              {cur.events.map((e) => (
                <li key={e.id}>
                  <span className="br-t metric-num">{fmt12(e.mins)}<small>NY</small></span>
                  <span className="br-n">{e.title}{!e.blocking && <em>speech</em>}</span>
                  <span className="br-l metric-num">{local(e.ts)}<small>you</small></span>
                </li>
              ))}
            </ul>
            <p className="br-tip">Wait 15–30 minutes after the release before looking for trades.</p>
          </div>
        )}

        {mac && (
          <div className="br-macro">
            <span className={cn("br-macro-dot", mac.live && "is-live")} aria-hidden />
            {mac.live
              ? <>Macro window is live, ends in <b className="metric-num">{span(mac.mins)}</b></>
              : <>Next macro window <b className="metric-num">{fmt12(mac.from % 1440)} – {fmt12(mac.to % 1440)}</b> NY, in <b className="metric-num">{span(mac.mins)}</b></>}
          </div>
        )}
      </Card>

      <section className="br-week">
        <div className="br-lab">Week ahead · {dayName(keys[0], { month: "short", day: "numeric" })} – {dayName(keys[4], { day: "numeric" })}</div>
        <ul>
          {briefs.map((b, i) => {
            const past = ti > 0 && i < ti;
            return (
              <li key={b.key}>
                <button type="button" onClick={() => { setSel(b.key); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={cn("br-wk", b.key === cur.key && "is-on", past && "is-past")}>
                  <i className={b.clean ? "is-clean" : "is-news"} aria-hidden />
                  <b>{dayName(b.key, { weekday: "short" })}</b>
                  <span>{weekLine(b)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="br-foot">Macro time = 10 minutes before through 10 minutes after each hour, e.g. 09:50 – 10:10 NY. Windows are New York time: London 02:00–05:00, NY AM 08:30–11:00, NY PM 13:30–16:00. A red-folder release (speeches excluded) puts the 4 hours before it and the 30 minutes after under caution.</p>
      </section>
    </div>
  );
}

function BriefStyles() {
  return (
    <style>{`
      .br{--ok:var(--theme-metric-rgb);--bad:var(--theme-neg-rgb)}
      .br-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
      .br-weeks{display:inline-flex;gap:2px;padding:3px;border-radius:999px;border:1px solid var(--line);background:var(--soft)}
      .br-weeks button{height:28px;padding:0 15px;border-radius:999px;font-size:12px;font-weight:500;color:var(--mute);transition:background .15s,color .15s}
      .br-weeks button:hover{color:var(--foreground)}
      .br-weeks button[aria-selected=true]{background:rgba(var(--tint-rgb),.13);color:var(--foreground)}
      .br-clock{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
      .br-clock b{margin-left:6px;font-size:12.5px;font-weight:600;letter-spacing:0;color:var(--mute)}

      .br-days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:14px}
      .br-day{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:12px 6px 13px;border-radius:16px;border:1px solid var(--line);background:transparent;color:var(--dim);transition:background .15s,border-color .15s,color .15s,opacity .15s}
      .br-day:hover{background:var(--soft);color:var(--foreground)}
      .br-day.is-on{color:var(--foreground);background:rgba(var(--tint-rgb),.06);border-color:rgba(var(--tint-rgb),.26)}
      .br-day.is-past:not(.is-on){opacity:.5}
      .br-day-n{font-size:9.5px;letter-spacing:.17em;text-transform:uppercase}
      .br-day.is-today .br-day-n{color:rgb(var(--theme-ui-rgb))}
      .br-day b{font-size:21px;font-weight:500;line-height:1;color:inherit}
      .br-day i,.br-wk i{display:block;width:6px;height:6px;border-radius:99px}
      .br i.is-clean{background:rgb(var(--ok));box-shadow:0 0 8px rgba(var(--ok),calc(.6*var(--glow)))}
      .br i.is-news{background:rgb(var(--bad));box-shadow:0 0 8px rgba(var(--bad),calc(.6*var(--glow)))}

      .br-card{position:relative;margin-bottom:22px;padding:30px 32px 26px;overflow:hidden}
      .br-kicker{display:flex;align-items:center;gap:10px;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--mute)}
      .br-kicker em{font-style:normal;padding:2px 9px;border-radius:99px;border:1px solid rgba(var(--tint-rgb),.24);font-size:9.5px;font-weight:600;letter-spacing:.14em}
      .br-title{display:flex;align-items:center;gap:14px;margin-top:14px;font-size:clamp(1.6rem,3.2vw,2.3rem);font-weight:600;letter-spacing:-.04em;line-height:1.08}
      .br-title i{flex-shrink:0;width:11px;height:11px;border-radius:99px;margin-top:3px}
      .br-title.is-clean i{background:rgb(var(--ok));box-shadow:0 0 14px rgba(var(--ok),calc(.75*var(--glow)))}
      .br-title.is-news i{background:rgb(var(--bad));box-shadow:0 0 14px rgba(var(--bad),calc(.75*var(--glow)))}
      .br-line{margin-top:12px;max-width:44rem;font-size:13.5px;line-height:1.55;color:var(--mute)}

      .br-lane{position:relative;margin:34px 0 26px;padding:0 0 0 0}
      .br-pins{position:relative;height:30px}
      .br-pin{position:absolute;bottom:0;display:flex;flex-direction:column;align-items:center;transform:translateX(-50%)}
      .br-pin em{font-style:normal;font-size:10px;font-weight:600;letter-spacing:.04em;white-space:nowrap;color:var(--foreground)}
      .br-pin i{width:1px;height:9px;margin-top:3px;background:rgb(var(--bad));box-shadow:0 0 8px rgba(var(--bad),calc(.8*var(--glow)))}
      .br-pin.is-soft em{color:var(--mute);font-weight:500}
      .br-pin.is-soft i{background:rgba(var(--tint-rgb),.5);box-shadow:none}
      .br-bars{position:relative;height:16px;border-radius:99px;background:rgba(var(--tint-rgb),.04)}
      .br-zone{position:absolute;top:-6px;bottom:-6px;border-radius:8px;background:repeating-linear-gradient(135deg,rgba(var(--bad),.2) 0 2px,transparent 2px 7px);border-left:1px solid rgba(var(--bad),.35);border-right:1px solid rgba(var(--bad),.35)}
      .br-seg{position:absolute;top:0;bottom:0;border-radius:99px;background:rgba(var(--ok),.62);box-shadow:inset 0 0 0 1px rgba(var(--ok),.35);margin:0 1px;transition:background .2s}
      .br-seg.is-caution{background:rgba(var(--tint-rgb),.12);box-shadow:inset 0 0 0 1px rgba(var(--tint-rgb),.18)}
      .br-now{position:absolute;top:-10px;bottom:-10px;width:1px;background:rgb(var(--theme-ui-rgb));box-shadow:0 0 10px rgba(var(--theme-ui-rgb),calc(.7*var(--glow)))}
      .br-names,.br-axis{position:relative;height:14px;margin-top:10px}
      .br-names span{position:absolute;text-align:center;font-size:9.5px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--mute)}
      .br-axis{margin-top:4px}
      .br-axis span{position:absolute;transform:translateX(-50%);font-size:9px;letter-spacing:.06em;color:var(--dim);font-variant-numeric:tabular-nums}

      .br-plan{display:grid;grid-template-columns:1fr 1fr;gap:0;border-top:1px solid var(--line)}
      .br-plan>div{padding:16px 0 4px}
      .br-plan>div+div{padding-left:24px;border-left:1px solid var(--line)}
      .br-plan dt{display:flex;align-items:center;gap:9px;font-size:10px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:var(--mute)}
      .br-plan dt i{width:6px;height:6px;border-radius:99px;background:rgb(var(--ok));box-shadow:0 0 8px rgba(var(--ok),calc(.6*var(--glow)))}
      .br-plan .is-caution dt i{background:rgba(var(--tint-rgb),.4);box-shadow:none}
      .br-plan dd{margin-top:9px;font-size:14px;font-weight:500;line-height:1.5}
      .br-plan .is-caution dd{color:var(--mute)}

      .br-cal{margin-top:22px;padding-top:18px;border-top:1px solid var(--line)}
      .br-lab{font-size:10px;font-weight:600;letter-spacing:.17em;text-transform:uppercase;color:var(--dim)}
      .br-cal ul{margin-top:10px}
      .br-cal li{display:grid;grid-template-columns:92px minmax(0,1fr) auto;align-items:baseline;gap:14px;padding:9px 0}
      .br-cal li+li{border-top:1px solid var(--line)}
      .br-t{font-size:15px;font-weight:600;letter-spacing:-.01em}
      .br-t small,.br-l small{margin-left:5px;font-size:9px;font-weight:500;letter-spacing:.12em;color:var(--dim)}
      .br-n{font-size:13.5px}
      .br-n em{margin-left:9px;font-style:normal;padding:1px 8px;border-radius:99px;border:1px solid var(--line);font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--mute)}
      .br-l{font-size:12.5px;color:var(--mute)}
      .br-tip{margin-top:12px;font-size:12px;color:var(--mute)}
      .br-macro{display:flex;align-items:center;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mute)}
      .br-macro b{font-weight:600;color:var(--foreground)}
      .br-macro-dot{width:6px;height:6px;border-radius:99px;background:rgba(var(--tint-rgb),.3)}
      .br-macro-dot.is-live{background:rgb(var(--theme-ui-rgb));box-shadow:0 0 10px rgba(var(--theme-ui-rgb),calc(.8*var(--glow)))}

      .br ul,.br ol{list-style:none;margin:0;padding:0}
      .br-week ul{margin-top:8px}
      .br-wk{display:grid;grid-template-columns:8px 44px minmax(0,1fr);align-items:baseline;gap:12px;width:100%;padding:13px 4px;border-top:1px solid var(--line);text-align:left;transition:background .15s,opacity .15s}
      .br-week li:first-child .br-wk{border-top:0}
      .br-wk:hover{background:var(--soft)}
      .br-wk i{align-self:center}
      .br-wk b{font-size:12.5px;font-weight:600}
      .br-wk span{font-size:12.5px;line-height:1.5;color:var(--mute)}
      .br-wk.is-on b{color:var(--foreground)}
      .br-wk.is-past{opacity:.5}
      .br-foot{margin-top:16px;padding:0 4px;font-size:11.5px;line-height:1.65;color:var(--dim)}
      @media (max-width:640px){
        .br-card{padding:24px 20px 20px}
        .br-plan{grid-template-columns:1fr}
        .br-plan>div+div{padding-left:0;border-left:0;border-top:1px solid var(--line);margin-top:14px}
        .br-cal li{grid-template-columns:80px minmax(0,1fr)}
        .br-l{display:none}
        .br-pin em{font-size:9px}
      }
    `}</style>
  );
}
