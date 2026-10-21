import { useState } from "react";
import type { Trade } from "@/lib/trades";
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
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {trades.map((t) => {
          const chartSrc = t.chartImage || t.chartUrl;
          const setup = t.confluences?.[0];
          const pnlTone =
            t.returned > 0
              ? "neon-pos"
              : t.returned < 0
                ? "neon-neg"
                : "";

          return (
            <div
              key={t.id}
              className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/60 backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_0_32px_-10px_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))]"
            >
              {/* Chart (clickable → details) */}
              <button
                type="button"
                onClick={() => setDetails(t)}
                className="relative block aspect-[16/9] w-full overflow-hidden bg-muted/30"
                aria-label={`Open ${t.ticker} trade details`}
              >
                {chartSrc ? (
                  <img
                    src={chartSrc}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                    <ImageIcon className="h-8 w-8" />
                  </div>
                )}
              </button>

              {/* Meta */}
              <div className="flex flex-col gap-3 border-t border-border/60 p-5">
                {/* Ticker + side */}
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 items-center rounded-full border border-violet-400/40 bg-violet-500/20 px-3 text-[11px] font-bold uppercase tracking-wider text-violet-200">
                    {t.ticker}
                  </span>
                  <span
                    className={`inline-flex h-7 items-center rounded-full px-3 text-[11px] font-bold uppercase tracking-wider ${
                      t.direction === "Long"
                        ? "bg-primary/15 text-primary"
                        : "bg-white/5 text-foreground/85"
                    }`}
                  >
                    {t.direction === "Long" ? "BUY" : "SELL"}
                  </span>
                </div>

                <div className="text-sm text-muted-foreground">
                  {dateFmt(t.datetime)}
                </div>

                {setup && (
                  <div>
                    <span className="inline-flex items-center rounded-full border border-border/60 bg-background/50 px-3 py-1 text-xs font-medium text-foreground/90">
                      {setup}
                    </span>
                  </div>
                )}

                <div
                  className={`metric-num flex items-center gap-2 font-mono text-2xl font-extrabold tabular-nums tracking-tight ${pnlTone}`}
                >

                  {t.returned >= 0 ? (
                    <ArrowUpRight className="h-5 w-5" />
                  ) : (
                    <ArrowDownRight className="h-5 w-5" />
                  )}
                  {fmtMoney(t.returned)}
                </div>

                {/* Bottom row */}
                <div className="mt-1 flex items-center justify-between border-t border-border/50 pt-3">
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
                        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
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
                        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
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
                      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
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
