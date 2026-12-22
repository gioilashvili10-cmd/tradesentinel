import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type Tone = "default" | "positive" | "negative" | "accent";
type Size = "hero" | "featured" | "default";

interface Props {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  featured?: boolean;
  /** Dominant anchor tile: largest value and the tallest card. */
  hero?: boolean;
  /** Optional faint trend line drawn behind the value (hero tiles). */
  spark?: number[];
  className?: string;
}

function toneClasses(tone: Tone) {
  return {
    value:
      tone === "positive" || tone === "accent"
        ? "neon-pos"
        : tone === "negative"
          ? "neon-neg"
          : "text-foreground",
    halo:
      tone === "negative"
        ? "tone-negative"
        : tone === "positive" || tone === "accent"
          ? ""
          : "tone-neutral",
  };
}

const VALUE_SIZE: Record<Size, string> = {
  hero: "text-[1.9rem] sm:text-[2.4rem]",
  featured: "text-[1.5rem] sm:text-[1.75rem]",
  default: "text-[1.25rem] sm:text-[1.4rem]",
};

interface BodyProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  size: Size;
}

/** Shared micro-hierarchy: quiet label, dominant value, light gray description. */
function MetricBody({ label, value, sub, tone = "default", icon, size }: BodyProps) {
  const t = toneClasses(tone);
  return (
    <>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="metric-label">{label}</span>
        {icon && <span className={cn("icon-halo shrink-0", t.halo)}>{icon}</span>}
      </div>
      <div className="mt-4 min-w-0">
        <div
          className={cn(
            "metric-num metric-value min-w-0 break-words font-extrabold leading-none tabular-nums",
            VALUE_SIZE[size],
            t.value,
          )}
        >
          {value}
        </div>
        {sub && <div className="metric-sub mt-1.5 min-h-4">{sub}</div>}
      </div>
    </>
  );
}

export function MetricCard({
  label,
  value,
  sub,
  tone = "default",
  icon,
  featured = false,
  hero = false,
  spark,
  className,
}: Props) {
  const size: Size = hero ? "hero" : featured ? "featured" : "default";
  return (
    <div
      data-tone={tone}
      className={cn(
        "premium-card dashboard-metric relative flex h-full min-w-0 flex-col justify-between overflow-hidden p-4 sm:p-[1.125rem]",
        hero && "dashboard-metric-hero",
        featured && !hero && "dashboard-metric-featured",
        className,
      )}
    >
      {spark && spark.length > 1 && <Spark data={spark} tone={tone} />}
      <div className="relative flex h-full min-w-0 flex-col justify-between"><MetricBody label={label} value={value} sub={sub} tone={tone} icon={icon} size={size} /></div>
    </div>
  );
}

/** Quiet area-line behind a tile's value: the shape of the number, not another number. */
function Spark({ data, tone }: { data: number[]; tone: Tone }) {
  const W = 300, H = 80, P = 6;
  const lo = Math.min(...data), hi = Math.max(...data);
  const span = hi - lo || 1;
  const pts = data.map((v, i) => [P + (i / (data.length - 1)) * (W - P * 2), H - P - ((v - lo) / span) * (H - P * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const area = `${line}L${pts[pts.length - 1][0]},${H}L${pts[0][0]},${H}Z`;
  const rgb = tone === "negative" ? "var(--theme-neg-rgb)" : "var(--theme-metric-rgb)";
  const id = `mc-sp-${tone}`;
  return (
    <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[78%] w-[56%]" style={{ WebkitMaskImage: "linear-gradient(90deg, transparent, #000 40%)", maskImage: "linear-gradient(90deg, transparent, #000 40%)" }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: `rgba(${rgb},0.22)` }} />
          <stop offset="100%" style={{ stopColor: `rgba(${rgb},0)` }} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" style={{ stroke: `rgba(${rgb},0.75)` }} />
    </svg>
  );
}

/** One glass tile that holds several related stats separated by hairlines. */
export function MetricGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("premium-card apple-group", className)}>{children}</div>;
}

interface CellProps {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  className?: string;
}

export function MetricCell({ label, value, sub, tone = "default", icon, className }: CellProps) {
  return (
    <div
      data-tone={tone}
      className={cn("apple-cell flex min-w-0 flex-col justify-between p-5 sm:p-6", className)}
    >
      <MetricBody label={label} value={value} sub={sub} tone={tone} icon={icon} size="default" />
    </div>
  );
}
