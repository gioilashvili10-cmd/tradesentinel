import { useEffect, useMemo, useRef, useState } from "react";
import type { Trade } from "@/lib/trades";

/* ───────────── data ───────────── */
export const dayKey = (d: Date | string) => {
  const x = typeof d === "string" ? new Date(d) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export interface DayRow {
  key: string;
  date: Date;
  pnl: number;
  count: number;
  wins: number;
}

export const RANGES = [
  { days: 14, label: "2W" },
  { days: 30, label: "1M" },
  { days: 90, label: "3M" },
  { days: 180, label: "6M" },
] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** One row per calendar day, ending today. Weekends are left out unless something was traded on them. */
export function buildDays(trades: Trade[], span: number): DayRow[] {
  const by = new Map<string, { pnl: number; count: number; wins: number }>();
  for (const t of trades) {
    const k = dayKey(t.datetime);
    const r = by.get(k) ?? { pnl: 0, count: 0, wins: 0 };
    r.pnl += t.returned;
    r.count += 1;
    if (t.returned > 0) r.wins += 1;
    by.set(k, r);
  }
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const todayK = dayKey(today);
  const out: DayRow[] = [];
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const k = dayKey(d);
    const r = by.get(k);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    if (weekend && !r && k !== todayK) continue;
    out.push({ key: k, date: d, pnl: round2(r?.pnl ?? 0), count: r?.count ?? 0, wins: r?.wins ?? 0 });
  }
  return out;
}

/* ───────────── drawing helpers ───────────── */
type Pt = { x: number; y: number };

/** Monotone cubic (Fritsch–Carlson): smooth, but never overshoots a real value. */
export function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
  if (n === 2) return `M${pts[0].x},${pts[0].y}L${pts[1].x},${pts[1].y}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x || 1e-6;
    m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const q = a * a + b * b;
    if (q > 9) {
      const k = 3 / Math.sqrt(q);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i].x + h},${pts[i].y + t[i] * h},${pts[i + 1].x - h},${pts[i + 1].y - t[i + 1] * h},${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}

const usd = (n: number, signed = true) => {
  const sign = n > 0 && signed ? "+" : n < 0 ? "−" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const compact = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1000 ? `${(a / 1000).toFixed(a >= 10000 ? 0 : 1)}k` : a.toFixed(0);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}$${s}`;
};
const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const longDate = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

