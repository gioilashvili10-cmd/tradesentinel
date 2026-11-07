import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { computePerformanceScore } from "@/lib/performance";
import type { Trade } from "@/lib/trades";
import { useDisplayPrefs, type ScoreStyle } from "@/lib/display-prefs";
import { easeInOutCubic, stage, useReveal } from "@/lib/use-reveal";
import { cn } from "@/lib/utils";

export interface ScoreDim {
  label: string;
  value: number; // 0–100
  detail?: string;
  note?: string;
}

const ACC = "var(--theme-metric-accent)";
const TRACK = "rgba(var(--tint-rgb), 0.1)";
const GRID = "rgba(var(--tint-rgb), 0.14)";
const LABEL = "rgba(var(--tint-rgb), 0.72)";

const quality = (v: number) => (v >= 70 ? ACC : v >= 40 ? "#f5b94a" : "var(--theme-neg-accent)");
const clamp = (n: number) => Math.max(0, Math.min(100, n));
const grade = (s: number) => (s >= 85 ? "Excellent" : s >= 70 ? "Strong" : s >= 50 ? "Developing" : "Needs work");

function BigScore({ score, reveal, size }: { score: number; reveal: number; size: string }) {
  return (
    <span className={cn("metric-num font-extrabold leading-none tabular-nums", size)} style={{ color: ACC }}>
      {(score * easeInOutCubic(reveal)).toFixed(2)}
    </span>
  );
}

/* ----------------------------------------------------------------------- Radar */
const SHORT: Record<string, string> = { "Win %": "WIN", "Profit Factor": "PF", "Avg Win/Loss": "W/L", "Recovery Factor": "REC", "Max Drawdown": "DD", "Consistency": "CONS" };

