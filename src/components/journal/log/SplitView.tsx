import { TradeImage } from "@/components/journal/TradeImage";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKey } from "react";
import { ArrowRight, Copy, ImageIcon, Info, MoreHorizontal, Pencil, Share2, Tag, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { detectSession, computeMetrics, plainConfluences, PSYCH_TAGS, tradePartials, tradeStrategy, tradeTimeframe, type Trade } from "@/lib/trades";
import { calcExits, pointValueOf } from "@/lib/tradeCalc";
import { INSTRUMENTS } from "@/lib/backtest/core";
import { reviewForTrade } from "@/lib/discipline";
import { fetchTradeImages } from "@/lib/cloudSync";
import { chartSymbol, type CandleFail } from "@/lib/tradeCandles";
import { LogChart } from "./LogChart";
import { useCandles, useSymbolHint, useTimeHint } from "./useCandles";
import { NY, convertTimes, myCity, setJournalZone, useJournalZone, zoneTag } from "@/lib/journalTime";
import { TradeDetailsModal } from "@/components/journal/TradeDetailsModal";
import { EditTradeModal } from "@/components/journal/EditTradeModal";

const ShareDialog = lazy(() => import("@/components/journal/TradeShareDialog").then((m) => ({ default: m.TradeShareDialog })));

export type FeedSort = "date" | "pnl" | "rr";

interface Props {
  /** what the filters and the search leave, already sorted */
  trades: Trade[];
  /** every trade in the current account: the summary card counts these */
  all: Trade[];
  sort: FeedSort;
  onSort: (s: FeedSort) => void;
  onDelete: (id: string) => void;
  onUpdate: (t: Trade) => void;
  onDuplicate: (t: Trade) => void;
  /** the whole log as a table */
  onViewAll: () => void;
}

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};
const tone = (v: number) => (v > 0 ? "tl-pos" : v < 0 ? "tl-neg" : "");
const rOf = (t: Trade) => (t.risked > 0 ? t.returned / t.risked : null);
const fmtR = (r: number, digits = 2) => `${r > 0 ? "+" : ""}${r.toFixed(digits)}R`;
const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : undefined;
};
/** Money with thousands separators: +$3,111.00 */
const money = (n: number, signed = true) => {
  const r = Math.round(n * 100) / 100;
  const sign = r < 0 ? "-" : r > 0 && signed ? "+" : "";
  return `${sign}$${Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const price = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** A price in the levels list: always with cents, forex with its own decimals. */
const level = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: v < 10 ? 5 : 2 });
const signed = (v: number) => `${v > 0 ? "+" : ""}${level(Math.round(v * 100) / 100)} pts`;

function held(entry?: string, exit?: string): string | null {
  const mins = (v?: string) => {
    const m = /(\d{1,2}):(\d{2})/.exec(v ?? "");
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = mins(entry);
  const b = mins(exit);
  if (a === null || b === null) return null;
  const d = (b - a + 1440) % 1440;
  return d < 60 ? `${d}m` : `${Math.floor(d / 60)}h${d % 60 ? ` ${d % 60}m` : ""}`;
}

const shots = (t: Trade): string[] => {
  const list = t.chartImages?.length ? t.chartImages : t.chartImage ? [t.chartImage] : t.chartUrl && /^(data:image|https?:.*\.(png|jpe?g|webp|gif))/i.test(t.chartUrl) ? [t.chartUrl] : [];
  return list;
};

const offPrice = (clock: string) => `The logged prices don't match these candles. Check the symbol, the price and the time (${clock}).`;
const offTime = (clock: string) => `There are no candles at the logged time: the market was closed. Check the date and time (${clock}).`;
const WHY: Record<CandleFail, string> = {
  no_time: "Log the entry time to see the candles of this trade.",
  no_symbol: "This symbol isn't recognised. Use a ticker such as MNQ, EURUSD, BTCUSD or AAPL.",
  no_data: "There are no candles available for this day.",
};

/* ───────────── the selected trade ───────────── */

function Selected({ trade, onDetails, onEdit, onShare, onDelete, onUpdate, onDuplicate }: {
  trade: Trade;
  onDetails: () => void;
  onEdit: () => void;
  onShare: () => void;
  onDelete: () => void;
  onUpdate: (t: Trade) => void;
  onDuplicate: () => void;
}) {
  const candles = useCandles(trade);
  const failed = candles && !candles.ok ? candles.reason : null;
  const off = candles?.ok ? candles.off : undefined;
  const hint = useSymbolHint(trade, off === "price");
  const retimed = useTimeHint(trade, off !== undefined);
  const zone = useJournalZone();
  const shown = convertTimes(trade, NY, zone);
  const clock = zone === "local" ? `${myCity()} time` : zone === "UTC" ? "UTC" : "New York";
  const [remote, setRemote] = useState<{ id: string; list: string[] } | null>(null);
  const local = shots(trade);
  const images = local.length ? local : remote?.id === trade.id ? remote.list : [];
  const [sure, setSure] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    setSure(false);
    setTagOpen(false);
  }, [trade.id]);
  // screenshots kept in the cloud are fetched when the trade is opened
  useEffect(() => {
    if (!trade.hasImages || local.length) return;
    let alive = true;
    void fetchTradeImages(trade.id)
      .then((r) => {
        const list = r.chartImages?.length ? r.chartImages : r.chartImage ? [r.chartImage] : [];
        if (alive) setRemote({ id: trade.id, list });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade.id, trade.hasImages, local.length]);
  useEffect(() => {
    if (!tagOpen) return;
    const out = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".tl-tagwrap")) setTagOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setTagOpen(false);
    document.addEventListener("pointerdown", out, true);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out, true);
      window.removeEventListener("keydown", esc);
    };
  }, [tagOpen]);

  const r = rOf(trade);
  const duration = held(trade.entryTime, trade.exitTime);
  const timeframe = tradeTimeframe(trade);
  const entry = num(trade.entryPrice);
  const exit = num(trade.exitPrice);
  const qty = num(trade.quantity);
  const tags = trade.psychTags ?? [];
  const partials = tradePartials(trade);
  const calc = entry !== undefined ? calcExits(trade.ticker, trade.direction, entry, exit ?? NaN, qty ?? NaN, partials) : undefined;
  // the ticker is written beside it: no need for the "(MNQ)" the instrument list ends its names with
  const name = INSTRUMENTS.find((i) => i.symbol === chartSymbol(trade.ticker))?.name.replace(/\s*\([^)]*\)$/, "");
  const long = trade.direction === "Long";
  const pv = pointValueOf(trade.ticker);
  // the log has no stop field: where the logged risk would have been lost, when size and point value are known
  const riskPts = entry !== undefined && qty && pv && trade.risked > 0 ? trade.risked / (qty * pv) : undefined;
  const stop = riskPts !== undefined ? entry! + (long ? -riskPts : riskPts) : undefined;
  const strategy = tradeStrategy(trade);
  const chips = [...plainConfluences(trade).slice(1), ...tags];
  const review = reviewForTrade(trade.id);
  const rules = review ? review.followedRuleIds.length + review.brokenRuleIds.length : 0;

  const toggleTag = (tag: string) => onUpdate({ ...trade, psychTags: tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag] });
  const addCustom = () => {
    const v = custom.trim();
    if (!v) return;
    const tag = v.startsWith("#") ? v : `#${v.replace(/\s+/g, "")}`;
    if (!tags.includes(tag)) onUpdate({ ...trade, psychTags: [...tags, tag] });
    setCustom("");
  };

  // a screenshot takes the chart's place only when there are no candles to draw
  const showShot = images.length > 0 && candles !== null && !candles.ok;

  return (
    <>
    <aside className="tl-panel tl-info" aria-label="Trade details">
      <header className="tl-id">
        <div>
          <h2>
            <b>{trade.ticker.toUpperCase()}</b>
            {name && <span> • {name}</span>}
          </h2>
          <p className="tl-mut" title={`Trade date and entry time (${clock})`}>
            {[day(shown.datetime), shown.entryTime ? `${shown.entryTime} ${zoneTag(zone)}` : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="tl-badge" data-k={long ? "buy" : "sell"}>
          {long ? "BUY" : "SELL"}
        </span>
        <div className="tl-actions">
          <span className="tl-tagwrap">
            <DropdownMenu onOpenChange={(open) => !open && setSure(false)}>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="More" title="More">
                  <MoreHorizontal />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[11rem]">
                <DropdownMenuItem onSelect={onShare}>
                  <Share2 /> Share
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onDetails}>
                  <Info /> Details
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil /> Edit
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setTagOpen(true)}>
                  <Tag /> Tags
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onDuplicate}>
                  <Copy /> Duplicate
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={(e) => {
                    // the first click only asks: the menu stays open for the second
                    if (sure) return onDelete();
                    e.preventDefault();
                    setSure(true);
                  }}
                >
                  <Trash2 /> {sure ? "Click again to delete" : "Delete"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {tagOpen && (
              <div className="tl-pop" role="group" aria-label="Tags">
                {[...new Set([...PSYCH_TAGS, ...tags])].map((tag) => (
                  <button key={tag} type="button" className="tl-pick" aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                    {tag}
                  </button>
                ))}
                <div className="tl-custom">
                  <input
                    value={custom}
                    onChange={(e) => setCustom(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addCustom()}
                    placeholder="New tag"
                    maxLength={30}
                    aria-label="New tag"
                  />
                  <button type="button" className="tl-btn" onClick={addCustom}>
                    Add
                  </button>
                </div>
              </div>
            )}
          </span>
        </div>
      </header>

      <div className="tl-hero">
        <strong className={tone(trade.returned)}>{money(trade.returned)}</strong>
        <p>
          {r !== null && <span className={tone(r)}>{fmtR(r)}</span>}
          <span className="tl-mut">{trade.status}</span>
        </p>
      </div>

      <dl className="tl-levels">
        {entry !== undefined && (
          <div>
            <dt>Entry</dt>
            <dd>{level(entry)}</dd>
          </div>
        )}
        {partials.map((x, i) => (
          <div key={i}>
            <dt>Partial {partials.length > 1 ? i + 1 : ""}</dt>
            <dd>
              {level(x.price)}
              {x.qty ? <small className="tl-mut">{x.qty} contract{x.qty === 1 ? "" : "s"}</small> : null}
            </dd>
          </div>
        ))}
        {exit !== undefined && (
          <div>
            <dt>Exit</dt>
            <dd>
              {level(exit)}
              {calc ? <small className={tone(calc.points)}>{signed(calc.points)}</small> : null}
            </dd>
          </div>
        )}
        {stop !== undefined && (
          <div title="Worked out from the risk you logged, the size and the point value">
            <dt>Stop (from risk)</dt>
            <dd>
              {level(stop)}
              <small className="tl-neg">{signed(-riskPts!)}</small>
            </dd>
          </div>
        )}
        {trade.risked > 0 && (
          <div>
            <dt>Risk</dt>
            <dd>
              {money(trade.risked, false)}
              {r !== null && <small className="tl-mut">{fmtR(r)} realized</small>}
            </dd>
          </div>
        )}
        {qty !== undefined && (
          <div>
            <dt>Contracts</dt>
            <dd>{price(qty)}</dd>
          </div>
        )}
      </dl>

      <dl className="tl-trio">
        <div>
          <dt>Duration</dt>
          <dd>{duration ?? timeframe ?? "—"}</dd>
        </div>
        <div>
          <dt>Setup</dt>
          <dd title={strategy}>{strategy ?? "—"}</dd>
        </div>
        <div>
          <dt>Session</dt>
          <dd>{trade.session ?? "—"}</dd>
        </div>
      </dl>

      {(rules > 0 || typeof trade.narrativeCorrect === "boolean" || trade.emotion) && (
        <dl className="tl-review">
          {rules > 0 && (
            <div className="tl-rules">
              <dt>Discipline</dt>
              <dd>{review!.followedRuleIds.length}/{rules} rules</dd>
              <i aria-hidden>
                <b style={{ width: `${(review!.followedRuleIds.length / rules) * 100}%` }} />
              </i>
            </div>
          )}
          {typeof trade.narrativeCorrect === "boolean" && (
            <div>
              <dt>Narrative</dt>
              <dd className={trade.narrativeCorrect ? "tl-pos" : "tl-neg"}>{trade.narrativeCorrect ? "Correct" : "Wrong"}</dd>
            </div>
          )}
          {trade.emotion && (
            <div>
              <dt>Emotion</dt>
              <dd>{trade.emotion}</dd>
            </div>
          )}
        </dl>
      )}

      {chips.length > 0 && (
        <div className="tl-chiplist">
          {chips.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      )}

      {trade.notes && (
        <button type="button" className="tl-note" onClick={onDetails} title={trade.notes}>
          {trade.notes}
        </button>
      )}

      {images.length > 0 && !showShot && (
        <button type="button" className="tl-thumb" onClick={onDetails} aria-label="Open the screenshot in full details">
          <TradeImage src={images[0]} alt={`${trade.ticker} chart screenshot`} />
        </button>
      )}
    </aside>

    <section className="tl-panel tl-selected" aria-label="Trade chart">
      {/* a screenshot takes the chart's place: still say why there are no candles */}
      {showShot && failed && (
        <p className="tl-why" role="status">
          <span>{`No candles. ${WHY[failed]}`}</span>
          <button type="button" className="tl-btn" onClick={onEdit}>
            Edit trade
          </button>
        </p>
      )}

      {/* the chart is drawn all the same; say what doesn't agree with it */}
      {off && (
        <p className="tl-why" role="status">
          <span>
            {hint
              ? `These prices match ${hint}, not ${trade.ticker.toUpperCase()}, at that time. Is the symbol right?`
              : retimed
                ? `At ${trade.entryTime} ${myCity()} time these prices do fit the candles. Was that your own time, not New York's?`
                : off === "time" ? offTime(clock) : offPrice(clock)}
          </span>
          {!hint && retimed ? (
            <button
              type="button"
              className="tl-btn"
              onClick={() => {
                setJournalZone("local");
                onUpdate({ ...retimed, session: detectSession(retimed.entryTime, retimed.datetime) });
              }}
              title="The trade's times are saved as the moment you meant"
            >
              Yes, my time
            </button>
          ) : hint ? (
            <button type="button" className="tl-btn" onClick={() => onUpdate({ ...trade, ticker: hint })} title="Only the symbol changes; the P&L stays as you logged it">
              Change to {hint}
            </button>
          ) : (
            <button type="button" className="tl-btn" onClick={onEdit}>
              Edit trade
            </button>
          )}
        </p>
      )}

      <div className="tl-stage">
        {showShot ? (
          <button type="button" className="tl-shot" onClick={onDetails} aria-label="Open the screenshot in full details">
            <TradeImage src={images[0]} alt={`${trade.ticker} chart screenshot`} />
          </button>
        ) : candles === null ? (
          <div className="tl-empty" role="status">
            <span className="tl-spin" aria-hidden /> Loading the candles…
          </div>
        ) : candles.ok ? (
          <LogChart
            key={trade.id}
            trade={trade}
            bars={candles.bars}
            from={candles.from}
            to={candles.to}
            entryT={candles.entryT}
            exitT={candles.exitT}
            entry={entry}
            exit={exit}
            qty={qty}
            off={candles.off}
            onShare={onShare}
          />
        ) : (
          <div className="tl-empty">
            <ImageIcon />
            <p>{WHY[candles.reason]}</p>
            <button type="button" className="tl-btn" onClick={onEdit}>
              <Pencil /> Edit trade or add a screenshot
            </button>
          </div>
        )}
      </div>

    </section>
    </>
  );
}

/* ───────────── the feed ───────────── */

function Feed({ trades, all, selected, onSelect, sort, onSort, onViewAll }: { trades: Trade[]; all: Trade[]; selected: string; onSelect: (id: string) => void; sort: FeedSort; onSort: (s: FeedSort) => void; onViewAll: () => void }) {
  // the current account's totals, in one line
  const m = useMemo(() => computeMetrics(all), [all]);
  const [count, setCount] = useState(24);
  const list = useRef<HTMLDivElement>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  const shown = trades.slice(0, count);
  const more = trades.length > shown.length;
  useEffect(() => {
    setCount(24);
    list.current?.scrollTo({ top: 0 });
  }, [sort, trades.length]);
  useEffect(() => {
    if (!end || !more) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setCount((c) => c + 24), { root: list.current, rootMargin: "240px" });
    io.observe(end);
    return () => io.disconnect();
  }, [end, more, count]);

  const onKey = (e: ReactKey) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = trades.findIndex((t) => t.id === selected);
    const next = trades[Math.min(trades.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (!next) return;
    onSelect(next.id);
    const el = list.current?.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(next.id)}"]`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };

  return (
    <section className="tl-panel tl-feed" aria-label="Trades">
      <header>
        <div>
          <h3>Recent trades ({trades.length})</h3>
          <p className="tl-total">
            <strong className={tone(m.netPnL)}>{money(m.netPnL)}</strong>
            <span className="tl-mut">{m.winRate.toFixed(0)}% win</span>
          </p>
        </div>
        <select value={sort} onChange={(e) => onSort(e.target.value as FeedSort)} aria-label="Sort by">
          <option value="date">Date</option>
          <option value="pnl">P&amp;L</option>
          <option value="rr">R</option>
        </select>
      </header>
      <div className="tl-list" ref={list} onKeyDown={onKey}>
        {shown.map((t) => {
          const r = rOf(t);
          return (
            <button key={t.id} data-id={t.id} type="button" className="tl-row" aria-pressed={t.id === selected} onClick={() => onSelect(t.id)}>
              <span className="tl-who">
                <b>
                  {t.ticker.toUpperCase()} • <span className={t.direction === "Long" ? "tl-pos" : "tl-neg"}>{t.direction === "Long" ? "Buy" : "Sell"}</span>
                </b>
                <span className="tl-mut">{day(t.datetime)}</span>
              </span>
              <span className="tl-amount">
                <b className={tone(t.returned)}>{money(t.returned)}</b>
                <span className="tl-mut">{r !== null ? fmtR(r) : "—"}</span>
              </span>
            </button>
          );
        })}
        {more && <div ref={setEnd} className="tl-end" />}
      </div>
      <button type="button" className="tl-all" onClick={onViewAll}>
        View all {trades.length} {trades.length === 1 ? "trade" : "trades"} <ArrowRight />
      </button>
    </section>
  );
}

export function SplitView({ trades, all, sort, onSort, onDelete, onUpdate, onDuplicate, onViewAll }: Props) {
  const [picked, setPicked] = useState<string>("");
  const [details, setDetails] = useState(false);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [sharing, setSharing] = useState<Trade | null>(null);
  const left = useRef<HTMLDivElement>(null);
  const trade = trades.find((t) => t.id === picked) ?? trades[0];
  if (!trade) return null;
  const select = (id: string) => {
    setPicked(id);
    // stacked layout: the chosen trade is above the list, bring it into view
    if (window.matchMedia("(max-width: 1023px)").matches) left.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="tl-split" ref={left}>
        <Selected
          trade={trade}
          onDetails={() => setDetails(true)}
          onEdit={() => setEditing(trade)}
          onShare={() => setSharing(trade)}
          onDelete={() => onDelete(trade.id)}
          onUpdate={onUpdate}
          onDuplicate={() => onDuplicate(trade)}
        />
      <div className="tl-right">
        <Feed trades={trades} all={all} selected={trade.id} onSelect={select} sort={sort} onSort={onSort} onViewAll={onViewAll} />
      </div>

      <TradeDetailsModal trade={details ? trade : null} onClose={() => setDetails(false)} onEdit={(t) => setEditing(t)} onDelete={onDelete} />
      <EditTradeModal trade={editing} onClose={() => setEditing(null)} onUpdate={onUpdate} />
      {sharing && (
        <Suspense fallback={null}>
          <ShareDialog trade={sharing} open onClose={() => setSharing(null)} />
        </Suspense>
      )}
    </div>
  );
}
