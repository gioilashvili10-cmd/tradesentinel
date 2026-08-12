import { useState } from "react";
import {
  Pencil,
  Copy,
  Trash2,
  TrendingUp,
  Target,
  Zap,
  ArrowRight,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Strategy, StrategyMetrics } from "@/lib/strategies";
import { formatCurrency } from "@/lib/format";

interface Props {
  strategy: Strategy;
  metrics: StrategyMetrics;
  onEdit: (s: Strategy) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string) => void;
  onLog: (s: Strategy) => void;
}

export function StrategyCard({
  strategy,
  metrics,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleActive,
  onLog,
}: Props) {
  const [openDelete, setOpenDelete] = useState(false);

  const pnlPositive = metrics.netPnL >= 0;
  const winRate = Math.round(metrics.winRate);

  return (
    <div
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-card p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_0_40px_rgba(var(--theme-ui-rgb),0.12)] ${
        strategy.active ? "border-border/60" : "border-border/30 opacity-80"
      }`}
    >
      {/* Beam accent top */}
      <div
        className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary to-transparent opacity-60"
        style={{ boxShadow: "0 0 12px rgba(var(--theme-ui-rgb),0.4)" }}
      />

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-2xl ring-1 ring-primary/20"
            style={{ boxShadow: "0 0 18px rgba(var(--theme-ui-rgb),0.15)" }}
          >
            {strategy.icon ?? "🎯"}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold tracking-tight text-foreground">
              {strategy.name}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {strategy.ticker && (
                <span className="rounded-md bg-muted/50 px-1.5 py-0.5 font-mono font-medium uppercase tracking-wide">
                  {strategy.ticker}
                </span>
              )}
              {strategy.direction && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono font-medium ${
                    strategy.direction === "Long"
                      ? "bg-emerald-500/10 text-emerald-400"
                      : "bg-rose-500/10 text-rose-400"
                  }`}
                >
                  {strategy.direction}
                </span>
              )}
              {strategy.session && (
                <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-primary/90">
                  {strategy.session}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onToggleActive(strategy.id)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
            title={strategy.active ? "Archive" : "Activate"}
          >
            {strategy.active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button
            onClick={() => onEdit(strategy)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
            title="Edit"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={() => onDuplicate(strategy.id)}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
            title="Duplicate"
          >
            <Copy className="h-4 w-4" />
          </button>
          <Dialog open={openDelete} onOpenChange={setOpenDelete}>
            <DialogTrigger asChild>
              <button
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </DialogTrigger>
            <DialogContent className="border-border/60 bg-card">
              <DialogHeader>
                <DialogTitle className="text-foreground">Delete strategy?</DialogTitle>
                <DialogDescription className="text-muted-foreground">
                  This will remove "{strategy.name}" from your playbook. Trades already logged with
                  this strategy will keep their history.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setOpenDelete(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    onDelete(strategy.id);
                    setOpenDelete(false);
                  }}
                >
                  Delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Notes preview */}
      {strategy.notes && (
        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {strategy.notes}
        </p>
      )}

      {/* Stats grid */}
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile
          label="Trades"
          value={metrics.totalTrades}
          icon={<Target className="h-3.5 w-3.5" />}
        />
        <StatTile
          label="Win Rate"
          value={`${winRate}%`}
          tone={winRate >= 50 ? "positive" : "neutral"}
          icon={<TrendingUp className="h-3.5 w-3.5" />}
        />
        <StatTile
          label="Net P&L"
          value={formatCurrency(metrics.netPnL)}
          tone={pnlPositive ? "positive" : metrics.netPnL < 0 ? "negative" : "neutral"}
          icon={<Zap className="h-3.5 w-3.5" />}
        />
        <StatTile
          label="Avg R:R"
          value={metrics.avgRR.toFixed(2)}
          tone={metrics.avgRR >= 1.5 ? "positive" : metrics.avgRR > 0 ? "neutral" : "negative"}
          icon={<ArrowRight className="h-3.5 w-3.5" />}
        />
      </div>

      {/* Tags & Confluences */}
      <div className="mt-4 flex flex-wrap gap-1.5 empty:hidden">
        {strategy.confluences?.slice(0, 4).map((c) => (
          <span
            key={c}
            className="rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 text-[10px] font-medium text-primary"
          >
            {c}
          </span>
        ))}
        {strategy.tags?.slice(0, 3).map((t) => (
          <span
            key={t}
            className="rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
          >
            {t}
          </span>
        ))}
      </div>

      {/* Footer: log button */}
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border/40 pt-4">
        <div className="text-[10px] text-muted-foreground">
          {metrics.lastUsedAt ? (
            <>Last used {new Date(metrics.lastUsedAt).toLocaleDateString()}</>
          ) : (
            <>No trades yet</>
          )}
        </div>
        <Button
          size="sm"
          onClick={() => onLog(strategy)}
          className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
          style={{ boxShadow: "0 0 18px rgba(var(--theme-ui-rgb),0.25)" }}
        >
          <Zap className="h-3.5 w-3.5" />
          Log from Strategy
        </Button>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  tone?: "positive" | "negative" | "neutral";
}) {
  const toneClass =
    tone === "positive"
      ? "text-emerald-400"
      : tone === "negative"
      ? "text-rose-400"
      : "text-foreground";
  return (
    <div className="rounded-xl border border-border/40 bg-background/40 p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={`mt-1 font-mono text-sm font-bold tracking-tight ${toneClass}`}>{value}</div>
    </div>
  );
}
