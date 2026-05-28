import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Trade } from "@/lib/trades";
import { ImageIcon, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { ChartModal } from "./ChartModal";

interface Props {
  trades: Trade[];
  onDelete: (id: string) => void;
}

function fmt(n: number) {
  const sign = n > 0 ? "+" : "";
  return `${sign}$${n.toFixed(2)}`;
}

function dateFmt(s: string) {
  const d = new Date(s);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TradesTable({ trades, onDelete }: Props) {
  const [viewing, setViewing] = useState<Trade | null>(null);

  if (trades.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/60 bg-card/40 py-16 text-center">
        <div className="text-sm text-muted-foreground">No trades logged yet.</div>
        <div className="mt-1 text-xs text-muted-foreground/70">
          Add your first trade to see analytics light up.
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border/60 bg-card/60">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead>Chart</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Ticker</TableHead>
              <TableHead>Side</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Risked</TableHead>
              <TableHead className="text-right">P/L</TableHead>
              <TableHead className="text-right">R:R</TableHead>
              <TableHead>Emotion</TableHead>
              <TableHead className="max-w-[240px]">Notes</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {trades.map((t) => {
              const rr = t.risked > 0 ? Math.abs(t.returned) / t.risked : 0;
              const isWin = t.status === "Win";
              const isLoss = t.status === "Loss";
              return (
                <TableRow key={t.id} className="border-border/40">
                  <TableCell>
                    {t.chartImage ? (
                      <button
                        type="button"
                        onClick={() => setViewing(t)}
                        className="group relative block h-10 w-16 overflow-hidden rounded-md border border-border/60 bg-muted/40 transition-all hover:border-primary/50 hover:shadow-[0_0_16px_oklch(0.85_0.22_145/0.25)]"
                        aria-label={`View chart for ${t.ticker}`}
                      >
                        <img
                          src={t.chartImage}
                          alt=""
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      </button>
                    ) : (
                      <div className="flex h-10 w-16 items-center justify-center rounded-md border border-dashed border-border/40 text-muted-foreground/40">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {dateFmt(t.datetime)}
                  </TableCell>
                  <TableCell className="font-semibold tracking-wide">{t.ticker}</TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        t.direction === "Long" ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {t.direction === "Long" ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : (
                        <TrendingDown className="h-3 w-3" />
                      )}
                      {t.direction}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                        isWin
                          ? "border-primary/40 bg-primary/15 text-primary"
                          : isLoss
                            ? "border-destructive/40 bg-destructive/15 text-destructive"
                            : "border-border bg-muted/40 text-muted-foreground"
                      }`}
                    >
                      {t.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    ${t.risked.toFixed(2)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-semibold tabular-nums ${
                      t.returned > 0
                        ? "text-primary"
                        : t.returned < 0
                          ? "text-destructive"
                          : "text-muted-foreground"
                    }`}
                  >
                    {fmt(t.returned)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {rr ? `${rr.toFixed(2)}R` : "—"}
                  </TableCell>
                  <TableCell>
                    {t.emotion && (
                      <span className="text-xs text-muted-foreground">{t.emotion}</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">
                    {t.notes || "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onDelete(t.id)}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      aria-label="Delete trade"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <ChartModal
        image={viewing?.chartImage}
        ticker={viewing?.ticker}
        onClose={() => setViewing(null)}
      />
    </>
  );
}
