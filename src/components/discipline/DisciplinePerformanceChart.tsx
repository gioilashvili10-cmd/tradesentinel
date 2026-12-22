import { useEffect, useMemo, useRef, useState } from "react";
import type { Trade } from "@/lib/trades";
import {
  buildCompliance,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
  onDisciplineChange,
} from "@/lib/discipline";

type Row = {
  label: string;
  index: number;
  equity: number;
  compliance: number;
  pnl: number;
  state: string;
  ticker: string;
};

const RANGES = [20, 50, 100] as const;
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
const INK = "rgb(var(--theme-text-rgb))";
const HAIR = "rgba(var(--tint-rgb), 0.08)";
const RED = "var(--destructive)";

function split(n: number): { sign: string; whole: string; cents: string } {
  const abs = Math.abs(n);
  const [w, c] = abs.toFixed(2).split(".");
  return { sign: n < 0 ? "-" : n > 0 ? "+" : "", whole: Number(w).toLocaleString("en-US"), cents: c };
}

function Money({ n, size, color, signed = true }: { n: number; size: number; color?: string; signed?: boolean }) {
  const p = split(n);
  return (
    <span style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1, fontVariantNumeric: "tabular-nums", color: color ?? INK }}>
      {signed ? p.sign : p.sign === "-" ? "-" : ""}${p.whole}
      <span style={{ fontSize: "0.52em", opacity: 0.4, letterSpacing: 0, marginLeft: 1 }}>.{p.cents}</span>
    </span>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: MONO, fontSize: "0.625rem", letterSpacing: "0.2em", textTransform: "uppercase" }}>
      <span style={{ opacity: 0.5 }}>{children}</span>
    </div>
  );
}

function short(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1000) return `${s}$${(a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${s}$${Math.round(a)}`;
}

