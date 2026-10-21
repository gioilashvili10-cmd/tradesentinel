import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { countsInRR, SESSIONS, type Session, type Trade, type TradeStatus } from "@/lib/trades";
import { Copy, ImageIcon, Pencil, Share2, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { ChartModal } from "./ChartModal";
import { EditTradeModal } from "./EditTradeModal";
import { TradeDetailsModal } from "./TradeDetailsModal";
import { fmtMoney } from "@/lib/format";
import { shareTradeToDiscord } from "@/lib/share-trade";

interface Props {
  trades: Trade[];
  onDelete: (id: string) => void;
  onUpdate?: (trade: Trade) => void;
  onDuplicate?: (trade: Trade) => void;
  onBulkDelete?: (ids: string[]) => void;
}

function dateFmt(s: string) {
  const d = new Date(s);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    year: "2-digit",
  });
}

const SESSION_FALLBACK_COLOR = "border-border/60 bg-muted/20 text-muted-foreground";
const SESSION_COLORS: Record<Session, string> = {
  London: "border-amber-400/40 bg-amber-400/10 text-amber-300",
  "New York": "border-primary/40 bg-primary/10 text-primary",
  "New York PM": "border-violet-400/40 bg-violet-400/10 text-violet-300",
  Asian: "border-sky-400/40 bg-sky-400/10 text-sky-300",
  "Out of Session": "border-border/60 bg-muted/20 text-muted-foreground",
};

const STATUSES: TradeStatus[] = ["Win", "Loss", "Break-Even", "Partials"];

/** Fields editable directly in the table, in Tab order. */
const EDIT_FIELDS = ["ticker", "status", "session", "risked", "returned", "notes"] as const;
type EditField = (typeof EDIT_FIELDS)[number];

interface EditTarget {
  id: string;
  field: EditField;
}

