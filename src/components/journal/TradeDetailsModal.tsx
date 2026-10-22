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
  Target,
  TrendingUp,
  TrendingDown,
  Trash2,
  AlertTriangle,
  DollarSign,
  Info,
  X,
  Newspaper,
  Clock,
  Timer,
  Crosshair,
  Layers,
  Compass,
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

/** "03:19" → minutes since midnight (supports optional AM/PM). */
function toMinutes(v?: string): number | null {
  if (!v) return null;
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(v);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  return h * 60 + min;
}

function holdDuration(entry?: string, exit?: string): string {
  const a = toMinutes(entry);
  const b = toMinutes(exit);
  if (a === null || b === null) return "—";
  let diff = b - a;
  if (diff < 0) diff += 24 * 60; // crossed midnight
  if (diff < 60) return `${diff} min`;
  const h = Math.floor(diff / 60);
  const r = diff % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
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
  const weekday = t.datetime ? new Date(t.datetime).toLocaleDateString(undefined, { weekday: "long" }) : "—";
  const duration = holdDuration(t.entryTime, t.exitTime);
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
        <div className="sticky top-0 z-10 border-b border-foreground/[0.07] bg-background/70 px-4 py-4 backdrop-blur-2xl sm:px-6">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground/[0.06] pl-2.5 pr-4 text-sm font-medium text-foreground/85 transition-all hover:bg-foreground/[0.1] hover:text-foreground active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                size="sm"
                onClick={() => setShareOpen(true)}
                className="h-9 gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-4 text-primary shadow-[0_0_22px_-8px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))] hover:bg-primary/25 hover:text-primary"
              >
                <Share2 className="h-4 w-4" />
                Share Card
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void shareTradeToDiscord(t)}
                className="h-9 rounded-full border-foreground/10 bg-foreground/[0.04] px-4"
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
                  className="h-9 rounded-full border-foreground/10 bg-foreground/[0.04] px-4"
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
                  className="h-9 rounded-full border border-destructive/30 bg-destructive/15 px-4 text-destructive hover:bg-destructive/25 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              )}
            </div>
          </div>

          {/* Ticker header */}
          <div className="mx-auto mt-4 flex max-w-7xl items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/30 to-violet-500/10 text-xs font-bold tracking-wide text-violet-200 shadow-[0_8px_24px_-12px_rgba(139,92,246,calc(0.9*var(--glow)))]">
              {t.ticker.slice(0, 3).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold tracking-tight">{t.ticker}</h2>
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${dirBadgeClass}`}
                >
                  {dirLabel}
                </span>
              </div>
              <div className="text-[13px] text-muted-foreground">
                {t.session ? `${t.session} session` : "—"} • {fmtDateShort(t.datetime)}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* LEFT column */}
          <div className="min-w-0 space-y-6">
            {/* Hero P&L */}
            <div
              className="rise-in relative overflow-hidden rounded-[1.75rem] border border-foreground/10"
              style={{
                background: isWin
                  ? "radial-gradient(120% 150% at 0% 0%, rgba(var(--theme-ui-rgb), calc(0.05 + 0.15 * var(--glow))), transparent 62%), rgba(var(--tint-rgb), 0.03)"
                  : isLoss
                    ? "radial-gradient(120% 150% at 0% 0%, rgba(var(--theme-neg-rgb), calc(0.05 + 0.15 * var(--glow))), transparent 62%), rgba(var(--tint-rgb), 0.03)"
                    : "rgba(var(--tint-rgb), 0.035)",
                boxShadow: "0 1px 0 rgba(var(--tint-rgb), 0.06) inset",
              }}
            >
              <div className="px-6 pb-5 pt-6 sm:px-8 sm:pt-7">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Total P&amp;L
                  </div>
                  <span
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                      isWin
                        ? "border-primary/30 bg-primary/10 text-primary"
                        : isLoss
                          ? "border-destructive/30 bg-destructive/10 text-destructive"
                          : "border-foreground/10 bg-foreground/[0.05] text-foreground/70"
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3.5">
                  {isLoss ? (
                    <TrendingDown className="h-8 w-8 shrink-0 text-destructive" />
                  ) : (
                    <TrendingUp className={`h-8 w-8 shrink-0 ${isWin ? "text-primary" : "text-foreground/60"}`} />
                  )}
                  <div
                    className={`metric-num text-5xl leading-none tracking-tight sm:text-6xl ${
                      isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground"
                    }`}
                    style={{ fontWeight: 800 }}
                  >
                    {fmtMoney(t.returned)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 border-t border-foreground/[0.08] bg-black/15">
                <HeroTile
                  icon={<AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
                  label="Risk"
                  value={fmtMoney(t.risked, { signed: false })}
                />
                <HeroTile
                  icon={<Target className="h-3.5 w-3.5 text-primary" />}
                  label="R Multiple"
                  value={rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}
                  tone={rr > 0 ? "pos" : rr < 0 ? "neg" : "flat"}
                />
                <HeroTile
                  icon={<DollarSign className="h-3.5 w-3.5 text-primary" />}
                  label="Realized"
                  value={fmtMoney(t.returned)}
                  tone={isWin ? "pos" : isLoss ? "neg" : "flat"}
                />
              </div>
            </div>

            {/* Trade Metadata — grouped list */}
            <div className="rise-in" style={{ animationDelay: "80ms" }}>
              <div className="td-caption">Trade Metadata</div>
              <div className="td-group">
                <ListRow icon={<BarChart3 className="h-4 w-4 text-primary" />} label="Setup">
                  {strategy}
                </ListRow>
                <ListRow icon={<MapPin className="h-4 w-4 text-primary" />} label="Session">
                  {t.session ? (
                    <span className="inline-flex rounded-full bg-foreground/[0.07] px-2.5 py-0.5 text-[12px] font-medium">
                      {t.session}
                    </span>
                  ) : (
                    "—"
                  )}
                </ListRow>
                <ListRow icon={<Newspaper className="h-4 w-4 text-primary" />} label="News">
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                      t.news ? "bg-primary/15 text-primary" : "bg-foreground/[0.07] text-muted-foreground"
                    }`}
                  >
                    {t.news ? "On" : "Off"}
                  </span>
                </ListRow>
                <ListRow icon={<Calendar className="h-4 w-4 text-primary" />} label="Day">
                  {weekday}
                </ListRow>
                <ListRow icon={<Clock className="h-4 w-4 text-primary" />} label="Time">
                  <span className="metric-num" style={{ fontWeight: 600 }}>
                    {t.entryTime ? `${t.entryTime}${t.exitTime ? ` → ${t.exitTime}` : ""}` : "—"}
                  </span>
                </ListRow>
                <ListRow icon={<Timer className="h-4 w-4 text-primary" />} label="Duration">
                  <span className="metric-num" style={{ fontWeight: 600 }}>{duration}</span>
                </ListRow>
                {(t.entryPrice !== undefined || t.exitPrice !== undefined) && (
                  <ListRow icon={<Crosshair className="h-4 w-4 text-primary" />} label="Entry → Exit price">
                    <span className="metric-num" style={{ fontWeight: 600 }}>
                      {t.entryPrice ?? "—"} → {t.exitPrice ?? "—"}
                    </span>
                  </ListRow>
                )}
                {t.quantity ? (
                  <ListRow icon={<Layers className="h-4 w-4 text-primary" />} label="Contracts">
                    <span className="metric-num" style={{ fontWeight: 600 }}>{t.quantity}</span>
                  </ListRow>
                ) : null}
                {typeof t.narrativeCorrect === "boolean" && (
                  <ListRow icon={<Compass className="h-4 w-4 text-primary" />} label="Narrative">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                        t.narrativeCorrect ? "bg-primary/15 text-primary" : "bg-foreground/[0.07] text-muted-foreground"
                      }`}
                    >
                      {t.narrativeCorrect ? "Correct" : "Wrong"}
                    </span>
                  </ListRow>
                )}
              </div>
            </div>

            {/* Chart Screenshots section */}
            <div className="rise-in" style={{ animationDelay: "140ms" }}>
              <div className="td-caption flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" />
                  Chart Screenshots
                </span>
                {images.length > 0 && (
                  <span className="rounded-full bg-foreground/[0.08] px-2 py-0.5 font-mono text-[10px] normal-case tracking-normal">
                    {images.length}
                  </span>
                )}
              </div>
              {images.length > 0 ? (
                <div className={`grid grid-cols-1 gap-4 ${images.length > 1 ? "sm:grid-cols-2" : ""}`}>
                  {images.map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightboxIndex(i)}
                      className="group relative block w-full overflow-hidden rounded-[1.4rem] border border-foreground/10 bg-black transition-all duration-500 hover:border-primary/40 hover:shadow-[0_0_44px_-18px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]"
                      aria-label={`Expand chart screenshot ${i + 1}`}
                    >
                      <img
                        src={src}
                        alt={`Trade chart screenshot ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        className={`w-full object-contain transition-transform duration-500 group-hover:scale-[1.015] ${
                          images.length > 1 ? "max-h-[22rem]" : "max-h-[36rem]"
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-foreground/10 bg-background/60 px-3 py-1.5 text-[11px] font-medium text-foreground/90 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" />
                        Expand
                      </span>
                      <span className="absolute bottom-3 left-3 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white/90 backdrop-blur">
                        #{i + 1}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-[1.4rem] border border-dashed border-foreground/15 bg-foreground/[0.02] px-4 py-12 text-center">
                  <ImageIcon className="h-5 w-5 text-muted-foreground/70" />
                  <p className="text-xs text-muted-foreground">No screenshot attached to this trade.</p>
                </div>
              )}
            </div>

            {t.notes && (
              <div className="rise-in" style={{ animationDelay: "200ms" }}>
                <div className="td-caption">Notes</div>
                <div className="td-group px-5 py-4 text-[15px] leading-relaxed text-foreground/90">{t.notes}</div>
              </div>
            )}
          </div>

          {/* RIGHT sidebar */}
          <div className="min-w-0 space-y-6 lg:sticky lg:top-40 lg:self-start">
            <div className="rise-in" style={{ animationDelay: "100ms" }}>
              <div className="td-caption">Trade Info</div>
              <div className="td-group">
                <ListRow icon={<Target className="h-4 w-4 text-primary" />} label="Strategy">
                  {strategy}
                </ListRow>
                <ListRow icon={<MapPin className="h-4 w-4 text-primary" />} label="Account">
                  {accountName || "—"}
                </ListRow>
                <ListRow icon={<Info className="h-4 w-4 text-primary" />} label="Trade Type">
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${dirBadgeClass}`}
                  >
                    {dirLabel}
                  </span>
                </ListRow>
              </div>
            </div>

            <div className="rise-in" style={{ animationDelay: "160ms" }}>
              <div className="td-caption">Tags</div>
              <div className="td-group px-5 py-4">
                <div className="flex flex-wrap gap-2">
                  {tags.length === 0 && <span className="text-xs text-muted-foreground">No tags</span>}
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-foreground/[0.07] px-3 py-1 font-mono text-[11px] text-foreground/85"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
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


function ListRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="td-row">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="min-w-0 truncate text-right text-sm font-medium text-foreground/95">{children}</div>
    </div>
  );
}

function HeroTile({
  icon,
  label,
  value,
  tone = "flat",
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  tone?: "pos" | "neg" | "flat";
}) {
  const toneClass = tone === "pos" ? "text-primary" : tone === "neg" ? "text-destructive" : "text-foreground";
  return (
    <div className="td-hero-tile min-w-0 px-5 py-3.5 sm:px-8">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={`metric-num mt-1 truncate text-lg font-bold tabular-nums ${toneClass}`}>{value}</div>
    </div>
  );
}
