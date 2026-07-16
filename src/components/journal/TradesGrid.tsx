import { useState } from "react";
import type { Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { ArrowUpRight, ArrowDownRight, ImageIcon } from "lucide-react";
import { TradeDetailsModal } from "./TradeDetailsModal";
import { EditTradeModal } from "./EditTradeModal";

interface Props {
  trades: Trade[];
  onDelete: (id: string) => void;
  onUpdate?: (t: Trade) => void;
}

function dateFmt(s: string) {
  const d = new Date(s);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export function TradesGrid({ trades, onDelete, onUpdate }: Props) {
  const [details, setDetails] = useState<Trade | null>(null);
  const [editing, setEditing] = useState<Trade | null>(null);

  if (trades.length === 0) return null;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {trades.map((t) => {
          const isWin = t.status === "Win";
          const isLoss = t.status === "Loss";
          const chartSrc = t.chartImage || t.chartUrl;
          const setup = t.confluences?.[0];
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetails(t)}
              className="group relative flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card/60 text-left backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_0_28px_-8px_rgba(0,255,102,0.35)]"
            >
              {/* Chart */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted/30">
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
              </div>

              {/* Meta */}
              <div className="flex flex-col gap-2 border-t border-border/60 p-4">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-md border border-violet-400/40 bg-violet-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
                    {t.ticker}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      t.direction === "Long"
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    }`}
                  >
                    {t.direction === "Long" ? "BUY" : "SELL"}
                  </span>
                  {isWin && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-primary shadow-[0_0_8px_rgba(0,255,102,0.8)]" />
                  )}
                  {isLoss && (
                    <span className="ml-auto h-2 w-2 rounded-full bg-destructive shadow-[0_0_8px_rgba(255,80,80,0.8)]" />
                  )}
                </div>

                <div className="text-xs text-muted-foreground">
                  {dateFmt(t.datetime)}
                </div>

                <div className="text-sm font-semibold text-foreground/90">
                  {setup || "—"}
                </div>

                <div className="flex items-center justify-between">
                  <span
                    className={`flex items-center gap-1 text-lg font-extrabold tracking-tight ${
                      t.returned > 0
                        ? "text-primary"
                        : t.returned < 0
                          ? "text-destructive"
                          : "text-foreground/70"
                    }`}
                  >
                    {t.returned >= 0 ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4" />
                    )}
                    {fmtMoney(t.returned)}
                  </span>
                  {t.session && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.session}
                    </span>
                  )}
                </div>
              </div>
            </button>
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
