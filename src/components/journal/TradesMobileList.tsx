import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { fmtMoney } from "@/lib/format";
import { countsInRR, type Trade } from "@/lib/trades";
import { Copy, ImageIcon, Pencil, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { TradeDetailsModal } from "./TradeDetailsModal";
import { EditTradeModal } from "./EditTradeModal";
import { TradeImage } from "./TradeImage";

interface Props {
  trades: Trade[];
  onDelete: (id: string) => void;
  onUpdate?: (t: Trade) => void;
  onDuplicate?: (t: Trade) => void;
  onBulkDelete?: (ids: string[]) => void;
}

function dayFmt(s: string) {
  const d = new Date(s);
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit" });
}

/** Compact card list used on small viewports instead of the wide table. */
export function TradesMobileList({ trades, onDelete, onUpdate, onDuplicate, onBulkDelete }: Props) {
  const [details, setDetails] = useState<Trade | null>(null);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggleOne = useCallback((id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }, []);

  if (trades.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-card/40 py-12 text-center text-sm text-muted-foreground">
        No trades logged yet.
      </div>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-2.5">
        {trades.map((t) => {
          const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
          const chartSrc = t.chartImage || t.chartUrl;
          const isSelected = selectedSet.has(t.id);
          const tone =
            t.returned > 0 ? "neon-pos text-primary" : t.returned < 0 ? "neon-neg text-destructive" : "text-foreground/70";
          return (
            <li
              key={t.id}
              className={`rounded-xl border bg-card/60 p-3 backdrop-blur transition-colors ${
                isSelected ? "border-primary/50 bg-primary/[0.07]" : "border-border/60"
              }`}
            >
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                <Checkbox
                  checked={isSelected}
                  onCheckedChange={() => toggleOne(t.id)}
                  aria-label={`Select ${t.ticker} trade`}
                  className="shrink-0"
                />
                <button
                  type="button"
                  onClick={() => setDetails(t)}
                  className="flex min-w-0 items-center gap-3 text-left"
                >
                  <span className="grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded-md border border-border/60 bg-muted/30">
                    {chartSrc ? (
                      <TradeImage src={chartSrc} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5 text-muted-foreground/50" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-bold tracking-wide text-foreground">{t.ticker}</span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 text-[0.625rem] font-semibold uppercase ${
                          t.direction === "Long" ? "text-primary" : "text-destructive"
                        }`}
                      >
                        {t.direction === "Long" ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : (
                          <TrendingDown className="h-3 w-3" />
                        )}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.625rem] text-muted-foreground">
                      <span className="metric-num tabular-nums">{dayFmt(t.datetime)}</span>
                      <span>· risk {fmtMoney(t.risked, { signed: false })}</span>
                      {rr ? (
                        <span className="metric-num tabular-nums">
                          · {rr > 0 ? "+" : ""}
                          {rr.toFixed(2)}R
                        </span>
                      ) : null}
                      {t.session ? <span>· {t.session}</span> : null}
                    </span>
                  </span>
                </button>
                <span className={`metric-num shrink-0 text-right text-base tabular-nums ${tone}`}>
                  {fmtMoney(t.returned)}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-end gap-1 border-t border-border/50 pt-2">
                {onDuplicate && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-[0.6875rem] text-muted-foreground hover:text-primary"
                    onClick={() => onDuplicate(t)}
                  >
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </Button>
                )}
                {onUpdate && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-[0.6875rem] text-muted-foreground hover:text-primary"
                    onClick={() => setEditing(t)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  aria-label="Delete trade"
                  onClick={() => onDelete(t.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {selected.length > 0 && (
        <div
          className="fixed inset-x-3 z-50 flex items-center gap-2 rounded-2xl border border-primary/30 bg-card/95 px-3 py-2.5 shadow-[0_0.625rem_2.5rem_-0.75rem_rgba(0,0,0,0.7)] backdrop-blur-xl"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 5.5rem)" }}
        >
          <span className="metric-num text-sm tabular-nums text-foreground">{selected.length}</span>
          <span className="text-xs text-muted-foreground">selected</span>
          <div className="ml-auto flex items-center gap-1.5">
            {onDuplicate && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 border-primary/30 px-2 text-[0.6875rem] text-primary"
                onClick={() => {
                  trades.filter((t) => selectedSet.has(t.id)).forEach((t) => onDuplicate(t));
                  setSelected([]);
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              size="sm"
              variant="destructive"
              className="h-8 px-2 text-[0.6875rem]"
              onClick={() => {
                if (!confirmBulk) {
                  setConfirmBulk(true);
                  return;
                }
                if (onBulkDelete) onBulkDelete(selected);
                else selected.forEach((id) => onDelete(id));
                setSelected([]);
                setConfirmBulk(false);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> {confirmBulk ? "Confirm" : "Delete"}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label="Clear selection"
              onClick={() => {
                setSelected([]);
                setConfirmBulk(false);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <TradeDetailsModal
        trade={details}
        onClose={() => setDetails(null)}
        onEdit={onUpdate ? (t) => setEditing(t) : undefined}
        onDelete={onDelete}
      />
      {onUpdate && (
        <EditTradeModal trade={editing} onClose={() => setEditing(null)} onUpdate={onUpdate} />
      )}
    </>
  );
}
