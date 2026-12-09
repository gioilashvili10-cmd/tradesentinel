import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { weekdayBreakdown, type WeekdayStat } from "@/lib/performance";
import type { Trade } from "@/lib/trades";
import { useGrow } from "@/lib/chart-path";

const sgn = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
const money = (n: number, signed = true) => {
  const a = Math.abs(n);
  return `${signed ? sgn(n) : n < 0 ? "−" : ""}$${a.toLocaleString("en-US", { maximumFractionDigits: a >= 1000 ? 0 : 2, minimumFractionDigits: 0 })}`;
};

const C = 190;          // centre of the 380 × 380 canvas
const R0 = 96;          // the zero ring: wins grow outward from it, losses inward
const RIM = 158;        // win-rate arcs
const OUT = 46, IN = 40; // longest petal outward / inward
const rad = (d: number) => (d * Math.PI) / 180;
const pt = (r: number, a: number) => `${(C + r * Math.cos(rad(a))).toFixed(2)},${(C + r * Math.sin(rad(a))).toFixed(2)}`;
/** Annular sector between radii a<b and angles from a0 to a1 (degrees). */
const sector = (ra: number, rb: number, a0: number, a1: number) =>
  `M${pt(rb, a0)}A${rb},${rb} 0 0 1 ${pt(rb, a1)}L${pt(ra, a1)}A${ra},${ra} 0 0 0 ${pt(ra, a0)}Z`;
const arc = (r: number, a0: number, a1: number) => `M${pt(r, a0)}A${r},${r} 0 0 1 ${pt(r, a1)}`;

/**
 * "Week compass": the five trading days around a ring. Each day grows a petal out of the zero ring when it made money
 * and into it when it lost, and carries its win rate as an arc on the rim — the shape of the week shows your edge at a glance.
 */