export function DisciplinePerformanceChart({ trades }: { trades: Trade[] }) {
  const [version, setVersion] = useState(0);
  const [range, setRange] = useState<(typeof RANGES)[number]>(50);
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { rows, summary } = useMemo(() => {
    const rules = loadRules();
    const reviews = loadReviews();
    const { strictMode } = loadDisciplineSettings();
    const reviewed = buildCompliance(trades, reviews, rules, strictMode)
      .filter((c) => c.state !== "unreviewed")
      .sort((a, b) => new Date(a.trade.datetime).getTime() - new Date(b.trade.datetime).getTime())
      .slice(-range);

    let equity = 0;
    let followed = 0;
    let totalChecks = 0;
    const out: Row[] = reviewed.map((c, i) => {
      equity += c.trade.returned;
      followed += c.score.followed;
      totalChecks += c.score.total;
      return {
        label: new Date(c.trade.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        index: i + 1,
        equity: Number(equity.toFixed(2)),
        compliance: c.score.total ? Math.round((c.score.followed / c.score.total) * 100) : 0,
        pnl: c.trade.returned,
        state: c.state,
        ticker: c.trade.ticker,
      };
    });

    const clean = reviewed.filter((c) => c.state === "compliant");
    const broken = reviewed.filter((c) => c.state === "broken");
    const avg = (list: typeof reviewed) => (list.length ? list.reduce((s, c) => s + c.trade.returned, 0) / list.length : 0);

    return {
      rows: out,
      summary: {
        compliance: totalChecks ? Math.round((followed / totalChecks) * 100) : 0,
        net: equity,
        avgClean: avg(clean),
        avgBroken: avg(broken),
        cleanCount: clean.length,
        brokenCount: broken.length,
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, range, version]);

  const gap = summary.cleanCount > 0 && summary.brokenCount > 0 ? summary.avgBroken - summary.avgClean : null;

  return (
    <section
      className="relative overflow-hidden rounded-[1.5rem] p-6 sm:p-8"
      style={{ border: `1px solid ${HAIR}`, background: "rgba(var(--bg-rgb), 0.55)" }}
    >
      <div className="flex items-center justify-between gap-4">
        <Label>Discipline · reviewed trades</Label>
        <div className="flex items-center gap-5" role="tablist" aria-label="Range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              onClick={() => setRange(r)}
              className="relative pb-1.5 transition-opacity duration-200"
              style={{ fontFamily: MONO, fontSize: "0.6875rem", letterSpacing: "0.08em", background: "transparent", opacity: range === r ? 1 : 0.4 }}
            >
              <span>{r}</span>
              <i
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-px transition-opacity duration-200"
                style={{ background: INK, opacity: range === r ? 1 : 0 }}
              />
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-16 text-center text-sm">
          <span style={{ opacity: 0.5 }}>Review a few trades against your checklist and your discipline curve appears here.</span>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-y-7 sm:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="sm:pr-8">
              <Label>Rules followed</Label>
              <div className="mt-3" style={{ fontSize: "3.75rem", fontWeight: 600, letterSpacing: "-0.05em", lineHeight: 0.95, fontVariantNumeric: "tabular-nums" }}>
                {summary.compliance}
                <span style={{ fontSize: "0.45em", opacity: 0.4, marginLeft: 3, letterSpacing: 0 }}>%</span>
              </div>
              <div className="mt-4 h-px w-full max-w-[13.75rem]" style={{ background: HAIR }}>
                <div className="h-px" style={{ width: `${summary.compliance}%`, background: INK, transition: "width 1.1s cubic-bezier(.16,1,.3,1)" }} />
              </div>
            </div>

            <div className="sm:border-l sm:pl-7" style={{ borderColor: HAIR }}>
              <Label>Net · reviewed</Label>
              <div className="mt-4">
                <Money n={summary.net} size={28} color={summary.net < 0 ? RED : undefined} />
              </div>
            </div>

            <div className="sm:border-l sm:pl-7" style={{ borderColor: HAIR }}>
              <Label>Avg clean · {summary.cleanCount}</Label>
              <div className="mt-4">
                <Money n={summary.avgClean} size={28} color={summary.avgClean < 0 ? RED : undefined} />
              </div>
            </div>

            <div className="sm:border-l sm:pl-7" style={{ borderColor: HAIR }}>
              <Label>Avg broken · {summary.brokenCount}</Label>
              <div className="mt-4" style={{ opacity: summary.avgBroken < 0 ? 1 : 0.55 }}>
                <Money n={summary.avgBroken} size={28} color={summary.avgBroken < 0 ? RED : undefined} />
              </div>
              {gap !== null && (
                <div className="mt-2.5" style={{ fontFamily: MONO, fontSize: "0.65625rem" }}>
                  <span style={{ opacity: 0.45 }}>
                    {gap < 0 ? "-" : "+"}${Math.abs(gap).toFixed(2)} vs clean
                  </span>
                </div>
              )}
            </div>
          </div>

          <Tape key={`${range}-${rows.length}-${version}`} rows={rows} />
        </>
      )}
    </section>
  );
}

/** Two lanes on one shared axis: the money curve on top, one bar per trade underneath (tall = rules followed, red = broken). */
export function Tape({ rows }: { rows: Row[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    setW(el.clientWidth || 900);
    const ro = new ResizeObserver(() => setW(el.clientWidth || 900));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = rows.length;
  const padL = 6;
  const padR = w < 560 ? 70 : 96;
  const top = 22;
  const laneB = 206; // bottom of the money lane
  const tapeT = 246;
  const tapeB = 292;
  const H = 322;
  const innerW = Math.max(40, w - padL - padR);

  const eqs = rows.map((r) => r.equity);
  let lo = Math.min(0, ...eqs);
  let hi = Math.max(0, ...eqs);
  if (hi === lo) hi = lo + 1;
  const padY = (hi - lo) * 0.08;
  lo -= padY;
  hi += padY;
  const x = (i: number) => padL + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => laneB - ((v - lo) / (hi - lo)) * (laneB - top);

  const pts = rows.map((r, i) => [x(i), y(r.equity)] as const);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const area = n > 1 ? `${line} L${pts[n - 1][0].toFixed(1)} ${laneB} L${pts[0][0].toFixed(1)} ${laneB} Z` : "";
  const step = n > 1 ? innerW / (n - 1) : innerW;
  const bw = Math.max(2, Math.min(10, step * 0.56));

  const tickCount = Math.min(n, w < 560 ? 4 : 7);
  const ticks = Array.from({ length: tickCount }, (_, k) => (tickCount === 1 ? 0 : Math.round((k / (tickCount - 1)) * (n - 1))));

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget as SVGRectElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = n === 1 ? 0 : Math.round((px / innerW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  const last = pts[n - 1];
  const hr = hover !== null ? rows[hover] : null;
  const hx = hover !== null ? pts[hover][0] : 0;
  const tipRight = hover !== null && hx < w / 2;

  return (
    <div ref={wrap} className="relative mt-9 select-none">
      <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Cumulative P&L with a bar for every reviewed trade" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id="dscFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: INK, stopOpacity: 0.14 }} />
            <stop offset="100%" style={{ stopColor: INK, stopOpacity: 0 }} />
          </linearGradient>
        </defs>

        <text x={0} y={10} style={{ fontFamily: MONO, fontSize: "0.625rem", letterSpacing: "0.2em", fill: INK, opacity: 0.45 }}>CUMULATIVE P&amp;L</text>
        <text x={padL + innerW} y={10} textAnchor="end" style={{ fontFamily: MONO, fontSize: "0.625rem", fill: INK, opacity: 0.35 }}>{short(hi - padY)}</text>

        {/* the zero line */}
        <line x1={0} x2={padL + innerW} y1={y(0)} y2={y(0)} stroke="rgba(var(--tint-rgb), 0.16)" strokeDasharray="2 5" />
        <text x={padL + innerW + 10} y={y(0) + 3.5} style={{ fontFamily: MONO, fontSize: "0.625rem", fill: INK, opacity: 0.35 }}>$0</text>

        {n > 1 && <path d={area} fill="url(#dscFill)" className="dsc-fade" />}
        {n > 1 && (
          <path d={line} pathLength={1} fill="none" strokeLinejoin="round" strokeLinecap="round" className="dsc-draw" style={{ stroke: INK, strokeWidth: 1.6 }} />
        )}

        {/* every broken trade is marked on the curve itself */}
        {rows.map((r, i) =>
          r.state === "broken" ? (
            <circle key={`b${i}`} cx={pts[i][0]} cy={pts[i][1]} r={3.6} className="dsc-fade" style={{ fill: "rgb(var(--bg-rgb))", stroke: RED, strokeWidth: 1.5 }} />
          ) : null,
        )}

        {/* where you are now */}
        <g className="dsc-fade">
          <circle cx={last[0]} cy={last[1]} r={8} style={{ fill: INK, opacity: 0.1 }} />
          <circle cx={last[0]} cy={last[1]} r={3.5} style={{ fill: INK }} />
          <text x={last[0] + 14} y={last[1] + 4.5} style={{ fontSize: "0.875rem", fontWeight: 600, letterSpacing: "-0.02em", fill: rows[n - 1].equity < 0 ? RED : INK }}>
            {split(rows[n - 1].equity).sign}${split(rows[n - 1].equity).whole}
          </text>
        </g>

        {/* one bar per trade */}
        <text x={0} y={tapeT - 12} style={{ fontFamily: MONO, fontSize: "0.625rem", letterSpacing: "0.2em", fill: INK, opacity: 0.45 }}>RULES · ONE BAR PER TRADE</text>
        <line x1={0} x2={padL + innerW} y1={tapeB + 0.5} y2={tapeB + 0.5} stroke="rgba(var(--tint-rgb), 0.1)" />
        {rows.map((r, i) => {
          const bh = 5 + (r.compliance / 100) * (tapeB - tapeT - 5);
          const broken = r.state === "broken";
          return (
            <rect
              key={`t${i}`}
              x={pts[i][0] - bw / 2}
              y={tapeB - bh}
              width={bw}
              height={bh}
              rx={Math.min(1.5, bw / 2)}
              className="dsc-bar"
              style={{ fill: broken ? RED : INK, opacity: hover === null || hover === i ? (broken ? 0.95 : 0.78) : 0.25, animationDelay: `${Math.min(i * 9, 700)}ms`, transition: "opacity 160ms" }}
            />
          );
        })}

        {ticks.map((i, k) => (
          <text
            key={`x${k}`}
            x={pts[i][0]}
            y={H - 4}
            textAnchor={k === 0 ? "start" : k === ticks.length - 1 ? "end" : "middle"}
            style={{ fontFamily: MONO, fontSize: "0.625rem", fill: INK, opacity: 0.4 }}
          >
            {rows[i].label}
          </text>
        ))}

        {hover !== null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={top - 6} y2={tapeB} stroke="rgba(var(--tint-rgb), 0.3)" />
            <circle cx={hx} cy={pts[hover][1]} r={4} style={{ fill: INK }} />
          </g>
        )}
        <rect x={padL} y={0} width={innerW} height={H} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>

      {hr && (
        <div
          className="pointer-events-none absolute z-10 w-[12.5rem] rounded-xl px-3.5 py-3"
          style={{
            top: top - 8,
            left: tipRight ? hx + 16 : undefined,
            right: tipRight ? undefined : w - hx + 16,
            background: "rgba(var(--bg-rgb), 0.94)",
            border: `1px solid ${HAIR}`,
            boxShadow: "0 1.125rem 2.5rem -1.125rem rgba(0,0,0,.9)",
          }}
        >
          <div className="flex items-center justify-between gap-3" style={{ fontFamily: MONO, fontSize: "0.65625rem" }}>
            <span style={{ opacity: 0.85 }}>{hr.ticker}</span>
            <span style={{ opacity: 0.4 }}>{hr.label}</span>
          </div>
          <div className="mt-2.5">
            <Money n={hr.pnl} size={20} color={hr.pnl < 0 ? RED : undefined} />
          </div>
          <div className="mt-2.5 flex items-center justify-between" style={{ fontFamily: MONO, fontSize: "0.65625rem" }}>
            <span style={{ opacity: 0.45 }}>rules {hr.compliance}%</span>
            <span style={{ color: hr.state === "broken" ? RED : undefined, opacity: hr.state === "broken" ? 1 : 0.45 }}>{hr.state === "broken" ? "broken" : "clean"}</span>
          </div>
        </div>
      )}
    </div>
  );
}