/* ───────────── the timeline ───────────── */
export function DailyPnlTimeline({ days, selected, onSelect }: { days: DayRow[]; selected: string; onSelect: (key: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const H = 176;
  const PT = 30;
  const PB = 26;
  const PX = 4;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(240, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const n = days.length;
  const sel = days.findIndex((d) => d.key === selected);

  const m = useMemo(() => {
    let hi = Math.max(0, ...days.map((d) => d.pnl));
    let lo = Math.min(0, ...days.map((d) => d.pnl));
    if (hi === 0 && lo === 0) {
      hi = 1;
      lo = -1;
    }
    const span = hi - lo;
    const y = (v: number) => PT + ((hi - v) / span) * (H - PT - PB);
    const slot = (w - PX * 2) / Math.max(1, n);
    const bw = Math.max(2, Math.min(26, slot * 0.6));
    const cx = (i: number) => PX + slot * i + slot / 2;

    // cumulative line over the range, on its own scale so it always rides through the bars
    let run = 0;
    const cum = days.map((d) => (run += d.pnl));
    const cmin = Math.min(0, ...cum);
    const cmax = Math.max(0, ...cum);
    const yTop = PT + 6;
    const yBot = H - PB - 6;
    const yc = (v: number) => (cmax === cmin ? (yTop + yBot) / 2 : yBot - ((v - cmin) / (cmax - cmin)) * (yBot - yTop));
    const line = cum.map((v, i) => ({ x: cx(i), y: yc(v) }));
    return { y, y0: y(0), slot, bw, cx, cum, line };
  }, [days, w, n]);

  const idxAt = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r || n === 0) return 0;
    return Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left - PX) / m.slot)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const base = sel < 0 ? n - 1 : sel;
    const next = Math.max(0, Math.min(n - 1, base + (e.key === "ArrowRight" ? 1 : -1)));
    onSelect(days[next].key);
  };

  const hd = hover != null ? days[hover] : null;
  const path = monotonePath(m.line);
  const labelIdx = n <= 1 ? [0] : [0, Math.round((n - 1) / 2), n - 1];

  return (
    <div
      ref={wrap}
      className="dp-plot"
      style={{ height: H }}
      tabIndex={0}
      role="group"
      aria-label="Daily profit and loss. Use the left and right arrow keys to change the day."
      onKeyDown={onKey}
      onPointerMove={(e) => setHover(idxAt(e.clientX))}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        const i = idxAt(e.clientX);
        setHover(i);
        if (days[i]) onSelect(days[i].key);
      }}
    >
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="dp-svg" aria-hidden>
        <line x1="0" x2={w} y1={m.y0} y2={m.y0} className="dp-zero" />

        {/* highlighted column of the chosen day */}
        {sel >= 0 && <rect x={m.cx(sel) - m.slot / 2 + 1} y={PT - 14} width={Math.max(6, m.slot - 2)} height={H - PT - PB + 28} rx={Math.min(10, m.slot / 2)} className="dp-col" />}
        {hover != null && hover !== sel && <rect x={m.cx(hover) - m.slot / 2 + 1} y={PT - 14} width={Math.max(6, m.slot - 2)} height={H - PT - PB + 28} rx={Math.min(10, m.slot / 2)} className="dp-col dp-col-hover" />}

        <g key={`${n}-${days[0]?.key ?? ""}`}>
          {days.map((d, i) => {
            const x = m.cx(i) - m.bw / 2;
            const on = i === sel || i === hover;
            if (d.count === 0) {
              return <rect key={d.key} x={x} y={m.y0 - 1} width={m.bw} height={2} rx={1} className="dp-empty" style={{ opacity: on ? 0.7 : 0.32 }} />;
            }
            const top = d.pnl >= 0 ? m.y(d.pnl) : m.y0;
            const h = Math.max(3, Math.abs(m.y(d.pnl) - m.y0));
            return (
              <rect
                key={d.key}
                x={x}
                y={d.pnl >= 0 ? m.y0 - h : top}
                width={m.bw}
                height={h}
                rx={Math.min(4, m.bw / 2)}
                className={`dp-bar ${d.pnl >= 0 ? "dp-bar-pos" : "dp-bar-neg"}`}
                style={{ opacity: on ? 1 : sel >= 0 ? 0.55 : 0.8, animationDelay: `${Math.min(i * 12, 380)}ms` }}
              />
            );
          })}
        </g>

        {n > 1 && <path d={path} className="dp-line" pathLength={1} key={`l-${n}-${days[0]?.key ?? ""}`} />}
        {n > 0 && <circle cx={m.line[n - 1].x} cy={m.line[n - 1].y} r="3.2" className="dp-line-dot" />}

        {/* value of the chosen day, above its column */}
        {sel >= 0 && days[sel].count > 0 && (
          <text x={Math.max(26, Math.min(w - 26, m.cx(sel)))} y={PT - 18} textAnchor="middle" className={`dp-val ${days[sel].pnl >= 0 ? "dp-val-pos" : "dp-val-neg"}`}>
            {compact(days[sel].pnl)}
          </text>
        )}

        {labelIdx.map((i, k) => (
          <text key={i} x={k === 0 ? PX : k === labelIdx.length - 1 && labelIdx.length > 1 ? w - PX : m.cx(i)} y={H - 6} textAnchor={k === 0 ? "start" : k === labelIdx.length - 1 && labelIdx.length > 1 ? "end" : "middle"} className="dp-axis">
            {days[i] ? shortDate(days[i].date) : ""}
          </text>
        ))}
      </svg>

      {hd && (
        <div className="dp-tip" style={{ left: Math.max(76, Math.min(w - 76, m.cx(hover!))) }}>
          <span className="dp-tip-date">{longDate(hd.date)}</span>
          <span className={`metric-num dp-tip-val ${hd.count === 0 ? "" : hd.pnl >= 0 ? "neon-pos" : "neon-neg"}`}>{hd.count === 0 ? "No trades" : usd(hd.pnl)}</span>
          {hd.count > 0 && (
            <span className="dp-tip-sub">
              {hd.count} trade{hd.count === 1 ? "" : "s"} · {Math.round((hd.wins / hd.count) * 100)}% win
            </span>
          )}
        </div>
      )}
    </div>
  );
}