/** The shape of your edge: one hexagon, the real number behind every corner, and a marker on the weakest link. */
function Radar({ dims, score, reveal, compact }: VProps) {
  const n = dims.length;
  const cx = 120, cy = 118, R = 78;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number, r = R) => [cx + r * (v / 100) * Math.cos(ang(i)), cy + r * (v / 100) * Math.sin(ang(i))] as const;
  const poly = (v: (i: number) => number) => dims.map((_, i) => pt(i, v(i)).join(",")).join(" ");
  const g = easeInOutCubic(reveal);
  const [hov, setHov] = useState<number | null>(null);
  const weakest = dims.reduce((w, d, i) => (d.value < dims[w].value ? i : w), 0);
  const strongest = dims.reduce((w, d, i) => (d.value > dims[w].value ? i : w), 0);
  const uid = useMemo(() => Math.random().toString(36).slice(2, 7), []);
  const svg = (
    <svg viewBox="0 0 240 236" className={cn("mx-auto w-full shrink-0", compact ? "max-w-[230px]" : "max-w-[290px]")} role="img" aria-label="Performance shape">
      <defs>
        <radialGradient id={`rg-${uid}`} cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="var(--theme-metric-accent)" stopOpacity="0.5" />
          <stop offset="100%" stopColor="var(--theme-metric-accent)" stopOpacity="0.08" />
        </radialGradient>
      </defs>
      {[33, 66, 100].map((l) => (
        <polygon key={l} points={poly(() => l)} fill="none" stroke={GRID} strokeWidth="1" />
      ))}
      {dims.map((_, i) => {
        const [x, y] = pt(i, 100);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={GRID} strokeWidth="1" strokeDasharray="1 4" />;
      })}
      {/* the 70-point "strong" line */}
      <polygon points={poly(() => 70)} fill="none" stroke={ACC} strokeOpacity="0.4" strokeWidth="1" strokeDasharray="3 4" />
      <polygon points={poly((i) => clamp(dims[i].value) * g)} fill={`url(#rg-${uid})`} stroke={ACC} strokeWidth="1.8" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 7px color-mix(in srgb, var(--theme-metric-accent) 45%, transparent))" }} />
      {dims.map((d, i) => {
        const [x, y] = pt(i, clamp(d.value) * g);
        const [lx, ly] = pt(i, 100, R + 17);
        const c = Math.cos(ang(i));
        const anchor = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end";
        const on = hov === i;
        const weak = i === weakest && dims.length > 1 && d.value < 70;
        return (
          <g key={d.label} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} style={{ cursor: "default" }}>
            {weak && <circle cx={x} cy={y} r="9" fill="none" stroke="var(--theme-neg-accent)" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="2 2" />}
            <circle cx={x} cy={y} r={on ? 4.6 : 3} fill={quality(d.value)} style={{ transition: "r 120ms" }} />
            <text x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle" fontSize="10" fontWeight="700" letterSpacing="0.08em" style={{ fill: on ? ACC : LABEL, transition: "fill 120ms" }}>
              {SHORT[d.label] ?? d.label}
            </text>
            <circle cx={x} cy={y} r="14" fill="transparent" />
          </g>
        );
      })}
    </svg>
  );
  if (compact) {
    return <div>{svg}<div className="mt-1 text-center"><BigScore score={score} reveal={reveal} size="text-xl" /></div></div>;
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="mx-auto w-full max-w-[290px] shrink-0 sm:mx-0">{svg}</div>
        <ul className="min-w-[250px] flex-1 divide-y divide-white/[0.06]">
          {dims.map((d, i) => {
            const on = hov === i;
            return (
              <li key={d.label} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} className="py-2.5 first:pt-0 last:pb-0" style={{ opacity: 0.35 + 0.65 * easeInOutCubic(stage(reveal, i, dims.length, 0.6)) }}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[12.5px]" style={{ color: on ? "var(--foreground)" : LABEL }}>{d.label}</span>
                  <span className="metric-num text-[1.05rem] font-bold leading-none" style={{ color: quality(d.value) }}>{d.detail ?? Math.round(d.value)}</span>
                </div>
                <div className="relative mt-2 h-[4px] rounded-full" style={{ background: TRACK }}>
                  <div className="h-full rounded-full" style={{ width: `${clamp(d.value) * easeInOutCubic(stage(reveal, i, dims.length))}%`, background: quality(d.value), boxShadow: on ? `0 0 10px ${quality(d.value)}` : undefined }} />
                  <span className="absolute -top-[3px] h-[10px] w-px" style={{ left: "70%", background: "rgba(var(--tint-rgb), 0.35)" }} />
                </div>
                {d.note && <div className="mt-1 text-[11px] text-muted-foreground/80">{d.note}</div>}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t border-white/[0.07] pt-4">
        <div className="flex items-end gap-3">
          <BigScore score={score} reveal={reveal} size="text-[2.6rem]" />
          <span className="pb-1 text-[12px] text-muted-foreground">/ 100 · {grade(score)}</span>
        </div>
        <div className="text-right text-[12px] leading-relaxed text-muted-foreground">
          <div><span style={{ color: "var(--theme-neg-accent)" }}>▼</span> Weakest link <b className="font-semibold text-foreground">{dims[weakest]?.label}</b></div>
          <div><span style={{ color: ACC }}>▲</span> Your edge <b className="font-semibold text-foreground">{dims[strongest]?.label}</b></div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ Ring */
function Ring({ dims, score, reveal, compact }: VProps) {
  const R = 54, C = 2 * Math.PI * R, ARC = C * 0.75;
  const g = easeInOutCubic(reveal);
  return (
    <div className={cn("flex min-w-0 gap-6", compact ? "flex-col items-center" : "flex-col items-center sm:flex-row sm:items-center")}>
      <div className={cn("relative shrink-0", compact ? "h-[120px] w-[120px]" : "h-[168px] w-[168px]")}>
        <svg viewBox="0 0 140 140" className="h-full w-full" style={{ transform: "rotate(135deg)" }} aria-hidden>
          <circle cx="70" cy="70" r={R} fill="none" stroke={TRACK} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} />
          <circle cx="70" cy="70" r={R} fill="none" stroke={ACC} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(ARC * clamp(score) * g) / 100} ${C}`} />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <BigScore score={score} reveal={reveal} size={compact ? "text-[1.5rem]" : "text-[2.1rem]"} />
            <div className="mt-1.5 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{grade(score)}</div>
          </div>
        </div>
      </div>
      {!compact && (
        <ul className="grid w-full min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
          {dims.map((d, i) => (
            <li key={d.label} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                <span className="truncate text-muted-foreground">{d.label}</span>
                <span className="metric-num font-semibold">{Math.round(d.value)}</span>
              </div>
              <div className="mt-1.5 h-[3px] overflow-hidden rounded-full" style={{ background: TRACK }}>
                <div className="h-full rounded-full" style={{ width: `${clamp(d.value) * easeInOutCubic(stage(reveal, i, dims.length))}%`, background: ACC }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------ Bars */
function Bars({ dims, score, reveal, compact }: VProps) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <BigScore score={score} reveal={reveal} size={compact ? "text-[2rem]" : "text-[3.2rem]"} />
        <span className="pb-1 text-[12px] text-muted-foreground">{grade(score)} · out of 100</span>
      </div>
      <ul className={cn("mt-5 space-y-3.5", compact && "mt-3 space-y-2.5")}>
        {dims.slice(0, compact ? 4 : dims.length).map((d, i) => (
          <li key={d.label}>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <span className="text-muted-foreground">{d.label}</span>
              <span className="metric-num font-semibold">{Math.round(d.value)}</span>
            </div>
            <div className="mt-1.5 h-[6px] overflow-hidden rounded-full" style={{ background: TRACK }}>
              <div className="h-full rounded-full" style={{ width: `${clamp(d.value) * easeInOutCubic(stage(reveal, i, dims.length))}%`, background: ACC }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------------ Dial */
function Dial({ dims, score, reveal, compact }: VProps) {
  const TICKS = 40;
  const cx = 110, cy = 108, r1 = 70, r2 = 100;
  const g = easeInOutCubic(reveal);
  const lit = clamp(score) * g;
  return (
    <div>
      <div className={cn("relative mx-auto w-full", compact ? "max-w-[190px]" : "max-w-[300px]")}>
        <svg viewBox="0 0 220 118" className="w-full" aria-hidden>
          {Array.from({ length: TICKS + 1 }, (_, i) => {
            const a = Math.PI * (1 - i / TICKS);
            return (
              <line
                key={i}
                x1={cx + r1 * Math.cos(a)} y1={cy - r1 * Math.sin(a)} x2={cx + r2 * Math.cos(a)} y2={cy - r2 * Math.sin(a)}
                strokeWidth={i % 10 === 0 ? 3.4 : 2.4} strokeLinecap="round"
                stroke={(i / TICKS) * 100 <= lit + 0.001 ? ACC : TRACK}
              />
            );
          })}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <BigScore score={score} reveal={reveal} size={compact ? "text-[1.45rem]" : "text-[2.2rem]"} />
          <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{grade(score)}</div>
        </div>
      </div>
      {!compact && (
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {dims.map((d) => (
            <div key={d.label} className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
              <div className="truncate text-[11px] text-muted-foreground">{d.label}</div>
              <div className="metric-num mt-1 text-[1.15rem] font-bold leading-none">{Math.round(d.value)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- Minimal */
function Minimal({ dims, score, reveal, compact }: VProps) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <BigScore score={score} reveal={reveal} size={compact ? "text-[2.6rem]" : "text-[4.4rem]"} />
        <span className="text-[13px] text-muted-foreground">/ 100</span>
      </div>
      <div className="mt-1 text-[12.5px] text-muted-foreground">{grade(score)}</div>
      {!compact && (
        <dl className="mt-6 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
          {dims.map((d, i) => (
            <div key={d.label} className="flex items-baseline justify-between border-t border-white/[0.07] py-3 text-[13px]" style={{ opacity: easeInOutCubic(stage(reveal, i, dims.length, 0.6)) }}>
              <dt className="text-muted-foreground">{d.label}</dt>
              <dd className="metric-num font-semibold">{Math.round(d.value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

interface VProps {
  dims: ScoreDim[];
  score: number;
  reveal: number;
  compact?: boolean;
}

/** Header mark: a small live ring that fills to the current score (not a decorative icon). */
function ScoreMark({ score }: { score: number }) {
  const R = 15, C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0" role="img" aria-label={`Score ${score.toFixed(0)}`}>
      <circle cx="20" cy="20" r={R} fill="none" stroke={TRACK} strokeWidth="4" />
      <circle cx="20" cy="20" r={R} fill="none" stroke={ACC} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(C * clamp(score)) / 100} ${C}`} transform="rotate(-90 20 20)" />
      <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: "currentColor" }}>{Math.round(score)}</text>
    </svg>
  );
}

