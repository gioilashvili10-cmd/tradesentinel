import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import type { Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord, shareTradeToTwitter } from "@/lib/share-trade";
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Hash,
  Layers,
  Share2,
  Target,
  Timer,
  Twitter,
} from "lucide-react";

interface Props {
  trade: Trade | null;
  onClose: () => void;
}

function fmtDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TradeDetailsModal({ trade, onClose }: Props) {
  if (!trade) return null;
  const t = trade;
  const rr = t.risked > 0 && t.status !== "Break-Even" ? t.returned / t.risked : 0;
  const isWin = t.status === "Win";
  const isLoss = t.status === "Loss";
  const chartSrc = t.chartImage || t.chartUrl;

  return (
    <Sheet open={!!trade} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full max-w-lg overflow-y-auto border-l-primary/20 bg-[#0B0B0F] p-0 sm:max-w-lg"
      >
        <div className="sticky top-0 z-10 border-b border-border/60 bg-[#0B0B0F]/95 px-6 py-4 backdrop-blur">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 text-base">
              <span className="font-bold tracking-tight">{t.ticker}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  t.direction === "Long"
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-destructive/40 bg-destructive/10 text-destructive"
                }`}
              >
                {t.direction === "Long" ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : (
                  <ArrowDownRight className="h-3 w-3" />
                )}
                {t.direction === "Long" ? "BUY" : "SELL"}
              </span>
              <span
                className={`ml-auto inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                  isWin
                    ? "border-primary/40 bg-primary/15 text-primary"
                    : isLoss
                      ? "border-destructive/40 bg-destructive/15 text-destructive"
                      : "border-border bg-muted/40 text-foreground/70"
                }`}
              >
                {t.status}
              </span>
            </SheetTitle>
          </SheetHeader>
        </div>

        <div className="space-y-5 px-6 py-5">
          {/* Hero P&L */}
          <div
            className={`rounded-xl border p-5 ${
              t.returned > 0
                ? "border-primary/30 bg-primary/5 shadow-[0_0_32px_-8px_rgba(0,255,102,0.35)]"
                : t.returned < 0
                  ? "border-destructive/30 bg-destructive/5"
                  : "border-border/60 bg-card/60"
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Net Realized P&amp;L
            </div>
            <div
              className={`metric-num mt-1 text-4xl font-extrabold tracking-tight ${
                t.returned > 0
                  ? "text-primary"
                  : t.returned < 0
                    ? "text-destructive"
                    : "text-foreground"
              }`}
              style={{ fontWeight: 800 }}
            >
              {fmtMoney(t.returned)}
            </div>
          </div>

          {chartSrc && (
            <div className="overflow-hidden rounded-xl border border-border/60 bg-black">
              <img src={chartSrc} alt="chart" className="max-h-72 w-full object-contain" />
            </div>
          )}

          {/* Metadata grid */}
          <div>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Trade Metadata
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MetaTile icon={<Layers className="h-3.5 w-3.5" />} label="Setup">
                {t.confluences?.[0] || "—"}
              </MetaTile>
              <MetaTile icon={<Target className="h-3.5 w-3.5" />} label="Session">
                {t.session || "—"}
              </MetaTile>
              <MetaTile icon={<Clock className="h-3.5 w-3.5" />} label="Entry">
                {t.entryTime ? `${fmtDate(t.datetime).split(",")[0]}, ${t.entryTime}` : fmtDate(t.datetime)}
              </MetaTile>
              <MetaTile icon={<Timer className="h-3.5 w-3.5" />} label="Exit">
                {t.exitTime ? `${fmtDate(t.datetime).split(",")[0]}, ${t.exitTime}` : "—"}
              </MetaTile>
              <MetaTile icon={<Hash className="h-3.5 w-3.5" />} label="Risk">
                <span className="metric-num text-lg" style={{ fontWeight: 700 }}>
                  {fmtMoney(t.risked, { signed: false })}
                </span>
              </MetaTile>
              <MetaTile icon={<Target className="h-3.5 w-3.5" />} label="Risk/Reward Ratio">
                <span className="metric-num text-lg" style={{ fontWeight: 700 }}>
                  {rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}
                </span>
              </MetaTile>
              <MetaTile icon={<Hash className="h-3.5 w-3.5" />} label="Realized P&L">
                <span
                  className={`metric-num text-lg ${t.returned > 0 ? "text-primary" : t.returned < 0 ? "text-destructive" : "text-foreground"}`}
                  style={{ fontWeight: 700 }}
                >
                  {fmtMoney(t.returned)}
                </span>
              </MetaTile>
            </div>
          </div>

          {/* Psych tags */}
          {(t.psychTags?.length || t.emotion) && (
            <div>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Psychology
              </div>
              <div className="flex flex-wrap gap-1.5">
                {t.psychTags?.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border/60 bg-background/60 px-2.5 py-1 text-[11px] text-foreground/85"
                  >
                    {tag}
                  </span>
                ))}
                {t.emotion && !t.psychTags?.length && (
                  <span className="rounded-full border border-border/60 bg-background/60 px-2.5 py-1 text-[11px] text-foreground/85">
                    {t.emotion}
                  </span>
                )}
              </div>
            </div>
          )}

          {t.notes && (
            <div>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Notes
              </div>
              <div className="rounded-lg border border-border/60 bg-card/60 p-3 text-sm text-foreground/85">
                {t.notes}
              </div>
            </div>
          )}

          {/* Share row */}
          <div className="sticky bottom-0 -mx-6 border-t border-border/60 bg-[#0B0B0F]/95 px-6 py-4 backdrop-blur">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Share Setup — balance &amp; identity hidden
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => shareTradeToDiscord(t)}
                className="flex-1 bg-[#5865F2] text-white hover:bg-[#4752c4]"
              >
                <Share2 className="h-4 w-4" />
                Share to Discord
              </Button>
              <Button
                variant="outline"
                onClick={() => shareTradeToTwitter(t)}
                className="border-border/60"
              >
                <Twitter className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function MetaTile({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/60 bg-card/60 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-sm font-medium text-foreground/90">{children}</div>
    </div>
  );
}
