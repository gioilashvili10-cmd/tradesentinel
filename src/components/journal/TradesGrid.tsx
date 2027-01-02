import { TradeImage } from "@/components/journal/TradeImage";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Trade } from "@/lib/trades";
import { plainConfluences, PSYCH_TAGS, tradeStrategy, tradeTimeframe } from "@/lib/trades";
import { ArrowDownRight, ArrowUpRight, Copy, ImageIcon, Pencil, Tag, Trash2, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TradeDetailsModal } from "./TradeDetailsModal";
import { EditTradeModal } from "./EditTradeModal";

interface Props {
  trades: Trade[];
  /** how many trades the filters leave in total (more than are rendered so far) */
  total: number;
  onDelete: (id: string) => void;
  onUpdate?: (t: Trade) => void;
  onDuplicate?: (t: Trade) => void;
}

/** the page counter in the corner counts two rows of three */
const PER_PAGE = 6;

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
};
const money = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return `${r > 0 ? "+" : r < 0 ? "-" : ""}$${Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const fmtR = (r: number) => `${r > 0 ? "+" : ""}${r.toFixed(2)}R`;
const STATUS: Record<Trade["status"], string> = { Win: "win", Loss: "loss", "Break-Even": "be", Partials: "part" };

/** which page of the grid is on screen */
function PageCounter({ grid, rendered, total }: { grid: HTMLDivElement | null; rendered: number; total: number }) {
  const [page, setPage] = useState(1);
  const pages = Math.ceil(total / PER_PAGE);
  useEffect(() => {
    if (!grid || typeof IntersectionObserver === "undefined") return;
    const seen = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number((e.target as HTMLElement).dataset.i);
          if (e.isIntersecting) seen.add(i);
          else seen.delete(i);
        }
        if (seen.size) setPage(Math.floor(Math.max(...seen) / PER_PAGE) + 1);
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    grid.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [grid, rendered, total]);
  if (pages < 2 || typeof document === "undefined") return null;
  const now = Math.min(page, pages);
  // straight on <body>: the page wrapper is transformed, which would pin a fixed box to the end of the page
  return createPortal(
    <div className="tl tg-pager" aria-hidden>
      <b>
        {now} of {pages} pages
      </b>
      <span>{now < pages ? "Scroll for older trades" : "That was the oldest one"}</span>
    </div>,
    document.body,
  );
}

function TagButton({ trade, onUpdate }: { trade: Trade; onUpdate: (t: Trade) => void }) {
  const [custom, setCustom] = useState("");
  const tags = trade.psychTags ?? [];
  const toggle = (tag: string) => onUpdate({ ...trade, psychTags: tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag] });
  const add = () => {
    const v = custom.trim();
    if (!v) return;
    const tag = v.startsWith("#") ? v : `#${v.replace(/\s+/g, "")}`;
    if (!tags.includes(tag)) onUpdate({ ...trade, psychTags: [...tags, tag] });
    setCustom("");
  };
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="tg-act" aria-label="Tag trade" title="Tags">
          <Tag />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="tg-pop">
        <div role="group" aria-label="Tags">
          {[...new Set([...PSYCH_TAGS, ...tags])].map((tag) => (
            <button key={tag} type="button" aria-pressed={tags.includes(tag)} onClick={() => toggle(tag)}>
              {tag}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="New tag" maxLength={30} aria-label="New tag" />
          <button type="submit">Add</button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function Card({ trade: t, index, onOpen, onEdit, onDelete, onUpdate, onDuplicate }: {
  trade: Trade;
  index: number;
  onOpen: () => void;
  onEdit?: () => void;
  onDelete: () => void;
  onUpdate?: (t: Trade) => void;
  onDuplicate?: () => void;
}) {
  const src = t.chartImage || t.chartImages?.[0] || t.chartUrl;
  const [broken, setBroken] = useState<string | null>(null);
  // deleting asks for a second click, as in the split view
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = window.setTimeout(() => setSure(false), 3000);
    return () => window.clearTimeout(timer);
  }, [sure]);

  const r = t.risked > 0 ? t.returned / t.risked : null;
  const tone = t.returned > 0 ? "tg-pos" : t.returned < 0 ? "tg-neg" : "";
  const timeframe = tradeTimeframe(t);
  const facts = [
    t.quantity ? `${t.quantity} contract${t.quantity === 1 ? "" : "s"}` : "",
    tradeStrategy(t) ?? "",
    r !== null ? `${fmtR(r)} Return` : "",
  ].filter(Boolean);
  const tags = [...new Set([...plainConfluences(t), ...(t.psychTags ?? []), t.session && t.session !== "Out of Session" ? t.session : ""].filter(Boolean))].map(
    (x) => `#${String(x).replace(/^#/, "").replace(/\s+/g, "")}`,
  );

  return (
    <article className="tg-card" data-i={index}>
      <header className="tg-head">
        <time dateTime={t.datetime}>{day(t.datetime)}</time>
        <div className="tg-badges">
          <span data-k="symbol">{t.ticker.toUpperCase()}</span>
          <span data-k={t.direction === "Long" ? "buy" : "sell"}>{t.direction === "Long" ? "BUY" : "SELL"}</span>
          <span data-k={STATUS[t.status]}>
            {t.status}
            {r !== null && ` ${fmtR(r)}`}
          </span>
          {timeframe && <em>{timeframe}</em>}
        </div>
      </header>

      <button type="button" className="tg-chart" onClick={onOpen} aria-label={`Open ${t.ticker} trade details`}>
        {src && broken !== src ? <TradeImage src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(src)} /> : <ImageIcon />}
      </button>

      <footer className="tg-foot">
        <button type="button" className="tg-result" onClick={onOpen} title="Open trade details">
          <strong className={tone}>
            {t.returned > 0 && <ArrowUpRight />}
            {t.returned < 0 && <ArrowDownRight />}
            {money(t.returned)}
          </strong>
          {facts.length > 0 && (
            <span>
              {facts.map((f, i) => (
                <span key={f}>
                  {i > 0 && <i aria-hidden>•</i>}
                  {f}
                </span>
              ))}
            </span>
          )}
        </button>
        <div className="tg-row">
          <div className="tg-tags">
            {tags.slice(0, 2).map((x) => (
              <span key={x} title={x}>
                {x}
              </span>
            ))}
            {tags.length > 2 && (
              <span data-more title={tags.slice(2).join(" ")}>
                +{tags.length - 2}
              </span>
            )}
          </div>
          <div className="tg-acts">
            {onDuplicate && (
              <button type="button" className="tg-act" onClick={onDuplicate} aria-label="Duplicate trade" title="Duplicate">
                <Copy />
              </button>
            )}
            {onEdit && (
              <button type="button" className="tg-act" onClick={onEdit} aria-label="Edit trade" title="Edit">
                <Pencil />
              </button>
            )}
            {onUpdate && <TagButton trade={t} onUpdate={onUpdate} />}
            <button
              type="button"
              className="tg-act"
              data-danger
              data-sure={sure || undefined}
              onClick={() => (sure ? onDelete() : setSure(true))}
              aria-label={sure ? "Click again to delete" : "Delete trade"}
              title={sure ? "Click again to delete" : "Delete"}
            >
              {sure ? <X /> : <Trash2 />}
              {sure && "Delete?"}
            </button>
          </div>
        </div>
      </footer>
    </article>
  );
}

export function TradesGrid({ trades, total, onDelete, onUpdate, onDuplicate }: Props) {
  const [details, setDetails] = useState<Trade | null>(null);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);

  if (trades.length === 0) return null;

  return (
    <div className="tl tg">
      <div ref={setGrid} className="stagger tg-grid">
        {trades.map((t, i) => (
          <Card
            key={t.id}
            trade={t}
            index={i}
            onOpen={() => setDetails(t)}
            onEdit={onUpdate ? () => setEditing(t) : undefined}
            onDelete={() => onDelete(t.id)}
            onUpdate={onUpdate}
            onDuplicate={onDuplicate ? () => onDuplicate(t) : undefined}
          />
        ))}
      </div>
      <PageCounter grid={grid} rendered={trades.length} total={total} />

      <TradeDetailsModal trade={details} onClose={() => setDetails(null)} onEdit={onUpdate ? (t) => setEditing(t) : undefined} onDelete={onDelete} />
      {onUpdate && <EditTradeModal trade={editing} onClose={() => setEditing(null)} onUpdate={onUpdate} />}
    </div>
  );
}
