import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { countsInRR, plainConfluences, tradeStrategy, tradeTimeframe, type Trade } from "@/lib/trades";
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
  const strategy = tradeStrategy(t) || "—";
  const timeframe = tradeTimeframe(t);
  const weekday = t.datetime ? new Date(t.datetime).toLocaleDateString(undefined, { weekday: "long" }) : "—";
  const duration = holdDuration(t.entryTime, t.exitTime);
  const moved =
    t.entryPrice !== undefined && t.exitPrice !== undefined
      ? (t.exitPrice - t.entryPrice) * (t.direction === "Long" ? 1 : -1)
      : null;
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
        <div className="sticky top-0 z-10 border-b border-foreground/[0.07] bg-background/70 px-4 py-3 backdrop-blur-2xl sm:px-6 sm:py-4">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground/[0.06] pl-2.5 pr-4 text-sm font-medium text-foreground/85 transition-all hover:bg-foreground/[0.1] hover:text-foreground active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="flex items-center justify-end gap-1.5 sm:gap-2">
              <Button
                size="sm"
                onClick={() => setShareOpen(true)}
                className="h-9 gap-1.5 rounded-full border border-primary/40 bg-primary/15 px-4 text-primary shadow-[0_0_1.375rem_-0.5rem_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))] hover:bg-primary/25 hover:text-primary"
              >
                <Share2 className="h-4 w-4" />
                <span className="hidden sm:inline">Share Card</span><span className="sm:hidden">Share</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void shareTradeToDiscord(t)}
                className="h-9 rounded-full border-foreground/10 bg-foreground/[0.04] px-4"
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Export</span>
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
                  <span className="hidden sm:inline">Edit</span>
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
                  <span className="hidden sm:inline">Delete</span>
                </Button>
              )}
            </div>
          </div>

          {/* Ticker header */}
          <div className="mx-auto mt-4 hidden max-w-7xl items-center gap-3.5 sm:flex">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-300/25 bg-gradient-to-br from-violet-500/30 to-violet-500/10 text-xs font-bold tracking-wide text-violet-200 shadow-[0_0.5rem_1.5rem_-0.75rem_rgba(139,92,246,calc(0.9*var(--glow)))]">
              {t.ticker.slice(0, 3).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-2xl font-bold tracking-tight">{t.ticker}</h2>
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider ${dirBadgeClass}`}
                >
                  {dirLabel}
                </span>
              </div>
              <div className="text-[0.8125rem] text-muted-foreground">
                {t.session ? `${t.session} session` : "—"} • {fmtDateShort(t.datetime)}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6">
          {/* Cinematic hero: the chart itself is the backdrop */}
          <div
            className="rise-in group relative isolate overflow-hidden rounded-[2rem] border border-foreground/10 bg-black"
            style={{ minHeight: images.length ? 360 : 240 }}
          >
            {images[0] && (
              <button type="button" onClick={() => setLightboxIndex(0)} className="absolute inset-0 -z-10 block h-full w-full" aria-label="Expand chart screenshot">
                <img src={images[0]} alt="" className="h-full w-full object-cover opacity-70 transition-transform duration-700 group-hover:scale-[1.03]" />
              </button>
            )}
            <div
              className="pointer-events-none absolute inset-0 -z-10"
              style={{
                background: `linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.05) 32%, rgba(0,0,0,0.72) 72%, rgba(0,0,0,0.94) 100%), radial-gradient(90% 70% at 0% 100%, ${isWin ? "rgba(var(--theme-ui-rgb),0.28)" : isLoss ? "rgba(var(--theme-neg-rgb),0.30)" : "rgba(255,255,255,0.06)"}, transparent 70%)`,
              }}
            />
            <div className="pointer-events-none flex items-start justify-between gap-3 p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="rounded-full bg-white/90 px-3 py-1 text-[0.75rem] font-extrabold tracking-wide text-black">{t.ticker.toUpperCase()}</span>
                <span className={`rounded-full border px-2.5 py-1 text-[0.625rem] font-bold uppercase tracking-[0.16em] backdrop-blur ${dirBadgeClass}`}>{dirLabel}</span>
              </div>
              <span className="rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-white/80 backdrop-blur">
                {t.status}
              </span>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-5 sm:p-7">
              <div className="min-w-0">
                <div className="text-[0.625rem] font-semibold uppercase tracking-[0.3em] text-white/55">Total P&amp;L</div>
                <div
                  className={`metric-num mt-1 text-5xl leading-none tracking-tight sm:text-7xl ${isWin ? "text-primary" : isLoss ? "text-destructive" : "text-white"}`}
                  style={{ fontWeight: 800, textShadow: "0 0.5rem 2.5rem rgba(0,0,0,0.6)" }}
                >
                  {fmtMoney(t.returned)}
                </div>
                <div className="mt-2 text-[0.75rem] text-white/60">
                  {t.session ? `${t.session} · ` : ""}{weekday} · {fmtDateShort(t.datetime)} · risked {fmtMoney(t.risked, { signed: false })}
                </div>
              </div>
              <RGauge r={rr} tone={isWin ? "pos" : isLoss ? "neg" : "flat"} />
            </div>
          </div>

          {/* Trade tape: entry → exit on one line */}
          {(t.entryTime || t.exitTime || t.entryPrice !== undefined) && (
            <div className="rise-in rounded-[1.4rem] border border-foreground/10 bg-foreground/[0.025] px-5 py-4 sm:px-7" style={{ animationDelay: "60ms" }}>
              <div className="flex items-center gap-3 sm:gap-5">
                <TapeEnd label="Entry" time={t.entryTime} price={t.entryPrice} />
                <div className="relative flex-1">
                  <div
                    className="h-[2px] w-full rounded-full"
                    style={{ background: `linear-gradient(90deg, rgba(255,255,255,0.18), ${isWin ? "rgb(var(--theme-ui-rgb))" : isLoss ? "rgb(var(--theme-neg-rgb))" : "rgba(255,255,255,0.4)"})` }}
                  />
                  <span className="absolute left-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border border-foreground/40 bg-background" />
                  <span className={`absolute right-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full ${isWin ? "bg-primary" : isLoss ? "bg-destructive" : "bg-foreground/60"}`} />
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-foreground/10 bg-background px-3 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">
                    {duration}{moved !== null ? ` · ${moved >= 0 ? "+" : ""}${moved.toFixed(2)} pts` : ""}
                  </div>
                </div>
                <TapeEnd label="Exit" time={t.exitTime} price={t.exitPrice} right />
              </div>
            </div>
          )}


          {/* Numbers at a glance */}
          <div className="rise-in grid grid-cols-2 gap-2.5 sm:grid-cols-4" style={{ animationDelay: "80ms" }}>
            <Tile icon={<DollarSign className="h-3.5 w-3.5" />} label="Net P&L" value={fmtMoney(t.returned)} tone={isWin ? "pos" : isLoss ? "neg" : "flat"} />
            <Tile icon={<Target className="h-3.5 w-3.5" />} label="R multiple" value={rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"} tone={rr > 0 ? "pos" : rr < 0 ? "neg" : "flat"} />
            <Tile icon={<AlertTriangle className="h-3.5 w-3.5" />} label="Risk" value={fmtMoney(t.risked, { signed: false })} />
            <Tile icon={<Layers className="h-3.5 w-3.5" />} label="Contracts" value={t.quantity ? String(t.quantity) : "—"} />
            <Tile icon={<Timer className="h-3.5 w-3.5" />} label="Hold time" value={duration} />
            <Tile icon={<Crosshair className="h-3.5 w-3.5" />} label="Points moved" value={moved !== null ? `${moved >= 0 ? "+" : ""}${moved.toFixed(2)}` : "—"} tone={moved === null ? "flat" : moved > 0 ? "pos" : moved < 0 ? "neg" : "flat"} />
            <Tile icon={<DollarSign className="h-3.5 w-3.5" />} label="P&L / contract" value={t.quantity ? fmtMoney(t.returned / t.quantity) : "—"} tone={isWin ? "pos" : isLoss ? "neg" : "flat"} />
            <Tile icon={<TrendingUp className="h-3.5 w-3.5" />} label="Return on risk" value={t.risked > 0 ? `${((t.returned / t.risked) * 100).toFixed(0)}%` : "—"} tone={isWin ? "pos" : isLoss ? "neg" : "flat"} />
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20.625rem]">
            {/* LEFT: more charts + notes */}
            <div className="min-w-0 space-y-5">
              {images.length > 1 && (
                <div className="rise-in grid grid-cols-2 gap-3" style={{ animationDelay: "100ms" }}>
                  {images.slice(1).map((src, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setLightboxIndex(i + 1)}
                      className="group relative block overflow-hidden rounded-[1.3rem] border border-foreground/10 bg-black transition-all hover:border-primary/40"
                      aria-label={`Expand chart screenshot ${i + 2}`}
                    >
                      <img src={src} alt="" loading="lazy" className="max-h-64 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                      <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[0.625rem] text-white/90 backdrop-blur">#{i + 2}</span>
                    </button>
                  ))}
                </div>
              )}
              {!images.length && (
                <div className="flex flex-col items-center justify-center gap-2 rounded-[1.4rem] border border-dashed border-foreground/15 bg-foreground/[0.02] px-4 py-6 text-center">
                  <ImageIcon className="h-5 w-5 text-muted-foreground/70" />
                  <p className="text-xs text-muted-foreground">No screenshot attached to this trade.</p>
                </div>
              )}
              {t.notes && (
                <div className="rise-in" style={{ animationDelay: "140ms" }}>
                  <div className="td-caption">Notes</div>
                  <div className="td-group px-5 py-4 text-[0.9375rem] leading-relaxed text-foreground/90">{t.notes}</div>
                </div>
              )}
              <div className="rise-in" style={{ animationDelay: "160ms" }}>
                <div className="td-caption">Trade review</div>
                <div className="td-group grid gap-px overflow-hidden sm:grid-cols-2">
                  <ReviewCell icon={<Compass className="h-4 w-4" />} label="Narrative" value={typeof t.narrativeCorrect === "boolean" ? (t.narrativeCorrect ? "Correct" : "Wrong") : "—"} tone={typeof t.narrativeCorrect === "boolean" ? (t.narrativeCorrect ? "pos" : "neg") : "flat"} />
                  <ReviewCell icon={<Newspaper className="h-4 w-4" />} label="News" value={t.news ? "News active" : "No news"} tone={t.news ? "neg" : "flat"} />
                  <ReviewCell icon={<Clock className="h-4 w-4" />} label="Day & session" value={`${weekday}${t.session ? " · " + t.session : ""}`} />
                  <ReviewCell icon={<Info className="h-4 w-4" />} label="Emotion" value={t.emotion ?? "—"} />
                </div>
                {plainConfluences(t).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {plainConfluences(t).map((c) => (
                      <span key={c} className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[0.75rem] font-medium text-primary">{c}</span>
                    ))}
                  </div>
                )}
              </div>
              <div className="rise-in" style={{ animationDelay: "180ms" }}>
                <div className="td-caption">Tags</div>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <span key={tag} className="rounded-full border border-foreground/10 bg-foreground/[0.04] px-3 py-1 font-mono text-[0.6875rem] text-foreground/80">{tag}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* RIGHT: the trade as a printed ticket */}
            <div className="rise-in min-w-0 lg:sticky lg:top-40 lg:self-start" style={{ animationDelay: "120ms" }}>
              <div className="relative rounded-[1.6rem] border border-foreground/10 bg-gradient-to-b from-foreground/[0.07] to-foreground/[0.02] shadow-[0_1.875rem_5rem_-2.5rem_rgba(0,0,0,0.9)]">
                <div className="px-6 pb-4 pt-5">
                  <div className="flex items-center justify-between">
                    <div className="text-[0.625rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground">Trade ticket</div>
                    <div className="font-mono text-[0.625rem] text-muted-foreground">#{t.id.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase()}</div>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <div className="text-3xl font-extrabold tracking-tight">{t.ticker.toUpperCase()}</div>
                    <div className={`text-sm font-bold tracking-[0.2em] ${t.direction === "Long" ? "text-primary" : "text-destructive"}`}>{t.direction === "Long" ? "▲ LONG" : "▼ SHORT"}</div>
                  </div>
                </div>
                <div className="relative">
                  <div className="mx-5 border-t border-dashed border-foreground/20" />
                  <span className="absolute -left-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-foreground/10 bg-background" />
                  <span className="absolute -right-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-foreground/10 bg-background" />
                </div>
                <dl className="space-y-2.5 px-6 py-4 font-mono text-[0.78125rem]">
                  <TicketRow k="Account" v={accountName || "—"} />
                  <TicketRow k="Setup" v={strategy} />
                  <TicketRow k="Session" v={t.session ?? "—"} />
                  {timeframe ? <TicketRow k="Timeframe" v={timeframe} /> : null}
                  {t.quantity ? <TicketRow k="Contracts" v={String(t.quantity)} /> : null}
                  <TicketRow k="Risk" v={fmtMoney(t.risked, { signed: false })} />
                  <TicketRow k="News" v={t.news ? "ON" : "OFF"} />
                  {typeof t.narrativeCorrect === "boolean" && <TicketRow k="Narrative" v={t.narrativeCorrect ? "CORRECT" : "WRONG"} />}
                </dl>
                <div className="relative">
                  <div className="mx-5 border-t border-dashed border-foreground/20" />
                  <span className="absolute -left-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-foreground/10 bg-background" />
                  <span className="absolute -right-2.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border border-foreground/10 bg-background" />
                </div>
                <div className="px-6 pb-5 pt-4">
                  <div className="flex h-10 items-end gap-[2px] opacity-70" aria-hidden>
                    {Array.from(t.id.replace(/[^a-z0-9]/gi, "").padEnd(28, "x").slice(0, 28)).map((c, i) => (
                      <span key={i} className="bg-foreground" style={{ width: 1 + (c.charCodeAt(0) % 3), height: `${55 + (c.charCodeAt(0) % 5) * 11}%` }} />
                    ))}
                  </div>
                  <div className="mt-2 text-center font-mono text-[0.625rem] tracking-[0.3em] text-muted-foreground">TRADESENTINEL.CO</div>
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
            className="max-h-[92vh] max-w-[95vw] rounded-xl border border-border object-contain shadow-[0_0_3.75rem_-0.625rem_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]"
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

function Fact({
  icon,
  label,
  children,
  mono,
  wide,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  mono?: boolean;
  wide?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-2xl border border-foreground/[0.08] bg-foreground/[0.03] px-4 py-3 transition-colors hover:bg-foreground/[0.05] ${
        wide ? "sm:col-span-2 xl:col-span-2" : ""
      }`}
    >
      <div className="flex items-center gap-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <span className="text-primary">{icon}</span>
        {label}
      </div>
      <div className={`mt-1 truncate text-[0.9375rem] font-semibold text-foreground/95 ${mono ? "metric-num tabular-nums" : ""}`}>{children}</div>
    </div>
  );
}

