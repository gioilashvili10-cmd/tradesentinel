import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown, Plus, Timer } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Trade } from "@/lib/trades";
import { money, monthKeyOf, MONTHS_LONG, ruleKeeping, strategies } from "./dashStats";

const monthLabel = (key: string) => `${MONTHS_LONG[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;

/** A month's strategies side by side: how often each wins and what it made. */
export function PlaybookCard({ trades }: { trades: Trade[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const current = monthKeyOf(new Date());
  const months = [...new Set([current, ...trades.map((t) => monthKeyOf(new Date(t.datetime)))])].filter((k) => !k.startsWith("NaN")).sort().reverse();
  // this month, or the latest one you traded in
  const fallback = trades.some((t) => monthKeyOf(new Date(t.datetime)) === current) ? current : months.find((k) => k < current) ?? current;
  const month = picked && months.includes(picked) ? picked : fallback;
  const inMonth = trades.filter((t) => monthKeyOf(new Date(t.datetime)) === month);
  const rows = strategies(inMonth);
  const inSession = inMonth.length ? (inMonth.filter((t) => t.session && t.session !== "Out of Session").length / inMonth.length) * 100 : null;
  const kept = ruleKeeping(inMonth);

  return (
    <section className="premium-card db-card db-pad db-play" aria-label="Playbook and strategy breakdown">
      <div className="db-head">
        <h3>Playbook &amp; Strategy Breakdown</h3>
        <DropdownMenu>
          <DropdownMenuTrigger className="db-pick">{MONTHS_LONG[Number(month.slice(5)) - 1].slice(0, 3)} {month.slice(0, 4)}<ChevronDown /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
            {months.map((k) => <DropdownMenuItem key={k} onSelect={() => setPicked(k)}>{monthLabel(k)}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {rows.length ? (
        <ul className="db-strats">
          {rows.map((s, i) => (
            <li key={s.name}>
              <div>
                <b>{s.name}</b>
                <small>{s.sub || `Setup ${i + 1}`}</small>
              </div>
              <div>
                <b>{s.winRate !== null ? `${Math.round(s.winRate)}%` : "—"}</b>
                <small>Win Rate</small>
              </div>
              <div>
                <b className={s.pnl < 0 ? "db-neg" : "db-pos"}>{money(s.pnl)}</b>
                <small>{s.n} Trade{s.n === 1 ? "" : "s"}</small>
              </div>
              <span className="db-meter" data-i={i} aria-hidden><i style={{ width: `${s.winRate ?? 0}%` }} /></span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="db-empty">No strategies in {monthLabel(month)}. Pick a strategy when you log a trade and it shows up here.</p>
      )}

      <p className="db-foot">
        <Timer aria-hidden />
        <span>Session Efficiency: <b>{inSession !== null ? `${Math.round(inSession)}%` : "—"}</b></span>
        <span>Strategy Compliance: <b>{kept === null ? "—" : kept >= 80 ? "High" : kept >= 50 ? "Medium" : "Low"}</b></span>
      </p>
      <div className="db-actions">
        <Link to="/log" className="db-btn db-btn-main"><Plus /> Log Trade</Link>
        <Link to="/discipline" className="db-btn">Execution &amp; Discipline</Link>
      </div>
    </section>
  );
}
