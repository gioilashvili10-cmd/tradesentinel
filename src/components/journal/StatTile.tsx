import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { MetricCard } from "@/components/journal/MetricCard";
import type { WinRateStyle as StatStyle } from "@/lib/display-prefs";
import { cn } from "@/lib/utils";

type Tone = "default" | "positive" | "negative" | "accent";
interface VisProps {
  progress: number; // 0–100
  valueText: string;
  ringText?: string;
  sub?: ReactNode;
  compact?: boolean;
  icon?: ReactNode;
}
const ACC = "var(--st-acc)";
const TRACK = "rgba(var(--tint-rgb), 0.11)";

/** Animates 0 → value once mounted so arcs and bars draw in. */
function useGrow(target: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setV(target));
    return () => window.cancelAnimationFrame(id);
  }, [target]);
  return v;
}

function Shell({ label, children, className, compact, tone }: { label: string; children: ReactNode; className?: string; compact?: boolean; tone: Tone }) {
  return (
    <div
      data-tone={tone}
      style={{ ["--st-acc" as string]: tone === "negative" ? "var(--theme-neg-accent, #ff453a)" : "var(--theme-metric-accent)" } as CSSProperties}
      className={cn(
        "premium-card dashboard-metric flex h-full min-w-0 flex-col justify-between",
        compact ? "gap-3 p-4" : "dashboard-metric-featured p-4 sm:p-[1.125rem]",
        className,
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="metric-label">{label}</span>
      </div>
      {children}
    </div>
  );
}

function Counts({ sub }: { sub: ReactNode }) {
  return <div className="metric-sub">{sub}</div>;
}

function Ring({ progress, valueText, ringText, sub, compact, icon }: VisProps) {
  const p = useGrow(Math.max(0, Math.min(100, progress)));
  const R = 46;
  const C = 2 * Math.PI * R;
  return (
    <div className="mt-1 flex min-w-0 items-center gap-4">
      <div className={cn("relative shrink-0", compact ? "h-[5.25rem] w-[5.25rem]" : "h-[4.75rem] w-[4.75rem]")}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r={R} fill="none" stroke={TRACK} strokeWidth="9" />
          <circle
            cx="60" cy="60" r={R} fill="none" stroke={ACC} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - p / 100)}
            style={{ transition: "stroke-dashoffset 1100ms cubic-bezier(.2,.8,.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className={cn("metric-num leading-none", compact ? "text-[1.35rem]" : "text-[1.15rem]")}>{ringText ?? <span className="opacity-90 [&>svg]:h-6 [&>svg]:w-6" style={{ color: ACC }}>{icon}</span>}</span>
        </div>
      </div>
      <div className="min-w-0 space-y-1">
        <div className={cn("metric-num leading-none", ringText ? "text-[1.15rem]" : compact ? "text-[1.5rem]" : "text-[1.5rem]")}>{valueText}</div>
        <Counts sub={sub} />
      </div>
    </div>
  );
}

function Badge({ progress, valueText, ringText, sub, compact, icon }: VisProps) {
  const p = useGrow(Math.max(0, Math.min(100, progress)));
  // open "C" ring: 300° of arc
  const R = 40;
  const C = 2 * Math.PI * R;
  const ARC = C * (300 / 360);
  return (
    <div className="mt-2 flex min-w-0 items-center gap-4">
      <div className={cn("relative shrink-0", compact ? "h-[4rem] w-[4rem]" : "h-[3.875rem] w-[3.875rem]")}>
        <svg viewBox="0 0 100 100" className="h-full w-full" style={{ transform: "rotate(120deg)" }} aria-hidden>
          <circle cx="50" cy="50" r={R} fill="none" stroke={TRACK} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} />
          <circle
            cx="50" cy="50" r={R} fill="none" stroke={ACC} strokeWidth="8" strokeLinecap="round"
            strokeDasharray={`${(ARC * p) / 100} ${C}`}
            style={{ transition: "stroke-dasharray 1100ms cubic-bezier(.2,.8,.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center" style={{ color: ACC }}>
          <span className={compact ? "[&>svg]:h-5 [&>svg]:w-5" : "[&>svg]:h-5 [&>svg]:w-5"}>{icon}</span>
        </div>
      </div>
      <div className="min-w-0">
        <div className={cn("metric-num leading-none", compact ? "text-[1.7rem]" : "text-[1.6rem]")}>{valueText}</div>
        <div className="mt-2"><Counts sub={sub} /></div>
      </div>
    </div>
  );
}

function Gauge({ progress, valueText, ringText, sub, compact, icon }: VisProps) {
  const p = useGrow(Math.max(0, Math.min(100, progress)));
  const TICKS = 36;
  const cx = 100, cy = 100, r1 = 78, r2 = 92;
  const ticks = Array.from({ length: TICKS + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / TICKS);
    const on = (i / TICKS) * 100 <= p + 0.001;
    return { x1: cx + r1 * Math.cos(a), y1: cy - r1 * Math.sin(a), x2: cx + r2 * Math.cos(a), y2: cy - r2 * Math.sin(a), on, i };
  });
  return (
    <div className="mt-1 min-w-0">
      <div className={cn("relative mx-auto w-full", compact ? "max-w-[10.625rem]" : "max-w-[9.375rem]")}>
        <svg viewBox="0 0 200 108" className="w-full" aria-hidden>
          {ticks.map((t) => (
            <line
              key={t.i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} strokeWidth={t.i % 6 === 0 ? 3.4 : 2.4} strokeLinecap="round"
              stroke={t.on ? ACC : TRACK}
              style={{ transition: `stroke 300ms ease ${t.i * 22}ms` }}
            />
          ))}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center">
          <div className={cn("metric-num leading-none", compact ? "text-[1.6rem]" : "text-[1.5rem]")}>{valueText}</div>
        </div>
      </div>
      <div className="mt-3 text-center"><Counts sub={sub} /></div>
    </div>
  );
}

function Segments({ progress, valueText, ringText, sub, compact, icon }: VisProps) {
  const p = useGrow(Math.max(0, Math.min(100, progress)));
  const N = 20;
  const on = Math.round((p / 100) * N);
  const bars = (
    <div className={cn("flex items-end gap-[0.1875rem]", compact ? "mt-4 h-6" : "h-8 w-[46%] shrink-0")} aria-hidden>
      {Array.from({ length: N }, (_, i) => (
        <span
          key={i}
          className="flex-1 rounded-full"
          style={{
            height: `${46 + ((i * 37) % 54)}%`,
            background: i < on ? ACC : TRACK,
            opacity: i < on ? 0.55 + (i / N) * 0.45 : 1,
            transition: `background 260ms ease ${i * 28}ms, opacity 260ms ease ${i * 28}ms`,
          }}
        />
      ))}
    </div>
  );
  if (compact) {
    return (
      <div className="mt-2 min-w-0">
        <div className="metric-num text-[1.7rem] leading-none">{valueText}</div>
        {bars}
        <div className="mt-3"><Counts sub={sub} /></div>
      </div>
    );
  }
  return (
    <div className="mt-1 flex min-w-0 items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="metric-num text-[1.6rem] leading-none">{valueText}</div>
        <div className="mt-2"><Counts sub={sub} /></div>
      </div>
      {bars}
    </div>
  );
}

function Minimal({ progress, valueText, ringText, sub, compact, icon }: VisProps) {
  const p = useGrow(Math.max(0, Math.min(100, progress)));
  return (
    <div className="mt-2 min-w-0">
      <div className={cn("metric-num leading-none", compact ? "text-[2.2rem]" : "text-[2.2rem]")}>
        {valueText}
      </div>
      <div className="relative mt-5 h-[2px] w-full rounded-full" style={{ background: TRACK }} aria-hidden>
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${p}%`, background: ACC, transition: "width 1100ms cubic-bezier(.2,.8,.2,1)" }}
        />
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${p}%`, background: ACC, transition: "left 1100ms cubic-bezier(.2,.8,.2,1)", boxShadow: `0 0 0 0.25rem color-mix(in srgb, var(--st-acc) 18%, transparent)` }}
        />
      </div>
      {ringText && <div className="mt-2 flex justify-between text-[0.625rem] opacity-50 metric-num" aria-hidden><span>0</span><span>50</span><span>100</span></div>}
      <div className="mt-2"><Counts sub={sub} /></div>
    </div>
  );
}

const STYLE_OPTIONS = ["ring", "badge", "gauge", "segments", "minimal"] as const;

/**
 * A metric tile whose look follows a style setting. `progress` is 0–100 and drives the visual
 * (how full the ring / dial / bar is); `valueText` is the real figure shown.
 */
export function StatTile({
  label, valueText, ringText, progress, sub, tone = "accent", icon, className, style, compact, fallback,
}: {
  label: string;
  valueText: string;
  ringText?: string;
  progress: number;
  sub?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  className?: string;
  style: StatStyle;
  compact?: boolean;
  /** What to render for the "classic" style. */
  fallback?: boolean;
}) {
  if (style === "classic") {
    return (
      <MetricCard className={className} featured={fallback} label={label} value={valueText} sub={sub} tone={tone} icon={icon} />
    );
  }
  const inner = { progress, valueText, ringText, sub, compact, icon };
  return (
    <Shell label={label} className={className} compact={compact} tone={tone}>
      {style === "ring" && <Ring {...inner} />}
      {style === "badge" && <Badge {...inner} />}
      {style === "gauge" && <Gauge {...inner} />}
      {style === "segments" && <Segments {...inner} />}
      {style === "minimal" && <Minimal {...inner} />}
    </Shell>
  );
}