function RGauge({ r, tone }: { r: number; tone: "pos" | "neg" | "flat" }) {
  const v = Math.max(-3, Math.min(3, r));
  const th = Math.PI * (1 - (v + 3) / 6);
  const cx = 60, cy = 62, R = 48;
  const x = cx + R * Math.cos(th), y = cy - R * Math.sin(th);
  const col = tone === "pos" ? "rgb(var(--theme-ui-rgb))" : tone === "neg" ? "rgb(var(--theme-neg-rgb))" : "rgba(255,255,255,0.7)";
  return (
    <div className="shrink-0 text-center">
      <svg width="120" height="74" viewBox="0 0 120 74" aria-hidden>
        <path d="M12 62 A48 48 0 0 1 108 62" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="4" strokeLinecap="round" />
        <path d={`M${cx} ${cy - R} A48 48 0 0 ${v >= 0 ? 1 : 0} ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={col} strokeWidth="4" strokeLinecap="round" />
        <circle cx={x} cy={y} r="5.5" fill={col} />
        <text x="60" y="58" textAnchor="middle" fontSize="19" fontWeight="800" fill="#fff" style={{ fontVariantNumeric: "tabular-nums" }}>
          {r ? `${r > 0 ? "+" : ""}${r.toFixed(2)}R` : "—"}
        </text>
      </svg>
      <div className="-mt-1 text-[0.5625rem] font-semibold uppercase tracking-[0.3em] text-white/50">R multiple</div>
    </div>
  );
}

function TapeEnd({ label, time, price, right }: { label: string; time?: string; price?: number; right?: boolean }) {
  return (
    <div className={`shrink-0 ${right ? "text-right" : ""}`}>
      <div className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{label}</div>
      <div className="metric-num mt-0.5 text-lg font-bold tabular-nums">{time ?? "—"}</div>
      <div className="metric-num text-[0.75rem] tabular-nums text-muted-foreground">{price ?? ""}</div>
    </div>
  );
}

function Tile({ icon, label, value, tone = "flat" }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone?: "pos" | "neg" | "flat" }) {
  const c = tone === "pos" ? "text-primary" : tone === "neg" ? "text-destructive" : "text-foreground";
  return (
    <div className="min-w-0 rounded-2xl border border-foreground/10 bg-foreground/[0.03] px-4 py-3">
      <div className="flex items-center gap-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{icon}{label}</div>
      <div className={`metric-num mt-1.5 truncate text-[1.1875rem] font-bold tabular-nums ${c}`}>{value}</div>
    </div>
  );
}

function ReviewCell({ icon, label, value, tone = "flat" }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone?: "pos" | "neg" | "flat" }) {
  const c = tone === "pos" ? "text-primary" : tone === "neg" ? "text-destructive" : "text-foreground/90";
  return (
    <div className="flex items-center gap-3 bg-background/40 px-4 py-3">
      <span className="text-muted-foreground">{icon}</span>
      <div className="min-w-0">
        <div className="text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
        <div className={`truncate text-[0.875rem] font-semibold ${c}`}>{value}</div>
      </div>
    </div>
  );
}

function TicketRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <span className="mx-1 h-px flex-1 translate-y-[-0.1875rem] border-b border-dotted border-foreground/15" />
      <dd className="max-w-[55%] truncate text-right font-semibold text-foreground/95">{v}</dd>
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
      <div className="flex items-center gap-1.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={`metric-num mt-1 truncate text-lg font-bold tabular-nums ${toneClass}`}>{value}</div>
    </div>
  );
}
