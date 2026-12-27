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
import { SplitView } from "@/components/journal/log/SplitView";
import { TradesMobileList } from "@/components/journal/TradesMobileList";
import { MobileActionBar } from "@/components/journal/MobileActionBar";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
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
  Columns2,
  LayoutGrid,
  List,
  Percent,
  Plus,
  Scale,
  Search,
  Wallet,
  X,

} from "lucide-react";
import { toast } from "@/lib/island-toast";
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
      { title: "Log Trade — Realm" },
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
  const [view, setView] = useState<"split" | "list" | "grid">("split");
  const [outcome, setOutcome] = useState<"all" | "Win" | "Loss" | "Break-Even" | "Partials">("all");
  const [prefill, setPrefill] = useState<Partial<Trade> | undefined>();
  const [reviewTrade, setReviewTrade] = useState<Trade | null>(null);
  const [reviewVersion, setReviewVersion] = useState(0);
  /** Only this many trades are rendered; more load as you scroll (keeps big journals fast). */
  const [visibleCount, setVisibleCount] = useState(24);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useIsMobile();

  const redirectTimer = useRef<number | null>(null);

  const handleAddClick = () => {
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
      // a new key: everyone starts on the split view, and a choice made from now on is kept
      const saved = window.localStorage.getItem("ts-journal-layout");
      if (saved === "split" || saved === "grid" || saved === "list") setView(saved);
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

  const changeView = useCallback((v: "split" | "list" | "grid") => {
    setView(v);
    try {
      syncedSet("ts-journal-layout", v);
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
        [t.ticker, t.notes, t.emotion, t.session, t.direction, t.status, ...(t.confluences || []), ...(t.psychTags || [])]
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
        className="pointer-events-none absolute inset-x-0 top-0 h-[26.25rem] opacity-60"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, rgba(var(--theme-ui-rgb),0.10) 0%, rgba(var(--theme-ui-rgb),0.03) 40%, transparent 70%)",
        }}
      />

      <div
        className={`relative mx-auto w-full max-w-7xl px-4 py-5 pb-28 sm:px-6 md:pb-8 transition-all duration-500 ease-out ${
          mounted
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-4"
        }`}
      >
        {/* Header: title, outcome filters, search and the view switch */}
        <div className="tl tl-top" data-grid={view === "grid" || undefined}>
          <div className="tl-titlerow">
            <h1>
              Trade Log <span>• {trades.length} {view === "grid" ? (trades.length === 1 ? "Entry" : "Entries") : trades.length === 1 ? "trade" : "trades"}</span>
            </h1>
            <Button onClick={handleAddClick} size="sm" className="tl-new">
              <Plus className="h-4 w-4" /> Add Trade
            </Button>
          </div>
          <div className="tl-bar">
            <div className="tl-chips" role="group" aria-label="Filter by result">
              {(["all", "Win", "Loss", "Break-Even", "Partials"] as const).map((key) => (
                <button key={key} type="button" data-k={key} onClick={() => setOutcome(key)} aria-pressed={outcome === key} className="tl-chip">
                  {key === "all" ? "All" : key === "Win" ? "Wins" : key === "Loss" ? "Losses" : key}
                  <span>{outcomeCounts[key]}</span>
                </button>
              ))}
            </div>
            <div className="tl-search">
              <Search />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search symbol, setup, tags..." aria-label="Search trades" />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                  <X />
                </button>
              )}
            </div>
            {view === "grid" && (
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                <SelectTrigger className="tl-sort" aria-label="Sort by">
                  <span>
                    Sort: <b><SelectValue /></b>
                  </span>
                </SelectTrigger>
                <SelectContent align="end">
                  <SelectItem value="date">Newest First</SelectItem>
                  <SelectItem value="pnl">Biggest P&L</SelectItem>
                  <SelectItem value="rr">Best R</SelectItem>
                </SelectContent>
              </Select>
            )}
            <div className="tl-views" role="group" aria-label="View">
              {([["list", List, "List"], ["split", Columns2, "Split View"], ["grid", LayoutGrid, "Grid"]] as const).map(([id, Icon, label]) => (
                <button key={id} type="button" onClick={() => changeView(id)} aria-pressed={view === id} aria-label={label} title={label}>
                  <Icon /> <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <PartialsFixBanner trades={trades} onUpdate={handleUpdateTrade} />

        {view === "split" ? (
          <div className="tl">
            {hydrated && (
              <SplitView
                trades={filtered}
                all={trades}
                sort={sortBy}
                onSort={setSortBy}
                onDelete={handleDeleteTrade}
                onUpdate={handleUpdateTrade}
                onDuplicate={handleDuplicateTrade}
              />
            )}
          </div>
        ) : (
          <>
          {view !== "grid" && (
          <>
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

            <div className="mb-4 flex items-center justify-end gap-2">
              <span className="text-xs uppercase tracking-widest text-muted-foreground">Sort by</span>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="h-10 w-[8.125rem] rounded-full border-foreground/10 bg-foreground/[0.05] backdrop-blur-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date">Date</SelectItem>
                <SelectItem value="pnl">P&L</SelectItem>
                <SelectItem value="rr">R:R</SelectItem>
              </SelectContent>
            </Select>
            </div>
          </>
          )}

          {/* Trades */}
          <section className="mt-2">
            {view === "grid" ? (
              <TradesGrid
                trades={shown}
                total={filtered.length}
                onDelete={handleDeleteTrade}
                onUpdate={handleUpdateTrade}
                onDuplicate={handleDuplicateTrade}
              />
            ) : isMobile ? (
              <TradesMobileList
                trades={shown}
                onDelete={handleDeleteTrade}
                onUpdate={handleUpdateTrade}
                onDuplicate={handleDuplicateTrade}
                onBulkDelete={handleBulkDelete}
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
          </>
        )}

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
        <DialogContent className="max-h-[92vh] w-[min(96vw,65rem)] max-w-none overflow-y-auto border-border/60 bg-card/95 p-6 backdrop-blur-xl sm:rounded-2xl">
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
