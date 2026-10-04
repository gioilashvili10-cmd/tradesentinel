import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface Props {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "default" | "positive" | "negative" | "accent";
  icon?: ReactNode;
  featured?: boolean;
  className?: string;
}

export function MetricCard({ label, value, sub, tone = "default", icon, featured = false, className }: Props) {
  const valueClass =
    tone === "positive" || tone === "accent"
      ? "neon-pos"
      : tone === "negative"
        ? "neon-neg"
        : "text-foreground";

  const haloTone =
    tone === "negative"
      ? "tone-negative"
      : tone === "positive" || tone === "accent"
        ? ""
        : "tone-neutral";

  return (
    <div
      className={cn(
        "premium-card dashboard-metric flex h-full min-h-[148px] min-w-0 flex-col justify-between p-5 sm:min-h-[164px] sm:p-6",
        featured && "dashboard-metric-featured",
        className,
      )}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase leading-tight tracking-[0.08em] text-muted-foreground">
          {label}
        </span>
        {icon && <span className={cn("icon-halo shrink-0", haloTone)}>{icon}</span>}
      </div>
      <div className="mt-5 min-w-0">
        <div
          className={cn(
            "metric-num min-w-0 break-words font-extrabold leading-none tabular-nums",
            featured ? "text-[1.75rem] sm:text-[2rem]" : "text-2xl sm:text-[1.7rem]",
            valueClass,
          )}
        >
          {value}
        </div>
        {sub && <div className="mt-2 min-h-4 text-[11px] font-medium leading-4 text-muted-foreground">{sub}</div>}
      </div>
    </div>
  );
}
