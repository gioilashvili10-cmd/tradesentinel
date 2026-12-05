import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { monotonePath } from "@/lib/chart-path";
import { cn } from "@/lib/utils";

/** Small trend line for a KPI card. */
function Spark({ data, dark }: { data: number[]; dark?: boolean }) {
  const W = 96, H = 40, P = 3;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => ({ x: P + (i / (data.length - 1)) * (W - P * 2), y: H - P - ((v - lo) / span) * (H - P * 2) }));
  const line = monotonePath(pts);
  const id = dark ? "adm-sp-d" : "adm-sp-l";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-10 w-24 shrink-0" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: dark ? "var(--a-on)" : "var(--a-strong)" }} stopOpacity={dark ? 0.18 : 0.1} />
          <stop offset="1" style={{ stopColor: dark ? "var(--a-on)" : "var(--a-strong)" }} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${pts[pts.length - 1].x},${H}L${pts[0].x},${H}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={dark ? "var(--a-on)" : "var(--a-mute)"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** KPI card: icon + label, big value with a trend line, one line of context underneath. */
export function AdmKpi({ label, value, icon, spark, sub, delta, dark }: {
  label: string; value: ReactNode; icon: ReactNode; spark?: number[]; sub?: ReactNode;
  /** Signed percentage change shown in green / red in front of the context line. */
  delta?: number | null; dark?: boolean;
}) {
  return (
    <div className={cn("adm-kpi", dark && "is-dark")}>
      <div className="adm-kpi-top"><span className="adm-kpi-ic">{icon}</span><span>{label}</span></div>
      <div className="adm-kpi-mid">
        <span className="adm-kpi-val">{value}</span>
        {spark && spark.length > 1 && <Spark data={spark} dark={dark} />}
      </div>
      <div className="adm-kpi-sub">
        {delta != null && Number.isFinite(delta) && (
          <span className={cn("adm-delta", delta < 0 && "is-neg")}>
            {delta < 0 ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
            {delta > 0 ? "+" : ""}{delta.toFixed(1)}%
          </span>
        )}
        <span className="adm-kpi-note">{sub}</span>
      </div>
    </div>
  );
}

export type AreaPt = { label: string; v: number };

/** A "nice" y-axis: four equal steps up to a round maximum. */
function niceTop(max: number) {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10) * pow;
  return { step, top: step * 4 };
}

/** One line chart in the admin style: black line on a soft grey fill, labelled y-axis, dark read-out on hover. */
export function AdmAreaChart({ points, fmtTick, fmtTip, label }: {
  points: AreaPt[]; fmtTick: (v: number) => string; fmtTip: (v: number) => string; label: string;
}) {
  const [hi, setHi] = useState<number | null>(null);
  const { step, top } = niceTop(Math.max(0, ...points.map((p) => p.v)));
  const ticks = [4, 3, 2, 1, 0].map((k) => k * step);
  const W = 600, H = 200, P = 6;
  const n = points.length;
  const last = Math.max(1, n - 1);
  const x = (i: number) => (i / last) * W;
  const y = (v: number) => H - P - (v / top) * (H - P * 2);
  const pts = points.map((d, i) => ({ x: x(i), y: y(d.v) }));
  const line = monotonePath(pts);
  const area = n ? `${line}L${W},${H}L0,${H}Z` : "";
  const want = Math.min(7, n);
  const labelIdx = Array.from(new Set(Array.from({ length: want }, (_, k) => (want === 1 ? 0 : Math.round((k / (want - 1)) * last)))));
  const h = hi != null ? points[hi] : null;
  const gid = `adm-area-${label.replace(/\W/g, "")}`;

  return (
    <div className="adm-chart">
      <div className="adm-chart-yaxis" aria-hidden>
        {ticks.map((t) => <span key={t}>{fmtTick(t)}</span>)}
      </div>
      <div className="adm-chart-main">
        <div
          className="adm-chart-plot"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHi(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))));
          }}
          onPointerLeave={() => setHi(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label={label}>
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: "var(--a-strong)" }} stopOpacity=".16" />
                <stop offset="1" style={{ stopColor: "var(--a-strong)" }} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3, 4].map((k) => <line key={k} x1="0" x2={W} y1={P + (k / 4) * (H - P * 2)} y2={P + (k / 4) * (H - P * 2)} stroke="var(--a-grid)" vectorEffect="non-scaling-stroke" />)}
            {n > 0 && <path d={area} fill={`url(#${gid})`} />}
            {n > 0 && <path d={line} fill="none" stroke="var(--a-strong)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          </svg>
          {h && hi != null && (
            <>
              <div className="adm-chart-cross" style={{ left: `${(hi / last) * 100}%` }} />
              <div className="adm-chart-dot" style={{ left: `${(hi / last) * 100}%`, top: `${(y(h.v) / H) * 100}%` }} />
              <div className="adm-chart-tip" style={{ left: `${Math.min(90, Math.max(10, (hi / last) * 100))}%`, top: `${Math.max(0, (y(h.v) / H) * 100 - 30)}%` }}>
                <span>{h.label}</span>
                <b>{fmtTip(h.v)}</b>
              </div>
            </>
          )}
        </div>
        <div className="adm-chart-xaxis" aria-hidden>
          {labelIdx.map((i) => <span key={i}>{points[i]?.label}</span>)}
        </div>
      </div>
    </div>
  );
}

