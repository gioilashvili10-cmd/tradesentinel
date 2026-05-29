import { traderRank } from "@/lib/trades";
import { Crown, Shield, Zap } from "lucide-react";

export function TraderRank({ name = "Giorgi Ilashvili", total }: { name?: string; total: number }) {
  const rank = traderRank(total);
  const Icon = rank.tier === "invader" ? Crown : rank.tier === "executor" ? Shield : Zap;

  const badge =
    rank.tier === "invader"
      ? "border-primary/60 bg-primary/15 text-primary animate-neon-pulse"
      : rank.tier === "executor"
        ? "border-primary/40 bg-primary/10 text-primary"
        : "border-border/60 bg-background/60 text-foreground/80";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/20 to-primary/5 font-mono text-sm font-semibold text-primary">
        {name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold tracking-tight text-foreground">{name}</div>
        <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{total} trades logged</div>
      </div>
      <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${badge}`}>
        <Icon className="h-3.5 w-3.5" />
        {rank.label}
      </span>
    </div>
  );
}
