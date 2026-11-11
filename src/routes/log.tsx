import { captureSeries } from "@/lib/priceCapture";
import { syncedSet } from "@/lib/storage";
import { PartialsFixBanner } from "@/components/journal/PartialsFixBanner";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MetricCard } from "@/components/journal/MetricCard";
import { TradesTable } from "@/components/journal/TradesTable";
import { TradesGrid } from "@/components/journal/TradesGrid";
import { TradesMobileList } from "@/components/journal/TradesMobileList";
import { MobileActionBar } from "@/components/journal/MobileActionBar";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  computeMetrics,
  loadTrades,
  saveTrades,
  type Trade,
} from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { getActiveAccountId, isAllAccounts, setActiveAccountId, onAccountsChange } from "@/lib/accounts";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  LayoutGrid,
  List,
  Percent,
  Plus,
  Scale,
  Search,
  Wallet,
  X,

} from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { toast } from "sonner";
import { PostTradeChecklist } from "@/components/discipline/PostTradeChecklist";
import { deleteReviewForTrade, loadReviews, onDisciplineChange } from "@/lib/discipline";
import { useIsMobile } from "@/hooks/use-mobile";


import { z } from "zod";

const logSearchSchema = z.object({
  prefill: z.string().optional(),
});

export const Route = createFileRoute("/log")({
  validateSearch: logSearchSchema,
  head: () => ({
    meta: [
      { title: "Log Trade — Trade Sentinel" },
      { name: "description", content: "Log, review, and analyze every trade." },
    ],
  }),
  component: LogTradePage,
});


