import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKey } from "react";
import { Copy, ImageIcon, Maximize2, Pencil, Share2, Tag, Trash2, X } from "lucide-react";
import { computeMetrics, plainConfluences, PSYCH_TAGS, tradeStrategy, tradeTimeframe, type Trade } from "@/lib/trades";
import { calcPnl, pointValueOf } from "@/lib/tradeCalc";
import { fetchTradeImages } from "@/lib/cloudSync";
import type { CandleFail, CandleResult } from "@/lib/tradeCandles";
import { TradeChart } from "./TradeChart";
import { useCandles, useSymbolHint } from "./useCandles";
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
const STATUS: Record<Trade["status"], string> = { Win: "win", Loss: "loss", "Break-Even": "be", Partials: "part" };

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

/** The price at which the logged risk would have been lost: entry minus (risk ÷ contracts ÷ point value). */
function riskPrice(t: Trade): number | undefined {
  const entry = num(t.entryPrice);
  const qty = num(t.quantity);
  const pv = pointValueOf(t.ticker);
  if (entry === undefined || !qty || !pv || !(t.risked > 0)) return undefined;
  const dist = t.risked / (qty * pv);
  return t.direction === "Long" ? entry - dist : entry + dist;
}

const shots = (t: Trade): string[] => {
  const list = t.chartImages?.length ? t.chartImages : t.chartImage ? [t.chartImage] : t.chartUrl && /^(data:image|https?:.*\.(png|jpe?g|webp|gif))/i.test(t.chartUrl) ? [t.chartUrl] : [];
  return list;
};

