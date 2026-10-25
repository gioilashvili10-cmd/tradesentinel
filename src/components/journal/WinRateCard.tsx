import { useEffect, useState, type ReactNode } from "react";
import { Percent } from "lucide-react";
import { MetricCard } from "@/components/journal/MetricCard";
import { useDisplayPrefs, type WinRateStyle } from "@/lib/display-prefs";
import { cn } from "@/lib/utils";

interface Props {
  rate: number; // 0–100
  wins: number;
  losses: number;
  className?: string;
  /** Force a style (used by the Settings preview). */
  styleOverride?: WinRateStyle;
  /** Compact tile for previews. */
  compact?: boolean;
}

const ACC = "var(--theme-metric-accent)";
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

function Shell({ label, children, className, compact }: { label: string; children: ReactNode; className?: string; compact?: boolean }) {
  return (
    <div
      data-tone="accent"
      className={cn(
        "premium-card dashboard-metric flex h-full min-w-0 flex-col justify-between",
        compact ? "gap-3 p-4" : "dashboard-metric-featured p-5 sm:p-6",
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

function Counts({ wins, losses }: { wins: number; losses: number }) {
  return (
    <div className="metric-sub">
      {wins} wins · {losses} losses
    </div>
  );
}

function Ring({ rate, wins, losses, compact }: Omit<Props, "className" | "styleOverride">) {
  const p = useGrow(Math.max(0, Math.min(100, rate)));
  const R = 46;
  const C = 2 * Math.PI * R;
  return (
    <div className="mt-2 flex min-w-0 items-center gap-5">
      <div className={cn("relative shrink-0", compact ? "h-[84px] w-[84px]" : "h-[112px] w-[112px]")}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r={R} fill="none" stroke={TRACK} strokeWidth="9" />
          <circle
            cx="60" cy="60" r={R} fill="none" stroke={ACC} strokeWidth="9" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - p / 100)}
            style={{ transition: "stroke-dashoffset 1100ms cubic-bezier(.2,.8,.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <span className={cn("metric-num leading-none", compact ? "text-[1.35rem]" : "text-[1.9rem]")}>{rate.toFixed(0)}<span className="text-[0.55em]">%</span></span>
        </div>
      </div>
      <div className="min-w-0 space-y-1">
        <div className="metric-num text-[1.15rem] leading-none">{rate.toFixed(1)}%</div>
        <Counts wins={wins} losses={losses} />
      </div>
    </div>
  );
}

function Badge({ rate, wins, losses, compact }: Omit<Props, "className" | "styleOverride">) {
  const p = useGrow(Math.max(0, Math.min(100, rate)));
  // open "C" ring: 300° of arc
  const R = 40;
  const C = 2 * Math.PI * R;
  const ARC = C * (300 / 360);
  return (
    <div className="mt-2 flex min-w-0 items-center gap-4">
      <div className={cn("relative shrink-0", compact ? "h-[64px] w-[64px]" : "h-[84px] w-[84px]")}>
        <svg viewBox="0 0 100 100" className="h-full w-full" style={{ transform: "rotate(120deg)" }} aria-hidden>
          <circle cx="50" cy="50" r={R} fill="none" stroke={TRACK} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} />
          <circle
            cx="50" cy="50" r={R} fill="none" stroke={ACC} strokeWidth="8" strokeLinecap="round"
            strokeDasharray={`${(ARC * p) / 100} ${C}`}
            style={{ transition: "stroke-dasharray 1100ms cubic-bezier(.2,.8,.2,1)" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center" style={{ color: ACC }}>
          <Percent className={compact ? "h-5 w-5" : "h-7 w-7"} strokeWidth={2.2} />
        </div>
      </div>
      <div className="min-w-0">
        <div className={cn("metric-num leading-none", compact ? "text-[1.7rem]" : "text-[2.25rem]")}>{rate.toFixed(1)}%</div>
        <div className="mt-2"><Counts wins={wins} losses={losses} /></div>
      </div>
    </div>
  );
}

function Gauge({ rate, wins, losses, compact }: Omit<Props, "className" | "styleOverride">) {
  const p = useGrow(Math.max(0, Math.min(100, rate)));
  const TICKS = 36;
  const cx = 100, cy = 100, r1 = 78, r2 = 92;
  const ticks = Array.from({ length: TICKS + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / TICKS);
    const on = (i / TICKS) * 100 <= p + 0.001;
    return { x1: cx + r1 * Math.cos(a), y1: cy - r1 * Math.sin(a), x2: cx + r2 * Math.cos(a), y2: cy - r2 * Math.sin(a), on, i };
  });
  return (
    <div className="mt-1 min-w-0">
      <div className={cn("relative mx-auto w-full", compact ? "max-w-[170px]" : "max-w-[230px]")}>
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
          <div className={cn("metric-num leading-none", compact ? "text-[1.6rem]" : "text-[2.2rem]")}>{rate.toFixed(1)}%</div>
        </div>
      </div>
      <div className="mt-3 text-center"><Counts wins={wins} losses={losses} /></div>
    </div>
  );
}

function Segments({ rate, wins, losses, compact }: Omit<Props, "className" | "styleOverride">) {
  const p = useGrow(Math.max(0, Math.min(100, rate)));
  const N = 20;
  const on = Math.round((p / 100) * N);
  return (
    <div className="mt-2 min-w-0">
      <div className={cn("metric-num leading-none", compact ? "text-[1.7rem]" : "text-[2.25rem]")}>{rate.toFixed(1)}%</div>
      <div className={cn("mt-4 flex items-end gap-[3px]", compact ? "h-6" : "h-9")} aria-hidden>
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
      <div className="mt-3"><Counts wins={wins} losses={losses} /></div>
    </div>
  );
}

function Minimal({ rate, wins, losses, compact }: Omit<Props, "className" | "styleOverride">) {
  const p = useGrow(Math.max(0, Math.min(100, rate)));
  return (
    <div className="mt-2 min-w-0">
      <div className={cn("metric-num leading-none", compact ? "text-[2.2rem]" : "text-[3.2rem]")}>
        {rate.toFixed(1)}<span className="ml-1 text-[0.45em] opacity-70">%</span>
      </div>
      <div className="relative mt-5 h-[2px] w-full rounded-full" style={{ background: TRACK }} aria-hidden>
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${p}%`, background: ACC, transition: "width 1100ms cubic-bezier(.2,.8,.2,1)" }}
        />
        <span
          className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${p}%`, background: ACC, transition: "left 1100ms cubic-bezier(.2,.8,.2,1)", boxShadow: `0 0 0 4px rgba(var(--theme-metric-rgb), 0.16)` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-[10px] opacity-50 metric-num" aria-hidden><span>0</span><span>50</span><span>100</span></div>
      <div className="mt-2"><Counts wins={wins} losses={losses} /></div>
    </div>
  );
}

/** Win Rate tile for the dashboard; its look follows Settings → Appearance → Win Rate style. */
export function WinRateCard({ rate, wins, losses, className, styleOverride, compact }: Props) {
  const { prefs } = useDisplayPrefs();
  const style = styleOverride ?? prefs.winRateStyle;
  if (style === "classic") {
    return (
      <MetricCard
        className={className}
        featured
        label="Win Rate"
        value={`${rate.toFixed(1)}%`}
        sub={`${wins} wins · ${losses} losses`}
        tone="accent"
        icon={<Percent className="h-[18px] w-[18px]" />}
      />
    );
  }
  const inner = { rate, wins, losses, compact };
  return (
    <Shell label="Win Rate" className={className} compact={compact}>
      {style === "ring" && <Ring {...inner} />}
      {style === "badge" && <Badge {...inner} />}
      {style === "gauge" && <Gauge {...inner} />}
      {style === "segments" && <Segments {...inner} />}
      {style === "minimal" && <Minimal {...inner} />}
    </Shell>
  );
}
