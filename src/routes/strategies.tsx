import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Plus, Target, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StrategyCard } from "@/components/strategies/StrategyCard";
import { StrategyForm } from "@/components/strategies/StrategyForm";
import {
  loadStrategies,
  saveStrategies,
  createStrategy,
  updateStrategy,
  deleteStrategy,
  duplicateStrategy,
  computeStrategyMetrics,
  buildTradeFromStrategy,
  onStrategiesChange,
  type Strategy,
} from "@/lib/strategies";
import { loadTrades } from "@/lib/trades";
import { toast } from "sonner";

export const Route = createFileRoute("/strategies")({
  component: StrategiesPage,
  head: () => ({
    meta: [
      { title: "Strategy Playbook — Trade Sentinel" },
      { name: "description", content: "Save, analyze, and one-click log your proven setups." },
      { property: "og:title", content: "Strategy Playbook — Trade Sentinel" },
      { property: "og:description", content: "Save, analyze, and one-click log your proven setups." },
      { property: "og:type", content: "website" },
    ],
  }),
});

function StrategiesPage() {
  const navigate = useNavigate();
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Strategy | undefined>();
  const [tab, setTab] = useState("active");

  useEffect(() => {
    setStrategies(loadStrategies());
    return onStrategiesChange(() => setStrategies(loadStrategies()));
  }, []);

  const allTrades = useMemo(() => loadTrades(false), []);

  const filtered = useMemo(() => {
    if (tab === "all") return strategies;
    if (tab === "archived") return strategies.filter((s) => !s.active);
    return strategies.filter((s) => s.active);
  }, [strategies, tab]);

  const totals = useMemo(() => {
    const metrics = filtered.map((s) => computeStrategyMetrics(s.id, allTrades));
    return metrics.reduce(
      (acc, m) => {
        acc.trades += m.totalTrades;
        acc.pnl += m.netPnL;
        acc.wins += m.wins;
        acc.losses += m.losses;
        return acc;
      },
      { trades: 0, pnl: 0, wins: 0, losses: 0 },
    );
  }, [filtered, allTrades]);

  function handleSave(partial: Omit<Strategy, "id" | "createdAt" | "updatedAt" | "active">) {
    createStrategy(partial);
    toast.success("Strategy added to playbook");
    setStrategies(loadStrategies());
  }

  function handleUpdate(updated: Strategy) {
    updateStrategy(updated.id, updated);
    toast.success("Strategy updated");
    setStrategies(loadStrategies());
    setEditing(undefined);
    setFormOpen(false);
  }

  function handleDuplicate(id: string) {
    duplicateStrategy(id);
    toast.success("Strategy duplicated");
    setStrategies(loadStrategies());
  }

  function handleDelete(id: string) {
    deleteStrategy(id);
    toast.success("Strategy deleted");
    setStrategies(loadStrategies());
  }

  function handleToggleActive(id: string) {
    const s = strategies.find((x) => x.id === id);
    if (!s) return;
    updateStrategy(id, { active: !s.active });
    toast.success(s.active ? "Strategy archived" : "Strategy activated");
    setStrategies(loadStrategies());
  }

  function handleLog(strategy: Strategy) {
    const params = new URLSearchParams();
    params.set("prefill", JSON.stringify(buildTradeFromStrategy(strategy)));
    navigate({ to: "/log", search: params.toString() });
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
              <BookOpen className="h-6 w-6 text-primary" />
              Strategy Playbook
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Save your proven setups, track their performance, and log trades in one click.
            </p>
          </div>
          <Button
            onClick={() => {
              setEditing(undefined);
              setFormOpen(true);
            }}
            className="gap-2"
            style={{ boxShadow: "0 0 20px rgba(var(--theme-ui-rgb),0.25)" }}
          >
            <Plus className="h-4 w-4" />
            Add Strategy
          </Button>
        </div>

        {/* Totals */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryTile label="Strategies" value={filtered.length} icon={<Target className="h-3.5 w-3.5" />} />
          <SummaryTile
            label="Total Trades"
            value={totals.trades}
            icon={<BookOpen className="h-3.5 w-3.5" />}
          />
          <SummaryTile
            label="Combined P&L"
            value={`${totals.pnl >= 0 ? "+" : "-"}$${Math.abs(totals.pnl).toFixed(2)}`}
            tone={totals.pnl >= 0 ? "positive" : totals.pnl < 0 ? "negative" : "neutral"}
            icon={<BookOpen className="h-3.5 w-3.5" />}
          />
          <SummaryTile
            label="Win / Loss"
            value={`${totals.wins} / ${totals.losses}`}
            icon={<BookOpen className="h-3.5 w-3.5" />}
          />
        </div>

        {/* Tabs */}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="border border-border/60 bg-background/50">
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="archived">Archived</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 bg-card/50 py-16 text-center">
            <div
              className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-3xl"
              style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),0.15)" }}
            >
              🎯
            </div>
            <h3 className="mt-5 text-lg font-semibold text-foreground">
              {tab === "archived" ? "No archived strategies" : "No strategies yet"}
            </h3>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              {tab === "archived"
                ? "Archived strategies hide from the log flow but keep their trade history."
                : "Build your first playbook setup to speed up journaling and isolate performance."}
            </p>
            {tab !== "archived" && (
              <Button
                onClick={() => {
                  setEditing(undefined);
                  setFormOpen(true);
                }}
                variant="outline"
                className="mt-5 gap-2"
              >
                <Plus className="h-4 w-4" />
                Create Strategy
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((s) => (
              <StrategyCard
                key={s.id}
                strategy={s}
                metrics={computeStrategyMetrics(s.id, allTrades)}
                onEdit={(strategy) => {
                  setEditing(strategy);
                  setFormOpen(true);
                }}
                onDuplicate={handleDuplicate}
                onDelete={handleDelete}
                onToggleActive={handleToggleActive}
                onLog={handleLog}
              />
            ))}
          </div>
        )}
      </div>

      <StrategyForm
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
        strategy={editing}
        onSave={handleSave}
        onUpdate={handleUpdate}
      />
    </div>
  );
}

function SummaryTile({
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
    <div className="rounded-2xl border border-border/40 bg-card p-4">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={`mt-1 font-mono text-xl font-bold tracking-tight ${toneClass}`}>{value}</div>
    </div>
  );
}
