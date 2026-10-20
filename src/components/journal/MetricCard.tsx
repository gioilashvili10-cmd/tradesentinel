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
  hero: "text-[2.5rem] sm:text-[3.25rem]",
  featured: "text-[2rem] sm:text-[2.25rem]",
  default: "text-[1.625rem] sm:text-[1.75rem]",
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
      <div className="mt-6 min-w-0">
        <div
          className={cn(
            "metric-num metric-value min-w-0 break-words font-extrabold leading-none tabular-nums",
            VALUE_SIZE[size],
            t.value,
          )}
        >
          {value}
        </div>
        {sub && <div className="metric-sub mt-2 min-h-4">{sub}</div>}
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
  className,
}: Props) {
  const size: Size = hero ? "hero" : featured ? "featured" : "default";
  return (
    <div
      data-tone={tone}
      className={cn(
        "premium-card dashboard-metric flex h-full min-w-0 flex-col justify-between p-5 sm:p-6",
        hero && "dashboard-metric-hero",
        featured && !hero && "dashboard-metric-featured",
        className,
      )}
    >
      <MetricBody label={label} value={value} sub={sub} tone={tone} icon={icon} size={size} />
    </div>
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
