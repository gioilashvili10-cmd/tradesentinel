import { Card } from "@/components/ui/card";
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
  const toneClass =
    tone === "positive"
      ? "text-primary"
      : tone === "negative"
        ? "text-destructive"
        : tone === "accent"
          ? "text-primary"
          : "text-foreground";

  return (
    <Card className="relative flex min-w-0 flex-col overflow-hidden border-border/60 bg-card/80 p-4 backdrop-blur transition-colors hover:border-primary/40 sm:p-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">
          {label}
        </span>
        {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
      </div>
      <div
        className={cn(
          "metric-num mt-2 min-w-0 truncate font-semibold tracking-tight tabular-nums",
          "text-xl sm:text-2xl",
          toneClass,
        )}
        title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
      >
        {value}
      </div>

      {sub && <div className="mt-1 truncate text-[11px] text-muted-foreground">{sub}</div>}
      {tone === "accent" && (
        <div className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-primary/10 blur-2xl" />
      )}
    </Card>
  );
}
