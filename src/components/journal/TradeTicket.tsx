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
  const wrap = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = card.current;
    if (!el || e.pointerType === "touch" || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    const r = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    el.classList.add("is-live");
    el.style.setProperty("--ry", `${(nx * 7).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${(-ny * 7).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${((nx + 1) * 50).toFixed(1)}%`);
    el.style.setProperty("--gy", `${((ny + 1) * 50).toFixed(1)}%`);
    el.style.setProperty("--go", "1");
  };
  const leave = () => {
    const el = card.current;
    if (!el) return;
    el.classList.remove("is-live");
    for (const k of ["--ry", "--rx", "--go"]) el.style.removeProperty(k);
  };
  return (
    <div ref={wrap} className="tf-tilt" onPointerMove={move} onPointerLeave={leave}>
    <div ref={card} className="tf-ticket relative rounded-2xl border border-white/[0.09] bg-gradient-to-b from-foreground/[0.07] to-foreground/[0.015] bg-card p-4">
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/10 blur-2xl" />
      </div>
      <div className="tf-glare" />
      <div className="flex items-center justify-between">
        <span className="text-[0.625rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Trade ticket</span>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold transition-colors duration-300 ${dirCls}`}>
          {long ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
          {p.direction}
        </span>
      </div>
      <div className="tf-z1 mt-3 flex items-baseline justify-between gap-2">
        <div className="truncate font-mono text-2xl font-bold tracking-tight text-foreground [text-shadow:0_4px_14px_rgba(0,0,0,.6)]">{p.ticker.trim() ? p.ticker.trim().toUpperCase() : "- - -"}</div>
        <span className="text-[0.6875rem] font-medium text-muted-foreground">{p.status}</span>
      </div>

      <svg viewBox="0 0 200 60" className="tf-z1 mt-2 h-14 w-full" aria-hidden>
        <defs>
          <radialGradient id="tfs-in" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#ffffff" /><stop offset="0.45" stopColor="#c9ced6" /><stop offset="1" stopColor="#4b5260" /></radialGradient>
          <radialGradient id="tfs-pos" cx="35%" cy="30%" r="75%"><stop offset="0" style={{ stopColor: "color-mix(in oklab, var(--theme-btn-accent, #2fc25c) 35%, #fff)" }} /><stop offset="0.5" style={{ stopColor: "var(--theme-btn-accent, #2fc25c)" }} /><stop offset="1" style={{ stopColor: "color-mix(in oklab, var(--theme-btn-accent, #2fc25c) 55%, #000)" }} /></radialGradient>
          <radialGradient id="tfs-neg" cx="35%" cy="30%" r="75%"><stop offset="0" style={{ stopColor: "color-mix(in oklab, var(--theme-neg-accent, #d06767) 35%, #fff)" }} /><stop offset="0.5" style={{ stopColor: "var(--theme-neg-accent, #d06767)" }} /><stop offset="1" style={{ stopColor: "color-mix(in oklab, var(--theme-neg-accent, #d06767) 55%, #000)" }} /></radialGradient>
        </defs>
        <line x1="10" y1="30" x2="190" y2="30" className="stroke-border/60" strokeDasharray="3 4" />
        <line x1="22" y1={y1} x2="178" y2={y2} className={long ? "stroke-primary" : "stroke-destructive"} strokeWidth="2" strokeLinecap="round" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <ellipse cx="23" cy={y1 + 9} rx="5" ry="1.6" fill="rgba(0,0,0,.45)" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <circle cx="22" cy={y1} r="6" fill="url(#tfs-in)" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <ellipse cx="179" cy={y2 + 9} rx="5" ry="1.6" fill="rgba(0,0,0,.45)" style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
        <circle cx="178" cy={y2} r="6" fill={long ? "url(#tfs-pos)" : "url(#tfs-neg)"} style={{ transition: "all 420ms cubic-bezier(.16,.9,.36,1.06)" }} />
      </svg>

      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[0.71875rem] text-muted-foreground">
        <span>Entry</span><span className="text-right text-foreground/90">{p.entry ?? "—"}</span>
        <span>Exit</span><span className="text-right text-foreground/90">{p.exit ?? "—"}</span>
        <span>Size</span><span className="text-right text-foreground/90">{p.qty ?? "—"}</span>
        <span>Session</span><span className="text-right text-foreground/90">{p.session}</span>
        {(p.strategy || p.timeframe) && (<><span>Setup</span><span className="truncate text-right text-foreground/90">{[p.strategy, p.timeframe].filter(Boolean).join(" · ")}</span></>)}
      </div>

      <div className="tf-z2 mt-3 border-t border-dashed border-border/70 pt-3">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Result {p.auto && <span className="ml-1 rounded bg-primary/15 px-1 py-px text-[0.5625rem] text-primary">auto</span>}</div>
            <div className={`font-mono text-[1.625rem] font-bold leading-tight transition-colors duration-300 ${tone}`}>{p.pnl === undefined ? "$—" : money(pnl)}</div>
          </div>
          <div className="text-right">
            <div className="text-[0.625rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">R</div>
            <div className={`font-mono text-lg font-semibold ${tone}`}>{p.rr === undefined ? "—" : `${rr >= 0 ? "+" : ""}${rr.toFixed(2)}R`}</div>
          </div>
        </div>
      </div>
    </div>
    </div>
  );
}

export { money as ticketMoney };
