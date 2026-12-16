import { useMemo, useRef, useState } from "react";
import { CAL, EQUITY, R_BUCKETS, SESSIONS, SETUPS, TRADES, fmtUsd, smoothPath } from "./sample";
import { useCountUp, useInView, useScrollProgress } from "./hooks";

/* ---------- Equity curve (interactive) ---------- */
const RANGES = [
  { k: "All", n: EQUITY.length },
  { k: "3M", n: 66 },
  { k: "1M", n: 22 },
] as const;

export function EquityChart({ run }: { run: boolean }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["k"]>("All");
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const W = 640, H = 250, PX = 8, PT = 18, PB = 22;

  const data = useMemo(() => {
    const n = RANGES.find((r) => r.k === range)!.n;
    return EQUITY.slice(-n);
  }, [range]);
  const { pts, line, area, min, max } = useMemo(() => {
    const mn = Math.min(...data), mx = Math.max(...data);
    const span = Math.max(1, mx - mn);
    const p: [number, number][] = data.map((v, i) => [PX + (i / (data.length - 1)) * (W - PX * 2), PT + (1 - (v - mn) / span) * (H - PT - PB)]);
    const l = smoothPath(p);
    return { pts: p, line: l, area: `${l} L${p[p.length - 1][0]},${H - PB} L${p[0][0]},${H - PB} Z`, min: mn, max: mx };
  }, [data]);

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((x - PX) / (W - PX * 2)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };
  const hv = hover != null ? { x: pts[hover][0], y: pts[hover][1], v: data[hover], d: hover } : null;
  const change = data[data.length - 1] - data[0];

  return (
    <div className="es-eq">
      <div className="es-eq-head">
        <div>
          <span className="es-label">Performance overview</span>
          <b className="es-eq-val">{fmtUsd(hv ? hv.v : data[data.length - 1])}</b>
        </div>
        <div className="es-seg" role="tablist" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r.k} role="tab" aria-selected={range === r.k} className={range === r.k ? "is-on" : ""} onClick={() => { setRange(r.k); setHover(null); }}>{r.k}</button>
          ))}
        </div>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className={`es-eq-svg${run ? " is-run" : ""}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`Sample equity curve, ${change >= 0 ? "up" : "down"} ${fmtUsd(Math.abs(change))} over the selected range`}>
        <defs>
          <linearGradient id="es-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2563eb" stopOpacity="0.2" />
            <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((g) => <line key={g} x1={PX} x2={W - PX} y1={PT + (g * (H - PT - PB)) / 3} y2={PT + (g * (H - PT - PB)) / 3} className="es-grid" />)}
        <path key={`a${range}`} d={area} fill="url(#es-area)" className="es-eq-area" />
        <path key={`l${range}`} d={line} className="es-eq-line" pathLength={1} />
        {hv && (
          <g>
            <line x1={hv.x} x2={hv.x} y1={PT - 6} y2={H - PB} className="es-cross" />
            <circle cx={hv.x} cy={hv.y} r="5" className="es-dot" />
          </g>
        )}
        <text x={PX} y={H - 4} className="es-axis">{max === min ? "" : `Low ${fmtUsd(min)}`}</text>
        <text x={W - PX} y={H - 4} textAnchor="end" className="es-axis">{`High ${fmtUsd(max)}`}</text>
      </svg>
    </div>
  );
}

/* ---------- KPI tile ---------- */
function Kpi({ label, value, fmt, run, tone, hint }: { label: string; value: number; fmt: (n: number) => string; run: boolean; tone?: "pos"; hint: string }) {
  const v = useCountUp(value, run);
  return (
    <div className="es-kpi">
      <span className="es-label">{label}</span>
      <b className={`es-num${tone === "pos" ? " is-pos" : ""}`}>{fmt(v)}</b>
      <span className="es-kpi-h">{hint}</span>
    </div>
  );
}

/* ---------- Calendar (5 weeks) ---------- */
export function MiniCalendar({ big = false }: { big?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  const abs = CAL.map((v) => (v == null ? 0 : Math.abs(v)));
  const mx = Math.max(...abs, 1);
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div className={`es-cal${big ? " is-big" : ""}`}>
      <div className="es-cal-days">{days.map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="es-cal-grid">
        {CAL.map((v, i) => {
          const a = v == null ? 0 : 0.16 + (Math.abs(v) / mx) * 0.6;
          return (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              className={`es-cell${v == null ? " is-off" : v >= 0 ? " is-pos" : " is-neg"}${sel === i ? " is-sel" : ""}`}
              style={v == null ? undefined : { ["--a" as string]: a.toFixed(2) }}
              onPointerEnter={() => setSel(i)}
              onPointerLeave={() => setSel(null)}
              aria-label={v == null ? "No trades" : `${fmtUsd(v, true)} sample day`}
            >
              {v != null && <em>{fmtUsd(v, true).replace("$", "")}</em>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Recent trades ---------- */
export function TradeList({ rows = 5 }: { rows?: number }) {
  return (
    <ul className="es-trades">
      {TRADES.slice(0, rows).map((t, i) => (
        <li key={i}>
          <span className="es-sym">{t.sym}</span>
          <span className={`es-pill ${t.side === "Long" ? "is-long" : "is-short"}`}>{t.side}</span>
          <span className="es-tag">{t.tag}</span>
          <span className="es-t">{t.time}</span>
          <b className={`es-r ${t.r >= 0 ? "is-pos" : "is-neg"}`}>{t.r > 0 ? "+" : ""}{t.r.toFixed(1)}R</b>
          <b className={`es-pnl ${t.pnl >= 0 ? "is-pos" : "is-neg"}`}>{fmtUsd(t.pnl, true)}</b>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Hero dashboard ---------- */
export function DashboardPreview() {
  const [ref, seen] = useInView<HTMLDivElement>(0.2);
  const lift = useScrollProgress<HTMLDivElement>();
  return (
    <div className="es-lift" ref={lift}>
      <div className="es-app" ref={ref} role="img" aria-label="Illustrative Essence dashboard with sample data">
        <div className="es-app-bar">
          <span className="es-dots" aria-hidden><i /><i /><i /></span>
          <span className="es-app-title">Dashboard</span>
          <span className="es-sample">Sample data · illustrative</span>
        </div>
        <div className="es-kpis">
          <Kpi label="Total P&L" value={12480} fmt={(n) => fmtUsd(n, true)} run={seen} tone="pos" hint="+8.4% this month" />
          <Kpi label="Win rate" value={58.3} fmt={(n) => `${n.toFixed(1)}%`} run={seen} hint="125 of 214 trades" />
          <Kpi label="Profit factor" value={1.92} fmt={(n) => n.toFixed(2)} run={seen} hint="Gross win ÷ gross loss" />
          <Kpi label="Average R" value={0.46} fmt={(n) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}R`} run={seen} hint="Per trade" />
          <Kpi label="Trades" value={214} fmt={(n) => String(Math.round(n))} run={seen} hint="Across 3 accounts" />
        </div>
        <div className="es-app-grid">
          <div className="es-panel es-panel-eq"><EquityChart run={seen} /></div>
          <div className="es-panel es-panel-cal">
            <span className="es-label">Trading calendar</span>
            <MiniCalendar />
          </div>
          <div className="es-panel es-panel-tr">
            <span className="es-label">Recent trades</span>
            <TradeList rows={4} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Feature visuals ---------- */