export function WeekdayBreakdown({ trades }: { trades: Trade[] }) {
  const data = useMemo(() => weekdayBreakdown(trades), [trades]);
  const [hover, setHover] = useState<string | null>(null);
  const grow = useGrow(data.map((d) => d.netPnL).join());

  const withData = data.filter((d) => d.count > 0);
  const best: WeekdayStat | null = withData.length ? withData.reduce((a, b) => (b.netPnL > a.netPnL ? b : a)) : null;
  const totalNet = data.reduce((s, d) => s + d.netPnL, 0);
  const totalN = data.reduce((s, d) => s + d.count, 0);
  const totalWR = (() => {
    // same population as the weekday buckets above (Mon–Fri), so the win rate and the trade count describe the same trades
    const c = trades.filter((t) => {
      const g = new Date(t.datetime).getDay();
      return g >= 1 && g <= 5 && (t.status === "Win" || t.status === "Loss");
    });
    return c.length ? (c.filter((t) => t.status === "Win").length / c.length) * 100 : 0;
  })();

  const maxPos = Math.max(0, ...data.map((d) => d.netPnL));
  const maxNeg = Math.max(0, ...data.map((d) => -d.netPnL));
  const scale = Math.min(maxPos > 0 ? OUT / maxPos : Infinity, maxNeg > 0 ? IN / maxNeg : Infinity);
  const k = Number.isFinite(scale) ? scale : 0;

  const ranked = [...data].sort((a, b) => b.netPnL - a.netPnL);
  const maxAbs = Math.max(1, ...data.map((d) => Math.abs(d.netPnL)));
  const focus = (hover ? data.find((d) => d.day === hover) : null) ?? best;
  const focusIsHover = !!hover;

  return (
    <Card className="dashboard-widget an-card">
      <div className="an-head">
        <div className="an-title">
          <span className="an-eyebrow">Weekday</span>
          <span className="an-sep" />
          <span className="an-sub">The shape of your week</span>
        </div>
        <div className="wk-legend" aria-hidden>
          <span><i className="wk-key wk-key-pos" /> Profit</span>
          <span><i className="wk-key wk-key-neg" /> Loss</span>
          <span><i className="wk-key wk-key-wr" /> Win rate</span>
        </div>
      </div>

      <div className="wk-body">
        <div className="wk-stage">
          <svg viewBox="0 0 380 380" className="wk-svg" role="img" aria-label="Net P/L and win rate for each weekday">
            <defs>
              <radialGradient id="wkPos" cx={C} cy={C} r={170} gradientUnits="userSpaceOnUse">
                <stop offset="0.5" stopColor="rgb(var(--theme-metric-rgb))" stopOpacity="0.18" />
                <stop offset="0.9" stopColor="rgb(var(--theme-metric-rgb))" stopOpacity="0.95" />
              </radialGradient>
              <radialGradient id="wkNeg" cx={C} cy={C} r={170} gradientUnits="userSpaceOnUse">
                <stop offset="0.28" stopColor="rgb(var(--theme-neg-rgb))" stopOpacity="0.95" />
                <stop offset="0.6" stopColor="rgb(var(--theme-neg-rgb))" stopOpacity="0.2" />
              </radialGradient>
              <radialGradient id="wkCore" cx={C} cy={C} r={92} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0.1" />
                <stop offset="1" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle cx={C} cy={C} r={92} fill="url(#wkCore)" />
            {/* spokes + rings: the quiet scaffolding */}
            {data.map((_, i) => {
              const a = -90 + i * 72 - 36;
              return <line key={i} x1={pt(52, a).split(",")[0]} y1={pt(52, a).split(",")[1]} x2={pt(150, a).split(",")[0]} y2={pt(150, a).split(",")[1]} className="wk-spoke" />;
            })}
            <circle cx={C} cy={C} r={R0 + OUT} className="wk-ring" />
            <circle cx={C} cy={C} r={R0 - IN} className="wk-ring" />
            <circle cx={C} cy={C} r={R0} className="wk-zero" />

            {data.map((d, i) => {
              const mid = -90 + i * 72;
              const live = hover === d.day;
              const len = Math.max(0, Math.abs(d.netPnL) * k * grow);
              const pos = d.netPnL > 0, neg = d.netPnL < 0;
              const a0 = mid - 24, a1 = mid + 24;
              const wr = (d.winRate / 100) * grow;
              return (
                <g key={d.day} className="wk-day" data-live={live || undefined} data-dim={(hover && !live) || undefined}>
                  {/* win-rate arc on the rim */}
                  <path d={arc(RIM, mid - 30, mid + 30)} className="wk-track" pathLength={1} />
                  {d.count > 0 && wr > 0 && <path d={arc(RIM, mid - 30, mid + 30)} className="wk-wr" pathLength={1} strokeDasharray={`${wr} 1`} />}
                  {/* the petal */}
                  {(pos || neg) && len > 0.4 && (
                    <path
                      d={pos ? sector(R0 + 1.5, R0 + 1.5 + Math.max(len, 3), a0, a1) : sector(R0 - 1.5 - Math.max(len, 3), R0 - 1.5, a0, a1)}
                      className={pos ? "wk-petal wk-petal-pos" : "wk-petal wk-petal-neg"}
                      fill={pos ? "url(#wkPos)" : "url(#wkNeg)"}
                    />
                  )}
                  {d.count === 0 && <circle cx={pt(R0, mid).split(",")[0]} cy={pt(R0, mid).split(",")[1]} r={2.4} className="wk-empty" />}
                  <text x={pt(RIM + 24, mid).split(",")[0]} y={pt(RIM + 24, mid).split(",")[1]} className="wk-lbl" textAnchor="middle" dominantBaseline="central">{d.day.toUpperCase()}</text>
                  {/* generous hit area over the whole sector */}
                  <path d={sector(34, 176, mid - 36, mid + 36)} className="wk-hit" onPointerEnter={() => setHover(d.day)} onPointerLeave={() => setHover((h) => (h === d.day ? null : h))} onFocus={() => setHover(d.day)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${d.day}: ${money(d.netPnL)}, ${d.winRate.toFixed(0)}% win rate, ${d.count} trades`} />
                </g>
              );
            })}

            {/* centre read-out */}
            <g className="wk-center" key={focus?.day ?? "none"}>
              <text x={C} y={C - 30} textAnchor="middle" className="wk-c-eyebrow">{focus ? (focusIsHover ? focus.day.toUpperCase() : "EDGE DAY") : "NO TRADES"}</text>
              <text x={C} y={C - 2} textAnchor="middle" className={`wk-c-num ${focus && focus.netPnL > 0 ? "is-pos" : focus && focus.netPnL < 0 ? "is-neg" : ""}`}>{focus ? money(focus.netPnL) : "—"}</text>
              <text x={C} y={C + 20} textAnchor="middle" className="wk-c-sub">{focus ? (focusIsHover ? `${focus.winRate.toFixed(0)}% WR · ${focus.count} trades` : focus.day.toUpperCase()) : ""}</text>
              {focus && focus.count > 0 && <text x={C} y={C + 38} textAnchor="middle" className="wk-c-sub wk-c-faint">{money(focus.netPnL / focus.count)} / trade</text>}
            </g>
          </svg>
        </div>

        <div className="wk-side">
          <dl className="wk-totals">
            <div><dt>Week net</dt><dd className={totalNet > 0 ? "an-pos" : totalNet < 0 ? "an-neg" : ""}>{totalN ? money(totalNet) : "—"}</dd></div>
            <div><dt>Trades</dt><dd>{totalN}</dd></div>
            <div><dt>Win rate</dt><dd>{totalN ? `${totalWR.toFixed(0)}%` : "—"}</dd></div>
          </dl>
          <ol className="wk-rank">
            {ranked.map((d, i) => {
              const pos = d.netPnL > 0, neg = d.netPnL < 0;
              return (
                <li key={d.day} className="wk-row" data-live={hover === d.day || undefined} data-empty={d.count === 0 || undefined} onPointerEnter={() => setHover(d.day)} onPointerLeave={() => setHover((h) => (h === d.day ? null : h))}>
                  <span className="wk-rk">{i + 1}</span>
                  <span className="wk-rn">{d.day}</span>
                  <span className="wk-bar" aria-hidden>
                    <span className={pos ? "is-pos" : neg ? "is-neg" : ""} style={{ width: `${(Math.abs(d.netPnL) / maxAbs) * 100 * grow}%` }} />
                  </span>
                  <span className={`wk-rv ${pos ? "an-pos" : neg ? "an-neg" : ""}`}>{d.count ? money(d.netPnL) : "—"}</span>
                  <span className="wk-rm">{d.count ? `${d.winRate.toFixed(0)}% WR · ${d.count} trades` : "no trades"}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Card>
  );
}
