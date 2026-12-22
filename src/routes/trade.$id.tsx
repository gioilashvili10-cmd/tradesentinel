import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { countsInRR, loadTrades, saveTrades, tradeStrategy, tradeTimeframe, type Trade } from "@/lib/trades";
import { loadAccounts } from "@/lib/accounts";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord } from "@/lib/share-trade";
import { EditTradeModal } from "@/components/journal/EditTradeModal";
import { TradeComplianceCard } from "@/components/discipline/TradeComplianceCard";
import { toast } from "@/lib/island-toast";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Download,
  MapPin,
  Pencil,
  Tag,
  Target,
  TrendingDown,
  TrendingUp,
  Trash2,
  AlertTriangle,
  DollarSign,
  Info,
  Heart,
} from "lucide-react";

export const Route = createFileRoute("/trade/$id")({
  head: () => ({
    meta: [
      { title: "Trade Details — Realm" },
      { name: "description", content: "Full trade breakdown." },
    ],
  }),
  component: TradeDetailsPage,
});

function fmtDateShort(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function combineDateAndTime(iso?: string, time?: string) {
  if (!iso) return "—";
  const day = new Date(iso).toLocaleDateString(undefined, {
    month: "long",
    day: "2-digit",
    year: "numeric",
  });
  return time ? `${day}, ${time}` : day;
}

function TradeDetailsPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);

  useEffect(() => { setTrades(loadTrades()); setHydrated(true); }, []);
  useEffect(() => {
    function onChange() { setTrades(loadTrades()); }
    window.addEventListener("ts-trades-change", onChange);
    return () => window.removeEventListener("ts-trades-change", onChange);
  }, []);

  const t = useMemo(() => trades.find((x) => x.id === id) ?? null, [trades, id]);

  const accountName = useMemo(() => {
    if (!t?.accountId) return null;
    return loadAccounts().find((a) => a.id === t.accountId)?.name ?? null;
  }, [t]);

  if (!hydrated) {
    return <div className="mx-auto max-w-6xl px-6 py-10 text-sm text-muted-foreground">Loading…</div>;
  }

  if (!t) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-16 text-center animate-fade-in">
        <h2 className="text-2xl font-bold">Trade not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">This trade may have been deleted.</p>
        <Button className="mt-6" onClick={() => navigate({ to: "/log" })}>
          <ArrowLeft className="h-4 w-4" /> Back to Realm
        </Button>
      </div>
    );
  }

  const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
  const isWin = t.returned > 0;
  const isLoss = t.returned < 0;
  const dirLabel = t.direction === "Long" ? "BUY" : "SELL";
  const dirBadgeClass =
    t.direction === "Long"
      ? "border-primary/40 bg-primary/15 text-primary"
      : "border-destructive/40 bg-destructive/15 text-destructive";
  const strategy = tradeStrategy(t) || "—";
  const timeframe = tradeTimeframe(t);
  const tags = t.psychTags ?? [];

  function handleDelete() {
    const next = trades.filter((x) => x.id !== id);
    setTrades(next);
    saveTrades(next);
    toast.success("Trade deleted");
    navigate({ to: "/log" });
  }

  function handleUpdate(updated: Trade) {
    const next = trades.map((x) => (x.id === updated.id ? updated : x));
    setTrades(next);
    saveTrades(next);
    setEditing(null);
    toast.success("Trade updated");
  }

  // Cascade helper — staggered fade-in with translate
  const stagger = (delay: number): React.CSSProperties => ({
    animationDelay: `${delay}ms`,
    animationFillMode: "both",
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar */}
      <div
        className="td-pop-in sticky top-0 z-20 border-b border-border/60 bg-background/95 px-6 py-4 backdrop-blur"
        style={stagger(0)}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate({ to: "/log" })}
            className="inline-flex items-center gap-2 text-sm font-medium text-foreground/80 transition-colors hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void shareTradeToDiscord(t)} className="border-border/60">
              <Download className="h-4 w-4" /> Export
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(t)} className="border-border/60">
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button size="sm" onClick={handleDelete} className="bg-destructive/90 text-destructive-foreground hover:bg-destructive">
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        </div>

        <div className="mx-auto mt-4 flex max-w-6xl items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-500/15 text-[0.6875rem] font-bold tracking-wide text-violet-300">
            {t.ticker.slice(0, 3).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{t.ticker}</h2>
              <span className={`inline-flex rounded-md border px-2 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider ${dirBadgeClass}`}>
                {dirLabel}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {t.session ? `${t.session} session` : "—"} • {fmtDateShort(t.datetime)}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* LEFT column */}
        <div className="min-w-0 space-y-5">
          {/* Hero P&L */}
          <div
            className={`td-pop-in td-shine-wrap relative overflow-hidden rounded-2xl border p-6 ${
              isWin
                ? "border-primary/30 bg-gradient-to-br from-primary/12 via-card/60 to-card/40 shadow-[0_0_3rem_-1rem_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
                : isLoss
                  ? "border-destructive/30 bg-gradient-to-br from-destructive/12 via-card/60 to-card/40"
                  : "border-border/60 bg-card/60"
            }`}
            style={stagger(80)}
          >
            <div
              className={`td-glow-breathe pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full blur-3xl ${
                isWin ? "bg-primary/20" : isLoss ? "bg-destructive/20" : "bg-foreground/5"
              }`}
            />
            <div className="relative">
              <div className="text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Net Result
              </div>
              <div className="mt-2 flex items-center gap-3">
                {isLoss ? (
                  <TrendingDown className="td-icon-pulse h-7 w-7 shrink-0 text-destructive" />
                ) : (
                  <TrendingUp className={`td-icon-pulse h-7 w-7 shrink-0 ${isWin ? "text-primary" : "text-foreground/60"}`} />
                )}
                <div
                  className={`metric-num text-3xl leading-none tracking-tight sm:text-[2.75rem] ${isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"}`}
                  style={{ fontWeight: 800 }}
                >
                  <CountUpMoney value={t.returned} />
                </div>
              </div>

              {/* Stat strip */}
              <div className="mt-6 grid grid-cols-3 gap-3">
                <StatTile
                  label="Risk"
                  value={fmtMoney(t.risked, { signed: false })}
                  icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                />
                <StatTile
                  label="R Multiple"
                  value={rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}
                  icon={<Target className="h-3.5 w-3.5 text-primary" />}
                  tone={rr > 0 ? "pos" : rr < 0 ? "neg" : "flat"}
                />
                <StatTile
                  label="Outcome"
                  value={t.status ?? (isWin ? "Win" : isLoss ? "Loss" : "—")}
                  icon={<DollarSign className="h-3.5 w-3.5 text-primary" />}
                  tone={isWin ? "pos" : isLoss ? "neg" : "flat"}
                />
              </div>
            </div>
          </div>

          <TradeComplianceCard trade={t} style={stagger(120)} />

          {/* Trade Metadata card */}
          <div className="td-pop-in rounded-2xl border border-border/60 bg-card/60 p-5 sm:p-6" style={stagger(180)}>
            <div className="mb-5 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold uppercase tracking-[0.08em]">Trade Metadata</h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <MetaField icon={<BarChart3 className="h-3.5 w-3.5 text-primary" />} label="Setup" value={timeframe ? `${strategy} · ${timeframe}` : strategy} />
              <MetaField
                icon={<MapPin className="h-3.5 w-3.5 text-primary" />}
                label="Session"
                value={
                  t.session ? (
                    <span className="inline-flex rounded-full border border-border/60 bg-background/60 px-2.5 py-0.5 text-[0.6875rem] font-medium">
                      {t.session}
                    </span>
                  ) : "—"
                }
              />
              <MetaField
                icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                label="Entry"
                value={
                  <span className="metric-num text-foreground" style={{ fontWeight: 700 }}>
                    {combineDateAndTime(t.datetime, t.entryTime)}
                  </span>
                }
              />
              <MetaField
                icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                label="Exit"
                value={
                  <span className="metric-num text-foreground" style={{ fontWeight: 700 }}>
                    {t.exitTime ? combineDateAndTime(t.datetime, t.exitTime) : "—"}
                  </span>
                }
              />
            </div>
          </div>

          {t.notes && (
            <div className="td-pop-in rounded-2xl border border-border/60 bg-card/60 p-5 sm:p-6" style={stagger(320)}>
              <div className="mb-3 flex items-center gap-2 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5 text-primary" /> Strategy Notes
              </div>
              <div className="rounded-xl border border-border/40 bg-background/40 p-4 text-sm leading-relaxed text-foreground/90">
                {t.notes}
              </div>
            </div>
          )}

          {(t.chartImage || t.chartUrl) && (
            <div
              className="td-pop-in overflow-hidden rounded-2xl border border-border/60 bg-card/40"
              style={stagger(420)}
            >
              <div className="flex items-center justify-between border-b border-border/60 bg-card/60 px-5 py-3">
                <span className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Chart Screenshot
                </span>
                <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[0.625rem] font-bold text-primary">
                  1
                </span>
              </div>
              <div className="bg-black/80 p-2 sm:p-3">
                <img
                  src={t.chartImage || t.chartUrl}
                  alt={`${t.ticker} chart screenshot`}
                  className="max-h-[32.5rem] w-full rounded-lg object-contain"
                />
              </div>
            </div>
          )}
        </div>

        {/* RIGHT sidebar */}
        <div className="space-y-5">
          <div className="td-pop-in td-lift rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(180)}>
            <div className="mb-4 flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" />
              <h3 className="text-base font-semibold">Trade Info</h3>
            </div>

            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Target className="h-3.5 w-3.5 text-primary" /> Strategy
                </div>
                <span className="inline-flex rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs font-medium">
                  {strategy}
                </span>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" /> Account
                </div>
                <div className="text-sm font-medium text-foreground/90">{accountName || "—"}</div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-muted-foreground">Trade Type</div>
                <span className={`inline-flex rounded-md border px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wider ${dirBadgeClass}`}>
                  {dirLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="td-pop-in td-lift rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(280)}>
            <div className="mb-4 flex items-center gap-2">
              <Tag className="h-4 w-4 text-primary" />
              <h3 className="text-base font-semibold">Tags</h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags</span>}
              {tags.map((tag) => (
                <span key={tag} className="td-lift cursor-default rounded-full border border-border/60 bg-background/60 px-2.5 py-1 font-mono text-[0.6875rem] text-foreground/85">
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {t.emotion && (
            <div className="td-pop-in td-lift rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(360)}>
              <div className="mb-4 flex items-center gap-2">
                <Heart className="h-4 w-4 text-primary" />
                <h3 className="text-base font-semibold">Emotions</h3>
              </div>
              <span className="inline-flex rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                {t.emotion}
              </span>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <EditTradeModal
          trade={editing}
          onClose={() => setEditing(null)}
          onUpdate={handleUpdate}
        />
      )}
    </div>
  );
}

function MetaField({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="text-sm font-medium text-foreground/90">{value}</div>
    </div>
  );
}

function StatTile({
  label,
  value,
  icon,
  tone = "flat",
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  tone?: "pos" | "neg" | "flat";
}) {
  const toneClass =
    tone === "pos"
      ? "text-primary"
      : tone === "neg"
        ? "text-destructive"
        : "text-foreground";
  return (
    <div className="td-lift rounded-xl border border-border/50 bg-background/40 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div
        className={`metric-num mt-1 truncate font-mono text-base font-bold tracking-tight tabular-nums ${toneClass}`}
      >
        {value}
      </div>
    </div>
  );
}

function CountUpMoney({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const duration = 900;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{fmtMoney(display)}</>;
}