export function JournalVisual() {
  const [side, setSide] = useState<"Long" | "Short">("Long");
  const tags = ["Opening drive", "A+ setup", "Followed plan"];
  return (
    <div className="es-fv es-j">
      <div className="es-j-row">
        <b className="es-j-sym">MNQ</b>
        <div className="es-seg es-seg-sm" role="tablist" aria-label="Side">
          {(["Long", "Short"] as const).map((s) => (
            <button key={s} role="tab" aria-selected={side === s} className={side === s ? "is-on" : ""} onClick={() => setSide(s)}>{s}</button>
          ))}
        </div>
        <span className="es-j-time">Tue · 09:42</span>
      </div>
      <div className="es-j-fields">
        {[["Entry", "21,418.50"], ["Exit", side === "Long" ? "21,478.25" : "21,358.75"], ["Risk", "$255"], ["Result", side === "Long" ? "+2.4R" : "+2.4R"]].map(([k, v]) => (
          <div key={k}><span>{k}</span><b>{v}</b></div>
        ))}
      </div>
      <div className="es-j-shot" aria-hidden>
        <svg viewBox="0 0 300 70" preserveAspectRatio="none"><path d="M0,52 C30,50 40,30 70,34 C100,38 110,18 140,22 C170,26 180,46 210,40 C240,34 260,10 300,8" /></svg>
        <i className="es-j-in" /><i className="es-j-out" />
      </div>
      <div className="es-chips">{tags.map((t) => <span key={t}>{t}</span>)}</div>
      <p className="es-j-note">“Waited for the sweep, sized to plan, exited at the first target.”</p>
    </div>
  );
}

