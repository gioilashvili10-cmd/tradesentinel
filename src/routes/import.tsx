import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { CloudUpload, FileSpreadsheet, Loader2, Trash2, TrendingDown, TrendingUp, Upload } from "lucide-react";
import { parseTradesCsv, type ParsedRowIssue } from "@/lib/csv-import";
import { ensureDefaultAccount, getActiveAccountId } from "@/lib/accounts";
import { loadTrades, saveTrades, type Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";

export const Route = createFileRoute("/import")({
  head: () => ({
    meta: [
      { title: "Import Trades — Trade Sentinel" },
      { name: "description", content: "Drag and drop CSV exports from Tradovate, MT5 and other brokers to bulk import your trade history." },
      { property: "og:title", content: "Import Trades — Trade Sentinel" },
      { property: "og:description", content: "Bulk import broker CSV exports into your Trade Sentinel journal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ImportPage,
});

function ImportPage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Trade[]>([]);
  const [skipped, setSkipped] = useState<ParsedRowIssue[]>([]);

  const summary = useMemo(() => {
    const net = rows.reduce((s, t) => s + t.returned, 0);
    const wins = rows.filter((t) => t.returned > 0).length;
    const losses = rows.filter((t) => t.returned < 0).length;
    return { net, wins, losses, count: rows.length };
  }, [rows]);

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => /\.(csv|txt|tsv)$/i.test(f.name));
    if (!list.length) {
      toast.error("Please drop a .csv file exported from your broker.");
      return;
    }
    setParsing(true);
    try {
      const account = ensureDefaultAccount();
      const accountId = getActiveAccountId() ?? account.id;
      const parsedTrades: Trade[] = [];
      const issues: ParsedRowIssue[] = [];
      for (const file of list) {
        const text = await file.text();
        const res = parseTradesCsv(text, accountId);
        parsedTrades.push(...res.trades);
        issues.push(...res.skipped);
      }
      setFileName(list.map((f) => f.name).join(", "));
      setRows(parsedTrades);
      setSkipped(issues);
      if (!parsedTrades.length) toast.error("No trades could be read from that file.");
      else toast.success(`Parsed ${parsedTrades.length} trade${parsedTrades.length === 1 ? "" : "s"}.`);
    } catch (e) {
      console.error(e);
      toast.error("Could not read that file.");
    } finally {
      setParsing(false);
    }
  }

  function confirmImport() {
    if (!rows.length) return;
    setSaving(true);
    try {
      const existing = loadTrades(false);
      saveTrades([...rows, ...existing]);
      toast.success(`Imported ${rows.length} trades into your journal.`);
      navigate({ to: "/dashboard" });
    } catch (e) {
      console.error(e);
      toast.error("Import failed. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="relative mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 rise-in">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Import Trades<span className="text-primary">.</span>
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Drop CSV exports from Tradovate, MT5, NinjaTrader or TradingView. Columns are matched automatically.
        </p>
      </div>

      <Card
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`rise-in relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed p-10 text-center transition-all duration-300 ${
          dragging
            ? "border-primary/80 bg-primary/[0.07] shadow-[0_0_60px_-16px_rgba(var(--theme-ui-rgb),0.7)]"
            : "border-border/70 bg-card/60 hover:border-primary/50"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt"
          multiple
          className="hidden"
          onChange={(e) => e.target.files && void handleFiles(e.target.files)}
        />
        <div
          className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary"
          style={{ boxShadow: "0 0 34px -10px rgba(var(--theme-ui-rgb),0.7)" }}
        >
          {parsing ? <Loader2 className="h-7 w-7 animate-spin" /> : <CloudUpload className="h-7 w-7" />}
        </div>
        <div className="text-base font-bold tracking-tight text-foreground">
          {dragging ? "Drop to parse" : "Drag & drop your broker CSV"}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">or click to browse — .csv, .tsv, .txt</div>
      </Card>

      {fileName && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <FileSpreadsheet className="h-4 w-4 text-primary" />
          <span className="font-medium text-foreground/80">{fileName}</span>
          {skipped.length > 0 && <span>· {skipped.length} row(s) skipped</span>}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto gap-1 text-xs"
            onClick={() => {
              setRows([]);
              setSkipped([]);
              setFileName(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear
          </Button>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile label="Trades" value={String(summary.count)} />
            <StatTile label="Net P&L" value={fmtMoney(summary.net)} tone={summary.net >= 0 ? "pos" : "neg"} />
            <StatTile label="Wins" value={String(summary.wins)} tone="pos" />
            <StatTile label="Losses" value={String(summary.losses)} tone="neg" />
          </div>

          <Card className="mt-4 overflow-hidden rounded-2xl border-border/60 bg-card/70">
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card/95 backdrop-blur">
                  <tr className="text-[10px] uppercase tracking-widest text-muted-foreground">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3">Side</th>
                    <th className="px-4 py-3">Qty</th>
                    <th className="px-4 py-3">Entry</th>
                    <th className="px-4 py-3">Exit</th>
                    <th className="px-4 py-3 text-right">Net P&L</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((t) => (
                    <tr key={t.id} className="border-t border-border/40">
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {new Date(t.datetime).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-2 font-semibold text-foreground">{t.ticker}</td>
                      <td className="px-4 py-2 text-xs">
                        <span className={t.direction === "Long" ? "text-primary" : "text-[hsl(var(--neg))]"}>
                          {t.direction}
                        </span>
                      </td>
                      <td className="px-4 py-2 metric-num text-xs">{t.quantity ?? "—"}</td>
                      <td className="px-4 py-2 metric-num text-xs">{t.entryPrice ?? "—"}</td>
                      <td className="px-4 py-2 metric-num text-xs">{t.exitPrice ?? "—"}</td>
                      <td
                        className={`metric-num px-4 py-2 text-right font-extrabold ${
                          t.returned >= 0 ? "text-primary" : "text-[hsl(var(--neg))]"
                        }`}
                      >
                        {fmtMoney(t.returned)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              onClick={confirmImport}
              disabled={saving}
              className="gap-2 bg-primary text-primary-foreground shadow-[0_0_20px_-4px_rgba(var(--theme-ui-rgb),0.5)] hover:bg-primary/90"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Import {rows.length} trades
            </Button>
            <Button variant="outline" onClick={() => navigate({ to: "/dashboard" })} className="border-border/60">
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function StatTile({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <Card className="rounded-xl border-border/60 bg-card/70 p-4">
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</div>
      <div
        className={`metric-num mt-1 text-lg font-extrabold tracking-tight ${
          tone === "pos" ? "text-primary" : tone === "neg" ? "text-[hsl(var(--neg))]" : "text-foreground"
        }`}
      >
        {value}
      </div>
    </Card>
  );
}

function TrendingIcons() {
  return (
    <>
      <TrendingUp className="hidden" />
      <TrendingDown className="hidden" />
    </>
  );
}
void TrendingIcons;
