import { ProGate } from "@/components/ProGate";
import { loadAccounts } from "@/lib/accounts";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/island-toast";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardList,
  ListChecks,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { DisciplineStreakCard } from "@/components/discipline/DisciplineStreakCard";
import { RuleBreakdown } from "@/components/discipline/RuleBreakdown";
import { DisciplinePerformanceChart } from "@/components/discipline/DisciplinePerformanceChart";
import { PostTradeChecklist } from "@/components/discipline/PostTradeChecklist";
import { loadTrades, type Trade } from "@/lib/trades";
import {
  buildCompliance,
  buildStarterRules,
  loadDisciplineSettings,
  loadReviews,
  loadRules,
  onDisciplineChange,
  saveDisciplineSettings,
  saveRules,
  type DisciplineRule,
} from "@/lib/discipline";

export const Route = createFileRoute("/discipline")({
  head: () => ({
    meta: [
      { title: "Discipline Checklist — Realm" },
      {
        name: "description",
        content:
          "Build your trading rule to-do list, review every trade against it, and grow a clean-execution streak.",
      },
      { property: "og:title", content: "Discipline Checklist — Realm" },
      {
        property: "og:description",
        content:
          "Your trading rules as a to-do list: check off each rule after every trade and track your discipline streak.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DisciplineGated,
});

function DisciplineGated() {
  return (
    <ProGate
      title="Discipline checklist"
      blurb="Turn your trading rules into a checklist, review every trade against it and grow a clean-execution streak."
      points={["Your rules as a to-do list", "Post-trade review and rule breakdown", "Discipline streaks"]}
    >
      <DisciplinePage />
    </ProGate>
  );
}

function DisciplinePage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [rules, setRules] = useState<DisciplineRule[]>([]);
  const [strictMode, setStrictMode] = useState(true);
  const [newLabel, setNewLabel] = useState("");
  const [newCritical, setNewCritical] = useState(false);
  const [reviewTrade, setReviewTrade] = useState<Trade | null>(null);
  const [version, setVersion] = useState(0);
  const [popId, setPopId] = useState<string | null>(null);

  useEffect(() => {
    const syncTrades = () => {
      // Only trades on accounts that still exist — trades left behind by
      // deleted accounts must not linger as "unreviewed".
      const ids = new Set(loadAccounts().map((a) => a.id));
      setTrades(loadTrades(false).filter((t) => t.accountId && ids.has(t.accountId)));
    };
    const syncRules = () => {
      setRules(loadRules());
      setStrictMode(loadDisciplineSettings().strictMode);
      setVersion((v) => v + 1);
    };
    syncTrades();
    syncRules();
    window.addEventListener("ts-trades-change", syncTrades);
    window.addEventListener("ts-accounts-change", syncTrades);
    window.addEventListener("storage", syncTrades);
    const off = onDisciplineChange(syncRules);
    return () => {
      window.removeEventListener("ts-trades-change", syncTrades);
      window.removeEventListener("ts-accounts-change", syncTrades);
      window.removeEventListener("storage", syncTrades);
      off();
    };
  }, []);

  const queue = useMemo(() => {
    const items = buildCompliance(trades, loadReviews(), rules, strictMode);
    const sorted = [...items].sort(
      (a, b) =>
        new Date(b.trade.datetime).getTime() - new Date(a.trade.datetime).getTime(),
    );
    return {
      todo: sorted.filter((i) => i.state === "unreviewed").slice(0, 12),
      done: sorted.filter((i) => i.state !== "unreviewed").slice(0, 8),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, rules, strictMode, version]);

  function commit(next: DisciplineRule[]) {
    setRules(next.map((r, i) => ({ ...r, sortOrder: i })));
    saveRules(next);
  }

  function addRule() {
    const label = newLabel.trim();
    if (label.length < 3) {
      toast.error("Give the rule a clear name (3+ characters).");
      return;
    }
    commit([
      ...rules,
      {
        id: crypto.randomUUID(),
        label,
        isCritical: newCritical,
        sortOrder: rules.length,
        active: true,
        createdAt: new Date().toISOString(),
      },
    ]);
    setNewLabel("");
    setNewCritical(false);
    toast.success("Rule added to your checklist");
  }

  function toggleActive(id: string) {
    commit(rules.map((r) => (r.id === id ? { ...r, active: !r.active } : r)));
  }

  function toggleCritical(id: string) {
    commit(rules.map((r) => (r.id === id ? { ...r, isCritical: !r.isCritical } : r)));
  }

  function remove(id: string) {
    commit(rules.filter((r) => r.id !== id));
    toast.success("Rule removed");
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  }

  const activeCount = rules.filter((r) => r.active).length;

  return (
    <div className="relative overflow-hidden">
      <div
        aria-hidden
        className="dsc-aurora pointer-events-none absolute inset-x-0 -top-32 h-[32.5rem]"
        style={{
          background:
            "radial-gradient(ellipse 55% 55% at 50% 30%, rgba(var(--theme-ui-rgb),0.16), transparent 70%)",
        }}
      />
      <div aria-hidden className="dsc-grid pointer-events-none absolute inset-x-0 top-0 h-[26.25rem]" />

      <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="dsc-row mb-8 flex items-center gap-3">
          <div className="icon-halo dsc-halo h-11 w-11 shrink-0 rounded-xl">
            <ListChecks className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Discipline Checklist</h1>
            <p className="text-xs text-muted-foreground">
              Your rules as a to-do list. Check them off after every trade — the streak takes care
              of itself.
            </p>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
          {/* ------------------------------- Checklist -------------------------- */}
          <Card
            className="dsc-row dsc-sheen relative border-border/60 bg-card/70 p-5 backdrop-blur"
            style={{ animationDelay: "60ms" }}
          >
            <span aria-hidden className="dsc-scanline" />
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ProgressRing value={activeCount} total={rules.length} />
                <div>
                  <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                    My rules
                  </h2>
                  <p className="metric-num mt-1 text-lg">
                    {activeCount}
                    <span className="text-sm text-muted-foreground"> / {rules.length} active</span>
                  </p>
                </div>
              </div>
              <label className="dsc-lift flex items-center gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2">
                <Switch
                  checked={strictMode}
                  onCheckedChange={(v) => {
                    setStrictMode(v);
                    saveDisciplineSettings({ strictMode: v });
                  }}
                  aria-label="Strict mode"
                />
                <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Strict mode
                </span>
              </label>
            </div>

            {/* Add row — to-do style composer */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[12.5rem] flex-1">
                <Plus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRule();
                    }
                  }}
                  maxLength={120}
                  placeholder="Add a rule… e.g. Waited for confirmation candle"
                  className="pl-9"
                />
              </div>
              <button
                type="button"
                onClick={() => setNewCritical((v) => !v)}
                aria-pressed={newCritical}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-[0.6875rem] font-bold uppercase tracking-wider transition-all ${
                  newCritical
                    ? "border-destructive/50 bg-destructive/15 text-destructive"
                    : "border-border/60 bg-background/40 text-muted-foreground hover:border-destructive/40"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" /> Critical
              </button>
              <button
                type="button"
                onClick={addRule}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-[0.6875rem] font-bold uppercase tracking-wider text-primary transition-all hover:bg-primary/20 hover:shadow-[0_0_1.125rem_-0.375rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {rules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/60 bg-background/40 p-6 text-center">
                  <p className="text-sm text-muted-foreground">
                    No rules yet. Start from a proven set and edit freely.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      commit(buildStarterRules());
                      toast.success("Starter checklist loaded");
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Load starter rules
                  </button>
                </div>
              ) : (
                rules.map((rule, i) => (
                  <div
                    key={rule.id}
                    style={{ animationDelay: `${i * 45}ms` }}
                    className={`dsc-row dsc-lift dsc-sheen group flex items-center gap-3 rounded-xl border p-3 ${
                      rule.active
                        ? "border-border/60 bg-background/40 hover:border-primary/50"
                        : "border-border/40 bg-background/20 opacity-60 hover:opacity-90"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setPopId(rule.id);
                        window.setTimeout(() => setPopId((p) => (p === rule.id ? null : p)), 450);
                        toggleActive(rule.id);
                      }}
                      aria-pressed={rule.active}
                      aria-label={rule.active ? "Deactivate rule" : "Activate rule"}
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-all duration-300 ${
                        popId === rule.id ? "dsc-checked" : ""
                      } ${
                        rule.active
                          ? "border-primary bg-primary/20 text-primary shadow-[0_0_1.125rem_-0.5rem_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]"
                          : "border-border/70 bg-background/60 text-transparent hover:border-primary/50"
                      }`}
                    >
                      <Check
                        className={`h-3.5 w-3.5 transition-transform duration-300 ${
                          rule.active ? "scale-100" : "scale-50"
                        }`}
                      />
                    </button>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block break-words text-sm font-medium ${
                          rule.active ? "text-foreground" : "text-muted-foreground line-through"
                        }`}
                      >
                        {rule.label}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleCritical(rule.id)}
                      aria-pressed={rule.isCritical}
                      title="Mark as critical"
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-[0.1875rem] text-[0.5625rem] font-bold uppercase tracking-wider transition-all ${
                        rule.isCritical
                          ? "border-destructive/50 bg-destructive/15 text-destructive"
                          : "border-border/60 text-muted-foreground hover:border-destructive/40"
                      }`}
                    >
                      <ShieldAlert className="h-2.5 w-2.5" /> Critical
                    </button>
                    <div className="flex shrink-0 items-center gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => move(i, -1)}
                        aria-label="Move up"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(i, 1)}
                        aria-label="Move down"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(rule.id)}
                        aria-label="Delete rule"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* -------------------------- Streak + review queue ------------------- */}
          <div className="space-y-5">
            <div className="dsc-row" style={{ animationDelay: "120ms" }}>
              <DisciplineStreakCard trades={trades} />
            </div>

            <Card
              className="dsc-row border-border/60 bg-card/70 p-5 backdrop-blur"
              style={{ animationDelay: "180ms" }}
            >
              <div className="mb-4 flex items-center gap-2">
                <ClipboardList className="h-4 w-4 animate-pulse text-primary" />
                <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                  Trades to review
                </h2>
                <span className="metric-num ml-auto text-sm">{queue.todo.length}</span>
              </div>

              {queue.todo.length === 0 ? (
                <div className="dsc-halo flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/[0.06] p-4 text-xs font-semibold text-primary">
                  <CheckCircle2 className="h-4 w-4 shrink-0" /> Every trade is reviewed. Inbox zero.
                </div>
              ) : (
                <div className="space-y-2">
                  {queue.todo.map((item, i) => (
                    <button
                      key={item.trade.id}
                      type="button"
                      onClick={() => setReviewTrade(item.trade)}
                      style={{ animationDelay: `${i * 45}ms` }}
                      className="dsc-row dsc-lift dsc-sheen flex w-full items-center gap-3 rounded-xl border border-border/60 bg-background/40 p-3 text-left hover:border-primary/50"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background/60" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">
                          {item.trade.ticker}
                          <span className="ml-2 text-[0.6875rem] font-medium uppercase tracking-wider text-muted-foreground">
                            {item.trade.direction} · {item.trade.status}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[0.6875rem] text-muted-foreground">
                          {new Date(item.trade.datetime).toLocaleString()}
                        </span>
                      </span>
                      <span className="shrink-0 text-[0.625rem] font-bold uppercase tracking-wider text-primary">
                        Review
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {queue.done.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">
                    Recently reviewed
                  </h3>
                  <div className="space-y-1.5">
                    {queue.done.map((item) => (
                      <button
                        key={item.trade.id}
                        type="button"
                        onClick={() => setReviewTrade(item.trade)}
                        className="flex w-full items-center gap-3 rounded-lg border border-border/40 bg-background/25 px-3 py-2 text-left transition-colors hover:border-primary/30"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            item.state === "compliant"
                              ? "border-primary bg-primary/20 text-primary"
                              : "border-destructive/60 bg-destructive/15 text-destructive"
                          }`}
                        >
                          {item.state === "compliant" ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground/80">
                          {item.trade.ticker}
                        </span>
                        <span className="metric-num shrink-0 text-[0.6875rem] text-muted-foreground">
                          {item.score.followed}/{item.score.total}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>

        <div className="dsc-row mt-5" style={{ animationDelay: "240ms" }}>
          <DisciplinePerformanceChart trades={trades} />
        </div>

        <div className="dsc-row mt-5" style={{ animationDelay: "300ms" }}>
          <RuleBreakdown trades={trades} />
        </div>

      </div>

      <PostTradeChecklist trade={reviewTrade} onClose={() => setReviewTrade(null)} />
    </div>
  );
}

/** Animated conic-free SVG ring showing how many rules are active. */
function ProgressRing({ value, total }: { value: number; total: number }) {
  const r = 20;
  const circ = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <div className="relative h-12 w-12 shrink-0">
      <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          className="stroke-border/60"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          className="dsc-ring-anim stroke-primary"
          style={
            {
              "--dsc-circ": `${circ}`,
              strokeDasharray: circ,
              strokeDashoffset: circ * (1 - pct),
              filter: "drop-shadow(0 0 0.375rem rgba(var(--theme-ui-rgb),calc(0.6*var(--glow))))",
              transition: "stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)",
            } as React.CSSProperties
          }
        />
      </svg>
      <span className="metric-num absolute inset-0 flex items-center justify-center text-[0.6875rem] text-primary">
        {Math.round(pct * 100)}%
      </span>
    </div>
  );
}