function LogTradePage() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/log" });
  const [trades, setTrades] = useState<Trade[]>([]);
  const [allTrades, setAllTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"date" | "pnl" | "rr">("date");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [outcome, setOutcome] = useState<"all" | "Win" | "Loss" | "Break-Even" | "Partials">("all");
  const [prefill, setPrefill] = useState<Partial<Trade> | undefined>();
  const [reviewTrade, setReviewTrade] = useState<Trade | null>(null);
  const [reviewVersion, setReviewVersion] = useState(0);
  /** Only this many trades are rendered; more load as you scroll (keeps big journals fast). */
  const [visibleCount, setVisibleCount] = useState(24);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();

  const redirectTimer = useRef<number | null>(null);
  const sub = useSubscription();

  const handleAddClick = () => {
    if (!sub.loading && !sub.isPro) {
      toast.info("Renew your Pro subscription to log new trades. Your data is safe.");
      triggerRenewFlow();
      return;
    }
    setPrefill(undefined);
    setAddOpen(true);
  };

  useEffect(() => {
    if (search.prefill) {
      try {
        const parsed = JSON.parse(decodeURIComponent(search.prefill)) as Partial<Trade>;
        setPrefill(parsed);
        setAddOpen(true);
        navigate({ to: "/log", search: {} });
      } catch { /* ignore */ }
    }
  }, [search.prefill, navigate]);



  useEffect(() => {
    const sync = () => {
      setTrades(loadTrades(true));
      setAllTrades(loadTrades(false));
    };
    sync();
    setHydrated(true);
    try {
      const saved = window.localStorage.getItem("ts-journal-view");
      if (saved === "grid" || saved === "list") setView(saved);
    } catch { /* ignore */ }
    const raf = requestAnimationFrame(() => setMounted(true));
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setAddOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("ts-trades-change", sync);
    const offAcc = onAccountsChange(sync);
    const offDisc = onDisciplineChange(() => setReviewVersion((v) => v + 1));
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("ts-trades-change", sync);
      offAcc();
      offDisc();
      if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    };
  }, []);

  const changeView = useCallback((v: "grid" | "list") => {
    setView(v);
    try {
      syncedSet("ts-journal-view", v);
    } catch { /* ignore */ }
  }, []);


  const persistScopedTrades = useCallback((nextScopedTrades: Trade[]) => {
    const activeId = getActiveAccountId();
    const scoped = activeId && !isAllAccounts(activeId);
    const inActiveScope = (t: Trade) => (scoped ? t.accountId === activeId : true);
    const otherAccountTrades = allTrades.filter((t) => !inActiveScope(t));
    // De-dupe by id (edited trades exist in both lists), then re-derive the
    // visible scope from the merged truth so an account change on edit
    // instantly moves the trade out of (or into) the current view.
    const byId = new Map<string, Trade>();
    for (const t of otherAccountTrades) byId.set(t.id, t);
    for (const t of nextScopedTrades) byId.set(t.id, t);
    const merged = Array.from(byId.values());
    setTrades(scoped ? merged.filter(inActiveScope) : merged);
    setAllTrades(merged);
    if (hydrated) saveTrades(merged);
  }, [allTrades, hydrated]);

  const handleDeleteTrade = useCallback((id: string) => {
    persistScopedTrades(trades.filter((t) => t.id !== id));
  }, [persistScopedTrades, trades]);

  const handleUpdateTrade = useCallback((updated: Trade) => {
    persistScopedTrades(trades.map((t) => (t.id === updated.id ? updated : t)));
  }, [persistScopedTrades, trades]);

  const handleBulkDelete = useCallback((ids: string[]) => {
    const set = new Set(ids);
    ids.forEach((id) => deleteReviewForTrade(id));
    persistScopedTrades(trades.filter((t) => !set.has(t.id)));
    toast.success(`Deleted ${ids.length} trade${ids.length === 1 ? "" : "s"}`);
  }, [persistScopedTrades, trades]);

  const handleDuplicateTrade = useCallback((trade: Trade) => {
    // same "YYYY-MM-DDTHH:MM" wall-clock format as every other trade (a UTC ISO string lands hours off and sorts wrong)
    const now = new Date();
    const p2 = (n: number) => String(n).padStart(2, "0");
    const clone: Trade = {
      ...trade,
      id: crypto.randomUUID(),
      datetime: `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}T${p2(now.getHours())}:${p2(now.getMinutes())}`,
      copyOf: undefined,
    };
    persistScopedTrades([clone, ...trades]);
    toast.success(`Duplicated ${trade.ticker}`, { description: "Edit it to adjust the details." });
  }, [persistScopedTrades, trades]);

  const m = useMemo(() => computeMetrics(trades), [trades]);
  const avgPnL = useMemo(
    () => (trades.length ? m.netPnL / trades.length : 0),
    [m, trades.length],
  );
  const outcomeCounts = useMemo(
    () => ({
      all: trades.length,
      Win: trades.filter((t) => t.status === "Win").length,
      Loss: trades.filter((t) => t.status === "Loss").length,
      "Break-Even": trades.filter((t) => t.status === "Break-Even").length,
      Partials: trades.filter((t) => t.status === "Partials").length,
    }),
    [trades],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = trades;
    if (outcome !== "all") list = list.filter((t) => t.status === outcome);
    if (q) {
      list = list.filter((t) =>
        [t.ticker, t.notes, t.emotion, t.session, ...(t.confluences || []), ...(t.psychTags || [])]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    }
    const sortFn = {
      date: (a: Trade, b: Trade) => b.datetime.localeCompare(a.datetime),
      pnl: (a: Trade, b: Trade) => b.returned - a.returned,
      rr: (a: Trade, b: Trade) => {
        const ra = a.risked > 0 ? a.returned / a.risked : 0;
        const rb = b.risked > 0 ? b.returned / b.risked : 0;
        return rb - ra;
      },
    }[sortBy];
    return [...list].sort(sortFn);
  }, [trades, query, sortBy, outcome]);



  // Reset the window whenever the filters change, then grow it as the sentinel scrolls into view.
  useEffect(() => {
    setVisibleCount(24);
  }, [query, outcome, sortBy, view]);
  const shown = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const hasMore = filtered.length > shown.length;
  useEffect(() => {
    const el = moreRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisibleCount((c) => c + 24);
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, shown.length]);

  const unreviewedCount = useMemo(() => {
    const reviewed = new Set(loadReviews().map((r) => r.tradeId));
    return trades.filter((t) => !reviewed.has(t.id)).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, reviewVersion]);

  const oldestUnreviewed = useMemo(() => {
    const reviewed = new Set(loadReviews().map((r) => r.tradeId));
    return trades.find((t) => !reviewed.has(t.id)) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, reviewVersion]);

  function handleCreated(created: Trade[]) {
    if (!created.length) return;
    // If the trade belongs to another account (copy-trading), switch scope so
    // the user actually sees what they just logged. The virtual "Overall
    // Performance" scope already includes every account, so never leave it.
    const targetAccount = created[0].accountId;
    const active = getActiveAccountId();
    if (targetAccount && !isAllAccounts(active) && active !== targetAccount) {
      setActiveAccountId(targetAccount);
    }

    const next = [...created, ...allTrades];
    saveTrades(next);
    // keep the market bars around each new trade so the share card's price line works later
    created.forEach((t) => void captureSeries(t));
    setAllTrades(next);
    setTrades(loadTrades(true));
    setAddOpen(false);
    // Straight into the post-trade discipline checklist; we only jump to the
    // trade page once the review is saved or skipped.
    setReviewTrade(created[0]);
  }

  function finishReview(tradeId: string) {
    setReviewTrade(null);
    if (redirectTimer.current) window.clearTimeout(redirectTimer.current);
    redirectTimer.current = window.setTimeout(() => {
      navigate({ to: "/trade/$id", params: { id: tradeId }, replace: true });
    }, 160);
  }

  return (
    <div className="relative w-full overflow-x-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-60"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, rgba(var(--theme-ui-rgb),0.10) 0%, rgba(var(--theme-ui-rgb),0.03) 40%, transparent 70%)",
        }}
      />

      <div
        className={`relative mx-auto w-full max-w-7xl px-4 py-8 pb-28 sm:px-6 md:pb-8 transition-all duration-500 ease-out ${
          mounted
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-4"
        }`}
      >
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_28px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]">
              <BarChart3 className="h-5 w-5 drop-shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Trading Journal
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Track, review, and analyze every trade.
              </p>
            </div>
          </div>
          <Button
            onClick={handleAddClick}
            className="bg-primary text-primary-foreground shadow-[0_0_20px_-4px_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" /> Add Trade
          </Button>
        </div>

        {/* Top stats */}
        <section aria-label="Performance" className="mb-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            <MetricCard
              label="Total Trades"
              value={m.total}
              sub="All logged"
              icon={<Activity className="h-4 w-4" />}
            />
            <MetricCard
              label="Win Rate"
              value={`${m.winRate.toFixed(1)}%`}
              sub={`${m.wins}W · ${m.losses}L`}
              tone="accent"
              icon={<Percent className="h-4 w-4" />}
            />
            <MetricCard
              label="Avg P&L"
              value={fmtMoney(avgPnL)}
              sub="Per trade"
              tone={avgPnL >= 0 ? "positive" : "negative"}
              icon={<ArrowUpRight className="h-4 w-4" />}
            />
            <MetricCard
              label="Expectancy"
              value={`${m.avgRR >= 0 ? "+" : ""}${m.avgRR.toFixed(2)}R`}
              sub="Avg R per trade"
              icon={<Scale className="h-4 w-4" />}
            />
            <MetricCard
              label="Total P&L"
              value={fmtMoney(m.netPnL)}
              sub="Net"
              tone={m.netPnL >= 0 ? "positive" : "negative"}
              icon={<Wallet className="h-4 w-4" />}
            />
          </div>
        </section>

        {/* Controls */}
        <section className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search trades, symbols, tags…"
              className="h-11 rounded-full border-foreground/10 bg-foreground/[0.05] pl-10 pr-9 backdrop-blur-xl"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/10 hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs uppercase tracking-widest text-muted-foreground sm:inline">
              Sort by
            </span>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="h-10 w-[130px] rounded-full border-foreground/10 bg-foreground/[0.05] backdrop-blur-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date">Date</SelectItem>
                <SelectItem value="pnl">P&L</SelectItem>
                <SelectItem value="rr">R:R</SelectItem>
              </SelectContent>
            </Select>
            <div className="ml-2 inline-flex overflow-hidden rounded-full border border-foreground/10 bg-foreground/[0.05] backdrop-blur-xl">
              <button
                type="button"
                onClick={() => changeView("grid")}
                aria-label="Grid view"
                aria-pressed={view === "grid"}
                className={`flex h-10 w-10 items-center justify-center transition-colors ${
                  view === "grid"
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => changeView("list")}
                aria-label="List view"
                aria-pressed={view === "list"}
                className={`flex h-10 w-10 items-center justify-center transition-colors ${
                  view === "list"
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        <PartialsFixBanner trades={trades} onUpdate={handleUpdateTrade} />

        {/* Outcome filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(["all", "Win", "Loss", "Break-Even", "Partials"] as const).map((key) => {
            const active = outcome === key;
            const label =
              key === "all" ? "All" : key === "Break-Even" || key === "Partials" ? key : key + "s";
            return (
              <button
                key={key}
                type="button"
                onClick={() => setOutcome(key)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                  active
                    ? "border-primary/40 bg-primary/15 text-primary shadow-[0_0_18px_-6px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                    : "border-foreground/10 bg-foreground/[0.04] text-muted-foreground hover:bg-foreground/[0.08] hover:text-foreground"
                }`}
              >
                {label}
                <span className="metric-num rounded-full bg-foreground/10 px-1.5 text-[10px] leading-4">
                  {outcomeCounts[key]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Trades */}
        <section className="mt-2">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
              Trade Log
            </h2>
            <span className="text-xs text-muted-foreground">
              {filtered.length} entr{filtered.length === 1 ? "y" : "ies"}
            </span>
          </div>
          {isMobile ? (
            <TradesMobileList
              trades={shown}
              onDelete={handleDeleteTrade}
              onUpdate={handleUpdateTrade}
              onDuplicate={handleDuplicateTrade}
              onBulkDelete={handleBulkDelete}
            />
          ) : view === "grid" ? (
            <TradesGrid
              trades={shown}
              onDelete={handleDeleteTrade}
              onUpdate={handleUpdateTrade}
              onDuplicate={handleDuplicateTrade}
            />
          ) : (
            <TradesTable
              trades={shown}
              onDelete={handleDeleteTrade}
              onUpdate={handleUpdateTrade}
              onDuplicate={handleDuplicateTrade}
              onBulkDelete={handleBulkDelete}
            />
          )}
          {hasMore && (
            <div ref={moreRef} className="flex items-center justify-center py-6">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 24)}
                className="rounded-full border border-white/12 bg-white/[0.04] px-5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/[0.09] hover:text-foreground"
              >
                Show more · {filtered.length - shown.length} left
              </button>
            </div>
          )}
        </section>


        {trades.length === 0 ? (
          <Card className="mt-6 border-dashed border-border/60 bg-card/40 p-10 text-center backdrop-blur">
            <p className="text-sm text-muted-foreground">
              No trades logged yet. Click{" "}
              <span className="font-semibold text-primary">+ Add Trade</span> to
              log your first entry.
            </p>
            <p className="mt-2 text-xs text-muted-foreground/70">
              Tip: press <kbd className="rounded border border-border/60 px-1">N</kbd> anywhere to log a trade.
            </p>
          </Card>
        ) : filtered.length === 0 ? (
          <Card className="mt-6 border-dashed border-border/60 bg-card/40 p-10 text-center backdrop-blur">
            <p className="text-sm text-muted-foreground">
              No trades match your filters.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4 border-primary/30 text-primary hover:bg-primary/10"
              onClick={() => {
                setQuery("");
                setOutcome("all");
              }}
            >
              Clear filters
            </Button>
          </Card>
        ) : null}

      </div>

      {/* Add Trade modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[92vh] w-[min(96vw,760px)] max-w-none overflow-y-auto border-border/60 bg-card/95 p-6 backdrop-blur-xl sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight">
              Log Trade
            </DialogTitle>
          </DialogHeader>
          <AddTradeForm
            prefill={prefill}
            onAdd={(t) => {
              setPrefill(undefined);
              handleCreated([t]);
            }}
            onAddMulti={(many) => {
              setPrefill(undefined);
              handleCreated(many);
            }}
          />

        </DialogContent>
      </Dialog>

      <MobileActionBar
        onLogTrade={handleAddClick}
        unreviewed={unreviewedCount}
        onReview={oldestUnreviewed ? () => setReviewTrade(oldestUnreviewed) : undefined}
      />

      <PostTradeChecklist
        trade={reviewTrade}
        onClose={() => {
          const id = reviewTrade?.id;
          if (id) finishReview(id);
          else setReviewTrade(null);
        }}
      />
    </div>
  );
}