export function TradesTable({ trades, onDelete, onUpdate, onDuplicate, onBulkDelete }: Props) {
  const [viewing, setViewing] = useState<{ image: string; ticker: string } | null>(null);
  const [editing, setEditing] = useState<Trade | null>(null);
  const [details, setDetails] = useState<Trade | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [cell, setCell] = useState<EditTarget | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const allSelected = trades.length > 0 && selected.length === trades.length;

  const toggleOne = useCallback((id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }, []);

  const toggleAll = useCallback(() => {
    setSelected((s) => (s.length === trades.length ? [] : trades.map((t) => t.id)));
  }, [trades]);

  const commit = useCallback(
    (trade: Trade, field: EditField, raw: string) => {
      if (!onUpdate) return;
      const next: Trade = { ...trade };
      if (field === "ticker") {
        const v = raw.trim().toUpperCase();
        if (!v) return;
        next.ticker = v;
      } else if (field === "notes") {
        next.notes = raw;
      } else if (field === "risked") {
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) return;
        next.risked = n;
      } else if (field === "returned") {
        const n = Number(raw);
        if (!Number.isFinite(n)) return;
        next.returned = n;
        // Partials stay Partials — only auto-derive the outcome for the
        // decided/break-even statuses.
        if (next.status !== "Partials") {
          next.status = n > 0 ? "Win" : n < 0 ? "Loss" : "Break-Even";
        }
      } else if (field === "status") {
        const v = raw as TradeStatus;
        if (!STATUSES.includes(v)) return;
        next.status = v;
        // Keep P&L sign consistent with the chosen outcome.
        const mag = Math.abs(next.returned);
        // Partials keep their P&L (a partial exit still books money).
        next.returned =
          v === "Win" ? mag : v === "Loss" ? -mag : v === "Partials" ? next.returned : 0;
      } else if (field === "session") {
        next.session = raw ? (raw as Session) : undefined;
      }
      onUpdate(next);
    },
    [onUpdate],
  );

  const advance = useCallback(
    (id: string, field: EditField, backwards = false) => {
      const rowIdx = trades.findIndex((t) => t.id === id);
      const fieldIdx = EDIT_FIELDS.indexOf(field);
      let nextField = fieldIdx + (backwards ? -1 : 1);
      let nextRow = rowIdx;
      if (nextField >= EDIT_FIELDS.length) {
        nextField = 0;
        nextRow = rowIdx + 1;
      } else if (nextField < 0) {
        nextField = EDIT_FIELDS.length - 1;
        nextRow = rowIdx - 1;
      }
      const target = trades[nextRow];
      if (!target) {
        setCell(null);
        return;
      }
      setFocusIdx(nextRow);
      setCell({ id: target.id, field: EDIT_FIELDS[nextField] });
    },
    [trades],
  );

  const onRowKeyDown = useCallback(
    (e: React.KeyboardEvent, t: Trade, idx: number) => {
      if (cell) return;
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = Math.min(trades.length - 1, Math.max(0, idx + (e.key === "ArrowDown" ? 1 : -1)));
        setFocusIdx(next);
        rowRefs.current[next]?.focus();
      } else if (e.key === "Enter") {
        e.preventDefault();
        setDetails(t);
      } else if ((e.key === "e" || e.key === "E") && onUpdate) {
        e.preventDefault();
        setCell({ id: t.id, field: "ticker" });
      } else if ((e.key === "d" || e.key === "D") && onDuplicate) {
        e.preventDefault();
        onDuplicate(t);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (window.confirm(`Delete ${t.ticker} trade?`)) onDelete(t.id);
      } else if (e.key === " ") {
        e.preventDefault();
        toggleOne(t.id);
      }
    },
    [cell, trades.length, onUpdate, onDuplicate, onDelete, toggleOne],
  );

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

  function openChart(t: Trade, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const src = t.chartImage || t.chartUrl;
    if (!src) return;
    setViewing({ image: src, ticker: t.ticker });
  }

  const cellShell =
    "cursor-text rounded px-1 transition-colors hover:bg-primary/10 hover:ring-1 hover:ring-primary/30";

  return (
    <>
      <div className="w-full overflow-x-auto rounded-lg border border-border/60 bg-card/60">
        <Table>
          <TableHeader>
            <TableRow className="border-border/60 hover:bg-transparent">
              <TableHead className="w-9">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={toggleAll}
                  aria-label="Select all trades"
                />
              </TableHead>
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
            {trades.map((t, idx) => {
              // Signed R multiple: negative for losses, positive for wins, 0 for break-even.
              const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
              const isWin = t.status === "Win";
              const isLoss = t.status === "Loss";
              const chartSrc = t.chartImage || t.chartUrl;
              const isSelected = selectedSet.has(t.id);
              const editingField = cell?.id === t.id ? cell.field : null;
              return (
                <TableRow
                  key={t.id}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  tabIndex={0}
                  onFocus={() => setFocusIdx(idx)}
                  onKeyDown={(e) => onRowKeyDown(e, t, idx)}
                  className={`border-border/40 outline-none transition-colors ${
                    isSelected ? "bg-primary/[0.07]" : ""
                  } ${focusIdx === idx ? "ring-1 ring-inset ring-primary/40" : ""}`}
                >
                  <TableCell>
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleOne(t.id)}
                      aria-label={`Select ${t.ticker} trade`}
                    />
                  </TableCell>
                  <TableCell>
                    {chartSrc ? (
                      <button
                        type="button"
                        onClick={(e) => openChart(t, e)}
                        className="group relative block h-10 w-16 overflow-hidden rounded-md border border-border/60 bg-muted/40 transition-all hover:border-primary/50 hover:shadow-[0_0_16px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]"
                        aria-label={`View chart for ${t.ticker}`}
                      >
                        {t.chartImage ? (
                          <img src={t.chartImage} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-primary">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                        )}
                      </button>
                    ) : (
                      <div className="flex h-10 w-16 items-center justify-center rounded-md border border-dashed border-border/40 text-muted-foreground/50">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-foreground/85 font-mono text-xs">
                    {dateFmt(t.datetime)}
                  </TableCell>
                  <TableCell
                    onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "ticker" })}
                  >
                    {editingField === "ticker" ? (
                      <InlineText
                        initial={t.ticker}
                        onCommit={(v) => commit(t, "ticker", v)}
                        onDone={(dir) => (dir ? advance(t.id, "ticker", dir === "prev") : setCell(null))}
                        className="w-20 uppercase"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDetails(t)}
                        className={`font-semibold tracking-wide text-foreground transition-colors hover:text-primary hover:underline underline-offset-4 ${onUpdate ? cellShell : ""}`}
                      >
                        {t.ticker}
                      </button>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${t.direction === "Long" ? "text-primary" : "text-destructive"}`}>
                      {t.direction === "Long" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {t.direction}
                    </span>
                  </TableCell>
                  <TableCell onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "status" })}>
                    {editingField === "status" ? (
                      <InlineSelect
                        initial={t.status}
                        options={STATUSES.map((s) => ({ value: s, label: s }))}
                        onCommit={(v) => commit(t, "status", v)}
                        onDone={(dir) => (dir ? advance(t.id, "status", dir === "prev") : setCell(null))}
                      />
                    ) : (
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
                    )}
                  </TableCell>
                  <TableCell onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "session" })}>
                    {editingField === "session" ? (
                      <InlineSelect
                        initial={t.session ?? ""}
                        options={[{ value: "", label: "—" }, ...SESSIONS.map((s) => ({ value: s, label: s }))]}
                        onCommit={(v) => commit(t, "session", v)}
                        onDone={(dir) => (dir ? advance(t.id, "session", dir === "prev") : setCell(null))}
                      />
                    ) : t.session ? (
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${SESSION_COLORS[t.session] ?? SESSION_FALLBACK_COLOR}`}>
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
                  <TableCell
                    className="text-right font-mono tabular-nums text-foreground/85"
                    onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "risked" })}
                  >
                    {editingField === "risked" ? (
                      <InlineText
                        initial={String(t.risked)}
                        type="number"
                        onCommit={(v) => commit(t, "risked", v)}
                        onDone={(dir) => (dir ? advance(t.id, "risked", dir === "prev") : setCell(null))}
                        className="w-20 text-right"
                      />
                    ) : (
                      <span className={onUpdate ? cellShell : ""}>{fmtMoney(t.risked, { signed: false })}</span>
                    )}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono font-semibold tabular-nums ${t.returned > 0 ? "text-primary" : t.returned < 0 ? "text-destructive" : "text-foreground/70"}`}
                    onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "returned" })}
                  >
                    {editingField === "returned" ? (
                      <InlineText
                        initial={String(t.returned)}
                        type="number"
                        onCommit={(v) => commit(t, "returned", v)}
                        onDone={(dir) => (dir ? advance(t.id, "returned", dir === "prev") : setCell(null))}
                        className="w-24 text-right"
                      />
                    ) : (
                      <span className={onUpdate ? cellShell : ""}>{fmtMoney(t.returned)}</span>
                    )}
                  </TableCell>
                  <TableCell className={`text-right font-mono tabular-nums ${rr > 0 ? "text-primary" : rr < 0 ? "text-destructive" : "text-foreground/70"}`}>
                    {rr ? `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : "—"}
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
                  <TableCell
                    className="max-w-[240px] truncate text-xs text-foreground/70"
                    onDoubleClick={() => onUpdate && setCell({ id: t.id, field: "notes" })}
                  >
                    {editingField === "notes" ? (
                      <InlineText
                        initial={t.notes ?? ""}
                        onCommit={(v) => commit(t, "notes", v)}
                        onDone={(dir) => (dir ? advance(t.id, "notes", dir === "prev") : setCell(null))}
                        className="w-56"
                      />
                    ) : (
                      <span className={onUpdate ? cellShell : ""}>{t.notes || "—"}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => void shareTradeToDiscord(t)}
                        className="h-8 w-8 text-foreground/60 hover:text-primary"
                        aria-label="Share setup"
                        title="Share setup — copies a privacy-safe snippet"
                      >
                        <Share2 className="h-4 w-4" />
                      </Button>
                      {onDuplicate && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => onDuplicate(t)}
                          className="h-8 w-8 text-foreground/60 hover:text-primary"
                          aria-label="Duplicate trade"
                          title="Duplicate trade (d)"
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      {onUpdate && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setEditing(t)}
                          className="h-8 w-8 text-foreground/60 hover:text-primary"
                          aria-label="Edit trade"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => onDelete(t.id)}
                        className="h-8 w-8 text-foreground/60 hover:text-destructive"
                        aria-label="Delete trade"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {onUpdate && (
        <p className="mt-2 hidden text-[11px] text-muted-foreground/80 sm:block">
          Double-click a cell to edit · Tab moves between cells · Enter saves · Esc cancels ·{" "}
          <kbd className="rounded border border-border/60 px-1">d</kbd> duplicates the focused row
        </p>
      )}

      {/* Bulk action bar */}
      {selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[min(94vw,560px)] items-center gap-3 rounded-2xl border border-primary/30 bg-card/95 px-4 py-3 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.7)] backdrop-blur-xl">
          <span className="metric-num text-sm tabular-nums text-foreground">{selected.length}</span>
          <span className="text-xs text-muted-foreground">selected</span>
          <div className="ml-auto flex items-center gap-2">
            {onDuplicate && (
              <Button
                size="sm"
                variant="outline"
                className="border-primary/30 text-primary hover:bg-primary/10"
                onClick={() => {
                  trades.filter((t) => selectedSet.has(t.id)).forEach((t) => onDuplicate(t));
                  setSelected([]);
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </Button>
            )}
            {confirmBulk ? (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  if (onBulkDelete) onBulkDelete(selected);
                  else selected.forEach((id) => onDelete(id));
                  setSelected([]);
                  setConfirmBulk(false);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Confirm delete
              </Button>
            ) : (
              <Button size="sm" variant="destructive" onClick={() => setConfirmBulk(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}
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

      <ChartModal
        image={viewing?.image}
        ticker={viewing?.ticker}
        onClose={() => setViewing(null)}
      />
      {onUpdate && (
        <EditTradeModal
          trade={editing}
          onClose={() => setEditing(null)}
          onUpdate={onUpdate}
        />
      )}
      <TradeDetailsModal
        trade={details}
        onClose={() => setDetails(null)}
        onEdit={onUpdate ? (t) => setEditing(t) : undefined}
        onDelete={onDelete}
      />
    </>
  );
}

type DoneDir = "next" | "prev" | null;

function InlineText({
  initial,
  type = "text",
  onCommit,
  onDone,
  className = "",
}: {
  initial: string;
  type?: "text" | "number";
  onCommit: (value: string) => void;
  onDone: (dir: DoneDir) => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <input
      autoFocus
      type={type}
      step={type === "number" ? "0.01" : undefined}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        onCommit(value);
        onDone(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onCommit(value);
          onDone(null);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onDone(null);
        } else if (e.key === "Tab") {
          e.preventDefault();
          onCommit(value);
          onDone(e.shiftKey ? "prev" : "next");
        }
      }}
      className={`h-8 rounded-md border border-primary/40 bg-background px-2 text-xs text-foreground outline-none ring-1 ring-primary/20 ${className}`}
    />
  );
}

function InlineSelect({
  initial,
  options,
  onCommit,
  onDone,
}: {
  initial: string;
  options: Array<{ value: string; label: string }>;
  onCommit: (value: string) => void;
  onDone: (dir: DoneDir) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <select
      autoFocus
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onCommit(e.target.value);
      }}
      onBlur={() => onDone(null)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onCommit(value);
          onDone(null);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onDone(null);
        } else if (e.key === "Tab") {
          e.preventDefault();
          onCommit(value);
          onDone(e.shiftKey ? "prev" : "next");
        }
      }}
      className="h-8 rounded-md border border-primary/40 bg-background px-1 text-xs text-foreground outline-none ring-1 ring-primary/20"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
