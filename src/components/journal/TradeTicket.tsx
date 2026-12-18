import { useEffect, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type { Direction, TradeStatus } from "@/lib/trades";

/** Eases a number toward its target (used for the live P&L and R:R, so they roll instead of jumping). */
export function useTween(target: number, ms = 380): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  const raf = useRef(0);
  useEffect(() => {
    const a = from.current;
    if (a === target) return;
    if (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = target;
      setV(target);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const cur = a + (target - a) * e;
      from.current = cur;
      setV(cur);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, ms]);
  return v;
}

const money = (n: number) => `${n < 0 ? "-" : n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface TicketProps {
  ticker: string;
  direction: Direction;
  status: TradeStatus;
  /** signed result in dollars (undefined while nothing is typed) */
  pnl?: number;
  rr?: number;
  entry?: number;
  exit?: number;
  qty?: number;
  strategy?: string;
  timeframe?: string;
  session: string;
  auto?: boolean;
}

/** The trade as a ticket that updates while the form is filled in. */
export function TradeTicket(p: TicketProps) {
  const long = p.direction === "Long";
  const pnl = useTween(p.pnl ?? 0);
  const rr = useTween(p.rr ?? 0);
  const tone = p.pnl === undefined || p.pnl === 0 ? "text-foreground/70" : p.pnl > 0 ? "text-primary" : "text-destructive";
  const dirCls = long ? "border-primary/40 bg-primary/15 text-primary" : "border-destructive/40 bg-destructive/15 text-destructive";
  const moved = p.entry !== undefined && p.exit !== undefined;
  // two dots joined by a line: where the trade started and where it ended (the move, not price data)
  const up = moved ? p.exit! >= p.entry! : long;
  const y1 = moved ? (up ? 44 : 16) : 30;
  const y2 = moved ? (up ? 16 : 44) : 30;
  return (
    <div className="tf-ticket relative overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-b from-foreground/[0.06] to-foreground/[0.015] p-4 shadow-[0_18px_50px_-24px_rgba(0,0,0,.7)]">
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-2xl" />
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Trade ticket</span>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors duration-300 ${dirCls}`}>
          {long ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
          {p.direction}
        </span>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <div className="truncate font-mono text-2xl font-bold tracking-tight text-foreground">{p.ticker.trim() ? p.ticker.trim().toUpperCase() : "- - -"}</div>
        <span className="text-[11px] font-medium text-muted-foreground">{p.status}</span>
      </div>

      <svg viewBox="0 0 200 60" className="mt-2 h-14 w-full" aria-hidden>
        <line x1="10" y1="30" x2="190" y2="30" className="stroke-border/60" strokeDasharray="3 4" />
        <line x1="22" y1={y1} x2="178" y2={y2} className={long ? "stroke-primary" : "stroke-destructive"} strokeWidth="2" strokeLinecap="round" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <circle cx="22" cy={y1} r="4.5" className="fill-background stroke-foreground/70" strokeWidth="2" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <circle cx="178" cy={y2} r="4.5" className={long ? "fill-primary" : "fill-destructive"} style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
      </svg>

      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11.5px] text-muted-foreground">
        <span>Entry</span><span className="text-right text-foreground/90">{p.entry ?? "—"}</span>
        <span>Exit</span><span className="text-right text-foreground/90">{p.exit ?? "—"}</span>
        <span>Size</span><span className="text-right text-foreground/90">{p.qty ?? "—"}</span>
        <span>Session</span><span className="text-right text-foreground/90">{p.session}</span>
        {(p.strategy || p.timeframe) && (<><span>Setup</span><span className="truncate text-right text-foreground/90">{[p.strategy, p.timeframe].filter(Boolean).join(" · ")}</span></>)}
      </div>

      <div className="mt-3 border-t border-dashed border-border/70 pt-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Result {p.auto && <span className="ml-1 rounded bg-primary/15 px-1 py-px text-[9px] text-primary">auto</span>}</div>
            <div className={`font-mono text-[26px] font-bold leading-tight transition-colors duration-300 ${tone}`}>{p.pnl === undefined ? "$—" : money(pnl)}</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">R</div>
            <div className={`font-mono text-lg font-semibold ${tone}`}>{p.rr === undefined ? "—" : `${rr >= 0 ? "+" : ""}${rr.toFixed(2)}R`}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export { money as ticketMoney };