export type DonutSeg = { key: string; label: string; n: number };
const SHADES = ["var(--a-s1)", "var(--a-s2)", "var(--a-s3)", "var(--a-s4)", "var(--a-s5)"];

/** Plans as a grey-scale ring with the total in the middle and a clickable legend. */
export function AdmDonut({ segs, total, centerLabel, onPick }: { segs: DonutSeg[]; total: number; centerLabel: string; onPick?: (key: string) => void }) {
  const ordered = useMemo(() => [...segs].sort((a, b) => b.n - a.n), [segs]);
  const R = 70, C = 2 * Math.PI * R, GAP = ordered.filter((s) => s.n > 0).length > 1 ? 2 : 0;
  let off = 0;
  const [hot, setHot] = useState<string | null>(null);
  const t = Math.max(1, total);
  return (
    <div className="adm-donut">
      <div className="adm-donut-ring">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label="Users by plan">
          <circle cx="90" cy="90" r={R} fill="none" stroke="var(--a-hair)" strokeWidth="24" />
          {ordered.map((s, i) => {
            if (!s.n) return null;
            const len = Math.max(0, (s.n / t) * C - GAP);
            const el = (
              <circle key={s.key} cx="90" cy="90" r={R} fill="none" stroke={SHADES[i % SHADES.length]} strokeWidth={hot === s.key ? 28 : 24}
                strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} style={{ transition: "stroke-width 150ms ease" }}
                onMouseEnter={() => setHot(s.key)} onMouseLeave={() => setHot(null)} />
            );
            off += (s.n / t) * C;
            return el;
          })}
        </svg>
        <div className="adm-donut-mid"><b>{total.toLocaleString("en-US")}</b><span>{centerLabel}</span></div>
      </div>
      <ul className="adm-donut-legend">
        {ordered.map((s, i) => (
          <li key={s.key}>
            <button type="button" onClick={() => onPick?.(s.key)} onMouseEnter={() => setHot(s.key)} onMouseLeave={() => setHot(null)} title={`${s.label}: ${s.n}`}>
              <i style={{ background: SHADES[i % SHADES.length] }} />
              <span>{s.label}</span>
              <em>{s.n}</em>
              <b>{((s.n / t) * 100).toFixed(1)}%</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const ROWS = ["12 AM", "4 AM", "8 AM", "12 PM", "4 PM", "8 PM"];
const COLS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEVELS = ["var(--a-h0)", "var(--a-h1)", "var(--a-h2)", "var(--a-h3)", "var(--a-h4)", "var(--a-h5)", "var(--a-h6)"];

/** When people last signed in: weekday on the x axis, four-hour block on the y axis (this browser's local time). */
export function AdmHeat({ stamps }: { stamps: (string | null | undefined)[] }) {
  const { grid, max } = useMemo(() => {
    const g = Array.from({ length: 6 }, () => Array<number>(7).fill(0));
    let mx = 0;
    for (const s of stamps) {
      if (!s) continue;
      const d = new Date(s);
      if (Number.isNaN(d.getTime())) continue;
      const col = (d.getDay() + 6) % 7;
      const row = Math.floor(d.getHours() / 4);
      g[row][col] += 1;
      mx = Math.max(mx, g[row][col]);
    }
    return { grid: g, max: mx };
  }, [stamps]);
  return (
    <div className="adm-heat">
      <div className="adm-heat-rows" aria-hidden>{ROWS.map((r) => <span key={r}>{r}</span>)}</div>
      <div className="adm-heat-grid">
        {grid.map((row, ri) => row.map((n, ci) => (
          <i key={`${ri}-${ci}`} title={`${COLS[ci]} ${ROWS[ri]}: ${n} sign-in${n === 1 ? "" : "s"}`}
            style={{ background: n === 0 ? LEVELS[0] : LEVELS[Math.max(1, Math.ceil((n / Math.max(1, max)) * 6))] }} />
        )))}
        {COLS.map((c) => <span key={c}>{c}</span>)}
      </div>
    </div>
  );
}
