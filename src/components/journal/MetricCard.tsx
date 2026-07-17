import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface Props {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "default" | "positive" | "negative" | "accent";
  icon?: ReactNode;
}

export function MetricCard({ label, value, sub, tone = "default", icon }: Props) {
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
    <div className="premium-card flex min-w-0 flex-col p-4 sm:p-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground sm:text-[11px]">
          {label}
        </span>
        {icon && <span className={cn("icon-halo shrink-0", haloTone)}>{icon}</span>}
      </div>
      <div
        className={cn(
          "metric-num mt-3 min-w-0 truncate font-mono font-extrabold tracking-tight tabular-nums",
          "text-2xl sm:text-[26px]",
          valueClass,
        )}
        title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
      >
        {value}
      </div>
      {sub && <div className="mt-1.5 truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
