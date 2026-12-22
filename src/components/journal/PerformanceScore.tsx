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
/** Quiet, editorial layout: one large light number, a hairline shape, six honest lines. */
function Radar({ dims, score, reveal, compact }: VProps) {
  const n = dims.length;
  const cx = 70, cy = 70, R = 54;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) => [cx + R * (v / 100) * Math.cos(ang(i)), cy + R * (v / 100) * Math.sin(ang(i))] as const;
  const poly = (v: (i: number) => number) => dims.map((_, i) => pt(i, v(i)).join(",")).join(" ");
  const g = easeInOutCubic(reveal);
  const weakest = dims.reduce((w, d, i) => (d.value < dims[w].value ? i : w), 0);
  const shape = (
    <svg viewBox="0 0 140 140" className={cn("shrink-0", compact ? "h-[9.375rem] w-[9.375rem]" : "h-[8.25rem] w-[8.25rem]")} role="img" aria-label="Performance shape">
      <polygon points={poly(() => 100)} fill="none" stroke={GRID} strokeWidth="0.8" />
      <polygon points={poly(() => 50)} fill="none" stroke={GRID} strokeWidth="0.8" />
      <polygon points={poly((i) => clamp(dims[i].value) * g)} fill="color-mix(in srgb, var(--theme-metric-accent) 9%, transparent)" stroke={ACC} strokeWidth="1.1" strokeLinejoin="round" />
      {dims.map((d, i) => {
        const [x, y] = pt(i, clamp(d.value) * g);
        return i === weakest && d.value < 70 ? <circle key={d.label} cx={x} cy={y} r="2.6" fill="var(--theme-neg-accent)" /> : null;
      })}
    </svg>
  );
  if (compact) return <div className="flex flex-col items-center">{shape}<div className="mt-1"><BigScore score={score} reveal={reveal} size="text-xl" /></div></div>;
  return (
    <div className="grid items-center gap-x-14 gap-y-8 md:grid-cols-[auto_1fr]">
      <div className="flex items-center gap-7 md:flex-col md:items-start md:gap-6">
        <div>
          <div className="metric-num leading-none tabular-nums" style={{ color: "var(--foreground)", fontSize: "4.6rem", fontWeight: 200, letterSpacing: "-0.045em" }}>
            {Math.round(score * easeInOutCubic(reveal))}
          </div>
          <div className="mt-2.5 flex items-center gap-2 text-[0.65625rem] font-medium uppercase tracking-[0.22em] text-muted-foreground">
            <span className="h-px w-5" style={{ background: ACC }} />
            {grade(score)}
          </div>
        </div>
        {shape}
      </div>
      <ul className="min-w-0">
        {dims.map((d, i) => {
          const weak = i === weakest && d.value < 70;
          const col = weak ? "var(--theme-neg-accent)" : ACC;
          return (
            <li key={d.label} title={d.note} className="border-b border-white/[0.06] py-3.5 first:pt-0 last:border-b-0 last:pb-0" style={{ opacity: 0.3 + 0.7 * easeInOutCubic(stage(reveal, i, dims.length, 0.6)) }}>
              <div className="flex items-baseline justify-between gap-4">
                <span className="flex items-baseline gap-2 text-[0.78125rem] text-muted-foreground">
                  {d.label}
                  {weak && <span className="text-[0.59375rem] font-medium uppercase tracking-[0.18em]" style={{ color: col }}>weakest</span>}
                </span>
                <span className="metric-num text-[0.9375rem] font-medium tabular-nums">{d.detail ?? Math.round(d.value)}</span>
              </div>
              <div className="mt-2.5 h-px w-full" style={{ background: TRACK }}>
                <div className="h-[2px] -translate-y-[0.5px] rounded-full" style={{ width: `${clamp(d.value) * easeInOutCubic(stage(reveal, i, dims.length))}%`, background: col, opacity: weak ? 1 : 0.8 }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------------ Ring */
function Ring({ dims, score, reveal, compact }: VProps) {
  const R = 54, C = 2 * Math.PI * R, ARC = C * 0.75;
  const g = easeInOutCubic(reveal);
  return (
    <div className={cn("flex min-w-0 gap-6", compact ? "flex-col items-center" : "flex-col items-center sm:flex-row sm:items-center")}>
      <div className={cn("relative shrink-0", compact ? "h-[7.5rem] w-[7.5rem]" : "h-[10.5rem] w-[10.5rem]")}>
        <svg viewBox="0 0 140 140" className="h-full w-full" style={{ transform: "rotate(135deg)" }} aria-hidden>
          <circle cx="70" cy="70" r={R} fill="none" stroke={TRACK} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} />
          <circle cx="70" cy="70" r={R} fill="none" stroke={ACC} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(ARC * clamp(score) * g) / 100} ${C}`} />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <BigScore score={score} reveal={reveal} size={compact ? "text-[1.5rem]" : "text-[2.1rem]"} />
            <div className="mt-1.5 text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground">{grade(score)}</div>
          </div>
        </div>
      </div>
      {!compact && (
        <ul className="grid w-full min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
          {dims.map((d, i) => (
            <li key={d.label} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-[0.78125rem]">
                <span className="truncate text-muted-foreground">{d.label}</span>
                <span className="metric-num font-semibold">{Math.round(d.value)}</span>
              </div>
              <div className="mt-1.5 h-[0.1875rem] overflow-hidden rounded-full" style={{ background: TRACK }}>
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
        <span className="pb-1 text-[0.75rem] text-muted-foreground">{grade(score)} · out of 100</span>
      </div>
      <ul className={cn("mt-5 space-y-3.5", compact && "mt-3 space-y-2.5")}>
        {dims.slice(0, compact ? 4 : dims.length).map((d, i) => (
          <li key={d.label}>
            <div className="flex items-baseline justify-between text-[0.78125rem]">
              <span className="text-muted-foreground">{d.label}</span>
              <span className="metric-num font-semibold">{Math.round(d.value)}</span>
            </div>
            <div className="mt-1.5 h-[0.375rem] overflow-hidden rounded-full" style={{ background: TRACK }}>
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
      <div className={cn("relative mx-auto w-full", compact ? "max-w-[11.875rem]" : "max-w-[18.75rem]")}>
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
          <div className="mt-1 text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">{grade(score)}</div>
        </div>
      </div>
      {!compact && (
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {dims.map((d) => (
            <div key={d.label} className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-3 py-2.5">
              <div className="truncate text-[0.6875rem] text-muted-foreground">{d.label}</div>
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
        <span className="text-[0.8125rem] text-muted-foreground">/ 100</span>
      </div>
      <div className="mt-1 text-[0.78125rem] text-muted-foreground">{grade(score)}</div>
      {!compact && (
        <dl className="mt-6 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
          {dims.map((d, i) => (
            <div key={d.label} className="flex items-baseline justify-between border-t border-white/[0.07] py-3 text-[0.8125rem]" style={{ opacity: easeInOutCubic(stage(reveal, i, dims.length, 0.6)) }}>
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
          <h3 className="text-[0.9375rem] font-semibold leading-tight tracking-tight">Performance Score</h3>
          <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Six measures of how you trade</p>
        </div>
      </div>
      <ScoreView dims={dims} score={score} style={prefs.scoreStyle} />
    </Card>
  );
}
