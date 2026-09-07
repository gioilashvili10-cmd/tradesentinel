import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { countsInRR, loadTrades, saveTrades, type Trade } from "@/lib/trades";
import { loadAccounts } from "@/lib/accounts";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord } from "@/lib/share-trade";
import { EditTradeModal } from "@/components/journal/EditTradeModal";
import { TradeComplianceCard } from "@/components/discipline/TradeComplianceCard";
import { toast } from "sonner";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Download,
  MapPin,
  Pencil,
  Tag,
  Target,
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
      { title: "Trade Details — Trade Sentinel" },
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
          <ArrowLeft className="h-4 w-4" /> Back to Journal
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
  const strategy = t.confluences?.[0] || "—";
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
        className="sticky top-0 z-20 border-b border-border/60 bg-background/95 px-6 py-4 backdrop-blur animate-fade-in"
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
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-500/15 text-[11px] font-bold tracking-wide text-violet-300">
            {t.ticker.slice(0, 3).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight">{t.ticker}</h2>
              <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${dirBadgeClass}`}>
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
      <div className="mx-auto grid max-w-6xl gap-5 px-6 py-6 lg:grid-cols-[1fr_320px]">
        {/* LEFT column */}
        <div className="space-y-5">
          {/* Hero P&L */}
          <div
            className={`animate-fade-in rounded-xl border p-5 ${
              isWin
                ? "border-primary/30 bg-primary/5 shadow-[0_0_32px_-8px_rgba(var(--theme-ui-rgb),0.35)]"
                : isLoss
                  ? "border-destructive/30 bg-destructive/5"
                  : "border-border/60 bg-card/60"
            }`}
            style={stagger(80)}
          >
            <div className="text-xs font-medium text-muted-foreground">Total P&amp;L</div>
            <div className="mt-1 flex items-center gap-3">
              <TrendingUp className={`h-6 w-6 ${isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground/60"}`} />
              <div
                className={`metric-num text-4xl tracking-tight ${isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"}`}
                style={{ fontWeight: 800 }}
              >
                {fmtMoney(t.returned)}
              </div>
            </div>
          </div>

          <TradeComplianceCard trade={t} style={stagger(120)} />

          {/* Trade Metadata card */}
          <div className="animate-fade-in rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(180)}>
            <div className="mb-4 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h3 className="text-base font-semibold">Trade Metadata</h3>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <MetaField icon={<BarChart3 className="h-3.5 w-3.5 text-primary" />} label="Setup" value={strategy} />
              <MetaField
                icon={<MapPin className="h-3.5 w-3.5 text-primary" />}
                label="Session"
                value={
                  t.session ? (
                    <span className="inline-flex rounded-full border border-border/60 bg-background/60 px-2.5 py-0.5 text-[11px] font-medium">
                      {t.session}
                    </span>
                  ) : "—"
                }
              />
            </div>

            <div className="my-4 h-px bg-border/60" />

            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <MetaField
                icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                label="Entry Date"
                value={<span className="metric-num" style={{ fontWeight: 700 }}>{combineDateAndTime(t.datetime, t.entryTime)}</span>}
              />
              <MetaField
                icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                label="Exit Date"
                value={<span className="metric-num" style={{ fontWeight: 700 }}>{t.exitTime ? combineDateAndTime(t.datetime, t.exitTime) : "—"}</span>}
              />
            </div>

            <div className="my-4 h-px bg-border/60" />

            <div className="grid grid-cols-3 gap-x-6 gap-y-4">
              <MetaField
                icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                label="Risk"
                value={<span className="metric-num text-lg" style={{ fontWeight: 700 }}>{fmtMoney(t.risked, { signed: false })}</span>}
              />
              <MetaField
                icon={<Target className="h-3.5 w-3.5 text-primary" />}
                label="Risk/Reward Ratio"
                value={<span className="metric-num text-lg" style={{ fontWeight: 700 }}>{rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}</span>}
              />
              <MetaField
                icon={<DollarSign className="h-3.5 w-3.5 text-primary" />}
                label="Realized P&L"
                value={
                  <span
                    className={`metric-num text-lg ${isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"}`}
                    style={{ fontWeight: 700 }}
                  >
                    {fmtMoney(t.returned)}
                  </span>
                }
              />
            </div>
          </div>

          {t.notes && (
            <div className="animate-fade-in rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(320)}>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5 text-primary" /> Strategy Notes
              </div>
              <div className="rounded-lg border border-border/40 bg-background/40 p-3 text-sm leading-relaxed text-foreground/90">
                {t.notes}
              </div>
            </div>
          )}

          {(t.chartImage || t.chartUrl) && (
            <div
              className="animate-fade-in overflow-hidden rounded-xl border border-border/60 bg-black"
              style={stagger(420)}
            >
              <div className="border-b border-border/60 bg-card/60 px-5 py-3 text-xs font-medium text-muted-foreground">
                Trade Screenshots (1)
              </div>
              <img src={t.chartImage || t.chartUrl} alt="chart" className="max-h-[520px] w-full object-contain" />
            </div>
          )}
        </div>

        {/* RIGHT sidebar */}
        <div className="space-y-5">
          <div className="animate-fade-in rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(180)}>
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
                <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${dirBadgeClass}`}>
                  {dirLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="animate-fade-in rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(280)}>
            <div className="mb-4 flex items-center gap-2">
              <Tag className="h-4 w-4 text-primary" />
              <h3 className="text-base font-semibold">Tags</h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags</span>}
              {tags.map((tag) => (
                <span key={tag} className="rounded-full border border-border/60 bg-background/60 px-2.5 py-1 font-mono text-[11px] text-foreground/85">
                  {tag}
                </span>
              ))}
            </div>
          </div>

          {t.emotion && (
            <div className="animate-fade-in rounded-xl border border-border/60 bg-card/60 p-5" style={stagger(360)}>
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
