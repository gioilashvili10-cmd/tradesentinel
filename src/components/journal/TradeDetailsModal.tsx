import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { countsInRR, type Trade } from "@/lib/trades";
import { loadAccounts } from "@/lib/accounts";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord } from "@/lib/share-trade";
import { TradeShareDialog } from "./TradeShareDialog";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  Download,
  ImageIcon,
  MapPin,
  Maximize2,
  Pencil,
  Share2,
  Tag,
  Target,
  TrendingUp,
  Trash2,
  AlertTriangle,
  DollarSign,
  Info,
  X,
  Newspaper,
} from "lucide-react";

interface Props {
  trade: Trade | null;
  onClose: () => void;
  onEdit?: (trade: Trade) => void;
  onDelete?: (id: string) => void;
}


function fmtDateLong(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "long",
    day: "2-digit",
    year: "numeric",
  });
}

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

export function TradeDetailsModal({ trade, onClose, onEdit, onDelete }: Props) {
  const [shareOpen, setShareOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const accountName = useMemo(() => {
    if (!trade?.accountId) return null;
    return loadAccounts().find((a) => a.id === trade.accountId)?.name ?? null;
  }, [trade]);

  const images = useMemo<string[]>(() => {
    if (!trade) return [];
    const arr = trade.chartImages && trade.chartImages.length > 0 ? trade.chartImages.slice() : [];
    if (arr.length === 0 && trade.chartImage) arr.push(trade.chartImage);
    if (arr.length === 0 && trade.chartUrl) arr.push(trade.chartUrl);
    return arr;
  }, [trade]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setLightboxIndex(null);
        return;
      }
      if (e.key === "ArrowRight")
        setLightboxIndex((i) => (i === null ? null : (i + 1) % Math.max(images.length, 1)));
      if (e.key === "ArrowLeft")
        setLightboxIndex((i) =>
          i === null ? null : (i - 1 + Math.max(images.length, 1)) % Math.max(images.length, 1),
        );
    }
    // capture phase so we swallow Escape before Radix Dialog closes the parent modal
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightboxIndex, images.length]);

  if (!trade) return null;
  const t = trade;
  const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
  const isWin = t.returned > 0;
  const isLoss = t.returned < 0;
  const dirLabel = t.direction === "Long" ? "BUY" : "SELL";
  const dirBadgeClass =
    t.direction === "Long"
      ? "border-primary/40 bg-primary/15 text-primary"
      : "border-destructive/40 bg-destructive/15 text-destructive";
  const strategy = t.confluences?.[0] || "—";
  const tags = [
    ...(t.psychTags ?? []),
    `result:${t.status.toLowerCase().replace(/[^a-z]/g, "")}`,
  ];

  return (
    <>
      <Dialog open={!!trade} onOpenChange={(o) => !o && onClose()}>

      <DialogContent
        className="!left-0 !top-0 !max-h-none !w-screen !max-w-none !translate-x-0 !translate-y-0 h-screen overflow-y-auto rounded-none border-0 bg-background p-0 shadow-none data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 sm:rounded-none"
        onPointerDownOutside={(e) => {
          if (lightboxIndex !== null) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (lightboxIndex !== null) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (lightboxIndex !== null) e.preventDefault();
        }}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 border-b border-border/60 bg-background/95 px-6 py-4 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 text-sm font-medium text-foreground/80 hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => setShareOpen(true)}
                className="gap-1 bg-primary/15 text-primary border border-primary/40 hover:bg-primary/25 hover:text-primary shadow-[0_0_18px_-6px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))]"
              >
                <Share2 className="h-4 w-4" />
                Share Card
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void shareTradeToDiscord(t)}
                className="border-border/60"
              >
                <Download className="h-4 w-4" />
                Export
              </Button>

              {onEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onEdit(t);
                    onClose();
                  }}
                  className="border-border/60"
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </Button>
              )}
              {onDelete && (
                <Button
                  size="sm"
                  onClick={() => {
                    onDelete(t.id);
                    onClose();
                  }}
                  className="bg-destructive/90 text-destructive-foreground hover:bg-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              )}
            </div>
          </div>

          {/* Ticker header */}
          <div className="mx-auto mt-4 flex max-w-7xl items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-500/15 text-[11px] font-bold tracking-wide text-violet-300">
              {t.ticker.slice(0, 3).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight">{t.ticker}</h2>
                <span
                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${dirBadgeClass}`}
                >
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
        <div className="mx-auto grid max-w-7xl gap-5 px-6 py-6 lg:grid-cols-[1fr_360px]">
          {/* LEFT column */}
          <div className="space-y-5">
            {/* Hero P&L */}
            <div
              className={`rounded-xl border p-5 ${
                isWin
                  ? "border-primary/30 bg-primary/5 shadow-[0_0_32px_-8px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]"
                  : isLoss
                    ? "border-destructive/30 bg-destructive/5"
                    : "border-border/60 bg-card/60"
              }`}
            >
              <div className="text-xs font-medium text-muted-foreground">Total P&amp;L</div>
              <div className="mt-1 flex items-center gap-3">
                <TrendingUp
                  className={`h-6 w-6 ${
                    isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground/60"
                  }`}
                />
                <div
                  className={`metric-num text-4xl tracking-tight ${
                    isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"
                  }`}
                  style={{ fontWeight: 800 }}
                >
                  {fmtMoney(t.returned)}
                </div>
              </div>
            </div>

            {/* Trade Metadata card */}
            <div className="rounded-xl border border-border/60 bg-card/60 p-5">
              <div className="mb-4 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h3 className="text-base font-semibold">Trade Metadata</h3>
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <MetaField
                  icon={<BarChart3 className="h-3.5 w-3.5 text-primary" />}
                  label="Setup"
                  value={strategy}
                />
                <MetaField
                  icon={<MapPin className="h-3.5 w-3.5 text-primary" />}
                  label="Session"
                  value={
                    t.session ? (
                      <span className="inline-flex rounded-full border border-border/60 bg-background/60 px-2.5 py-0.5 text-[11px] font-medium">
                        {t.session}
                      </span>
                    ) : (
                      "—"
                    )
                  }
                />
                <MetaField
                  icon={<Newspaper className="h-3.5 w-3.5 text-primary" />}
                  label="News"
                  value={
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                        t.news
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/60 bg-background/60 text-muted-foreground"
                      }`}
                    >
                      {t.news ? "On" : "Off"}
                    </span>
                  }
                />
              </div>


              <div className="my-4 h-px bg-border/60" />

              <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                <MetaField
                  icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                  label="Entry Date"
                  value={
                    <span className="metric-num" style={{ fontWeight: 700 }}>
                      {combineDateAndTime(t.datetime, t.entryTime)}
                    </span>
                  }
                />
                <MetaField
                  icon={<Calendar className="h-3.5 w-3.5 text-primary" />}
                  label="Exit Date"
                  value={
                    <span className="metric-num" style={{ fontWeight: 700 }}>
                      {t.exitTime ? combineDateAndTime(t.datetime, t.exitTime) : "—"}
                    </span>
                  }
                />
              </div>

              <div className="my-4 h-px bg-border/60" />

              <div className="grid grid-cols-3 gap-x-6 gap-y-4">
                <MetaField
                  icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                  label="Risk"
                  value={
                    <span className="metric-num text-lg" style={{ fontWeight: 700 }}>
                      {fmtMoney(t.risked, { signed: false })}
                    </span>
                  }
                />
                <MetaField
                  icon={<Target className="h-3.5 w-3.5 text-primary" />}
                  label="Risk/Reward Ratio"
                  value={
                    <span className="metric-num text-lg" style={{ fontWeight: 700 }}>
                      {rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}
                    </span>
                  }
                />
                <MetaField
                  icon={<DollarSign className="h-3.5 w-3.5 text-primary" />}
                  label="Realized P&L"
                  value={
                    <span
                      className={`metric-num text-lg ${
                        isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"
                      }`}
                      style={{ fontWeight: 700 }}
                    >
                      {fmtMoney(t.returned)}
                    </span>
                  }
                />
              </div>
            </div>

            {/* Chart Screenshots section */}
            <div className="rounded-xl border border-border/60 bg-card/60 p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-semibold">Chart Screenshots</h3>
                </div>
                {images.length > 0 && (
                  <span className="rounded-full border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {images.length}
                  </span>
                )}
              </div>
              {images.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {images.map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightboxIndex(i)}
                      className="group relative block w-full overflow-hidden rounded-xl border border-border bg-black transition-all hover:border-primary/50 hover:shadow-[0_0_28px_-8px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
                      aria-label={`Expand chart screenshot ${i + 1}`}
                    >
                      <img
                        src={src}
                        alt={`Trade chart screenshot ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="max-h-[22rem] w-full object-contain transition-transform duration-300 group-hover:scale-[1.01]"
                      />
                      <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-background/70 px-2 py-1 text-[11px] font-medium text-foreground/85 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" />
                        Expand
                      </span>
                      <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white/90">
                        #{i + 1}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 bg-background/40 px-4 py-10 text-center">
                  <ImageIcon className="h-5 w-5 text-muted-foreground/70" />
                  <p className="text-xs text-muted-foreground">
                    No screenshot attached to this trade.
                  </p>
                </div>
              )}
            </div>

            {t.notes && (
              <div className="rounded-xl border border-border/60 bg-card/60 p-5">
                <div className="mb-2 text-xs font-medium text-muted-foreground">Notes</div>
                <div className="text-sm leading-relaxed text-foreground/90">{t.notes}</div>
              </div>
            )}

          </div>

          {/* RIGHT sidebar */}
          <div className="space-y-5">
            <div className="rounded-xl border border-border/60 bg-card/60 p-5">
              <div className="mb-4 flex items-center gap-2">
                <Info className="h-4 w-4 text-primary" />
                <h3 className="text-base font-semibold">Trade Info</h3>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Target className="h-3.5 w-3.5 text-primary" />
                    Strategy
                  </div>
                  <span className="inline-flex rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs font-medium">
                    {strategy}
                  </span>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    Account
                  </div>
                  <div className="text-sm font-medium text-foreground/90">
                    {accountName || "—"}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs text-muted-foreground">Trade Type</div>
                  <span
                    className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${dirBadgeClass}`}
                  >
                    {dirLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-card/60 p-5">
              <div className="mb-4 flex items-center gap-2">
                <Tag className="h-4 w-4 text-primary" />
                <h3 className="text-base font-semibold">Tags</h3>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.length === 0 && (
                  <span className="text-xs text-muted-foreground">No tags</span>
                )}
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border/60 bg-background/60 px-2.5 py-1 font-mono text-[11px] text-foreground/85"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
        </DialogContent>
      </Dialog>
      <TradeShareDialog trade={t} open={shareOpen} onClose={() => setShareOpen(false)} />

      {lightboxIndex !== null && images[lightboxIndex] && typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setLightboxIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Chart screenshot fullscreen preview"
          style={{ pointerEvents: "auto" }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex(null);
            }}
            className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/60 bg-background/70 text-foreground/90 backdrop-blur transition-colors hover:border-primary/50 hover:text-primary"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((i) =>
                    i === null ? null : (i - 1 + images.length) % images.length,
                  );
                }}
                className="absolute left-4 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/60 bg-background/70 text-foreground/90 backdrop-blur hover:border-primary/50 hover:text-primary"
                aria-label="Previous image"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex((i) => (i === null ? null : (i + 1) % images.length));
                }}
                className="absolute right-4 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border/60 bg-background/70 text-foreground/90 backdrop-blur hover:border-primary/50 hover:text-primary"
                aria-label="Next image"
              >
                ›
              </button>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-border/60 bg-background/70 px-3 py-1 font-mono text-xs text-foreground/85 backdrop-blur">
                {lightboxIndex + 1} / {images.length}
              </span>
            </>
          )}
          <img
            src={images[lightboxIndex]}
            alt="Trade chart full preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] max-w-[95vw] rounded-xl border border-border object-contain shadow-[0_0_60px_-10px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]"
          />
        </div>,
        document.body,
      )}
    </>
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