export function SessionVisual({ run }: { run: boolean }) {
  return (
    <div className="es-fv es-s">
      <div className="es-s-top"><b>{fmtUsd(SESSIONS[0].pnl, true)}</b><span>Best session · {SESSIONS[0].name}</span></div>
      {SESSIONS.map((s, i) => (
        <div key={s.name} className="es-s-row">
          <span>{s.name}</span>
          <div className="es-bar"><i style={{ width: run ? `${s.pct}%` : 0, transitionDelay: `${i * 90}ms` }} /></div>
          <b>{fmtUsd(s.pnl, true)}</b>
        </div>
      ))}
    </div>
  );
}

export function SetupVisual({ run }: { run: boolean }) {
  return (
    <div className="es-fv es-st">
      <div className="es-st-h"><span>Setup</span><span>Win rate</span><span>Trades</span></div>
      {SETUPS.map((s, i) => (
        <div key={s.name} className="es-st-r">
          <span>{s.name}</span>
          <div className="es-bar is-thin"><i className={s.win < 50 ? "is-neg" : ""} style={{ width: run ? `${s.win}%` : 0, transitionDelay: `${i * 90}ms` }} /></div>
          <b>{s.win}%</b>
          <em>{s.n}</em>
        </div>
      ))}
    </div>
  );
}

export function DisciplineVisual({ run }: { run: boolean }) {
  const items = ["Defined my risk before entry", "Only A+ setups today", "No revenge trades", "Journaled every trade"];
  return (
    <div className="es-fv es-d">
      <ul>
        {items.map((t, i) => (
          <li key={t} className={run ? "is-done" : ""} style={{ transitionDelay: `${300 + i * 260}ms` }}>
            <span className="es-check" aria-hidden><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg></span>
            {t}
          </li>
        ))}
      </ul>
      <div className="es-streak"><b>12</b><span>day streak</span></div>
    </div>
  );
}

export function ShareVisual() {
  return (
    <div className="es-fv es-sh">
      <div className="es-sh-card">
        <span className="es-sh-top"><i /> ESSENCE</span>
        <svg viewBox="0 0 220 70" aria-hidden><path d="M0,52 C20,50 30,36 50,40 C70,44 80,22 104,26 C128,30 138,52 160,44 C182,36 196,14 220,10" /></svg>
        <b>+$612</b>
        <span className="es-sh-sub">MNQ · Long · +2.4R</span>
      </div>
    </div>
  );
}

export function DistributionVisual({ run }: { run: boolean }) {
  const mx = Math.max(...R_BUCKETS);
  return (
    <div className="es-dist">
      <div className="es-dist-head"><span className="es-label">R-multiple distribution</span><b>Avg +0.46R</b></div>
      <div className="es-dist-bars">
        {R_BUCKETS.map((v, i) => (
          <i key={i} className={i < 3 ? "is-neg" : ""} style={{ height: run ? `${(v / mx) * 100}%` : "0%", transitionDelay: `${i * 55}ms` }} />
        ))}
      </div>
      <div className="es-dist-axis"><span>-3R</span><span>0</span><span>+4R</span></div>
    </div>
  );
}

export function WinRing({ run }: { run: boolean }) {
  const v = useCountUp(58.3, run, 1300);
  const C = 2 * Math.PI * 52;
  return (
    <div className="es-ring">
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r="52" className="es-ring-bg" />
        <circle cx="60" cy="60" r="52" className="es-ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - v / 100)} transform="rotate(-90 60 60)" />
      </svg>
      <div><b>{v.toFixed(1)}%</b><span>Win rate</span></div>
    </div>
  );
}

export function ReviewVisual() {
  return (
    <div className="es-fv es-rv">
      <div className="es-rv-h">Weekly review<span>Week 49 · sample</span></div>
      <div className="es-rv-stats">
        <div><span>Trades</span><b>31</b></div>
        <div><span>Win rate</span><b>61%</b></div>
        <div><span>Net</span><b className="is-pos">+6.2R</b></div>
      </div>
      <div className="es-rv-cols">
        <div><h4>What worked</h4><p>Waited for the sweep before entering.</p><p>Stopped after two losses on Wednesday.</p></div>
        <div><h4>To fix</h4><p>Moved a stop on Thursday's range fade.</p><p>Oversized the last trade of the week.</p></div>
      </div>
    </div>
  );
}