/** Body of the Performance Score tile; also used for the Settings previews. */
export function ScoreView({ dims, score, style, compact }: { dims: ScoreDim[]; score: number; style: ScoreStyle; compact?: boolean }) {
  const reveal = useReveal(style + ":" + score.toFixed(2), 1200);
  const p = { dims, score, reveal, compact };
  return (
    <>
      {style === "radar" && <Radar {...p} />}
      {style === "ring" && <Ring {...p} />}
      {style === "bars" && <Bars {...p} />}
      {style === "dial" && <Dial {...p} />}
      {style === "minimal" && <Minimal {...p} />}
    </>
  );
}

export function PerformanceScore({ trades }: { trades: Trade[] }) {
  const { prefs } = useDisplayPrefs();
  const { dimensions, score } = useMemo(() => computePerformanceScore(trades), [trades]);
  const dims = useMemo(() => dimensions.map((d) => ({ label: d.label, value: d.value, detail: d.detail, note: d.note })), [dimensions]);

  return (
    <Card className="dashboard-widget relative h-full overflow-hidden p-5 sm:p-6">
      <div className="mb-6 flex items-center gap-3.5">
        <ScoreMark score={score} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-tight tracking-tight">Performance Score</h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">Six measures of how you trade</p>
        </div>
      </div>
      <ScoreView dims={dims} score={score} style={prefs.scoreStyle} />
    </Card>
  );
}