const WHY: Record<CandleFail, string> = {
  no_time: "Log the entry time to see the candles of this trade.",
  no_symbol: "Candles are available for futures such as NQ, MNQ, ES, CL and GC.",
  no_data: "There are no candles available for this day.",
  mismatch: "The logged prices don't match this symbol's market at that time. Check the symbol, the price and the time (New York).",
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
  const hint = useSymbolHint(trade, failed === "mismatch");
  const [remote, setRemote] = useState<{ id: string; list: string[] } | null>(null);
  const local = shots(trade);
  const images = local.length ? local : remote?.id === trade.id ? remote.list : [];
  const [mode, setMode] = useState<"chart" | "shot">("chart");
  const [sure, setSure] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    setMode("chart");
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
    if (!sure) return;
    const t = window.setTimeout(() => setSure(false), 3000);
    return () => window.clearTimeout(t);
  }, [sure]);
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
  const playbook = [
    ...plainConfluences(trade),
    trade.session ? (trade.session === "Out of Session" ? trade.session : `${trade.session} Session`) : "",
    timeframe ?? "",
    ...tags,
  ].filter(Boolean);
  const calc = entry !== undefined && exit !== undefined && qty ? calcPnl(trade.ticker, trade.direction, entry, exit, qty) : undefined;

  const toggleTag = (tag: string) => onUpdate({ ...trade, psychTags: tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag] });
  const addCustom = () => {
    const v = custom.trim();
    if (!v) return;
    const tag = v.startsWith("#") ? v : `#${v.replace(/\s+/g, "")}`;
    if (!tags.includes(tag)) onUpdate({ ...trade, psychTags: [...tags, tag] });
    setCustom("");
  };

  const chartReady = candles?.ok === true;
  const showShot = images.length > 0 && (mode === "shot" || (candles !== null && !chartReady));

  return (
    <section className="tl-panel tl-selected" aria-label="Selected trade">
      <header className="tl-symbol">
        <b>{trade.ticker.toUpperCase()}</b>
        <span className="tl-badge" data-k={trade.direction === "Long" ? "buy" : "sell"}>
          {trade.direction === "Long" ? "BUY" : "SELL"}
        </span>
        <span className="tl-badge" data-k={STATUS[trade.status]}>
          {trade.status.toUpperCase()}
          {r !== null && ` (${fmtR(r)})`}
        </span>
        <span className="tl-when" title="Trade date, entry time in New York, time in the trade">
          {[day(trade.datetime), trade.entryTime ? `${trade.entryTime} ET` : "", duration ?? timeframe ?? ""].filter(Boolean).join(" · ")}
        </span>
        <span className="tl-grow" />
        {chartReady && images.length > 0 && (
          <span className="tl-switch" role="group" aria-label="Chart or screenshot">
            <button type="button" aria-pressed={mode === "chart"} onClick={() => setMode("chart")}>
              Chart
            </button>
            <button type="button" aria-pressed={mode === "shot"} onClick={() => setMode("shot")}>
              Screenshot
            </button>
          </span>
        )}
        <button type="button" className="tl-icon" onClick={onDetails} aria-label="Open full trade details" title="Full details">
          <Maximize2 />
        </button>
      </header>

      {/* a screenshot takes the chart's place: still say why there are no candles */}
      {showShot && failed && (
        <p className="tl-why" role="status">
          <span>{hint ? `These prices match ${hint}, not ${trade.ticker.toUpperCase()}, at that time. Is the symbol right?` : `No candles. ${WHY[failed]}`}</span>
          {hint ? (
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
            <img src={images[0]} alt={`${trade.ticker} chart screenshot`} />
          </button>
        ) : candles === null ? (
          <div className="tl-empty" role="status">
            <span className="tl-spin" aria-hidden /> Loading the candles…
          </div>
        ) : candles.ok ? (
          <TradeChart
            key={trade.id}
            bars={candles.bars}
            from={candles.from}
            to={candles.to}
            entryT={candles.entryT}
            exitT={candles.exitT}
            entry={entry}
            exit={exit}
            stop={riskPrice(trade)}
            direction={trade.direction}
            outcome={STATUS[trade.status]}
            qty={qty}
            summary={[money(trade.returned), r !== null ? fmtR(r) : "", duration ?? ""].filter(Boolean).join(" · ")}
          />
        ) : (
          <div className="tl-empty">
            <ImageIcon />
            <p>{hint ? `These prices match ${hint}, not ${trade.ticker.toUpperCase()}, at that time. Is the symbol right?` : WHY[candles.reason]}</p>
            {hint && (
              <button type="button" className="tl-btn" onClick={() => onUpdate({ ...trade, ticker: hint })} title="Only the symbol changes; the P&L stays as you logged it">
                Change to {hint}
              </button>
            )}
            <button type="button" className="tl-btn" onClick={onEdit}>
              <Pencil /> Edit trade or add a screenshot
            </button>
          </div>
        )}
      </div>

      <footer className="tl-foot">
        <div className="tl-line">
          <strong className={`tl-pnl ${tone(trade.returned)}`}>{money(trade.returned)}</strong>
          <span className="tl-mut tl-facts">
            {[
              `Risk ${money(trade.risked, false)}`,
              calc ? `${calc.points > 0 ? "+" : ""}${price(Math.round(calc.points * 100) / 100)} pts` : "",
              qty ? `${qty} contract${qty === 1 ? "" : "s"}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <div className="tl-actions">
            <button type="button" onClick={onDuplicate} aria-label="Copy" title="Duplicate this trade">
              <Copy />
            </button>
            <button type="button" onClick={onEdit} aria-label="Edit" title="Edit">
              <Pencil />
            </button>
            <span className="tl-tagwrap">
              <button type="button" onClick={() => setTagOpen((o) => !o)} aria-expanded={tagOpen} aria-label="Tag" title="Tags">
                <Tag />
              </button>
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
            <button type="button" onClick={onShare} aria-label="Share" title="Share">
              <Share2 />
            </button>
            <button type="button" data-danger data-sure={sure || undefined} onClick={() => (sure ? onDelete() : setSure(true))} aria-label={sure ? "Click again to delete" : "Delete"} title="Delete">
              {sure ? <X /> : <Trash2 />}
              {sure && " Click again to delete"}
            </button>
          </div>
        </div>
        {(playbook.length > 0 || trade.notes) && (
          <div className="tl-line tl-extra">
            {playbook.length > 0 && (
              <div className="tl-tags" aria-label="Playbook">
                {playbook.slice(0, 4).map((p, i) => (
                  <span key={`${p}-${i}`}>{p}</span>
                ))}
                {playbook.length > 4 && <span title={playbook.slice(4).join(", ")}>+{playbook.length - 4}</span>}
              </div>
            )}
            {trade.notes && (
              <button type="button" className="tl-note" onClick={onDetails} title={trade.notes}>
                {trade.notes}
              </button>
            )}
          </div>
        )}
      </footer>
    </section>
  );
}

/* ───────────── the summary ───────────── */

function Summary({ all }: { all: Trade[] }) {
  const m = useMemo(() => computeMetrics(all), [all]);
  const be = all.filter((t) => t.status === "Break-Even").length;
  const part = all.filter((t) => t.status === "Partials").length;
  const parts: Array<[number, string]> = [
    [m.wins, "rgb(var(--tl-pos))"],
    [m.losses, "rgb(var(--tl-neg))"],
    [be, "rgba(var(--tl-ink), .32)"],
    [part, "#e69a2e"],
  ];
  const total = parts.reduce((s, [n]) => s + n, 0) || 1;
  let from = 0;
  const ring = parts
    .map(([n, c]) => {
      const to = from + (n / total) * 100;
      const stop = `${c} ${from}% ${to}%`;
      from = to;
      return stop;
    })
    .join(", ");
  return (
    <section className="tl-panel tl-summary" aria-label="Performance summary">
      <h2>Session performance</h2>
      <div className="tl-sumrow">
        <div>
          <span className="tl-mut">P&amp;L</span>
          <strong className={tone(m.netPnL)}>{money(m.netPnL)}</strong>
        </div>
        <div className="tl-sep">
          <span className="tl-mut">Win Rate</span>
          <strong>{m.winRate.toFixed(1)}%</strong>
        </div>
        <span className="tl-donut" style={{ background: `conic-gradient(${ring})` }} aria-hidden />
      </div>
      <p className="tl-mut">
        {m.wins} Wins • {m.losses} Losses • {be} BE • {part} Partials
      </p>
    </section>
  );
}

/* ───────────── the feed ───────────── */

function Spark({ trade }: { trade: Trade }) {
  const [box, setBox] = useState<HTMLSpanElement | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!box || seen) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: "80px" });
    io.observe(box);
    return () => io.disconnect();
  }, [box, seen]);
  const candles: CandleResult | null = useCandles(trade, seen);
  const cls = trade.status === "Break-Even" ? "be" : trade.status === "Partials" ? "part" : trade.returned >= 0 ? "win" : "loss";
  let body = null;
  if (candles?.ok) {
    const own = candles.bars.filter((b) => b.t + 60_000 > candles.from && b.t < candles.to);
    // about eighty points are all a line this small can show
    const every = Math.max(1, Math.ceil(own.length / 80));
    const thin = own.filter((_, i) => i % every === 0);
    const pts = thin.map((b) => b.c);
    const lo = Math.min(...pts);
    const span = Math.max(...pts) - lo || 1;
    const x = (i: number) => (i / Math.max(1, pts.length - 1)) * 96 + 2;
    const y = (v: number) => 30 - ((v - lo) / span) * 27;
    const at = (t: number) => {
      let i = 0;
      while (i < thin.length - 1 && thin[i + 1].t <= t) i++;
      return i;
    };
    const a = at(candles.entryT);
    const b = candles.exitT === null ? a : at(candles.exitT);
    body = (
      <>
        <rect className="tl-spark-zone" x={x(a)} width={Math.max(2, x(b) - x(a))} y={1} height={31} />
        <polyline className="tl-spark-line" points={pts.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        <path className="tl-spark-dot" d={`M${x(b)} ${y(pts[b])}h0`} />
      </>
    );
  }
  // no candles: say so with the two logged prices instead of drawing a made-up path
  if (candles && !candles.ok) {
    const a = num(trade.entryPrice);
    const b = num(trade.exitPrice);
    const points = a !== undefined && b !== undefined ? Math.round((b - a) * (trade.direction === "Long" ? 1 : -1) * 100) / 100 : null;
    const why = a !== undefined && b !== undefined ? `${price(a)} → ${price(b)}. ${WHY[candles.reason]}` : WHY[candles.reason];
    return (
      <span ref={setBox} className="tl-spark tl-spark-none" title={why}>
        {points !== null && (
          <b>
            {points > 0 ? "+" : ""}
            {price(points)} pts
          </b>
        )}
        <small>no chart</small>
      </span>
    );
  }
  return (
    <span ref={setBox} className="tl-spark" data-k={cls} aria-hidden>
      <svg viewBox="0 0 100 33" preserveAspectRatio="none">
        {body}
      </svg>
    </span>
  );
}

function Feed({ trades, selected, onSelect, sort, onSort }: { trades: Trade[]; selected: string; onSelect: (id: string) => void; sort: FeedSort; onSort: (s: FeedSort) => void }) {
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
    <section className="tl-panel tl-feed" aria-label="All executions">
      <header>
        <h2>All executions (scrollable feed)</h2>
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
                <b>{day(t.datetime)}</b>
                <span>
                  <span className="tl-badge" data-k={t.direction === "Long" ? "buy" : "sell"}>
                    {t.ticker.toUpperCase()} {t.direction === "Long" ? "BUY" : "SELL"}
                  </span>
                  <span className="tl-badge" data-k={STATUS[t.status]}>
                    {t.status}
                  </span>
                </span>
              </span>
              <Spark trade={t} />
              <span className="tl-amount">
                <b className={tone(t.returned)}>{money(t.returned)}</b>
                <span className={tone(t.returned)}>{r !== null ? fmtR(r) : "—"}</span>
              </span>
            </button>
          );
        })}
        {more && <div ref={setEnd} className="tl-end" />}
      </div>
      <footer className="tl-mut">
        {more ? "Scroll for older entries" : "All entries"} ({trades.length} total)
      </footer>
    </section>
  );
}

export function SplitView({ trades, all, sort, onSort, onDelete, onUpdate, onDuplicate }: Props) {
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
    <div className="tl-split">
      <div className="tl-left" ref={left}>
        <Selected
          trade={trade}
          onDetails={() => setDetails(true)}
          onEdit={() => setEditing(trade)}
          onShare={() => setSharing(trade)}
          onDelete={() => onDelete(trade.id)}
          onUpdate={onUpdate}
          onDuplicate={() => onDuplicate(trade)}
        />
      </div>
      <div className="tl-right">
        <Summary all={all} />
        <Feed trades={trades} selected={trade.id} onSelect={select} sort={sort} onSort={onSort} />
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
