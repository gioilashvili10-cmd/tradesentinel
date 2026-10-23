import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import type { Trade } from "@/lib/trades";

/**
 * Older versions saved Partials with a $0 result. The real amount was never stored, so it can't be
 * recovered automatically — this lets you type each one in quickly (Enter saves, sign is kept).
 */
export function PartialsFixBanner({ trades, onUpdate }: { trades: Trade[]; onUpdate: (t: Trade) => void }) {
  const broken = trades.filter((t) => t.status === "Partials" && !t.returned);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  if (broken.length === 0) return null;

  const save = (t: Trade) => {
    const n = Number(vals[t.id]);
    if (!Number.isFinite(n) || n === 0) return;
    onUpdate({ ...t, returned: n });
    setVals((v) => {
      const { [t.id]: _x, ...rest } = v;
      void _x;
      return rest;
    });
  };

  return (
    <div className="mb-4 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-3.5">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 text-left text-sm">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
        <span className="flex-1">
          <b>{broken.length}</b> Partials trade{broken.length > 1 ? "s" : ""} show $0 — add the real P&L
        </span>
        <span className="text-xs text-amber-300">{open ? "Hide" : "Fix now"}</span>
      </button>
      {open && (
        <ul className="mt-3 space-y-2">
          {broken.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">
                {new Date(t.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {t.ticker} · {t.direction}
              </span>
              <input
                type="number"
                inputMode="decimal"
                placeholder="+120 or -45"
                value={vals[t.id] ?? ""}
                onChange={(e) => setVals((v) => ({ ...v, [t.id]: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && save(t)}
                className="w-28 rounded-lg border border-foreground/15 bg-transparent px-2.5 py-1.5 text-right tabular-nums outline-none focus:border-primary/50"
              />
              <button
                type="button"
                aria-label="Save"
                onClick={() => save(t)}
                disabled={!vals[t.id] || Number(vals[t.id]) === 0}
                className="rounded-lg border border-foreground/15 p-1.5 hover:bg-foreground/10 disabled:opacity-30"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
