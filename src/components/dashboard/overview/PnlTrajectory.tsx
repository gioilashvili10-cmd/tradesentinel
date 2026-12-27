import { syncedSet } from "@/lib/storage";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Trade } from "@/lib/trades";
import { buckets, money, type Grain } from "./dashStats";

const GRAINS: Array<{ id: Grain; label: string; unit: string }> = [
  { id: "month", label: "Monthly", unit: "Months" },
  { id: "week", label: "Weekly", unit: "Weeks" },
  { id: "day", label: "Daily", unit: "Days" },
];

/** Seven bars of profit and loss: months by default, or weeks, or days. */
export function PnlTrajectory({ trades }: { trades: Trade[] }) {
  const [grain, setGrain] = useState<Grain>(() => {
    try {
      const v = localStorage.getItem("ts-trajectory-grain");
      return v === "week" || v === "day" ? v : "month";
    } catch {
      return "month";
    }
  });
  const data = buckets(trades, grain);
  const meta = GRAINS.find((g) => g.id === grain)!;
  const total = data.reduce((s, b) => s + b.pnl, 0);
  const max = Math.max(1, ...data.map((b) => Math.abs(b.pnl)));
  const now = data[6], before = data[5];
  const change = before.pnl !== 0 && now.n > 0 ? ((now.pnl - before.pnl) / Math.abs(before.pnl)) * 100 : null;

  return (
    <section className="premium-card db-card db-pad db-traj" aria-label="Profit and loss trajectory">
      <div className="db-head">
        <div>
          <p className="db-sub">P&amp;L Trajectory (Last 7 {meta.unit})</p>
          <div className="db-traj-total">
            <b>{money(total, { cents: true })}</b>
            {change !== null && (
              <span>
                <em data-neg={change < 0 ? "1" : undefined}>{change < 0 ? "−" : "+"}{Math.abs(change) >= 1000 ? "999+" : Math.abs(change).toFixed(1)}%</em> vs previous {grain}
              </span>
            )}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger className="db-pick">{meta.label}<ChevronDown /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {GRAINS.map((g) => (
              <DropdownMenuItem key={g.id} onSelect={() => { setGrain(g.id); try { syncedSet("ts-trajectory-grain", g.id); } catch { /* ignore */ } }}>
                {g.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="db-bars">
        {data.map((b, i) => (
          <div key={b.key} className="db-bar" tabIndex={0} data-now={i === 6 ? "1" : undefined} aria-label={`${b.title}: ${money(b.pnl, { signed: true, cents: true })}, ${b.n} trade${b.n === 1 ? "" : "s"}`}>
            <span className="db-tip" role="tooltip">
              <b>{money(b.pnl, { signed: true, cents: true })}</b>
              {b.title} · {b.n} trade{b.n === 1 ? "" : "s"}
            </span>
            <div className="db-track">
              {b.n > 0 && <i data-neg={b.pnl < 0 ? "1" : undefined} style={{ height: `${Math.max(14, (Math.abs(b.pnl) / max) * 100)}%` }} />}
            </div>
            <small>{b.label}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
