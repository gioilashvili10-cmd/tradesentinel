import { useState } from "react";
import type { Trade } from "@/lib/trades";
import { countsInRR, tradeStrategy, tradeTimeframe } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { ArrowUpRight, ArrowDownRight, Copy, ImageIcon, Pencil, Trash2 } from "lucide-react";
import { TradeDetailsModal } from "./TradeDetailsModal";
import { EditTradeModal } from "./EditTradeModal";

interface Props {
  trades: Trade[];
  onDelete: (id: string) => void;
  onUpdate?: (t: Trade) => void;
  onDuplicate?: (t: Trade) => void;
}

function dateFmt(s: string) {
  const d = new Date(s);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export function TradesGrid({ trades, onDelete, onUpdate, onDuplicate }: Props) {
  const [details, setDetails] = useState<Trade | null>(null);
  const [editing, setEditing] = useState<Trade | null>(null);

  if (trades.length === 0) return null;

  return (
    <>
      <div className="stagger grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {trades.map((t) => {
          const chartSrc = t.chartImage || t.chartUrl;
          const setup = [tradeStrategy(t), tradeTimeframe(t)].filter(Boolean).join(" · ");
          const isWin = t.returned > 0;
          const isLoss = t.returned < 0;
          const pnlTone = isWin ? "neon-pos" : isLoss ? "neon-neg" : "";
          const toneText = isWin ? "text-primary" : isLoss ? "text-destructive" : "text-foreground/70";
          const toneChip = isWin
            ? "bg-primary/15 text-primary"
            : isLoss
              ? "bg-destructive/15 text-destructive"
              : "bg-foreground/[0.08] text-foreground/70";
          const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;

          return (
            <article key={t.id} className="trade-card group relative flex flex-col overflow-hidden">
              {/* Chart (clickable → details) */}
              <button
                type="button"
                onClick={() => setDetails(t)}
                className="relative block aspect-[16/10] w-full overflow-hidden bg-black/40"
                aria-label={`Open ${t.ticker} trade details`}
              >
                {chartSrc ? (
                  <img
                    src={chartSrc}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(60%_60%_at_50%_40%,rgba(var(--tint-rgb),0.06),transparent)] text-muted-foreground/40">
                    <ImageIcon className="h-8 w-8" />
                  </div>
                )}
                {/* soft fade into the card body */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-card via-card/40 to-transparent"
                />
                {/* glass chips over the image */}
                <span className="absolute left-3.5 top-3.5 flex items-center gap-1.5">
                  <span className="inline-flex h-7 items-center rounded-full border border-violet-300/25 bg-violet-500/25 px-3 text-[0.6875rem] font-bold uppercase tracking-wider text-violet-100 backdrop-blur-md">
                    {t.ticker}
                  </span>
                  <span
                    className={`inline-flex h-7 items-center rounded-full border border-foreground/10 px-3 text-[0.6875rem] font-bold uppercase tracking-wider backdrop-blur-md ${
                      t.direction === "Long" ? "bg-black/45 text-primary" : "bg-black/45 text-foreground/85"
                    }`}
                  >
                    {t.direction === "Long" ? "BUY" : "SELL"}
                  </span>
                </span>
                <span
                  className={`absolute right-3.5 top-3.5 inline-flex h-7 items-center rounded-full border border-foreground/10 bg-black/45 px-3 text-[0.6875rem] font-semibold backdrop-blur-md ${toneText}`}
                >
                  {t.status}
                </span>
              </button>

              {/* Meta */}
              <div className="flex flex-1 flex-col gap-3 px-5 pb-4 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[0.8125rem] font-medium text-muted-foreground">{dateFmt(t.datetime)}</span>
                  {setup && (
                    <span className="max-w-[55%] truncate rounded-full bg-foreground/[0.06] px-2.5 py-1 text-[0.6875rem] font-medium text-foreground/85">
                      {setup}
                    </span>
                  )}
                </div>

                <div className="flex items-end justify-between gap-3">
                  <div
                    className={`metric-num flex items-center gap-2.5 font-mono text-[1.9rem] font-bold leading-none tabular-nums tracking-tight ${pnlTone}`}
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${toneChip}`}>
                      {t.returned >= 0 ? (
                        <ArrowUpRight className="h-[1.125rem] w-[1.125rem]" />
                      ) : (
                        <ArrowDownRight className="h-[1.125rem] w-[1.125rem]" />
                      )}
                    </span>
                    {fmtMoney(t.returned)}
                  </div>
                  {rr !== 0 && (
                    <span className={`mb-0.5 shrink-0 rounded-full px-2.5 py-1 font-mono text-[0.6875rem] font-semibold tabular-nums ${toneChip}`}>
                      {rr > 0 ? "+" : ""}
                      {rr.toFixed(2)}R
                    </span>
                  )}
                </div>

                {/* Bottom row */}
                <div className="mt-auto flex items-center justify-between border-t border-foreground/[0.07] pt-3">
                  <span className="text-xs text-muted-foreground">1 contract</span>
                  <div className="flex items-center gap-1">
                    {onDuplicate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicate(t);
                        }}
                        aria-label="Duplicate trade"
                        title="Duplicate trade"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.08] hover:text-foreground active:scale-90"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    )}
                    {onUpdate && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing(t);
                        }}
                        aria-label="Edit trade"
                        title="Edit trade"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all duration-200 hover:bg-foreground/[0.08] hover:text-foreground active:scale-90"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(t.id);
                      }}
                      aria-label="Delete trade"
                      title="Delete trade"
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-all duration-200 hover:bg-destructive/15 hover:text-destructive active:scale-90"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <TradeDetailsModal
        trade={details}
        onClose={() => setDetails(null)}
        onEdit={onUpdate ? (t) => setEditing(t) : undefined}
        onDelete={onDelete}
      />
      {onUpdate && (
        <EditTradeModal
          trade={editing}
          onClose={() => setEditing(null)}
          onUpdate={onUpdate}
        />
      )}
    </>
  );
}
