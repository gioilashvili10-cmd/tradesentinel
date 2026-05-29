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
import type { Session, Trade } from "@/lib/trades";
import { ExternalLink, ImageIcon, Trash2, TrendingDown, TrendingUp } from "lucide-react";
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
    year: "2-digit",
  });
}

const SESSION_COLORS: Record<Session, string> = {
  London: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  "New York": "border-primary/40 bg-primary/10 text-primary",
  Asian: "border-sky-400/40 bg-sky-400/10 text-sky-300",
  Overlap: "border-violet-400/40 bg-violet-400/10 text-violet-300",
};

export function TradesTable({ trades, onDelete }: Props) {
  const [viewing, setViewing] = useState<Trade | null>(null);

  if (trades.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/60 bg-card/40 py-16 text-center">
        <div className="text-sm text-foreground/80">No trades logged yet.</div>
        <div className="mt-1 text-xs text-muted-foreground">
          Add your first trade to see analytics light up.
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="w-full overflow-x-auto rounded-lg border border-border/60 bg-card/60">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="text-foreground/80">Chart</TableHead>
              <TableHead className="text-foreground/80">Date</TableHead>
              <TableHead className="text-foreground/80">Ticker</TableHead>
              <TableHead className="text-foreground/80">Side</TableHead>
              <TableHead className="text-foreground/80">Status</TableHead>
              <TableHead className="text-foreground/80">Session</TableHead>
              <TableHead className="text-foreground/80">Entry → Exit</TableHead>
              <TableHead className="text-right text-foreground/80">Risked</TableHead>
              <TableHead className="text-right text-foreground/80">P/L</TableHead>
              <TableHead className="text-right text-foreground/80">R:R</TableHead>
              <TableHead className="text-foreground/80">Psych Tags</TableHead>
              <TableHead className="max-w-[240px] text-foreground/80">Notes</TableHead>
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
                        <img src={t.chartImage} alt="" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                      </button>
                    ) : t.chartUrl ? (
                      <a
                        href={t.chartUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-10 w-16 items-center justify-center rounded-md border border-border/60 bg-muted/40 text-primary transition-colors hover:border-primary/50 hover:shadow-[0_0_16px_oklch(0.85_0.22_145/0.25)]"
                        aria-label="Open chart link"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <div className="flex h-10 w-16 items-center justify-center rounded-md border border-dashed border-border/40 text-muted-foreground/50">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-foreground/85 font-mono text-xs">
                    {dateFmt(t.datetime)}
                  </TableCell>
                  <TableCell className="font-semibold tracking-wide text-foreground">{t.ticker}</TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${t.direction === "Long" ? "text-primary" : "text-destructive"}`}>
                      {t.direction === "Long" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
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
                            : "border-border bg-muted/40 text-foreground/70"
                      }`}
                    >
                      {t.status}
                    </span>
                  </TableCell>
                  <TableCell>
                    {t.session ? (
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${SESSION_COLORS[t.session]}`}>
                        {t.session}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[11px] text-foreground/80">
                    {t.entryTime || t.exitTime ? (
                      <span className="inline-flex items-center gap-1 rounded border border-border/60 bg-background/60 px-2 py-0.5">
                        {t.entryTime || "—"}
                        <span className="text-muted-foreground">→</span>
                        {t.exitTime || "—"}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-foreground/85">
                    ${t.risked.toFixed(2)}
                  </TableCell>
                  <TableCell className={`text-right font-mono font-semibold tabular-nums ${t.returned > 0 ? "text-primary" : t.returned < 0 ? "text-destructive" : "text-foreground/70"}`}>
                    {fmt(t.returned)}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-foreground/85">
                    {rr ? `${rr.toFixed(2)}R` : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {t.psychTags?.map((tag) => (
                        <span key={tag} className="rounded-full border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[10px] text-foreground/80">
                          {tag}
                        </span>
                      ))}
                      {!t.psychTags?.length && t.emotion && (
                        <span className="text-xs text-foreground/70">{t.emotion}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[240px] truncate text-xs text-foreground/70">
                    {t.notes || "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onDelete(t.id)}
                      className="h-8 w-8 text-foreground/60 hover:text-destructive"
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
      <ChartModal image={viewing?.chartImage} ticker={viewing?.ticker} onClose={() => setViewing(null)} />
    </>
  );
}
