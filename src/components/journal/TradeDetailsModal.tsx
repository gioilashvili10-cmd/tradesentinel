import { TradeImage } from "@/components/journal/TradeImage";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { countsInRR, plainConfluences, tradeStrategy, tradeTimeframe, type Trade, tradePartials } from "@/lib/trades";
import { loadAccounts } from "@/lib/accounts";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord } from "@/lib/share-trade";
import { TradeShareDialog } from "./TradeShareDialog";
import { NY, convertTimes, useJournalZone, zoneTag, convertClock } from "@/lib/journalTime";
import { SymbolBadge } from "@/components/SymbolBadge";
import {
  ArrowLeft,
  Download,
  ImageIcon,
  MapPin,
  Maximize2,
  Pencil,
  Share2,
  Target,
  TrendingUp,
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

  const zone = useJournalZone();

  if (!trade) return null;
  const t = trade;
  const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
  const isWin = t.returned > 0;
  const isLoss = t.returned < 0;
  const dirLabel = t.direction === "Long" ? "BUY" : "SELL";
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

  const tone: Tone = isWin ? "pos" : isLoss ? "neg" : "flat";
  const statusKey = t.status === "Win" ? "pos" : t.status === "Loss" ? "neg" : t.status === "Partials" ? "warn" : "flat";
  const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
  const price = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const rText = rr ? `${signed(rr)}R` : "—";
  const onRisk = t.risked > 0 ? (t.returned / t.risked) * 100 : null;
  const shown = convertTimes(t, NY, zone);
  const times = shown.entryTime || shown.exitTime ? `${shown.entryTime ?? "—"} → ${shown.exitTime ?? "—"} ${zoneTag(zone)}` : "Times not logged";
  const prices = t.entryPrice !== undefined && t.exitPrice !== undefined ? `${price(t.entryPrice)} → ${price(t.exitPrice)}` : "Prices not logged";
  const confluences = plainConfluences(t);
  const partials = tradePartials(t);

  return (
    <>
      <Dialog open={!!trade} onOpenChange={(o) => !o && onClose()}>

      <DialogContent
        hideClose
        className="tdn !left-0 !top-0 !block !max-h-none !w-screen !max-w-none !translate-x-0 !translate-y-0 h-screen overflow-y-auto rounded-none border-0 p-0 shadow-none data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 sm:rounded-none"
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
        <DialogTitle className="sr-only">{`${t.ticker} trade details`}</DialogTitle>
        {/* Top bar */}
        <div className="tdn-top">
          <div className="tdn-wrap tdn-bar">
            <button type="button" onClick={onClose} className="tdn-key">
              <ArrowLeft />
              Back
            </button>
            <div className="tdn-actions">
              <button type="button" onClick={() => setShareOpen(true)} className="tdn-key tdn-key-main">
                <Share2 />
                <span>Share Card</span>
              </button>
              <button type="button" onClick={() => void shareTradeToDiscord(t)} className="tdn-key" aria-label="Export">
                <Download />
                <span>Export</span>
              </button>
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onEdit(t);
                    onClose();
                  }}
                  className="tdn-key"
                  aria-label="Edit"
                >
                  <Pencil />
                  <span>Edit</span>
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(t.id);
                    onClose();
                  }}
                  className="tdn-key tdn-key-danger"
                  aria-label="Delete"
                >
                  <Trash2 />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>

          {/* Ticker header */}
          <div className="tdn-wrap tdn-id">
            <div className="tdn-coin" aria-hidden>
              <SymbolBadge symbol={t.ticker} className="sym-lg" />
            </div>
            <div className="min-w-0">
              <div className="tdn-name">
                <h2>{t.ticker}</h2>
                <span className="tdn-chip" data-k={t.direction === "Long" ? "buy" : "sell"}>{dirLabel}</span>
                <span className="tdn-chip" data-k={statusKey}>{t.status}</span>
              </div>
              <div className="tdn-mut tdn-sub">
                {t.session ? `${t.session} session • ` : ""}{fmtDateShort(t.datetime)}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="tdn-wrap tdn-body">
          {/* Result, and the chart in its own sunken screen: nothing is written over the candles */}
          <section className="tdn-card tdn-hero rise-in">
            <div className="tdn-hero-top">
              <div className="min-w-0">
                <div className="tdn-cap">Total P&amp;L</div>
                <div className="tdn-pnl" data-tone={tone}>{fmtMoney(t.returned)}</div>
                <div className="tdn-mut tdn-sub">
                  {t.session ? `${t.session} · ` : ""}{weekday} · {fmtDateShort(t.datetime)} · risked {fmtMoney(t.risked, { signed: false })}
                </div>
              </div>
              <RDial r={rr} tone={tone} />
            </div>
            {images[0] && (
              <button type="button" onClick={() => setLightboxIndex(0)} className="tdn-screen" aria-label="Expand chart screenshot">
                <TradeImage src={images[0]} alt={`${t.ticker} chart screenshot`} />
                <span className="tdn-zoom" aria-hidden><Maximize2 /></span>
              </button>
            )}
          </section>

          {/* Entry → exit in a groove */}
          {(t.entryTime || t.exitTime || t.entryPrice !== undefined) && (
            <section className="tdn-card tdn-tape rise-in" style={{ animationDelay: "60ms" }}>
              <TapeEnd label="Entry" time={shown.entryTime} price={t.entryPrice} />
              <div className="tdn-track" data-tone={tone}>
                <span className="tdn-groove"><i /></span>
                <span className="tdn-knob tdn-knob-in" />
                <span className="tdn-knob tdn-knob-out" />
                <span className="tdn-held">
                  {duration}{moved !== null ? ` · ${signed(moved)} pts` : ""}
                </span>
              </div>
              <TapeEnd label="Exit" time={shown.exitTime} price={t.exitPrice} right />
            </section>
          )}

          {partials.length > 0 && (
            <section className="tdn-card rise-in" style={{ animationDelay: "70ms" }}>
              <h3 className="tdn-cap"><Layers /> Partial exits</h3>
              <div className="tdn-well tdn-notes">
                {partials.map((p, i) => {
                  const at = convertClock(t.datetime, t.entryTime, p.time, NY, zone);
                  return (
                    <div key={i} className="flex justify-between gap-4 tabular-nums">
                      <span>{p.qty ? `${p.qty} contract${p.qty === 1 ? "" : "s"} @ ` : ""}{price(p.price)}</span>
                      <span className="tdn-mut">{at ? `${at} ${zoneTag(zone)}` : ""}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Numbers at a glance: each with its own small read-out */}
          <div className="tdn-tiles rise-in" style={{ animationDelay: "80ms" }}>
            <Tile icon={<DollarSign />} label="Net P&L" value={fmtMoney(t.returned)} tone={tone}>
              <span>{accountName ?? t.status}</span>
            </Tile>
            <Tile icon={<Target />} label="R multiple" value={rText} tone={rr > 0 ? "pos" : rr < 0 ? "neg" : "flat"}>
              <RScale r={rr} />
            </Tile>
            <Tile icon={<AlertTriangle />} label="Risk" value={fmtMoney(t.risked, { signed: false })}>
              <span>{t.quantity ? `${fmtMoney(t.risked / t.quantity, { signed: false })} per contract` : "Planned loss"}</span>
            </Tile>
            <Tile icon={<Layers />} label="Contracts" value={t.quantity ? String(t.quantity) : "—"}>
              <Pips count={t.quantity ?? 0} />
            </Tile>
            <Tile icon={<Timer />} label="Hold time" value={duration}>
              <span>{times}</span>
            </Tile>
            <Tile icon={<Crosshair />} label="Points moved" value={moved !== null ? signed(moved) : "—"} tone={moved === null ? "flat" : moved > 0 ? "pos" : moved < 0 ? "neg" : "flat"}>
              <span>{prices}</span>
            </Tile>
            <Tile icon={<DollarSign />} label="P&L / contract" value={t.quantity ? fmtMoney(t.returned / t.quantity) : "—"} tone={tone}>
              <span>{t.quantity ? `× ${t.quantity} contract${t.quantity === 1 ? "" : "s"}` : "Size not logged"}</span>
            </Tile>
            <Tile icon={<TrendingUp />} label="Return on risk" value={onRisk !== null ? `${onRisk.toFixed(0)}%` : "—"} tone={tone}>
              <span className="tdn-meter" data-tone={tone}><i style={{ width: `${Math.min(100, Math.abs(onRisk ?? 0) / 3)}%` }} /></span>
            </Tile>
          </div>

          <div className="tdn-cols">
            {/* LEFT: more charts, notes, review */}
            <div className="min-w-0 tdn-stack">
              {images.length > 1 && (
                <div className="tdn-shots rise-in" style={{ animationDelay: "100ms" }}>
                  {images.slice(1).map((src, i) => (
                    <button key={i} type="button" onClick={() => setLightboxIndex(i + 1)} className="tdn-card tdn-shot" aria-label={`Expand chart screenshot ${i + 2}`}>
                      <TradeImage src={src} alt="" loading="lazy" />
                      <span>#{i + 2}</span>
                    </button>
                  ))}
                </div>
              )}
              {!images.length && (
                <div className="tdn-card">
                  <div className="tdn-well tdn-none">
                    <ImageIcon />
                    <p className="tdn-mut">No screenshot attached to this trade.</p>
                  </div>
                </div>
              )}
              {t.notes && (
                <section className="tdn-card rise-in" style={{ animationDelay: "140ms" }}>
                  <h3 className="tdn-cap"><Pencil /> Notes</h3>
                  <div className="tdn-well tdn-notes">{t.notes}</div>
                </section>
              )}
              <section className="rise-in" style={{ animationDelay: "160ms" }}>
                <h3 className="tdn-cap tdn-outside">Trade review</h3>
                <div className="tdn-review">
                  <ReviewCell icon={<Compass />} label="Narrative" value={typeof t.narrativeCorrect === "boolean" ? (t.narrativeCorrect ? "Correct" : "Wrong") : "—"} tone={typeof t.narrativeCorrect === "boolean" ? (t.narrativeCorrect ? "pos" : "neg") : "flat"} />
                  <ReviewCell icon={<Newspaper />} label="News" value={t.news ? "News active" : "No news"} tone={t.news ? "neg" : "flat"} />
                  <ReviewCell icon={<Clock />} label="Day & session" value={`${weekday}${t.session ? " · " + t.session : ""}`} />
                  <ReviewCell icon={<Info />} label="Emotion" value={t.emotion ?? "—"} />
                </div>
              </section>
              <section className="tdn-card rise-in" style={{ animationDelay: "180ms" }}>
                <h3 className="tdn-cap"><MapPin /> {confluences.length ? "Setup & tags" : "Tags"}</h3>
                <div className="tdn-tags">
                  {confluences.map((c) => (
                    <span key={c} className="tdn-tag tdn-tag-up">{c}</span>
                  ))}
                  {tags.map((tag) => (
                    <span key={tag} className="tdn-tag">{tag}</span>
                  ))}
                </div>
              </section>
            </div>

            {/* RIGHT: the trade as a ticket */}
            <aside className="tdn-side rise-in" style={{ animationDelay: "120ms" }}>
              <div className="tdn-card tdn-ticket">
                <div className="tdn-ticket-head">
                  <span className="tdn-cap">Trade ticket</span>
                  <span className="tdn-mut tdn-serial">#{t.id.replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase()}</span>
                </div>
                <div className="tdn-ticket-name">
                  <b>{t.ticker.toUpperCase()}</b>
                  <span className="tdn-chip" data-k={t.direction === "Long" ? "buy" : "sell"}>{t.direction === "Long" ? "▲ LONG" : "▼ SHORT"}</span>
                </div>
                <div className="tdn-tear" aria-hidden><i /><i /></div>
                <dl className="tdn-rows">
                  <TicketRow k="Account" v={accountName || "—"} />
                  <TicketRow k="Setup" v={strategy} />
                  <TicketRow k="Session" v={t.session ?? "—"} />
                  {timeframe ? <TicketRow k="Timeframe" v={timeframe} /> : null}
                  {t.quantity ? <TicketRow k="Contracts" v={String(t.quantity)} /> : null}
                  <TicketRow k="Risk" v={fmtMoney(t.risked, { signed: false })} />
                  <TicketRow k="News" v={t.news ? "ON" : "OFF"} />
                  {typeof t.narrativeCorrect === "boolean" && <TicketRow k="Narrative" v={t.narrativeCorrect ? "CORRECT" : "WRONG"} />}
                </dl>
                <div className="tdn-tear" aria-hidden><i /><i /></div>
                <div className="tdn-well tdn-code" aria-hidden>
                  {Array.from(t.id.replace(/[^a-z0-9]/gi, "").padEnd(28, "x").slice(0, 28)).map((c, i) => (
                    <span key={i} style={{ width: 1 + (c.charCodeAt(0) % 3), height: `${55 + (c.charCodeAt(0) % 5) * 11}%` }} />
                  ))}
                </div>
                <div className="tdn-mut tdn-brand">REALMJOURNAL.APP</div>
              </div>
            </aside>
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
          <TradeImage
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

type Tone = "pos" | "neg" | "flat";

/** R on a round dial: a groove three quarters of a circle long, filled up to 3R. */
function RDial({ r, tone }: { r: number; tone: Tone }) {
  const R = 44;
  const arc = 2 * Math.PI * R * 0.75;
  const fill = (Math.min(3, Math.abs(r)) / 3) * arc;
  return (
    <div className="tdn-dial" data-tone={tone}>
      <svg viewBox="0 0 112 112" aria-hidden>
        <circle className="tdn-dial-track" cx="56" cy="56" r={R} strokeDasharray={`${arc} 999`} transform="rotate(135 56 56)" />
        {fill > 0 && <circle className="tdn-dial-fill" cx="56" cy="56" r={R} strokeDasharray={`${fill} 999`} transform="rotate(135 56 56)" />}
      </svg>
      <b>{r ? `${r > 0 ? "+" : ""}${r.toFixed(2)}R` : "—"}</b>
      <small>R multiple</small>
    </div>
  );
}

/** −3R … 0 … +3R, filled from the middle. */
function RScale({ r }: { r: number }) {
  const half = (Math.min(3, Math.abs(r)) / 3) * 50;
  return (
    <span className="tdn-meter tdn-scale" data-tone={r > 0 ? "pos" : r < 0 ? "neg" : "flat"}>
      <i style={{ left: `${r < 0 ? 50 - half : 50}%`, width: `${half}%` }} />
    </span>
  );
}

/** One raised dot per contract. */
function Pips({ count }: { count: number }) {
  if (!count) return <span>Size not logged</span>;
  const shown = Math.min(10, Math.floor(count));
  return (
    <span className="tdn-pips">
      {Array.from({ length: shown }, (_, i) => (
        <i key={i} />
      ))}
      {count > shown && <em>+{Math.round((count - shown) * 100) / 100}</em>}
    </span>
  );
}

function TapeEnd({ label, time, price, right }: { label: string; time?: string; price?: number; right?: boolean }) {
  return (
    <div className={`shrink-0 ${right ? "text-right" : ""}`}>
      <div className="tdn-cap">{label}</div>
      <div className="tdn-time">{time ?? "—"}</div>
      <div className="tdn-mut tdn-price">{price ?? ""}</div>
    </div>
  );
}

function Tile({ icon, label, value, tone = "flat", children }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone?: Tone; children?: React.ReactNode }) {
  return (
    <div className="tdn-card tdn-tile">
      <div className="tdn-tile-head">
        <span className="tdn-dent">{icon}</span>
        <span className="tdn-cap">{label}</span>
      </div>
      <div className="tdn-value" data-tone={tone}>{value}</div>
      <div className="tdn-foot">{children}</div>
    </div>
  );
}

function ReviewCell({ icon, label, value, tone = "flat" }: { icon: React.ReactNode; label: string; value: React.ReactNode; tone?: Tone }) {
  return (
    <div className="tdn-card tdn-cell">
      <span className="tdn-dent">{icon}</span>
      <div className="min-w-0">
        <div className="tdn-cap">{label}</div>
        <div className="tdn-cellv" data-tone={tone}>{value}</div>
      </div>
    </div>
  );
}

function TicketRow({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <span aria-hidden />
      <dd>{v}</dd>
    </div>
  );
}
